import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../auth/[...nextauth]/authOptions";
import { prisma } from "../../../../lib/prisma";
import { inviaPushStudenti } from "../../../../lib/notifiche";
import type { PrismaClient } from "@prisma/client";

const db: PrismaClient = prisma;

function isStaff(role: string | undefined) {
  return role === "admin" || role === "operatore";
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!isStaff(session?.user?.role)) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Argomento non valido" }, { status: 400 });
  const argomento = await db.argomento.findUnique({
    where: { id },
    select: {
      nome: true,
      lezioni: {
        orderBy: [{ ordine: "asc" }, { titolo: "asc" }],
        select: { id: true, titolo: true, assegnazioni: { select: { clienteId: true } } },
      },
      assegnazioni: { select: { clienteId: true, esclusioni: { select: { lezioneId: true } } } },
    },
  });
  if (!argomento) return NextResponse.json({ error: "Argomento non trovato" }, { status: 404 });
  const lezioniAttuali = new Set(argomento.lezioni.map(lezione => lezione.id));
  return NextResponse.json({
    ...argomento,
    assegnazioni: argomento.assegnazioni.map(assegnazione => ({
      ...assegnazione,
      esclusioni: assegnazione.esclusioni.filter(esclusione => lezioniAttuali.has(esclusione.lezioneId)),
    })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!isStaff(session?.user?.role)) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const argomentoId = Number((await params).id);
  const body = await req.json();
  const { clienteId, assegnato, esclusioni } = body;
  if (!Number.isSafeInteger(argomentoId) || argomentoId <= 0 ||
      !Number.isSafeInteger(clienteId) || clienteId <= 0 ||
      typeof assegnato !== "boolean" || !Array.isArray(esclusioni) ||
      esclusioni.some(id => !Number.isSafeInteger(id) || id <= 0) ||
      new Set(esclusioni).size !== esclusioni.length || (!assegnato && esclusioni.length)) {
    return NextResponse.json({ error: "Selezione non valida" }, { status: 400 });
  }

  const esito = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "Argomento" WHERE "id" = ${argomentoId} FOR UPDATE`;
    const [argomento, studente, precedente] = await Promise.all([
      tx.argomento.findUnique({
        where: { id: argomentoId },
        select: { nome: true, lezioni: { select: { id: true, titolo: true, assegnazioni: { where: { clienteId }, select: { id: true } } } } },
      }),
      tx.client.findFirst({ where: { id: clienteId, tipo: "STUDENTE" }, select: { id: true } }),
      tx.assegnazioneArgomento.findUnique({
        where: { argomentoId_clienteId: { argomentoId, clienteId } },
        include: { esclusioni: true },
      }),
    ]);
    if (!argomento) return { error: "Argomento non trovato", status: 404 } as const;
    if (!studente) return { error: "Studente non trovato", status: 400 } as const;
    if (esclusioni.some(id => !argomento.lezioni.some(lezione => lezione.id === id)))
      return { error: "Una lezione non appartiene all'argomento. Ricarica e riprova.", status: 400 } as const;

    if (!assegnato) {
      if (precedente) await tx.assegnazioneArgomento.delete({ where: { id: precedente.id } });
      return { nuovi: false } as const;
    }

    const assegnazione = precedente ?? await tx.assegnazioneArgomento.create({ data: { argomentoId, clienteId } });
    await tx.esclusioneLezioneArgomento.deleteMany({ where: { assegnazioneId: assegnazione.id } });
    if (esclusioni.length) await tx.esclusioneLezioneArgomento.createMany({
      data: esclusioni.map(lezioneId => ({ assegnazioneId: assegnazione.id, lezioneId })),
    });
    const vecchieEsclusioni = new Set(precedente?.esclusioni.map(e => e.lezioneId) ?? []);
    const nuove = argomento.lezioni.filter(lezione =>
      !esclusioni.includes(lezione.id) && !lezione.assegnazioni.length &&
      (!precedente || vecchieEsclusioni.has(lezione.id)));
    if (nuove.length) await tx.notificaStudente.createMany({
      data: nuove.map(lezione => ({
        clienteId, tipo: "lezione", titolo: "Nuova lezione", messaggio: lezione.titolo, link: `/lezioni/${lezione.id}`,
      })),
    });
    return { nuovi: nuove.length > 0 } as const;
  });
  if ("error" in esito) return NextResponse.json({ error: esito.error }, { status: esito.status });
  if (esito.nuovi) {
    try {
      if (await inviaPushStudenti([clienteId], "lezione"))
        return NextResponse.json({ ok: true, avviso: "Assegnazione salvata, ma la notifica push non è stata inviata." });
    } catch (error) {
      console.error("[argomenti] Invio push non riuscito; assegnazione e notifiche conservate.", error);
      return NextResponse.json({ ok: true, avviso: "Assegnazione salvata, ma la notifica push non è stata inviata." });
    }
  }
  return NextResponse.json({ ok: true });
}

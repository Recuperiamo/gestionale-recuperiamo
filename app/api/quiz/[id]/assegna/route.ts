import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../auth/[...nextauth]/authOptions";
import { prisma } from "../../../../lib/prisma";
import { assegnazioneQuizManualeAttiva } from "../../../../lib/quizAccess";
import { inviaPushStudenti } from "../../../../lib/notifiche";
import type { PrismaClient } from "@prisma/client";

const db: PrismaClient = prisma;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!["admin", "operatore"].includes(session?.user?.role || "")) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const quizId = Number((await params).id);
  if (!Number.isSafeInteger(quizId) || quizId <= 0) return NextResponse.json({ error: "Test non valido" }, { status: 400 });
  if (!await assegnazioneQuizManualeAttiva()) return NextResponse.json({ error: "Assegnazione manuale non ancora attivata." }, { status: 503 });
  const assegnazioni = await db.assegnazioneQuiz.findMany({ where: { quizId }, select: { clienteId: true } });
  return NextResponse.json(assegnazioni.map(a => a.clienteId));
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!["admin", "operatore"].includes(session?.user?.role || "")) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  if (!await assegnazioneQuizManualeAttiva()) return NextResponse.json({ error: "Assegnazione manuale non ancora attivata." }, { status: 503 });
  const quizId = Number((await params).id);
  const body = await req.json();
  if (!Number.isSafeInteger(quizId) || quizId <= 0 || !Array.isArray(body.clienteIds) || body.clienteIds.length === 0 ||
      body.clienteIds.some((id: unknown) => !Number.isSafeInteger(id) || Number(id) <= 0)) {
    return NextResponse.json({ error: "Selezione non valida" }, { status: 400 });
  }
  const clienteIds = [...new Set(body.clienteIds as number[])];
  const [quiz, studenti] = await Promise.all([
    db.quiz.findUnique({ where: { id: quizId }, select: { titolo: true } }),
    db.client.findMany({ where: { id: { in: clienteIds }, tipo: "STUDENTE" }, select: { id: true } }),
  ]);
  if (!quiz || studenti.length !== clienteIds.length) return NextResponse.json({ error: "Test o studenti non trovati" }, { status: 400 });
  const nuovi = await db.$transaction(async tx => {
    const assegnati = await tx.assegnazioneQuiz.createManyAndReturn({
      data: clienteIds.map(clienteId => ({ quizId, clienteId })),
      skipDuplicates: true,
      select: { clienteId: true },
    });
    await tx.notificaStudente.createMany({ data: assegnati.map(({ clienteId }) => ({
      clienteId, tipo: "quiz", titolo: "Nuovo test", messaggio: quiz.titolo, link: "/aula?tab=quiz",
    })) });
    return assegnati.map(a => a.clienteId);
  });
  try {
    const fallite = await inviaPushStudenti(nuovi, "quiz");
    if (fallite) return NextResponse.json({ assegnati: nuovi.length, avviso: "Test assegnato, ma alcune notifiche push non sono state inviate." });
  } catch (error) {
    console.error("[quiz] Invio push non riuscito; assegnazioni e notifiche conservate.", error);
    return NextResponse.json({ assegnati: nuovi.length, avviso: "Test assegnato, ma alcune notifiche push non sono state inviate." });
  }
  return NextResponse.json({ assegnati: nuovi.length });
}

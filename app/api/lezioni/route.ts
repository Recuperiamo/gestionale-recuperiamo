// @ts-nocheck
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/authOptions';
import { PrismaClient } from '@prisma/client';
import { lezioniAccessibiliWhere } from '../../lib/lezioniAccess';
import { formulariVisibiliPerPdp } from '../../lib/formulari';

const prisma = new PrismaClient();

// GET — admin senza clienteId: tutte; admin con ?clienteId=X: solo assegnate a quel cliente; cliente: solo le proprie assegnate
export async function GET(req) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });

  const role = session.user?.role;
  const isAdmin = role === 'admin' || role === 'operatore';

  const { searchParams } = new URL(req.url);
  const clienteIdParam = searchParams.get('clienteId');

  if (isAdmin && !clienteIdParam) {
    const lezioni = await prisma.lezione.findMany({
      orderBy: [{ materia: 'asc' }, { titolo: 'asc' }],
      include: {
        argomento: { include: { macroArgomento: true } },
        macroArgomento: true,
        assegnazioni: {
          include: { cliente: { select: { id: true, nomeReferente: true } } }
        }
      }
    });
    return NextResponse.json(lezioni);
  }

  const clienteId = isAdmin ? Number(clienteIdParam) : session.user?.clienteId;
  if (!clienteId) return NextResponse.json([]);

  const lezioni = await prisma.lezione.findMany({
    where: await lezioniAccessibiliWhere(prisma, Number(clienteId)),
    include: {
      argomento: { include: { macroArgomento: true } },
      macroArgomento: true,
    },
    orderBy: [
      { macroArgomento: { ordine: 'asc' } },
      { argomento: { ordine: 'asc' } },
      { ordine: 'asc' },
      { titolo: 'asc' },
    ],
  });

  if (!isAdmin) {
    const client = await prisma.client.findUnique({
      where: { id: Number(clienteId) },
      select: { pdp: true },
    });
    return NextResponse.json(lezioni.map(lezione => ({
      ...lezione,
      ...formulariVisibiliPerPdp(lezione, client?.pdp === true),
    })));
  }

  return NextResponse.json(lezioni);
}

// POST — crea lezione (solo admin)
export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user?.role !== 'admin' && session.user?.role !== 'operatore')) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }

  const {
    titolo, materia, anno, argomentoId, macroArgomentoId,
    mappaHtml, teoriaHtml, formularioStandardHtml, formularioCompensativoHtml, eserciziHtml
  } = await req.json();
  if (!titolo?.trim()) return NextResponse.json({ error: 'Titolo obbligatorio' }, { status: 400 });

  const lezione = await prisma.lezione.create({
    data: {
      titolo: titolo.trim(),
      materia: materia?.trim() || 'Generale',
      anno: anno?.trim() || null,
      argomentoId: argomentoId ? Number(argomentoId) : null,
      macroArgomentoId: macroArgomentoId ? Number(macroArgomentoId) : null,
      mappaHtml: mappaHtml || null,
      teoriaHtml: teoriaHtml || null,
      formularioStandardHtml: formularioStandardHtml || null,
      formularioCompensativoHtml: formularioCompensativoHtml || null,
      eserciziHtml: eserciziHtml || null,
    }
  });

  return NextResponse.json(lezione, { status: 201 });
}

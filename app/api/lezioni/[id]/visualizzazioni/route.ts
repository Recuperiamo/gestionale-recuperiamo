// @ts-nocheck
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/authOptions';
import { PrismaClient } from '@prisma/client';
import { studentePuoAccedereLezione } from '../../../../lib/lezioniAccess';

const prisma = new PrismaClient();
const PAGE_SIZE = 50;

function isAdminSession(session) {
  return session?.user?.role === 'admin' || session?.user?.role === 'operatore';
}

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!isAdminSession(session)) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }

  const lezioneId = Number(params.id);
  if (!Number.isInteger(lezioneId) || lezioneId <= 0) {
    return NextResponse.json({ error: 'ID lezione non valido' }, { status: 400 });
  }

  const lezione = await prisma.lezione.findUnique({ where: { id: lezioneId }, select: { id: true } });
  if (!lezione) return NextResponse.json({ error: 'Lezione non trovata' }, { status: 404 });

  const { searchParams } = new URL(req.url);
  const cursorParam = searchParams.get('cursor');
  const cursor = cursorParam === null ? null : Number(cursorParam);
  if (cursor !== null && (!Number.isInteger(cursor) || cursor <= 0)) {
    return NextResponse.json({ error: 'Cursor non valido' }, { status: 400 });
  }

  const rows = await prisma.lezioneVisualizzazione.findMany({
    where: {
      lezioneId,
      ...(cursor === null ? {} : { id: { lt: cursor } }),
    },
    orderBy: { id: 'desc' },
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      apertaAt: true,
      chiusaAt: true,
      cliente: { select: { id: true, nome: true, cognome: true, nomeReferente: true } },
    },
  });

  const hasMore = rows.length > PAGE_SIZE;
  const items = rows.slice(0, PAGE_SIZE);
  return NextResponse.json({
    items,
    nextCursor: hasMore ? items[items.length - 1].id : null,
  });
}

export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  if (isAdminSession(session)) {
    return NextResponse.json({ error: 'Le visualizzazioni degli amministratori non vengono registrate' }, { status: 403 });
  }

  const lezioneId = Number(params.id);
  const clienteId = Number(session.user?.clienteId);
  if (!Number.isInteger(lezioneId) || lezioneId <= 0 || !Number.isInteger(clienteId) || clienteId <= 0) {
    return NextResponse.json({ error: 'Richiesta non valida' }, { status: 400 });
  }

  const body = await req.json();
  if (body.evento === 'apertura') {
    const assegnazione = await studentePuoAccedereLezione(prisma, lezioneId, clienteId);
    if (!assegnazione) return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });

    const visualizzazione = await prisma.lezioneVisualizzazione.create({
      data: { lezioneId, clienteId },
      select: { id: true },
    });
    return NextResponse.json({ id: visualizzazione.id }, { status: 201 });
  }

  if (body.evento === 'chiusura') {
    const visualizzazioneId = Number(body.visualizzazioneId);
    if (!Number.isInteger(visualizzazioneId) || visualizzazioneId <= 0) {
      return NextResponse.json({ error: 'ID visualizzazione non valido' }, { status: 400 });
    }

    await prisma.lezioneVisualizzazione.updateMany({
      where: { id: visualizzazioneId, lezioneId, clienteId, chiusaAt: null },
      data: { chiusaAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Evento non valido' }, { status: 400 });
}

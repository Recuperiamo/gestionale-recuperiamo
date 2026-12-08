// @ts-nocheck
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/authOptions';
import { PrismaClient } from '@prisma/client';
import { inviaPushStudenti } from '../../../../lib/notifiche';

const prisma = new PrismaClient();

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user?.role !== 'admin' && session.user?.role !== 'operatore')) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }

  const lezioneId = Number((await params).id);
  const assegnazioni = await prisma.assegnazioneLezione.findMany({
    where: { lezioneId },
    select: { clienteId: true }
  });
  return NextResponse.json(assegnazioni.map(a => a.clienteId));
}

// Sostituisce tutte le assegnazioni — body: { clienteIds: number[] }
export async function POST(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user?.role !== 'admin' && session.user?.role !== 'operatore')) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }

  const lezioneId = Number((await params).id);
  const { clienteIds = [] } = await req.json();
  if (!Number.isSafeInteger(lezioneId) || lezioneId <= 0 || !Array.isArray(clienteIds))
    return NextResponse.json({ error: 'Selezione non valida' }, { status: 400 });
  const ids = [...new Set(clienteIds.map(Number))];
  if (ids.some(id => !Number.isSafeInteger(id) || id <= 0))
    return NextResponse.json({ error: 'Studenti non validi' }, { status: 400 });
  const lezione = await prisma.lezione.findUnique({ where: { id: lezioneId }, select: { titolo: true } });
  if (!lezione) return NextResponse.json({ error: 'Lezione non trovata' }, { status: 404 });
  const nuovi = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT "id" FROM "ArgomentoDidattico" WHERE "id" = ${lezioneId} FOR UPDATE`;
    await tx.assegnazioneLezione.deleteMany({ where: { lezioneId, clienteId: { notIn: ids } } });
    const creati = await tx.assegnazioneLezione.createManyAndReturn({
      data: ids.map(clienteId => ({ lezioneId, clienteId })),
      skipDuplicates: true,
      select: { clienteId: true },
    });
    await tx.notificaStudente.createMany({ data: creati.map(({ clienteId }) => ({
      clienteId, tipo: 'lezione', titolo: 'Nuova lezione',
      messaggio: lezione.titolo, link: `/lezioni/${lezioneId}`,
    })) });
    return creati.map(a => a.clienteId);
  });
  try {
    const fallite = await inviaPushStudenti(nuovi, 'lezione');
    if (fallite) return NextResponse.json({ ok: true, clienteIds: ids, avviso: 'Lezione assegnata, ma alcune notifiche push non sono state inviate.' });
    return NextResponse.json({ ok: true, clienteIds: ids });
  } catch (error) {
    console.error('[lezioni] Invio push non riuscito; assegnazioni e notifiche conservate.', error);
    return NextResponse.json({ ok: true, clienteIds: ids, avviso: 'Lezione assegnata, ma alcune notifiche push non sono state inviate.' });
  }
}

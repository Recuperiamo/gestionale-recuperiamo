// @ts-nocheck
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../../auth/[...nextauth]/authOptions';
import { PrismaClient } from '@prisma/client';
import { lezioniAccessibiliWhere, studentePuoAccedereLezione } from '../../../../lib/lezioniAccess';

const prisma = new PrismaClient();

function isAdminSession(session) {
  return session?.user?.role === 'admin' || session?.user?.role === 'operatore';
}

async function getVisibleLessonIds(id, session, isAdmin) {
  const lesson = await prisma.lezione.findUnique({ where: { id }, select: { id: true } });
  if (!lesson) return { response: NextResponse.json({ error: 'Lezione non trovata' }, { status: 404 }) };
  if (isAdmin) return { lesson };

  const clienteId = Number(session.user?.clienteId);
  if (!Number.isInteger(clienteId) || clienteId <= 0) {
    return { response: NextResponse.json({ error: 'Non autorizzato' }, { status: 403 }) };
  }

  const assegnazione = await studentePuoAccedereLezione(prisma, id, clienteId);
  if (!assegnazione) {
    return { response: NextResponse.json({ error: 'Non autorizzato' }, { status: 403 }) };
  }
  return { lesson, clienteId };
}

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });

  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'ID lezione non valido' }, { status: 400 });
  }

  const isAdmin = isAdminSession(session);
  const access = await getVisibleLessonIds(id, session, isAdmin);
  if (access.response) return access.response;

  const links = await prisma.lezioneCollegamento.findMany({
    where: { OR: [{ lezioneIdA: id }, { lezioneIdB: id }] },
    select: { lezioneIdA: true, lezioneIdB: true },
  });
  const linkedIds = links.map(link => link.lezioneIdA === id ? link.lezioneIdB : link.lezioneIdA);
  if (linkedIds.length === 0) return NextResponse.json([]);

  const lezioni = await prisma.lezione.findMany({
    where: {
      id: { in: linkedIds },
      ...(isAdmin ? {} : await lezioniAccessibiliWhere(prisma, access.clienteId)),
    },
    select: { id: true, titolo: true, materia: true, anno: true },
    orderBy: [{ materia: 'asc' }, { titolo: 'asc' }],
  });
  return NextResponse.json(lezioni);
}

export async function PUT(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!isAdminSession(session)) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }

  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'ID lezione non valido' }, { status: 400 });
  }

  const body = await req.json();
  if (
    !Array.isArray(body.lezioneIds) ||
    body.lezioneIds.some(lessonId => !Number.isInteger(lessonId) || lessonId <= 0) ||
    body.lezioneIds.includes(id) ||
    new Set(body.lezioneIds).size !== body.lezioneIds.length
  ) {
    return NextResponse.json({ error: 'Elenco lezioni collegato non valido' }, { status: 400 });
  }

  const lesson = await prisma.lezione.findUnique({ where: { id }, select: { id: true } });
  if (!lesson) return NextResponse.json({ error: 'Lezione non trovata' }, { status: 404 });

  const requestedIds = body.lezioneIds;
  const foundLessons = requestedIds.length
    ? await prisma.lezione.findMany({ where: { id: { in: requestedIds } }, select: { id: true } })
    : [];
  if (foundLessons.length !== requestedIds.length) {
    return NextResponse.json({ error: 'Una o più lezioni selezionate non esistono' }, { status: 400 });
  }

  const links = requestedIds.map(lessonId => ({
    lezioneIdA: Math.min(id, lessonId),
    lezioneIdB: Math.max(id, lessonId),
  }));

  await prisma.$transaction(async tx => {
    await tx.lezioneCollegamento.deleteMany({
      where: { OR: [{ lezioneIdA: id }, { lezioneIdB: id }] },
    });
    if (links.length > 0) {
      await tx.lezioneCollegamento.createMany({ data: links });
    }
  });

  const lezioni = requestedIds.length
    ? await prisma.lezione.findMany({
      where: { id: { in: requestedIds } },
      select: { id: true, titolo: true, materia: true, anno: true },
      orderBy: [{ materia: 'asc' }, { titolo: 'asc' }],
    })
    : [];
  return NextResponse.json(lezioni);
}

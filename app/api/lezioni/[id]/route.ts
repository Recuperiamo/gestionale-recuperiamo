// @ts-nocheck
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/authOptions';
import { PrismaClient } from '@prisma/client';
import { studentePuoAccedereLezione } from '../../../lib/lezioniAccess';

const prisma = new PrismaClient();

export async function GET(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });

  const id = Number(params.id);
  const role = session.user?.role;
  const isAdmin = role === 'admin' || role === 'operatore';

  const lezione = await prisma.lezione.findUnique({
    where: { id },
    include: {
      argomento: { include: { macroArgomento: true } },
      macroArgomento: true,
      assegnazioni: { include: { cliente: { select: { id: true, nomeReferente: true } } } }
    }
  });

  if (!lezione) return NextResponse.json({ error: 'Non trovato' }, { status: 404 });

  if (!isAdmin) {
    const clienteId = Number(session.user?.clienteId);
    const assegnato = await studentePuoAccedereLezione(prisma, id, clienteId);
    if (!assegnato) return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 });
  }

  return NextResponse.json(lezione);
}

export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session || (session.user?.role !== 'admin' && session.user?.role !== 'operatore')) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }

  const id = Number(params.id);
  const body = await req.json();
  const data = {};
  if (body.titolo !== undefined) data.titolo = body.titolo.trim();
  if (body.materia !== undefined) data.materia = body.materia.trim() || 'Generale';
  if (body.anno !== undefined) data.anno = body.anno?.trim() || null;
  if (body.argomentoId !== undefined) data.argomentoId = body.argomentoId ? Number(body.argomentoId) : null;
  if (body.macroArgomentoId !== undefined) data.macroArgomentoId = body.macroArgomentoId ? Number(body.macroArgomentoId) : null;
  if (body.ordine !== undefined) data.ordine = Number(body.ordine);
  if (body.mappaHtml !== undefined) data.mappaHtml = body.mappaHtml || null;
  if (body.teoriaHtml !== undefined) data.teoriaHtml = body.teoriaHtml || null;
  if (body.eserciziHtml !== undefined) data.eserciziHtml = body.eserciziHtml || null;
  if (body.strumentiHtml !== undefined) data.strumentiHtml = body.strumentiHtml || null;
  if (body.strumentiScaricabile !== undefined) data.strumentiScaricabile = Boolean(body.strumentiScaricabile);

  const updated = await prisma.lezione.update({ where: { id }, data });
  return NextResponse.json(updated);
}

export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user?.role !== 'admin') {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 });
  }

  await prisma.lezione.delete({ where: { id: Number(params.id) } });
  return NextResponse.json({ ok: true });
}

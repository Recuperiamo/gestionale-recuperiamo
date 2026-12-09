// @ts-nocheck
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '../../auth/[...nextauth]/authOptions'
import { PrismaClient } from '@prisma/client'
import { studentePuoAccedereQuiz } from '../../../lib/quizAccess'
import { domandeConModalita, domandeSenzaModalita, modalitaQuizDaDomande } from '../../../lib/quizMode'

const prisma = new PrismaClient()

// GET /api/quiz/[id]
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

  const id = Number((await params).id)
  const role = session.user?.role
  const isAdmin = role === 'admin' || role === 'operatore'

  const quiz = await prisma.quiz.findUnique({
    where: { id },
    include: {
      lezioni: { select: { lezione: { select: { id: true, titolo: true } } } },
      tentativi: isAdmin ? {
        include: { cliente: { select: { id: true, nomeReferente: true, nome: true, cognome: true } } },
        orderBy: { completatoAt: 'desc' },
      } : false,
    },
  })
  if (!quiz) return NextResponse.json({ error: 'Non trovato' }, { status: 404 })

  const modalita = modalitaQuizDaDomande(quiz.domande)
  const domande = domandeSenzaModalita(quiz.domande)

  if (!isAdmin) {
    const clienteId = Number(session.user?.clienteId)
    const assegnato = await studentePuoAccedereQuiz(id, clienteId)
    if (!assegnato) return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 })
    const mioTentativo = await prisma.tentativoQuiz.findUnique({
      where: { quizId_clienteId: { quizId: id, clienteId } },
    })
    return NextResponse.json({
      ...quiz,
      modalita,
      domande,
      mioTentativo: modalita === 'esercitazione' ? null : mioTentativo || null,
    })
  }

  return NextResponse.json({ ...quiz, modalita, domande })
}

// PATCH /api/quiz/[id]
// Body: { titolo?, domande?, lezioneIds? }
export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user?.role !== 'admin' && session.user?.role !== 'operatore')) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })
  }

  const id = Number((await params).id)
  const body = await req.json()
  const data: any = {}
  if (body.titolo !== undefined) data.titolo = body.titolo.trim()
  if (body.domande !== undefined || body.modalita !== undefined) {
    const quizEsistente = body.domande === undefined
      ? await prisma.quiz.findUnique({ where: { id }, select: { domande: true } })
      : null
    const domande = body.domande ?? quizEsistente?.domande
    const modalita = body.modalita ?? (domande ? modalitaQuizDaDomande(domande) : 'test')
    if (!Array.isArray(domande)) return NextResponse.json({ error: 'Quiz non trovato' }, { status: 404 })
    if (!['test', 'esercitazione'].includes(modalita)) {
      return NextResponse.json({ error: 'Modalità quiz non valida' }, { status: 400 })
    }
    data.domande = domandeConModalita(domande, modalita)
  }

  // Aggiorna lezioni collegate se fornite
  if (Array.isArray(body.lezioneIds)) {
    data.lezioni = {
      deleteMany: {},
      create: body.lezioneIds.map(lid => ({ lezioneId: Number(lid) })),
    }
  }

  const updated = await prisma.quiz.update({
    where: { id },
    data,
    include: {
      lezioni: { select: { lezione: { select: { id: true, titolo: true, materia: true } } } },
    },
  })
  const modalita = modalitaQuizDaDomande(updated.domande)
  return NextResponse.json({
    ...updated,
    modalita,
    domande: domandeSenzaModalita(updated.domande),
  })
}

// DELETE /api/quiz/[id]
export async function DELETE(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user?.role !== 'admin' && session.user?.role !== 'operatore')) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })
  }
  await prisma.quiz.delete({ where: { id: Number((await params).id) } })
  return NextResponse.json({ ok: true })
}

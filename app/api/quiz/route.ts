// @ts-nocheck
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '../auth/[...nextauth]/authOptions'
import { PrismaClient } from '@prisma/client'
import { assegnazioneQuizManualeAttiva } from '../../lib/quizAccess'
import { domandeConModalita, domandeSenzaModalita, modalitaQuizDaDomande } from '../../lib/quizMode'
import { studentePuoAccedereLezione } from '../../lib/lezioniAccess'

const prisma = new PrismaClient()

// GET /api/quiz?lezioneId=X  →  quiz collegati a quella lezione (student: verifica assegnazione)
// GET /api/quiz              →  admin: tutti i quiz con lezioni collegate
export async function GET(req) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const lezioneIdRaw = searchParams.get('lezioneId')
  const lezioneId = lezioneIdRaw ? Number(lezioneIdRaw) : null

  const role = session.user?.role
  const isAdmin = role === 'admin' || role === 'operatore'

  if (!lezioneId) {
    if (!isAdmin) return NextResponse.json({ error: 'lezioneId richiesto' }, { status: 400 })
    const tutti = await prisma.quiz.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, titolo: true, createdAt: true, domande: true,
        lezioni: {
          select: {
            lezione: { select: { id: true, titolo: true, materia: true } }
          }
        },
        _count: { select: { tentativi: true } },
      },
    })
    return NextResponse.json(tutti.map(quiz => ({
      ...quiz,
      modalita: modalitaQuizDaDomande(quiz.domande),
      domande: domandeSenzaModalita(quiz.domande),
    })))
  }

  if (!isAdmin) {
    const clienteId = Number(session.user?.clienteId)
    const assegnato = await studentePuoAccedereLezione(prisma, lezioneId, clienteId)
    if (!assegnato) return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 })
  }

  const manuale = !isAdmin && await assegnazioneQuizManualeAttiva()
  const quizzes = await prisma.quiz.findMany({
    where: {
      lezioni: { some: { lezioneId } },
      ...(manuale ? { assegnazioni: { some: { clienteId: Number(session.user?.clienteId) } } } : {}),
    },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, titolo: true, createdAt: true, domande: true,
      avvii: isAdmin ? false : { where: { clienteId: Number(session.user?.clienteId) }, select: { quizId: true } },
    },
  })
  return NextResponse.json(quizzes.map(quiz => ({
    ...quiz,
    modalita: modalitaQuizDaDomande(quiz.domande),
    domande: domandeSenzaModalita(quiz.domande),
  })))
}

// POST /api/quiz  — crea quiz (admin only)
// Body: { lezioneIds: number[], titolo: string, domande: any[] }
export async function POST(req) {
  const session = await getServerSession(authOptions)
  if (!session || (session.user?.role !== 'admin' && session.user?.role !== 'operatore')) {
    return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })
  }

  const body = await req.json()
  const { lezioneIds, titolo, domande } = body
  const modalita = body.modalita ?? 'test'
  if (!['test', 'esercitazione'].includes(modalita)) {
    return NextResponse.json({ error: 'Modalità quiz non valida' }, { status: 400 })
  }
  if (!Array.isArray(lezioneIds) || lezioneIds.length === 0) {
    return NextResponse.json({ error: 'Seleziona almeno una lezione' }, { status: 400 })
  }
  if (!titolo?.trim() || !Array.isArray(domande) || domande.length === 0) {
    return NextResponse.json({ error: 'Dati incompleti' }, { status: 400 })
  }

  const quiz = await prisma.quiz.create({
    data: {
      titolo: titolo.trim(),
      domande: domandeConModalita(domande, modalita),
      lezioni: {
        create: lezioneIds.map(id => ({ lezioneId: Number(id) })),
      },
    },
    include: {
      lezioni: { select: { lezione: { select: { id: true, titolo: true, materia: true } } } },
    },
  })
  return NextResponse.json({
    ...quiz,
    modalita,
    domande: domandeSenzaModalita(quiz.domande),
  }, { status: 201 })
}

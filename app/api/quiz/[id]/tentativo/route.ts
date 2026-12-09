// @ts-nocheck
import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '../../../auth/[...nextauth]/authOptions'
import { PrismaClient } from '@prisma/client'
import { studentePuoAccedereQuiz } from '../../../../lib/quizAccess'
import { isDomandaManuale } from '../../../../lib/statoQuiz'
import { modalitaQuizDaDomande } from '../../../../lib/quizMode'
import { creaNotificheStaffQuiz, inviaPushStaffSenzaInterrompere } from '../../../../lib/notifiche'

const prisma = new PrismaClient()

async function getQuizForAssignedStudent(quizId, clienteId, skipAssignmentCheck = false) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: { lezioni: { select: { lezioneId: true } } },
  })
  if (!quiz) return { error: 'Quiz non trovato', status: 404 }

  if (skipAssignmentCheck) return { quiz }
  const assegnato = await studentePuoAccedereQuiz(quizId, clienteId)
  if (!assegnato) return { error: 'Non autorizzato', status: 403 }

  return { quiz }
}

function calcolaPunteggio(domande, risposte) {
  let corrette = 0
  let totaleAuto = 0
  for (let i = 0; i < domande.length; i++) {
    const d = domande[i]
    const risposta = risposte[String(i)]
    const isManuale = isDomandaManuale(d)
    if (isManuale) continue
    totaleAuto++
    if (risposta === undefined || risposta === null || risposta === '') continue
    if (d.tipo === 'mcq' || d.tipo === 'vero_falso') {
      if (String(risposta).trim() === String(d.rispostaCorretta).trim()) corrette++
    } else if (d.tipo === 'completamento') {
      if (String(risposta).trim().toLowerCase() === String(d.rispostaCorretta || '').trim().toLowerCase()) corrette++
    }
  }

  const hasManual = domande.some(isDomandaManuale)
  const punteggio = hasManual ? null : totaleAuto > 0 ? (corrette / totaleAuto) * 100 : 100
  return { corrette, totaleAuto, hasManual, punteggio }
}

// GET /api/quiz/[id]/tentativo  — il mio tentativo (studente) o tutti (admin)
export async function GET(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

  const quizId = Number((await params).id)
  const role = session.user?.role
  const isAdmin = role === 'admin' || role === 'operatore'

  if (isAdmin) {
    const tentativi = await prisma.tentativoQuiz.findMany({
      where: { quizId },
      include: { cliente: { select: { id: true, nomeReferente: true, nome: true, cognome: true } } },
      orderBy: { completatoAt: 'desc' },
    })
    return NextResponse.json(tentativi)
  }

  const clienteId = Number(session.user?.clienteId)
  if (!await studentePuoAccedereQuiz(quizId, clienteId)) return NextResponse.json({ error: 'Non autorizzato' }, { status: 403 })
  const tentativo = await prisma.tentativoQuiz.findUnique({
    where: { quizId_clienteId: { quizId, clienteId } },
  })
  return NextResponse.json(tentativo || null)
}

// POST /api/quiz/[id]/tentativo  — invia tentativo (studente)
export async function POST(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

  const quizId = Number((await params).id)
  const clienteId = Number(session.user?.clienteId)
  if (!clienteId) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

  const isAdmin = session.user?.role === 'admin' || session.user?.role === 'operatore'
  const access = await getQuizForAssignedStudent(quizId, clienteId, isAdmin)
  if (access.error) return NextResponse.json({ error: access.error }, { status: access.status })
  const { quiz } = access

  if (modalitaQuizDaDomande(quiz.domande) === 'esercitazione') {
    return NextResponse.json({ error: 'Le esercitazioni non registrano tentativi.' }, { status: 400 })
  }

  // Impedisce doppio tentativo (unico per quiz+cliente)
  const esistente = await prisma.tentativoQuiz.findUnique({
    where: { quizId_clienteId: { quizId, clienteId } },
  })
  if (esistente) return NextResponse.json({ error: 'Hai già completato questo quiz' }, { status: 409 })

  const body = await req.json()
  const risposte = body.risposte || {}
  const allegati = Array.isArray(body.allegati) ? body.allegati : []
  const domande = quiz.domande as any[]
  const { corrette, totaleAuto, hasManual, punteggio } = calcolaPunteggio(domande, risposte)

  const { tentativo, evento } = await prisma.$transaction(async tx => {
    const tentativo = await tx.tentativoQuiz.create({
      data: {
        quizId,
        clienteId,
        risposte,
        punteggio: hasManual ? null : punteggio,
        totaleAutomatico: totaleAuto,
        ...(allegati.length ? { allegati } : {}),
      },
    })
    const evento = session.user?.role === 'cliente'
      ? await creaNotificheStaffQuiz(tx, quizId, clienteId, 'quiz_consegnato')
      : null
    return { tentativo, evento }
  })
  if (evento) await inviaPushStaffSenzaInterrompere(evento)
  return NextResponse.json({ ...tentativo, corrette, totaleAuto }, { status: 201 })
}

// PATCH /api/quiz/[id]/tentativo — aggiorna un tentativo non ancora corretto
export async function PATCH(req, { params }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

  const quizId = Number((await params).id)
  const clienteId = Number(session.user?.clienteId)
  if (!clienteId) return NextResponse.json({ error: 'Non autorizzato' }, { status: 401 })

  const access = await getQuizForAssignedStudent(quizId, clienteId)
  if (access.error) return NextResponse.json({ error: access.error }, { status: access.status })
  if (modalitaQuizDaDomande(access.quiz.domande) === 'esercitazione') {
    return NextResponse.json({ error: 'Le esercitazioni non registrano tentativi.' }, { status: 400 })
  }

  const body = await req.json()
  const risposte = body.risposte || {}
  const domande = access.quiz.domande as any[]
  const { corrette, totaleAuto, hasManual, punteggio } = calcolaPunteggio(domande, risposte)
  const data: any = {
    risposte,
    punteggio: hasManual ? null : punteggio,
    totaleAutomatico: totaleAuto,
    completatoAt: new Date(),
  }
  if (Array.isArray(body.allegati)) data.allegati = body.allegati

  const updatedCount = await prisma.tentativoQuiz.updateMany({
    where: { quizId, clienteId, punteggio: null },
    data,
  })
  if (updatedCount.count === 0) {
    const tentativoEsistente = await prisma.tentativoQuiz.findUnique({
      where: { quizId_clienteId: { quizId, clienteId } },
    })
    if (!tentativoEsistente) {
      return NextResponse.json({ error: 'Tentativo non trovato.' }, { status: 404 })
    }
    return NextResponse.json({ error: 'Il tentativo è già stato corretto e non è più modificabile.' }, { status: 409 })
  }

  const tentativo = await prisma.tentativoQuiz.findUnique({
    where: { quizId_clienteId: { quizId, clienteId } },
  })
  return NextResponse.json({ ...tentativo, corrette, totaleAuto })
}

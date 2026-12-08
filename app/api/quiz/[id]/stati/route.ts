import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { PrismaClient } from "@prisma/client";
import { authOptions } from "../../../auth/[...nextauth]/authOptions";
import { prisma } from "../../../../lib/prisma";
import { statoQuiz } from "../../../../lib/statoQuiz";

const db: PrismaClient = prisma;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!["admin", "operatore"].includes(session?.user?.role || ""))
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const quizId = Number((await params).id);
  if (!Number.isSafeInteger(quizId) || quizId <= 0)
    return NextResponse.json({ error: "Test non valido" }, { status: 400 });
  const quiz = await db.quiz.findUnique({
    where: { id: quizId },
    select: {
      domande: true,
      assegnazioni: { select: { clienteId: true, cliente: { select: { nome: true, cognome: true, nomeReferente: true } } } },
      avvii: { select: { clienteId: true } },
      tentativi: { select: { clienteId: true, punteggio: true, correzioneManuale: true } },
    },
  });
  if (!quiz) return NextResponse.json({ error: "Test non trovato" }, { status: 404 });
  if (!Array.isArray(quiz.domande)) throw new Error("Domande del test non valide");
  return NextResponse.json(quiz.assegnazioni.map(({ clienteId, cliente }) => ({
    clienteId,
    nome: [cliente.nome, cliente.cognome].filter(Boolean).join(" ") || cliente.nomeReferente,
    stato: statoQuiz(quiz.tentativi.find(t => t.clienteId === clienteId) || null, quiz.avvii.some(a => a.clienteId === clienteId), quiz.domande),
  })));
}

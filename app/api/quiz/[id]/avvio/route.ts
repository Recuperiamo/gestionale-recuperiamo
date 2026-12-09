import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import type { PrismaClient } from "@prisma/client";
import { authOptions } from "../../../auth/[...nextauth]/authOptions";
import { prisma } from "../../../../lib/prisma";
import { studentePuoAccedereQuiz } from "../../../../lib/quizAccess";
import { creaNotificheStaffQuiz, inviaPushStaffSenzaInterrompere } from "../../../../lib/notifiche";
import { modalitaQuizDaDomande } from "../../../../lib/quizMode";

const db: PrismaClient = prisma;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  const clienteId = Number(session?.user?.clienteId);
  const quizId = Number((await params).id);
  if (session?.user?.role !== "cliente" || !Number.isSafeInteger(clienteId) || clienteId <= 0)
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  if (!Number.isSafeInteger(quizId) || quizId <= 0)
    return NextResponse.json({ error: "Test non valido" }, { status: 400 });
  if (!await studentePuoAccedereQuiz(quizId, clienteId))
    return NextResponse.json({ error: "Non autorizzato" }, { status: 403 });
  const quiz = await db.quiz.findUnique({ where: { id: quizId }, select: { domande: true } });
  if (quiz && modalitaQuizDaDomande(quiz.domande) === "esercitazione") return NextResponse.json({ ok: true });
  const evento = await db.$transaction(async tx => {
    const result = await tx.avvioQuiz.createMany({ data: [{ quizId, clienteId }], skipDuplicates: true });
    if (!result.count) return null;
    return creaNotificheStaffQuiz(tx, quizId, clienteId, "quiz_avviato");
  });
  if (evento) await inviaPushStaffSenzaInterrompere(evento);
  return NextResponse.json({ ok: true });
}

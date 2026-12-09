import { prisma } from "./prisma";
import { lezioniAccessibiliWhere } from "./lezioniAccess";

export async function assegnazioneQuizManualeAttiva() {
  const config = await prisma.config.findUnique({ where: { key: "quiz_assegnazione_manuale" } });
  return config?.value === "attiva";
}

export async function studentePuoAccedereQuiz(quizId: number, clienteId: number) {
  if (!clienteId) return false;
  if (await assegnazioneQuizManualeAttiva()) {
    return !!(await prisma.assegnazioneQuiz.findUnique({
      where: { quizId_clienteId: { quizId, clienteId } },
      select: { quizId: true },
    }));
  }
  return !!(await prisma.lezione.findFirst({
    where: { ...await lezioniAccessibiliWhere(prisma, clienteId), quizzes: { some: { quizId } } },
    select: { id: true },
  }));
}

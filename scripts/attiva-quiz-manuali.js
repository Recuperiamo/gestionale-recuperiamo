const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();
const key = "quiz_assegnazione_manuale";

async function main() {
  const result = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(72482131)`;
    const config = await tx.config.findUnique({ where: { key } });
    if (config?.value === "attiva") return null;
    const count = await tx.$executeRaw`
      INSERT INTO "AssegnazioneQuiz" ("quizId", "clienteId")
      SELECT DISTINCT ql."quizId", al."clienteId"
      FROM "QuizLezione" ql
      JOIN "AssegnazioneArgomento" al ON al."argomentoId" = ql."lezioneId"
      UNION
      SELECT ql."quizId", aa."clienteId"
      FROM "QuizLezione" ql
      JOIN "ArgomentoDidattico" l ON l."id" = ql."lezioneId"
      JOIN "AssegnazioneTema" aa ON aa."argomentoId" = l."argomentoId"
      WHERE NOT EXISTS (
        SELECT 1 FROM "EsclusioneLezioneArgomento" e
        WHERE e."assegnazioneId" = aa."id" AND e."lezioneId" = l."id"
      )
      ON CONFLICT DO NOTHING
    `;
    await tx.config.upsert({
      where: { key },
      create: { key, value: "attiva" },
      update: { value: "attiva" },
    });
    return count;
  });
  console.log(result === null ? "Assegnazioni manuali già attive." : `Assegnazioni conservate: ${result}.`);
}

main().catch(error => {
  console.error("Attivazione non riuscita:", error);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());

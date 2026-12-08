CREATE TABLE "AvvioQuiz" (
  "quizId" INTEGER NOT NULL,
  "clienteId" INTEGER NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AvvioQuiz_pkey" PRIMARY KEY ("quizId", "clienteId"),
  CONSTRAINT "AvvioQuiz_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AvvioQuiz_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AvvioQuiz_clienteId_idx" ON "AvvioQuiz"("clienteId");

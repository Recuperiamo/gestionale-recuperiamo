CREATE TABLE "AssegnazioneQuiz" (
  "quizId" INTEGER NOT NULL,
  "clienteId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssegnazioneQuiz_pkey" PRIMARY KEY ("quizId", "clienteId"),
  CONSTRAINT "AssegnazioneQuiz_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AssegnazioneQuiz_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AssegnazioneQuiz_clienteId_idx" ON "AssegnazioneQuiz"("clienteId");

CREATE TABLE "NotificaStudente" (
  "id" SERIAL NOT NULL,
  "clienteId" INTEGER NOT NULL,
  "tipo" TEXT NOT NULL,
  "titolo" TEXT NOT NULL,
  "messaggio" TEXT NOT NULL,
  "link" TEXT NOT NULL,
  "dedupKey" TEXT,
  "lettaAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificaStudente_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "NotificaStudente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "NotificaStudente_clienteId_createdAt_idx" ON "NotificaStudente"("clienteId", "createdAt");
CREATE UNIQUE INDEX "NotificaStudente_dedupKey_key" ON "NotificaStudente"("dedupKey");

CREATE TABLE "PushSubscription" (
  "id" SERIAL NOT NULL,
  "clienteId" INTEGER NOT NULL,
  "endpoint" TEXT NOT NULL,
  "p256dh" TEXT NOT NULL,
  "auth" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PushSubscription_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");
CREATE INDEX "PushSubscription_clienteId_idx" ON "PushSubscription"("clienteId");

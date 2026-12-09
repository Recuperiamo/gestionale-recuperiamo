CREATE TABLE "AssegnazioneTema" (
  "id" SERIAL NOT NULL,
  "argomentoId" INTEGER NOT NULL,
  "clienteId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AssegnazioneTema_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EsclusioneLezioneArgomento" (
  "assegnazioneId" INTEGER NOT NULL,
  "lezioneId" INTEGER NOT NULL,
  CONSTRAINT "EsclusioneLezioneArgomento_pkey" PRIMARY KEY ("assegnazioneId", "lezioneId")
);

CREATE UNIQUE INDEX "AssegnazioneTema_argomentoId_clienteId_key" ON "AssegnazioneTema"("argomentoId", "clienteId");
CREATE INDEX "AssegnazioneTema_clienteId_idx" ON "AssegnazioneTema"("clienteId");
CREATE INDEX "EsclusioneLezioneArgomento_lezioneId_idx" ON "EsclusioneLezioneArgomento"("lezioneId");

ALTER TABLE "AssegnazioneTema" ADD CONSTRAINT "AssegnazioneTema_argomentoId_fkey" FOREIGN KEY ("argomentoId") REFERENCES "Argomento"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssegnazioneTema" ADD CONSTRAINT "AssegnazioneTema_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EsclusioneLezioneArgomento" ADD CONSTRAINT "EsclusioneLezioneArgomento_assegnazioneId_fkey" FOREIGN KEY ("assegnazioneId") REFERENCES "AssegnazioneTema"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "EsclusioneLezioneArgomento" ADD CONSTRAINT "EsclusioneLezioneArgomento_lezioneId_fkey" FOREIGN KEY ("lezioneId") REFERENCES "ArgomentoDidattico"("id") ON DELETE CASCADE ON UPDATE CASCADE;

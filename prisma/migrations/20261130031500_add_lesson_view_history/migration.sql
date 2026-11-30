CREATE TABLE "LezioneVisualizzazione" (
    "id" SERIAL NOT NULL,
    "lezioneId" INTEGER NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "apertaAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "chiusaAt" TIMESTAMP(3),

    CONSTRAINT "LezioneVisualizzazione_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LezioneVisualizzazione_lezioneId_id_idx"
ON "LezioneVisualizzazione"("lezioneId", "id");

CREATE INDEX "LezioneVisualizzazione_clienteId_idx"
ON "LezioneVisualizzazione"("clienteId");

ALTER TABLE "LezioneVisualizzazione"
ADD CONSTRAINT "LezioneVisualizzazione_lezioneId_fkey"
FOREIGN KEY ("lezioneId") REFERENCES "ArgomentoDidattico"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LezioneVisualizzazione"
ADD CONSTRAINT "LezioneVisualizzazione_clienteId_fkey"
FOREIGN KEY ("clienteId") REFERENCES "Client"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

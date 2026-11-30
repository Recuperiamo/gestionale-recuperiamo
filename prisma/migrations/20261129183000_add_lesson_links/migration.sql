CREATE TABLE "LezioneCollegamento" (
    "lezioneIdA" INTEGER NOT NULL,
    "lezioneIdB" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LezioneCollegamento_pkey" PRIMARY KEY ("lezioneIdA", "lezioneIdB")
);

CREATE INDEX "LezioneCollegamento_lezioneIdB_idx" ON "LezioneCollegamento"("lezioneIdB");

ALTER TABLE "LezioneCollegamento"
ADD CONSTRAINT "LezioneCollegamento_lezioneIdA_fkey"
FOREIGN KEY ("lezioneIdA") REFERENCES "ArgomentoDidattico"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LezioneCollegamento"
ADD CONSTRAINT "LezioneCollegamento_lezioneIdB_fkey"
FOREIGN KEY ("lezioneIdB") REFERENCES "ArgomentoDidattico"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

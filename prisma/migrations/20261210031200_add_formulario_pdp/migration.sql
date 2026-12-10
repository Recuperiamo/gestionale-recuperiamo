-- AlterTable
ALTER TABLE "Client" ADD COLUMN "pdp" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ArgomentoDidattico"
ADD COLUMN "formularioStandardHtml" TEXT,
ADD COLUMN "formularioCompensativoHtml" TEXT;

ALTER TABLE "PushSubscription" ALTER COLUMN "clienteId" DROP NOT NULL;
ALTER TABLE "PushSubscription" ADD COLUMN "userId" INTEGER;
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "NotificaStaff" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL,
  "tipo" TEXT NOT NULL,
  "titolo" TEXT NOT NULL,
  "messaggio" TEXT NOT NULL,
  "link" TEXT NOT NULL,
  "lettaAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificaStaff_userId_fkey" FOREIGN KEY ("userId")
    REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "NotificaStaff_userId_createdAt_idx" ON "NotificaStaff"("userId", "createdAt");

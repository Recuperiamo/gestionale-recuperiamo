import type { Prisma, PrismaClient } from "@prisma/client";

export async function lezioniAccessibiliWhere(db: PrismaClient, clienteId: number): Promise<Prisma.LezioneWhereInput> {
  const argomenti = await db.assegnazioneArgomento.findMany({
    where: { clienteId },
    select: { argomentoId: true, esclusioni: { select: { lezioneId: true } } },
  });
  return {
    OR: [
      { assegnazioni: { some: { clienteId } } },
      ...argomenti.map(assegnazione => ({
        argomentoId: assegnazione.argomentoId,
        id: { notIn: assegnazione.esclusioni.map(esclusione => esclusione.lezioneId) },
      })),
    ],
  };
}

export async function studentePuoAccedereLezione(db: PrismaClient, lezioneId: number, clienteId: number) {
  if (!Number.isSafeInteger(clienteId) || clienteId <= 0) return false;
  const accesso = await lezioniAccessibiliWhere(db, clienteId);
  return !!(await db.lezione.findFirst({ where: { id: lezioneId, ...accesso }, select: { id: true } }));
}

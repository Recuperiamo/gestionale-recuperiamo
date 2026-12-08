import { prisma } from "./prisma";
import type { Prisma, PrismaClient } from "@prisma/client";

const webPush = require("web-push");
const db: PrismaClient = prisma;

export type EventoPush = "quiz" | "lezione" | "materiale";

const messaggiPush: Record<EventoPush, string> = {
  quiz: "Ti è stato assegnato un nuovo test.",
  lezione: "Ti è stata assegnata una nuova lezione.",
  materiale: "È stato caricato nuovo materiale nella tua aula.",
};

export async function inviaPushStudenti(clienteIds: number[], evento: EventoPush) {
  if (!clienteIds.length) return 0;
  return inviaPush({ clienteId: { in: clienteIds } }, messaggiPush[evento]);
}

export async function inviaPushStaff(userIds: number[], messaggio: string) {
  if (!userIds.length) return 0;
  return inviaPush({ userId: { in: userIds }, user: { role: { name: { in: ["admin", "operatore"] } } } }, messaggio);
}

async function inviaPush(where: Prisma.PushSubscriptionWhereInput, messaggio: string) {
  const subscriptions = await db.pushSubscription.findMany({
    where,
  });
  if (!subscriptions.length) return 0;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    console.error("[push] Configurazione VAPID mancante: notifiche conservate nella piattaforma.");
    return subscriptions.length;
  }
  webPush.setVapidDetails(subject, publicKey, privateKey);
  const payload = JSON.stringify({ title: "Recuperiamo", body: messaggio, url: "/notifiche" });
  const risultati = await Promise.all(subscriptions.map(async subscription => {
    try {
      await webPush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload, { TTL: 86400 });
      return true;
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await db.pushSubscription.deleteMany({ where: { id: subscription.id } });
      } else {
        console.error("[push] Invio non riuscito; la notifica rimane nella piattaforma.", status);
      }
      return false;
    }
  }));
  return risultati.filter(result => !result).length;
}

export async function creaNotificheStaffQuiz(
  tx: Prisma.TransactionClient,
  quizId: number,
  clienteId: number,
  evento: "quiz_avviato" | "quiz_consegnato",
) {
  const [quiz, cliente, staff] = await Promise.all([
    tx.quiz.findUniqueOrThrow({ where: { id: quizId }, select: { titolo: true } }),
    tx.client.findUniqueOrThrow({ where: { id: clienteId }, select: { nome: true, cognome: true, nomeReferente: true } }),
    tx.user.findMany({ where: { role: { name: { in: ["admin", "operatore"] } } }, select: { id: true } }),
  ]);
  const nome = [cliente.nome, cliente.cognome].filter(Boolean).join(" ") || cliente.nomeReferente;
  const titolo = evento === "quiz_avviato" ? "Test iniziato" : "Test consegnato";
  const messaggio = `${nome} ha ${evento === "quiz_avviato" ? "iniziato" : "consegnato"} il test ${quiz.titolo}.`;
  if (staff.length) {
    await tx.notificaStaff.createMany({
      data: staff.map(user => ({ userId: user.id, tipo: evento, titolo, messaggio, link: `/quiz?quizId=${quizId}` })),
    });
  }
  return { userIds: staff.map(user => user.id), messaggio };
}

export async function inviaPushStaffSenzaInterrompere(evento: { userIds: number[]; messaggio: string }) {
  try {
    const errori = await inviaPushStaff(evento.userIds, evento.messaggio);
    if (errori) console.error(`[push] ${errori} notifiche staff non consegnate; restano disponibili in piattaforma.`);
  } catch (error) {
    console.error("[push] Invio notifiche staff non riuscito; restano disponibili in piattaforma.", error);
  }
}

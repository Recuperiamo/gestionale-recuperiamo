import { prisma } from "./prisma";
import type { PrismaClient } from "@prisma/client";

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
  const subscriptions = await db.pushSubscription.findMany({
    where: { clienteId: { in: clienteIds } },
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
  const payload = JSON.stringify({ title: "Recuperiamo", body: messaggiPush[evento], url: "/notifiche" });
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

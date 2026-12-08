import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/authOptions";
import { prisma } from "../../../lib/prisma";
import type { PrismaClient } from "@prisma/client";

const db: PrismaClient = prisma;

function endpointValido(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      (url.hostname === "fcm.googleapis.com" || url.hostname === "updates.push.services.mozilla.com" ||
        url.hostname === "web.push.apple.com" || url.hostname.endsWith(".push.apple.com"));
  } catch {
    return false;
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const clienteId = Number(session?.user?.clienteId);
  if (session?.user?.role !== "cliente" || !clienteId) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const subscriptions = await db.pushSubscription.findMany({ where: { clienteId }, select: { endpoint: true } });
  return NextResponse.json({ endpoints: subscriptions.map(subscription => subscription.endpoint) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const clienteId = Number(session?.user?.clienteId);
  if (session?.user?.role !== "cliente" || !clienteId) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY || !process.env.VAPID_SUBJECT) {
    return NextResponse.json({ error: "Notifiche push non ancora configurate." }, { status: 503 });
  }
  const data = await req.json();
  if (!endpointValido(data.endpoint) || typeof data.keys?.p256dh !== "string" ||
      typeof data.keys?.auth !== "string" || data.keys.p256dh.length > 256 || data.keys.auth.length > 256) {
    return NextResponse.json({ error: "Iscrizione push non valida." }, { status: 400 });
  }
  await prisma.pushSubscription.upsert({
    where: { endpoint: data.endpoint },
    create: { clienteId, endpoint: data.endpoint, p256dh: data.keys.p256dh, auth: data.keys.auth },
    update: { clienteId, p256dh: data.keys.p256dh, auth: data.keys.auth },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const session = await getServerSession(authOptions);
  const clienteId = Number(session?.user?.clienteId);
  if (session?.user?.role !== "cliente" || !clienteId) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const { endpoint } = await req.json();
  if (!endpointValido(endpoint)) return NextResponse.json({ error: "Iscrizione push non valida." }, { status: 400 });
  await prisma.pushSubscription.deleteMany({ where: { clienteId, endpoint } });
  return NextResponse.json({ ok: true });
}

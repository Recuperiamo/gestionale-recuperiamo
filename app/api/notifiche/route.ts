import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { prisma } from "../../lib/prisma";
import { destinatarioNotifiche } from "../../lib/destinatarioNotifiche";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const destinatario = destinatarioNotifiche(session);
  if (!destinatario) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const cursorParam = new URL(req.url).searchParams.get("primaDi");
  const cursor = cursorParam === null ? null : Number(cursorParam);
  if (cursor !== null && (!Number.isSafeInteger(cursor) || cursor <= 0))
    return NextResponse.json({ error: "Pagina non valida" }, { status: 400 });
  const pagination = cursor === null ? {} : { id: { lt: cursor } };
  const [notifiche, nonLette] = destinatario.clienteId !== null
    ? await Promise.all([
      prisma.notificaStudente.findMany({ where: { clienteId: destinatario.clienteId, ...pagination }, orderBy: { id: "desc" }, take: 100 }),
      prisma.notificaStudente.count({ where: { clienteId: destinatario.clienteId, lettaAt: null } }),
    ])
    : await Promise.all([
      prisma.notificaStaff.findMany({ where: { userId: destinatario.userId, ...pagination }, orderBy: { id: "desc" }, take: 100 }),
      prisma.notificaStaff.count({ where: { userId: destinatario.userId, lettaAt: null } }),
    ]);
  return NextResponse.json({ notifiche, nonLette });
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  const destinatario = destinatarioNotifiche(session);
  if (!destinatario) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const body = await req.json();
  const id = Number(body.id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Notifica non valida" }, { status: 400 });
  const result = destinatario.clienteId !== null
    ? await prisma.notificaStudente.updateMany({ where: { id, clienteId: destinatario.clienteId, lettaAt: null }, data: { lettaAt: new Date() } })
    : await prisma.notificaStaff.updateMany({ where: { id, userId: destinatario.userId, lettaAt: null }, data: { lettaAt: new Date() } });
  return NextResponse.json({ aggiornate: result.count });
}

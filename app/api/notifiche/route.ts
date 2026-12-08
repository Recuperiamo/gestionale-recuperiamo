import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "../auth/[...nextauth]/authOptions";
import { prisma } from "../../lib/prisma";

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  const clienteId = Number(session?.user?.clienteId);
  if (session?.user?.role !== "cliente" || !clienteId) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const cursorParam = new URL(req.url).searchParams.get("primaDi");
  const cursor = cursorParam === null ? null : Number(cursorParam);
  if (cursor !== null && (!Number.isSafeInteger(cursor) || cursor <= 0))
    return NextResponse.json({ error: "Pagina non valida" }, { status: 400 });
  const [notifiche, nonLette] = await Promise.all([
    prisma.notificaStudente.findMany({ where: { clienteId, ...(cursor === null ? {} : { id: { lt: cursor } }) }, orderBy: { id: "desc" }, take: 100 }),
    prisma.notificaStudente.count({ where: { clienteId, lettaAt: null } }),
  ]);
  return NextResponse.json({ notifiche, nonLette });
}

export async function PATCH(req: Request) {
  const session = await getServerSession(authOptions);
  const clienteId = Number(session?.user?.clienteId);
  if (session?.user?.role !== "cliente" || !clienteId) return NextResponse.json({ error: "Non autorizzato" }, { status: 401 });
  const body = await req.json();
  const id = Number(body.id);
  if (!Number.isSafeInteger(id) || id <= 0) return NextResponse.json({ error: "Notifica non valida" }, { status: 400 });
  const result = await prisma.notificaStudente.updateMany({
    where: { id, clienteId, lettaAt: null },
    data: { lettaAt: new Date() },
  });
  return NextResponse.json({ aggiornate: result.count });
}

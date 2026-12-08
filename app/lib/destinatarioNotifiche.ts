import type { Session } from "next-auth";

export function destinatarioNotifiche(session: Session | null) {
  const role = session?.user?.role;
  const id = Number(role === "cliente" ? session?.user?.clienteId : session?.user?.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  if (role === "cliente") return { clienteId: id, userId: null };
  if (role === "admin" || role === "operatore") return { clienteId: null, userId: id };
  return null;
}

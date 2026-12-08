"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Navbar from "../components/Navbar";
import { FullPageSpinner } from "../components/Spinner";

type Notifica = { id: number; titolo: string; messaggio: string; link: string; lettaAt: string | null; createdAt: string };

function vapidKey(value: string) {
  const base64 = (value + "=".repeat((4 - value.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}

export default function NotifichePage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [items, setItems] = useState<Notifica[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pushState, setPushState] = useState<"checking" | "off" | "on" | "unsupported">("checking");
  const [pushMessage, setPushMessage] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/signin");
    if (status !== "authenticated") return;
    if (session?.user?.role !== "cliente") { router.replace("/profilo"); return; }
    fetch("/api/notifiche", { cache: "no-store" })
      .then(async r => { if (!r.ok) throw new Error("Impossibile caricare le notifiche."); return r.json(); })
      .then(data => { if (!Array.isArray(data.notifiche)) throw new Error("Risposta non valida."); setItems(data.notifiche); setHasMore(data.notifiche.length === 100); })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setPushState("unsupported");
      return;
    }
    navigator.serviceWorker.getRegistration("/").then(async registration => {
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription || Notification.permission !== "granted") { setPushState("off"); return; }
      const res = await fetch("/api/notifiche/push", { cache: "no-store" });
      if (!res.ok) throw new Error("Impossibile verificare lo stato delle notifiche push.");
      const data = await res.json();
      if (!Array.isArray(data.endpoints)) throw new Error("Risposta non valida.");
      setPushState(data.endpoints.includes(subscription.endpoint) ? "on" : "off");
    }).catch(() => { setPushState("off"); setPushMessage("Impossibile verificare lo stato delle notifiche push."); });
  }, [status, session, router]);

  async function loadMore() {
    setLoadingMore(true);
    setError("");
    try {
      const res = await fetch(`/api/notifiche?primaDi=${items[items.length - 1].id}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Impossibile caricare le altre notifiche.");
      const data = await res.json();
      if (!Array.isArray(data.notifiche)) throw new Error("Risposta non valida.");
      setItems(previous => [...previous, ...data.notifiche]);
      setHasMore(data.notifiche.length === 100);
    } catch (e) { setError(e instanceof Error ? e.message : "Impossibile caricare le altre notifiche."); }
    finally { setLoadingMore(false); }
  }

  async function activate() {
    setPushMessage("");
    try {
      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) throw new Error("Notifiche push non ancora configurate.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Permesso non concesso. Controlla le impostazioni del browser.");
      const registration = await navigator.serviceWorker.register("/sw.js");
      const subscription = await registration.pushManager.getSubscription() ||
        await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey(key) });
      const res = await fetch("/api/notifiche/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription.toJSON()) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossibile attivare le notifiche.");
      setPushState("on");
      setPushMessage("Notifiche push attivate su questo dispositivo.");
    } catch (e) { setPushMessage(e instanceof Error ? e.message : "Impossibile attivare le notifiche."); }
  }

  async function disable() {
    setPushMessage("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const res = await fetch("/api/notifiche/push", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) });
        if (!res.ok) throw new Error("Impossibile disattivare le notifiche.");
        if (!await subscription.unsubscribe()) throw new Error("Impossibile disattivare la sottoscrizione nel browser.");
      }
      setPushState("off");
      setPushMessage("Notifiche push disattivate su questo dispositivo.");
    } catch (e) { setPushMessage(e instanceof Error ? e.message : "Impossibile disattivare le notifiche."); }
  }

  async function open(item: Notifica) {
    try {
      const res = await fetch("/api/notifiche", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id }) });
      if (!res.ok) throw new Error("Impossibile aggiornare la notifica.");
      router.push(item.link);
    } catch (e) { setError(e instanceof Error ? e.message : "Impossibile aprire la notifica."); }
  }

  if (status === "loading" || loading) return <FullPageSpinner text="Carico le notifiche..." />;
  if (!session || session.user?.role !== "cliente") return null;
  return (
    <div style={{ minHeight: "100vh", background: "#f5f8ff" }}>
      <Navbar />
      <main style={{ maxWidth: 800, margin: "32px auto", padding: "24px", background: "#fff", borderRadius: 16 }}>
        <h1 style={{ fontSize: 26, fontWeight: 700, color: "#20489a" }}>Notifiche</h1>
        <div style={{ margin: "16px 0", padding: 16, background: "#f5f8ff", borderRadius: 10 }}>
          <strong>Notifiche push</strong>
          <p style={{ fontSize: 13, margin: "6px 0" }}>Su iPhone e iPad aggiungi prima la piattaforma alla schermata Home e aprila da lì.</p>
          {pushState === "checking" ? <p>Verifica delle notifiche push…</p> : pushState === "unsupported" ? <p>Il browser non supporta le notifiche push.</p> :
            <button type="button" onClick={pushState === "on" ? disable : activate} style={{ background: "#20489a", color: "#fff", padding: "8px 14px", borderRadius: 8 }}>
              {pushState === "on" ? "Disattiva su questo dispositivo" : "Attiva su questo dispositivo"}
            </button>}
          {pushMessage && <p role="status" style={{ fontSize: 13, marginTop: 8 }}>{pushMessage}</p>}
        </div>
        {error && <p role="alert" style={{ color: "#b91c1c" }}>{error}</p>}
        {!error && items.length === 0 && <p>Nessuna notifica.</p>}
        {items.map(item => (
          <button key={item.id} onClick={() => open(item)} style={{ display: "block", width: "100%", textAlign: "left", padding: 14, marginBottom: 8, border: "1px solid #dbe4f1", borderRadius: 10, background: item.lettaAt ? "#fff" : "#eef5ff" }}>
            <strong>{item.titolo}{!item.lettaAt && " · Nuova"}</strong>
            <div>{item.messaggio}</div>
            <small>{new Date(item.createdAt).toLocaleString("it-IT")}</small>
          </button>
        ))}
        {hasMore && <button type="button" onClick={loadMore} disabled={loadingMore}>{loadingMore ? "Caricamento…" : "Carica altre notifiche"}</button>}
      </main>
    </div>
  );
}

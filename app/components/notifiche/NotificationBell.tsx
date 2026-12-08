"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

export default function NotificationBell() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/notifiche", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (active) setCount(data.nonLette);
      } catch (error) {
        console.error("[notifiche] Impossibile aggiornare il contatore:", error);
        if (active) setCount(null);
      }
    }
    load();
    const timer = window.setInterval(load, 30000);
    window.addEventListener("focus", load);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", load); };
  }, []);

  return (
    <Link href="/notifiche" aria-label={count === null ? "Notifiche: contatore non disponibile" : `Notifiche: ${count} non lette`}
      style={{ color: "#fff", textDecoration: "none", padding: "8px", whiteSpace: "nowrap", fontSize: 18 }}>
      🔔{count !== null && count > 0 && <span style={{ fontSize: 11, background: "#dc2626", borderRadius: 10, padding: "2px 6px" }}>{count}</span>}
    </Link>
  );
}

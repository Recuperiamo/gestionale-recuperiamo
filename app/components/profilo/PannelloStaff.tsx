"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { pacchettiDaMonitorare, prossimeLezioni } from "../../utils/profilo";

type Summary = { count: number; details?: string[] };
type Pacchetto = {
  descrizione: string;
  oreResidue: number;
  cliente?: { nomeReferente?: string };
};
type Lezione = {
  orario: string;
  descrizione: string | null;
  pacchetto?: { cliente?: { nomeReferente?: string } };
};

export default function PannelloStaff() {
  const [pacchetti, setPacchetti] = useState<Summary | null>(null);
  const [richieste, setRichieste] = useState<Summary | null>(null);
  const [lezioni, setLezioni] = useState<Summary | null>(null);
  const [errori, setErrori] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setErrori([]);
    const results = await Promise.allSettled([
      fetch("/api/pacchetti", { cache: "no-store" }).then(async r => {
        if (!r.ok) throw new Error("pacchetti");
        const data = await r.json();
        if (!Array.isArray(data)) throw new Error("pacchetti");
        return pacchettiDaMonitorare(data);
      }),
      fetch("/api/modifiche", { cache: "no-store" }).then(async r => {
        if (!r.ok) throw new Error("richieste");
        const data = await r.json();
        if (!Array.isArray(data)) throw new Error("richieste");
        return data.filter(r => ["pending", "in_review"].includes(r.stato));
      }),
      fetch("/api/attivita", { cache: "no-store" }).then(async r => {
        if (!r.ok) throw new Error("lezioni");
        const data = await r.json();
        if (!Array.isArray(data)) throw new Error("lezioni");
        return prossimeLezioni(data);
      }),
    ]);

    if (results[0].status === "fulfilled") {
      const items = results[0].value;
      setPacchetti({
        count: items.length,
        details: items.slice(0, 3).map((p: Pacchetto) => `${p.cliente?.nomeReferente || "Cliente"} · ${p.descrizione} · ${p.oreResidue} h`),
      });
    } else {
      setPacchetti(null);
    }
    if (results[1].status === "fulfilled") setRichieste({ count: results[1].value.length });
    else setRichieste(null);
    if (results[2].status === "fulfilled") {
      const items = results[2].value;
      setLezioni({
        count: items.length,
        details: items.slice(0, 3).map((a: Lezione) => {
          const orario = new Date(a.orario).toLocaleString("it-IT", {
            timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
          });
          return `${orario} · ${a.descrizione || "Lezione"}${a.pacchetto?.cliente?.nomeReferente ? ` · ${a.pacchetto.cliente.nomeReferente}` : ""}`;
        }),
      });
    } else setLezioni(null);
    const nomi = ["pacchetti", "richieste", "lezioni"];
    setErrori(results.flatMap((result, index) => result.status === "rejected" ? [nomi[index]] : []));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <section style={{ marginBottom: 32 }}>
      <h2 style={{ margin: "0 0 14px", fontSize: 20, fontWeight: 700 }}>📊 Da tenere d'occhio</h2>
      {errori.length > 0 && (
        <div role="alert" style={{ color: "#b91c1c", marginBottom: 10, fontSize: 13 }}>
          Impossibile caricare: {errori.join(", ")}.{" "}
          <button type="button" onClick={load} style={{ textDecoration: "underline", cursor: "pointer" }}>Riprova</button>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
        <Link href="/richieste" style={cardStyle}>
          <strong>📋 Richieste di modifica</strong>
          <span>{richieste ? `${richieste.count} da gestire` : loading ? "Caricamento…" : "Non disponibili"}</span>
          <span style={hintStyle}>Apri richieste →</span>
        </Link>
        <Link href="/pacchetti" style={cardStyle}>
          <strong>📦 Pacchetti da monitorare</strong>
          <span>{pacchetti ? `${pacchetti.count} con poche ore residue` : loading ? "Caricamento…" : "Non disponibili"}</span>
          {pacchetti?.details?.map((detail, i) => <span key={i} style={hintStyle}>{detail}</span>)}
          <span style={hintStyle}>Apri pacchetti →</span>
        </Link>
        <Link href="/calendario" style={cardStyle}>
          <strong>📅 Prossime lezioni</strong>
          <span>{lezioni ? `${lezioni.count} nei prossimi 7 giorni` : loading ? "Caricamento…" : "Non disponibili"}</span>
          {lezioni?.details?.map((detail, i) => <span key={i} style={hintStyle}>{detail}</span>)}
          <span style={hintStyle}>Apri calendario →</span>
        </Link>
      </div>
    </section>
  );
}

const cardStyle: React.CSSProperties = {
  display: "flex", flexDirection: "column", gap: 6, padding: 16,
  border: "1px solid #dbe4f1", borderRadius: 12, background: "#f8faff",
  color: "#20489a", textDecoration: "none", fontSize: 14,
};
const hintStyle: React.CSSProperties = { color: "#64748b", fontSize: 12 };

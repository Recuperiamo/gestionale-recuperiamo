"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { lezioniDiOggi } from "../../utils/profilo";

type Attivita = {
  id: number;
  orario: string;
  durataOre: number | null;
  oreConsumate: number;
  stato: string | null;
  descrizione: string | null;
};

export default function AccessoLezioniOggi({ clienteId }: { clienteId?: number }) {
  const [attivita, setAttivita] = useState<Attivita[]>([]);
  const [video, setVideo] = useState<string | null>(null);
  const [errori, setErrori] = useState<string[]>([]);
  const [now, setNow] = useState(() => new Date());
  const [retry, setRetry] = useState(0);

  const load = useCallback(async (signal: AbortSignal) => {
    if (!clienteId) {
      setErrori(["Profilo cliente incompleto: contatta il personale."]);
      return;
    }
    const results = await Promise.allSettled([
      fetch("/api/attivita", { cache: "no-store", signal }).then(async r => {
        if (!r.ok) throw new Error("attivita");
        const data = await r.json();
        if (!Array.isArray(data)) throw new Error("attivita");
        return data;
      }),
      fetch(`/api/clienti/${clienteId}`, { cache: "no-store", signal }).then(async r => {
        if (!r.ok) throw new Error("cliente");
        const data = await r.json();
        return data.linkVideolezione || null;
      }),
    ]);
    if (signal.aborted) return;
    const errors: string[] = [];
    if (results[0].status === "fulfilled") setAttivita(results[0].value);
    else errors.push("Impossibile aggiornare le lezioni di oggi.");
    if (results[1].status === "fulfilled") setVideo(results[1].value);
    else {
      setVideo(null);
      errors.push("Impossibile caricare il link della videolezione.");
    }
    setErrori(errors);
    setNow(new Date());
  }, [clienteId]);

  useEffect(() => {
    let controller = new AbortController();
    const refresh = () => {
      controller.abort();
      controller = new AbortController();
      load(controller.signal);
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load, retry]);

  const lezioni: Attivita[] = lezioniDiOggi(attivita, now);
  useEffect(() => {
    if (!lezioni.length) return;
    const nextEnd = Math.min(...lezioni.map(a => {
      const durata = Number(a.durataOre ?? a.oreConsumate);
      return new Date(a.orario).getTime() + (Number.isFinite(durata) && durata > 0 ? durata : 1) * 3600000;
    }));
    const timer = window.setTimeout(() => setNow(new Date()), Math.max(0, nextEnd - Date.now()) + 10);
    return () => window.clearTimeout(timer);
  }, [attivita, now]);

  if (!lezioni.length && !errori.length) return null;

  return (
    <section style={{ marginBottom: 36 }}>
      {errori.length > 0 && (
        <div role="alert" style={{ color: "#b91c1c", marginBottom: 12, fontSize: 13 }}>
          {errori.join(" ")}{" "}
          <button type="button" onClick={() => setRetry(n => n + 1)} style={{ textDecoration: "underline", cursor: "pointer" }}>Riprova</button>
        </div>
      )}
      {lezioni.length > 0 && (
        <>
          <h2 style={{ margin: "0 0 14px", fontSize: 20, fontWeight: 700 }}>📚 Lezioni di oggi</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {lezioni.map(lezione => (
              <div key={lezione.id} style={{ padding: 16, background: "#f5f8ff", border: "1px solid #dbe4f1", borderRadius: 12 }}>
                <div style={{ fontWeight: 700, marginBottom: 12 }}>
                  {new Date(lezione.orario).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })}
                  {" · "}{lezione.descrizione || "Lezione"}
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {video
                    ? <a href={video} target="_blank" rel="noopener noreferrer" style={buttonStyle}>🎥 Videolezione</a>
                    : <span style={{ ...buttonStyle, background: "#e2e8f0", color: "#64748b" }}>🎥 Videolezione non disponibile</span>}
                  <Link href={`/lavagna/canvas?attivitaId=${lezione.id}`} style={buttonStyle}>🖊️ Lavagna</Link>
                  <Link href="/aula" style={buttonStyle}>📚 Aula</Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

const buttonStyle: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  background: "#20489a", color: "#fff", borderRadius: 8, padding: "9px 14px",
  fontSize: 13, fontWeight: 600, textDecoration: "none",
};

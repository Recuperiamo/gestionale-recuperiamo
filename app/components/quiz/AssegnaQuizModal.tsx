"use client";

import React, { useEffect, useState } from "react";

type Studente = { id: number; nomeReferente: string; nome: string | null; cognome: string | null };

export default function AssegnaQuizModal({ quizId, titolo, onClose }: {
  quizId: number;
  titolo: string;
  onClose: () => void;
}) {
  const [studenti, setStudenti] = useState<Studente[]>([]);
  const [assegnati, setAssegnati] = useState<number[]>([]);
  const [selezionati, setSelezionati] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [clientiRes, assegnazioniRes] = await Promise.all([
          fetch("/api/clienti?tipo=STUDENTE"), fetch(`/api/quiz/${quizId}/assegna`),
        ]);
        if (!clientiRes.ok) throw new Error("Impossibile caricare gli studenti.");
        const assigned = await assegnazioniRes.json();
        if (!assegnazioniRes.ok) throw new Error(assigned.error || "Impossibile caricare le assegnazioni.");
        const clienti = await clientiRes.json();
        if (!Array.isArray(clienti) || !Array.isArray(assigned)) throw new Error("Risposta non valida.");
        if (active) { setStudenti(clienti); setAssegnati(assigned); }
      } catch (e) {
        if (active) setErrore(e instanceof Error ? e.message : "Impossibile caricare le assegnazioni.");
      } finally { if (active) setLoading(false); }
    }
    load();
    return () => { active = false; };
  }, [quizId]);

  async function assegna() {
    setSaving(true);
    setErrore("");
    try {
      const res = await fetch(`/api/quiz/${quizId}/assegna`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteIds: selezionati }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossibile assegnare il test.");
      if (data.avviso) alert(data.avviso);
      onClose();
    } catch (e) {
      setErrore(e instanceof Error ? e.message : "Impossibile assegnare il test.");
    } finally { setSaving(false); }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="assegna-quiz-title" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 9000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "#fff", borderRadius: 12, padding: 24, width: 460, maxWidth: "100%", maxHeight: "80vh", overflowY: "auto" }}>
        <h2 id="assegna-quiz-title" style={{ fontSize: 18, fontWeight: 700, color: "#20489a" }}>Assegna test</h2>
        <p style={{ margin: "4px 0 16px", color: "#64748b" }}>{titolo}</p>
        {errore && <p role="alert" style={{ color: "#b91c1c" }}>{errore}</p>}
        {loading ? <p>Caricamento…</p> : studenti.map(studente => (
          <label key={studente.id} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: "1px solid #e2e8f0" }}>
            <input type="checkbox" disabled={assegnati.includes(studente.id)} checked={assegnati.includes(studente.id) || selezionati.includes(studente.id)}
              onChange={() => setSelezionati(prev => prev.includes(studente.id) ? prev.filter(id => id !== studente.id) : [...prev, studente.id])} />
            <span>{[studente.nome, studente.cognome].filter(Boolean).join(" ") || studente.nomeReferente}{assegnati.includes(studente.id) ? " · già assegnato" : ""}</span>
          </label>
        ))}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
          <button type="button" onClick={onClose}>Annulla</button>
          <button type="button" onClick={assegna} disabled={loading || saving || !selezionati.length} style={{ background: "#20489a", color: "#fff", padding: "8px 14px", borderRadius: 8 }}>
            {saving ? "Assegnazione…" : "Assegna"}
          </button>
        </div>
      </div>
    </div>
  );
}

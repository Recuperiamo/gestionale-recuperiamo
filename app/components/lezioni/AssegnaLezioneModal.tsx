"use client";

import { useEffect, useState } from "react";

type Studente = { id: number; tipo: string; nomeReferente: string };

export default function AssegnaLezioneModal({ lezione, onClose, onSaved }: {
  lezione: { id: number; titolo: string };
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [studenti, setStudenti] = useState<Studente[]>([]);
  const [selezionati, setSelezionati] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState("");
  const [caricamentoOk, setCaricamentoOk] = useState(false);

  useEffect(() => {
    let active = true;
    async function carica() {
      setLoading(true);
      setCaricamentoOk(false);
      setErrore("");
      try {
        const [clientiResponse, assegnazioniResponse] = await Promise.all([
          fetch("/api/clienti", { credentials: "include" }),
          fetch(`/api/lezioni/${lezione.id}/assegna`, { credentials: "include" }),
        ]);
        if (!clientiResponse.ok) throw new Error("Impossibile caricare gli studenti.");
        if (!assegnazioniResponse.ok) throw new Error("Impossibile caricare le assegnazioni.");
        const [clienti, ids] = await Promise.all([clientiResponse.json(), assegnazioniResponse.json()]);
        if (!Array.isArray(clienti) || clienti.some(c => !Number.isSafeInteger(c?.id) || c.id <= 0 ||
              typeof c.tipo !== "string" || typeof c.nomeReferente !== "string") || !Array.isArray(ids) ||
            ids.some(id => !Number.isSafeInteger(id) || id <= 0))
          throw new Error("Risposta non valida durante il caricamento delle assegnazioni.");
        if (!active) return;
        setStudenti(clienti.filter(c => c.tipo === "STUDENTE" || c.tipo === "studente"));
        setSelezionati(ids);
        setCaricamentoOk(true);
      } catch (error) {
        if (active) setErrore(error instanceof Error ? error.message : "Impossibile caricare le assegnazioni.");
      } finally {
        if (active) setLoading(false);
      }
    }
    carica();
    return () => { active = false; };
  }, [lezione.id]);

  function toggle(id: number) {
    setSelezionati(previous => previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id]);
  }

  async function handleSave() {
    setSaving(true);
    setErrore("");
    try {
      const res = await fetch(`/api/lezioni/${lezione.id}/assegna`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteIds: selezionati }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Impossibile salvare le assegnazioni.");
      if (data.avviso) alert(data.avviso);
      onSaved?.();
      onClose();
    } catch (error) {
      setErrore(error instanceof Error ? error.message : "Impossibile salvare le assegnazioni.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div role="dialog" aria-modal="true" aria-labelledby="assegna-lezione-titolo" style={{ background: "#fff", borderRadius: 12, padding: 28, width: 460, maxWidth: "95vw", maxHeight: "80vh", overflowY: "auto" }}>
        <h3 id="assegna-lezione-titolo" style={{ margin: "0 0 4px", color: "#1e1b4b" }}>Assegna lezione</h3>
        <p style={{ margin: "0 0 16px", color: "#6b7280", fontSize: 13 }}>{lezione.titolo}</p>
        <p style={{ color: "#6b7280", fontSize: 13 }}>Qui gestisci le assegnazioni singole. L’accesso tramite argomento si gestisce separatamente.</p>
        {errore && <p role="alert" style={{ color: "#b91c1c" }}>{errore}</p>}
        {!loading && caricamentoOk && studenti.length === 0 && <p>Nessuno studente disponibile.</p>}
        {loading ? <p>Carico...</p> : studenti.map(studente => (
          <label key={studente.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid #e5e7eb", cursor: "pointer" }}>
            <input type="checkbox" checked={selezionati.includes(studente.id)} onChange={() => toggle(studente.id)} />
            <span style={{ fontSize: 14, color: "#1e1b4b" }}>{studente.nomeReferente}</span>
          </label>
        ))}
        <div style={{ display: "flex", gap: 8, marginTop: 20, justifyContent: "flex-end" }}>
          <button type="button" onClick={onClose} disabled={saving} style={{ background: "#fff", color: "#374151", border: "1px solid #d1d5db", borderRadius: 8, padding: "8px 14px", cursor: "pointer", fontSize: 14 }}>Annulla</button>
          <button type="button" onClick={handleSave} disabled={saving || loading || !caricamentoOk} style={{ background: "#4f46e5", color: "#fff", border: "none", borderRadius: 8, padding: "8px 18px", cursor: "pointer", fontSize: 14, fontWeight: 600 }}>{saving ? "Salvo..." : "Salva"}</button>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";

type Studente = { id: number; tipo: string; nomeReferente: string };
type Lezione = { id: number; titolo: string; assegnazioni: { clienteId: number }[] };
type Assegnazione = { clienteId: number; esclusioni: { lezioneId: number }[] };
type Dettagli = { nome: string; lezioni: Lezione[]; assegnazioni: Assegnazione[] };

export default function AssegnaArgomentoModal({ argomento, onClose }: {
  argomento: { id: number; nome: string };
  onClose: () => void;
}) {
  const [studenti, setStudenti] = useState<Studente[]>([]);
  const [dettagli, setDettagli] = useState<Dettagli | null>(null);
  const [studenteId, setStudenteId] = useState<number | null>(null);
  const [assegnato, setAssegnato] = useState(true);
  const [esclusioni, setEsclusioni] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    let active = true;
    async function carica() {
      try {
        const [clientiResponse, argomentoResponse] = await Promise.all([
          fetch("/api/clienti", { credentials: "include" }),
          fetch(`/api/argomenti/${argomento.id}/assegna`, { credentials: "include" }),
        ]);
        if (!clientiResponse.ok || !argomentoResponse.ok) throw new Error("Impossibile caricare studenti e assegnazioni.");
        const [clienti, dati]: [Studente[], Dettagli] = await Promise.all([clientiResponse.json(), argomentoResponse.json()]);
        if (!Array.isArray(clienti) || clienti.some(c => !Number.isSafeInteger(c?.id) || typeof c.tipo !== "string" || typeof c.nomeReferente !== "string") ||
            typeof dati?.nome !== "string" || !Array.isArray(dati.lezioni) || !Array.isArray(dati.assegnazioni) ||
            dati.lezioni.some(l => !Number.isSafeInteger(l?.id) || typeof l.titolo !== "string" || !Array.isArray(l.assegnazioni) || l.assegnazioni.some(a => !Number.isSafeInteger(a.clienteId))) ||
            dati.assegnazioni.some(a => !Number.isSafeInteger(a?.clienteId) || !Array.isArray(a.esclusioni) || a.esclusioni.some(e => !Number.isSafeInteger(e.lezioneId)))) {
          throw new Error("Risposta non valida durante il caricamento delle assegnazioni.");
        }
        if (active) {
          setStudenti(clienti.filter(c => c.tipo.toUpperCase() === "STUDENTE"));
          setDettagli(dati);
        }
      } catch (error) {
        if (active) setErrore(error instanceof Error ? error.message : "Impossibile caricare le assegnazioni.");
      } finally {
        if (active) setLoading(false);
      }
    }
    carica();
    return () => { active = false; };
  }, [argomento.id]);

  function scegliStudente(id: number | null) {
    setStudenteId(id);
    const precedente = dettagli?.assegnazioni.find(a => a.clienteId === id);
    setAssegnato(true);
    setEsclusioni(precedente?.esclusioni.map(e => e.lezioneId) ?? []);
    setErrore("");
  }

  async function salva() {
    if (studenteId === null) return;
    setSaving(true);
    setErrore("");
    try {
      const response = await fetch(`/api/argomenti/${argomento.id}/assegna`, {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clienteId: studenteId, assegnato, esclusioni: assegnato ? esclusioni : [] }),
      });
      const data = await response.json();
      if (!response.ok || data.ok !== true) throw new Error(data.error || "Impossibile salvare l'assegnazione.");
      if (data.avviso) alert(data.avviso);
      onClose();
    } catch (error) {
      setErrore(error instanceof Error ? error.message : "Impossibile salvare l'assegnazione.");
    } finally {
      setSaving(false);
    }
  }

  const precedente = dettagli?.assegnazioni.find(a => a.clienteId === studenteId);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div role="dialog" aria-modal="true" aria-labelledby="assegna-argomento-titolo" style={{ background: "#fff", borderRadius: 12, padding: 28, width: 520, maxWidth: "95vw", maxHeight: "85vh", overflowY: "auto" }}>
        <h3 id="assegna-argomento-titolo" style={{ margin: "0 0 4px", color: "#1e1b4b" }}>Assegna argomento</h3>
        <p style={{ margin: "0 0 16px", color: "#6b7280" }}>{argomento.nome}</p>
        {errore && <p role="alert" style={{ color: "#b91c1c" }}>{errore}</p>}
        {loading ? <p>Carico...</p> : dettagli && <>
          <label htmlFor="studente-argomento">Studente</label>
          <select id="studente-argomento" value={studenteId ?? ""} disabled={saving} onChange={e => scegliStudente(e.target.value ? Number(e.target.value) : null)} style={{ display: "block", width: "100%", padding: 8, margin: "6px 0 14px" }}>
            <option value="">Seleziona uno studente</option>
            {studenti.map(s => <option key={s.id} value={s.id}>{s.nomeReferente}{dettagli.assegnazioni.some(a => a.clienteId === s.id) ? " · assegnato" : ""}</option>)}
          </select>
          {studenteId !== null && <>
            <label style={{ display: "block", fontWeight: 600, marginBottom: 10 }}>
              <input type="checkbox" checked={assegnato} disabled={saving} onChange={e => setAssegnato(e.target.checked)} /> Assegna questo argomento
            </label>
            {precedente && <p style={{ fontSize: 13 }}>L’argomento è già assegnato a questo studente.</p>}
            <p style={{ fontSize: 13 }}>Le nuove lezioni dell’argomento saranno incluse automaticamente. Le lezioni assegnate singolarmente rimangono accessibili anche se escluse qui.</p>
            <fieldset disabled={!assegnato || saving} style={{ border: "1px solid #e5e7eb", borderRadius: 8 }}>
              <legend>Lezioni incluse nell’argomento</legend>
              {dettagli.lezioni.length === 0 && <p>Nessuna lezione presente: quelle aggiunte in futuro saranno incluse.</p>}
              {dettagli.lezioni.map(l => <label key={l.id} style={{ display: "block", padding: "6px 0" }}>
                <input type="checkbox" checked={!esclusioni.includes(l.id)} onChange={() => setEsclusioni(prev => prev.includes(l.id) ? prev.filter(id => id !== l.id) : [...prev, l.id])} /> {l.titolo}
                {l.assegnazioni.some(a => a.clienteId === studenteId) && <span style={{ color: "#6b7280", fontSize: 12 }}> · assegnata anche singolarmente</span>}
              </label>)}
            </fieldset>
          </>}
        </>}
        <div style={{ display: "flex", gap: 8, marginTop: 20, justifyContent: "flex-end" }}>
          <button type="button" onClick={onClose} disabled={saving}>Annulla</button>
          <button type="button" onClick={salva} disabled={saving || loading || !dettagli || studenteId === null}>{saving ? "Salvo..." : "Salva"}</button>
        </div>
      </div>
    </div>
  );
}

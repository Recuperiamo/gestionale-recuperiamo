// @ts-nocheck
"use client";
import { useState, useEffect, useRef } from "react";
import QuizPlayer from "./QuizPlayer";
import AssegnaQuizModal from "./AssegnaQuizModal";
import StatiStudenti from "./StatiStudenti";
import Spinner from "../Spinner";
import { renderInlineMathHtml } from "./inlineMath";
import { useQuizNavigation } from "./useQuizNavigation";

type TipoDomanda = "mcq" | "vero_falso" | "testo_libero" | "completamento";
type ModalitaQuiz = "test" | "esercitazione";

interface FiguraDomanda {
  svg: string;
  alt: string;
}

interface Domanda {
  tipo: TipoDomanda;
  testo: string;
  figura?: FiguraDomanda;
  opzioni?: string[];
  rispostaCorretta?: string;
  rispostaAttesa?: string;
  peso?: number;
  griglia?: Partial<Record<'completo' | 'incompleto' | 'parziale' | 'insufficiente', string>>;
}

interface LezioneRef {
  id: number;
  titolo: string;
  materia: string;
}

interface QuizItem {
  id: number;
  titolo: string;
  modalita: ModalitaQuiz;
  domande: Domanda[];
  createdAt: string;
  lezioni: { lezione: LezioneRef }[];
  _count?: { tentativi: number };
}

interface Tentativo {
  id: number;
  quizId: number;
  clienteId: number;
  risposte: Record<string, string>;
  punteggio: number | null;
  totaleAutomatico: number | null;
  correzioneManuale: Record<string, { livello?: string; corretto?: boolean; nota?: string }> | null;
  allegati?: string[] | null;
  completatoAt: string;
  cliente: { id: number; nomeReferente: string; nome?: string; cognome?: string };
}

const TIPI: { value: TipoDomanda; label: string }[] = [
  { value: "mcq", label: "Scelta multipla" },
  { value: "vero_falso", label: "Vero / Falso" },
  { value: "completamento", label: "Completamento" },
  { value: "testo_libero", label: "Testo libero (manuale)" },
];

const MATERIE_ORDER = ["Matematica","Fisica","Chimica","Biologia","Informatica","Italiano","Latino","Storia","Filosofia","Inglese","Scienze","Generale"];
const MATERIE_COLORI: Record<string, string> = {
  Matematica:"#4f46e5", Fisica:"#7c3aed", Chimica:"#059669",
  Biologia:"#0891b2", Informatica:"#0369a1", Italiano:"#b45309",
  Latino:"#78350f", Storia:"#92400e", Filosofia:"#6d28d9",
  Inglese:"#be185d", Scienze:"#065f46", Generale:"#374151",
};
function colore(materia: string) { return MATERIE_COLORI[materia] || "#4f46e5"; }

const LIVELLI_ORDER = ['completo', 'incompleto', 'parziale', 'insufficiente'] as const;
type Livello = typeof LIVELLI_ORDER[number];
const LIVELLI: Record<Livello, { label: string; pct: number; color: string; desc: string }> = {
  completo:      { label: 'Completo',      pct: 100, color: '#12753a', desc: 'Risposta esaustiva, corretta e ben strutturata' },
  incompleto:    { label: 'Incompleto',    pct: 70,  color: '#0369a1', desc: 'Sufficiente — corretta nei concetti chiave, ma manca qualcosa (un passaggio, un esempio, un approfondimento)' },
  parziale:      { label: 'Parziale',      pct: 35,  color: '#d97706', desc: 'Insufficiente — qualche elemento corretto ma con lacune o errori significativi' },
  insufficiente: { label: 'Insufficiente', pct: 0,   color: '#c62828', desc: 'Assente, errata o del tutto fuori tema' },
};

const s = {
  btn: (color = "#1cb0f6") => ({
    background: color, color: "#fff", border: "none", borderRadius: 7,
    padding: "7px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer",
  }),
  btnOutline: {
    background: "#fff", color: "#20489a", border: "1.5px solid #dbe4f1", borderRadius: 7,
    padding: "7px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer",
  },
  input: {
    display: "block", width: "100%", border: "1.5px solid #dbe4f1", borderRadius: 8,
    padding: "8px 12px", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box" as const,
  },
  label: { display: "flex" as const, flexDirection: "column" as const, fontSize: 12, fontWeight: 700, color: "#20489a", gap: 4 },
};

function domandaVuota(): Domanda {
  return { tipo: "mcq", testo: "", opzioni: ["", "", "", ""], rispostaCorretta: "" };
}

// ── Editor singola domanda ────────────────────────────────────────────────────
function DomandaEditor({ d, idx, modalita, onChange, onRemove }: {
  d: Domanda; idx: number;
  modalita: ModalitaQuiz;
  onChange: (updated: Domanda) => void;
  onRemove: () => void;
}) {
  const set = (patch: Partial<Domanda>) => onChange({ ...d, ...patch });

  return (
    <div style={{ background: "#f8faff", border: "1.5px solid #dbe4f1", borderRadius: 10, padding: "14px 16px", position: "relative" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: "#20489a" }}>Domanda {idx + 1}</span>
        <button onClick={onRemove} style={{ background: "#ffebee", color: "#c62828", border: "none", borderRadius: 6, padding: "3px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Rimuovi</button>
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
        <label style={{ ...s.label, flex: 1 }}>
          Tipo
          <select value={d.tipo} onChange={e => {
            const tipo = e.target.value as TipoDomanda;
            const patch: Partial<Domanda> = { tipo, rispostaCorretta: "" };
            if (tipo === "mcq") patch.opzioni = ["", "", "", ""];
            else delete (patch as any).opzioni;
            set(patch);
          }} style={s.input}>
            {TIPI.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          </select>
        </label>
      </div>

      <label style={{ ...s.label, marginBottom: 10 }}>
        Testo della domanda
        <textarea value={d.testo} onChange={e => set({ testo: e.target.value })}
          rows={2} style={{ ...s.input, resize: "vertical" as const }} placeholder="Scrivi la domanda..." />
      </label>

      {d.tipo === "mcq" && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#20489a", marginBottom: 6 }}>Opzioni (seleziona quella corretta)</div>
          {(d.opzioni || []).map((op, oi) => (
            <div key={oi} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
              <input type="radio" name={`corr-${idx}`} checked={d.rispostaCorretta === op && op !== ""}
                onChange={() => set({ rispostaCorretta: op })}
                style={{ accentColor: "#1cb0f6", width: 16, height: 16, flexShrink: 0 }} />
              <input value={op} onChange={e => {
                const nuove = [...(d.opzioni || [])];
                const wasCorrect = d.rispostaCorretta === op;
                nuove[oi] = e.target.value;
                set({ opzioni: nuove, rispostaCorretta: wasCorrect ? e.target.value : d.rispostaCorretta });
              }} style={{ ...s.input, flex: 1 }} placeholder={`Opzione ${oi + 1}`} />
              {(d.opzioni || []).length > 2 && (
                <button onClick={() => {
                  const nuove = (d.opzioni || []).filter((_, i) => i !== oi);
                  set({ opzioni: nuove, rispostaCorretta: d.rispostaCorretta === op ? "" : d.rispostaCorretta });
                }} style={{ background: "transparent", border: "none", color: "#aaa", cursor: "pointer", fontSize: 16 }}>✕</button>
              )}
            </div>
          ))}
          {(d.opzioni || []).length < 6 && (
            <button onClick={() => set({ opzioni: [...(d.opzioni || []), ""] })}
              style={{ ...s.btnOutline, fontSize: 12, padding: "4px 12px", marginTop: 4 }}>+ Aggiungi opzione</button>
          )}
          {!d.rispostaCorretta && <p style={{ fontSize: 11, color: "#e07000", marginTop: 6 }}>Seleziona la risposta corretta.</p>}
        </div>
      )}

      {d.tipo === "mcq" && (
        <label style={{ ...s.label, marginBottom: 10 }}>
          Spiegazione risposta corretta
          <span style={{ fontWeight: 400, color: "#6b7280", fontSize: 11, marginLeft: 4 }}>
            {modalita === "esercitazione" ? "(obbligatoria; mostrata dopo il tentativo dello studente)" : "(opzionale — pre-compila la nota di correzione per le risposte errate)"}
          </span>
          <textarea value={d.rispostaAttesa || ""} onChange={e => set({ rispostaAttesa: e.target.value })}
            rows={2} style={{ ...s.input, resize: "vertical" as const }} placeholder="Spiega perché questa è la risposta corretta e le altre no..." />
        </label>
      )}

      {d.tipo === "vero_falso" && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#20489a", marginBottom: 6 }}>Risposta corretta</div>
          <div style={{ display: "flex", gap: 16 }}>
            {["vero", "falso"].map(v => (
              <label key={v} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", fontSize: 13 }}>
                <input type="radio" checked={d.rispostaCorretta === v} onChange={() => set({ rispostaCorretta: v })}
                  style={{ accentColor: "#1cb0f6" }} />
                {v.charAt(0).toUpperCase() + v.slice(1)}
              </label>
            ))}
          </div>
        </div>
      )}

      {d.tipo === "vero_falso" && (
        <label style={{ ...s.label, marginBottom: 10 }}>
          Spiegazione
          <span style={{ fontWeight: 400, color: "#6b7280", fontSize: 11, marginLeft: 4 }}>
            {modalita === "esercitazione" ? "(obbligatoria; mostrata dopo il tentativo dello studente)" : "(opzionale — pre-compila la nota di correzione per le risposte errate)"}
          </span>
          <textarea value={d.rispostaAttesa || ""} onChange={e => set({ rispostaAttesa: e.target.value })}
            rows={2} style={{ ...s.input, resize: "vertical" as const }} placeholder="Spiega perché l'affermazione è vera/falsa..." />
        </label>
      )}

      {d.tipo === "completamento" && (
        <label style={{ ...s.label, marginBottom: 10 }}>
          Risposta di riferimento
          <span style={{ fontWeight: 400, color: "#6b7280", fontSize: 11, marginLeft: 4 }}>
            {modalita === "esercitazione" ? "(obbligatoria; mostrata dopo il tentativo dello studente)" : "(visibile al docente in fase di correzione — non usata per auto-grading)"}
          </span>
          <input value={d.rispostaAttesa || ""} onChange={e => set({ rispostaAttesa: e.target.value })}
            style={s.input} placeholder="Es. covalente, ibridati, adiacente..." />
        </label>
      )}

      {d.tipo === "testo_libero" && (
        <div>
          <label style={{ ...s.label, marginBottom: 12 }}>
            {modalita === "esercitazione" ? "Soluzione svolta" : "Risposta di riferimento"}
            <span style={{ fontWeight: 400, color: "#6b7280", fontSize: 11, marginLeft: 4 }}>
              {modalita === "esercitazione" ? "(obbligatoria; mostrata allo studente dopo il suo tentativo)" : "(visibile solo al docente in fase di correzione — non usata per auto-grading)"}
            </span>
            <textarea value={d.rispostaAttesa || ""} onChange={e => set({ rispostaAttesa: e.target.value })}
              rows={3} style={{ ...s.input, resize: "vertical" as const }} placeholder="Es. Descrivi i passaggi A, B, C. Accettato anche citare solo A e B se motivato." />
          </label>
          <label style={{ ...s.label, marginBottom: 12 }}>
            Peso domanda
            <span style={{ fontWeight: 400, color: "#6b7280", fontSize: 11, marginLeft: 4 }}>(default 1 — aumenta per domande più complesse)</span>
            <input type="number" min={1} max={10} value={d.peso ?? 1}
              onChange={e => set({ peso: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })}
              style={{ ...s.input, width: 72 }} />
          </label>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#20489a", marginBottom: 6 }}>
              Griglia di valutazione <span style={{ fontWeight: 400, color: "#6b7280", fontSize: 11 }}>(opzionale — criteri specifici per questa domanda)</span>
            </div>
            {LIVELLI_ORDER.map(livello => (
              <div key={livello} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 5 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: LIVELLI[livello].color, minWidth: 90, textAlign: "right", flexShrink: 0 }}>
                  {LIVELLI[livello].label}
                </span>
                <input value={d.griglia?.[livello] ?? ""}
                  onChange={e => set({ griglia: { ...d.griglia, [livello]: e.target.value } })}
                  style={{ ...s.input, fontSize: 11 }}
                  placeholder={LIVELLI[livello].desc} />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Correzione tentativo ──────────────────────────────────────────────────────
function TentativoDetail({ tentativo, domande, onCorrezione, onAzzerato, quizTitolo }: {
  tentativo: Tentativo;
  domande: Domanda[];
  onCorrezione: (tid: number, correzione: Record<string, { livello?: string; nota?: string }>, punteggio: number | null) => void;
  onAzzerato: (tid: number) => void;
  quizTitolo?: string;
}) {
  const [corr, setCorr] = useState<Record<string, { livello?: string; corretto?: boolean; nota?: string }>>(
    () => (tentativo.correzioneManuale ? { ...(tentativo.correzioneManuale as Record<string, any>) } : {})
  );
  const [saving, setSaving] = useState(false);
  const [azzerando, setAzzerando] = useState(false);
  const [notaPopupIdx, setNotaPopupIdx] = useState<number | null>(null);
  const risposte = tentativo.risposte as Record<string, string>;

  const nomeStu = [tentativo.cliente.nomeReferente, tentativo.cliente.nome, tentativo.cliente.cognome]
    .filter(Boolean).join(" ");

  const isManualeFn = (d: Domanda) => d.tipo === "testo_libero" || (d.tipo === "completamento" && !d.rispostaCorretta?.trim());
  const hasManuali = domande.some(isManualeFn);
  const nManuali = domande.filter(isManualeFn).length;
  const hasWrongAuto = domande.some((d, i) => {
    if (isManualeFn(d)) return false;
    const r = risposte[String(i)];
    return !!r && String(r).trim() !== String(d.rispostaCorretta).trim();
  });
  const nCorretteManuali = domande.filter((d, i) => isManualeFn(d) && (corr[String(i)]?.livello !== undefined || typeof corr[String(i)]?.corretto === "boolean")).length;
  const correzioneParziale = nCorretteManuali < nManuali;

  function esportaRisultati() {
    const TIPI_LABEL: Record<string, string> = { mcq: "Scelta multipla", vero_falso: "Vero / Falso", completamento: "Completamento", testo_libero: "Risposta aperta" };
    const LIVELLO_LABEL: Record<string, string> = { completo: "Completo (100%)", incompleto: "Incompleto (70%)", parziale: "Parziale (35%)", insufficiente: "Insufficiente (0%)" };
    const dataConsegna = new Date(tentativo.completatoAt).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const pct = tentativo.punteggio;

    let qHtml = "";
    domande.forEach((d, i) => {
      const risposta = risposte[String(i)];
      const corrInfo = tentativo.correzioneManuale?.[String(i)];
      const isManuale = isManualeFn(d);
      let autoOk: boolean | null = null;
      if (!isManuale && risposta) autoOk = String(risposta).trim() === String(d.rispostaCorretta).trim();

      let esitoHtml = "";
      if (!isManuale) {
        esitoHtml = autoOk
          ? `<span class="ok">✓ Corretta</span>`
          : `<span class="ko">✗ Errata</span>${d.rispostaCorretta ? ` &nbsp;—&nbsp; risposta corretta: <strong>${d.rispostaCorretta}</strong>` : ""}`;
      } else if (corrInfo?.livello) {
        esitoHtml = `Valutazione: <strong>${LIVELLO_LABEL[corrInfo.livello] || corrInfo.livello}</strong>`;
      } else if (typeof corrInfo?.corretto === "boolean") {
        esitoHtml = corrInfo.corretto ? `<span class="ok">✓ Corretta</span>` : `<span class="ko">✗ Errata</span>`;
      } else {
        esitoHtml = `<span class="wait">⏳ In attesa di correzione</span>`;
      }

      const notaHtml = corrInfo?.nota
        ? `<div class="nota">Nota del docente: ${corrInfo.nota.replace(/\n/g, "<br>")}</div>`
        : (isManuale && !corrInfo ? `<div class="corr-box"><span class="placeholder">Spazio correzione manuale</span></div>` : "");

      qHtml += `
      <div class="domanda">
        <div class="d-header">Domanda ${i + 1} &middot; ${TIPI_LABEL[d.tipo] || d.tipo}</div>
        <div class="d-testo">${renderInlineMathHtml(d.testo)}</div>
        <div class="riga"><strong>Risposta:</strong> ${risposta ? `<span class="ans">${risposta}</span>` : "<em>non risposto</em>"}</div>
        <div class="riga">${esitoHtml}</div>
        ${notaHtml}
      </div>`;
    });

    const puntBg = pct === null ? "#fef3c7" : pct >= 60 ? "#d1fae5" : "#fee2e2";
    const puntColor = pct === null ? "#92400e" : pct >= 60 ? "#12753a" : "#c62828";
    const puntTesto = pct === null ? "In correzione" : `${pct.toFixed(0)}%`;

    const html = `<!DOCTYPE html>
<html lang="it"><head><meta charset="UTF-8">
<title>Risultati — ${nomeStu}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: Arial, sans-serif; max-width: 820px; margin: 0 auto; padding: 28px 24px; color: #1a1a1a; font-size: 14px; }
  h1 { font-size: 22px; color: #20489a; margin: 0 0 4px; }
  .meta { color: #6b7280; font-size: 13px; margin-bottom: 16px; }
  .badge { display: inline-block; padding: 5px 18px; border-radius: 20px; font-weight: 700; font-size: 15px; margin-bottom: 20px; background: ${puntBg}; color: ${puntColor}; }
  hr { border: none; border-top: 1px solid #e5e7eb; margin: 0 0 20px; }
  .domanda { border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 16px; margin-bottom: 14px; break-inside: avoid; }
  .d-header { font-size: 12px; color: #6b7280; margin-bottom: 5px; }
  .d-testo { font-size: 15px; font-weight: 700; color: #20489a; margin-bottom: 8px; line-height: 1.45; }
  .quiz-math-vector { position: relative; display: inline-block; white-space: nowrap; }
  .quiz-math-vector::before { content: "→"; position: absolute; left: 0; right: 0; top: -0.36em; font-size: 0.78em; line-height: 1; text-align: center; }
  .quiz-math-root { display: inline-flex; align-items: flex-start; vertical-align: middle; white-space: nowrap; }
  .quiz-math-root-symbol { align-self: flex-end; padding-right: 0.03em; font-size: 1.28em; line-height: 1; }
  .quiz-math-root-content { margin-top: 0.08em; padding: 0 0.04em; border-top: 1.5px solid currentColor; line-height: 1.2; }
  .riga { margin-bottom: 5px; line-height: 1.4; }
  .ans { font-weight: 600; }
  .ok { color: #12753a; font-weight: 700; }
  .ko { color: #c62828; font-weight: 700; }
  .wait { color: #92400e; }
  .nota { margin-top: 8px; background: #f3f0ff; border-left: 3px solid #7c3aed; padding: 7px 12px; border-radius: 0 6px 6px 0; font-style: italic; color: #4c1d95; font-size: 13px; white-space: pre-wrap; }
  .corr-box { margin-top: 8px; border: 1px dashed #c3d9f0; border-radius: 6px; min-height: 56px; padding: 8px 12px; background: #f8faff; }
  .placeholder { color: #aaa; font-size: 12px; }
  @media print { body { padding: 12px; } }
</style>
</head><body>
  <h1>${nomeStu}</h1>
  <div class="meta">${quizTitolo ? `${quizTitolo} &nbsp;&middot;&nbsp; ` : ""}Consegnato: ${dataConsegna}</div>
  <div class="badge">${puntTesto}</div>
  <hr>
  ${qHtml}
</body></html>`;

    const win = window.open("", "_blank");
    if (win) { win.document.write(html); win.document.close(); }
  }

  async function salvaCorrezione() {
    if (correzioneParziale) {
      const mancanti = nManuali - nCorretteManuali;
      const ok = confirm(
        `Stai salvando una correzione incompleta: ${mancanti} domanda${mancanti > 1 ? " aperta non è ancora stata valutata" : " aperte non sono ancora state valutate"}.\n\nIl punteggio finale sarà provvisorio e potrà cambiare quando completerai la correzione.\n\nVuoi salvare comunque?`
      );
      if (!ok) return;
    }
    setSaving(true);
    try {
      const response = await fetch(`/api/quiz/${tentativo.quizId}/tentativo/${tentativo.id}`, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ correzioneManuale: corr }),
      });
      if (!response.ok) throw new Error("Impossibile salvare la correzione.");
      const aggiornato = await response.json();
      onCorrezione(tentativo.id, corr, aggiornato.punteggio);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Impossibile salvare la correzione.");
    } finally {
      setSaving(false);
    }
  }

  async function azzeraTentativo() {
    if (!confirm(`Azzerare il tentativo di ${nomeStu}? Lo studente potrà riconsegnare il test.`)) return;
    setAzzerando(true);
    try {
      const response = await fetch(`/api/quiz/${tentativo.quizId}/tentativo/${tentativo.id}`, {
        method: "DELETE", credentials: "include",
      });
      if (!response.ok) throw new Error("Impossibile azzerare il tentativo.");
      onAzzerato(tentativo.id);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Impossibile azzerare il tentativo.");
    } finally {
      setAzzerando(false);
    }
  }

  return (
    <div style={{ background: "#f8faff", border: "1px solid #dbe4f1", borderRadius: 12, padding: "16px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <span style={{ fontWeight: 700, fontSize: 16, color: "#20489a" }}>{nomeStu}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 14, color: "#6b7280" }}>
            {new Date(tentativo.completatoAt).toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}
          </span>
          <button onClick={esportaRisultati}
            style={{ background: "#f0f7ff", color: "#0369a1", border: "1px solid #bae6fd", borderRadius: 6, padding: "5px 12px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            Esporta
          </button>
          <button onClick={azzeraTentativo} disabled={azzerando}
            style={{ background: "#fff0f0", color: "#c62828", border: "1px solid #fca5a5", borderRadius: 6, padding: "5px 12px", fontSize: 13, fontWeight: 700, cursor: azzerando ? "not-allowed" : "pointer", opacity: azzerando ? 0.6 : 1 }}>
            {azzerando ? "..." : "Azzera"}
          </button>
        </div>
      </div>
      {tentativo.punteggio !== null && (
        <div style={{ marginBottom: 12 }}>
          <span style={{
            background: tentativo.punteggio >= 60 ? "#c7f7d7" : "#ffebee",
            color: tentativo.punteggio >= 60 ? "#12753a" : "#c62828",
            borderRadius: 20, padding: "4px 14px", fontWeight: 700, fontSize: 15,
          }}>
            Punteggio: {tentativo.punteggio.toFixed(0)}%
          </span>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {domande.map((d, i) => {
          const risposta = risposte[String(i)];
          const isManuale = isManualeFn(d);
          const corrInfo = corr[String(i)];
          let autoCorretta: boolean | null = null;
          if (!isManuale) {
            autoCorretta = risposta
              ? String(risposta).trim() === String(d.rispostaCorretta).trim()
              : false;
          }
          return (
            <div key={i} style={{ background: "#fff", border: "1px solid #e8edf5", borderRadius: 10, padding: "14px 16px" }}>
              <div style={{ fontSize: 13, color: "#6b7280", marginBottom: 5 }}>
                Domanda {i + 1} · <span style={{ fontStyle: "italic" }}>{TIPI.find(t => t.value === d.tipo)?.label}</span>
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#20489a", marginBottom: 8, lineHeight: 1.5 }}
                dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(d.testo) }} />
              <div style={{ fontSize: 15, lineHeight: 1.5 }}>
                <span style={{ color: "#6b7280" }}>Risposta: </span>
                <span style={{ fontWeight: 600 }}>{risposta || <em style={{ color: "#aaa" }}>non risposto</em>}</span>
              </div>
              {!isManuale && d.tipo !== "testo_libero" && (
                <div style={{ fontSize: 14, marginTop: 6 }}>
                  <span style={{ color: "#6b7280" }}>Corretta: </span>
                  <span style={{ fontWeight: 700 }}>{d.rispostaCorretta}</span>
                  <span style={{ marginLeft: 8, fontWeight: 700, color: autoCorretta ? "#12753a" : "#c62828" }}>
                    {autoCorretta ? "✓" : "✗"}
                  </span>
                </div>
              )}
              {!isManuale && autoCorretta === false && risposta && (
                <div style={{ marginTop: 10, padding: "10px 14px", background: "#fff5f5", borderRadius: 8, border: "1px solid #fca5a5" }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#c62828", marginBottom: 8 }}>Nota per lo studente</div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input value={corrInfo?.nota || ""}
                      onChange={e => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], nota: e.target.value } }))}
                      style={{ ...s.input, fontSize: 14, flex: 1 }} placeholder="Spiega l'errore o la risposta corretta..." />
                    <button type="button" onClick={() => setNotaPopupIdx(i)} title="Espandi nota"
                      style={{ flexShrink: 0, background: "#e0e7ff", border: "none", borderRadius: 6, padding: "0 12px", height: 38, cursor: "pointer", fontSize: 17, color: "#4f46e5", lineHeight: 1 }}>
                      ⛶
                    </button>
                  </div>
                </div>
              )}
              {isManuale && d.tipo === "completamento" && (
                <div style={{ marginTop: 10, padding: "12px 14px", background: "#f0f7ff", borderRadius: 8, border: "1px solid #c3d9f0" }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#20489a", marginBottom: 8 }}>Correzione manuale</div>
                  {d.rispostaAttesa && (
                    <div style={{ fontSize: 14, color: "#059669", background: "#d1fae5", borderRadius: 6, padding: "6px 12px", marginBottom: 10, fontWeight: 600 }}>
                      Riferimento: <span style={{ fontWeight: 400 }}>{d.rispostaAttesa}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
                    {[{ v: "corretto", label: "Corretta", color: "#12753a" }, { v: "errato", label: "Errata", color: "#c62828" }].map(({ v, label, color }) => {
                      const sel = v === "corretto" ? corrInfo?.corretto === true : corrInfo?.corretto === false;
                      return (
                        <label key={v} style={{ display: "flex", alignItems: "center", gap: 7, cursor: "pointer", padding: "8px 16px", borderRadius: 8, border: `1.5px solid ${sel ? color : "#e5e7eb"}`, background: sel ? `${color}12` : "#fff", fontSize: 14, fontWeight: sel ? 700 : 400, color: sel ? color : "#374151", userSelect: "none" }}>
                          <input type="radio" name={`corrm-${tentativo.id}-${i}`} checked={!!sel}
                            onChange={() => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], corretto: v === "corretto" } }))}
                            style={{ accentColor: color, width: 16, height: 16 }} />
                          {label}
                        </label>
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input value={corrInfo?.nota || ""} onChange={e => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], nota: e.target.value } }))}
                      style={{ ...s.input, fontSize: 14, flex: 1 }} placeholder="Nota al docente (opzionale)" />
                    {!!d.rispostaAttesa?.trim() && (
                      <button type="button" onClick={() => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], nota: d.rispostaAttesa!.trim() } }))}
                        title="Copia la risposta attesa nella nota"
                        style={{ flexShrink: 0, background: "#d1fae5", border: "none", borderRadius: 6, padding: "0 12px", height: 38, cursor: "pointer", fontSize: 15, color: "#059669", lineHeight: 1 }}>
                        ↙
                      </button>
                    )}
                    <button type="button" onClick={() => setNotaPopupIdx(i)} title="Espandi nota"
                      style={{ flexShrink: 0, background: "#e0e7ff", border: "none", borderRadius: 6, padding: "0 12px", height: 38, cursor: "pointer", fontSize: 17, color: "#4f46e5", lineHeight: 1 }}>
                      ⛶
                    </button>
                  </div>
                </div>
              )}
              {isManuale && d.tipo === "testo_libero" && (
                <div style={{ marginTop: 10, padding: "12px 14px", background: "#f0f7ff", borderRadius: 8, border: "1px solid #c3d9f0" }}>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#20489a", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                    Griglia di valutazione
                    {(d as any).peso > 1 && (
                      <span style={{ background: "#e0e7ff", color: "#4f46e5", borderRadius: 10, padding: "2px 8px", fontSize: 12, fontWeight: 700 }}>
                        peso ×{(d as any).peso}
                      </span>
                    )}
                  </div>
                  {d.rispostaAttesa && (
                    <div style={{ fontSize: 14, color: "#059669", background: "#d1fae5", borderRadius: 6, padding: "6px 12px", marginBottom: 10, fontWeight: 600 }}>
                      Riferimento: <span style={{ fontWeight: 400 }}>{d.rispostaAttesa}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                    {LIVELLI_ORDER.map(livello => {
                      const info = LIVELLI[livello];
                      const criteri = (d as any).griglia?.[livello];
                      const sel = corrInfo?.livello === livello;
                      return (
                        <label key={livello} style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer", padding: "9px 12px", borderRadius: 8, border: `1.5px solid ${sel ? info.color : "#e5e7eb"}`, background: sel ? `${info.color}12` : "#fff", userSelect: "none" }}>
                          <input type="radio" name={`corrm-${tentativo.id}-${i}`} checked={sel}
                            onChange={() => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], livello } }))}
                            style={{ accentColor: info.color, marginTop: 3, flexShrink: 0, width: 16, height: 16 }} />
                          <div style={{ flex: 1 }}>
                            <span style={{ fontSize: 14, fontWeight: 700, color: info.color }}>{info.label}</span>
                            <div style={{ fontSize: 13, color: "#6b7280", marginTop: 2, lineHeight: 1.4 }}>
                              {criteri || info.desc}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input value={corrInfo?.nota || ""} onChange={e => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], nota: e.target.value } }))}
                      style={{ ...s.input, fontSize: 14, flex: 1 }} placeholder="Nota al docente (opzionale)" />
                    {!!d.rispostaAttesa?.trim() && (
                      <button type="button" onClick={() => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], nota: d.rispostaAttesa!.trim() } }))}
                        title="Copia la risposta attesa nella nota"
                        style={{ flexShrink: 0, background: "#d1fae5", border: "none", borderRadius: 6, padding: "0 12px", height: 38, cursor: "pointer", fontSize: 15, color: "#059669", lineHeight: 1 }}>
                        ↙
                      </button>
                    )}
                    <button type="button" onClick={() => setNotaPopupIdx(i)} title="Espandi nota"
                      style={{ flexShrink: 0, background: "#e0e7ff", border: "none", borderRadius: 6, padding: "0 12px", height: 38, cursor: "pointer", fontSize: 17, color: "#4f46e5", lineHeight: 1 }}>
                      ⛶
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {(tentativo.allegati as string[])?.length > 0 && (
        <div style={{ marginTop: 14, padding: "12px 14px", background: "#f0f7ff", border: "1px solid #c3d9f0", borderRadius: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#4f46e5", marginBottom: 10 }}>📎 Foto allegate ({(tentativo.allegati as string[]).length})</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {(tentativo.allegati as string[]).map((url, i) => (
              <a key={i} href={url} target="_blank" rel="noopener noreferrer">
                <img src={url} alt={`Foto ${i + 1}`} style={{ width: 90, height: 90, objectFit: "cover", borderRadius: 8, border: "2px solid #dbe4f1", cursor: "pointer" }} />
              </a>
            ))}
          </div>
        </div>
      )}
      {(hasManuali || hasWrongAuto) && (
        <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
          {correzioneParziale && (
            <div style={{ fontSize: 13, color: "#92400e", background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 7, padding: "6px 14px", fontWeight: 600 }}>
              ⚠️ {nCorretteManuali}/{nManuali} domande aperte valutate — il punteggio sarà provvisorio
            </div>
          )}
          <button onClick={salvaCorrezione} disabled={saving}
            style={{ ...s.btn(), opacity: saving ? 0.6 : 1 }}>
            {saving ? "Salvataggio..." : correzioneParziale ? "Salva correzione parziale" : "Salva correzione"}
          </button>
        </div>
      )}

      {/* Popup nota espansa */}
      {notaPopupIdx !== null && (() => {
        const d = domande[notaPopupIdx];
        const i = notaPopupIdx;
        const corrInfo = corr[String(i)];
        return (
          <div style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}
            onClick={() => setNotaPopupIdx(null)}>
            <div style={{ background: "#fff", borderRadius: 16, padding: 28, maxWidth: 560, width: "100%", boxShadow: "0 8px 40px rgba(0,0,0,0.18)" }}
              onClick={e => e.stopPropagation()}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#20489a", marginBottom: 6 }}>
                Nota — Domanda {i + 1}
              </div>
              <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 14, fontStyle: "italic", lineHeight: 1.5 }}>
                <span dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(d.testo) }} />
              </div>
              <textarea
                value={corrInfo?.nota || ""}
                onChange={e => setCorr(prev => ({ ...prev, [String(i)]: { ...prev[String(i)], nota: e.target.value } }))}
                rows={7}
                autoFocus
                style={{ display: "block", width: "100%", border: "1.5px solid #c7d2fe", borderRadius: 10, padding: "12px 14px", fontSize: 13, fontFamily: "inherit", resize: "vertical", outline: "none", boxSizing: "border-box", lineHeight: 1.6 }}
                placeholder="Scrivi qui la nota per lo studente..." />
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
                <button onClick={() => setNotaPopupIdx(null)} style={{ ...s.btn(), padding: "8px 22px" }}>Chiudi</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

// ── Selezione lezioni (multi-select) ─────────────────────────────────────────
function LezioniSelect({ lezioni, selected, onChange }: {
  lezioni: LezioneRef[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const perMateria = MATERIE_ORDER.reduce((acc, m) => {
    const l = lezioni.filter(l => l.materia === m);
    if (l.length) acc[m] = l;
    return acc;
  }, {} as Record<string, LezioneRef[]>);

  function toggle(id: number) {
    onChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);
  }

  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#20489a", marginBottom: 6 }}>
        Lezioni collegate
        {selected.length > 0 && (
          <span style={{ marginLeft: 8, background: "#e0e7ff", color: "#4f46e5", borderRadius: 10, padding: "1px 8px", fontWeight: 700 }}>
            {selected.length} selezionate
          </span>
        )}
      </div>
      <div style={{
        border: "1.5px solid #dbe4f1", borderRadius: 8, maxHeight: 220, overflowY: "auto", background: "#fafcff",
      }}>
        {Object.entries(perMateria).map(([materia, list]) => (
          <div key={materia}>
            <div style={{ padding: "6px 12px 4px", fontSize: 11, fontWeight: 700, color: colore(materia), background: "#f3f4f6", borderBottom: "1px solid #e5e7eb", position: "sticky", top: 0 }}>
              {materia}
            </div>
            {list.map(l => (
              <label key={l.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 14px", cursor: "pointer", borderBottom: "1px solid #f0f0f0", background: selected.includes(l.id) ? "#eff6ff" : "transparent" }}>
                <input type="checkbox" checked={selected.includes(l.id)} onChange={() => toggle(l.id)}
                  style={{ accentColor: "#4f46e5", width: 14, height: 14, flexShrink: 0 }} />
                <span style={{ fontSize: 13, color: "#1e1b4b" }}>{l.titolo}</span>
              </label>
            ))}
          </div>
        ))}
        {lezioni.length === 0 && (
          <div style={{ padding: 16, color: "#9ca3af", fontSize: 13, textAlign: "center" }}>Nessuna lezione disponibile</div>
        )}
      </div>
      {selected.length === 0 && (
        <p style={{ fontSize: 11, color: "#e07000", margin: "4px 0 0" }}>Seleziona almeno una lezione.</p>
      )}
    </div>
  );
}

// ── Form creazione/modifica quiz ──────────────────────────────────────────────
function QuizForm({ lezioni, defaultLezioneIds, initial, draft, onSaved, onCancel }: {
  lezioni: LezioneRef[];
  defaultLezioneIds?: number[];
  initial?: QuizItem;
  draft?: { titolo: string; modalita: ModalitaQuiz; domande: Domanda[] };
  onSaved: (q: QuizItem) => void;
  onCancel: () => void;
}) {
  const [titolo, setTitolo] = useState(initial?.titolo ?? draft?.titolo ?? "");
  const [modalita, setModalita] = useState<ModalitaQuiz>(initial?.modalita ?? draft?.modalita ?? "test");
  const [domande, setDomande] = useState<Domanda[]>(
    initial?.domande?.length ? initial.domande : draft?.domande?.length ? draft.domande : [domandaVuota()]
  );
  const [selectedLezioneIds, setSelectedLezioneIds] = useState<number[]>(
    initial ? initial.lezioni.map(l => l.lezione.id) : defaultLezioneIds ?? []
  );
  const [saving, setSaving] = useState(false);

  // Editor JSON grezzo
  const [showJson, setShowJson] = useState(false);
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState("");

  function openJsonEditor() {
    const obj = { titolo, modalita, domande };
    setJsonText(JSON.stringify(obj, null, 2));
    setJsonError("");
    setShowJson(true);
  }

  function applyJson() {
    const result = parseQuizJson(jsonText);
    if (typeof result === "string") { setJsonError(result); return; }
    setTitolo(result.titolo);
    setModalita(result.modalita);
    setDomande(result.domande);
    setJsonError("");
    setShowJson(false);
  }

  const aggiornaDomanda = (i: number, d: Domanda) => setDomande(prev => prev.map((x, j) => j === i ? d : x));
  const rimuoviDomanda = (i: number) => setDomande(prev => prev.filter((_, j) => j !== i));

  const canSave = selectedLezioneIds.length > 0 && titolo.trim() && domande.length > 0 && domande.every(d => {
    if (!d.testo.trim()) return false;
    if (d.tipo === "mcq") {
      const valide = (d.opzioni || []).filter(o => o.trim());
      return valide.length >= 2 && d.rispostaCorretta && (d.opzioni || []).includes(d.rispostaCorretta);
    }
    if (d.tipo === "vero_falso") return !!d.rispostaCorretta;
    return true;
  }) && (modalita !== "esercitazione" || domande.every(d => !!d.rispostaAttesa?.trim()));

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      const url = initial ? `/api/quiz/${initial.id}` : "/api/quiz";
      const method = initial ? "PATCH" : "POST";
      const body = { lezioneIds: selectedLezioneIds, titolo: titolo.trim(), modalita, domande };
      const res = await fetch(url, {
        method, credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Errore salvataggio");
      const saved = await res.json();
      onSaved(saved);
    } catch (e) {
      alert(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ background: "#fff", border: "1.5px solid #1cb0f6", borderRadius: 12, padding: "18px 20px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <h3 style={{ margin: 0, color: "#20489a", fontSize: 15, fontWeight: 800 }}>
          {initial ? "Modifica test" : "Nuovo test"}
        </h3>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {!showJson && (
            <button type="button" onClick={handleSave} disabled={saving || !canSave}
              style={{ ...s.btn(), opacity: saving || !canSave ? 0.6 : 1 }}>
              {saving ? "Salvataggio..." : initial ? "Salva modifiche" : "Crea test"}
            </button>
          )}
          <button
            type="button"
            onClick={showJson ? applyJson : openJsonEditor}
            style={{ background: showJson ? "#4f46e5" : "#f3f4f6", color: showJson ? "#fff" : "#374151", border: "1.5px solid " + (showJson ? "#4f46e5" : "#e5e7eb"), borderRadius: 7, padding: "5px 13px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "monospace" }}>
            {showJson ? "✓ Applica JSON" : "{ } JSON"}
          </button>
        </div>
      </div>

      {/* ── Editor JSON grezzo ── */}
      {showJson && (
        <div style={{ marginBottom: 14 }}>
          <textarea
            value={jsonText}
            onChange={e => { setJsonText(e.target.value); setJsonError(""); }}
            rows={20}
            style={{ ...s.input, fontFamily: "monospace", fontSize: 12, resize: "vertical", background: "#1e1e2e", color: "#cdd6f4", border: "1.5px solid #4f46e5", lineHeight: 1.6 }}
            spellCheck={false}
          />
          {jsonError && (
            <p style={{ fontSize: 12, color: "#c62828", margin: "6px 0 0", fontWeight: 600 }}>⚠ {jsonError}</p>
          )}
          <p style={{ fontSize: 11, color: "#6b7280", margin: "6px 0 0" }}>
            Modifica il JSON e clicca <strong>✓ Applica JSON</strong> per sincronizzare con il form. Le lezioni collegate non vengono modificate.
          </p>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
            <button onClick={() => { setShowJson(false); setJsonError(""); }} style={s.btnOutline}>Annulla</button>
            <button onClick={applyJson} style={{ ...s.btn("#4f46e5") }}>✓ Applica JSON</button>
          </div>
        </div>
      )}

      {/* ── Form visuale ── */}
      {!showJson && <>
        <label style={{ ...s.label, marginBottom: 14 }}>
          Titolo del test
          <input value={titolo} onChange={e => setTitolo(e.target.value)} style={s.input} placeholder="Es. Verifica capitolo 3" />
        </label>

        <label style={{ ...s.label, marginBottom: 14 }}>
          Modalità
          <select value={modalita} onChange={e => setModalita(e.target.value as ModalitaQuiz)} style={s.input}>
            <option value="test">Test valutato (con correzione docente)</option>
            <option value="esercitazione">Esercitazione (rivelazione guidata, senza voto)</option>
          </select>
          {modalita === "esercitazione" && (
            <span style={{ fontWeight: 400, color: "#6b7280", fontSize: 11 }}>
              Per ogni domanda lo studente inserisce un tentativo e poi rivela la soluzione; le risposte restano nel browser.
            </span>
          )}
        </label>

        <div style={{ marginBottom: 14 }}>
          <LezioniSelect lezioni={lezioni} selected={selectedLezioneIds} onChange={setSelectedLezioneIds} />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginBottom: 14 }}>
          {domande.map((d, i) => (
            <DomandaEditor key={i} d={d} idx={i} modalita={modalita}
              onChange={updated => aggiornaDomanda(i, updated)}
              onRemove={() => rimuoviDomanda(i)} />
          ))}
        </div>

        <button onClick={() => setDomande(prev => [...prev, domandaVuota()])}
          style={{ ...s.btnOutline, marginBottom: 16 }}>
          + Aggiungi domanda
        </button>

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button onClick={onCancel} style={s.btnOutline}>Annulla</button>
          <button onClick={handleSave} disabled={saving || !canSave}
            style={{ ...s.btn(), opacity: saving || !canSave ? 0.6 : 1 }}>
            {saving ? "Salvataggio..." : initial ? "Salva modifiche" : "Crea test"}
          </button>
        </div>
      </>}
    </div>
  );
}

// ── Parse JSON ────────────────────────────────────────────────────────────────
function parseQuizJson(text: string): { titolo: string; modalita: ModalitaQuiz; domande: Domanda[] } | string {
  let obj: any;
  try { obj = JSON.parse(text); } catch { return "JSON non valido: controlla virgole e parentesi."; }
  if (!obj || typeof obj !== "object") return "Il JSON deve essere un oggetto.";
  if (!obj.titolo || typeof obj.titolo !== "string" || !obj.titolo.trim()) return 'Campo "titolo" mancante o vuoto.';
  if (!Array.isArray(obj.domande) || obj.domande.length === 0) return 'Campo "domande" mancante o array vuoto.';
  const modalita: ModalitaQuiz = obj.modalita ?? "test";
  if (modalita !== "test" && modalita !== "esercitazione") return 'Campo "modalita" non valido: usa "test" o "esercitazione".';
  const tipiValidi = new Set(["mcq", "vero_falso", "completamento", "testo_libero"]);
  for (let i = 0; i < obj.domande.length; i++) {
    const d = obj.domande[i];
    if (!d || typeof d !== "object") return `Domanda ${i + 1}: non è un oggetto.`;
    if (!tipiValidi.has(d.tipo)) return `Domanda ${i + 1}: "tipo" deve essere mcq, vero_falso, completamento o testo_libero.`;
    if (!d.testo || !d.testo.trim()) return `Domanda ${i + 1}: "testo" mancante.`;
    if (d.figura !== undefined) {
      if (!d.figura || typeof d.figura !== "object" || Array.isArray(d.figura))
        return `Domanda ${i + 1}: "figura" deve essere un oggetto con "svg" e "alt".`;
      if (typeof d.figura.svg !== "string" || !d.figura.svg.trim())
        return `Domanda ${i + 1}: "figura.svg" deve contenere il codice SVG.`;
      if (typeof d.figura.alt !== "string" || !d.figura.alt.trim())
        return `Domanda ${i + 1}: "figura.alt" è obbligatorio e deve contenere una descrizione.`;
    }
    if (d.tipo === "mcq") {
      if (!Array.isArray(d.opzioni) || d.opzioni.length < 2) return `Domanda ${i + 1}: "opzioni" deve avere almeno 2 elementi.`;
      if (!d.rispostaCorretta || !d.opzioni.includes(d.rispostaCorretta)) return `Domanda ${i + 1}: "rispostaCorretta" deve essere identica a una delle opzioni.`;
    }
    if (d.tipo === "vero_falso" && d.rispostaCorretta !== "vero" && d.rispostaCorretta !== "falso")
      return `Domanda ${i + 1}: "rispostaCorretta" deve essere "vero" o "falso".`;
  }
  // Validate peso/griglia for testo_libero
  const LIVELLI_VALIDI = new Set(["completo", "incompleto", "parziale", "insufficiente"]);
  for (let i = 0; i < obj.domande.length; i++) {
    const d = obj.domande[i];
    if (d.tipo !== "testo_libero") continue;
    if (d.peso !== undefined) {
      const p = Number(d.peso);
      if (!Number.isInteger(p) || p < 1 || p > 10) return `Domanda ${i + 1}: "peso" deve essere un intero da 1 a 10.`;
    }
    if (d.griglia !== undefined) {
      if (typeof d.griglia !== "object" || Array.isArray(d.griglia)) return `Domanda ${i + 1}: "griglia" deve essere un oggetto.`;
      for (const k of Object.keys(d.griglia)) {
        if (!LIVELLI_VALIDI.has(k)) return `Domanda ${i + 1}: chiave griglia non valida "${k}". Valori: completo, incompleto, parziale, insufficiente.`;
        if (typeof d.griglia[k] !== "string") return `Domanda ${i + 1}: griglia["${k}"] deve essere una stringa.`;
      }
    }
  }

  const domande: Domanda[] = obj.domande.map((d: any) => {
    const out: Domanda = { tipo: d.tipo, testo: d.testo.trim() };
    if (d.figura !== undefined) out.figura = { svg: d.figura.svg, alt: d.figura.alt.trim() };
    if (d.tipo === "mcq") {
      out.opzioni = d.opzioni.map(String); out.rispostaCorretta = d.rispostaCorretta;
      if (d.rispostaAttesa?.trim()) out.rispostaAttesa = d.rispostaAttesa.trim();
    }
    if (d.tipo === "vero_falso") {
      out.rispostaCorretta = d.rispostaCorretta;
      if (d.rispostaAttesa?.trim()) out.rispostaAttesa = d.rispostaAttesa.trim();
    }
    if (d.tipo === "completamento") {
      if (d.rispostaAttesa?.trim()) out.rispostaAttesa = d.rispostaAttesa.trim();
      if (d.rispostaCorretta?.trim()) out.rispostaCorretta = d.rispostaCorretta.trim();
    }
    if (d.tipo === "testo_libero") {
      if (d.rispostaAttesa?.trim()) out.rispostaAttesa = d.rispostaAttesa.trim();
      if (d.peso !== undefined) (out as any).peso = Math.round(Number(d.peso));
      if (d.griglia && typeof d.griglia === "object") {
        const g: Record<string, string> = {};
        for (const k of ["completo", "incompleto", "parziale", "insufficiente"]) {
          if (typeof d.griglia[k] === "string" && d.griglia[k].trim()) g[k] = d.griglia[k].trim();
        }
        if (Object.keys(g).length > 0) (out as any).griglia = g;
      }
    }
    return out;
  });
  if (modalita === "esercitazione") {
    for (let i = 0; i < domande.length; i++) {
      if (!domande[i].rispostaAttesa?.trim()) return `Domanda ${i + 1}: "rispostaAttesa" è obbligatoria per un'esercitazione.`;
    }
  }
  return { titolo: obj.titolo.trim(), modalita, domande };
}

// ── Componente principale QuizEditor ─────────────────────────────────────────
export default function QuizEditor({
  lezioni,
  defaultLezioneId,
  initialQuizId,
  onQuizChange,
}: {
  lezioni: LezioneRef[];
  defaultLezioneId?: number;
  initialQuizId?: number;
  onQuizChange?: () => void;
}) {
  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<QuizItem | null>(null);
  const [expandedQuiz, setExpandedQuiz] = useState<number | null>(null);
  const [tentativi, setTentativi] = useState<Record<number, Tentativo[]>>({});
  const [loadingTentativi, setLoadingTentativi] = useState<number | null>(null);
  const initialQuizOpened = useRef<number | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [expandedMaterie, setExpandedMaterie] = useState<Set<string>>(new Set());

  function toggleMateria(m: string) {
    setExpandedMaterie(prev => {
      const next = new Set(prev);
      next.has(m) ? next.delete(m) : next.add(m);
      return next;
    });
  }
  const [importText, setImportText] = useState("");
  const [importError, setImportError] = useState("");
  const [importDraft, setImportDraft] = useState<{ titolo: string; modalita: ModalitaQuiz; domande: Domanda[] } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const previewNavigation = useQuizNavigation("quiz-editor");
  const previewQuizId = previewNavigation.quizId;
  const setPreviewQuizId = previewNavigation.open;
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileDrop(file: File) {
    if (!file.name.endsWith(".json")) { setImportError("Il file deve avere estensione .json"); return; }
    const reader = new FileReader();
    reader.onload = (e) => { setImportText(String(e.target?.result || "")); setImportError(""); };
    reader.readAsText(file);
  }

  useEffect(() => {
    fetch("/api/quiz", { credentials: "include" })
      .then(r => r.json())
      .then(d => setQuizzes(Array.isArray(d) ? d : []))
      .finally(() => setLoading(false));
  }, []);

  async function loadTentativi(quizId: number) {
    if (tentativi[quizId]) { setExpandedQuiz(quizId); return; }
    setLoadingTentativi(quizId);
    try {
      const res = await fetch(`/api/quiz/${quizId}/tentativo`, { credentials: "include" });
      if (!res.ok) throw new Error("Impossibile caricare i risultati.");
      const data = await res.json();
      if (!Array.isArray(data)) throw new Error("Risposta non valida.");
      setTentativi(prev => ({ ...prev, [quizId]: data }));
      setExpandedQuiz(quizId);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Impossibile caricare i risultati.");
    } finally {
      setLoadingTentativi(null);
    }
  }

  useEffect(() => {
    if (
      !initialQuizId ||
      loading ||
      initialQuizOpened.current === initialQuizId ||
      !quizzes.some(quiz => quiz.id === initialQuizId)
    ) return;
    initialQuizOpened.current = initialQuizId;
    const quiz = quizzes.find(item => item.id === initialQuizId);
    const materia = quiz?.lezioni?.[0]?.lezione?.materia || "__senza__";
    setExpandedMaterie(previous => new Set(previous).add(materia));
    loadTentativi(initialQuizId);
  }, [initialQuizId, loading, quizzes]);

  async function handleDelete(quizId: number) {
    if (!confirm("Eliminare il test e tutti i tentativi associati?")) return;
    await fetch(`/api/quiz/${quizId}`, { method: "DELETE", credentials: "include" });
    setQuizzes(prev => prev.filter(q => q.id !== quizId));
    if (expandedQuiz === quizId) setExpandedQuiz(null);
    onQuizChange?.();
  }

  function handleSaved(quiz: QuizItem) {
    if (editingQuiz) {
      setQuizzes(prev => prev.map(q => q.id === quiz.id ? { ...q, ...quiz } : q));
      setEditingQuiz(null);
    } else {
      setQuizzes(prev => [{ ...quiz, _count: { tentativi: 0 } }, ...prev]);
      setShowForm(false);
    }
    setImportDraft(null);
    onQuizChange?.();
  }

  // Raggruppa quiz per materia (prima lezione collegata)
  const perMateria = MATERIE_ORDER.reduce((acc, m) => {
    const q = quizzes.filter(qz => qz.lezioni?.[0]?.lezione?.materia === m);
    if (q.length) acc[m] = q;
    return acc;
  }, {} as Record<string, QuizItem[]>);
  const senzaMateria = quizzes.filter(qz => !qz.lezioni?.length);

  if (loading) return <Spinner text="Carico i test..." />;

  return (
    <div style={{ padding: "16px 0" }}>

      {/* Toolbar */}
      {!showForm && !editingQuiz && !showImport && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 16 }}>
          <button onClick={() => setShowImport(true)} style={s.btnOutline}>Importa JSON</button>
          <button onClick={() => { setShowForm(true); }} style={s.btn()}>+ Nuovo test</button>
        </div>
      )}

      {/* Import JSON */}
      {showImport && !showForm && !editingQuiz && (
        <div style={{ background: "#f8faff", border: "1.5px solid #4268b3", borderRadius: 12, padding: "16px 18px", marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <span style={{ fontWeight: 700, fontSize: 13, color: "#20489a" }}>Importa quiz da JSON</span>
            <button onClick={() => fileInputRef.current?.click()} style={{ ...s.btnOutline, fontSize: 11, padding: "4px 12px" }}>
              📂 Carica file
            </button>
          </div>
          <input ref={fileInputRef} type="file" accept=".json,application/json" style={{ display: "none" }}
            onChange={e => { const f = e.target.files?.[0]; if (f) handleFileDrop(f); e.target.value = ""; }} />
          <div
            onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={e => { e.preventDefault(); setIsDragging(false); const f = e.dataTransfer.files[0]; if (f) handleFileDrop(f); }}
            style={{ position: "relative", borderRadius: 8, border: isDragging ? "2px dashed #4268b3" : "2px dashed transparent", background: isDragging ? "#e8f0fe" : "transparent", transition: "all .15s" }}>
            {isDragging && (
              <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: "#4268b3", fontWeight: 700, borderRadius: 8, pointerEvents: "none" }}>
                Rilascia il file .json qui
              </div>
            )}
            <textarea
              value={importText}
              onChange={e => { setImportText(e.target.value); setImportError(""); }}
              rows={8}
              style={{ ...s.input, fontFamily: "monospace", fontSize: 12, resize: "vertical", opacity: isDragging ? 0.3 : 1 }}
              placeholder={'{\n  "titolo": "Matematica — Eq. 2° grado — Ripasso",\n  "domande": [...]\n}'}
            />
          </div>
          {importError && <p style={{ fontSize: 12, color: "#c62828", margin: "6px 0 0", fontWeight: 600 }}>{importError}</p>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
            <button onClick={() => { setShowImport(false); setImportText(""); setImportError(""); }} style={s.btnOutline}>Annulla</button>
            <button
              onClick={() => {
                const result = parseQuizJson(importText);
                if (typeof result === "string") { setImportError(result); return; }
                setImportDraft(result);
                setShowImport(false);
                setImportText("");
                setImportError("");
                setShowForm(true);
              }}
              style={s.btn()}>
              Carica nel form
            </button>
          </div>
        </div>
      )}

      {/* Form nuovo quiz */}
      {showForm && !editingQuiz && (
        <div style={{ marginBottom: 20 }}>
          <QuizForm
            lezioni={lezioni}
            defaultLezioneIds={defaultLezioneId ? [defaultLezioneId] : []}
            draft={importDraft || undefined}
            onSaved={handleSaved}
            onCancel={() => { setShowForm(false); setImportDraft(null); }}
          />
        </div>
      )}

      {/* Lista quiz per materia */}
      {Object.entries(perMateria).map(([materia, qList]) => {
        const isOpen = expandedMaterie.has(materia);
        return (
          <div key={materia} style={{ marginBottom: 8 }}>
            <button
              onClick={() => toggleMateria(materia)}
              style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px 12px", marginBottom: isOpen ? 10 : 0, background: "none", border: "none", borderLeft: `4px solid ${colore(materia)}`, borderRadius: "0 6px 6px 0", cursor: "pointer", textAlign: "left" }}>
              <span style={{ fontWeight: 700, fontSize: 15, color: colore(materia) }}>{materia}</span>
              <span style={{ fontSize: 12, color: "#9ca3af" }}>{qList.length} test</span>
              <span style={{ marginLeft: "auto", fontSize: 13, color: "#9ca3af", transform: isOpen ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.18s" }}>▼</span>
            </button>
            {isOpen && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                {qList.map(q => <QuizCard key={q.id} q={q} lezioni={lezioni} expandedQuiz={expandedQuiz} tentativi={tentativi} loadingTentativi={loadingTentativi} editingQuiz={editingQuiz} onEdit={setEditingQuiz} onSaved={handleSaved} onDelete={handleDelete} onLoadTentativi={loadTentativi} onPreview={setPreviewQuizId} onSetTentativi={setTentativi} setExpandedQuiz={setExpandedQuiz} />)}
              </div>
            )}
          </div>
        );
      })}

      {/* Quiz senza lezione */}
      {senzaMateria.length > 0 && (() => {
        const isOpen = expandedMaterie.has("__senza__");
        return (
          <div style={{ marginBottom: 8 }}>
            <button
              onClick={() => toggleMateria("__senza__")}
              style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "8px 12px", marginBottom: isOpen ? 10 : 0, background: "none", border: "none", borderLeft: "4px solid #d1d5db", borderRadius: "0 6px 6px 0", cursor: "pointer", textAlign: "left" }}>
              <span style={{ fontWeight: 700, fontSize: 14, color: "#9ca3af" }}>Senza lezione collegata</span>
              <span style={{ fontSize: 12, color: "#9ca3af" }}>{senzaMateria.length} test</span>
              <span style={{ marginLeft: "auto", fontSize: 13, color: "#9ca3af", transform: isOpen ? "rotate(180deg)" : "rotate(0deg)", transition: "transform 0.18s" }}>▼</span>
            </button>
            {isOpen && senzaMateria.map(q => <QuizCard key={q.id} q={q} lezioni={lezioni} expandedQuiz={expandedQuiz} tentativi={tentativi} loadingTentativi={loadingTentativi} editingQuiz={editingQuiz} onEdit={setEditingQuiz} onSaved={handleSaved} onDelete={handleDelete} onLoadTentativi={loadTentativi} onPreview={setPreviewQuizId} onSetTentativi={setTentativi} setExpandedQuiz={setExpandedQuiz} />)}
          </div>
        );
      })()}

      {quizzes.length === 0 && !showForm && (
        <div style={{ textAlign: "center", padding: "48px 20px", color: "#9ca3af", fontSize: 13 }}>
          Nessun test ancora. Crea il primo!
        </div>
      )}

      {previewQuizId !== null && (
        <QuizPlayer quizId={previewQuizId} onClose={previewNavigation.close} confirmBack={previewNavigation.confirmBack} previewMode={true} fullScreen={true} />
      )}
    </div>
  );
}

// ── Card singolo quiz ─────────────────────────────────────────────────────────
function QuizCard({ q, lezioni, expandedQuiz, tentativi, loadingTentativi, editingQuiz, onEdit, onSaved, onDelete, onLoadTentativi, onPreview, onSetTentativi, setExpandedQuiz }) {
  const [showAssegna, setShowAssegna] = useState(false);
  const [versioneStati, setVersioneStati] = useState(0);
  return (
    <div style={{ background: "#fff", border: "1.5px solid #dbe4f1", borderRadius: 12, overflow: "hidden" }}>
      {showAssegna && <AssegnaQuizModal quizId={q.id} titolo={q.titolo} onClose={() => { setShowAssegna(false); setVersioneStati(v => v + 1); }} />}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", padding: "12px 16px", gap: 12, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: "#20489a", marginBottom: 3 }}>{q.titolo}</div>
          <div style={{ fontSize: 12, color: "#6b7280" }}>
            {q.modalita === "esercitazione"
              ? `${(q.domande as Domanda[]).length} domande · esercitazione senza tentativi registrati`
              : `${(q.domande as Domanda[]).length} domande · ${q._count?.tentativi ?? "?"} tentativi`}
          </div>
          {q.lezioni?.length > 0 && (
            <div style={{ marginTop: 5, display: "flex", flexWrap: "wrap", gap: 4 }}>
              {q.lezioni.map(({ lezione }) => (
                <span key={lezione.id} style={{ fontSize: 11, background: "#e0e7ff", color: "#4f46e5", borderRadius: 6, padding: "2px 8px", fontWeight: 600 }}>
                  {lezione.titolo}
                </span>
              ))}
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", flexShrink: 0 }}>
          <button onClick={() => setShowAssegna(true)} style={{ ...s.btnOutline, fontSize: 12, padding: "5px 12px" }}>Assegna studenti</button>
          <button onClick={() => onPreview(q.id)} style={{ ...s.btnOutline, fontSize: 12, padding: "5px 12px" }}>👁 Testa</button>
          <button onClick={() => { onEdit(q); }} style={{ ...s.btnOutline, fontSize: 12, padding: "5px 12px" }}>Modifica</button>
          {q.modalita !== "esercitazione" && (
            <button onClick={() => expandedQuiz === q.id ? setExpandedQuiz(null) : onLoadTentativi(q.id)}
              style={{ ...s.btn("#4268b3"), fontSize: 12, padding: "5px 12px" }}>
              {loadingTentativi === q.id ? "..." : expandedQuiz === q.id ? "Chiudi" : "Risultati"}
            </button>
          )}
          <button onClick={() => onDelete(q.id)} style={{ ...s.btn("#c62828"), fontSize: 12, padding: "5px 12px" }}>Elimina</button>
        </div>
      </div>

      {editingQuiz?.id === q.id && (
        <div style={{ borderTop: "1px solid #dbe4f1", padding: "12px 16px" }}>
          <QuizForm lezioni={lezioni} initial={editingQuiz} onSaved={onSaved} onCancel={() => onEdit(null)} />
        </div>
      )}

      {q.modalita !== "esercitazione" && expandedQuiz === q.id && (
        <div style={{ borderTop: "1px solid #dbe4f1", padding: "12px 16px" }}>
          <StatiStudenti quizId={q.id} versione={versioneStati} />
          {!tentativi[q.id]?.length ? (
            <p style={{ color: "#aaa", fontSize: 13, margin: 0 }}>Nessun tentativo ancora.</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {tentativi[q.id].map(t => (
                <TentativoDetail key={t.id} tentativo={t} domande={q.domande as Domanda[]} quizTitolo={q.titolo}
                  onCorrezione={(tid, corr, punteggio) => {
                    setVersioneStati(v => v + 1);
                    onSetTentativi(prev => ({
                      ...prev,
                      [q.id]: prev[q.id].map(x => x.id === tid ? { ...x, correzioneManuale: corr, punteggio } : x),
                    }));
                  }}
                  onAzzerato={(tid) => {
                    setVersioneStati(v => v + 1);
                    onSetTentativi(prev => ({
                      ...prev,
                      [q.id]: prev[q.id].filter(x => x.id !== tid),
                    }));
                  }} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}


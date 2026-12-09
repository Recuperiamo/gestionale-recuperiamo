// @ts-nocheck
"use client";
import { useState, useEffect, type MutableRefObject } from "react";
import { useSession } from "next-auth/react";
import Spinner from "../Spinner";
import { renderInlineMathHtml } from "./inlineMath";
import QuizStato from "./QuizStato";
import { statoQuiz } from "../../lib/statoQuiz";
import type { QuizNavigation } from "./useQuizNavigation";

type TipoDomanda = "mcq" | "vero_falso" | "testo_libero" | "completamento";
type ModalitaQuiz = "test" | "esercitazione";
interface FiguraDomanda { svg: string; alt: string; }
interface Domanda { tipo: TipoDomanda; testo: string; figura?: FiguraDomanda; opzioni?: string[]; rispostaCorretta?: string; rispostaAttesa?: string; }
interface Quiz { id: number; titolo: string; modalita: ModalitaQuiz; domande: Domanda[]; mioTentativo?: Tentativo | null; }
interface Tentativo {
  id: number; quizId: number; risposte: Record<string, string>;
  punteggio: number | null; totaleAutomatico: number | null;
  correzioneManuale: Record<string, { livello?: string; corretto?: boolean; nota?: string }> | null;
  allegati?: string[] | null;
  completatoAt: string;
}

const TIPI_LABEL: Record<TipoDomanda, string> = {
  mcq: "Scelta multipla", vero_falso: "Vero / Falso",
  completamento: "Completamento", testo_libero: "Risposta aperta",
};
const TIPI_COLOR: Record<TipoDomanda, string> = {
  mcq: "#4f46e5", vero_falso: "#059669", completamento: "#d97706", testo_libero: "#7c3aed",
};

function QuizFigura({ figura }: { figura?: FiguraDomanda }) {
  if (!figura || typeof figura.svg !== "string" || !figura.svg.trim() || typeof figura.alt !== "string" || !figura.alt.trim()) return null;

  return (
    <img
      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(figura.svg)}`}
      alt={figura.alt}
      style={{ display: "block", width: "100%", maxWidth: "100%", height: "auto", objectFit: "contain", margin: "0 auto clamp(12px,1.5vw,20px)" }}
    />
  );
}

function readQuizDraft(key: string) {
  const raw = window.localStorage.getItem(key);
  if (!raw) return null;
  const draft = JSON.parse(raw);
  if (
    !draft || typeof draft !== "object" || Array.isArray(draft) ||
    !draft.risposte || typeof draft.risposte !== "object" || Array.isArray(draft.risposte) ||
    Object.values(draft.risposte).some(risposta => typeof risposta !== "string") ||
    !Array.isArray(draft.allegati) || draft.allegati.some(allegato => typeof allegato !== "string") ||
    (draft.soluzioniRivelate !== undefined && (
      !draft.soluzioniRivelate || typeof draft.soluzioniRivelate !== "object" || Array.isArray(draft.soluzioniRivelate) ||
      Object.values(draft.soluzioniRivelate).some(rivelata => typeof rivelata !== "boolean")
    ))
  ) {
    throw new Error("La bozza salvata nel browser non è valida.");
  }
  return { risposte: draft.risposte, allegati: draft.allegati, soluzioniRivelate: draft.soluzioniRivelate || {} };
}

// Fluid type scale — clamp(min, preferred, max)
const F = {
  xs:   "clamp(11px, 0.85vw, 14px)",
  sm:   "clamp(13px, 1vw,   16px)",
  base: "clamp(14px, 1.15vw, 18px)",
  md:   "clamp(16px, 1.4vw,  22px)",
  lg:   "clamp(18px, 1.7vw,  26px)",
  xl:   "clamp(22px, 2.2vw,  32px)",
  score:"clamp(48px, 6vw,    88px)",
};

function scoreColor(p) { return p === null ? "#92400e" : p >= 60 ? "#12753a" : p >= 40 ? "#b45309" : "#c62828"; }
function scoreBg(p)    { return p === null ? "#fef3c7" : p >= 60 ? "#d1fae5" : p >= 40 ? "#fef3c7" : "#fee2e2"; }
function scoreEmoji(p) { return p === null ? "⏳" : p >= 80 ? "🎉" : p >= 60 ? "👏" : p >= 40 ? "📖" : "💪"; }
function scoreMsg(p) {
  if (p === null) return "Le risposte aperte sono in attesa di correzione.";
  if (p >= 80) return "Eccellente! Ottima preparazione.";
  if (p >= 60) return "Buon lavoro! Qualche piccola lacuna.";
  if (p >= 40) return "Quasi! Ripassate gli argomenti in rosso.";
  return "Da rivedere. Ripassate la lezione e chiedete aiuto.";
}

function buildPreviewTentativo(domande, risposte) {
  let corrette = 0; let totAuto = 0;
  const correzioneManuale = {};
  domande.forEach((d, i) => {
    const isManu = d.tipo === "testo_libero" || (d.tipo === "completamento" && !d.rispostaCorretta?.trim());
    if (isManu) { correzioneManuale[String(i)] = { corretto: true }; return; }
    totAuto++;
    const r = risposte[String(i)] || "";
    const ok = d.tipo === "completamento"
      ? r.trim().toLowerCase() === (d.rispostaCorretta || "").trim().toLowerCase()
      : r.trim() === (d.rispostaCorretta || "").trim();
    if (ok) corrette++;
  });
  const hasManuali = domande.some(d => d.tipo === "testo_libero" || (d.tipo === "completamento" && !d.rispostaCorretta?.trim()));
  const punteggio = hasManuali ? null : totAuto > 0 ? Math.round((corrette / totAuto) * 100) : 0;
  return { id: -1, quizId: -1, risposte, punteggio, totaleAutomatico: punteggio, correzioneManuale: hasManuali ? correzioneManuale : null, completatoAt: new Date().toISOString() };
}

// ── Risultati ─────────────────────────────────────────────────────────────────
function RisultatiView({ quiz, tentativo, previewMode }) {
  const { domande } = quiz;
  const risposte = tentativo.risposte;
  const corr = tentativo.correzioneManuale;
  const p = tentativo.punteggio;
  const [notaPopup, setNotaPopup] = useState<{ testo: string; nota: string; numero: number } | null>(null);

  return (
    <div>
      {previewMode && (
        <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 10, padding: "clamp(8px,1vw,12px) clamp(12px,1.5vw,20px)", fontSize: F.sm, color: "#92400e", fontWeight: 700, marginBottom: "clamp(16px,2vw,28px)", textAlign: "center" }}>
          Modalità anteprima — risultati non salvati
        </div>
      )}

      {/* Score card */}
      <div style={{ background: scoreBg(p), border: `2px solid ${scoreColor(p)}30`, borderRadius: 20, padding: "clamp(28px,4vw,56px) clamp(20px,3vw,40px)", textAlign: "center", marginBottom: "clamp(24px,3vw,40px)" }}>
        <div style={{ fontSize: "clamp(48px,6vw,80px)", marginBottom: "clamp(8px,1vw,14px)" }}>{scoreEmoji(p)}</div>
        {p !== null ? (
          <>
            <div style={{ fontSize: F.score, fontWeight: 900, color: scoreColor(p), lineHeight: 1, marginBottom: "clamp(10px,1.2vw,18px)" }}>{p}%</div>
            <div style={{ width: "100%", maxWidth: 320, margin: "0 auto clamp(12px,1.5vw,20px)", background: "#e5e7eb", borderRadius: 99, height: "clamp(8px,0.7vw,12px)", overflow: "hidden" }}>
              <div style={{ width: `${p}%`, height: "100%", background: scoreColor(p), borderRadius: 99, transition: "width 0.8s ease" }} />
            </div>
          </>
        ) : (
          <div style={{ fontSize: F.xl, fontWeight: 800, color: scoreColor(p), marginBottom: "clamp(10px,1.2vw,18px)" }}>In correzione</div>
        )}
        <div style={{ fontSize: F.base, color: scoreColor(p), fontWeight: 600 }}>{scoreMsg(p)}</div>
      </div>

      {/* Foto allegate (se presenti) */}
      {tentativo.allegati?.length > 0 && (
        <div style={{ marginBottom: "clamp(20px,2.5vw,36px)", padding: "clamp(14px,1.8vw,24px)", background: "#f8faff", border: "1.5px solid #c7d2fe", borderRadius: 16 }}>
          <div style={{ fontWeight: 700, fontSize: F.sm, color: "#4f46e5", marginBottom: 12 }}>
            📎 Foto allegate ({tentativo.allegati.length})
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {tentativo.allegati.map((url, i) => (
              <a key={i} href={url} target="_blank" rel="noopener noreferrer">
                <img src={url} alt={`Foto ${i + 1}`} style={{ width: 100, height: 100, objectFit: "cover", borderRadius: 10, border: "2px solid #dbe4f1", cursor: "pointer", display: "block" }} />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Domande */}
      <div style={{ display: "flex", flexDirection: "column", gap: "clamp(10px,1.2vw,16px)" }}>
        {domande.map((d, i) => {
          const risposta = risposte[String(i)];
          const isManu = d.tipo === "testo_libero" || (d.tipo === "completamento" && !d.rispostaCorretta?.trim());
          const corrInfo = corr?.[String(i)];
          let esito = "attesa";
          if (!isManu) {
            if (!risposta) esito = "errata";
            else if (d.tipo === "completamento") esito = risposta.trim().toLowerCase() === (d.rispostaCorretta || "").trim().toLowerCase() ? "corretta" : "errata";
            else esito = risposta.trim() === (d.rispostaCorretta || "").trim() ? "corretta" : "errata";
          } else {
            if (corrInfo === undefined || corrInfo === null) {
              esito = "attesa";
            } else if (typeof corrInfo.livello === "string") {
              // griglia di valutazione: solo "insufficiente" è errata, gli altri sono varianti di corretta
              esito = corrInfo.livello === "insufficiente" ? "errata" : "corretta";
            } else {
              // backward compat: vecchio formato { corretto: boolean }
              esito = corrInfo.corretto ? "corretta" : "errata";
            }
          }
          const ec = esito === "corretta" ? "#12753a" : esito === "attesa" ? "#92400e" : "#c62828";
          const eb = esito === "corretta" ? "#d1fae5" : esito === "attesa" ? "#fef3c7" : "#fee2e2";
          const borderC = esito === "corretta" ? "#a7f3d0" : esito === "attesa" ? "#fde68a" : "#fca5a5";
          const ei = esito === "corretta" ? "✓" : esito === "attesa" ? "⏳" : "✗";

          return (
            <div key={i} style={{ background: "#fff", border: `1.5px solid ${borderC}`, borderRadius: 14, overflow: "hidden" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "clamp(8px,1vw,14px)", padding: "clamp(10px,1.1vw,16px) clamp(14px,1.5vw,22px)", background: eb }}>
                <span style={{ width: "clamp(28px,2.2vw,38px)", height: "clamp(28px,2.2vw,38px)", borderRadius: "50%", background: ec, color: "#fff", fontWeight: 900, fontSize: F.base, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{ei}</span>
                <span style={{ fontSize: F.sm, fontWeight: 700, color: ec, flex: 1 }}>Domanda {i + 1}</span>
                <span style={{ fontSize: F.xs, background: `${TIPI_COLOR[d.tipo]}18`, color: TIPI_COLOR[d.tipo], borderRadius: 20, padding: "3px clamp(8px,0.8vw,14px)", fontWeight: 700 }}>{TIPI_LABEL[d.tipo]}</span>
              </div>
              <div style={{ padding: "clamp(12px,1.5vw,20px) clamp(14px,1.8vw,24px)" }}>
                <QuizFigura figura={d.figura} />
                <div style={{ fontSize: F.md, fontWeight: 600, color: "#20489a", marginBottom: "clamp(8px,1vw,14px)", lineHeight: 1.4 }}
                  dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(d.testo) }} />
                <div style={{ fontSize: F.base, color: "#374151", marginBottom: esito === "errata" && !isManu ? "clamp(6px,0.7vw,10px)" : 0 }}>
                  <span style={{ color: "#6b7280" }}>La tua risposta: </span>
                  {risposta ? <span style={{ fontWeight: 600 }}>{risposta}</span> : <em style={{ color: "#aaa" }}>non risposto</em>}
                </div>
                {!isManu && esito === "errata" && d.rispostaCorretta && (
                  <div style={{ fontSize: F.sm, color: "#12753a", fontWeight: 700, background: "#d1fae5", borderRadius: 8, padding: "clamp(5px,0.6vw,8px) clamp(10px,1vw,16px)", display: "inline-block", marginTop: "clamp(4px,0.5vw,8px)" }}>
                    Risposta corretta: {d.rispostaCorretta}
                  </div>
                )}
                {corrInfo?.nota && (
                  <button onClick={() => setNotaPopup({ testo: d.testo, nota: corrInfo.nota, numero: i + 1 })}
                    style={{ marginTop: "clamp(6px,0.8vw,12px)", display: "inline-flex", alignItems: "center", gap: 6, background: "#ede9fe", border: "1.5px solid #c4b5fd", borderRadius: 8, padding: "clamp(5px,0.6vw,8px) clamp(10px,1vw,16px)", cursor: "pointer", fontSize: F.sm, color: "#4f46e5", fontWeight: 600, fontStyle: "italic" }}>
                    💬 Nota del docente
                    <span style={{ fontSize: F.xs, fontWeight: 400, fontStyle: "normal", color: "#7c3aed" }}>Leggi →</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Popup nota docente */}
      {notaPopup && (
        <div style={{ position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}
          onClick={() => setNotaPopup(null)}>
          <div style={{ background: "#fff", borderRadius: 20, padding: "clamp(24px,3vw,40px)", maxWidth: 560, width: "100%", boxShadow: "0 8px 40px rgba(0,0,0,0.18)" }}
            onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: F.xs, fontWeight: 700, color: "#7c3aed", background: "#f3f0ff", borderRadius: 8, padding: "4px 12px", display: "inline-block", marginBottom: 10 }}>
              💬 Nota del docente — Domanda {notaPopup.numero}
            </div>
            <div style={{ fontSize: F.sm, color: "#6b7280", fontStyle: "italic", marginBottom: 16, lineHeight: 1.5, borderLeft: "3px solid #c4b5fd", paddingLeft: 12 }}>
              <span dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(notaPopup.testo) }} />
            </div>
            <div style={{ fontSize: F.base, color: "#1e1b4b", lineHeight: 1.7, background: "#faf5ff", borderRadius: 12, padding: "clamp(14px,1.5vw,20px)", whiteSpace: "pre-wrap" }}>
              {notaPopup.nota}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 20 }}>
              <button onClick={() => setNotaPopup(null)} style={{ background: "#4f46e5", color: "#fff", border: "none", borderRadius: 10, padding: "10px 28px", fontWeight: 700, fontSize: F.sm, cursor: "pointer" }}>
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Lista quiz per lezione (studente) ─────────────────────────────────────────
export function QuizListLezione({ lezioneId, isAdmin = false, navigation }: { lezioneId: number; isAdmin?: boolean; navigation: QuizNavigation }) {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  async function loadQuizzes() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/quiz?lezioneId=${lezioneId}`, { credentials: "include" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Impossibile caricare i test.");
      if (!Array.isArray(data)) throw new Error("Elenco dei test non valido.");

      const withAttempts = await Promise.all(data.map(async quiz => {
      if (isAdmin || quiz.modalita === "esercitazione") return { ...quiz, mioTentativo: null };
        const attemptResponse = await fetch(`/api/quiz/${quiz.id}/tentativo`, { credentials: "include" });
        const attempt = await attemptResponse.json();
        if (!attemptResponse.ok) throw new Error(attempt.error || "Impossibile caricare i tentativi.");
        return { ...quiz, mioTentativo: attempt };
      }));
      setQuizzes(withAttempts);
    } catch (e) {
      setError(e.message || "Impossibile caricare i test.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (navigation.quizId === null) loadQuizzes(); }, [lezioneId, isAdmin, navigation.quizId]);

  if (navigation.quizId !== null) return <QuizPlayer quizId={navigation.quizId} onClose={navigation.close} confirmBack={navigation.confirmBack} previewMode={isAdmin} fullScreen />;
  if (loading) return <Spinner text="Carico i test..." />;
  if (error) return <div role="alert" style={{ textAlign: "center", padding: "40px 20px", color: "#b91c1c", fontSize: 13 }}>{error}</div>;
  if (quizzes.length === 0) return <div style={{ textAlign: "center", padding: "40px 20px", color: "#aaa", fontSize: 13 }}>Nessun test disponibile.</div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 14, color: "#20489a", marginBottom: 4 }}>Mettiti alla prova ({quizzes.length})</div>
      {quizzes.map(q => {
        const fatto = !!q.mioTentativo;
        const p = q.mioTentativo?.punteggio;
        const esercitazione = q.modalita === "esercitazione";
        const stato = !isAdmin && !esercitazione ? statoQuiz(q.mioTentativo, q.avvii?.length > 0, q.domande) : null;
        return (
          <div key={q.id} style={{ background: "#fff", border: "1.5px solid #dbe4f1", borderRadius: 12, padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#20489a" }}>{q.titolo}</div>
              <div style={{ fontSize: 12, color: "#6b7280", marginTop: 3 }}>
                {q.domande.length} domande{esercitazione ? " · Esercitazione guidata, senza voto" : ""}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0, flexWrap: "wrap" }}>
              {stato && <QuizStato stato={stato} />}
              {!isAdmin && fatto && p !== null && <span style={{ background: scoreBg(p), color: scoreColor(p), borderRadius: 20, padding: "3px 12px", fontWeight: 800, fontSize: 12 }}>{stato === "in_correzione" ? "Provvisorio: " : ""}{p}%</span>}
              <button onClick={() => navigation.open(q.id)} style={{ background: fatto ? "#e3eefe" : "#1cb0f6", color: fatto ? "#20489a" : "#fff", border: "none", borderRadius: 8, padding: "8px 18px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                {isAdmin ? "Anteprima" : esercitazione ? "Apri esercitazione" : fatto ? p === null ? "Continua" : "Rivedi" : stato === "in_corso" ? "Riprendi" : "Inizia"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── QuizPlayer principale ──────────────────────────────────────────────────────
export default function QuizPlayer({ quizId, onClose, confirmBack, previewMode = false, fullScreen = false }: {
  quizId: number; onClose?: () => void; confirmBack?: MutableRefObject<(() => boolean) | null>; previewMode?: boolean; fullScreen?: boolean;
}) {
  const { data: session, status: sessionStatus } = useSession();
  const clienteId = session?.user?.clienteId;
  const ruolo = session?.user?.role;
  const localDraftKey = !previewMode && clienteId && ruolo !== "admin" && ruolo !== "operatore"
    ? `quiz-draft:${clienteId}:${quizId}`
    : null;
  const [quiz, setQuiz] = useState(null);
  const [loading, setLoading] = useState(true);
  const [risposte, setRisposte] = useState({});
  const [soluzioniRivelate, setSoluzioniRivelate] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [inviato, setInviato] = useState(false);
  const [tentativo, setTentativo] = useState(null);
  const [editingSubmitted, setEditingSubmitted] = useState(false);
  const [allegati, setAllegati] = useState<string[]>([]);
  const [uploadingFoto, setUploadingFoto] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [draftMessage, setDraftMessage] = useState("");
  const [avvioState, setAvvioState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  function confermaUscita() {
    if (loading || !quiz || inviato) return true;
    if (quiz.modalita === "esercitazione") {
      return confirm(localDraftKey
        ? "Vuoi uscire dall'esercitazione? Le risposte restano salvate solo in questo browser."
        : "Vuoi uscire dall'esercitazione? Le risposte non verranno salvate.");
    }
    const message = localDraftKey
      ? "Vuoi uscire dal test? Le risposte della bozza restano salvate solo in questo browser."
      : "Vuoi abbandonare il test? Le risposte inserite non verranno salvate.";
    return confirm(message);
  }

  useEffect(() => {
    if (!confirmBack) return;
    confirmBack.current = confermaUscita;
    return () => { confirmBack.current = null; };
  }, [confirmBack, loading, quiz, inviato, localDraftKey]);

  async function registraAvvio() {
    setAvvioState("saving");
    try {
      const response = await fetch(`/api/quiz/${quizId}/avvio`, { method: "POST", credentials: "include" });
      if (!response.ok) throw new Error("Impossibile registrare l'avvio del test.");
      setAvvioState("saved");
    } catch (error) {
      console.error("[quiz] Impossibile registrare l'avvio:", error);
      setAvvioState("error");
    }
  }

  useEffect(() => {
    if (sessionStatus === "loading") return;
    let active = true;
    setLoading(true);
    setQuiz(null);
    setDraftLoaded(false);
    setDraftMessage("");
    fetch(`/api/quiz/${quizId}`, { credentials: "include" })
      .then(r => r.json())
      .then(data => {
        if (!active) return;
        setQuiz(data);
        const tentativoEsistente = !previewMode ? data.mioTentativo : null;
        if (tentativoEsistente) {
          setTentativo(tentativoEsistente);
          setInviato(true);
          setEditingSubmitted(false);
          setRisposte(tentativoEsistente.risposte || {});
          setSoluzioniRivelate({});
          setAllegati(Array.isArray(tentativoEsistente.allegati) ? tentativoEsistente.allegati : []);

          const modificabile = tentativoEsistente.punteggio === null && tentativoEsistente.correzioneManuale == null;
          if (localDraftKey && modificabile) {
            try {
              const draft = readQuizDraft(localDraftKey);
              if (draft) {
                setRisposte(draft.risposte);
                setAllegati(draft.allegati);
                setSoluzioniRivelate(draft.soluzioniRivelate);
                setInviato(false);
                setEditingSubmitted(true);
                setDraftMessage("Bozza locale ripristinata.");
              }
            } catch (error) {
              setDraftMessage(error instanceof Error ? error.message : "Impossibile leggere la bozza salvata nel browser.");
            }
          } else if (localDraftKey) {
            try {
              window.localStorage.removeItem(localDraftKey);
            } catch {
              setDraftMessage("Non è stato possibile rimuovere la bozza locale precedente.");
            }
          }
        } else {
          setTentativo(null);
          setInviato(false);
          setEditingSubmitted(false);
          setAllegati([]);
          setSoluzioniRivelate({});
          if (localDraftKey) {
            try {
              const draft = readQuizDraft(localDraftKey);
              if (draft) {
                setRisposte(draft.risposte);
                setAllegati(draft.allegati);
                setSoluzioniRivelate(draft.soluzioniRivelate);
                setDraftMessage("Bozza locale ripristinata.");
              } else {
                setRisposte({});
                setSoluzioniRivelate({});
              }
            } catch (error) {
              setRisposte({});
              setSoluzioniRivelate({});
              setDraftMessage(error instanceof Error ? error.message : "Impossibile leggere la bozza salvata nel browser.");
            }
          } else {
            setRisposte({});
            setSoluzioniRivelate({});
          }
        }
        setDraftLoaded(true);
      })
      .catch(error => {
        if (active) setDraftMessage(error instanceof Error ? error.message : "Impossibile caricare il test.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [quizId, previewMode, sessionStatus, localDraftKey]);

  useEffect(() => {
    if (!quiz || !draftLoaded || !localDraftKey || previewMode) return;
    const puoSalvare = !inviato || (editingSubmitted && tentativo?.punteggio === null);
    if (!puoSalvare) return;

    const hasAnswers = Object.values(risposte).some(Boolean) || allegati.length > 0 || Object.values(soluzioniRivelate).some(Boolean);
    try {
      if (hasAnswers) {
        window.localStorage.setItem(localDraftKey, JSON.stringify({ risposte, allegati, soluzioniRivelate }));
        setDraftMessage("Bozza salvata solo in questo browser.");
      } else {
        window.localStorage.removeItem(localDraftKey);
        setDraftMessage("Salvataggio automatico attivo solo in questo browser.");
      }
    } catch {
      setDraftMessage("Impossibile salvare la bozza nel browser. Non chiudere la pagina se vuoi conservare le risposte.");
    }
  }, [quiz, draftLoaded, localDraftKey, previewMode, inviato, editingSubmitted, tentativo, risposte, allegati, soluzioniRivelate]);

  useEffect(() => {
    if (!quiz || quiz.modalita === "esercitazione" || !draftLoaded || !localDraftKey || previewMode || inviato || editingSubmitted || avvioState !== "idle") return;
    if (Object.values(risposte).some(Boolean) || allegati.length > 0) registraAvvio();
  }, [quiz, draftLoaded, localDraftKey, previewMode, inviato, editingSubmitted, avvioState, risposte, allegati]);

  async function handleAddFoto(e) {
    const files = Array.from(e.target.files as FileList);
    if (!files.length) return;
    setUploadingFoto(true);
    try {
      const urls = await Promise.all(files.map(async (file: File) => {
        const fd = new FormData();
        fd.append("file", file);
        const r = await fetch("/api/quiz/foto", { method: "POST", credentials: "include", body: fd });
        if (!r.ok) { const err = await r.json(); throw new Error(err.error || "Upload fallito"); }
        return (await r.json()).url as string;
      }));
      setAllegati(prev => [...prev, ...urls]);
    } catch (e: any) {
      alert("Errore nel caricamento della foto: " + e.message);
    } finally {
      setUploadingFoto(false);
      e.target.value = "";
    }
  }

  async function handleSubmit() {
    if (!quiz) return;
    if (quiz.modalita === "esercitazione") return;
    const nonRisposto = quiz.domande.some((_, i) => !risposte[String(i)]);
    if (nonRisposto && !confirm("Hai lasciato alcune risposte vuote. Inviare comunque?")) return;
    if (previewMode) { setTentativo(buildPreviewTentativo(quiz.domande, risposte)); setInviato(true); return; }
    setSubmitting(true);
    try {
      const updating = !!tentativo?.id;
      const res = await fetch(`/api/quiz/${quizId}/tentativo`, { method: updating ? "PATCH" : "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ risposte, allegati }) });
      if (!res.ok) {
        const err = await res.json();
        if (updating && res.status === 409) {
          const latestRes = await fetch(`/api/quiz/${quizId}`, { credentials: "include" });
          if (latestRes.ok) {
            const latestQuiz = await latestRes.json();
            if (latestQuiz.mioTentativo) {
              setTentativo(latestQuiz.mioTentativo);
              setRisposte(latestQuiz.mioTentativo.risposte || {});
              setAllegati(Array.isArray(latestQuiz.mioTentativo.allegati) ? latestQuiz.mioTentativo.allegati : []);
              setInviato(true);
              setEditingSubmitted(false);
              if (localDraftKey) {
                try {
                  window.localStorage.removeItem(localDraftKey);
                } catch {
                  setDraftMessage("La correzione è terminata, ma non è stato possibile rimuovere la bozza locale.");
                }
              }
            }
          }
        }
        alert(err.error || "Errore invio");
        return;
      }
      setTentativo(await res.json());
      setInviato(true);
      setEditingSubmitted(false);
      if (localDraftKey) {
        try {
          window.localStorage.removeItem(localDraftKey);
          setDraftMessage("");
        } catch {
          setDraftMessage("Consegna salvata, ma non è stato possibile rimuovere la bozza locale.");
        }
      }
    } finally { setSubmitting(false); }
  }

  if (loading || !quiz) {
    const msg = <div style={{ padding: 40, textAlign: "center", color: "#20489a", fontSize: F.base }}>{loading ? "Caricamento..." : "Test non trovato."}</div>;
    return fullScreen ? <FullScreenWrap onClose={onClose} title="" previewMode={previewMode}>{msg}</FullScreenWrap> : msg;
  }

  const domande = quiz.domande;
  const risposteCount = Object.values(risposte).filter(Boolean).length;

  const esercitazione = quiz.modalita === "esercitazione";
  const inCorrezione = !esercitazione && !previewMode && tentativo?.punteggio === null && tentativo?.correzioneManuale == null;
  const body = inviato && tentativo ? (
    <>
      {inCorrezione ? (
        <div style={{ background: "#fff7ed", border: "1.5px solid #fed7aa", borderRadius: 16, padding: "clamp(20px,3vw,36px)", textAlign: "center" }}>
          <div style={{ fontSize: F.md, color: "#92400e", fontWeight: 700, marginBottom: 10 }}>Test in attesa della correzione del docente.</div>
          <div style={{ fontSize: F.sm, color: "#78350f", marginBottom: 20 }}>Puoi ancora completare o modificare le risposte prima che venga corretto.</div>
          <button onClick={() => { setEditingSubmitted(true); setInviato(false); }}
            style={{ background: "#1cb0f6", color: "#fff", border: "none", borderRadius: 12, padding: "clamp(12px,1.3vw,18px) clamp(28px,3vw,44px)", fontWeight: 800, fontSize: F.md, cursor: "pointer" }}>
            Continua a rispondere
          </button>
        </div>
      ) : <RisultatiView quiz={quiz} tentativo={tentativo} previewMode={previewMode} />}
      {onClose && (
        <div style={{ marginTop: "clamp(24px,3vw,40px)", textAlign: "center" }}>
          <button onClick={onClose} style={{ background: "#20489a", color: "#fff", border: "none", borderRadius: 12, padding: "clamp(12px,1.3vw,18px) clamp(32px,3.5vw,52px)", fontWeight: 800, fontSize: F.md, cursor: "pointer" }}>
            ← Torna indietro
          </button>
        </div>
      )}
    </>
  ) : (
    <>
      {esercitazione && (
        <div style={{ background: "#eff6ff", border: "1.5px solid #bfdbfe", borderRadius: 12, padding: "14px 18px", color: "#1e40af", fontSize: F.sm, marginBottom: "clamp(18px,2vw,28px)" }}>
          Prova a rispondere a ogni domanda, poi seleziona <strong>Rivela la risposta</strong>. Le risposte restano in questo browser e non vengono inviate né valutate.
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: "clamp(14px,1.5vw,22px)", marginBottom: "clamp(28px,3vw,44px)" }}>
        {domande.map((d, i) => {
          const risposta = risposte[String(i)] || "";
          const set = (v) => {
            setRisposte(prev => ({ ...prev, [String(i)]: v }));
            if (esercitazione) setSoluzioniRivelate(prev => ({ ...prev, [String(i)]: false }));
          };
          const answered = !!risposta;
          const rispostaCorretta = d.tipo === "vero_falso" && d.rispostaCorretta
            ? d.rispostaCorretta.charAt(0).toUpperCase() + d.rispostaCorretta.slice(1)
            : d.rispostaCorretta;
          const soluzione = [
            rispostaCorretta ? `Risposta corretta: ${rispostaCorretta}` : "",
            d.rispostaAttesa || "",
          ].filter(Boolean).join("\n\n");
          const soluzioneCampo = d.tipo === "testo_libero"
            ? d.rispostaAttesa || ""
            : d.tipo === "completamento"
              ? d.rispostaCorretta || d.rispostaAttesa || ""
              : "";
          const soluzioneRivelata = esercitazione && !!soluzioniRivelate[String(i)];
          const rispostaVisualizzata = soluzioneRivelata && soluzioneCampo ? soluzioneCampo : risposta;
          return (
            <div key={i} style={{ background: "#fff", border: `2px solid ${answered ? "#bfdbfe" : "#e5e7eb"}`, borderRadius: 16, overflow: "hidden", transition: "border-color 0.2s" }}>
              {/* Header card domanda */}
              <div style={{ display: "flex", alignItems: "center", gap: "clamp(10px,1.1vw,16px)", padding: "clamp(10px,1.1vw,16px) clamp(14px,1.5vw,22px)", background: answered ? "#eff6ff" : "#f9fafb", borderBottom: "1px solid #e5e7eb" }}>
                <span style={{ width: "clamp(30px,2.4vw,42px)", height: "clamp(30px,2.4vw,42px)", borderRadius: "50%", background: answered ? "#1cb0f6" : "#d1d5db", color: "#fff", fontWeight: 900, fontSize: F.base, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background 0.2s" }}>
                  {answered ? "✓" : i + 1}
                </span>
                <span style={{ fontSize: F.sm, color: "#6b7280", flex: 1, fontWeight: 600 }}>Domanda {i + 1} di {domande.length}</span>
                <span style={{ fontSize: F.xs, background: `${TIPI_COLOR[d.tipo]}15`, color: TIPI_COLOR[d.tipo], borderRadius: 20, padding: "clamp(3px,0.3vw,5px) clamp(10px,1vw,16px)", fontWeight: 700 }}>{TIPI_LABEL[d.tipo]}</span>
              </div>

              {/* Body */}
              <div style={{ padding: "clamp(18px,2vw,30px) clamp(18px,2.2vw,32px)" }}>
                <QuizFigura figura={d.figura} />
                <div style={{ fontSize: F.md, fontWeight: 700, color: "#1e1b4b", marginBottom: "clamp(16px,2vw,28px)", lineHeight: 1.5 }}
                  dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(d.testo) }} />

                {d.tipo === "mcq" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "clamp(8px,0.9vw,14px)" }}>
                    {(d.opzioni || []).filter(o => o.trim()).map((op, oi) => {
                      const sel = risposta === op;
                      return (
                        <label key={oi} onClick={() => set(op)} style={{ display: "flex", alignItems: "center", gap: "clamp(12px,1.3vw,20px)", cursor: "pointer", padding: "clamp(12px,1.3vw,18px) clamp(14px,1.5vw,22px)", borderRadius: 12, border: `2px solid ${sel ? "#1cb0f6" : "#e5e7eb"}`, background: sel ? "#eff6ff" : "#fff", transition: "all 0.15s", userSelect: "none" }}>
                          <span style={{ width: "clamp(20px,1.6vw,28px)", height: "clamp(20px,1.6vw,28px)", borderRadius: "50%", border: `2px solid ${sel ? "#1cb0f6" : "#d1d5db"}`, background: sel ? "#1cb0f6" : "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "all 0.15s" }}>
                            {sel && <span style={{ width: "clamp(7px,0.6vw,10px)", height: "clamp(7px,0.6vw,10px)", borderRadius: "50%", background: "#fff" }} />}
                          </span>
                          <span style={{ fontSize: F.base, color: sel ? "#1e40af" : "#374151", fontWeight: sel ? 700 : 400 }}>{op}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {d.tipo === "vero_falso" && (
                  <div style={{ display: "flex", gap: "clamp(12px,1.5vw,22px)" }}>
                    {[{ v: "vero", label: "✓  Vero", color: "#059669" }, { v: "falso", label: "✗  Falso", color: "#dc2626" }].map(({ v, label, color }) => {
                      const sel = risposta === v;
                      return (
                        <label key={v} onClick={() => set(v)} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: "clamp(16px,2vw,28px)", borderRadius: 14, border: `2px solid ${sel ? color : "#e5e7eb"}`, background: sel ? `${color}12` : "#fff", color: sel ? color : "#9ca3af", fontWeight: sel ? 800 : 500, fontSize: F.lg, transition: "all 0.15s", userSelect: "none" }}>
                          {label}
                        </label>
                      );
                    })}
                  </div>
                )}

                {d.tipo === "completamento" && (
                  <input value={rispostaVisualizzata} onChange={e => set(e.target.value)} readOnly={soluzioneRivelata}
                    style={{ display: "block", width: "100%", border: `2px solid ${soluzioneRivelata ? "#86efac" : risposta ? "#1cb0f6" : "#e5e7eb"}`, borderRadius: 12, padding: "clamp(12px,1.3vw,18px) clamp(14px,1.5vw,22px)", fontSize: F.base, fontFamily: "inherit", boxSizing: "border-box", outline: "none", transition: "border-color 0.2s", background: soluzioneRivelata ? "#f0fdf4" : "#fff" }}
                    placeholder="Scrivi la tua risposta..." />
                )}

                {d.tipo === "testo_libero" && (
                  <div>
                    <textarea value={rispostaVisualizzata} onChange={e => set(e.target.value)} readOnly={soluzioneRivelata} rows={5}
                      style={{ display: "block", width: "100%", border: `2px solid ${soluzioneRivelata ? "#86efac" : risposta ? "#7c3aed" : "#e5e7eb"}`, borderRadius: 12, padding: "clamp(12px,1.3vw,18px) clamp(14px,1.5vw,22px)", fontSize: F.base, fontFamily: "inherit", boxSizing: "border-box", resize: "vertical", outline: "none", transition: "border-color 0.2s", background: soluzioneRivelata ? "#f0fdf4" : "#fff" }}
                      placeholder="Scrivi qui la tua risposta..." />
                  </div>
                )}

                {esercitazione && (
                  <div style={{ marginTop: "clamp(16px,1.8vw,24px)" }}>
                    <button
                      type="button"
                      onClick={() => setSoluzioniRivelate(prev => ({ ...prev, [String(i)]: !prev[String(i)] }))}
                      disabled={!risposta.trim() || !soluzione}
                      aria-expanded={!!soluzioniRivelate[String(i)]}
                      style={{
                        background: risposta.trim() && soluzione ? "#e0e7ff" : "#f3f4f6",
                        color: risposta.trim() && soluzione ? "#3730a3" : "#9ca3af",
                        border: "1px solid #c7d2fe", borderRadius: 8, padding: "9px 14px",
                        fontWeight: 700, fontSize: F.sm, cursor: risposta.trim() && soluzione ? "pointer" : "not-allowed",
                      }}>
                      {soluzioniRivelate[String(i)] ? "Nascondi la risposta" : "Rivela la risposta"}
                    </button>
                    {!risposta.trim() && (
                      <span style={{ marginLeft: 10, fontSize: F.xs, color: "#6b7280" }}>Inserisci prima il tuo tentativo.</span>
                    )}
                    {soluzioniRivelate[String(i)] && soluzione && !soluzioneCampo && (
                      <div style={{ marginTop: 12, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "14px 16px", color: "#14532d", fontSize: F.base, lineHeight: 1.65, whiteSpace: "pre-wrap" }}
                        dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(soluzione) }} />
                    )}
                    {soluzioniRivelate[String(i)] && soluzione && d.tipo === "completamento" && !!d.rispostaCorretta && (
                      <div style={{ marginTop: 12, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "14px 16px", color: "#14532d", fontSize: F.base, lineHeight: 1.65, whiteSpace: "pre-wrap" }}
                        dangerouslySetInnerHTML={{ __html: renderInlineMathHtml(soluzione) }} />
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sezione foto allegate */}
      {!previewMode && !esercitazione && (
        <div style={{ marginBottom: "clamp(20px,2.5vw,36px)", padding: "clamp(16px,2vw,28px)", background: "#f8faff", border: "2px dashed #c7d2fe", borderRadius: 16 }}>
          <div style={{ fontWeight: 700, fontSize: F.sm, color: "#4f46e5", marginBottom: 12 }}>
            📎 Allega foto del foglio{" "}
            <span style={{ fontWeight: 400, color: "#9ca3af", fontSize: F.xs }}>(opzionale)</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
            {allegati.map((url, i) => (
              <div key={i} style={{ position: "relative", width: 80, height: 80 }}>
                <img src={url} alt={`Allegato ${i + 1}`} style={{ width: 80, height: 80, objectFit: "cover", borderRadius: 10, border: "2px solid #dbe4f1", display: "block" }} />
                <button
                  onClick={() => setAllegati(prev => prev.filter((_, j) => j !== i))}
                  style={{ position: "absolute", top: -6, right: -6, background: "#dc2626", color: "#fff", border: "none", borderRadius: "50%", width: 22, height: 22, cursor: "pointer", fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", padding: 0, lineHeight: 1 }}>
                  ✕
                </button>
              </div>
            ))}
            {uploadingFoto && (
              <div style={{ width: 80, height: 80, borderRadius: 10, background: "#e0e7ff", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ fontSize: 20 }}>⏳</span>
              </div>
            )}
            <label style={{ width: 80, height: 80, borderRadius: 10, border: "2px dashed #c7d2fe", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: uploadingFoto ? "not-allowed" : "pointer", color: "#818cf8", fontSize: 11, fontWeight: 700, gap: 4, userSelect: "none" }}>
              <span style={{ fontSize: 24, lineHeight: 1 }}>+</span>
              <span>Foto</span>
              <input type="file" accept="image/*" multiple style={{ display: "none" }} onChange={handleAddFoto} disabled={uploadingFoto} />
            </label>
          </div>
        </div>
      )}

      {esercitazione ? (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "14px 16px", background: "#f8fafc", borderRadius: 10, color: "#475569", fontSize: F.sm }}>
          <span>{risposteCount} di {domande.length} domande tentate · Nessun invio o voto</span>
          {!previewMode && localDraftKey && draftLoaded && (
            <span role="status" style={{ color: draftMessage.startsWith("Impossibile") ? "#b91c1c" : "#64748b" }}>
              {draftMessage || "Salvataggio automatico solo in questo browser."}
            </span>
          )}
        </div>
      ) : (
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "clamp(12px,1.5vw,24px)" }}>
          {avvioState === "error" && !inviato && <span role="alert" style={{ color: "#b91c1c", fontSize: F.xs }}>
            Avvio non registrato. <button type="button" onClick={registraAvvio}>Riprova</button>
          </span>}
          {!previewMode && localDraftKey && draftLoaded && (
            <span role="status" style={{ fontSize: F.xs, color: draftMessage.startsWith("Impossibile") ? "#b91c1c" : "#6b7280", marginRight: "auto" }}>
              {draftMessage || "Salvataggio automatico attivo solo in questo browser."}
            </span>
          )}
          <span style={{ fontSize: F.sm, color: risposteCount === domande.length ? "#12753a" : "#6b7280", fontWeight: 600 }}>
            {risposteCount === domande.length ? "✓ Tutto risposto" : `${domande.length - risposteCount} senza risposta`}
          </span>
          <button onClick={handleSubmit} disabled={submitting} style={{ background: submitting ? "#d1d5db" : "#1cb0f6", color: "#fff", border: "none", borderRadius: 12, padding: "clamp(12px,1.4vw,20px) clamp(28px,3.5vw,52px)", fontWeight: 800, fontSize: F.md, cursor: submitting ? "not-allowed" : "pointer", transition: "background 0.2s" }}>
            {submitting ? "Invio..." : previewMode ? "Vedi risultati" : "Invia test"}
          </button>
        </div>
      )}
    </>
  );

  if (fullScreen) {
    const handleEsci = onClose ? () => { if (confermaUscita()) onClose(); } : undefined;
    return (
      <FullScreenWrap
        title={quiz.titolo}
        onClose={handleEsci}
        progress={inviato ? null : { pct: Math.round((risposteCount / domande.length) * 100), count: risposteCount, total: domande.length }}
        previewMode={previewMode}
      >
        {body}
      </FullScreenWrap>
    );
  }
  return <div style={{ maxWidth: "min(900px, 92vw)", margin: "0 auto" }}>{body}</div>;
}

// ── Wrapper fullscreen ─────────────────────────────────────────────────────────
function FullScreenWrap({ title, onClose, progress, previewMode, children }) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#f0f4ff", overflowY: "auto", display: "flex", flexDirection: "column" }}>
      {/* Barra top */}
      <div style={{ background: "#20489a", position: "sticky", top: 0, zIndex: 10, padding: "0 clamp(16px,2vw,32px)", display: "flex", alignItems: "center", gap: "clamp(12px,1.5vw,24px)", minHeight: "clamp(52px,5vw,68px)", flexShrink: 0 }}>
        {onClose && (
          <button onClick={onClose} style={{ background: "transparent", border: "1.5px solid rgba(255,255,255,0.4)", borderRadius: 8, padding: "clamp(6px,0.6vw,10px) clamp(12px,1.3vw,20px)", color: "#fff", cursor: "pointer", fontSize: F.sm, fontWeight: 600, flexShrink: 0, whiteSpace: "nowrap" }}>
            ← Esci
          </button>
        )}
        <span style={{ color: "#fff", fontWeight: 700, fontSize: F.md, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {previewMode && <span style={{ fontSize: F.xs, background: "#f59e0b", color: "#fff", borderRadius: 6, padding: "2px clamp(6px,0.7vw,10px)", marginRight: "clamp(8px,1vw,14px)", fontWeight: 800, verticalAlign: "middle" }}>ANTEPRIMA</span>}
          {title}
        </span>
        {progress && (
          <span style={{ color: "#93c5fd", fontSize: F.sm, fontWeight: 700, flexShrink: 0 }}>
            {progress.count}/{progress.total}
          </span>
        )}
      </div>

      {/* Barra progresso */}
      {progress && (
        <div style={{ height: "clamp(4px,0.4vw,6px)", background: "#c7d2fe", flexShrink: 0 }}>
          <div style={{ width: `${progress.pct}%`, height: "100%", background: "#1cb0f6", transition: "width 0.3s ease" }} />
        </div>
      )}

      {/* Contenuto */}
      <div style={{ flex: 1, padding: "clamp(24px,3vw,48px) clamp(16px,4vw,48px) clamp(40px,5vw,72px)", maxWidth: "min(1000px, 92vw)", width: "100%", margin: "0 auto", boxSizing: "border-box" }}>
        {children}
      </div>
    </div>
  );
}

// @ts-nocheck
"use client";
import { useEffect, useState, useRef, Suspense } from "react";
import { useSession } from "next-auth/react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import Navbar from "../../components/Navbar";
import QuizPlayer, { QuizListLezione } from "../../components/quiz/QuizPlayer";
import { useQuizNavigation } from "../../components/quiz/useQuizNavigation";
import { FullPageSpinner } from "../../components/Spinner";
import AssegnaLezioneModal from "../../components/lezioni/AssegnaLezioneModal";

const MATERIE = [
  "Matematica","Fisica","Chimica","Biologia","Informatica",
  "Italiano","Latino","Storia","Filosofia","Inglese","Scienze","Generale"
];
const ANNI = ["I","II","III","IV","V"];

// ── Utility: legge file come testo ───────────────────────────────────────────
function readHtmlFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsText(file, "utf-8");
  });
}

function readBinaryFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

// ── Patch HTML per navigazione sicura nell'iframe ────────────────────────────
// Senza questo, i link <a href="#id"> in srcDoc navigano il parent (Next.js router),
// e i link relativi caricano la app dentro l'iframe.
function injectIframeNav(html: string): string {
  if (!html) return html;
  const baseTag = '<base target="_blank">';
  const fixScript = `<script>
(function(){
  // Anchor nav: scrollIntoView invece di navigare il parent
  document.addEventListener('click', function(e){
    var a = e.target.closest('a');
    if (!a) return;
    var href = a.getAttribute('href');
    if (!href) return;
    if (href.startsWith('#')) {
      e.preventDefault();
      var el = document.getElementById(href.slice(1));
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, true);
  // Auto-resize: segnala l'altezza reale del contenuto al parent
  function sendHeight() {
    var h = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight, document.body.offsetHeight);
    window.parent.postMessage({ iframeHeight: h }, '*');
  }
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(sendHeight).observe(document.body);
  }
  window.addEventListener('load', sendHeight);
  sendHeight();
})();
<\/script>`;
  if (html.includes('</head>')) return html.replace('</head>', baseTag + '\n' + fixScript + '\n</head>');
  if (html.includes('<head>')) return html.replace('<head>', '<head>' + baseTag + '\n' + fixScript);
  return baseTag + fixScript + html;
}

// ── Convertitori per strumenti interattivi ────────────────────────────────────
function buildGgbHtml(base64) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>*{margin:0;padding:0;box-sizing:border-box}body{overflow:hidden;background:#fff}
#ggb-container{width:100vw;height:100vh}</style>
<script src="https://www.geogebra.org/apps/deployggb.js"><\/script>
</head><body><div id="ggb-container"></div>
<script>
var a=new GGBApplet({"appName":"geometry","width":window.innerWidth,"height":window.innerHeight,
"ggbBase64":"${base64}","showToolBar":true,"showAlgebraInput":false,"showMenuBar":false,
"enableRightClick":false,"scaleContainerClass":"ggb-container"},true);
window.addEventListener("load",function(){a.inject("ggb-container");});
<\/script></body></html>`;
}

function buildSvgHtml(svgText) {
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>*{margin:0;padding:0}body{display:flex;justify-content:center;align-items:flex-start;padding:20px;background:#fff}
svg{max-width:100%;height:auto}</style>
</head><body>${svgText}</body></html>`;
}

function buildJsonHtml(jsonText, filename) {
  const escaped = jsonText.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>body{margin:0;padding:16px;font-family:monospace;font-size:13px;background:#1e1e2e;color:#cdd6f4;white-space:pre-wrap;word-break:break-all}
.title{color:#89b4fa;font-family:Arial;font-size:14px;font-weight:bold;margin-bottom:12px;display:block}</style>
</head><body><span class="title">${filename}</span>${escaped}</body></html>`;
}

function buildIpynbHtml(ipynbText) {
  try {
    const nb = JSON.parse(ipynbText);
    const cells = (nb.cells || []).map(cell => {
      const src = Array.isArray(cell.source) ? cell.source.join('') : (cell.source || '');
      const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      if (cell.cell_type === 'markdown') {
        return `<div class="cell md"><pre>${esc(src)}</pre></div>`;
      }
      if (cell.cell_type === 'code') {
        const outs = (cell.outputs || []).map(o => {
          const t = o.text ? (Array.isArray(o.text)?o.text.join(''):o.text)
            : o.data?.['text/plain'] ? (Array.isArray(o.data['text/plain'])?o.data['text/plain'].join(''):o.data['text/plain']) : '';
          return t ? `<div class="output">${esc(t)}</div>` : '';
        }).join('');
        return `<div class="cell code"><pre>${esc(src)}</pre>${outs}</div>`;
      }
      return '';
    }).join('');
    return `<!DOCTYPE html><html><head><meta charset="UTF-8">
<style>body{margin:0;padding:16px;font-family:Arial,sans-serif;background:#fff;color:#111}
.cell{border:1px solid #e5e7eb;border-radius:8px;margin-bottom:12px;overflow:hidden}
.cell.md pre{margin:0;padding:12px 16px;background:#f9fafb;font-family:inherit;font-size:14px;white-space:pre-wrap}
.cell.code pre{margin:0;padding:12px 16px;background:#1e1e2e;color:#cdd6f4;font-size:13px;overflow-x:auto;white-space:pre}
.output{padding:8px 16px;background:#f0f4ff;font-family:monospace;font-size:12px;white-space:pre-wrap;border-top:1px solid #e5e7eb}
</style></head><body>${cells}</body></html>`;
  } catch {
    return `<!DOCTYPE html><html><body><pre style="padding:16px;font-family:monospace;white-space:pre-wrap">${ipynbText.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</pre></body></html>`;
  }
}

// ── Download contenuto lezione ────────────────────────────────────────────────
function downloadContenuto(html, titolo, sezione, conCopyright = false) {
  const year = new Date().getFullYear();
  const banner = `<div style="position:fixed;bottom:0;left:0;right:0;background:rgba(32,72,154,0.93);color:#fff;text-align:center;padding:6px 12px;font-size:11px;font-family:Arial,sans-serif;z-index:99999;letter-spacing:0.3px">© ${year} Recuperiamo · Materiale didattico riservato agli studenti della piattaforma · Vietata la riproduzione non autorizzata</div>`;
  const comment = `\n<!-- © ${year} Recuperiamo - ${titolo} - Materiale protetto da copyright - Tutti i diritti riservati -->`;
  const contenuto = conCopyright
    ? (html.includes('</body>')
      ? html.replace('</body>', banner + '\n</body>') + comment
      : html + banner + comment)
    : html;
  const slug = `${titolo}-${sezione}`.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
  const blob = new Blob([contenuto], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function convertFileToHtml(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'ggb') {
    const buf = await readBinaryFile(file);
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
    return buildGgbHtml(btoa(bin));
  }
  const text = await readHtmlFile(file);
  if (ext === 'svg') return buildSvgHtml(text);
  if (ext === 'json') return buildJsonHtml(text, file.name);
  if (ext === 'ipynb') return buildIpynbHtml(text);
  return text; // html, htm e qualsiasi altro formato testuale
}

// ── Componente upload sezione HTML ────────────────────────────────────────────
function UploadSection({ label, htmlKey, value, onUploaded }) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const html = await readHtmlFile(file);
      await onUploaded(htmlKey, html);
    } catch {
      alert("Errore nella lettura del file");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ fontSize: 13, fontWeight: 600, color: "#20489a", minWidth: 60 }}>{label}</span>
      {value ? (
        <span style={{ fontSize: 12, color: "#12753a", fontWeight: 600, background: "#c7f7d7", borderRadius: 20, padding: "3px 10px" }}>✓ Caricato</span>
      ) : (
        <span style={{ fontSize: 12, color: "#aaa" }}>Nessun file</span>
      )}
      <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
        style={{ background: "#1cb0f6", color: "#fff", border: "none", borderRadius: 6, padding: "5px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
        {uploading ? "..." : value ? "Sostituisci" : "Carica .html"}
      </button>
      {value && (
        <button type="button" onClick={() => onUploaded(htmlKey, null)}
          style={{ background: "#ffebee", color: "#c62828", border: "none", borderRadius: 6, padding: "5px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          Rimuovi
        </button>
      )}
      <input ref={fileRef} type="file" accept=".html,.htm" style={{ display: "none" }} onChange={handleFile} />
    </div>
  );
}

// ── Componente upload strumenti interattivi ───────────────────────────────────
function UploadStrumenti({ value, scaricabile, onUploaded, onToggleScaricabile }) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const html = await convertFileToHtml(file);
      await onUploaded("strumentiHtml", html);
    } catch (err) {
      alert("Errore nella lettura del file: " + (err?.message || err));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "#20489a", minWidth: 60 }}>Strumenti</span>
        {value ? (
          <span style={{ fontSize: 12, color: "#12753a", fontWeight: 600, background: "#c7f7d7", borderRadius: 20, padding: "3px 10px" }}>✓ Caricato</span>
        ) : (
          <span style={{ fontSize: 12, color: "#aaa" }}>Nessun file</span>
        )}
        <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
          style={{ background: "#1cb0f6", color: "#fff", border: "none", borderRadius: 6, padding: "5px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          {uploading ? "Conversione…" : value ? "Sostituisci" : "Carica file"}
        </button>
        {value && (
          <button type="button" onClick={() => onUploaded("strumentiHtml", null)}
            style={{ background: "#ffebee", color: "#c62828", border: "none", borderRadius: 6, padding: "5px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            Rimuovi
          </button>
        )}
        <span style={{ fontSize: 11, color: "#999" }}>.html · .json · .ggb · .ipynb · .svg</span>
        <input ref={fileRef} type="file" accept=".html,.htm,.json,.ggb,.ipynb,.svg" style={{ display: "none" }} onChange={handleFile} />
      </div>
      {value && (
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: 68, cursor: "pointer" }}>
          <input type="checkbox" checked={!!scaricabile} onChange={onToggleScaricabile}
            style={{ accentColor: "#20489a", width: 14, height: 14 }} />
          <span style={{ fontSize: 12, color: scaricabile ? "#20489a" : "#6b7280", fontWeight: scaricabile ? 600 : 400 }}>
            Permetti download agli studenti
            {scaricabile && <span style={{ marginLeft: 6, fontSize: 11, color: "#6b7280", fontWeight: 400 }}>(con copyright Recuperiamo)</span>}
          </span>
        </label>
      )}
    </div>
  );
}

// ── Pagina dettaglio (inner, uses useSearchParams) ────────────────────────────
function LezioneDetailPageInner() {
  const { data: session } = useSession();
  const params = useParams();
  const searchParams = useSearchParams();
  const id = params?.id;
  const role = session?.user?.role;
  const isAdmin = role === "admin" || role === "operatore";
  const clienteId = session?.user?.clienteId;

  const [lezione, setLezione] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(searchParams?.get("tab") || null);
  const quizNavigation = useQuizNavigation(`lezione:${id}`, () => setTab("quiz"));
  const [saving, setSaving] = useState(false);
  const [iframeHeight, setIframeHeight] = useState(620);

  // Ascolta l'altezza reale dell'iframe per eliminare lo scroll interno
  useEffect(() => {
    function onMessage(e) {
      if (e.data?.iframeHeight) setIframeHeight(Math.max(400, e.data.iframeHeight));
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Reset altezza iframe al cambio tab
  useEffect(() => { setIframeHeight(620); }, [tab]);

  // Modifica info
  const [editingInfo, setEditingInfo] = useState(false);
  const [assegnaOpen, setAssegnaOpen] = useState(false);
  const [infoForm, setInfoForm] = useState(null);
  const [savingInfo, setSavingInfo] = useState(false);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [infoError, setInfoError] = useState("");
  const [macroArgomenti, setMacroArgomenti] = useState([]);
  const [argomenti, setArgomenti] = useState([]);

  async function openEditInfo() {
    setInfoForm({
      titolo: lezione.titolo,
      materia: lezione.materia,
      anno: lezione.anno || "",
      argomentoId: lezione.argomentoId ?? "",
      macroArgomentoId: lezione.macroArgomentoId ?? "",
    });
    setEditingInfo(true);
    setInfoError("");
    setLoadingInfo(true);
    try {
      const responses = await Promise.all([fetch("/api/macro-argomenti"), fetch("/api/argomenti")]);
      if (responses.some(response => !response.ok)) throw new Error("Impossibile caricare gli argomenti.");
      const [macro, arg] = await Promise.all(responses.map(response => response.json()));
      if (!Array.isArray(macro) || !Array.isArray(arg)) throw new Error("Elenco degli argomenti non valido.");
      setMacroArgomenti(macro);
      setArgomenti(arg);
    } catch (error) {
      setInfoError(error instanceof Error ? error.message : "Impossibile caricare gli argomenti.");
    } finally {
      setLoadingInfo(false);
    }
  }

  async function handleSaveInfo() {
    if (!infoForm.titolo.trim()) return;
    setSavingInfo(true);
    try {
      const body = {
        titolo: infoForm.titolo,
        materia: infoForm.materia,
        anno: infoForm.anno || null,
        argomentoId: infoForm.argomentoId ? Number(infoForm.argomentoId) : null,
        macroArgomentoId: (!infoForm.argomentoId && infoForm.macroArgomentoId) ? Number(infoForm.macroArgomentoId) : null,
      };
      const res = await fetch("/api/lezioni/" + id, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Errore salvataggio");
      const updated = await res.json();
      setLezione(prev => ({ ...prev, ...updated }));
      setEditingInfo(false);
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingInfo(false);
    }
  }

  // Alias per compatibilità con il resto del codice
  const argomento = lezione;

  const [linkedLessons, setLinkedLessons] = useState([]);
  const [linkedLessonIds, setLinkedLessonIds] = useState([]);
  const [allLessons, setAllLessons] = useState(null);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [loadingLinkedLessons, setLoadingLinkedLessons] = useState(true);
  const [loadingLinkOptions, setLoadingLinkOptions] = useState(false);
  const [savingLinkedLessons, setSavingLinkedLessons] = useState(false);
  const [linkedLessonsError, setLinkedLessonsError] = useState(null);
  const [viewHistory, setViewHistory] = useState([]);
  const [viewHistoryCursor, setViewHistoryCursor] = useState(null);
  const [viewHistoryHasMore, setViewHistoryHasMore] = useState(false);
  const [viewHistoryOpen, setViewHistoryOpen] = useState(false);
  const [viewHistoryLoaded, setViewHistoryLoaded] = useState(false);
  const [viewHistoryLoading, setViewHistoryLoading] = useState(false);
  const [viewHistoryError, setViewHistoryError] = useState(null);
  const viewHistoryRequestGeneration = useRef(0);

  useEffect(() => {
    viewHistoryRequestGeneration.current += 1;
    setViewHistory([]);
    setViewHistoryCursor(null);
    setViewHistoryHasMore(false);
    setViewHistoryOpen(false);
    setViewHistoryLoaded(false);
    setViewHistoryLoading(false);
    setViewHistoryError(null);
  }, [id]);

  useEffect(() => {
    if (!id) return;
    fetch("/api/lezioni/" + id, { credentials: "include" })
      .then(r => { if (!r.ok) throw new Error("Non autorizzato o non trovato"); return r.json(); })
      .then(data => { setLezione(data); setLoading(false); })
      .catch(e => { setError(e.message); setLoading(false); });
  }, [id]);

  useEffect(() => {
    if (!id || !clienteId || isAdmin) return;

    const url = `/api/lezioni/${id}/visualizzazioni`;
    let visualizzazioneId = null;
    let active = true;
    let pageHidden = false;
    let closeSent = false;

    function closeView() {
      if (!visualizzazioneId || closeSent) return;
      closeSent = true;
      const payload = JSON.stringify({ evento: "chiusura", visualizzazioneId });
      const body = new Blob([payload], { type: "application/json" });
      const queued = typeof navigator.sendBeacon === "function" && navigator.sendBeacon(url, body);
      if (!queued) {
        fetch(url, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: payload,
          keepalive: true,
        }).catch(e => console.error("Errore nella registrazione della chiusura lezione", e));
      }
    }

    function handlePageHide() {
      pageHidden = true;
      closeView();
    }

    window.addEventListener("pagehide", handlePageHide);
    fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evento: "apertura" }),
    })
      .then(async res => {
        if (!res.ok) throw new Error("Impossibile registrare l'apertura della lezione.");
        const data = await res.json();
        if (!Number.isInteger(data.id)) throw new Error("Risposta non valida durante la registrazione.");
        visualizzazioneId = data.id;
        if (!active || pageHidden) closeView();
      })
      .catch(e => console.error("Errore nella registrazione della visualizzazione lezione", e));

    return () => {
      active = false;
      window.removeEventListener("pagehide", handlePageHide);
      closeView();
    };
  }, [id, clienteId, isAdmin]);

  useEffect(() => {
    if (!id) return;
    setLoadingLinkedLessons(true);
    fetch(`/api/lezioni/${id}/collegate`, { credentials: "include" })
      .then(r => {
        if (!r.ok) throw new Error("Impossibile caricare le lezioni collegate.");
        return r.json();
      })
      .then(data => {
        if (!Array.isArray(data)) throw new Error("Elenco delle lezioni collegate non valido.");
        setLinkedLessons(data);
        setLinkedLessonIds(data.map(lesson => lesson.id));
        setLinkedLessonsError(null);
      })
      .catch(e => setLinkedLessonsError(e.message))
      .finally(() => setLoadingLinkedLessons(false));
  }, [id]);

  // Seleziona tab iniziale
  useEffect(() => {
    if (!argomento || quizNavigation.quizId !== null) return;
    const urlTab = searchParams?.get("tab");
    const available = [];
    if (argomento.mappaHtml) available.push("mappa");
    if (argomento.teoriaHtml) available.push("teoria");
    if (argomento.formularioStandardHtml || argomento.formularioCompensativoHtml) available.push("formulario");
    if (argomento.eserciziHtml) available.push("esercizi");
    if (argomento.strumentiHtml) available.push("strumenti");
    available.push("quiz");
    if (urlTab && available.includes(urlTab)) { setTab(urlTab); return; }
    if (available.length > 1) setTab(available[0]);
  }, [argomento, searchParams, quizNavigation.quizId]);

  function selectTab(nextTab) {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", nextTab);
    window.history.replaceState(null, "", url);
    setTab(nextTab);
  }

  async function handleToggleScaricabile() {
    const res = await fetch("/api/lezioni/" + id, {
      method: "PATCH", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ strumentiScaricabile: !argomento.strumentiScaricabile }),
    });
    if (res.ok) { const updated = await res.json(); setLezione(prev => ({ ...prev, ...updated })); }
  }

  async function handleUploaded(key, html) {
    setSaving(true);
    try {
      const res = await fetch("/api/lezioni/" + id, {
        method: "PATCH", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: html }),
      });
      if (!res.ok) throw new Error("Errore salvataggio");
      const updated = await res.json();
      setLezione(prev => ({ ...prev, ...updated }));
      if (html) setTab(key.startsWith("formulario") ? "formulario" : key.replace("Html", ""));
    } catch (e) {
      alert(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleLinkPicker() {
    const opening = !linkPickerOpen;
    setLinkPickerOpen(opening);
    if (!opening) return;

    setLinkedLessonIds(linkedLessons.map(lesson => lesson.id));
    setLinkedLessonsError(null);
    if (allLessons) return;

    setLoadingLinkOptions(true);
    try {
      const res = await fetch("/api/lezioni", { credentials: "include" });
      if (!res.ok) throw new Error("Impossibile caricare l'elenco delle lezioni.");
      const lessons = await res.json();
      if (!Array.isArray(lessons)) throw new Error("Elenco delle lezioni non valido.");
      setAllLessons(lessons);
    } catch (e) {
      setLinkedLessonsError(e.message);
      setLinkPickerOpen(false);
    } finally {
      setLoadingLinkOptions(false);
    }
  }

  function toggleLinkedLesson(lessonId) {
    setLinkedLessonIds(previous =>
      previous.includes(lessonId)
        ? previous.filter(id => id !== lessonId)
        : [...previous, lessonId]
    );
  }

  async function handleSaveLinkedLessons() {
    setSavingLinkedLessons(true);
    try {
      const res = await fetch(`/api/lezioni/${id}/collegate`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lezioneIds: linkedLessonIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Errore nel salvataggio dei collegamenti.");
      if (!Array.isArray(data)) throw new Error("Risposta non valida dal server.");
      setLinkedLessons(data);
      setLinkedLessonIds(data.map(lesson => lesson.id));
      setLinkedLessonsError(null);
      setLinkPickerOpen(false);
    } catch (e) {
      alert(e.message);
    } finally {
      setSavingLinkedLessons(false);
    }
  }

  async function loadViewHistory(cursor = null, append = false) {
    const requestGeneration = viewHistoryRequestGeneration.current;
    setViewHistoryLoading(true);
    setViewHistoryError(null);
    try {
      const query = cursor === null ? "" : `?cursor=${encodeURIComponent(cursor)}`;
      const res = await fetch(`/api/lezioni/${id}/visualizzazioni${query}`, { credentials: "include" });
      if (!res.ok) throw new Error("Impossibile caricare la cronologia delle visualizzazioni.");
      const data = await res.json();
      if (!Array.isArray(data.items)) throw new Error("Risposta non valida dalla cronologia.");
      if (requestGeneration !== viewHistoryRequestGeneration.current) return;
      setViewHistory(previous => append ? [...previous, ...data.items] : data.items);
      setViewHistoryCursor(data.nextCursor);
      setViewHistoryHasMore(data.nextCursor !== null);
      setViewHistoryLoaded(true);
    } catch (e) {
      if (requestGeneration === viewHistoryRequestGeneration.current) setViewHistoryError(e.message);
    } finally {
      if (requestGeneration === viewHistoryRequestGeneration.current) setViewHistoryLoading(false);
    }
  }

  function toggleViewHistory() {
    const opening = !viewHistoryOpen;
    setViewHistoryOpen(opening);
    if (opening && !viewHistoryLoaded) loadViewHistory();
  }

  const pageStyle = { maxWidth: 1100, margin: "0 auto", padding: "28px 20px", fontFamily: "'Inter','Segoe UI',Arial,sans-serif" };
  const wrapStyle = { minHeight: "100vh", background: "#f0f4ff" };

  if (loading) return <FullPageSpinner text="Carico la lezione..." />;

  if (error) return (
    <div style={wrapStyle}>
      <Navbar />
      <div style={pageStyle}>
        <div style={{ background: "#ffebee", border: "1px solid #ffcdd2", borderRadius: 10, padding: 20, color: "#c62828", fontWeight: 600 }}>{error}</div>
        <Link href="/lezioni" style={{ display: "inline-block", marginTop: 16, color: "#1cb0f6", fontWeight: 600, textDecoration: "none" }}>← Torna alle lezioni</Link>
      </div>
    </div>
  );

  const formularioContenuti = [
    { key: "standard", label: "Standard", html: argomento.formularioStandardHtml },
    { key: "compensativo", label: "Compensativo", html: argomento.formularioCompensativoHtml },
  ].filter(formulario => formulario.html);
  const allSezioni = [
    { key: "mappa",      htmlKey: "mappaHtml",      label: "Mappa concettuale" },
    { key: "teoria",     htmlKey: "teoriaHtml",     label: "Teoria" },
    { key: "formulario", htmlKey: null,              label: "Formulario" },
    { key: "esercizi",   htmlKey: "eserciziHtml",   label: "Esercizi" },
    { key: "strumenti",  htmlKey: "strumentiHtml",  label: "Strumenti interattivi" },
  ];
  const sezioniConContenuto = allSezioni.filter(s =>
    s.key === "formulario" ? formularioContenuti.length > 0 : argomento[s.htmlKey]
  );
  // Il tab "quiz" è sempre visibile (admin: editor; studente: player)
  const tuttiTab = [...sezioniConContenuto, { key: "quiz", htmlKey: null, label: "Mettiti alla prova" }];
  const htmlContent = { mappa: argomento.mappaHtml, teoria: argomento.teoriaHtml, esercizi: argomento.eserciziHtml, strumenti: argomento.strumentiHtml };
  const currentHtml = htmlContent[tab] || "";
  const lessonsByMateria = (allLessons || [])
    .filter(lesson => lesson.id !== Number(id))
    .reduce((groups, lesson) => {
      (groups[lesson.materia] ||= []).push(lesson);
      return groups;
    }, {});

  return (
    <div style={wrapStyle}>
      <Navbar />
      <div style={pageStyle}>
      {/* Breadcrumb */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        <Link href="/lezioni" style={{ color: "#1cb0f6", fontWeight: 600, textDecoration: "none", fontSize: 14 }}>← Lezioni</Link>
        {argomento.macroArgomento && <>
          <span style={{ color: "#ccc" }}>/</span>
          <Link href={"/lezioni?macro=" + encodeURIComponent(argomento.macroArgomento.nome)} style={{ color: "#4268b3", fontSize: 14, textDecoration: "none", fontWeight: 600 }}>{argomento.macroArgomento.nome}</Link>
        </>}
        {argomento.argomento && <>
          <span style={{ color: "#ccc" }}>/</span>
          <Link href={"/lezioni?macro=" + encodeURIComponent(argomento.argomento.macroArgomento?.nome||"") + "&arg=" + encodeURIComponent(argomento.argomento.nome)} style={{ color: "#4268b3", fontSize: 14, textDecoration: "none", fontWeight: 600 }}>{argomento.argomento.nome}</Link>
        </>}
        <span style={{ color: "#ccc" }}>/</span>
        <span style={{ color: "#20489a", fontWeight: 700, fontSize: 14 }}>{argomento.titolo}</span>
      </div>

      {/* Header */}
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ margin: "0 0 6px", fontSize: 24, color: "#20489a", fontWeight: 800 }}>{argomento.titolo}</h1>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 13, color: "#4268b3", background: "#e3eefe", padding: "2px 10px", borderRadius: 20, fontWeight: 600 }}>{argomento.materia}</span>
          {argomento.anno && <span style={{ fontSize: 13, color: "#4268b3", background: "#e3eefe", padding: "2px 10px", borderRadius: 20, fontWeight: 600 }}>{argomento.anno}</span>}
          {argomento.tags?.map(t => (
            <span key={t} style={{ fontSize: 12, color: "#20489a", background: "#f0f7ff", border: "1px solid #c3d9f0", padding: "2px 10px", borderRadius: 20, fontWeight: 600 }}>{t}</span>
          ))}
        </div>
        {isAdmin && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            <button type="button" onClick={editingInfo ? () => setEditingInfo(false) : openEditInfo}
              aria-expanded={editingInfo} aria-controls="modifica-info-lezione"
              style={{ background: "#fff", color: "#20489a", border: "1.5px solid #dbe4f1", borderRadius: 7, padding: "8px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              {editingInfo ? "Chiudi modifica" : "✏️ Modifica titolo e info"}
            </button>
            <button type="button" onClick={() => setAssegnaOpen(true)}
              style={{ background: "#20489a", color: "#fff", border: "none", borderRadius: 7, padding: "8px 14px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              Assegna studenti
            </button>
          </div>
        )}
      </div>

      {isAdmin && assegnaOpen && (
        <AssegnaLezioneModal key={lezione.id} lezione={lezione} onClose={() => setAssegnaOpen(false)} />
      )}

      {isAdmin && editingInfo && infoForm && (
        <div id="modifica-info-lezione" style={{ background: "#fff", border: "1px solid #dbe4f1", borderRadius: 10, padding: "14px 16px", marginBottom: 24 }}>
          {loadingInfo && <p>Caricamento argomenti...</p>}
          {infoError && <p role="alert">{infoError} Chiudi la modifica e riprova.</p>}
          {(() => {
            const fi = { display: "block", width: "100%", border: "1.5px solid #dbe4f1", borderRadius: 8, padding: "8px 12px", fontSize: 13, fontFamily: "inherit", boxSizing: "border-box", marginTop: 3 };
            const filteredMacro = macroArgomenti.filter(m => m.materia === infoForm.materia);
            const filteredArg = argomenti.filter(a => !infoForm.macroArgomentoId || a.macroArgomentoId === Number(infoForm.macroArgomentoId));
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", fontSize: 12, fontWeight: 600, color: "#20489a" }}>
                  Titolo
                  <input value={infoForm.titolo} onChange={e => setInfoForm(f => ({ ...f, titolo: e.target.value }))} style={fi} />
                </label>
                <div style={{ display: "flex", gap: 10 }}>
                  <label style={{ display: "flex", flexDirection: "column", fontSize: 12, fontWeight: 600, color: "#20489a", flex: 1 }}>
                    Materia
                    <select value={infoForm.materia} onChange={e => setInfoForm(f => ({ ...f, materia: e.target.value, macroArgomentoId: "", argomentoId: "" }))} style={fi}>
                      {MATERIE.map(m => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", fontSize: 12, fontWeight: 600, color: "#20489a", flex: 1 }}>
                    Anno
                    <select value={infoForm.anno} onChange={e => setInfoForm(f => ({ ...f, anno: e.target.value }))} style={fi}>
                      <option value="">— nessuno —</option>
                      {ANNI.map(a => <option key={a} value={a}>{a} anno</option>)}
                    </select>
                  </label>
                </div>
                <label style={{ display: "flex", flexDirection: "column", fontSize: 12, fontWeight: 600, color: "#20489a" }}>
                  Macro-argomento
                  <select value={infoForm.macroArgomentoId} onChange={e => setInfoForm(f => ({ ...f, macroArgomentoId: e.target.value, argomentoId: "" }))} style={fi}>
                    <option value="">— nessuno —</option>
                    {filteredMacro.map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", fontSize: 12, fontWeight: 600, color: "#20489a" }}>
                  Argomento <span style={{ fontWeight:400,color:"#6b7280",fontSize:11 }}>(opzionale)</span>
                  <select value={infoForm.argomentoId} onChange={e => setInfoForm(f => ({ ...f, argomentoId: e.target.value }))} style={fi}>
                    <option value="">— nessuno (la lezione è già l'argomento) —</option>
                    {filteredArg.map(a => <option key={a.id} value={a.id}>{a.nome}{a.macroArgomento ? ` (${a.macroArgomento.nome})` : ""}</option>)}
                  </select>
                </label>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button onClick={() => setEditingInfo(false)} style={{ background: "#e3eefe", color: "#20489a", border: "none", borderRadius: 7, padding: "7px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Annulla</button>
                  <button onClick={handleSaveInfo} disabled={savingInfo || loadingInfo || !!infoError || !infoForm.titolo.trim()}
                    style={{ background: "#1cb0f6", color: "#fff", border: "none", borderRadius: 7, padding: "7px 16px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
                    {savingInfo ? "Salvataggio..." : "Salva"}
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {(isAdmin || linkedLessons.length > 0) && (
        <section style={{ background: "#f8faff", border: "1px solid #dbe4f1", borderRadius: 12, padding: "14px 18px", marginBottom: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: linkedLessons.length ? 12 : 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#20489a" }}>Lezioni collegate</div>
            {isAdmin && (
              <button
                type="button"
                onClick={handleToggleLinkPicker}
                disabled={loadingLinkOptions || loadingLinkedLessons}
                aria-expanded={linkPickerOpen}
                style={{ background: "#fff", color: "#20489a", border: "1.5px solid #dbe4f1", borderRadius: 7, padding: "6px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                {linkPickerOpen ? "Chiudi selezione" : "Gestisci collegamenti"}
              </button>
            )}
          </div>

          {loadingLinkedLessons ? (
            <div style={{ color: "#6b7280", fontSize: 12 }}>Caricamento collegamenti...</div>
          ) : linkedLessons.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {linkedLessons.map(lesson => (
                <Link
                  key={lesson.id}
                  href={`/lezioni/${lesson.id}`}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#fff", border: "1px solid #c3d9f0", borderRadius: 20, padding: "5px 11px", color: "#20489a", fontSize: 12, fontWeight: 600, textDecoration: "none" }}>
                  {lesson.titolo}
                  <span style={{ color: "#6b7280", fontSize: 11 }}>{lesson.materia}{lesson.anno ? ` · ${lesson.anno}` : ""}</span>
                </Link>
              ))}
            </div>
          ) : (
            isAdmin && <div style={{ color: "#6b7280", fontSize: 12 }}>Nessuna lezione collegata.</div>
          )}

          {linkedLessonsError && (
            <div style={{ color: "#c62828", fontSize: 12, marginTop: 8 }}>{linkedLessonsError}</div>
          )}

          {isAdmin && linkPickerOpen && (
            <div style={{ background: "#fff", border: "1px solid #dbe4f1", borderRadius: 9, padding: 12, marginTop: 12 }}>
              {loadingLinkOptions ? (
                <div style={{ padding: 12, color: "#6b7280", fontSize: 13 }}>Caricamento lezioni...</div>
              ) : (
                <>
                  <div style={{ maxHeight: 280, overflowY: "auto", border: "1px solid #e5e7eb", borderRadius: 8 }}>
                    {Object.entries(lessonsByMateria).map(([materia, lessons]) => (
                      <div key={materia}>
                        <div style={{ padding: "6px 12px 4px", fontSize: 11, fontWeight: 700, color: "#4268b3", background: "#f3f4f6", borderBottom: "1px solid #e5e7eb", position: "sticky", top: 0 }}>
                          {materia}
                        </div>
                        {lessons.map(lesson => (
                          <label key={lesson.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 12px", cursor: "pointer", borderBottom: "1px solid #f0f0f0", background: linkedLessonIds.includes(lesson.id) ? "#eff6ff" : "transparent" }}>
                            <input
                              type="checkbox"
                              checked={linkedLessonIds.includes(lesson.id)}
                              onChange={() => toggleLinkedLesson(lesson.id)}
                              disabled={savingLinkedLessons}
                              style={{ accentColor: "#4f46e5", width: 14, height: 14, flexShrink: 0 }}
                            />
                            <span style={{ fontSize: 13, color: "#1e1b4b" }}>{lesson.titolo}</span>
                            {lesson.anno && <span style={{ marginLeft: "auto", color: "#6b7280", fontSize: 11 }}>{lesson.anno}</span>}
                          </label>
                        ))}
                      </div>
                    ))}
                    {allLessons && Object.keys(lessonsByMateria).length === 0 && (
                      <div style={{ padding: 16, color: "#9ca3af", fontSize: 13, textAlign: "center" }}>Nessun’altra lezione disponibile.</div>
                    )}
                  </div>
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      onClick={() => {
                        setLinkedLessonIds(linkedLessons.map(lesson => lesson.id));
                        setLinkPickerOpen(false);
                      }}
                      disabled={savingLinkedLessons}
                      style={{ background: "#e3eefe", color: "#20489a", border: "none", borderRadius: 7, padding: "7px 14px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      Annulla
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveLinkedLessons}
                      disabled={savingLinkedLessons || loadingLinkOptions}
                      style={{ background: "#1cb0f6", color: "#fff", border: "none", borderRadius: 7, padding: "7px 14px", fontSize: 12, fontWeight: 700, cursor: savingLinkedLessons ? "wait" : "pointer" }}>
                      {savingLinkedLessons ? "Salvataggio..." : "Salva collegamenti"}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      )}

      {isAdmin && (
        <section style={{ background: "#fff", border: "1px solid #dbe4f1", borderRadius: 12, padding: "12px 16px", marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              onClick={toggleViewHistory}
              aria-expanded={viewHistoryOpen}
              style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, background: "transparent", border: "none", padding: 0, textAlign: "left", cursor: "pointer", color: "#20489a", fontSize: 13, fontWeight: 700 }}>
              <span>{viewHistoryOpen ? "▼" : "▶"}</span>
              <span>Cronologia visualizzazioni</span>
              {viewHistory.length > 0 && (
                <span style={{ background: "#e3eefe", borderRadius: 12, padding: "2px 8px", fontSize: 11 }}>{viewHistory.length}</span>
              )}
            </button>
            {viewHistoryOpen && (
              <button
                type="button"
                onClick={() => loadViewHistory()}
                disabled={viewHistoryLoading}
                style={{ background: "#f8faff", border: "1px solid #dbe4f1", borderRadius: 6, padding: "5px 9px", color: "#4268b3", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                Aggiorna
              </button>
            )}
          </div>

          {viewHistoryOpen && (
            <div style={{ marginTop: 12 }}>
              <div style={{ color: "#6b7280", fontSize: 11, marginBottom: 8 }}>
                Orari di apertura e uscita dalla pagina; non attestano la lettura effettiva del contenuto.
              </div>
              {viewHistoryError && <div style={{ color: "#c62828", fontSize: 12, marginBottom: 8 }}>{viewHistoryError}</div>}
              {viewHistoryLoading && viewHistory.length === 0 ? (
                <div style={{ color: "#6b7280", fontSize: 12, padding: 10 }}>Caricamento cronologia...</div>
              ) : viewHistory.length === 0 ? (
                viewHistoryLoaded && <div style={{ color: "#6b7280", fontSize: 12, padding: 10 }}>Nessuna visualizzazione registrata.</div>
              ) : (
                <>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}>
                    {viewHistory.map(view => {
                      const nomeStudente = [view.cliente.nome, view.cliente.cognome].filter(Boolean).join(" ") || view.cliente.nomeReferente || `Studente ${view.cliente.id}`;
                      return (
                        <div key={view.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "8px 10px", background: "#f8faff", borderRadius: 7, fontSize: 12 }}>
                          <strong style={{ color: "#20489a" }}>{nomeStudente}</strong>
                          <span style={{ color: "#475569" }}>Apertura: {new Date(view.apertaAt).toLocaleString("it-IT")}</span>
                          <span style={{ color: view.chiusaAt ? "#475569" : "#b45309" }}>
                            Uscita: {view.chiusaAt ? new Date(view.chiusaAt).toLocaleString("it-IT") : "non registrata"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {viewHistoryHasMore && (
                    <button
                      type="button"
                      onClick={() => loadViewHistory(viewHistoryCursor, true)}
                      disabled={viewHistoryLoading}
                      style={{ display: "block", margin: "10px auto 0", background: "#f8faff", border: "1px solid #dbe4f1", borderRadius: 7, padding: "6px 12px", color: "#4268b3", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                      {viewHistoryLoading ? "Caricamento..." : "Carica altre"}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* Gestione contenuti (admin) */}
      {isAdmin && (
        <div style={{ background: "#f8faff", border: "1px solid #dbe4f1", borderRadius: 12, padding: "14px 18px", marginBottom: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#20489a" }}>Gestione contenuti</span>
            {saving && <span style={{ fontSize: 12, color: "#1cb0f6" }}>Salvataggio...</span>}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <UploadSection label="Mappa" htmlKey="mappaHtml" value={argomento.mappaHtml} onUploaded={handleUploaded} />
            <UploadSection label="Teoria" htmlKey="teoriaHtml" value={argomento.teoriaHtml} onUploaded={handleUploaded} />
            <UploadSection label="Formulario standard" htmlKey="formularioStandardHtml" value={argomento.formularioStandardHtml} onUploaded={handleUploaded} />
            <UploadSection label="Formulario compensativo" htmlKey="formularioCompensativoHtml" value={argomento.formularioCompensativoHtml} onUploaded={handleUploaded} />
            <UploadSection label="Esercizi" htmlKey="eserciziHtml" value={argomento.eserciziHtml} onUploaded={handleUploaded} />
            <UploadStrumenti value={argomento.strumentiHtml} scaricabile={argomento.strumentiScaricabile} onUploaded={handleUploaded} onToggleScaricabile={handleToggleScaricabile} />
          </div>
        </div>
      )}

      {/* Contenuto */}
      {sezioniConContenuto.length === 0 && !isAdmin ? (
        <div style={{ textAlign: "center", padding: "60px 20px", color: "#4268b3" }}>
          <p style={{ fontWeight: 600 }}>Nessun contenuto disponibile per questo argomento.</p>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", borderBottom: "2px solid #dbe4f1" }}>
            {tuttiTab.map(s => (
              <button key={s.key} onClick={() => selectTab(s.key)} style={{ border: "none", borderBottom: tab === s.key ? "3px solid #1cb0f6" : "3px solid transparent", borderRadius: 0, padding: "10px 22px", fontWeight: 600, fontSize: 14, cursor: "pointer", background: "transparent", color: tab === s.key ? "#1cb0f6" : "#4268b3", marginBottom: -2 }}>
                {s.label}
              </button>
            ))}
            {tab === "formulario" && formularioContenuti.length > 0 && (
              <div style={{ marginLeft: "auto", display: "flex", gap: 6, paddingRight: 8 }}>
                {formularioContenuti.map(formulario => (
                  <button
                    key={formulario.key}
                    onClick={() => downloadContenuto(formulario.html, argomento.titolo, `formulario-${formulario.key}`, false)}
                    title={`Scarica formulario ${formulario.label.toLowerCase()}`}
                    style={{ background: "#20489a", color: "#fff", border: "none", borderRadius: 6, padding: "4px 12px", fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
                    ⬇ {formulario.label}
                  </button>
                ))}
              </div>
            )}
            {currentHtml && tab !== "quiz" && tab !== "formulario" && (
              <div style={{ marginLeft: "auto", display: "flex", gap: 6, paddingRight: 8 }}>
                {(tab !== "strumenti" || isAdmin || argomento.strumentiScaricabile) && (
                  <button
                    onClick={() => downloadContenuto(currentHtml, argomento.titolo, tab, tab === "strumenti")}
                    title={`Scarica ${tab}`}
                    style={{ background: "#20489a", color: "#fff", border: "none", borderRadius: 6, padding: "4px 12px", fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
                    ⬇ Scarica
                  </button>
                )}
                <button
                  onClick={() => {
                    const blob = new Blob([currentHtml], { type: "text/html" });
                    const url = URL.createObjectURL(blob);
                    window.open(url, "_blank");
                  }}
                  title="Apri in nuova scheda"
                  style={{ background: "transparent", border: "1px solid #dbe4f1", borderRadius: 6, padding: "4px 10px", fontSize: 12, color: "#4268b3", cursor: "pointer", fontWeight: 600 }}>
                  ↗ Nuova scheda
                </button>
              </div>
            )}
          </div>
          <div style={{ border: "1px solid #dbe4f1", borderTop: "none", borderRadius: "0 0 12px 12px", overflow: "hidden" }}>
            {tab === "quiz" ? (
              <div style={{ padding: "16px 20px" }}>
                {isAdmin && (
                  <div style={{ marginBottom: 12, display: "flex", justifyContent: "flex-end" }}>
                    <a href="/quiz" style={{ fontSize: 12, color: "#4268b3", fontWeight: 600, textDecoration: "none", border: "1px solid #dbe4f1", borderRadius: 7, padding: "5px 14px", background: "#f8faff" }}>
                      ✏️ Gestisci test →
                    </a>
                  </div>
                )}
                <QuizListLezione lezioneId={Number(id)} isAdmin={isAdmin} navigation={quizNavigation} />
              </div>
            ) : tab === "formulario" && formularioContenuti.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 20, padding: 16 }}>
                {formularioContenuti.map(formulario => (
                  <section key={formulario.key} aria-labelledby={`formulario-${formulario.key}-titolo`}>
                    <h2 id={`formulario-${formulario.key}-titolo`} style={{ margin: "0 0 10px", color: "#20489a", fontSize: 18 }}>
                      Formulario {formulario.label.toLowerCase()}
                    </h2>
                    <iframe
                      title={`Formulario ${formulario.label.toLowerCase()} – ${argomento.titolo}`}
                      srcDoc={injectIframeNav(formulario.html)}
                      style={{ width: "100%", height: iframeHeight, border: "1px solid #dbe4f1", display: "block", overflow: "hidden" }}
                      sandbox="allow-scripts allow-same-origin allow-forms"
                    />
                  </section>
                ))}
              </div>
            ) : currentHtml ? (
              <iframe key={tab} srcDoc={injectIframeNav(currentHtml)} style={{ width: "100%", height: iframeHeight, border: "none", display: "block", overflow: "hidden" }} sandbox="allow-scripts allow-same-origin allow-forms" />
            ) : (
              <div style={{ padding: 40, textAlign: "center", color: "#aaa" }}>
                {isAdmin ? "Carica i file HTML qui sopra per aggiungere contenuto." : "Nessun contenuto per questa sezione."}
              </div>
            )}
          </div>
        </>
      )}
      </div>
    </div>
  );
}

// ── Export con Suspense (richiesto da useSearchParams in Next.js 15) ───────────
export default function LezioneDetailPage() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <LezioneDetailPageInner />
    </Suspense>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { rilevaDispositivoPush, type SistemaPush, type BrowserPush } from "../../lib/diagnosticaPush";

declare global {
  interface Navigator {
    brave?: { isBrave: () => Promise<boolean> };
  }
}

const browserLabels: Record<BrowserPush, string> = {
  brave: "Brave", chrome: "Chrome", duckduckgo: "DuckDuckGo", edge: "Edge", firefox: "Firefox", safari: "Safari", altro: "Altro / non so",
};
const sistemaLabels: Record<SistemaPush, string> = {
  ios: "iPhone / iPad", android: "Android", windows: "Windows", macos: "Mac", altro: "Altro / non so",
};

function sistemaValido(value: string): value is SistemaPush {
  return Object.prototype.hasOwnProperty.call(sistemaLabels, value);
}

function browserValido(value: string): value is BrowserPush {
  return Object.prototype.hasOwnProperty.call(browserLabels, value);
}

function istruzioniBrowser(sistema: SistemaPush, browser: BrowserPush): string {
  if (sistema === "ios") return "Nell'app aggiunta alla schermata Home, premi Attiva e consenti le notifiche quando richiesto. Se erano state bloccate, controlla le impostazioni del dispositivo indicate sotto.";
  if (sistema === "windows" && browser === "duckduckgo") return "DuckDuckGo per Windows può non supportare le push: prova ad attivarle in Microsoft Edge o Chrome. Puoi continuare a consultare le notifiche nella piattaforma anche su DuckDuckGo.";
  if (browser === "brave") return `In Brave ${sistema === "android" ? "apri Impostazioni → Impostazioni sito → Notifiche e consenti questo sito" : "controlla i permessi di questo sito"}. In Impostazioni → Privacy e sicurezza verifica anche «Usa i servizi Google per i messaggi push»: se scegli di attivarla, riavvia Brave e riprova.`;
  if (sistema === "android") {
    if (browser === "chrome")
      return `In ${browserLabels[browser]} apri menu ⋮ → Impostazioni → Impostazioni sito → Notifiche. Consenti le notifiche e sblocca questo sito, se presente tra quelli bloccati.`;
    return "Nelle impostazioni del browser cerca Permessi sito o Notifiche e consenti le notifiche per questo sito.";
  }
  if (browser === "safari") return "In Safari apri Impostazioni → Siti web → Notifiche e consenti le notifiche per questo sito.";
  return "Nel browser apri le impostazioni del sito dall'icona accanto all'indirizzo oppure cerca Notifiche nelle impostazioni del browser; consenti le notifiche per questo sito.";
}

function istruzioniSistema(sistema: SistemaPush, browser: BrowserPush): string {
  if (sistema === "ios") return "Apri Impostazioni → Notifiche → Recuperiamo e verifica che le notifiche siano consentite. Se l'app non compare, aprila dalla schermata Home e ripeti l'attivazione.";
  if (sistema === "android") return `Apri Impostazioni Android → App → ${browser === "altro" ? "il tuo browser" : browserLabels[browser]} → Notifiche e consentile. Controlla anche Non disturbare e le eventuali categorie delle notifiche.`;
  if (sistema === "windows") return "Apri Impostazioni Windows → Sistema → Notifiche, consenti le notifiche per il browser o l'app e controlla Non disturbare.";
  if (sistema === "macos") return "Apri Impostazioni di Sistema → Notifiche, consenti le notifiche per il browser o l'app e controlla Full immersion.";
  return "Nelle impostazioni del dispositivo consenti le notifiche per il browser o l'app e verifica che la modalità Non disturbare non le nasconda.";
}

export default function AiutoNotifiche({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const [sistema, setSistema] = useState<SistemaPush>("altro");
  const [browser, setBrowser] = useState<BrowserPush>("altro");

  useEffect(() => {
    let active = true;
    async function rileva() {
      let brave = false;
      if (navigator.brave?.isBrave) {
        try { brave = await navigator.brave.isBrave(); }
        catch (error) { console.warn("[notifiche] Rilevamento browser non riuscito:", error); }
      }
      const result = rilevaDispositivoPush(navigator.userAgent, navigator.platform, navigator.maxTouchPoints, brave);
      if (active) { setSistema(result.sistema); setBrowser(result.browser); }
    }
    rileva();
    return () => { active = false; };
  }, []);

  return (
    <div style={{ marginTop: 12 }}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls="aiuto-notifiche" style={{ color: "#20489a", textDecoration: "underline", fontWeight: 600 }}>
        {open ? "Chiudi aiuto" : "Hai bisogno di aiuto?"}
      </button>
      {open && <div id="aiuto-notifiche" style={{ marginTop: 10, padding: 14, background: "#fff", border: "1px solid #dbe4f1", borderRadius: 10, fontSize: 14 }}>
        <p>Controlla dispositivo e browser rilevati; puoi modificarli se non sono corretti.</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "10px 0" }}>
          <label>Dispositivo{" "}
            <select value={sistema} onChange={event => { if (sistemaValido(event.target.value)) setSistema(event.target.value); }}>
              {Object.entries(sistemaLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>Browser{" "}
            <select value={browser} onChange={event => { if (browserValido(event.target.value)) setBrowser(event.target.value); }}>
              {Object.entries(browserLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <ol style={{ paddingLeft: 20, display: "grid", gap: 8 }}>
          {sistema === "ios" && <li>Su iOS/iPadOS 16.4 o successivo, aggiungi la piattaforma alla schermata Home dal menu Condividi e aprila dall'icona aggiunta.</li>}
          <li>{istruzioniBrowser(sistema, browser)}</li>
          <li>{istruzioniSistema(sistema, browser)}</li>
          <li>Torna qui, ricarica la pagina e premi di nuovo <strong>Attiva su questo dispositivo</strong>.</li>
        </ol>
        <p style={{ marginTop: 10 }}>Usa una connessione HTTPS e un browser aggiornato. Se il problema persiste, contatta lo staff; le notifiche restano visibili nella piattaforma anche senza push.</p>
      </div>}
    </div>
  );
}

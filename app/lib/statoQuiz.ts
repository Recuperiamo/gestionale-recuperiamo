export type StatoQuiz = "da_iniziare" | "in_corso" | "in_correzione" | "concluso";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isDomandaManuale(domanda: unknown): boolean {
  if (!isRecord(domanda) || typeof domanda.tipo !== "string") throw new Error("Domanda del test non valida");
  if (domanda.tipo === "testo_libero") return true;
  if (domanda.tipo !== "completamento") return false;
  if (domanda.rispostaCorretta == null) return true;
  if (typeof domanda.rispostaCorretta !== "string") throw new Error("Risposta corretta non valida");
  return !domanda.rispostaCorretta.trim();
}

export function statoQuiz(
  tentativo: { punteggio: number | null; correzioneManuale: unknown } | null,
  avviato: boolean,
  domande: unknown,
): StatoQuiz {
  if (!tentativo) return avviato ? "in_corso" : "da_iniziare";
  if (tentativo.punteggio === null) return "in_correzione";
  if (!Array.isArray(domande)) throw new Error("Domande del test non valide");
  const correzioni = isRecord(tentativo.correzioneManuale) ? tentativo.correzioneManuale : {};
  const mancanti = domande.some((domanda, index) => {
    const correzione = correzioni[String(index)];
    return isDomandaManuale(domanda) && !(isRecord(correzione) &&
      (typeof correzione.livello === "string" || typeof correzione.corretto === "boolean"));
  });
  return mancanti ? "in_correzione" : "concluso";
}

export type ModalitaQuiz = "test" | "esercitazione";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function modalitaQuizDaDomande(domande: unknown): ModalitaQuiz {
  if (!Array.isArray(domande)) throw new Error("Domande del quiz non valide");
  const modalitaPresenti = domande
    .filter(isRecord)
    .map(domanda => domanda.modalitaQuiz)
    .filter(modalita => modalita !== undefined);
  if (modalitaPresenti.length === 0) return "test";
  const modalita = modalitaPresenti[0];
  if (modalita !== "test" && modalita !== "esercitazione") {
    throw new Error("Modalità del quiz non valida");
  }
  if (modalitaPresenti.some(modalitaDomanda => modalitaDomanda !== modalita)) {
    throw new Error("Modalità incoerente tra le domande del quiz");
  }
  return modalita;
}

export function domandeConModalita(domande: unknown, modalita: ModalitaQuiz): Record<string, unknown>[] {
  if (!Array.isArray(domande) || !domande.every(isRecord)) {
    throw new Error("Domande del quiz non valide");
  }
  return domande.map(domanda => {
    const contenuto = { ...domanda };
    delete contenuto.modalitaQuiz;
    return modalita === "esercitazione" ? { ...contenuto, modalitaQuiz: modalita } : contenuto;
  });
}

export function domandeSenzaModalita(domande: unknown): Record<string, unknown>[] {
  if (!Array.isArray(domande) || !domande.every(isRecord)) {
    throw new Error("Domande del quiz non valide");
  }
  return domande.map(domanda => {
    const contenuto = { ...domanda };
    delete contenuto.modalitaQuiz;
    return contenuto;
  });
}

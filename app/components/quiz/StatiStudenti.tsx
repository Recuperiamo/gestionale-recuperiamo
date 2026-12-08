"use client";

import { useEffect, useState } from "react";
import QuizStato from "./QuizStato";
import type { StatoQuiz } from "../../lib/statoQuiz";

type Studente = { clienteId: number; nome: string; stato: StatoQuiz };

export default function StatiStudenti({ quizId, versione }: { quizId: number; versione: number }) {
  const [studenti, setStudenti] = useState<Studente[]>([]);
  const [loading, setLoading] = useState(true);
  const [errore, setErrore] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrore("");
    fetch(`/api/quiz/${quizId}/stati`, { credentials: "include" })
      .then(async response => {
        if (!response.ok) throw new Error("Impossibile caricare gli stati degli studenti.");
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error("Risposta non valida.");
        if (active) setStudenti(data);
      })
      .catch(error => { if (active) setErrore(error.message || "Impossibile caricare gli stati degli studenti."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [quizId, versione]);

  if (loading) return <p>Carico gli stati degli studenti...</p>;
  if (errore) return <p role="alert" style={{ color: "#b91c1c" }}>{errore}</p>;
  if (!studenti.length) return <p>Nessuno studente assegnato.</p>;
  return <div style={{ marginBottom: 16 }}>
    <strong>Stato degli studenti assegnati</strong>
    {studenti.map(studente => <div key={studente.clienteId} style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderBottom: "1px solid #e2e8f0" }}>
      <span>{studente.nome}</span><QuizStato stato={studente.stato} />
    </div>)}
  </div>;
}

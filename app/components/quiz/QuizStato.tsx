import React from "react";
import type { StatoQuiz } from "../../lib/statoQuiz";

export const statiQuiz: Record<StatoQuiz, { label: string; background: string; color: string }> = {
  da_iniziare: { label: "Da iniziare", background: "#f1f5f9", color: "#475569" },
  in_corso: { label: "In corso", background: "#dbeafe", color: "#1d4ed8" },
  in_correzione: { label: "In attesa di correzione", background: "#fef3c7", color: "#92400e" },
  concluso: { label: "Concluso", background: "#d1fae5", color: "#166534" },
};

export default function QuizStato({ stato }: { stato: StatoQuiz }) {
  const { label, background, color } = statiQuiz[stato];
  return <span style={{ background, color, borderRadius: 20, padding: "3px 10px", fontWeight: 700, fontSize: 12 }}>{label}</span>;
}

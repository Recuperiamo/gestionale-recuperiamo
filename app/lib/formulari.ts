type FormulariLezione = {
  formularioStandardHtml?: string | null;
  formularioCompensativoHtml?: string | null;
};

export function formulariVisibiliPerPdp(
  lezione: FormulariLezione,
  pdp: boolean
): Pick<FormulariLezione, "formularioStandardHtml" | "formularioCompensativoHtml"> {
  return {
    formularioStandardHtml: lezione.formularioStandardHtml ?? null,
    formularioCompensativoHtml: pdp ? lezione.formularioCompensativoHtml ?? null : null,
  };
}

const giornoRoma = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function lezioniDiOggi(attivita, now = new Date()) {
  const oggi = giornoRoma.format(now);
  return attivita.filter(a => {
    if (!a.orario || ["cancellata", "lavagna"].includes((a.stato || "").trim().toLowerCase())) return false;
    const inizio = new Date(a.orario);
    if (Number.isNaN(inizio.getTime())) return false;
    const durata = Number(a.durataOre ?? a.oreConsumate);
    const ore = Number.isFinite(durata) && durata > 0 ? durata : 1;
    return giornoRoma.format(inizio) === oggi && inizio.getTime() + ore * 3600000 > now.getTime();
  }).sort((a, b) => new Date(a.orario).getTime() - new Date(b.orario).getTime());
}

function pacchettiDaMonitorare(pacchetti) {
  return pacchetti.filter(p => {
    if (p.stato !== "attivo" || p.oreResidue == null) return false;
    const residue = Number(p.oreResidue);
    const soglia = Number(p.sogliaOreResidue);
    if (!Number.isFinite(residue)) return false;
    return soglia > 0 ? residue <= soglia : residue < 4;
  });
}

function prossimeLezioni(attivita, now = new Date()) {
  const finoA = now.getTime() + 7 * 24 * 3600000;
  return attivita.filter(a => {
    if (!a.orario || ["cancellata", "lavagna"].includes((a.stato || "").trim().toLowerCase())) return false;
    const start = new Date(a.orario).getTime();
    return start >= now.getTime() && start <= finoA;
  }).sort((a, b) => new Date(a.orario).getTime() - new Date(b.orario).getTime());
}

module.exports = { lezioniDiOggi, pacchettiDaMonitorare, prossimeLezioni };

const { lezioniDiOggi, pacchettiDaMonitorare, prossimeLezioni } = require("../app/utils/profilo");

describe("Accesso alle lezioni di oggi", () => {
  const now = new Date("2026-12-08T10:00:00Z");
  const lezione = (id, orario, extra = {}) => ({ id, orario, durataOre: 1, stato: "Prenotata", ...extra });

  test("mostra le lezioni di oggi non ancora terminate, in ordine", () => {
    const items = [
      lezione(1, "2026-12-08T15:00:00Z"),
      lezione(2, "2026-12-08T09:30:00Z"),
      lezione(3, "2026-12-08T09:00:00Z"),
      lezione(4, "2026-12-08T12:00:00Z", { stato: "Cancellata" }),
      lezione(5, "2026-12-08T12:00:00Z", { stato: "lavagna" }),
      lezione(6, "2026-12-09T12:00:00Z"),
      lezione(7, null),
    ];
    expect(lezioniDiOggi(items, now).map(a => a.id)).toEqual([2, 1]);
  });

  test("usa il giorno di Roma e la durata, anche a cavallo della mezzanotte UTC", () => {
    const ora = new Date("2026-12-07T23:10:00Z");
    const items = [
      lezione(1, "2026-12-07T23:30:00Z", { durataOre: 0.5 }),
      lezione(2, "2026-12-07T22:30:00Z", { durataOre: 2 }),
    ];
    expect(lezioniDiOggi(items, ora).map(a => a.id)).toEqual([1]);
    expect(lezioniDiOggi(items, new Date("2026-12-08T00:00:00Z"))).toEqual([]);
  });
});

test("il riepilogo staff mostra solo lezioni future entro sette giorni", () => {
  const now = new Date("2026-12-08T10:00:00Z");
  const items = [
    { id: 1, orario: "2026-12-15T10:00:00Z" },
    { id: 2, orario: "2026-12-08T11:00:00Z", stato: "Cancellata" },
    { id: 3, orario: "2026-12-08T09:00:00Z" },
    { id: 4, orario: "2026-12-15T10:00:01Z" },
    { id: 5, orario: "2026-12-09T10:00:00Z" },
  ];
  expect(prossimeLezioni(items, now).map(a => a.id)).toEqual([5, 1]);
});

describe("Pacchetti da monitorare", () => {
  test("considera ore residue e soglia dei soli pacchetti attivi", () => {
    const packs = [
      { id: 1, stato: "attivo", oreResidue: 2, sogliaOreResidue: 3 },
      { id: 2, stato: "attivo", oreResidue: 4, sogliaOreResidue: 3 },
      { id: 3, stato: "attivo", oreResidue: 0, sogliaOreResidue: null },
      { id: 4, stato: "archiviato", oreResidue: 0, sogliaOreResidue: 3 },
      { id: 5, stato: "attivo", oreResidue: 4, sogliaOreResidue: null },
    ];
    expect(pacchettiDaMonitorare(packs).map(p => p.id)).toEqual([1, 3]);
  });
});

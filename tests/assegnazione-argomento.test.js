const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const React = require("react");
const { render, screen, fireEvent, cleanup, waitFor } = require("@testing-library/react");

function loadModule(relativePath, dependencies) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)(name => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name), exports);
  return exports;
}

describe("Accesso alle lezioni di un argomento", () => {
  const access = loadModule("app/lib/lezioniAccess.ts", {});
  test("combina le assegnazioni individuali con l'argomento, rispettando le esclusioni e le nuove lezioni", async () => {
    const db = { assegnazioneArgomento: { findMany: jest.fn().mockResolvedValue([
      { argomentoId: 10, esclusioni: [{ lezioneId: 2 }, { lezioneId: 3 }] },
    ]) } };
    const where = await access.lezioniAccessibiliWhere(db, 7);
    const lezioni = [
      { id: 1, argomentoId: 10, diretta: false },
      { id: 2, argomentoId: 10, diretta: false },
      { id: 3, argomentoId: 10, diretta: true },
      { id: 4, argomentoId: 10, diretta: false },
      { id: 5, argomentoId: 11, diretta: false },
    ];
    const visible = lezioni.filter(l => where.OR.some(condizione =>
      condizione.assegnazioni ? l.diretta : l.argomentoId === condizione.argomentoId && !condizione.id.notIn.includes(l.id)));
    expect(visible.map(l => l.id)).toEqual([1, 3, 4]);
    expect(db.assegnazioneArgomento.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { clienteId: 7 } }));
  });
});

describe("Test collegati alle lezioni accessibili", () => {
  test("l'overview include le lezioni ereditate con lo stato dell'avvio", async () => {
    const where = { OR: [{ argomentoId: 10, id: { notIn: [2] } }] };
    const db = { lezione: { findMany: jest.fn().mockResolvedValue([{
      id: 1, titolo: "Seni", materia: "Matematica",
      quizzes: [{ quiz: { id: 3, titolo: "Test", domande: [{ tipo: "mcq" }], avvii: [{ quizId: 3 }], tentativi: [] } }],
    }]) } };
    const route = loadModule("app/api/quiz/overview/route.ts", {
      "next/server": { NextResponse: { json: body => ({ body }) } },
      "next-auth": { getServerSession: async () => ({ user: { role: "cliente", clienteId: 7 } }) },
      "../../auth/[...nextauth]/authOptions": { authOptions: {} },
      "@prisma/client": { PrismaClient: function () { return db; } },
      "../../../lib/quizAccess": { assegnazioneQuizManualeAttiva: async () => false },
      "../../../lib/lezioniAccess": { lezioniAccessibiliWhere: async () => where },
      "../../../lib/statoQuiz": loadModule("app/lib/statoQuiz.ts", {}),
      "../../../lib/quizMode": loadModule("app/lib/quizMode.ts", {}),
    });
    const result = await route.GET({ url: "https://example.test/api/quiz/overview" });
    expect(db.lezione.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }));
    expect(result.body[0].quizzes[0]).toEqual(expect.objectContaining({ id: 3, stato: "in_corso" }));
  });
});

describe("API assegnazione argomento", () => {
  let session;
  let precedente;
  let esclusioni;
  let notifiche;
  const lezioni = [
    { id: 1, titolo: "Seni", assegnazioni: [{ id: 11 }] },
    { id: 2, titolo: "Coseni", assegnazioni: [] },
  ];
  const tx = {
    $queryRaw: jest.fn(),
    argomento: { findUnique: jest.fn(async () => ({ nome: "Goniometria", lezioni })) },
    client: { findFirst: jest.fn(async () => ({ id: 7 })) },
    assegnazioneArgomento: {
      findUnique: jest.fn(async () => precedente && { ...precedente, esclusioni: esclusioni.map(lezioneId => ({ lezioneId })) }),
      create: jest.fn(async () => (precedente = { id: 20 })),
      delete: jest.fn(async () => { precedente = null; esclusioni = []; }),
    },
    esclusioneLezioneArgomento: {
      deleteMany: jest.fn(async () => { esclusioni = []; }),
      createMany: jest.fn(async ({ data }) => { esclusioni = data.map(e => e.lezioneId); }),
    },
    notificaStudente: { createMany: jest.fn(async ({ data }) => { notifiche.push(...data); }) },
  };
  const push = jest.fn().mockResolvedValue(0);
  const db = { $transaction: fn => fn(tx) };
  const route = loadModule("app/api/argomenti/[id]/assegna/route.ts", {
    "next/server": { NextResponse: { json: (body, options) => ({ body, status: options?.status || 200 }) } },
    "next-auth": { getServerSession: async () => session },
    "../../../auth/[...nextauth]/authOptions": { authOptions: {} },
    "../../../../lib/prisma": { prisma: db },
    "../../../../lib/notifiche": { inviaPushStudenti: push },
  });
  const params = { params: Promise.resolve({ id: "10" }) };
  const request = body => ({ json: async () => body });
  beforeEach(() => {
    session = { user: { role: "admin" } }; precedente = null; esclusioni = []; notifiche = []; push.mockClear();
  });

  test("assegna e modifica le esclusioni senza toccare le assegnazioni individuali; notifica solo gli accessi nuovi", async () => {
    const save = esclusioni => route.POST(request({ clienteId: 7, assegnato: true, esclusioni }), params);
    expect((await save([1])).status).toBe(200);
    expect(esclusioni).toEqual([1]);
    expect(lezioni[0].assegnazioni).toHaveLength(1);
    expect(notifiche.map(n => n.link)).toEqual(["/lezioni/2"]);
    await save([1, 2]);
    await save([1]);
    expect(notifiche.map(n => n.link)).toEqual(["/lezioni/2", "/lezioni/2"]);
    expect(push).toHaveBeenCalledTimes(2);
    await route.POST(request({ clienteId: 7, assegnato: false, esclusioni: [] }), params);
    expect(precedente).toBeNull();
    expect(lezioni[0].assegnazioni).toHaveLength(1);
  });

  test("rifiuta esclusioni estranee e richieste non autorizzate", async () => {
    expect((await route.POST(request({ clienteId: 7, assegnato: true, esclusioni: [99] }), params)).status).toBe(400);
    expect(precedente).toBeNull();
    session = { user: { role: "cliente", clienteId: 7 } };
    expect((await route.POST(request({ clienteId: 7, assegnato: true, esclusioni: [] }), params)).status).toBe(401);
  });
});

describe("Modale assegnazione argomento", () => {
  const Modal = loadModule("app/components/lezioni/AssegnaArgomentoModal.tsx", {}).default;
  let originalFetch;
  beforeEach(() => {
    originalFetch = global.fetch;
    global.fetch = jest.fn(async (url, options = {}) => {
      if (options.method === "POST") return { ok: true, json: async () => ({ ok: true }) };
      if (url === "/api/clienti") return { ok: true, json: async () => [{ id: 7, tipo: "STUDENTE", nomeReferente: "Anna" }, { id: 8, tipo: "STUDENTE", nomeReferente: "Luca" }] };
      return { ok: true, json: async () => ({
        nome: "Goniometria", lezioni: [
          { id: 1, titolo: "Seni", assegnazioni: [{ clienteId: 7 }] },
          { id: 2, titolo: "Coseni", assegnazioni: [] },
        ], assegnazioni: [{ clienteId: 8, esclusioni: [{ lezioneId: 2 }] }],
      }) };
    });
  });
  afterEach(() => { cleanup(); global.fetch = originalFetch; });

  test("preseleziona tutte le lezioni, conserva le esclusioni precedenti e salva per lo studente scelto", async () => {
    const close = jest.fn();
    render(React.createElement(Modal, { argomento: { id: 10, nome: "Goniometria" }, onClose: close }));
    fireEvent.change(await screen.findByLabelText("Studente"), { target: { value: "7" } });
    expect(screen.getByLabelText(/Seni/)).toBeChecked();
    expect(screen.getByLabelText(/Coseni/)).toBeChecked();
    expect(screen.getByText(/assegnata anche singolarmente/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Studente"), { target: { value: "8" } });
    expect(screen.getByLabelText(/Coseni/)).not.toBeChecked();
    fireEvent.change(screen.getByLabelText("Studente"), { target: { value: "7" } });
    fireEvent.click(screen.getByLabelText(/Coseni/));
    fireEvent.click(screen.getByRole("button", { name: "Salva" }));
    await waitFor(() => expect(close).toHaveBeenCalled());
    const [, options] = global.fetch.mock.calls.find(([, opts]) => opts?.method === "POST");
    expect(JSON.parse(options.body)).toEqual({ clienteId: 7, assegnato: true, esclusioni: [2] });
  });

  test("non consente il salvataggio se il caricamento fallisce", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false });
    render(React.createElement(Modal, { argomento: { id: 10, nome: "Goniometria" }, onClose: jest.fn() }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Impossibile caricare");
    expect(screen.getByRole("button", { name: "Salva" })).toBeDisabled();
  });
});

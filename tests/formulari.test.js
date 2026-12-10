const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const React = require("react");
const { cleanup, fireEvent, render, screen } = require("@testing-library/react");

function loadModule(relativePath, dependencies) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)(name => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name), exports);
  return exports;
}

afterEach(cleanup);

describe("Campo PDP nella scheda cliente", () => {
  const ClientiForm = loadModule("app/components/clienti/ClientiForm.tsx", {
    react: React,
    "../../utils/clienti/validateClientiForm": { validateClientiForm: () => [] },
    "../../../lib/materie": { MATERIE_AULA: [] },
  }).default;

  function FormHarness({ tipo, onAdd }) {
    const [form, setForm] = React.useState({
      nome: "Anna",
      cognome: "Rossi",
      email: "anna@example.com",
      telefono: "",
      indirizzo: "",
      cf: "",
      piva: "",
      note: "",
      tipo,
      referenteId: "",
      materie: ["Matematica"],
      coloreTema: "",
      linkVideolezione: "",
      pdp: false,
    });
    return React.createElement(ClientiForm, {
      form,
      setForm,
      onAdd,
      editId: null,
      setEditId: jest.fn(),
      loading: false,
      setAlert: jest.fn(),
    });
  }

  test("consente di impostare PDP per uno studente", () => {
    const onAdd = jest.fn();
    render(React.createElement(FormHarness, { tipo: "STUDENTE", onAdd }));
    fireEvent.click(screen.getByLabelText("PDP"));
    fireEvent.click(screen.getByRole("button", { name: "Salva Cliente" }));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ pdp: true }));
  });

  test("nasconde PDP per un referente", () => {
    render(React.createElement(FormHarness, { tipo: "REFERENTE", onAdd: jest.fn() }));
    expect(screen.queryByLabelText("PDP")).not.toBeInTheDocument();
  });
});

describe("Visibilità dei formulari", () => {
  const { formulariVisibiliPerPdp } = loadModule("app/lib/formulari.ts", {});

  test("rende visibile il formulario compensativo solo con PDP attivo", () => {
    const lezione = {
      formularioStandardHtml: "<p>Standard</p>",
      formularioCompensativoHtml: "<p>Compensativo</p>",
    };

    expect(formulariVisibiliPerPdp(lezione, false)).toEqual({
      formularioStandardHtml: "<p>Standard</p>",
      formularioCompensativoHtml: null,
    });
    expect(formulariVisibiliPerPdp(lezione, true)).toEqual(lezione);
  });

  test("non inventa formulari mancanti", () => {
    expect(formulariVisibiliPerPdp({}, true)).toEqual({
      formularioStandardHtml: null,
      formularioCompensativoHtml: null,
    });
  });
});

describe("API dettaglio lezione per studente", () => {
  const lezione = {
    id: 12,
    formularioStandardHtml: "<p>Standard</p>",
    formularioCompensativoHtml: "<p>Compensativo</p>",
  };
  let pdp;
  const prisma = {
    lezione: { findUnique: jest.fn(async () => lezione) },
    client: { findUnique: jest.fn(async () => ({ pdp })) },
  };
  const route = loadModule("app/api/lezioni/[id]/route.ts", {
    "next/server": { NextResponse: { json: body => ({ body }) } },
    "next-auth": { getServerSession: async () => ({ user: { role: "cliente", clienteId: 7 } }) },
    "../../auth/[...nextauth]/authOptions": { authOptions: {} },
    "@prisma/client": { PrismaClient: function () { return prisma; } },
    "../../../lib/lezioniAccess": { studentePuoAccedereLezione: async () => true },
    "../../../lib/formulari": loadModule("app/lib/formulari.ts", {}),
  });

  test("restituisce allo studente senza PDP solo il formulario standard", async () => {
    pdp = false;
    const response = await route.GET({}, { params: { id: "12" } });
    expect(response.body.formularioStandardHtml).toBe("<p>Standard</p>");
    expect(response.body.formularioCompensativoHtml).toBeNull();
    expect(response.body.pdp).toBeUndefined();
  });

  test("restituisce entrambi i formulari allo studente con PDP", async () => {
    pdp = true;
    const response = await route.GET({}, { params: { id: "12" } });
    expect(response.body.formularioStandardHtml).toBe("<p>Standard</p>");
    expect(response.body.formularioCompensativoHtml).toBe("<p>Compensativo</p>");
    expect(response.body.pdp).toBeUndefined();
  });
});

describe("API elenco lezioni per studente", () => {
  const lezione = {
    id: 12,
    formularioStandardHtml: "<p>Standard</p>",
    formularioCompensativoHtml: "<p>Compensativo</p>",
  };
  let pdp;
  const prisma = {
    lezione: { findMany: jest.fn(async () => [lezione]) },
    client: { findUnique: jest.fn(async () => ({ pdp })) },
  };
  const route = loadModule("app/api/lezioni/route.ts", {
    "next/server": { NextResponse: { json: body => ({ body }) } },
    "next-auth": { getServerSession: async () => ({ user: { role: "cliente", clienteId: 7 } }) },
    "../auth/[...nextauth]/authOptions": { authOptions: {} },
    "@prisma/client": { PrismaClient: function () { return prisma; } },
    "../../lib/lezioniAccess": { lezioniAccessibiliWhere: async () => ({}) },
    "../../lib/formulari": loadModule("app/lib/formulari.ts", {}),
  });

  test.each([
    [false, null],
    [true, "<p>Compensativo</p>"],
  ])("applica il gate PDP nell'elenco (pdp=%s)", async (pdpAttivo, formularioAtteso) => {
    pdp = pdpAttivo;
    const response = await route.GET({ url: "https://example.test/api/lezioni" });
    expect(response.body[0].formularioStandardHtml).toBe("<p>Standard</p>");
    expect(response.body[0].formularioCompensativoHtml).toBe(formularioAtteso);
  });
});

describe("API cataloghi didattici", () => {
  const lezioneSelect = {
    id: true,
    titolo: true,
    materia: true,
    anno: true,
    ordine: true,
    argomentoId: true,
    macroArgomentoId: true,
  };
  const prisma = {
    argomento: { findMany: jest.fn(async () => []) },
    macroArgomento: { findMany: jest.fn(async () => []) },
  };
  const dependencies = {
    "next/server": { NextResponse: { json: body => ({ body }) } },
    "next-auth": { getServerSession: async () => ({ user: { role: "cliente" } }) },
    "@prisma/client": { PrismaClient: function () { return prisma; } },
  };

  test("espone solo metadati delle lezioni nei cataloghi", async () => {
    const argomentiRoute = loadModule("app/api/argomenti/route.ts", {
      ...dependencies,
      "../auth/[...nextauth]/authOptions": { authOptions: {} },
    });
    const macroArgomentiRoute = loadModule("app/api/macro-argomenti/route.ts", {
      ...dependencies,
      "../auth/[...nextauth]/authOptions": { authOptions: {} },
    });

    await argomentiRoute.GET();
    await macroArgomentiRoute.GET();

    expect(prisma.argomento.findMany.mock.calls[0][0].include.lezioni.select).toEqual(lezioneSelect);
    const macroInclude = prisma.macroArgomento.findMany.mock.calls[0][0].include;
    expect(macroInclude.lezioni.select).toEqual(lezioneSelect);
    expect(macroInclude.argomenti.include.lezioni.select).toEqual(lezioneSelect);
  });
});

describe("API attività per studente", () => {
  const attivita = {
    id: 3,
    clienteId: 7,
    pacchetto: { cliente: { id: 7, nomeReferente: "Studente", pdp: true } },
  };
  const prisma = {
    attivita: {
      findUnique: jest.fn(async () => attivita),
      findMany: jest.fn(async () => [attivita]),
    },
  };
  const route = loadModule("app/api/attivita/route.ts", {
    "next/server": { NextResponse: { json: body => ({ body }) } },
    "../../lib/prisma": { prisma },
    "date-fns-tz": { zonedTimeToUtc: value => value },
    "../utils/pacchettoChangelog": { logPacchettoChange: jest.fn() },
    "../utils/autoArchivia": { autoArchiviaSeNecessario: jest.fn() },
    "next-auth": { getServerSession: async () => ({ user: { role: "cliente", clienteId: 7 } }) },
    "../auth/[...nextauth]/authOptions": { authOptions: {} },
  });

  test.each([
    ["dettaglio", "https://example.test/api/attivita?id=3"],
    ["elenco", "https://example.test/api/attivita"],
  ])("non espone il flag PDP nella risposta studente (%s)", async (_, url) => {
    const response = await route.GET({ url });
    const result = Array.isArray(response.body) ? response.body[0] : response.body;
    expect(result.pacchetto.cliente).toEqual({ id: 7, nomeReferente: "Studente" });
  });
});

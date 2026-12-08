const fs = require("fs");
const path = require("path");
const ts = require("typescript");
const React = require("react");
const { render, screen, fireEvent, cleanup, waitFor } = require("@testing-library/react");

function loadModule(relativePath, dependencies) {
  const filename = path.join(__dirname, "..", relativePath);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  const localRequire = name => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name);
  new Function("require", "exports", code)(localRequire, exports);
  return exports;
}

const Modal = loadModule("app/components/lezioni/AssegnaLezioneModal.tsx", {}).default;
const quizNavigation = loadModule("app/components/quiz/useQuizNavigation.ts", {});
const session = { user: { role: "admin" } };
const searchParams = { get: key => new URLSearchParams(window.location.search).get(key) };
const Page = loadModule("app/lezioni/[id]/page.tsx", {
  "next-auth/react": { useSession: () => ({ data: session }) },
  "next/navigation": { useParams: () => ({ id: "4" }), useSearchParams: () => searchParams },
  "next/link": { __esModule: true, default: ({ children, href, ...props }) => React.createElement("a", { href, ...props }, children) },
  "../../components/Navbar": { __esModule: true, default: () => null },
  "../../components/quiz/QuizPlayer": { __esModule: true, default: () => null, QuizListLezione: () => React.createElement("div", null, "Elenco test") },
  "../../components/quiz/useQuizNavigation": quizNavigation,
  "../../components/Spinner": { FullPageSpinner: () => null },
  "../../components/lezioni/AssegnaLezioneModal": { __esModule: true, default: Modal },
}).default;

const lezione = { id: 4, titolo: "Fisica", materia: "Fisica", anno: null, tags: [] };
let fetchOriginal;
let clientiFail;
let assegnazioniFail;

beforeEach(() => {
  window.history.replaceState(null, "", "/lezioni/4");
  delete lezione.teoriaHtml;
  session.user.role = "admin";
  clientiFail = false;
  assegnazioniFail = false;
  fetchOriginal = global.fetch;
  global.fetch = jest.fn(async (url, options = {}) => {
    if (url === "/api/lezioni/4" && options.method === "PATCH") {
      return { ok: true, json: async () => ({ ...lezione, ...JSON.parse(options.body) }) };
    }
    if (url === "/api/lezioni/4") return { ok: true, json: async () => lezione };
    if (url === "/api/lezioni/4/collegate") return { ok: true, json: async () => [] };
    if (url === "/api/macro-argomenti" || url === "/api/argomenti") return { ok: true, json: async () => [] };
    if (url === "/api/clienti") return {
      ok: !clientiFail,
      json: async () => [
        { id: 7, tipo: "STUDENTE", nomeReferente: "Anna" },
        { id: 8, tipo: "STUDENTE", nomeReferente: "Luca" },
        { id: 9, tipo: "REFERENTE", nomeReferente: "Referente" },
      ],
    };
    if (url === "/api/lezioni/4/assegna" && options.method === "POST") return { ok: true, json: async () => ({ ok: true }) };
    if (url === "/api/lezioni/4/assegna") return { ok: !assegnazioniFail, json: async () => [7] };
    throw new Error(`Richiesta inattesa: ${url}`);
  });
});

test("la scheda selezionata resta nell'URL senza aggiungere una voce alla cronologia", async () => {
  lezione.teoriaHtml = "<p>Teoria</p>";
  render(React.createElement(Page));
  const button = await screen.findByRole("button", { name: "Mettiti alla prova" });
  const historyLength = window.history.length;
  fireEvent.click(button);
  expect(screen.getByText("Elenco test")).toBeInTheDocument();
  expect(new URL(window.location.href).searchParams.get("tab")).toBe("quiz");
  expect(window.history.length).toBe(historyLength);
});

test("l'apertura della lezione ripristina la scheda test indicata nell'URL", async () => {
  lezione.teoriaHtml = "<p>Teoria</p>";
  window.history.replaceState(null, "", "/lezioni/4?tab=quiz");
  render(React.createElement(Page));
  expect(await screen.findByText("Elenco test")).toBeInTheDocument();
});

afterEach(() => {
  cleanup();
  global.fetch = fetchOriginal;
});

test.each(["admin", "operatore"])("%s modifica il titolo direttamente dalla pagina della lezione", async role => {
  session.user.role = role;
  render(React.createElement(Page));
  fireEvent.click(await screen.findByRole("button", { name: /Modifica titolo e info/ }));
  const input = screen.getByLabelText("Titolo");
  fireEvent.change(input, { target: { value: "Nuovo titolo" } });
  const save = screen.getByRole("button", { name: "Salva" });
  await waitFor(() => expect(save).toBeEnabled());
  fireEvent.click(save);
  expect(await screen.findByRole("heading", { name: "Nuovo titolo" })).toBeInTheDocument();
  const call = global.fetch.mock.calls.find(([url, opts]) => url === "/api/lezioni/4" && opts?.method === "PATCH");
  expect(JSON.parse(call[1].body).titolo).toBe("Nuovo titolo");
});

test("lo studente non vede i comandi di gestione", async () => {
  session.user.role = "cliente";
  render(React.createElement(Page));
  await screen.findByRole("heading", { name: "Fisica" });
  expect(screen.queryByRole("button", { name: /Modifica titolo e info/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Assegna studenti" })).not.toBeInTheDocument();
  expect(global.fetch).not.toHaveBeenCalledWith("/api/clienti", expect.anything());
});

test("l'assegnazione conserva gli studenti esistenti e aggiunge quelli selezionati", async () => {
  render(React.createElement(Page));
  fireEvent.click(await screen.findByRole("button", { name: "Assegna studenti" }));
  expect(await screen.findByRole("checkbox", { name: "Anna" })).toBeChecked();
  expect(screen.queryByRole("checkbox", { name: "Referente" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("checkbox", { name: "Luca" }));
  fireEvent.click(screen.getByRole("button", { name: "Salva" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  const call = global.fetch.mock.calls.find(([url, opts]) => url.endsWith("/assegna") && opts?.method === "POST");
  expect(JSON.parse(call[1].body)).toEqual({ clienteIds: [7, 8] });
});

test.each(["clienti", "assegnazioni"])("impedisce il salvataggio se il caricamento %s fallisce", async tipo => {
  clientiFail = tipo === "clienti";
  assegnazioniFail = tipo === "assegnazioni";
  render(React.createElement(Page));
  fireEvent.click(await screen.findByRole("button", { name: "Assegna studenti" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Impossibile caricare");
  expect(screen.getByRole("button", { name: "Salva" })).toBeDisabled();
  expect(global.fetch.mock.calls.some(([, options]) => options?.method === "POST")).toBe(false);
});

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

const { useQuizNavigation } = loadModule("app/components/quiz/useQuizNavigation.ts", {});
const QuizPlayer = loadModule("app/components/quiz/QuizPlayer.tsx", {
  "next-auth/react": { useSession: () => ({ status: "authenticated", data: { user: { role: "cliente", clienteId: 7 } } }) },
  "../Spinner": { __esModule: true, default: () => null },
  "./inlineMath": { renderInlineMathHtml: value => value },
  "./QuizStato": { __esModule: true, default: () => null },
  "../../lib/statoQuiz": { statoQuiz: () => null },
}).default;

function TestPage({ previewMode = false }) {
  const [tab, setTab] = React.useState("test");
  const navigation = useQuizNavigation("test-page", () => setTab("test"));
  return React.createElement(React.Fragment, null,
    React.createElement("span", null, `Scheda: ${tab}`),
    React.createElement("button", { onClick: () => setTab("altro") }, "Altra scheda"),
    React.createElement("button", { onClick: () => navigation.open(1) }, "Apri test"),
    navigation.quizId !== null && React.createElement(QuizPlayer, {
      quizId: navigation.quizId,
      onClose: navigation.close,
      confirmBack: navigation.confirmBack,
      previewMode,
      fullScreen: true,
    }),
  );
}

const quiz = { id: 1, titolo: "Test", domande: [{ tipo: "testo_libero", testo: "Rispondi" }] };
let originalFetch;

beforeEach(() => {
  window.history.replaceState(null, "", "/lezioni/4");
  window.localStorage.clear();
  originalFetch = global.fetch;
  global.fetch = jest.fn(async url => {
    if (url === "/api/quiz/1") return { ok: true, json: async () => quiz };
    if (url === "/api/quiz/1/avvio") return { ok: true };
    throw new Error(`Richiesta inattesa: ${url}`);
  });
  jest.spyOn(window, "confirm");
});

afterEach(() => {
  cleanup();
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test("Indietro chiede conferma, preserva la bozza e Avanti riapre il test", async () => {
  window.confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(React.createElement(TestPage));
  fireEvent.click(screen.getByRole("button", { name: "Apri test" }));
  const answer = await screen.findByPlaceholderText("Scrivi qui la tua risposta...");
  fireEvent.change(answer, { target: { value: "Risposta salvata" } });
  await waitFor(() => expect(window.localStorage.getItem("quiz-draft:7:1")).toContain("Risposta salvata"));

  window.history.back();
  await waitFor(() => expect(window.confirm).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(window.history.state?.__quizNavigation?.quizId).toBe(1));
  expect(screen.getByPlaceholderText("Scrivi qui la tua risposta...")).toHaveValue("Risposta salvata");

  window.history.back();
  await waitFor(() => expect(screen.queryByPlaceholderText("Scrivi qui la tua risposta...")).not.toBeInTheDocument());
  expect(window.confirm).toHaveBeenCalledTimes(2);
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("solo in questo browser"));

  fireEvent.click(screen.getByRole("button", { name: "Altra scheda" }));
  window.history.forward();
  expect(await screen.findByPlaceholderText("Scrivi qui la tua risposta...")).toHaveValue("Risposta salvata");
  expect(screen.getByText("Scheda: test")).toBeInTheDocument();
});

test("il pulsante Esci chiede una sola conferma e lascia disponibile Avanti", async () => {
  window.confirm.mockReturnValue(true);
  render(React.createElement(TestPage, { previewMode: true }));
  fireEvent.click(screen.getByRole("button", { name: "Apri test" }));
  await screen.findByPlaceholderText("Scrivi qui la tua risposta...");
  fireEvent.click(screen.getByRole("button", { name: /Esci/ }));
  await waitFor(() => expect(screen.queryByPlaceholderText("Scrivi qui la tua risposta...")).not.toBeInTheDocument());
  expect(window.confirm).toHaveBeenCalledTimes(1);
  expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("non verranno salvate"));
  window.history.forward();
  expect(await screen.findByPlaceholderText("Scrivi qui la tua risposta...")).toBeInTheDocument();
});

test("un ricaricamento ripristina il test dalla voce corrente della cronologia", async () => {
  const view = render(React.createElement(TestPage));
  fireEvent.click(screen.getByRole("button", { name: "Apri test" }));
  await screen.findByPlaceholderText("Scrivi qui la tua risposta...");
  view.unmount();
  render(React.createElement(TestPage));
  expect(await screen.findByPlaceholderText("Scrivi qui la tua risposta...")).toBeInTheDocument();
});

test("un test già consegnato si chiude con Indietro senza conferma", async () => {
  global.fetch = jest.fn(async url => {
    if (url === "/api/quiz/1") return {
      ok: true,
      json: async () => ({
        ...quiz,
        mioTentativo: { id: 2, quizId: 1, risposte: { 0: "Concluso" }, punteggio: 100, totaleAutomatico: 100, correzioneManuale: null },
      }),
    };
    throw new Error(`Richiesta inattesa: ${url}`);
  });
  render(React.createElement(TestPage));
  fireEvent.click(screen.getByRole("button", { name: "Apri test" }));
  await screen.findByRole("button", { name: /Torna indietro/ });
  window.history.back();
  await waitFor(() => expect(screen.queryByRole("button", { name: /Torna indietro/ })).not.toBeInTheDocument());
  expect(window.confirm).not.toHaveBeenCalled();
});

test("l'esercitazione rivela la soluzione dopo il tentativo senza registrare avvii o tentativi", async () => {
  const exerciseQuiz = {
    ...quiz,
    modalita: "esercitazione",
    domande: [{
      tipo: "testo_libero",
      testo: "Calcola 2 + 2",
      rispostaAttesa: "2 + 2 = 4",
    }],
  };
  global.fetch = jest.fn(async url => {
    if (url === "/api/quiz/1") return { ok: true, json: async () => exerciseQuiz };
    throw new Error(`Richiesta inattesa: ${url}`);
  });

  render(React.createElement(TestPage));
  fireEvent.click(screen.getByRole("button", { name: "Apri test" }));
  const answer = await screen.findByPlaceholderText("Scrivi qui la tua risposta...");
  const reveal = screen.getByRole("button", { name: "Rivela la risposta" });
  expect(reveal).toBeDisabled();

  fireEvent.change(answer, { target: { value: "Penso sia 4" } });
  await waitFor(() => expect(reveal).toBeEnabled());
  fireEvent.click(reveal);

  await waitFor(() => expect(answer).toHaveValue("2 + 2 = 4"));
  expect(answer).toHaveAttribute("readonly");
  expect(screen.queryByRole("button", { name: "Invia test" })).not.toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem("quiz-draft:7:1")).risposte["0"]).toBe("Penso sia 4");
  fireEvent.click(screen.getByRole("button", { name: "Nascondi la risposta" }));
  expect(answer).toHaveValue("Penso sia 4");
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

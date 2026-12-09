const fs = require("fs");
const path = require("path");
const ts = require("typescript");

function loadModule(relativePath, dependencies) {
  const filename = path.join(__dirname, "..", relativePath);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  const localRequire = name => {
    if (Object.prototype.hasOwnProperty.call(dependencies, name)) return dependencies[name];
    return require(name);
  };
  new Function("require", "exports", code)(localRequire, exports);
  return exports;
}

const response = { json: (body, options) => ({ body, status: options?.status || 200 }) };

describe("Accesso ai test", () => {
  const db = {
    config: { findUnique: jest.fn() },
    assegnazioneQuiz: { findUnique: jest.fn() },
    lezione: { findFirst: jest.fn() },
  };
  const access = loadModule("app/lib/quizAccess.ts", {
    "./prisma": { prisma: db },
    "./lezioniAccess": { lezioniAccessibiliWhere: async () => ({ OR: [{ assegnazioni: { some: { clienteId: 8 } } }] }) },
  });

  beforeEach(() => {
    db.config.findUnique.mockReset();
    db.assegnazioneQuiz.findUnique.mockReset();
    db.lezione.findFirst.mockReset();
  });

  test("prima dell'attivazione conserva l'accesso tramite lezione", async () => {
    db.config.findUnique.mockResolvedValue(null);
    db.lezione.findFirst.mockResolvedValue({ id: 1 });
    expect(await access.studentePuoAccedereQuiz(4, 8)).toBe(true);
    expect(db.lezione.findFirst).toHaveBeenCalledWith({
      where: { OR: [{ assegnazioni: { some: { clienteId: 8 } } }], quizzes: { some: { quizId: 4 } } }, select: { id: true },
    });
    expect(db.assegnazioneQuiz.findUnique).not.toHaveBeenCalled();
  });

  test("dopo l'attivazione richiede l'assegnazione manuale", async () => {
    db.config.findUnique.mockResolvedValue({ value: "attiva" });
    db.assegnazioneQuiz.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ quizId: 4 });
    expect(await access.studentePuoAccedereQuiz(4, 8)).toBe(false);
    expect(await access.studentePuoAccedereQuiz(4, 8)).toBe(true);
    expect(db.lezione.findFirst).not.toHaveBeenCalled();
    expect(await access.studentePuoAccedereQuiz(4, 0)).toBe(false);
  });
});

describe("Assegnazione manuale dei test", () => {
  let session;
  const stored = new Set();
  const notifications = [];
  const tx = {
    assegnazioneQuiz: { createManyAndReturn: jest.fn(async ({ data }) => data.filter(a => {
      if (stored.has(a.clienteId)) return false;
      stored.add(a.clienteId);
      return true;
    })) },
    notificaStudente: { createMany: jest.fn(async ({ data }) => { notifications.push(...data); }) },
  };
  const db = {
    quiz: { findUnique: jest.fn() },
    client: { findMany: jest.fn() },
    $transaction: fn => fn(tx),
  };
  const push = jest.fn().mockResolvedValue(0);
  const active = jest.fn();
  const route = loadModule("app/api/quiz/[id]/assegna/route.ts", {
    "next/server": { NextResponse: response },
    "next-auth": { getServerSession: async () => session },
    "../../../auth/[...nextauth]/authOptions": { authOptions: {} },
    "../../../../lib/prisma": { prisma: db },
    "../../../../lib/quizAccess": { assegnazioneQuizManualeAttiva: active },
    "../../../../lib/notifiche": { inviaPushStudenti: push },
  });

  describe("Notifiche delle lezioni", () => {
    const stored = new Set([1]);
    const notifications = [];
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      assegnazioneLezione: {
        deleteMany: jest.fn(async ({ where }) => {
          for (const id of stored) if (!where.clienteId.notIn.includes(id)) stored.delete(id);
        }),
        createManyAndReturn: jest.fn(async ({ data }) => data.filter(a => {
          if (stored.has(a.clienteId)) return false;
          stored.add(a.clienteId);
          return true;
        })),
      },
      notificaStudente: { createMany: jest.fn(async ({ data }) => notifications.push(...data)) },
    };
    const db = { lezione: { findUnique: async () => ({ titolo: "Fisica" }) }, $transaction: fn => fn(tx) };
    const push = jest.fn().mockResolvedValue(0);
    const route = loadModule("app/api/lezioni/[id]/assegna/route.ts", {
      "next/server": { NextResponse: response },
      "next-auth": { getServerSession: async () => ({ user: { role: "operatore" } }) },
      "../../../auth/[...nextauth]/authOptions": { authOptions: {} },
      "@prisma/client": { PrismaClient: function () { return db; } },
      "../../../../lib/notifiche": { inviaPushStudenti: push },
    });
    const params = { params: Promise.resolve({ id: "4" }) };
    const request = ids => ({ json: async () => ({ clienteIds: ids }) });

    test("notifica solo i nuovi studenti e segnala eventuali errori push", async () => {
      push.mockResolvedValueOnce(1);
      const result = await route.POST(request([1, 2]), params);
      expect(result.body.avviso).toMatch(/push/);
      expect(notifications.map(n => [n.clienteId, n.link])).toEqual([[2, "/lezioni/4"]]);
      await route.POST(request([1, 2]), params);
      expect(notifications).toHaveLength(1);
      expect(push.mock.calls).toEqual([[[2], "lezione"], [[], "lezione"]]);
    });
  });

  describe("Lettura notifiche", () => {
    let session = { user: { role: "cliente", clienteId: 7 } };
    const db = {
      notificaStudente: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      notificaStaff: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const route = loadModule("app/api/notifiche/route.ts", {
      "next/server": { NextResponse: response },
      "next-auth": { getServerSession: async () => session },
      "../auth/[...nextauth]/authOptions": { authOptions: {} },
      "../../lib/prisma": { prisma: db },
      "../../lib/destinatarioNotifiche": loadModule("app/lib/destinatarioNotifiche.ts", {}),
    });

    test("limita lettura e aggiornamento al proprio account", async () => {
      await route.GET({ url: "https://example.test/api/notifiche?primaDi=42" });
      expect(db.notificaStudente.findMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { clienteId: 7, id: { lt: 42 } },
      }));
      await route.PATCH({ json: async () => ({ id: 12 }) });
      expect(db.notificaStudente.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 12, clienteId: 7, lettaAt: null },
      }));
      session = { user: { role: "admin" } };
      expect((await route.GET({ url: "https://example.test/api/notifiche" })).status).toBe(401);
    });

    test("lo staff legge e aggiorna solo le proprie notifiche", async () => {
      session = { user: { role: "operatore", id: "25" } };
      await route.GET({ url: "https://example.test/api/notifiche" });
      expect(db.notificaStaff.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 25 } }));
      await route.PATCH({ json: async () => ({ id: 12 }) });
      expect(db.notificaStaff.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 12, userId: 25, lettaAt: null },
      }));
    });
  });
  const request = ids => ({ json: async () => ({ clienteIds: ids }) });
  const params = { params: Promise.resolve({ id: "4" }) };

  beforeEach(() => {
    jest.clearAllMocks();
    stored.clear();
    notifications.length = 0;
    session = { user: { role: "admin" } };
    active.mockResolvedValue(true);
    db.quiz.findUnique.mockResolvedValue({ titolo: "Fisica" });
    db.client.findMany.mockImplementation(async ({ where }) => where.id.in.map(id => ({ id })));
    push.mockResolvedValue(0);
  });

  test("nega agli studenti e impedisce l'assegnazione prima dell'attivazione", async () => {
    session = { user: { role: "cliente" } };
    expect((await route.POST(request([1]), params)).status).toBe(401);
    session = { user: { role: "admin" } };
    active.mockResolvedValue(false);
    expect((await route.POST(request([1]), params)).status).toBe(503);
    expect(tx.assegnazioneQuiz.createManyAndReturn).not.toHaveBeenCalled();
  });

  test("assegna più studenti e notifica solo le nuove assegnazioni", async () => {
    expect((await route.POST(request([1, 2, 1]), params)).body.assegnati).toBe(2);
    expect((await route.POST(request([1, 2, 3]), params)).body.assegnati).toBe(1);
    expect(notifications.map(n => n.clienteId)).toEqual([1, 2, 3]);
    expect(notifications.every(n => n.link === "/aula?tab=quiz")).toBe(true);
    expect(push.mock.calls).toEqual([[[1, 2], "quiz"], [[3], "quiz"]]);
  });

  test("se la push fallisce segnala l'errore senza perdere l'assegnazione", async () => {
    push.mockResolvedValue(1);
    const result = await route.POST(request([1]), params);
    expect(result.body.avviso).toMatch(/push/);
    expect(stored.has(1)).toBe(true);
    expect(notifications).toHaveLength(1);
  });

  test("rifiuta studenti inesistenti senza creare assegnazioni", async () => {
    db.client.findMany.mockResolvedValue([]);
    expect((await route.POST(request([1]), params)).status).toBe(400);
    expect(tx.assegnazioneQuiz.createManyAndReturn).not.toHaveBeenCalled();
  });
});

describe("Stato dei test", () => {
  const { statoQuiz } = loadModule("app/lib/statoQuiz.ts", {});
  const domande = [{ tipo: "mcq" }, { tipo: "testo_libero" }, { tipo: "completamento", rispostaCorretta: "" }];

  test("distingue test non iniziati, iniziati e consegnati", () => {
    expect(statoQuiz(null, false, domande)).toBe("da_iniziare");
    expect(statoQuiz(null, true, domande)).toBe("in_corso");
    expect(statoQuiz({ punteggio: null, correzioneManuale: null }, true, domande)).toBe("in_correzione");
  });

  test("una correzione parziale resta in attesa anche con punteggio provvisorio", () => {
    const parziale = { punteggio: 50, correzioneManuale: { 1: { livello: "completo" } } };
    expect(statoQuiz(parziale, true, domande)).toBe("in_correzione");
    expect(statoQuiz({ ...parziale, correzioneManuale: { ...parziale.correzioneManuale, 2: { corretto: false } } }, true, domande)).toBe("concluso");
    expect(statoQuiz({ punteggio: 0, correzioneManuale: null }, false, [{ tipo: "mcq" }])).toBe("concluso");
  });
});

describe("Registrazione dell'avvio", () => {
  let session;
  const access = jest.fn();
  const createMany = jest.fn();
  const crea = jest.fn().mockResolvedValue({ userIds: [1, 2], messaggio: "Test" });
  const push = jest.fn().mockResolvedValue(undefined);
  const tx = { avvioQuiz: { createMany } };
  const route = loadModule("app/api/quiz/[id]/avvio/route.ts", {
    "next/server": { NextResponse: response },
    "next-auth": { getServerSession: async () => session },
    "../../../auth/[...nextauth]/authOptions": { authOptions: {} },
    "../../../../lib/prisma": { prisma: { $transaction: fn => fn(tx), quiz: { findUnique: async () => ({ domande: [{ tipo: "mcq" }] }) } } },
    "../../../../lib/quizAccess": { studentePuoAccedereQuiz: access },
    "../../../../lib/notifiche": { creaNotificheStaffQuiz: crea, inviaPushStaffSenzaInterrompere: push },
    "../../../../lib/quizMode": loadModule("app/lib/quizMode.ts", {}),
  });

  test("la correzione include le domande di completamento a valutazione manuale", async () => {
    const update = jest.fn(async ({ data }) => data);
    const prisma = {
      tentativoQuiz: {
        findUnique: async () => ({
          quiz: { domande: [{ tipo: "mcq", rispostaCorretta: "sì" }, { tipo: "completamento", rispostaCorretta: "" }] },
          risposte: { 0: "sì", 1: "risposta libera" },
        }),
        update,
      },
    };
    const route = loadModule("app/api/quiz/[id]/tentativo/[tid]/route.ts", {
      "next/server": { NextResponse: response },
      "next-auth": { getServerSession: async () => ({ user: { role: "admin" } }) },
      "../../../../auth/[...nextauth]/authOptions": { authOptions: {} },
      "@prisma/client": { PrismaClient: function () { return prisma; } },
      "../../../../../lib/statoQuiz": loadModule("app/lib/statoQuiz.ts", {}),
      "../../../../../lib/quizMode": loadModule("app/lib/quizMode.ts", {}),
    });
    const result = await route.PATCH({ json: async () => ({ correzioneManuale: { 1: { livello: "completo" } } }) }, {
      params: Promise.resolve({ id: "4", tid: "12" }),
    });
    expect(result.body.punteggio).toBe(100);
  });

  test("gli stati dello staff includono gli studenti assegnati senza tentativo", async () => {
    let session = { user: { role: "operatore" } };
    const quiz = {
      domande: [{ tipo: "mcq" }],
      assegnazioni: [
        { clienteId: 1, cliente: { nome: "Anna", cognome: "Test", nomeReferente: "Referente" } },
        { clienteId: 2, cliente: { nome: null, cognome: null, nomeReferente: "Luca" } },
      ],
      avvii: [{ clienteId: 1 }],
      tentativi: [{ clienteId: 2, punteggio: 0, correzioneManuale: null }],
    };
    const route = loadModule("app/api/quiz/[id]/stati/route.ts", {
      "next/server": { NextResponse: response },
      "next-auth": { getServerSession: async () => session },
      "../../../auth/[...nextauth]/authOptions": { authOptions: {} },
      "../../../../lib/prisma": { prisma: { quiz: { findUnique: async () => quiz } } },
      "../../../../lib/statoQuiz": loadModule("app/lib/statoQuiz.ts", {}),
    });
    const params = { params: Promise.resolve({ id: "4" }) };
    expect((await route.GET({}, params)).body).toEqual([
      { clienteId: 1, nome: "Anna Test", stato: "in_corso" },
      { clienteId: 2, nome: "Luca", stato: "concluso" },
    ]);
    session = { user: { role: "cliente", clienteId: 1 } };
    expect((await route.GET({}, params)).status).toBe(401);
  });
  const params = { params: Promise.resolve({ id: "4" }) };

  beforeEach(() => {
    session = { user: { role: "cliente", clienteId: 7 } };
    access.mockReset();
    createMany.mockReset().mockResolvedValue({ count: 1 });
    crea.mockClear();
    push.mockClear();
  });

  test("nega l'avvio di test non assegnati o a utenti staff", async () => {
    access.mockResolvedValue(false);
    expect((await route.POST({}, params)).status).toBe(403);
    session.user.role = "admin";
    expect((await route.POST({}, params)).status).toBe(401);
    expect(createMany).not.toHaveBeenCalled();
  });

  test("registra soltanto l'avvio dell'utente autorizzato senza modificare la data iniziale", async () => {
    access.mockResolvedValue(true);
    expect((await route.POST({}, params)).status).toBe(200);
    expect(createMany).toHaveBeenCalledWith({ data: [{ quizId: 4, clienteId: 7 }], skipDuplicates: true });
    expect(crea).toHaveBeenCalledWith(tx, 4, 7, "quiz_avviato");
    createMany.mockResolvedValue({ count: 0 });
    await route.POST({}, params);
    expect(crea).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
  });

  describe("Personalizzazione delle push", () => {
    const sendNotification = jest.fn().mockResolvedValue({});
    const prisma = {
      pushSubscription: {
        findMany: jest.fn().mockResolvedValue([{ id: 1, endpoint: "https://fcm.googleapis.com/test", p256dh: "key", auth: "auth" }]),
        deleteMany: jest.fn(),
      },
    };
    const { inviaPushStudenti } = loadModule("app/lib/notifiche.ts", {
      "./prisma": { prisma },
      "web-push": { setVapidDetails: jest.fn(), sendNotification },
    });
    let original;
    beforeEach(() => {
      original = {
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
        VAPID_SUBJECT: process.env.VAPID_SUBJECT,
      };
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "test-public";
      process.env.VAPID_PRIVATE_KEY = "test-private";
      process.env.VAPID_SUBJECT = "mailto:test@example.test";
      sendNotification.mockClear();
    });
    afterEach(() => {
      for (const [key, value] of Object.entries(original)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });

    test.each([
      ["quiz", "Ti è stato assegnato un nuovo test."],
      ["lezione", "Ti è stata assegnata una nuova lezione."],
      ["materiale", "È stato caricato nuovo materiale nella tua aula."],
    ])("invia per %s un messaggio specifico senza dettagli personali", async (evento, messaggio) => {
      expect(await inviaPushStudenti([7], evento)).toBe(0);
      const payload = JSON.parse(sendNotification.mock.calls[0][1]);
      expect(payload).toEqual({ title: "Recuperiamo", body: messaggio, url: "/notifiche" });
    });
  });

  describe("Rilevamento dispositivo per l'aiuto push", () => {
    const { rilevaDispositivoPush } = loadModule("app/lib/diagnosticaPush.ts", {});

    test.each([
      ["Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537.36", "Linux", 5, true, "android", "brave"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile Safari/604.1", "iPhone", 5, false, "ios", "safari"],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/17.0 Safari/605.1", "MacIntel", 5, false, "ios", "safari"],
      ["Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120 Safari/537.36 Edg/120", "Win32", 0, false, "windows", "edge"],
      ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Firefox/120", "MacIntel", 0, false, "macos", "firefox"],
    ])("sceglie istruzioni coerenti con il dispositivo", (ua, platform, touches, brave, sistema, browser) => {
      expect(rilevaDispositivoPush(ua, platform, touches, brave)).toEqual({ sistema, browser });
    });
  });

  test("un caricamento multiplo invia una sola push di materiale", async () => {
    const push = jest.fn().mockResolvedValue(0);
    const createMany = jest.fn().mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const db = { $transaction: fn => fn({
      materialeDidattico: { create: async () => ({
        id: 1, nomeOriginale: "file.pdf", titolo: "Materiale", clienteId: 7,
        sezione: "MATERIALE", updatedAt: new Date("2026-01-01"), mimeType: "application/pdf",
      }) },
      notificaStudente: { createMany },
    }) };
    const route = loadModule("app/api/materiale/route.ts", {
      "next/server": { NextResponse: response },
      "next-auth": { getServerSession: async () => ({ user: { role: "admin", email: "staff@example.test" } }) },
      "../auth/[...nextauth]/authOptions": { authOptions: {} },
      "../../../lib/prisma": { prisma: db },
      "../../lib/storage": { uploadFile: async () => ({ url: "https://example.test/file", provider: "test" }), deleteFile: jest.fn() },
      cloudinary: { v2: {} },
      "../../lib/notifiche": { inviaPushStudenti: push },
    });
    const fields = {
      file: { size: 10, name: "file.pdf", type: "application/pdf" },
      clienteId: "7", titolo: "Materiale", sezione: "MATERIALE", uploadBatchId: "batch-test",
    };
    const request = { formData: async () => ({ get: key => fields[key] || null }) };
    await route.POST(request);
    await route.POST(request);
    expect(push.mock.calls).toEqual([[[7], "materiale"]]);
  });

  describe("Aiuto e attivazione delle push", () => {
    const React = require("react");
    const { render, screen, fireEvent, cleanup, waitFor, act } = require("@testing-library/react");
    const diagnostica = loadModule("app/lib/diagnosticaPush.ts", {});
    const AiutoNotifiche = loadModule("app/components/notifiche/AiutoNotifiche.tsx", {
      "../../lib/diagnosticaPush": diagnostica,
    }).default;
    const router = { replace: jest.fn(), push: jest.fn() };
    const session = { user: { role: "cliente" } };
    const Page = loadModule("app/notifiche/page.tsx", {
      "next-auth/react": { useSession: () => ({ status: "authenticated", data: session }) },
      "next/navigation": { useRouter: () => router },
      "../components/Navbar": { __esModule: true, default: () => null },
      "../components/Spinner": { FullPageSpinner: () => React.createElement("div", null, "Caricamento") },
      "../components/notifiche/AiutoNotifiche": { __esModule: true, default: AiutoNotifiche },
      "../lib/diagnosticaPush": diagnostica,
    }).default;
    let saved;
    let publicKey;

    beforeEach(() => {
      session.user.role = "cliente";
      saved = [
        [window, "isSecureContext"], [window, "matchMedia"], [window, "PushManager"], [window, "Notification"],
        [window, "fetch"], [navigator, "serviceWorker"], [navigator, "userAgent"], [navigator, "platform"], [navigator, "maxTouchPoints"],
      ].map(([object, key]) => [object, key, Object.getOwnPropertyDescriptor(object, key)]);
      publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "test-key";
      Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
      Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: false }) });
      Object.defineProperty(window, "PushManager", { configurable: true, value: function () {} });
      Object.defineProperty(window, "Notification", { configurable: true, value: { permission: "default", requestPermission: jest.fn().mockResolvedValue("granted") } });
      Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Mozilla/5.0 (Windows NT 10.0) Chrome/120" });
      Object.defineProperty(navigator, "platform", { configurable: true, value: "Win32" });
      Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 0 });
      const registration = { pushManager: {
        getSubscription: async () => ({ endpoint: "https://fcm.googleapis.com/test", toJSON: () => ({}) }),
      } };
      Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: {
        getRegistration: jest.fn().mockResolvedValue(undefined),
        register: jest.fn().mockResolvedValue(registration),
        ready: Promise.resolve(registration),
      } });
      window.fetch = jest.fn(async url => url === "/api/notifiche"
        ? { ok: true, json: async () => ({ notifiche: [] }) }
        : { ok: false, json: async () => ({ error: "Notifiche push non ancora configurate." }) });
    });

    describe("Notifiche staff per i test", () => {
      const sendNotification = jest.fn().mockResolvedValue({});
      const findMany = jest.fn().mockResolvedValue([{ id: 8, endpoint: "https://fcm.googleapis.com/test", p256dh: "key", auth: "auth" }]);
      const notifiche = loadModule("app/lib/notifiche.ts", {
        "./prisma": { prisma: { pushSubscription: { findMany, deleteMany: jest.fn() } } },
        "web-push": { setVapidDetails: jest.fn(), sendNotification },
      });
      const tx = {
        quiz: { findUniqueOrThrow: async () => ({ titolo: "Fisica" }) },
        client: { findUniqueOrThrow: async () => ({ nome: "Anna", cognome: "Test", nomeReferente: "Referente" }) },
        user: { findMany: jest.fn().mockResolvedValue([{ id: 10 }, { id: 11 }]) },
        notificaStaff: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
      };

      test.each([
        ["quiz_avviato", "Test iniziato", "Anna Test ha iniziato il test Fisica."],
        ["quiz_consegnato", "Test consegnato", "Anna Test ha consegnato il test Fisica."],
      ])("crea una notifica %s per ogni membro dello staff", async (tipo, titolo, messaggio) => {
        const result = await notifiche.creaNotificheStaffQuiz(tx, 4, 7, tipo);
        expect(tx.user.findMany).toHaveBeenLastCalledWith({
          where: { role: { name: { in: ["admin", "operatore"] } } }, select: { id: true },
        });
        expect(tx.notificaStaff.createMany).toHaveBeenLastCalledWith({
          data: [10, 11].map(userId => ({ userId, tipo, titolo, messaggio, link: "/quiz?quizId=4" })),
        });
        expect(result).toEqual({ userIds: [10, 11], messaggio });
      });

      test("la push staff contiene i dettagli e raggiunge solo utenti staff", async () => {
        const keys = ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
        const old = keys.map(key => process.env[key]);
        try {
          keys.forEach(key => { process.env[key] = "test"; });
          await notifiche.inviaPushStaff([10, 11], "Anna Test ha iniziato il test Fisica.");
          expect(findMany).toHaveBeenLastCalledWith({
            where: { userId: { in: [10, 11] }, user: { role: { name: { in: ["admin", "operatore"] } } } },
          });
          expect(JSON.parse(sendNotification.mock.calls.at(-1)[1]).body).toBe("Anna Test ha iniziato il test Fisica.");
        } finally {
          keys.forEach((key, index) => {
            if (old[index] === undefined) delete process.env[key];
            else process.env[key] = old[index];
          });
        }
      });

      test("un errore push viene registrato senza annullare la notifica salvata", async () => {
        const log = jest.spyOn(console, "error").mockImplementation(() => {});
        findMany.mockRejectedValueOnce(new Error("Database non disponibile"));
        await expect(notifiche.inviaPushStaffSenzaInterrompere({ userIds: [10], messaggio: "Test" })).resolves.toBeUndefined();
        expect(log).toHaveBeenCalledWith(expect.stringContaining("restano disponibili in piattaforma"), expect.any(Error));
        log.mockRestore();
      });

      test("la prima consegna crea la notifica nella transazione, senza rinotificare un tentativo esistente", async () => {
        let existing = null;
        const crea = jest.fn().mockResolvedValue({ userIds: [10], messaggio: "Consegnato" });
        const push = jest.fn().mockResolvedValue(undefined);
        const prisma = {
          quiz: { findUnique: async () => ({ domande: [{ tipo: "mcq", rispostaCorretta: "a" }], lezioni: [] }) },
          tentativoQuiz: { findUnique: async () => existing },
          $transaction: async fn => fn({ tentativoQuiz: { create: async ({ data }) => { existing = { id: 5, ...data }; return existing; } } }),
        };
        const route = loadModule("app/api/quiz/[id]/tentativo/route.ts", {
          "next/server": { NextResponse: response },
          "next-auth": { getServerSession: async () => ({ user: { role: "cliente", clienteId: 7 } }) },
          "../../../auth/[...nextauth]/authOptions": { authOptions: {} },
          "@prisma/client": { PrismaClient: function () { return prisma; } },
          "../../../../lib/quizAccess": { studentePuoAccedereQuiz: async () => true },
          "../../../../lib/statoQuiz": loadModule("app/lib/statoQuiz.ts", {}),
          "../../../../lib/quizMode": loadModule("app/lib/quizMode.ts", {}),
          "../../../../lib/notifiche": { creaNotificheStaffQuiz: crea, inviaPushStaffSenzaInterrompere: push },
        });
        const request = { json: async () => ({ risposte: { 0: "a" } }) };
        const params = { params: Promise.resolve({ id: "4" }) };
        expect((await route.POST(request, params)).status).toBe(201);
        expect(crea).toHaveBeenCalledWith(expect.anything(), 4, 7, "quiz_consegnato");
        expect((await route.POST(request, params)).status).toBe(409);
        expect(crea).toHaveBeenCalledTimes(1);
        expect(push).toHaveBeenCalledTimes(1);
      });

      test("un tentativo creato dallo staff non genera una notifica di consegna studente", async () => {
        const crea = jest.fn();
        const push = jest.fn();
        const prisma = {
          quiz: { findUnique: async () => ({ domande: [], lezioni: [] }) },
          tentativoQuiz: { findUnique: async () => null },
          $transaction: fn => fn({ tentativoQuiz: { create: async () => ({ id: 1 }) } }),
        };
        const route = loadModule("app/api/quiz/[id]/tentativo/route.ts", {
          "next/server": { NextResponse: response },
          "next-auth": { getServerSession: async () => ({ user: { role: "admin", clienteId: 7 } }) },
          "../../../auth/[...nextauth]/authOptions": { authOptions: {} },
          "@prisma/client": { PrismaClient: function () { return prisma; } },
          "../../../../lib/quizAccess": { studentePuoAccedereQuiz: async () => true },
          "../../../../lib/statoQuiz": loadModule("app/lib/statoQuiz.ts", {}),
          "../../../../lib/quizMode": loadModule("app/lib/quizMode.ts", {}),
          "../../../../lib/notifiche": { creaNotificheStaffQuiz: crea, inviaPushStaffSenzaInterrompere: push },
        });
        expect((await route.POST({ json: async () => ({ risposte: {} }) }, { params: Promise.resolve({ id: "4" }) })).status).toBe(201);
        expect(crea).not.toHaveBeenCalled();
        expect(push).not.toHaveBeenCalled();
      });
    });

    test("una sottoscrizione push cambia proprietario senza restare associata allo studente", async () => {
      let session = { user: { role: "operatore", id: "25" } };
      const upsert = jest.fn();
      const findMany = jest.fn().mockResolvedValue([]);
      const deleteMany = jest.fn();
      const route = loadModule("app/api/notifiche/push/route.ts", {
        "next/server": { NextResponse: response },
        "next-auth": { getServerSession: async () => session },
        "../../auth/[...nextauth]/authOptions": { authOptions: {} },
        "../../../lib/prisma": { prisma: { pushSubscription: { upsert, findMany, deleteMany } } },
        "../../../lib/destinatarioNotifiche": loadModule("app/lib/destinatarioNotifiche.ts", {}),
      });
      const keys = ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
      const old = keys.map(key => process.env[key]);
      try {
        keys.forEach(key => { process.env[key] = "test"; });
        const data = { endpoint: "https://fcm.googleapis.com/test", keys: { p256dh: "key", auth: "auth" } };
        expect((await route.POST({ json: async () => data })).status).toBe(200);
        expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
          update: { clienteId: null, userId: 25, p256dh: "key", auth: "auth" },
        }));
        await route.GET();
        expect(findMany).toHaveBeenCalledWith({ where: { clienteId: null, userId: 25 }, select: { endpoint: true } });
        session = { user: { role: "cliente", clienteId: 7 } };
        await route.POST({ json: async () => data });
        expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({
          update: { clienteId: 7, userId: null, p256dh: "key", auth: "auth" },
        }));
        await route.DELETE({ json: async () => ({ endpoint: data.endpoint }) });
        expect(deleteMany).toHaveBeenCalledWith({ where: { clienteId: 7, userId: null, endpoint: data.endpoint } });
      } finally {
        keys.forEach((key, index) => {
          if (old[index] === undefined) delete process.env[key];
          else process.env[key] = old[index];
        });
      }
    });

    afterEach(() => {
      cleanup();
      for (const [object, key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(object, key, descriptor);
        else delete object[key];
      }
      if (publicKey === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = publicKey;
      jest.restoreAllMocks();
    });

    test("spiega il permesso negato e permette di correggere il dispositivo rilevato", async () => {
      window.Notification.permission = "denied";
      render(React.createElement(Page));
      expect(await screen.findByText(/permesso per le notifiche è bloccato/i)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText("Dispositivo"), { target: { value: "android" } });
      fireEvent.change(screen.getByLabelText("Browser"), { target: { value: "brave" } });
      expect(screen.getByText(/In Brave apri Impostazioni/)).toBeInTheDocument();
      expect(screen.getByText(/Impostazioni Android → App → Brave/)).toBeInTheDocument();
    });

    test("rende la pagina notifiche disponibile anche allo staff", async () => {
      session.user.role = "operatore";
      render(React.createElement(Page));
      expect(await screen.findByRole("heading", { name: "Notifiche" })).toBeInTheDocument();
      expect(await screen.findByRole("button", { name: "Attiva su questo dispositivo" })).toBeInTheDocument();
    });

    test("suggerisce un'alternativa per DuckDuckGo su Windows", async () => {
      render(React.createElement(Page));
      fireEvent.click(await screen.findByRole("button", { name: "Hai bisogno di aiuto?" }));
      fireEvent.change(screen.getByLabelText("Browser"), { target: { value: "duckduckgo" } });
      expect(screen.getByText(/DuckDuckGo per Windows può non supportare le push/)).toBeInTheDocument();
    });

    test("spiega il requisito HTTPS senza proporre l'attivazione", async () => {
      Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
      render(React.createElement(Page));
      expect(await screen.findByText(/richiedono una connessione HTTPS/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Attiva su questo dispositivo" })).not.toBeInTheDocument();
    });

    test("su iPad richiede l'apertura dalla schermata Home", async () => {
      Object.defineProperty(navigator, "platform", { configurable: true, value: "MacIntel" });
      Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: 5 });
      render(React.createElement(Page));
      expect(await screen.findByText(/apri la piattaforma dalla schermata Home/)).toBeInTheDocument();
      expect(screen.getByText(/iOS\/iPadOS 16.4/)).toBeInTheDocument();
    });

    test("spiega quando il browser non supporta le push", async () => {
      delete window.PushManager;
      render(React.createElement(Page));
      expect(await screen.findByText(/push non sono disponibili/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Attiva su questo dispositivo" })).not.toBeInTheDocument();
    });

    test("mostra l'errore quando la configurazione sul server manca", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      render(React.createElement(Page));
      fireEvent.click(await screen.findByRole("button", { name: "Attiva su questo dispositivo" }));
      expect(await screen.findByText("Notifiche push non ancora configurate.")).toBeInTheDocument();
    });

    test("aspetta un service worker attivo prima di iscriversi alle push", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      let attiva;
      const ready = new Promise(resolve => { attiva = resolve; });
      const getSubscription = jest.fn().mockResolvedValue({ endpoint: "https://fcm.googleapis.com/test", toJSON: () => ({}) });
      const registration = { pushManager: { getSubscription } };
      navigator.serviceWorker.register.mockResolvedValue(registration);
      navigator.serviceWorker.ready = ready;
      render(React.createElement(Page));
      fireEvent.click(await screen.findByRole("button", { name: "Attiva su questo dispositivo" }));
      await waitFor(() => expect(navigator.serviceWorker.register).toHaveBeenCalledWith("/sw.js"));
      expect(getSubscription).not.toHaveBeenCalled();
      await act(async () => { attiva(registration); await ready; });
      expect(await screen.findByText("Notifiche push non ancora configurate.")).toBeInTheDocument();
      expect(getSubscription).toHaveBeenCalledTimes(1);
    });

    test("non attribuisce con certezza al permesso un errore generico del browser", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      navigator.serviceWorker.register.mockRejectedValue(new DOMException("Non consentito", "NotAllowedError"));
      render(React.createElement(Page));
      fireEvent.click(await screen.findByRole("button", { name: "Attiva su questo dispositivo" }));
      expect(await screen.findByText(/Il browser non ha consentito l'attivazione/)).toBeInTheDocument();
    });

    test.each([
      ["Fisica", [{ lezione: { id: 2, titolo: "Lezione", materia: "Fisica" } }]],
      ["Senza lezione collegata", []],
    ])("il collegamento alla notifica apre il test nel gruppo %s", async (_gruppo, lezioni) => {
      const Editor = loadModule("app/components/quiz/QuizEditor.tsx", {
        "./QuizPlayer": { __esModule: true, default: () => null },
        "./useQuizNavigation": loadModule("app/components/quiz/useQuizNavigation.ts", {}),
        "./AssegnaQuizModal": { __esModule: true, default: () => null },
        "./StatiStudenti": { __esModule: true, default: () => React.createElement("div", null, "Stati studenti aperti") },
        "../Spinner": { __esModule: true, default: () => null },
        "./inlineMath": { renderInlineMathHtml: value => value },
      }).default;
      window.fetch = jest.fn(async url => ({
        ok: true,
        json: async () => url === "/api/quiz"
          ? [{ id: 4, titolo: "Test di prova", domande: [], lezioni, _count: { tentativi: 0 } }]
          : [],
      }));
      render(React.createElement(Editor, { lezioni: [], initialQuizId: 4 }));
      expect(await screen.findByText("Test di prova")).toBeInTheDocument();
      expect(await screen.findByText("Stati studenti aperti")).toBeInTheDocument();
    });
  });
});

const fs = require("fs");
const path = require("path");
const ts = require("typescript");

function loadModule(relativePath, dependencies) {
  const filename = path.join(__dirname, "..", relativePath);
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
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
    assegnazioneLezione: { findFirst: jest.fn() },
  };
  const access = loadModule("app/lib/quizAccess.ts", { "./prisma": { prisma: db } });

  beforeEach(() => {
    db.config.findUnique.mockReset();
    db.assegnazioneQuiz.findUnique.mockReset();
    db.assegnazioneLezione.findFirst.mockReset();
  });

  test("prima dell'attivazione conserva l'accesso tramite lezione", async () => {
    db.config.findUnique.mockResolvedValue(null);
    db.assegnazioneLezione.findFirst.mockResolvedValue({ id: 1 });
    expect(await access.studentePuoAccedereQuiz(4, 8)).toBe(true);
    expect(db.assegnazioneLezione.findFirst).toHaveBeenCalledWith({
      where: { clienteId: 8, lezione: { quizzes: { some: { quizId: 4 } } } }, select: { id: true },
    });
    expect(db.assegnazioneQuiz.findUnique).not.toHaveBeenCalled();
  });

  test("dopo l'attivazione richiede l'assegnazione manuale", async () => {
    db.config.findUnique.mockResolvedValue({ value: "attiva" });
    db.assegnazioneQuiz.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ quizId: 4 });
    expect(await access.studentePuoAccedereQuiz(4, 8)).toBe(false);
    expect(await access.studentePuoAccedereQuiz(4, 8)).toBe(true);
    expect(db.assegnazioneLezione.findFirst).not.toHaveBeenCalled();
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
      expect(push.mock.calls.map(call => call[0])).toEqual([[2], []]);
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
    };
    const route = loadModule("app/api/notifiche/route.ts", {
      "next/server": { NextResponse: response },
      "next-auth": { getServerSession: async () => session },
      "../auth/[...nextauth]/authOptions": { authOptions: {} },
      "../../lib/prisma": { prisma: db },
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
    expect(push.mock.calls.map(call => call[0])).toEqual([[1, 2], [3]]);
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

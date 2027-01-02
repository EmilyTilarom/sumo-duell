import { describe, expect, it } from "vitest";
import { createHub } from "../src/limonaia/hub.js";
import { createSync } from "../src/limonaia/sync.js";

function memoryStorage() {
  const data = {};
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; }, removeItem: (key) => { delete data[key]; } };
}

// Limonaia im Kleinen: ein Spielstand, der nur mit der richtigen Vorgänger-Version ersetzt wird.
function fakeCloud() {
  let save = { version: null, data: null, savedAt: null };
  let count = 0;
  return {
    online: true,
    get data() { return save.data; },
    isConnected: () => true,
    async loadGame() { return this.online ? save : null; },
    async saveGame(data, base) {
      if (!this.online) return { status: "unavailable" };
      if (base !== save.version) return { status: "conflict", current: save };
      save = { version: `v${(count += 1)}`, data, savedAt: count };
      return { status: "saved", version: save.version, savedAt: count };
    },
  };
}

function device(cloud, game = "neu") {
  const d = { game };
  d.sync = createSync({
    client: cloud,
    storage: memoryStorage(),
    read: () => d.game,
    write: (text) => { d.game = text; },
    canRead: (text) => text !== "zukunft",
    isFresh: (text) => text === "neu",
  });
  d.play = (text) => { d.game = text; return d.sync.push(); };
  return d;
}

describe("Spielstand abgleichen", () => {
  it("lädt den ersten Stand hoch, ein neues Gerät übernimmt ihn", async () => {
    const cloud = fakeCloud();
    const a = device(cloud, "a1");
    await a.sync.pull();
    expect(cloud.data).toBe("a1");
    const b = device(cloud);
    await b.sync.pull();
    expect(b.game).toBe("a1");
    await b.play("b2");
    await a.sync.pull();
    expect(a.game).toBe("b2");
    expect(a.sync.status).toBe("saved");
  });

  it("fragt, wenn auf beiden Geräten gespielt wurde, und überschreibt vorher nichts", async () => {
    const cloud = fakeCloud();
    const a = device(cloud, "a1");
    await a.sync.pull();
    const b = device(cloud, "b1");
    await b.sync.pull();
    expect(b.sync.conflict.data).toBe("a1");
    await b.play("b2");
    expect([a.game, b.game, cloud.data]).toEqual(["a1", "b2", "a1"]);
    await b.sync.resolve(false);
    expect([cloud.data, b.sync.conflict]).toEqual(["b2", null]);
    await a.play("a2");
    expect(a.sync.conflict.data).toBe("b2");
    await a.sync.resolve(true);
    expect([a.game, cloud.data]).toEqual(["b2", "b2"]);
  });

  it("holt nach, was ohne Verbindung gespielt wurde", async () => {
    const cloud = fakeCloud();
    const a = device(cloud, "a1");
    await a.sync.pull();
    cloud.online = false;
    await a.play("a2");
    expect([a.sync.status, cloud.data]).toEqual(["offline", "a1"]);
    cloud.online = true;
    await a.play("a3");
    expect([a.sync.status, cloud.data]).toEqual(["saved", "a3"]);
  });

  it("rührt einen Stand aus einer neueren Version nicht an", async () => {
    const cloud = fakeCloud();
    await cloud.saveGame("zukunft", null);
    const a = device(cloud, "a1");
    await a.sync.pull();
    await a.play("a2");
    expect([a.sync.status, a.game, cloud.data]).toEqual(["unreadable", "a2", "zukunft"]);
  });

  it("nimmt nach neuem Verbinden nichts als abgeglichen an", async () => {
    const a = device(fakeCloud(), "a1");
    await a.sync.pull();
    const other = fakeCloud();
    await other.saveGame("fremd", null);
    const b = createSync({ client: other, storage: memoryStorage(), read: () => "a1", write: () => { throw new Error("überschrieben"); }, canRead: () => true, isFresh: () => false });
    b.reset();
    await b.pull();
    expect(b.conflict.data).toBe("fremd");
  });
});

describe("Erfolge melden", () => {
  it("meldet jeden nur einmal und einen gescheiterten beim nächsten Besuch wieder", async () => {
    const calls = [];
    const storage = memoryStorage();
    const client = { isConnected: () => true, flush: async () => {}, unlock: async (id) => { calls.push(id); return id === "b" ? null : {}; } };
    const hub = createHub(client, storage);
    hub.report(["a", "b"]);
    await hub.report(["a", "b", "c"]);
    expect(calls).toEqual(["a", "b", "c"]);
    await createHub(client, storage).report(["a", "b", "c"]);
    expect(calls).toEqual(["a", "b", "c", "b"]);
  });

  it("tut ohne Verbindung nichts und wirft nicht", async () => {
    const hub = createHub(null, memoryStorage());
    expect([hub.available, hub.connected(), hub.arrive(), hub.ownedItems()]).toEqual([false, false, null, []]);
    await hub.report(["a"]);
    expect(await hub.items()).toBeNull();
  });
});

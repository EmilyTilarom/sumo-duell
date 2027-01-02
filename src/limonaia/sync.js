// Hält den Spielstand auf dem Gerät und in Limonaia gleich. Ein neuerer Stand wird nie still überschrieben:
// Wurde auf zwei Geräten getrennt gespielt, bleibt beides stehen, bis der Spieler sich entscheidet.
const SYNC_KEY = "sumoDuell.limonaia.sync";

// read() liefert den Stand als Text, write(text) übernimmt einen, canRead(text) prüft ihn vorher.
// isFresh(text): Auf diesem Gerät wurde noch nichts gespielt.
export function createSync({ client, storage, read, write, canRead, isFresh, onChange = () => {} }) {
  let chain = Promise.resolve();
  let conflict = null;
  let pulled = false;
  let status = "idle";

  // Zuletzt abgeglichen: Version in Limonaia und der Text dazu.
  const last = () => {
    try {
      return JSON.parse(storage.getItem(SYNC_KEY)) ?? {};
    } catch {
      return {};
    }
  };
  const remember = (version, data) => {
    storage.setItem(SYNC_KEY, JSON.stringify({ version, data }));
    status = "saved";
  };

  function take(remote) {
    write(remote.data);
    // read() statt remote.data: Beim Übernehmen kann der Text bereinigt worden sein.
    remember(remote.version, read());
  }

  async function upload(base) {
    const data = read();
    const result = await client.saveGame(data, base);
    if (result.status === "saved") remember(result.version, data);
    else if (result.status === "conflict") await settle(result.current);
    else status = "offline";
  }

  async function settle(remote) {
    const local = read();
    const { version, data } = last();
    if (remote.version === null) return upload(null);
    // Zum Beispiel von einer neueren Version des Spiels gespeichert: auf keinen Fall überschreiben.
    if (!canRead(remote.data)) {
      status = "unreadable";
      return;
    }
    if (remote.data === local) return remember(remote.version, local);
    if (remote.version === version) {
      if (data !== local) return upload(version);
      status = "saved";
      return;
    }
    if (isFresh(local) || data === local) return take(remote);
    conflict = remote;
    status = "conflict";
  }

  async function run() {
    if (!client.isConnected() || conflict || status === "unreadable") return;
    if (pulled) {
      if (last().data !== read()) await upload(last().version ?? null);
      return;
    }
    const remote = await client.loadGame();
    if (!remote) {
      status = "offline";
      return;
    }
    pulled = true;
    await settle(remote);
  }

  const queue = (task) => {
    chain = chain.then(task).catch(() => {
      status = "offline";
    }).then(onChange);
    return chain;
  };

  return {
    get conflict() {
      return conflict;
    },
    get status() {
      return status;
    },
    // Nach jeder Änderung: lädt hoch, was neu ist.
    push: () => queue(run),
    // Beim Laden und bei der Rückkehr zur Seite: sieht zuerst nach, was andere Geräte gespeichert haben.
    pull: () =>
      queue(() => {
        pulled = false;
        return run();
      }),
    // Neu verbunden, vielleicht mit einem anderen Konto: nichts als abgeglichen annehmen.
    reset: () => storage.removeItem(SYNC_KEY),
    resolve: (useRemote) =>
      queue(async () => {
        if (!conflict) return;
        const remote = conflict;
        conflict = null;
        if (useRemote) take(remote);
        else await upload(remote.version);
      }),
  };
}

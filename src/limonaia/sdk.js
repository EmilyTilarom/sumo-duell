// Aus EmilyTilarom/limonaia, sdk/limonaia.ts (Stand fa39f60), Typen mit esbuild entfernt. Nicht hier ändern, sondern dort, und neu kopieren.
const MAX_QUEUE = 50;
const TICK_SECONDS = 15;
const REPORT_MINUTES = 5;
const IDLE_MS = 3 * 6e4;
const INPUTS = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel"];
function gamepadInUse() {
  try {
    return navigator.getGamepads().some(
      (pad) => pad !== null && (pad.buttons.some((b) => b.pressed) || pad.axes.some((a) => Math.abs(a) > 0.5))
    );
  } catch {
    return false;
  }
}
export function createLimonaia(opts) {
  const storage = opts.storage ?? localStorage;
  const session = opts.session ?? sessionStorage;
  const doFetch = opts.fetch ?? fetch.bind(globalThis);
  const loc = opts.location ?? location;
  const hist = opts.history ?? history;
  const randomId = opts.randomId ?? (() => crypto.randomUUID());
  const tokenKey = `limonaia.${opts.app}.token`;
  const queueKey = `limonaia.${opts.app}.queue`;
  const stateKey = `limonaia.${opts.app}.state`;
  const itemsKey = `limonaia.${opts.app}.items`;
  const playedKey = `limonaia.${opts.app}.played`;
  const readQueue = () => {
    try {
      const q = JSON.parse(storage.getItem(queueKey) ?? "[]");
      return Array.isArray(q) ? q : [];
    } catch {
      return [];
    }
  };
  const writeQueue = (q) => storage.setItem(queueKey, JSON.stringify(q.slice(-MAX_QUEUE)));
  async function send(e) {
    const token = storage.getItem(tokenKey);
    if (!token) return { status: 401, result: null };
    const res = await doFetch(new URL("/api/apps/events", opts.hub).href, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(
        e.type === "playtime" ? { type: "playtime", minutes: e.minutes, eventId: e.eventId } : e.type === "stat.increment" ? { type: "stat.increment", stat: e.stat, by: e.by, eventId: e.eventId } : { type: "achievement.unlock", achievement: e.achievement, eventId: e.eventId }
      )
    });
    if (res.status === 401) storage.removeItem(tokenKey);
    return { status: res.status, result: res.ok ? await res.json() : null };
  }
  return {
    /** Sends the player to the hub to allow this app. */
    connect() {
      const state = randomId();
      session.setItem(stateKey, state);
      const url = new URL("/connect", opts.hub);
      url.search = new URLSearchParams({
        app: opts.app,
        redirect_uri: opts.redirectUri,
        state
      }).toString();
      loc.assign(url.href);
    },
    /**
     * Call once on page load. Stores the token if the hub just sent the player back.
     * A game opened from the hub's library carries `#limonaia=launch`: if it isn't connected
     * yet, this starts connecting by itself (returns 'launching'; the hub only asks the player
     * the first time). The marker is always removed from the address.
     * 'bought' and 'cancelled' follow a buy(); ask items() what the player owns.
     */
    handleRedirect() {
      const params = new URLSearchParams(loc.hash.slice(1));
      const back = params.get("limonaia");
      if (back === "bought" || back === "cancelled") {
        hist.replaceState(null, "", loc.pathname + loc.search);
        return back;
      }
      if (params.get("limonaia") === "launch") {
        hist.replaceState(null, "", loc.pathname + loc.search);
        if (this.isConnected()) return null;
        this.connect();
        return "launching";
      }
      const state = params.get("state");
      if (!state || !params.has("token") && !params.has("error")) return null;
      const expected = session.getItem(stateKey);
      session.removeItem(stateKey);
      hist.replaceState(null, "", loc.pathname + loc.search);
      if (state !== expected) return null;
      const token = params.get("token");
      if (!token) return "denied";
      storage.setItem(tokenKey, token);
      storage.removeItem(playedKey);
      storage.removeItem(itemsKey);
      return "connected";
    },
    isConnected() {
      return storage.getItem(tokenKey) !== null;
    },
    /**
     * The player's token, for apps with their own server: send it to your server, which
     * passes it to the hub with signed events (sdk/server.ts). Null if not connected.
     */
    getToken() {
      return storage.getItem(tokenKey);
    },
    /** Forgets the token on this device (the player can also disconnect in the hub). */
    forget() {
      storage.removeItem(tokenKey);
      storage.removeItem(itemsKey);
    },
    /** What the game sells for points and what the player owns; null if not reachable now. */
    async items() {
      const token = storage.getItem(tokenKey);
      if (!token) return null;
      try {
        const res = await doFetch(new URL("/api/apps/items", opts.hub).href, {
          headers: { authorization: `Bearer ${token}` }
        });
        if (res.status === 401) this.forget();
        if (!res.ok) return null;
        const items = await res.json();
        storage.setItem(itemsKey, JSON.stringify(items.filter((i) => i.owned).map((i) => i.key)));
        return items;
      } catch {
        return null;
      }
    },
    /** Keys of the items the player owned at the last items() call; works offline. */
    ownedItems() {
      try {
        const keys = JSON.parse(storage.getItem(itemsKey) ?? "[]");
        return Array.isArray(keys) ? keys : [];
      } catch {
        return [];
      }
    },
    /**
     * The player's game as saved in the hub, from any device. Null if not reachable now, which is
     * not the same as "nothing saved yet" (then `version` and `data` are null).
     */
    async loadGame() {
      const token = storage.getItem(tokenKey);
      if (!token) return null;
      try {
        const res = await doFetch(new URL("/api/apps/save", opts.hub).href, {
          headers: { authorization: `Bearer ${token}` }
        });
        if (res.status === 401) this.forget();
        return res.ok ? await res.json() : null;
      } catch {
        return null;
      }
    },
    /**
     * Saves the game in the hub: `data` is any text up to 256 KiB, e.g. JSON. `base` is the
     * version this device continued from (of the last loadGame() or saveGame()), null if none.
     * If another device saved in between, nothing is overwritten and the answer is 'conflict'.
     * To keep this device's save after asking the player, call it again with
     * `base = current.version`. Always save on the device too; this never throws.
     */
    async saveGame(data, base) {
      const token = storage.getItem(tokenKey);
      if (!token) return { status: "unavailable" };
      try {
        const res = await doFetch(new URL("/api/apps/save", opts.hub).href, {
          method: "PUT",
          headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: JSON.stringify({ base, data })
        });
        if (res.status === 401) this.forget();
        if (res.status === 413) return { status: "too_large" };
        if (res.status === 409)
          return {
            status: "conflict",
            current: (await res.json()).current
          };
        if (!res.ok) return { status: "unavailable" };
        const saved = await res.json();
        return { status: "saved", version: saved.version, savedAt: saved.savedAt };
      } catch {
        return { status: "unavailable" };
      }
    },
    /**
     * Sends the player to the hub, where they see the price and decide. The page is left, so
     * save the game first. They come back to `redirectUri`; see handleRedirect().
     */
    buy(key) {
      const url = new URL("/buy", opts.hub);
      url.search = new URLSearchParams({
        app: opts.app,
        item: key,
        redirect_uri: opts.redirectUri
      }).toString();
      loc.assign(url.href);
    },
    /**
     * Reports an achievement. Queued first, so a failed send is retried by `flush()` later
     * with the same eventId (the hub counts each eventId once). Returns null if not sent now.
     */
    async unlock(achievement) {
      return this.enqueue({ type: "achievement.unlock", achievement, eventId: randomId() });
    },
    /**
     * Counts something that happened (e.g. "days-logged" once a day). The hub unlocks
     * counter achievements by itself when the count reaches their threshold. `by`: 1–100.
     * Pass a fixed `eventId` (8–100 of a–z, A–Z, 0–9, - and _) to count something once per
     * player, e.g. `day-2026-12-11` for "logged a day"; sending it again is a no-op.
     */
    async increment(stat, by = 1, opts2 = {}) {
      return this.enqueue({
        type: "stat.increment",
        stat,
        by,
        eventId: opts2.eventId ?? randomId()
      });
    },
    /**
     * Measures time played and reports it, so the player gets trading cards of this game. Only
     * counts while connected, with the page visible and some input in the last 3 minutes. Call
     * once on page load. `onCards` is called when the player got new cards: tell them to open
     * them in Limonaia. Returns a function that stops measuring.
     */
    trackPlaytime(onCards) {
      const page = opts.page ?? document;
      let lastInput = Date.now();
      let sending = false;
      const onInput = () => {
        lastInput = Date.now();
      };
      for (const type of INPUTS) page.addEventListener(type, onInput, { passive: true });
      const tick = async () => {
        const stored = storage.getItem(playedKey);
        if (stored === "done") return stop();
        if (sending || !this.isConnected()) return;
        if (gamepadInUse()) onInput();
        if (page.visibilityState !== "visible" || Date.now() - lastInput > IDLE_MS) return;
        const seconds = (Number(stored) || 0) + TICK_SECONDS;
        storage.setItem(playedKey, String(seconds));
        if (seconds < REPORT_MINUTES * 60) return;
        sending = true;
        try {
          const minutes = Math.min(60, Math.floor(seconds / 60));
          const { status, result } = await send({
            type: "playtime",
            minutes,
            eventId: randomId()
          });
          if (!result && (status === 401 || status === 429 || status >= 500)) return;
          storage.setItem(playedKey, result?.finished ? "done" : String(seconds - minutes * 60));
          if (result?.newCards) onCards?.(result.newCards);
        } catch {
        } finally {
          sending = false;
        }
      };
      const timer = setInterval(() => void tick(), TICK_SECONDS * 1e3);
      const stop = () => {
        clearInterval(timer);
        for (const type of INPUTS) page.removeEventListener(type, onInput);
      };
      return stop;
    },
    async enqueue(event) {
      writeQueue([...readQueue(), event]);
      const results = await this.flush();
      return results.get(event.eventId) ?? null;
    },
    /** Sends queued events. Call on start, e.g. after handleRedirect(). */
    async flush() {
      const results = /* @__PURE__ */ new Map();
      if (!this.isConnected()) return results;
      const keep = [];
      for (const e of readQueue()) {
        try {
          const { status, result } = await send(e);
          if (result) results.set(e.eventId, result);
          else if (status === 401 || status === 429 || status >= 500) keep.push(e);
        } catch {
          keep.push(e);
        }
      }
      writeQueue(keep);
      return results;
    }
  };
}

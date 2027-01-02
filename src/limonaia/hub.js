// Freiwillige Verbindung zu Limonaia: meldet Erfolge und Spielzeit, hält den Spielstand auf allen Geräten gleich
// und fragt nach gekauften Skins. Ohne Verbindung wird nichts gesendet und das Spiel läuft genauso.
import { createLimonaia } from "./sdk.js";

// SITE muss genau so in Limonaia eingetragen sein. Zum Testen mit einem lokalen Limonaia lassen sich beide überschreiben.
const SITE = import.meta.env.VITE_LIMONAIA_SITE ?? "https://sumo-duell.moralitylime.workers.dev/";
export const HUB_URL = import.meta.env.VITE_LIMONAIA_HUB ?? "https://limonaia.moralitylime.workers.dev";
const SENT_KEY = "sumoDuell.limonaia.sent";

function openClient() {
  try {
    if (location.origin + location.pathname !== SITE || window.top !== window.self) return null;
    return createLimonaia({ hub: HUB_URL, app: "sumo-duell", redirectUri: SITE });
  } catch {
    return null;
  }
}

export function createHub(client = openClient(), storage = window.localStorage) {
  const safe = (run, otherwise) => {
    try {
      return client ? run() : otherwise;
    } catch {
      return otherwise;
    }
  };
  // Was Limonaia bestätigt hat. Alles andere wird beim nächsten Besuch erneut gemeldet.
  const sent = () => {
    try {
      const ids = JSON.parse(storage.getItem(SENT_KEY));
      return Array.isArray(ids) ? ids : [];
    } catch {
      return [];
    }
  };
  let tried = new Set();
  let chain = Promise.resolve();

  return {
    available: Boolean(client),
    client,
    connected: () => safe(() => client.isConnected(), false),
    connect: () => safe(() => client.connect()),
    disconnect: () => safe(() => client.forget()),
    buy: (key) => safe(() => client.buy(key)),
    items: () => safe(() => client.items(), Promise.resolve(null)),
    ownedItems: () => safe(() => client.ownedItems(), []),
    trackPlaytime: (onCards) => safe(() => client.trackPlaytime(onCards)),
    // Einmal beim Laden: "connected", "denied", "launching" (Seite wird verlassen), "bought", "cancelled" oder null.
    arrive: () =>
      safe(() => {
        const result = client.handleRedirect();
        // Es kann ein anderes Konto sein, also alles noch einmal melden.
        if (result === "connected") {
          storage.removeItem(SENT_KEY);
          tried = new Set();
        }
        return result;
      }, null),
    // Nacheinander, denn zwei gleichzeitige Meldungen würden sich die Warteschlange überschreiben.
    report: (ids) =>
      safe(() => {
        chain = chain
          .then(async () => {
            await client.flush();
            for (const id of ids) {
              if (!client.isConnected()) return;
              if (tried.has(id) || sent().includes(id)) continue;
              tried.add(id);
              if (await client.unlock(id)) storage.setItem(SENT_KEY, JSON.stringify([...sent(), id]));
            }
          })
          .catch(() => {});
        return chain;
      }, Promise.resolve()),
  };
}

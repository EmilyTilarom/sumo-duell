// Fortschritt von der alten Adresse (umzug/index.html). Er kommt im #-Teil der Adresse an, den der Browser nie an einen Server schickt.
const MOVE_KEY = "sumoDuell.umzug";

function read(storage) {
  try {
    return JSON.parse(storage.getItem(MOVE_KEY)) ?? {};
  } catch {
    return {};
  }
}

// Nimmt den Stand aus der Adresse und merkt ihn sich, bis er übernommen oder abgelehnt ist. Andere Angaben im # bleiben stehen.
export function receiveMove(storage, loc = location, hist = history) {
  const hash = new URLSearchParams(loc.hash.slice(1));
  const text = hash.get("umzug");
  if (text === null) return;
  hash.delete("umzug");
  const rest = String(hash);
  hist.replaceState(null, "", loc.pathname + loc.search + (rest ? `#${rest}` : ""));
  // Die alte Adresse schickt bei jedem Besuch denselben Stand mit. Gefragt wird nur einmal.
  if (read(storage).text === text) return;
  storage.setItem(MOVE_KEY, JSON.stringify({ text, open: true }));
}

export function pendingMove(storage) {
  const { text, open } = read(storage);
  return open ? text : null;
}

export function finishMove(storage) {
  storage.setItem(MOVE_KEY, JSON.stringify({ text: read(storage).text, open: false }));
}

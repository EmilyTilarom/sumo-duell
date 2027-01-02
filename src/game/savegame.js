// Der ganze Spielstand als ein Text, damit er auf ein anderes Gerät umziehen kann.
import { loadStats, saveStats } from "./achievements.js";
import { loadProgress, saveProgress } from "./campaign.js";
import { loadShop, saveShop } from "./skins.js";

const VERSION = 1;

function slot() {
  const data = {};
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
}

export function packSave({ progress, shop, stats }) {
  const { coins, owned, equipped } = shop;
  return JSON.stringify({ v: VERSION, progress, shop: { coins, owned, equipped }, stats });
}

// Läuft durch dieselben Prüfungen wie ein Stand vom Gerät. null, wenn der Text kein Stand dieser Version ist.
export function unpackSave(text) {
  let saved;
  try {
    saved = JSON.parse(text);
  } catch {
    return null;
  }
  if (saved?.v !== VERSION) return null;
  const storage = slot();
  saveProgress(storage, saved.progress);
  saveShop(storage, saved.shop ?? {});
  saveStats(storage, saved.stats);
  return { progress: loadProgress(storage), shop: loadShop(storage), stats: loadStats(storage) };
}

const EMPTY_SAVE = (() => {
  const storage = slot();
  return packSave({ progress: loadProgress(storage), shop: loadShop(storage), stats: loadStats(storage) });
})();

export function isFreshSave(text) {
  return text === EMPTY_SAVE;
}

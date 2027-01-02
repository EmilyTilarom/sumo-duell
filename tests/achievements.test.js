import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS, loadStats, recordMatch, saveStats, unlockedIds } from "../src/game/achievements.js";
import { isFreshSave, packSave, unpackSave } from "../src/game/savegame.js";
import { createShop, isOwned, buySkin, canBuy } from "../src/game/skins.js";

function memoryStorage(data = {}) {
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
}
const stats = () => loadStats(memoryStorage());
const state = (changes = {}) => ({ progress: { beaten: 0 }, shop: createShop(), stats: stats(), ...changes });
const match = (changes) => ({ mode: "campaign", humans: 1, level: 11, winner: 0, scores: [2, 1], wrestlers: 2, firstRound: 0, ...changes });

describe("Erfolge", () => {
  // Diese Schlüssel sind in Limonaia eingetragen. Ändern würde sie dort verwaisen lassen.
  it("die Schlüssel bleiben gleich", () => {
    expect(ACHIEVEMENTS.map((a) => a.id)).toEqual([
      "first-win", "chapter-1", "chapter-2", "chapter-3", "chapter-4", "chapter-5", "campaign-complete",
      "flawless", "comeback", "crowd-win", "new-skin", "wins-100",
    ]);
  });

  it("ein neuer Spieler hat keine, ein alter Fortschritt zählt sofort", () => {
    expect(unlockedIds(state())).toEqual([]);
    expect(unlockedIds(state({ progress: { beaten: 20 } }))).toEqual(["first-win", "chapter-1", "chapter-2"]);
  });

  it("zählt Siege, auch ohne Rundenverlust und nach verlorener erster Runde", () => {
    expect(recordMatch(stats(), match({ scores: [2, 0] }))).toMatchObject({ wins: 1, flawless: 1, comebacks: 0 });
    expect(recordMatch(stats(), match({ scores: [2, 0], level: 10 })).flawless).toBe(0);
    expect(recordMatch(stats(), match({ firstRound: 1 }))).toMatchObject({ wins: 1, flawless: 0, comebacks: 1 });
  });

  it("zählt den Sieg mit 4 Ringern nur allein gegen die KI", () => {
    const crowd = match({ mode: "group", wrestlers: 4, scores: [2, 1, 0, 0] });
    expect(recordMatch(stats(), crowd)).toMatchObject({ wins: 1, crowdWins: 1, comebacks: 0 });
    expect(recordMatch(stats(), { ...crowd, wrestlers: 3 }).crowdWins).toBe(0);
    expect(recordMatch(stats(), { ...crowd, humans: 2 })).toEqual(stats());
  });

  it("Niederlagen und Spiele zu zweit ändern nichts", () => {
    expect(recordMatch(stats(), match({ winner: 1 }))).toEqual(stats());
    expect(recordMatch(stats(), match({ mode: "versus", humans: 2 }))).toEqual(stats());
  });

  it("übersteht kaputten Speicher", () => {
    const storage = memoryStorage();
    saveStats(storage, { ...stats(), wins: 7 });
    expect(loadStats(storage).wins).toBe(7);
    expect(loadStats(memoryStorage({ "sumoDuell.stats": "{" }))).toEqual(stats());
    expect(loadStats(memoryStorage({ "sumoDuell.stats": '{"wins":-3}' }))).toEqual(stats());
  });
});

describe("Spielstand als Text", () => {
  it("kommt unverändert zurück, ohne die Käufe aus Limonaia", () => {
    const saved = state({ progress: { beaten: 12 }, shop: { ...createShop(), coins: 90, owned: ["apple"], hubItems: ["lime-sumo"] } });
    const back = unpackSave(packSave(saved));
    expect(back.progress).toEqual({ beaten: 12 });
    expect(back.shop).toEqual({ coins: 90, owned: ["apple"], equipped: ["classic-red", "classic-blue"] });
    expect(packSave(back)).toBe(packSave(saved));
  });

  it("nimmt nur die eigene Version und prüft die Werte", () => {
    for (const text of ["", "{", "null", '{"v":2}']) expect(unpackSave(text)).toBeNull();
    expect(unpackSave('{"v":1,"progress":{"beaten":999},"shop":{"coins":-5}}')).toMatchObject({ progress: { beaten: 0 }, shop: { coins: 0 } });
  });

  it("erkennt einen Stand, mit dem noch nicht gespielt wurde", () => {
    expect(isFreshSave(packSave(state()))).toBe(true);
    expect(isFreshSave(packSave(state({ progress: { beaten: 1 } })))).toBe(false);
  });
});

describe("Skin aus Limonaia", () => {
  it("gehört nur, wer ihn dort gekauft hat, und ist nicht für Münzen zu haben", () => {
    const shop = { ...createShop(), coins: 9999 };
    expect(isOwned(shop, { beaten: 60 }, "lime")).toBe(false);
    expect(canBuy(shop, { beaten: 60 }, "lime")).toBe(false);
    expect(buySkin(shop, { beaten: 60 }, "lime")).toBe(shop);
    expect(isOwned({ ...shop, hubItems: ["lime-sumo"] }, { beaten: 0 }, "lime")).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { CHAPTERS, CHAPTER_SIZE, CLASSIC_LEVELS, LEVELS, chapterOf, isUnlocked, levelSetup, loadProgress, recordWin, saveProgress } from "../src/game/campaign.js";

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; }, data };
}

describe("Level", () => {
  it("es gibt 60 Level mit eigenen Gegnern", () => {
    const names = LEVELS.flatMap((l) => (l.partner ? [l.name, l.partner.name] : [l.name]));
    expect(LEVELS).toHaveLength(60);
    expect(new Set(names).size).toBe(names.length);
    expect(LEVELS.map((l) => l.level)).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
  });

  it("jedes Kapitel hat zehn Level", () => {
    expect(LEVELS).toHaveLength(CHAPTERS.length * CHAPTER_SIZE);
    expect([1, 10, 11, 60].map(chapterOf)).toEqual([0, 0, 1, 5]);
  });

  it("die Aufstellung stellt den Spieler allein gegen einen oder zwei Gegner", () => {
    expect(levelSetup(LEVELS[0])).toEqual({ masses: [1, LEVELS[0].mass], teams: [0, 1], arena: undefined });
    const duo = LEVELS.find((l) => l.partner);
    expect(levelSetup(duo)).toMatchObject({ masses: [1, duo.mass, duo.mass], teams: [0, 1, 1] });
  });

  it("in den ersten zehn Leveln werden Reaktion und Fehlerquote immer besser", () => {
    for (let i = 1; i < CLASSIC_LEVELS; i += 1) {
      expect(LEVELS[i].reaction).toBeLessThan(LEVELS[i - 1].reaction);
      expect(LEVELS[i].errorRate).toBeLessThan(LEVELS[i - 1].errorRate);
    }
    expect(LEVELS[9].mass).toBeGreaterThan(LEVELS[0].mass);
  });
});

describe("Fortschritt", () => {
  it("am Anfang ist nur Level 1 frei", () => {
    const progress = { beaten: 0 };
    expect(isUnlocked(progress, 1)).toBe(true);
    expect(isUnlocked(progress, 2)).toBe(false);
  });

  it("ein Sieg schaltet das nächste Level frei", () => {
    const progress = recordWin({ beaten: 0 }, 1);
    expect(isUnlocked(progress, 2)).toBe(true);
    expect(isUnlocked(progress, 3)).toBe(false);
  });

  it("ein alter Sieg nimmt keinen Fortschritt weg", () => {
    expect(recordWin({ beaten: 5 }, 2)).toEqual({ beaten: 5 });
  });

  it("gesperrte Level zählen nicht", () => {
    expect(recordWin({ beaten: 1 }, 7)).toEqual({ beaten: 1 });
  });

  it("wer die alten zehn Level geschafft hat, macht bei Level 11 weiter", () => {
    const progress = loadProgress(memoryStorage({ "sumoDuell.progress": '{"beaten":10}' }));
    expect(isUnlocked(progress, 11)).toBe(true);
    expect(isUnlocked(progress, 12)).toBe(false);
  });

  it("nach dem letzten Level ist alles frei und nichts läuft über", () => {
    const last = LEVELS.length;
    const progress = recordWin({ beaten: last - 1 }, last);
    expect(progress.beaten).toBe(last);
    expect(isUnlocked(progress, last)).toBe(true);
    expect(isUnlocked(progress, last + 1)).toBe(false);
  });
});

describe("Speichern", () => {
  it("Fortschritt übersteht Speichern und Laden", () => {
    const storage = memoryStorage();
    saveProgress(storage, { beaten: 4 });
    expect(loadProgress(storage)).toEqual({ beaten: 4 });
  });

  it("ohne gespeicherte Daten beginnt man bei null", () => {
    expect(loadProgress(memoryStorage())).toEqual({ beaten: 0 });
  });

  it.each(["kaputt{", '{"beaten":99}', '{"beaten":-1}', '{"beaten":"3"}', "null"])("ungültige Daten %s werden verworfen", (value) => {
    expect(loadProgress(memoryStorage({ "sumoDuell.progress": value }))).toEqual({ beaten: 0 });
  });

  it("ein blockierter Speicher bringt das Spiel nicht zum Absturz", () => {
    const broken = {
      getItem() {
        throw new Error("gesperrt");
      },
      setItem() {
        throw new Error("gesperrt");
      },
    };
    expect(loadProgress(broken)).toEqual({ beaten: 0 });
    expect(() => saveProgress(broken, { beaten: 1 })).not.toThrow();
  });
});

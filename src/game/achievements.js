import { CHAPTER_SIZE, LEVELS } from "./campaign.js";

const STORAGE_KEY = "sumoDuell.stats";
// Ab hier zählt ein Sieg ohne Rundenverlust, die ersten zehn Level sind dafür zu leicht.
export const FLAWLESS_FROM = 11;

const EMPTY = { wins: 0, flawless: 0, comebacks: 0, crowdWins: 0 };
const level = (goal) => ({ goal, value: ({ progress }) => progress.beaten });
const stat = (key, goal = 1) => ({ goal, value: ({ stats }) => stats[key] });

// Die ids sind auch die Schlüssel in Limonaia: Eine dort eingetragene id nie ändern.
export const ACHIEVEMENTS = [
  { id: "first-win", name: "Erster Schubs", text: "Schlag Level 1", ...level(1) },
  { id: "chapter-1", name: "Aufgewärmt", text: "Schaff Kapitel 1", ...level(CHAPTER_SIZE) },
  { id: "chapter-2", name: "Wenig Platz", text: "Schaff Kapitel 2", ...level(CHAPTER_SIZE * 2) },
  { id: "chapter-3", name: "Wettlauf mit dem Rand", text: "Schaff Kapitel 3", ...level(CHAPTER_SIZE * 3) },
  { id: "chapter-4", name: "Schwergewicht", text: "Schaff Kapitel 4", ...level(CHAPTER_SIZE * 4) },
  { id: "chapter-5", name: "Zwei auf einen Streich", text: "Schaff Kapitel 5", ...level(CHAPTER_SIZE * 5) },
  { id: "campaign-complete", name: "Himmelsmeister", text: `Schlag alle ${LEVELS.length} Level`, ...level(LEVELS.length) },
  { id: "flawless", name: "Wie ein Fels", text: `Gewinn ab Level ${FLAWLESS_FROM} ohne Rundenverlust`, ...stat("flawless") },
  { id: "comeback", name: "Steh auf", text: "Verlier die erste Runde und gewinn das Kampagnen-Match", ...stat("comebacks") },
  { id: "crowd-win", name: "Letzter auf der Matte", text: "Gewinn allein ein Match mit 4 Ringern gegen die KI", ...stat("crowdWins") },
  { id: "new-skin", name: "Neuer Look", text: "Kauf einen Skin mit Münzen", goal: 1, value: ({ shop }) => shop.owned.length },
  {
    id: "wins-100", name: "Yokozuna", text: "Gewinn 100 Matches gegen die KI", goal: 100,
    // Wer schon vor den Erfolgen gespielt hat, hat mindestens jedes geschlagene Level einmal gewonnen.
    value: ({ progress, stats }) => Math.max(stats.wins, progress.beaten),
  },
];

export function listAchievements(state) {
  return ACHIEVEMENTS.map(({ id, name, text, goal, value }) => {
    const reached = Math.min(goal, value(state));
    return { id, name, text, goal, value: reached, done: reached >= goal };
  });
}

export function unlockedIds(state) {
  return listAchievements(state).filter((a) => a.done).map((a) => a.id);
}

// match: { mode, humans, level, scores, winner, wrestlers, firstRound }. firstRound ist das Team, das die erste
// entschiedene Runde gewonnen hat. Nur Spiele gegen die KI zählen.
export function recordMatch(stats, match) {
  if (match.winner !== 0 || match.humans !== 1 || !["campaign", "group"].includes(match.mode)) return stats;
  const next = { ...stats, wins: stats.wins + 1 };
  if (match.mode === "group") {
    if (match.wrestlers === 4) next.crowdWins += 1;
    return next;
  }
  if (match.level >= FLAWLESS_FROM && match.scores[1] === 0) next.flawless += 1;
  if (match.firstRound !== 0) next.comebacks += 1;
  return next;
}

export function loadStats(storage) {
  const stats = { ...EMPTY };
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY));
    for (const key of Object.keys(EMPTY)) {
      if (Number.isInteger(saved?.[key]) && saved[key] >= 0) stats[key] = saved[key];
    }
  } catch {
    return { ...EMPTY };
  }
  return stats;
}

export function saveStats(storage, stats) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ohne Speicher zählen die Erfolge nur bis zum Ende der Sitzung.
  }
}

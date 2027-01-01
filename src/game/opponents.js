// Gegner der Level 11 bis 60. Jeder Typ kämpft erkennbar anders, die Stärke regelt, wie gut er das tut.
const TYPES = {
  sturm: { aggression: [0.18, 0.45], punish: 0.3, chargeGoal: 0.75, rushMin: 40 },
  wucht: { aggression: [0.12, 0.25], punish: 0.6, chargeGoal: 1, rushMin: 0, rushMax: 280, useBrace: true },
  mauer: { aggression: [0.08, 0.22], punish: 0.5, chargeGoal: 0.75, rushMin: 0, useBrace: true },
  tanz: { aggression: [0.12, 0.32], punish: 0.6, chargeGoal: 0.75, rushMin: 0, useDodge: true, circle: 0.7 },
  konter: { aggression: [0.1, 0.25], punish: 1, chargeGoal: 1, rushMin: 0, useBrace: true, useDodge: true, circle: 0.3 },
  meister: { aggression: [0.16, 0.35], punish: 0.95, chargeGoal: 1, rushMin: 0, rushMax: 280, useBrace: true, useDodge: true, circle: 0.3 },
};

const mix = (weak, strong, strength) => Math.round((weak + (strong - weak) * strength) * 1000) / 1000;

// Unter 17 Schritten Reaktionszeit wird die KI in Simulationen wieder schwächer, deshalb ist dort Schluss.
// strength von 0 (unbeholfen) bis 1 (meisterhaft). Die Werte sind per Kampfsimulation abgestimmt.
function fighter(type, strength) {
  const { aggression, punish, ...habits } = TYPES[type];
  return {
    reaction: mix(34, 17, strength),
    errorRate: mix(0.26, 0.05, strength),
    ai: {
      ...habits,
      aggression: mix(...aggression, strength),
      readChance: mix(0.2, 0.9, strength),
      punish: mix(0.1, punish, strength),
      centering: mix(0.9, 2, strength),
      rushCaution: mix(0.9, 0.6, strength),
    },
  };
}

// arena und partner sind optional: kleinere oder früher schrumpfende Plattform, zweiter Gegner im selben Team.
export const NEW_OPPONENTS = [
  // Felsnadel
  {
    name: "Kies Karla", style: "Tastet sich vor", body: "#d9a679", belt: "#5b3a22", hair: "band",
    mass: 0.95, ...fighter("sturm", 0.1),
    arena: { radius: 300 },
  },
  {
    name: "Zappel Zeno", style: "Stürmt ohne Pause", body: "#f2d06b", belt: "#8a4b12", hair: "spikes",
    mass: 0.95, ...fighter("sturm", 0.2),
    arena: { radius: 295 },
  },
  {
    name: "Murmel Mia", style: "Kreist und lauert", body: "#8fd3c1", belt: "#1d5e57", hair: "bun",
    mass: 0.95, ...fighter("tanz", 0.8),
    arena: { radius: 290 },
  },
  {
    name: "Klotz Konrad", style: "Steht wie ein Pfosten", body: "#9c8f86", belt: "#3d2f28", hair: "bald",
    mass: 1.05, ...fighter("mauer", 0.8),
    arena: { radius: 285 },
  },
  {
    name: "Pfeffer Paul", style: "Stürmt und trifft hart", body: "#e2593b", belt: "#3a1410", hair: "spikes",
    mass: 1, ...fighter("sturm", 0.2),
    arena: { radius: 280 },
  },
  {
    name: "Seiltanz Selma", style: "Tänzelt am Abgrund", body: "#c9a2ea", belt: "#5a2a86", hair: "bun",
    mass: 1, ...fighter("tanz", 1),
    arena: { radius: 275 },
  },
  {
    name: "Ramm Ruben", style: "Lädt voll auf", body: "#4f9ec4", belt: "#123f5c", hair: "bald",
    mass: 1, ...fighter("wucht", 0.5),
    arena: { radius: 270 },
  },
  {
    name: "Lauer Lotte", style: "Wartet auf deinen Fehler", body: "#b9c96a", belt: "#4b5a17", hair: "band",
    mass: 1, ...fighter("konter", 0.7),
    arena: { radius: 260 },
  },
  {
    name: "Kanten Karl", style: "Drängt zur Kante", body: "#d37b94", belt: "#6b1d36", hair: "spikes",
    mass: 1.05, ...fighter("wucht", 0.6),
    arena: { radius: 250 },
  },
  {
    name: "Falkenauge Fritzi", style: "Trifft auf engstem Raum", body: "#f0eee4", belt: "#a32c2c", hair: "bun",
    mass: 1.05, ...fighter("meister", 0.5),
    arena: { radius: 240 },
  },

  // Sturmklippe
  {
    name: "Böen Britta", style: "Kommt in Schüben", body: "#9fc8f0", belt: "#2b4a7a", hair: "band",
    mass: 1, ...fighter("sturm", 0.1),
    arena: { shrinkAfter: 2400 },
  },
  {
    name: "Donner Detlef", style: "Holt weit aus", body: "#6a6fa8", belt: "#f0c02e", hair: "bald",
    mass: 1, ...fighter("wucht", 0.3),
    arena: { shrinkAfter: 2250 },
  },
  {
    name: "Regen Resi", style: "Gleitet zur Seite", body: "#66b7c9", belt: "#184a63", hair: "bun",
    mass: 1, ...fighter("tanz", 0.7),
    arena: { shrinkAfter: 2100 },
  },
  {
    name: "Hagel Hein", style: "Stößt schnell und oft", body: "#dfe7ee", belt: "#4b6076", hair: "spikes",
    mass: 1.05, ...fighter("sturm", 0.2),
    arena: { shrinkAfter: 1950 },
  },
  {
    name: "Nebelhorn Nils", style: "Stemmt und wartet ab", body: "#8d9aa5", belt: "#26313b", hair: "bald",
    mass: 1.1, ...fighter("mauer", 0.9),
    arena: { shrinkAfter: 1800 },
  },
  {
    name: "Blitz Bella", style: "Straft jeden Patzer", body: "#ffe45c", belt: "#4a2c83", hair: "spikes",
    mass: 1, ...fighter("konter", 0.5),
    arena: { shrinkAfter: 1650 },
  },
  {
    name: "Strudel Stine", style: "Dreht sich um dich", body: "#4fbf9f", belt: "#0f4f44", hair: "band",
    mass: 1.05, ...fighter("tanz", 0.9),
    arena: { shrinkAfter: 1500 },
  },
  {
    name: "Wogen Wim", style: "Rollt schwer heran", body: "#3f7fb5", belt: "#f2e3b3", hair: "bald",
    mass: 1.1, ...fighter("wucht", 0.4),
    arena: { shrinkAfter: 1200 },
  },
  {
    name: "Klippen Klara", style: "Kontert am Rand", body: "#e79a6b", belt: "#5a2b1a", hair: "bun",
    mass: 1.05, ...fighter("konter", 0.7),
    arena: { shrinkAfter: 900 },
  },
  {
    name: "Orkan Olga", style: "Lässt dir keine Zeit", body: "#7d5bd0", belt: "#ffd25c", hair: "spikes",
    mass: 1.1, ...fighter("meister", 0.4),
    arena: { shrinkAfter: 600 },
  },

  // Tal der Riesen
  {
    name: "Wackel Walter", style: "Groß, aber langsam", body: "#f0a3a3", belt: "#7a2f3d", hair: "bald",
    mass: 1.25, ...fighter("sturm", 0),
  },
  {
    name: "Kloß Klothilde", style: "Bleibt einfach stehen", body: "#f3e2b8", belt: "#8b5a2b", hair: "bun",
    mass: 1.25, ...fighter("mauer", 0.4),
  },
  {
    name: "Bollwerk Bernd", style: "Blockt halbe Stöße", body: "#a89f7c", belt: "#4a4428", hair: "bald",
    mass: 1.3, ...fighter("mauer", 0.4),
  },
  {
    name: "Dampf Dörte", style: "Schnauft und stürmt", body: "#e5805f", belt: "#4c1d12", hair: "band",
    mass: 1.3, ...fighter("sturm", 0.1),
  },
  {
    name: "Felsen Frieda", style: "Kontert mit Gewicht", body: "#b0b7bd", belt: "#4f5962", hair: "bun",
    mass: 1.35, ...fighter("konter", 0.3),
  },
  {
    name: "Lawinen Leo", style: "Ein Stoß genügt", body: "#eaf3fa", belt: "#3a6ea5", hair: "spikes",
    mass: 1.35, ...fighter("wucht", 0.2),
  },
  {
    name: "Mammut Marga", style: "Dickes Fell, viel Geduld", body: "#8a5f3f", belt: "#f0d9a8", hair: "band", pattern: "fuzz",
    mass: 1.4, ...fighter("mauer", 0.6),
  },
  {
    name: "Koloss Kasimir", style: "Lädt voll und trifft", body: "#c7a13a", belt: "#5c2f0e", hair: "bald",
    mass: 1.45, ...fighter("wucht", 0.3),
  },
  {
    name: "Walross Waltraud", style: "Erstaunlich wendig", body: "#7f8fa8", belt: "#232f45", hair: "bun",
    mass: 1.45, ...fighter("tanz", 0.7),
  },
  {
    name: "Titan Tiberius", style: "Der schwerste Ringer", body: "#5f6b63", belt: "#e0b43c", hair: "spikes",
    mass: 1.5, ...fighter("meister", 0.2),
  },

  // Doppelpack
  {
    name: "Hinz", style: "Stolpern zu zweit", body: "#f2b04a", belt: "#5c3510", hair: "bun",
    mass: 0.6, ...fighter("sturm", 0.1),
    partner: { name: "Kunz", body: "#4aa3f2", belt: "#10355c", hair: "bun" },
  },
  {
    name: "Salz", style: "Immer gemeinsam", body: "#f4f4f0", belt: "#6c7a86", hair: "band",
    mass: 0.6, ...fighter("sturm", 0.1),
    partner: { name: "Pfeffer", body: "#55504d", belt: "#d8d2cc", hair: "band" },
  },
  {
    name: "Max", style: "Haben Unfug im Kopf", body: "#d9744a", belt: "#2f2016", hair: "spikes",
    mass: 0.6, ...fighter("tanz", 0.4),
    partner: { name: "Moritz", body: "#e8c25a", belt: "#2f2016", hair: "spikes" },
  },
  {
    name: "Ebbe", style: "Ziehen sich zurück, dann zu", body: "#7cc4d8", belt: "#1c566b", hair: "bun",
    mass: 0.65, ...fighter("mauer", 0.4),
    partner: { name: "Flut", body: "#2f74a8", belt: "#cfeaf5", hair: "bald" },
  },
  {
    name: "Nadel", style: "Stechen und halten fest", body: "#c6ccd6", belt: "#a3283c", hair: "spikes",
    mass: 0.65, ...fighter("konter", 0.3),
    partner: { name: "Faden", body: "#cf4a62", belt: "#f0e4d2", hair: "band" },
  },
  {
    name: "Blitz", style: "Stoßen kurz nacheinander", body: "#f8e04e", belt: "#38306e", hair: "spikes",
    mass: 0.65, ...fighter("sturm", 0.15),
    partner: { name: "Donner", body: "#5d5896", belt: "#f8e04e", hair: "bald" },
  },
  {
    name: "Hammer", style: "Nehmen dich in die Mitte", body: "#a65a3c", belt: "#2b1a14", hair: "bald",
    mass: 0.65, ...fighter("wucht", 0.3),
    partner: { name: "Amboss", body: "#6d7480", belt: "#1f242b", hair: "bald" },
  },
  {
    name: "Sonne", style: "Umkreisen dich", body: "#ffbe3d", belt: "#b3471c", hair: "crown",
    mass: 0.65, ...fighter("tanz", 0.5),
    partner: { name: "Mond", body: "#cdd3ea", belt: "#3b427a", hair: "bun" },
  },
  {
    name: "Feuer", style: "Kontern aus zwei Richtungen", body: "#ee5a32", belt: "#ffd35a", hair: "spikes",
    mass: 0.65, ...fighter("konter", 0.4),
    partner: { name: "Flamme", body: "#f79a3a", belt: "#8c1f14", hair: "band" },
  },
  {
    name: "Yin", style: "Kämpfen wie ein Ringer", body: "#3a3742", belt: "#f5f2ea", hair: "bun",
    mass: 0.7, ...fighter("meister", 0.2),
    partner: { name: "Yang", body: "#f5f2ea", belt: "#3a3742", hair: "bun" },
  },

  // Himmelsturnier
  {
    name: "Herold Hubert", style: "Eröffnet das Turnier", body: "#e6b8d0", belt: "#7c2350", hair: "band",
    mass: 1.1, ...fighter("sturm", 0.1),
    arena: { radius: 290, shrinkAfter: 2400 },
  },
  {
    name: "Lotus Lin", style: "Weicht fast allem aus", body: "#f6a8c8", belt: "#2f7a4e", hair: "bun",
    mass: 1.1, ...fighter("tanz", 0.8),
    arena: { radius: 280, shrinkAfter: 2100 },
  },
  {
    name: "Granit Gregor", style: "Kaum zu verschieben", body: "#7b7a80", belt: "#c9473a", hair: "bald",
    mass: 1.3, ...fighter("mauer", 0.8),
    arena: { radius: 290 },
  },
  {
    name: "Bambus Ben", style: "Biegt sich und schlägt zurück", body: "#9bc45b", belt: "#2f5a1e", hair: "crown",
    mass: 1.1, ...fighter("konter", 0.5),
    arena: { radius: 270, shrinkAfter: 1800 },
  },
  {
    name: "Reis", style: "Zwei alte Meister", body: "#faf3df", belt: "#b5482f", hair: "bun",
    mass: 0.65, ...fighter("meister", 0.2),
    partner: { name: "Tee", body: "#a9c27a", belt: "#3d5426", hair: "bald" },
  },
  {
    name: "Kranich Kyra", style: "Elegant und gnadenlos", body: "#f7f7fb", belt: "#c22f3e", hair: "spikes",
    mass: 1.15, ...fighter("tanz", 0.9),
    arena: { radius: 270, shrinkAfter: 1500 },
  },
  {
    name: "Vulkan Viktor", style: "Jeder Stoß voll geladen", body: "#c43d22", belt: "#ffb52e", hair: "spikes",
    mass: 1.25, ...fighter("wucht", 0.5),
    arena: { radius: 290, shrinkAfter: 1200 },
  },
  {
    name: "Schatten Saya", style: "Sieht jeden Stoß kommen", body: "#4b4560", belt: "#b59cf0", hair: "band",
    mass: 1.15, ...fighter("konter", 1),
    arena: { radius: 260, shrinkAfter: 1200 },
  },
  {
    name: "Drachen Daigo", style: "Drängt, lädt und trifft", body: "#2f9a78", belt: "#f2c33c", hair: "crown",
    mass: 1.2, ...fighter("meister", 0.45),
    arena: { radius: 270, shrinkAfter: 1200 },
  },
  {
    name: "Yokozuna Yuki", style: "Der höchste Rang", body: "#fdf6e3", belt: "#d4a017", hair: "bun",
    mass: 1.2, ...fighter("meister", 0.4),
    arena: { radius: 260, shrinkAfter: 900 },
  },
];

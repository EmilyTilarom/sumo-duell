import { createAudio } from "./audio.js";
import { listAchievements, loadStats, recordMatch, saveStats, unlockedIds } from "./game/achievements.js";
import { createAi, thinkAi } from "./game/ai.js";
import {
  CHAPTERS,
  CLASSIC_LEVELS,
  LEVELS,
  chapterOf,
  levelSetup,
  loadProgress,
  opponentName,
  recordWin,
  saveProgress,
} from "./game/campaign.js";
import { finishMove, pendingMove, receiveMove } from "./game/move.js";
import { isFreshSave, packSave, unpackSave } from "./game/savegame.js";
import {
  LOSS_REWARD,
  VERSUS_REWARD,
  addCoins,
  buySkin,
  equipSkin,
  equippedLook,
  isOwned,
  loadShop,
  saveShop,
  skinById,
  winReward,
} from "./game/skins.js";
import { STEPS_PER_SECOND, createWorld, stepWorld } from "./game/world.js";
import { NEUTRAL_INPUT } from "./game/actions.js";
import { combineInputs, createKeyboard } from "./input.js";
import { HUB_URL, createHub } from "./limonaia/hub.js";
import { createSync } from "./limonaia/sync.js";
import { createRenderer } from "./render.js";
import { createClient } from "./net/client.js";
import { createHost } from "./net/host.js";
import { joinRoom, openRoom } from "./net/peer.js";
import { PROTOCOL_VERSION, buildLabels as buildOnlineLabels, encodeInput, normalizeCode } from "./net/protocol.js";
import { createTouchControls } from "./touch.js";
import {
  hideOverlay,
  setHelp,
  showAchievements,
  showCampaign,
  showDialog,
  showGroupSetup,
  showMenu,
  showOnlineLobby,
  showOnlineMenu,
  showSkins,
  showToast,
} from "./ui.js";

const STEP_MS = 1000 / STEPS_PER_SECOND;
// Nach einem Tab-Wechsel nicht alle verpassten Schritte nachholen.
const MAX_FRAME_MS = 250;
// Ein Tab im Hintergrund bekommt selten Rechenzeit und holt online dann bis zu einer Sekunde nach.
const MAX_HIDDEN_HOST_MS = 1000;
const INPUT_EVERY_STEPS = 3;
// Gäste melden sich auch in der Lobby regelmäßig, sonst hält der Host sie für weg.
const HEARTBEAT_MS = 2000;
const MUTE_KEY = "sumoDuell.muted";

const storage = window.localStorage;
const renderer = createRenderer(document.getElementById("game"));
const keyboard = createKeyboard();
const audio = createAudio();
const touch = createTouchControls(document.getElementById("touch"), { onPause: () => togglePause() });
const playerOne = () => combineInputs(keyboard.read(0), touch.read());
audio.muted = storage.getItem(MUTE_KEY) === "1";

let progress = loadProgress(storage);
const hub = createHub();
let shop = { ...loadShop(storage), hubItems: hub.ownedItems() };
let stats = loadStats(storage);
let announced = new Set(unlockedIds({ progress, shop, stats }));
let hubPrices = {};
// Das gerade offene Menü, damit es sich nach einem Abgleich neu zeichnen kann.
let refreshMenu = null;
const sync = hub.available
  ? createSync({
      client: hub.client,
      storage,
      read: () => packSave({ progress, shop, stats }),
      write: takeSave,
      canRead: (text) => unpackSave(text) !== null,
      isFresh: isFreshSave,
      onChange: () => refreshMenu?.(),
    })
  : null;
const skinView = { player: 0, collection: "fruit" };
const groupSetup = { mode: "ffa", count: 4, humans: 1, strength: "medium" };
// Stärke der KI im Modus mit mehr Ringern, gemessen an den Kampagnen-Leveln.
const GROUP_STRENGTH = { easy: 2, medium: 5, hard: 8 };
let session = null;
let paused = false;
let room = null;
let onlineMenuOpen = false;
let lastTime = performance.now();
let accumulator = 0;

function setPlaying(playing) {
  keyboard.active = playing;
  touch.setVisible(playing);
}

// Auf Touch-Geräten im Vollbild und quer spielen, soweit der Browser das erlaubt.
function goLandscape() {
  if (!touch.enabled) return;
  const lock = () => screen.orientation?.lock?.("landscape").catch(() => {});
  if (document.fullscreenElement || !document.documentElement.requestFullscreen) lock();
  else document.documentElement.requestFullscreen().then(lock, () => {});
}

// Ein Spielstand von einem anderen Gerät. Seine Erfolge sind nicht neu und werden nur gemeldet.
function takeSave(text) {
  const saved = unpackSave(text);
  progress = saved.progress;
  shop = { ...saved.shop, hubItems: shop.hubItems };
  stats = saved.stats;
  saveProgress(storage, progress);
  saveShop(storage, shop);
  saveStats(storage, stats);
  announced = new Set(unlockedIds({ progress, shop, stats }));
  hub.report([...announced]);
}

// Nach jeder Änderung am Spielstand: neue Erfolge zeigen, alles an Limonaia geben.
function stateChanged() {
  const unlocked = listAchievements({ progress, shop, stats }).filter((a) => a.done);
  const fresh = unlocked.filter((a) => !announced.has(a.id));
  if (fresh.length) showToast(`Erfolg: ${fresh.map((a) => a.name).join(", ")}`);
  announced = new Set(unlocked.map((a) => a.id));
  hub.report([...announced]);
  sync?.push();
}

async function loadHubItems() {
  const items = await hub.items();
  if (items) hubPrices = Object.fromEntries(items.map((item) => [item.key, item.price]));
  shop = { ...shop, hubItems: hub.ownedItems() };
  refreshMenu?.();
}

function openMenu() {
  leaveRoom();
  session = null;
  setPlaying(false);
  setHelp(null);
  if (pendingMove(storage) !== null) return openMove();
  if (sync?.conflict) return openConflict();
  showMenu({
    muted: audio.muted,
    coins: shop.coins,
    hubAvailable: hub.available,
    onAchievements: openAchievements,
    onCampaign: () => {
      audio.unlock();
      openCampaign();
    },
    onVersus: () => {
      audio.unlock();
      startVersus();
    },
    onGroup: () => {
      audio.unlock();
      openGroupSetup();
    },
    onOnline: () => {
      audio.unlock();
      openOnline();
    },
    onSkins: openSkins,
    onSound: () => {
      audio.muted = !audio.muted;
      storage.setItem(MUTE_KEY, audio.muted ? "1" : "0");
      openMenu();
    },
  });
  // Nur neu zeichnen, wenn sich hier etwas ändert, sonst springt der Fokus.
  const { coins } = shop;
  refreshMenu = () => {
    if (sync?.conflict || shop.coins !== coins) openMenu();
  };
}

function describeSave({ progress: { beaten }, shop: { coins, owned } }) {
  return `${beaten} von ${LEVELS.length} Leveln, ${coins} Münzen, ${owned.length} gekaufte Skins`;
}

// Fortschritt von der alten Adresse: auf einem frischen Gerät einfach übernehmen, sonst fragen.
function takeMove() {
  const text = pendingMove(storage);
  if (text === null) return;
  const old = unpackSave(text);
  const mine = packSave({ progress, shop, stats });
  if (old && packSave(old) !== mine && !isFreshSave(packSave(old))) {
    if (!isFreshSave(mine)) return;
    takeSave(text);
  }
  finishMove(storage);
}

function openMove() {
  const text = pendingMove(storage);
  const choose = (useOld) => {
    if (useOld) {
      takeSave(text);
      sync?.push();
    }
    finishMove(storage);
    openMenu();
  };
  refreshMenu = null;
  showDialog(
    "Zwei Spielstände",
    `Von der alten Adresse kam dein Fortschritt mit. Mit welchem willst du weiterspielen?<br />
     <b>Hier:</b> ${describeSave({ progress, shop })}<br />
     <b>Alte Adresse:</b> ${describeSave(unpackSave(text))}`,
    [
      ["here", "Hier", () => choose(false)],
      ["old", "Alte Adresse", () => choose(true)],
    ],
  );
}

function openConflict() {
  const remote = unpackSave(sync.conflict.data);
  const choose = (useRemote) => {
    showDialog("Einen Moment", "Der Spielstand wird übernommen.", []);
    sync.resolve(useRemote).then(openMenu);
  };
  const date = new Date(sync.conflict.savedAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
  refreshMenu = null;
  showDialog(
    "Zwei Spielstände",
    `Mit welchem willst du weiterspielen? Der andere geht verloren.<br />
     <b>Dieses Gerät:</b> ${describeSave({ progress, shop })}<br />
     <b>Limonaia (${date}):</b> ${describeSave(remote)}`,
    [
      ["local", "Dieses Gerät", () => choose(false)],
      ["remote", "Limonaia", () => choose(true)],
    ],
  );
}

function openAchievements() {
  const draw = () => {
    if (sync?.conflict) return openMenu();
    showAchievements({
      achievements: listAchievements({ progress, shop, stats }),
      hub: hub.available ? { connected: hub.connected(), status: sync.status, url: HUB_URL } : null,
      onConnect: hub.connect,
      onDisconnect: () => {
        hub.disconnect();
        shop = { ...shop, hubItems: [] };
        openAchievements();
      },
      onBack: openMenu,
    });
    refreshMenu = draw;
  };
  draw();
}

// Ohne Angabe öffnet sich das Kapitel mit dem nächsten offenen Level.
function openCampaign(chapter = chapterOf(Math.min(progress.beaten + 1, LEVELS.length))) {
  session = null;
  setPlaying(false);
  setHelp(null);
  refreshMenu = null;
  showCampaign({ progress, chapter, onChapter: openCampaign, onLevel: startLevel, onBack: openMenu });
}

function updateShop(next) {
  shop = next;
  saveShop(storage, shop);
}

function reward(amount) {
  updateShop(addCoins(shop, amount));
  return `+${amount} Münzen`;
}

function openSkins() {
  refreshMenu = openSkins;
  showSkins({
    shop,
    progress,
    hubAvailable: hub.available,
    hubPrices,
    ...skinView,
    onPlayer: (player) => {
      skinView.player = player;
      openSkins();
    },
    onCollection: (collection) => {
      skinView.collection = collection;
      openSkins();
    },
    onPick: (id) => {
      const { hubItem } = skinById(id);
      // Gekauft wird in Limonaia: Dort sieht der Spieler den Preis und bestätigt.
      if (hubItem && !isOwned(shop, progress, id)) return hub.connected() ? hub.buy(hubItem) : openAchievements();
      const paid = isOwned(shop, progress, id) ? shop : buySkin(shop, progress, id);
      updateShop(equipSkin(paid, progress, skinView.player, id));
      stateChanged();
      openSkins();
    },
    onBack: openMenu,
  });
}

function openGroupSetup() {
  refreshMenu = null;
  showGroupSetup({
    setup: groupSetup,
    onChange: (key, value) => {
      groupSetup[key] = value;
      openGroupSetup();
    },
    onStart: startGroup,
    onBack: openMenu,
  });
}

function startGroup() {
  const { mode, count, humans, strength } = groupSetup;
  const teams = mode === "team" ? [0, ...Array(count - 1).fill(1)] : [...Array(count).keys()];
  const level = GROUP_STRENGTH[strength];
  const names = [];
  const looks = [];
  const controllers = [];
  for (let i = 0; i < count; i += 1) {
    if (i < humans) {
      names.push(`Spieler ${i + 1}`);
      looks.push(equippedLook(shop, progress, i));
      controllers.push(i === 0 ? playerOne : () => keyboard.read(1));
      continue;
    }
    // Jeder KI-Platz trägt das Aussehen eines anderen Kampagnen-Gegners, gespielt wird mit der gewählten Stärke.
    const opponent = LEVELS[(level + i * 3) % CLASSIC_LEVELS];
    const ai = createAi(LEVELS[level - 1].ai, (Date.now() + i * 7919) >>> 0);
    names.push(opponent.name);
    looks.push(opponent);
    controllers.push((world) => thinkAi(ai, world, i));
  }
  const teamNames = mode === "team" ? [names[0], "Team"] : names;
  const tags = names.map((_, i) => (i < humans ? (humans === 1 ? "Du" : `P${i + 1}`) : null));
  beginSession({
    mode: "group",
    humans,
    world: createWorld({ masses: Array(count).fill(1), teams }),
    labels: { names, teamNames, looks, tags },
    controllers,
  });
}

function beginSession(next) {
  session = next;
  refreshMenu = null;
  paused = false;
  setPlaying(true);
  hideOverlay();
  setHelp(next.humans);
  document.activeElement?.blur();
  goLandscape();
}

function startVersus() {
  const names = ["Spieler 1", "Spieler 2"];
  beginSession({
    mode: "versus",
    humans: 2,
    world: createWorld(),
    labels: { names, teamNames: names, looks: [equippedLook(shop, progress, 0), equippedLook(shop, progress, 1)] },
    controllers: [playerOne, () => keyboard.read(1)],
  });
}

function startLevel(level) {
  const entry = LEVELS[level - 1];
  const foes = entry.partner ? [entry, entry.partner] : [entry];
  const seed = Date.now();
  beginSession({
    mode: "campaign",
    humans: 1,
    level,
    world: createWorld(levelSetup(entry)),
    labels: {
      names: ["Du", ...foes.map((foe) => foe.name)],
      teamNames: ["Du", opponentName(entry)],
      looks: [equippedLook(shop, progress, 0), ...foes],
      tags: ["Du"],
    },
    controllers: [
      playerOne,
      ...foes.map((_, i) => {
        const ai = createAi(entry.ai, (seed + i * 7919) >>> 0);
        return (world) => thinkAi(ai, world, i + 1);
      }),
    ],
  });
}

function finishMatch() {
  const { mode, level, world, labels } = session;
  setPlaying(false);
  const winner = world.matchWinner;
  const score = world.scores.join(" : ");
  stats = recordMatch(stats, {
    mode,
    humans: session.humans,
    level,
    winner,
    scores: world.scores,
    wrestlers: world.fighters.length,
    firstRound: session.firstRound,
  });
  saveStats(storage, stats);
  showResult({ mode, level, labels, winner, score });
  stateChanged();
}

function showResult({ mode, level, labels, winner, score }) {
  if (mode !== "campaign") {
    showDialog(`${labels.teamNames[winner]} gewinnt`, `Endstand ${score} · ${reward(VERSUS_REWARD)}`, [
      ["again", "Noch ein Match", mode === "versus" ? startVersus : startGroup],
      ["menu", "Hauptmenü", openMenu],
    ]);
    return;
  }

  const duo = Boolean(LEVELS[level - 1].partner);
  const openList = () => openCampaign(chapterOf(level));
  if (winner !== 0) {
    showDialog("Verloren", `${labels.teamNames[1]} ${duo ? "bleiben" : "bleibt"} stehen. Endstand ${score} · ${reward(LOSS_REWARD)}`, [
      ["again", "Nochmal", () => startLevel(level)],
      ["list", "Levelauswahl", openList],
    ]);
    return;
  }

  const coins = reward(winReward(level, level > progress.beaten));
  progress = recordWin(progress, level);
  saveProgress(storage, progress);
  const beaten = `${labels.teamNames[1]} ${duo ? "sind" : "ist"} besiegt.`;
  if (level === LEVELS.length) {
    showDialog("Kampagne geschafft", `${beaten} Alle ${LEVELS.length} Level sind geschafft! ${coins}`, [
      ["list", "Levelauswahl", openList],
      ["menu", "Hauptmenü", openMenu],
    ]);
    return;
  }
  const next = CHAPTERS[chapterOf(level + 1)];
  const intro = chapterOf(level + 1) === chapterOf(level) ? "" : ` Neues Kapitel: ${next.name}. ${next.rule}`;
  showDialog("Gewonnen", `${beaten} Level ${level + 1} ist frei.${intro} ${coins}`, [
    ["next", "Nächstes Level", () => startLevel(level + 1)],
    ["list", "Levelauswahl", () => openCampaign()],
  ]);
}

function pause() {
  paused = true;
  setPlaying(false);
  showDialog("Pause", "Das Match wartet auf dich.", [
    ["resume", "Weiter", resume],
    ["quit", "Match beenden", session.mode === "campaign" ? () => openCampaign(chapterOf(session.level)) : openMenu],
  ]);
}

function resume() {
  paused = false;
  setPlaying(true);
  hideOverlay();
  document.activeElement?.blur();
}

function togglePause() {
  if (session?.mode === "online") return toggleOnlineMenu();
  if (!session || session.world.phase === "matchEnd") return;
  if (paused) resume();
  else pause();
}

function advance() {
  const { world, controllers } = session;
  stepWorld(world, controllers.map((control) => control(world)));
  for (const event of world.events) {
    audio.play(event.type);
    renderer.onEvent(event);
    if (event.type === "roundEnd" && event.winner !== "draw") session.firstRound ??= event.winner;
  }
  if (world.phase === "matchEnd") finishMatch();
}

function pump(now, maxFrame) {
  accumulator += Math.min(now - lastTime, maxFrame);
  lastTime = now;
  while (accumulator >= STEP_MS) {
    accumulator -= STEP_MS;
    if (!session || paused) continue;
    if (session.step) session.step();
    else if (session.world.phase !== "matchEnd") advance();
  }
}

function frame(now) {
  pump(now, MAX_FRAME_MS);
  const world = session?.view ? session.view(now) : session?.world ?? null;
  renderer.draw(world, world ? session.labels : null, now);
  requestAnimationFrame(frame);
}

// Ein Tab im Hintergrund bekommt kein frame() mehr. Online darf das Spiel deshalb nicht stehen bleiben:
// Ein Timer treibt die Schritte zusätzlich an. Gezählt wird nach vergangener Zeit, doppelte Aufrufe schaden nicht.
setInterval(() => {
  if (room) pump(performance.now(), MAX_HIDDEN_HOST_MS);
  if (room?.host && !room.host.match && room.host.checkTimeouts()) showHostLobby();
}, 50);

setInterval(() => {
  room?.conn?.send({ t: "hb" });
}, HEARTBEAT_MS);

// ---------- Online ----------

function leaveRoom() {
  if (!room) return;
  const current = room;
  room = null;
  current.host?.close();
  current.conn?.close();
  current.peer?.close();
  onlineMenuOpen = false;
}

function openOnline(error) {
  refreshMenu = null;
  leaveRoom();
  session = null;
  setPlaying(false);
  showOnlineMenu({ error, onHost: hostRoom, onJoin: joinAsGuest, onBack: openMenu });
}

function connectionLost(text) {
  leaveRoom();
  session = null;
  setPlaying(false);
  showDialog("Verbindung beendet", text, [["back", "Zurück", () => openOnline()]]);
}

function ownSkin() {
  return isOwned(shop, progress, shop.equipped[0]) ? shop.equipped[0] : "classic-red";
}

function playEvents(events) {
  for (const event of events) {
    audio.play(event.type);
    renderer.onEvent(event);
  }
}

function toggleOnlineMenu() {
  if (!session || session.world?.phase === "matchEnd") return;
  if (onlineMenuOpen) {
    onlineMenuOpen = false;
    setPlaying(true);
    hideOverlay();
    return;
  }
  onlineMenuOpen = true;
  setPlaying(false);
  showDialog("Online-Match", "Das Spiel läuft für die anderen weiter.", [
    ["resume", "Weiter", toggleOnlineMenu],
    ["leave", room?.host ? "Raum schließen" : "Raum verlassen", () => openOnline()],
  ]);
}

function hostRoom() {
  leaveRoom();
  const current = { host: null, peer: null };
  room = current;
  showDialog("Raum wird erstellt", "Verbinde mit dem Vermittlungsserver …", [["back", "Abbrechen", () => openOnline()]]);
  current.peer = openRoom({
    onCode: (code) => {
      if (room !== current) return;
      current.host = createHost({ code, hostSkin: ownSkin() });
      showHostLobby();
    },
    onGuest: (conn) => {
      if (room !== current || !current.host) return conn.close();
      current.host.connect(conn);
      conn.onMessage((msg) => {
        if (room !== current) return;
        current.host.receive(conn, msg);
        if (!current.host.match) showHostLobby();
      });
      conn.onClose(() => {
        if (room !== current) return;
        current.host.disconnect(conn);
        if (!current.host.match) showHostLobby();
      });
    },
    onError: (text) => {
      if (room === current) connectionLost(text);
    },
  });
}

function showHostLobby() {
  const { host } = room;
  const lobby = host.lobby;
  showOnlineLobby({
    code: host.code,
    isHost: true,
    mySeat: 0,
    players: lobby.players,
    setup: lobby.setup,
    onChange: (change) => {
      host.setSetup(change);
      showHostLobby();
    },
    onStart: startHostMatch,
    onKick: (seat) => {
      host.kick(seat);
      showHostLobby();
    },
    onLeave: () => openOnline(),
  });
}

function startHostMatch() {
  const current = room;
  const match = current.host.start();
  let finished = false;
  beginSession({
    mode: "online",
    humans: 1,
    labels: buildOnlineLabels(match.seats, match.mode, 0),
    world: match.world,
    step() {
      if (room !== current || finished) return;
      playEvents(current.host.tick(onlineMenuOpen ? NEUTRAL_INPUT : playerOne()));
      for (const text of current.host.takeNotices()) renderer.notify(text);
      if (match.world.phase !== "matchEnd") return;
      finished = true;
      onlineMenuOpen = false;
      setPlaying(false);
      showDialog(`${session.labels.teamNames[match.world.matchWinner]} gewinnt`, `Endstand ${match.world.scores.join(" : ")}`, [
        ["lobby", "Zurück zur Lobby", () => {
          current.host.backToLobby();
          session = null;
          showHostLobby();
        }],
        ["leave", "Raum schließen", () => openOnline()],
      ]);
    },
  });
}

function joinAsGuest(text) {
  const code = normalizeCode(text);
  if (!code) return openOnline("Der Code hat 6 Zeichen, zum Beispiel K7QXM2.");
  leaveRoom();
  const current = { client: createClient({ now: () => performance.now() }), conn: null, peer: null };
  room = current;
  showDialog("Verbinde", `Suche Raum ${code} …`, [["back", "Abbrechen", () => openOnline()]]);
  current.peer = joinRoom(code, {
    onOpen: (conn) => {
      if (room !== current) return conn.close();
      current.conn = conn;
      current.code = code;
      conn.onMessage((msg) => {
        if (room !== current) return;
        current.client.receive(msg);
        followHost(current);
      });
      conn.onClose(() => {
        if (room === current) connectionLost("Die Verbindung zum Host ist abgebrochen.");
      });
      conn.send({ t: "hello", v: PROTOCOL_VERSION, skin: ownSkin() });
    },
    onError: (error) => {
      if (room === current) openOnline(error);
    },
  });
}

function followHost(current) {
  const { client } = current;
  if (client.phase === "closed") return connectionLost(client.closedReason);
  if (client.phase === "lobby" && client.lobby) {
    if (session) {
      session = null;
      setPlaying(false);
    }
    showOnlineLobby({
      code: current.code,
      isHost: false,
      mySeat: client.seat,
      players: client.lobby.players,
      setup: client.lobby.setup,
      onLeave: () => openOnline(),
    });
    return;
  }
  if (client.phase === "match" && client.latest() && !session) startGuestMatch(current);
}

function startGuestMatch(current) {
  const { client } = current;
  let steps = 0;
  let finished = false;
  beginSession({
    mode: "online",
    humans: 1,
    labels: client.match.labels,
    get world() {
      return client.latest();
    },
    view: () => client.view(performance.now()),
    step() {
      if (room !== current) return;
      steps += 1;
      if (steps % INPUT_EVERY_STEPS === 0) current.conn.send(encodeInput(onlineMenuOpen || finished ? NEUTRAL_INPUT : playerOne()));
      playEvents(client.takeEvents());
      for (const text of client.takeNotices()) renderer.notify(text);
      if (client.timedOut()) return connectionLost("Vom Host kommt nichts mehr an.");
      const world = client.latest();
      if (finished || world?.phase !== "matchEnd") return;
      finished = true;
      onlineMenuOpen = false;
      setPlaying(false);
      showDialog(`${session.labels.teamNames[world.matchWinner]} gewinnt`, `Endstand ${world.scores.join(" : ")} · Der Host entscheidet, wie es weitergeht.`, [
        ["leave", "Raum verlassen", () => openOnline()],
      ]);
    },
  });
}

window.addEventListener("keydown", (event) => {
  if (event.code === "Escape") togglePause();
});

if (import.meta.env.DEV) {
  window.__sumo = { advance, get session() { return session; }, get room() { return room; } };
}

receiveMove(storage);
takeMove();
// Muss vor dem ersten Menü laufen: liest die Antwort von Limonaia aus der Adresse.
const arrival = hub.arrive();
if (arrival === "connected") sync.reset();
openMenu();
if (arrival === "connected") {
  showToast("Mit Limonaia verbunden");
  openAchievements();
}
if (arrival === "denied") showToast("Nicht mit Limonaia verbunden");
if (arrival === "bought") {
  skinView.collection = "fruit";
  openSkins();
}
if (hub.connected()) {
  hub.report([...announced]);
  sync.pull();
  loadHubItems();
}
hub.trackPlaytime(() => showToast("Neue Sammelkarte in Limonaia"));
// Zurück auf der Seite: Vielleicht wurde inzwischen auf einem anderen Gerät gespielt.
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !session && hub.connected()) sync.pull();
});
requestAnimationFrame(frame);

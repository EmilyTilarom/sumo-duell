export const RING_RADIUS = 320;
export const ROUND_STEPS = 3600;
export const SHRINK_PER_STEP = 0.4;
export const COUNTDOWN_STEPS = 150;
export const DRAW_WINDOW = 12;
export const ROUND_END_STEPS = 130;
export const WINS_NEEDED = 2;

const SPAWN_X = 150;

export const DEFAULT_ARENA = Object.freeze({ radius: RING_RADIUS, shrinkAfter: ROUND_STEPS });

export function resetRound(world) {
  world.ring.radius = world.arena.radius;
  world.roundStep = 0;
  world.roundWinner = null;
  world.phase = "countdown";
  world.phaseTimer = COUNTDOWN_STEPS;
  world.noContact = {};
  const count = world.fighters.length;
  world.fighters.forEach((f, i) => {
    // Gleichmäßig im Kreis verteilt, bei zwei Ringern links und rechts.
    const angle = Math.PI + (i * 2 * Math.PI) / count;
    const distance = SPAWN_X * (world.arena.radius / RING_RADIUS);
    const x = Math.round(Math.cos(angle) * distance * 1e6) / 1e6;
    const y = Math.round(Math.sin(angle) * distance * 1e6) / 1e6 || 0;
    Object.assign(f, {
      x,
      y,
      vx: 0,
      vy: 0,
      facing: Math.atan2(-y || 0, -x),
      state: "idle",
      timer: 0,
      charge: 0,
      rushCharge: 0,
      wasDodgeDown: false,
      stamina: 100,
      out: false,
      fall: 0,
    });
  });
  world.events.push({ type: "roundStart", round: world.round });
}

function shrinkRing(world) {
  if (world.roundStep < world.arena.shrinkAfter) return;
  if (world.roundStep === world.arena.shrinkAfter) world.events.push({ type: "shrink" });
  world.ring.radius = Math.max(0, world.ring.radius - SHRINK_PER_STEP);
}

function checkRingOut(world) {
  for (const f of world.fighters) {
    if (f.out || Math.hypot(f.x - world.ring.x, f.y - world.ring.y) <= world.ring.radius) continue;
    f.out = true;
    world.events.push({ type: "fall", x: f.x, y: f.y });
  }
}

export function standingTeams(world) {
  return new Set(world.fighters.filter((f) => !f.out).map((f) => f.team));
}

function finishRound(world) {
  const standing = [...standingTeams(world)];
  world.phase = "roundEnd";
  world.phaseTimer = ROUND_END_STEPS;
  if (standing.length === 0) {
    world.roundWinner = "draw";
    world.draws += 1;
  } else {
    const winner = standing[0];
    world.roundWinner = winner;
    world.scores[winner] += 1;
    if (world.scores[winner] >= WINS_NEEDED) world.matchWinner = winner;
  }
  world.events.push({ type: "roundEnd", winner: world.roundWinner });
}

export function advanceRules(world) {
  switch (world.phase) {
    case "countdown":
      world.phaseTimer -= 1;
      if (world.phaseTimer <= 0) {
        world.phase = "fight";
        world.events.push({ type: "go" });
      } else if (world.phaseTimer % 50 === 0) {
        world.events.push({ type: "tick" });
      }
      break;
    case "fight":
      world.roundStep += 1;
      shrinkRing(world);
      checkRingOut(world);
      // Die Runde endet, sobald höchstens ein Team auf der Plattform steht.
      if (standingTeams(world).size <= 1) {
        world.phase = "ringout";
        world.phaseTimer = DRAW_WINDOW;
      }
      break;
    case "ringout":
      world.roundStep += 1;
      shrinkRing(world);
      checkRingOut(world);
      world.phaseTimer -= 1;
      if (world.phaseTimer <= 0) finishRound(world);
      break;
    case "roundEnd":
      world.phaseTimer -= 1;
      if (world.phaseTimer > 0) break;
      if (world.matchWinner !== null) {
        world.phase = "matchEnd";
        world.events.push({ type: "matchEnd", winner: world.matchWinner });
      } else {
        if (world.roundWinner !== "draw") world.round += 1;
        resetRound(world);
      }
      break;
    default:
  }
}

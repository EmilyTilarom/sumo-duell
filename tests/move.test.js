import { describe, expect, it } from "vitest";
import { finishMove, pendingMove, receiveMove } from "../src/game/move.js";

function memoryStorage() {
  const data = {};
  return { getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = value; } };
}
function visit(storage, hash) {
  let url = null;
  receiveMove(storage, { hash, pathname: "/", search: "" }, { replaceState: (_, __, next) => { url = next; } });
  return url;
}
const SAVE = '{"v":1,"progress":{"beaten":12}}';
const LINK = `#${new URLSearchParams({ limonaia: "launch", umzug: SAVE })}`;

describe("Umzug von der alten Adresse", () => {
  it("nimmt den Stand aus der Adresse und lässt den Rest für Limonaia stehen", () => {
    const storage = memoryStorage();
    expect(visit(storage, LINK)).toBe("/#limonaia=launch");
    expect(pendingMove(storage)).toBe(SAVE);
  });

  it("fragt nach demselben Stand nur einmal, nach einem neuen wieder", () => {
    const storage = memoryStorage();
    visit(storage, LINK);
    finishMove(storage);
    visit(storage, LINK);
    expect(pendingMove(storage)).toBeNull();
    visit(storage, "#umzug=neu");
    expect(pendingMove(storage)).toBe("neu");
  });

  it("rührt ohne Umzug nichts an", () => {
    const storage = memoryStorage();
    expect(visit(storage, "#limonaia=launch")).toBeNull();
    expect(pendingMove(storage)).toBeNull();
  });
});

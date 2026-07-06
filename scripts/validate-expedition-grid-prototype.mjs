import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
require(path.join(root, "expedition-grid-prototype.js"));

const api = globalThis.ExpeditionGridPrototype;
assert.ok(api, "ExpeditionGridPrototype API should exist");

const rooms = api.ROOMS.filter(Boolean);
assert.equal(rooms.length, 7, "prototype should define seven playable rooms in the 3x3 grid");

const start = api.roomById("start");
const safe = api.roomById("safe");
const memory = api.roomById("memory");
const locked = api.roomById("locked");
assert.equal(api.isAdjacent(start, safe), true);
assert.equal(api.isAdjacent(safe, memory), true);
assert.equal(api.isAdjacent(memory, locked), true);
assert.equal(api.isAdjacent(start, memory), false);

const initialState = api.createState();
assert.equal(initialState.selectedId, "start");

const cursorAtSafe = api.simulateCursor(initialState, 1, 0);
assert.equal(cursorAtSafe.currentId, "start");
assert.equal(cursorAtSafe.selectedId, "safe");

const blockedCursor = api.simulateCursor(initialState, 0, -1);
assert.equal(blockedCursor.selectedId, "start");

const blockedBeyondSafe = api.simulateCursor(cursorAtSafe, 1, 0);
assert.equal(blockedBeyondSafe.currentId, "start");
assert.equal(blockedBeyondSafe.selectedId, "safe");

const selectedSafe = api.simulateCursor(initialState, 1, 0, true);
assert.equal(selectedSafe.currentId, "safe");
assert.equal(selectedSafe.selectedId, "safe");
assert.equal(selectedSafe.pendingLoot.parts, 4);

const cursorAtCombat = api.simulateCursor(selectedSafe, 1, 0);
assert.equal(cursorAtCombat.currentId, "safe");
assert.equal(cursorAtCombat.selectedId, "combat");

const stateAfterSafe = api.simulateEnter(api.createState(), "safe");
assert.equal(stateAfterSafe.currentId, "safe");
assert.equal(stateAfterSafe.pendingLoot.parts, 4);
assert.equal(stateAfterSafe.integrity < 100, true);

const selectedMemory = api.simulateCursor(selectedSafe, 0, -1, true);
assert.equal(selectedMemory.currentId, "memory");
assert.equal(selectedMemory.selectedId, "memory");
assert.equal(selectedMemory.pendingLoot.clue, 1);

const stateAtMemory = api.simulateEnter(stateAfterSafe, "memory");
assert.equal(stateAtMemory.currentId, "memory");
assert.equal(stateAtMemory.pendingLoot.clue, 1);
assert.equal(stateAtMemory.stability < stateAfterSafe.stability, true);

const stateAfterForce = api.simulateEnter(stateAtMemory, "locked", true);
assert.equal(stateAfterForce.currentId, "locked");
assert.equal(stateAfterForce.forced, 1);
assert.equal(stateAfterForce.ethics > stateAtMemory.ethics, true);
assert.equal(stateAfterForce.trust < stateAtMemory.trust, true);
assert.equal(stateAfterForce.pendingLoot.parts > stateAtMemory.pendingLoot.parts, true);

console.log("expedition grid prototype validation passed");

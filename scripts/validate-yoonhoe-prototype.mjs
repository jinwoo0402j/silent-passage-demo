import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
require(path.join(root, "yoonhoe-prototype.js"));

const api = globalThis.YoonhoePrototype;
assert.ok(api, "YoonhoePrototype API should be exposed on globalThis");

const branches = api.MISSION_BRANCHES;
const managers = api.MANAGERS;
const reprints = api.REPRINT_OPTIONS;
const zones = api.EXPEDITION_ZONES;

assert.equal(branches.length, 3, "MVP should define three mission branches");
assert.equal(managers.length, 3, "MVP should define three managers");
assert.equal(reprints.length, 3, "MVP should define three reprint options");
assert.equal(zones.length, 5, "Expeditions should define five push-your-luck zones");

const game = api.createInitialGameState();
assert.equal(game.missionProgress.requiredAccessCodeCount, 3);
assert.equal(game.missionProgress.coreUnlocked, false);
assert.equal(api.determineEnding(game), null);
assert.equal(typeof game.drone.administratorTrust, "number");
assert.equal(typeof game.drone.ethicsCorruption, "number");

const expeditionGame = api.createInitialGameState();
const run = api.createExpeditionRun("power_plant");
const firstAdvance = api.applyExpeditionDecision(expeditionGame, run, "advance");
assert.equal(firstAdvance.kind, "advanced");
assert.equal(run.depth, 2);
assert.equal(run.pendingResources.power > 0, true);
assert.equal(expeditionGame.heroine.mentalStress > 14, true);
assert.equal(expeditionGame.drone.administratorTrust > 48, true);

const trustBeforeForce = expeditionGame.heroine.trustInDrone;
const ethicsBeforeForce = expeditionGame.drone.ethicsCorruption;
const forceAdvance = api.applyExpeditionDecision(expeditionGame, run, "force");
assert.equal(forceAdvance.kind, "advanced");
assert.equal(run.forcedOrders, 1);
assert.equal(expeditionGame.heroine.trustInDrone < trustBeforeForce, true);
assert.equal(expeditionGame.drone.ethicsCorruption > ethicsBeforeForce, true);

const extractResourcesBefore = expeditionGame.resources.power;
const extractResult = api.applyExpeditionDecision(expeditionGame, run, "extract");
assert.equal(extractResult.kind, "extracted");
assert.equal(expeditionGame.resources.power > extractResourcesBefore, true);
assert.equal(expeditionGame.drone.administratorTrust < 57, true);

const powerResult = api.resolveManager(game, "power_plant", "destroy");
assert.equal(powerResult.accessCodesGained.includes("core_code_alpha"), true);
assert.equal(game.missionProgress.accessCodesOwned.includes("core_code_alpha"), true);
assert.equal(game.drone.guilt > 0, true);

game.heroine.hp = 0;
assert.equal(api.canReprint(game), true);

const free = reprints.find((option) => option.id === "free_reprint");
assert.ok(free);
assert.deepEqual(api.effectiveReprintCost(game, free), {});
const memoryBefore = game.heroine.memoryContinuity;
api.applyReprint(game, free);
assert.equal(game.heroine.cheapReprintCount, 1);
assert.equal(game.heroine.memoryContinuity < memoryBefore, true);
assert.equal(game.heroine.hp, game.heroine.maxHp);

const standard = reprints.find((option) => option.id === "standard_reprint");
assert.ok(standard);
const freshStandardCost = api.effectiveReprintCost(api.createInitialGameState(), standard);
const repeatedDeathGame = api.createInitialGameState();
repeatedDeathGame.heroine.deathCount = 3;
const repeatedStandardCost = api.effectiveReprintCost(repeatedDeathGame, standard);
assert.equal(repeatedStandardCost.power > freshStandardCost.power, true);

const trueGame = api.createInitialGameState();
trueGame.missionProgress.coreUnlocked = true;
trueGame.missionProgress.accessCodesOwned = ["core_code_alpha", "core_code_beta", "core_code_gamma"];
trueGame.heroine.memoryContinuity = 88;
trueGame.heroine.selfhood = 86;
trueGame.heroine.trustInDrone = 78;
trueGame.heroine.obedience = 35;
trueGame.heroine.cheapReprintCount = 0;
trueGame.heroine.knownMemories = ["first_meeting_drone", "father_research", "promise_at_shelter"];
trueGame.drone.ethicsCorruption = 10;
assert.equal(api.determineEnding(trueGame), "liberation_true_ending");

const weaponGame = api.createInitialGameState();
weaponGame.missionProgress.coreUnlocked = true;
weaponGame.heroine.obedience = 88;
weaponGame.heroine.selfhood = 32;
weaponGame.drone.ethicsCorruption = 80;
assert.equal(api.determineEnding(weaponGame), "weaponized_success_ending");

const strikeGame = api.createInitialGameState();
strikeGame.day = strikeGame.governmentStrikeDay + 1;
assert.equal(api.determineEnding(strikeGame), "government_strike_ending");

console.log("yoonhoe prototype validation passed");

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
require(path.join(root, "signal-residue.js"));

const api = globalThis.SignalResidue;
assert.ok(api, "SignalResidue API should exist");

const WIN = { rng: () => 0 };        // 판정 0 → 항상 성공
const LOSE = { rng: () => 0.999 };   // 판정 99 → 항상 실패

// ── 구조 / 인접 ─────────────────────────────────────────────────────────
assert.equal(api.ROOMS.filter(Boolean).length, 7);
assert.equal(api.isAdjacent(api.roomById("combat"), api.roomById("locked")), true);
assert.equal(api.isAdjacent(api.roomById("start"), api.roomById("memory")), false);

// ── 타일은 '무엇이 있는가'만 말한다 — 결과 단어(전투/적대/위험/안전) 금지 ──
assert.equal(api.roomById("combat").code, "드론", "combat tile names the entity (드론), not an outcome");
assert.equal(api.roomById("safe").code, "창고", "safe tile names the object (창고), not an outcome");
assert.equal(api.roomById("safe").name, "창고", "safe room name drops the outcome adjective (안전)");
const OUTCOME_WORDS = ["전투", "적대", "위험", "안전"];
for (const room of api.ROOMS.filter(Boolean)) {
  for (const word of OUTCOME_WORDS) {
    assert.ok(!room.code.includes(word), `room ${room.id} code must not contain outcome word "${word}"`);
    assert.ok(!room.name.includes(word), `room ${room.id} name must not contain outcome word "${word}"`);
  }
}

const initial = api.createState();
assert.equal(initial.integrity, 100, "HP starts at 100");
assert.equal(initial.stability, 82, "정신력 starts at 82");
assert.equal(initial.pending, null);
assert.equal(initial.rightArm, 100, "right arm starts at 100");
assert.equal(initial.statusEvent, null, "status event starts empty");

// ── 딸 상태판: 초상화/오른팔 판정 순수 헬퍼 ─────────────────────────────
assert.equal(api.getPortraitKey(initial, 0), "normal", "healthy daughter status uses normal portrait");
const anxiousStatus = api.clone(initial);
anxiousStatus.stability = 54;
assert.equal(api.getPortraitKey(anxiousStatus, 0), "anxious", "mental threshold selects anxious portrait");
const hurtStatus = api.clone(initial);
hurtStatus.integrity = 69;
assert.equal(api.getPortraitKey(hurtStatus, 0), "hurt", "body threshold selects hurt portrait");
const armHurtStatus = api.clone(initial);
armHurtStatus.rightArm = 69;
assert.equal(api.getPortraitKey(armHurtStatus, 0), "hurt", "right arm threshold also selects hurt portrait");
const combinedStatus = api.clone(initial);
combinedStatus.stability = 54;
combinedStatus.rightArm = 69;
assert.equal(api.getPortraitKey(combinedStatus, 0), "combined", "mental+physical thresholds select combined portrait");
const eventStatus = api.clone(initial);
eventStatus.statusEvent = { portraitKey: "hurt", until: 1600 };
assert.equal(api.getPortraitKey(eventStatus, 800), "hurt", "recent status event overrides threshold portrait");
assert.equal(api.getPortraitKey(eventStatus, 1601), "normal", "expired status event falls back to thresholds");
assert.equal(api.getRightArmStage(100).key, "stable");
assert.equal(api.getRightArmStage(69).key, "strained");
assert.equal(api.getRightArmStage(39).key, "critical");
assert.equal(api.getRightArmStage(0).key, "offline");
const armDirectDamage = api.clone(initial);
api.applyRightArmDamage(armDirectDamage, 10, "force", 0);
assert.equal(armDirectDamage.rightArm, 90, "applyRightArmDamage subtracts the requested amount");
assert.equal(armDirectDamage.statusEvent.portraitKey, "combined", "forced arm damage queues combined event portrait");
assert.equal(api.getDaughterStatus(armDirectDamage, 800).rightArmStage.key, "stable", "status helper exposes right arm stage");

// ── 선택지 + 성공 확률 ──────────────────────────────────────────────────
const combatChoices = api.chances(initial, "combat");
assert.deepEqual(combatChoices.map((c) => c.id), ["careful", "push", "force"], "3 choices on a normal room");
assert.equal(combatChoices.find((c) => c.id === "careful").chance, 74, "careful raises the odds");
assert.equal(combatChoices.find((c) => c.id === "push").chance, 58, "push is the base danger chance");
assert.equal(combatChoices.find((c) => c.id === "force").chance, 70, "force (착취) raises the odds too");

const lockChoices = api.chances(initial, "locked");
assert.equal(lockChoices.length, 1, "잠긴 격벽 offers only one choice");
assert.equal(lockChoices[0].id, "force");
assert.equal(lockChoices[0].label, "강제 개방");

const shaken = api.clone(initial); shaken.stability = 20;
assert.equal(api.chances(shaken, "combat").find((c) => c.id === "push").chance, 46, "low 정신력 lowers odds (fear)");

// ── 방향키 = 즉시 이동, 진입한 방은 선택지 대기(아직 미해결) ──────────────
const atSafe = api.simulateStep(initial, 1, 0);
assert.equal(atSafe.currentId, "safe", "arrow moves in immediately");
assert.ok(atSafe.pending && atSafe.pending.roomId === "safe", "entered room presents choices");
assert.equal(atSafe.visited.includes("safe"), false, "room is not resolved until a choice is made");

// 마우스 클릭 이동도 동일한 결과.
assert.equal(api.simulateMoveTo(initial, "safe").currentId, "safe");

// 도달 불가 방향은 차단.
const blocked = api.simulateStep(initial, 0, -1); // (0,1) 위 = null
assert.equal(blocked.currentId, "start");
assert.equal(blocked.blocked, true);
assert.equal(api.simulateMoveTo(initial, "combat").currentId, "start", "cannot click a non-adjacent room");

// ── 선택지 확정 → 판정 (조심히 성공) ────────────────────────────────────
const careful = api.simulateChoose(atSafe, "careful", WIN);
assert.equal(careful.lastEvent.success, true);
assert.equal(careful.visited.includes("safe"), true, "resolving marks the room visited");
assert.equal(careful.pending, null);
assert.equal(careful.pendingLoot.parts, 2, "careful yields a reduced reward (x0.6)");
assert.equal(careful.integrity, 99);
assert.equal(careful.stability, 81);
assert.equal(careful.trust, 66, "careful (연민) raises trust");

// 진입 + 선택을 한 번에(방향키 후 확정).
const oneShot = api.simulateStep(initial, 1, 0, { choice: "careful", rng: () => 0 });
assert.equal(oneShot.currentId, "safe");
assert.equal(oneShot.pendingLoot.parts, 2);

// ── 강제 명령(착취): 성공률·보상↑, 정신력·신뢰 급감, 윤리 오염 ───────────
// (드론 방이 아닌 방에서 강제 = 즉시 판정 경로 그대로.)
const atRare = api.clone(careful);
Object.assign(atRare, { currentId: "rare", visited: ["start", "safe", "combat", "power"], pending: { roomId: "rare" } });
const forced = api.simulateChoose(atRare, "force", WIN);
assert.equal(forced.forced, 1);
assert.equal(forced.ethics, 13, "forcing contaminates ethics");
assert.equal(forced.trust, 57, "forcing costs the child's trust (-9)");
assert.equal(forced.mode, "grid", "forcing a non-combat room resolves instantly (no combat)");
assert.ok(forced.pendingLoot.parts > careful.pendingLoot.parts, "forcing yields the big reward");
assert.equal(forced.rightArm, 90, "force command costs right arm output by 10");
assert.equal(forced.lastEvent.rightArm, 10, "force result records right arm damage");

// ── 실패 시 HP 0 → 신체 붕괴(2단계: 재출력 대기) ────────────────────────
// (즉시 판정 경로 확인은 드론 아닌 방으로. 전투 중 붕괴는 아래 별도.)
const lowHp = api.clone(initial);
Object.assign(lowHp, { currentId: "rare", visited: ["start", "safe"], integrity: 8, stability: 70, pending: { roomId: "rare" } });
const bodyCollapse = api.simulateChoose(lowHp, "push", LOSE); // HP 크게 감소
assert.equal(bodyCollapse.collapseType, "body", "HP<=0 is 신체 붕괴");
assert.equal(bodyCollapse.gameOver, true, "붕괴는 gameOver=true 로 재출력 대기");
assert.equal(bodyCollapse.gameOverReason, "body");
assert.equal(bodyCollapse.reprints, 0, "재출력은 Z 입력(reprint) 전까진 일어나지 않는다");
assert.equal(bodyCollapse.mode, "grid", "붕괴 시 mode 정리");
assert.equal(bodyCollapse.lastEvent.collapsed, true, "collapse marks lastEvent so the result panel is suppressed");

// 붕괴 후 Z → 재출력: 기존 escalation 수치·의미 동일. 맵 유지, HOME 복귀.
const reprinted = api.simulateReprint(bodyCollapse);
assert.equal(reprinted.reprints, 1);
assert.equal(reprinted.integrity, 94, "HP recovery cap after 1 re-print (100 - 6)");
assert.equal(reprinted.stability, 75, "정신력 recovery cap after 1 re-print (90 - 15)");
assert.equal(reprinted.rightArm, 94, "right arm recovers to the same cap as HP after re-print");
assert.equal(reprinted.statusEvent, null, "re-print clears transient status portrait event");
assert.equal(reprinted.gameOver, false, "reprint clears gameOver");
assert.equal(reprinted.currentId, "start", "reprint returns to 회수 지점");
assert.deepEqual(reprinted.visited, ["start"], "reprint resets progress");
assert.equal(reprinted.mode, "grid");
assert.equal(reprinted.extracted, false, "re-print continues the run");

// ── 실패 시 정신력 0 → 자아 붕괴(2단계) → Z 재출력 ──────────────────────
const lowMind = api.clone(initial);
Object.assign(lowMind, { currentId: "memory", visited: ["start", "safe"], integrity: 80, stability: 15, pending: { roomId: "memory" } });
const mindCollapse = api.simulateChoose(lowMind, "push", LOSE);
assert.equal(mindCollapse.collapseType, "mind", "정신력<=0 is 자아 붕괴");
assert.equal(mindCollapse.gameOver, true);
assert.equal(mindCollapse.gameOverReason, "mind");
assert.equal(mindCollapse.reprints, 0, "no reprint until Z");
const mindReprinted = api.simulateReprint(mindCollapse);
assert.equal(mindReprinted.reprints, 1);
assert.equal(mindReprinted.stability, 75);

// ── 재출력 한계 초과 → 자아 소실 (진짜 종료) ───────────────────────────
const brink = api.clone(initial);
Object.assign(brink, { currentId: "memory", visited: ["start", "safe"], integrity: 80, stability: 10, reprints: 5, pending: { roomId: "memory" } });
const brinkCollapse = api.simulateChoose(brink, "push", LOSE);
assert.equal(brinkCollapse.gameOver, true, "붕괴 표시 먼저");
const lost = api.simulateReprint(brinkCollapse);
assert.equal(lost.reprints, 6);
assert.equal(lost.lost, true, "정신력 cap hits 0 → 자아 소실");
assert.equal(lost.extracted, true);
assert.equal(lost.gameOver, false, "자아 소실은 종료 상태(gameOver 아님)");

// ── 선택 전에는 다음 칸으로 이동할 수 없다 ──────────────────────────────
const stuck = api.simulateStep(atSafe, 0, -1); // safe(pending)에서 이동 시도
assert.equal(stuck.currentId, "safe", "cannot move on until a choice is made");
assert.equal(stuck.blocked, true);
assert.equal(api.simulateMoveTo(atSafe, "memory").currentId, "safe", "clicking another room is also locked while pending");
// 선택을 확정하면 이동이 풀린다.
const freed = api.simulateStep(api.simulateChoose(atSafe, "careful", WIN), 0, -1); // safe 해결 후 memory 로
assert.equal(freed.currentId, "memory", "resolving the choice unlocks movement");

// ── 안개 공개: 진입한 방을 해결하기 전엔 이웃이 가려진다 ─────────────────
// 시작(HOME, 미대기): 첫 이동 대상(safe)은 보이고, 먼 방(combat)은 가려짐.
assert.equal(api.isRevealed(initial, "start"), true, "HOME(current) is revealed");
assert.equal(api.isRevealed(initial, "safe"), true, "first move target is revealed at start (HOME has no pending)");
assert.equal(api.isRevealed(initial, "combat"), false, "a far cell stays fogged at start");

// safe 진입(대기, 선택 전): 현재+방문만 공개, 미방문 이웃은 가려짐.
assert.equal(api.isRevealed(atSafe, "safe"), true, "current room is revealed while pending");
assert.equal(api.isRevealed(atSafe, "start"), true, "visited HOME stays revealed while pending");
assert.equal(api.isRevealed(atSafe, "memory"), false, "neighbor hidden while the room is unresolved");
assert.equal(api.isRevealed(atSafe, "combat"), false, "neighbor hidden while the room is unresolved");

// safe 해결 후: 이웃이 드러난다.
const resolved = api.simulateChoose(atSafe, "careful", { rng: () => 0 });
assert.equal(resolved.pending, null, "resolving clears pending");
assert.equal(api.isRevealed(resolved, "memory"), true, "neighbor revealed once the room is resolved");
assert.equal(api.isRevealed(resolved, "combat"), true, "neighbor revealed once the room is resolved");

// ── 결과판: lastEvent 가 상황별 대사·보상을 함께 담는다 ─────────────────
const safeRoom = api.roomById("safe");

// 성공(조심히) → success 버킷 대사 + 성공 보상.
const safeWin = api.simulateChoose(atSafe, "careful", WIN);
assert.equal(safeWin.lastEvent.success, true);
assert.equal(safeWin.lastEvent.line, safeRoom.lines.success, "success picks the success line");
assert.deepEqual(safeWin.lastEvent.reward, safeRoom.reward, "success carries the room reward (자리표시)");

// 실패(밀어붙임) → fail 버킷 대사 + 보상 없음.
const safeLose = api.simulateChoose(atSafe, "push", LOSE);
assert.equal(safeLose.lastEvent.success, false);
assert.equal(safeLose.lastEvent.line, safeRoom.lines.fail, "fail picks the fail line");
assert.equal(safeLose.lastEvent.reward, null, "no reward on failure");

// 강제 명령 → 성공·실패 무관 force 버킷 대사(여기선 성공 rng).
const safeForce = api.simulateChoose(atSafe, "force", WIN);
assert.equal(safeForce.lastEvent.line, safeRoom.lines.force, "force always picks the force line");

// 강제 명령 + 실패라도 여전히 force 버킷.
const safeForceLose = api.simulateChoose(atSafe, "force", LOSE);
assert.equal(safeForceLose.lastEvent.line, safeRoom.lines.force, "force line regardless of outcome");
assert.equal(safeForceLose.lastEvent.reward, null, "no reward when the forced roll fails");

// 잠긴 격벽: force 만 제공 → force 버킷 대사.
const lockRoom = api.roomById("locked");
const atLock = api.clone(initial);
Object.assign(atLock, { currentId: "locked", visited: ["start", "safe", "combat"], pending: { roomId: "locked" } });
const lockForce = api.simulateChoose(atLock, "force", WIN);
assert.equal(lockForce.lastEvent.line, lockRoom.lines.force, "locked room uses the force line");
assert.equal(lockForce.rightArm, 90, "locked force success still costs right arm by 10");
const lockForceFail = api.simulateChoose(atLock, "force", LOSE);
assert.equal(lockForceFail.rightArm, 76, "locked barrier failure costs force 10 + barrier failure 14");
assert.equal(lockForceFail.lastEvent.rightArm, 24, "locked failure result records both right arm costs");

// ── 이동하면 결과판이 사라진다: lastEvent 클리어 + 방 해결 유지 ──────────
const afterMove = api.simulateStep(safeWin, 0, -1); // safe(해결) → memory
assert.equal(afterMove.currentId, "memory", "movement is free after resolving");
assert.equal(afterMove.lastEvent, null, "moving clears the result panel (lastEvent)");
assert.equal(afterMove.visited.includes("safe"), true, "the resolved room stays resolved");

// ── 붕괴 시엔 결과판을 띄우지 않는다(collapsed 표시만) ───────────────────
const collapsedEv = api.clone(initial);
Object.assign(collapsedEv, { currentId: "rare", visited: ["start", "safe"], integrity: 8, stability: 70, pending: { roomId: "rare" } });
const afterCollapse = api.simulateChoose(collapsedEv, "push", LOSE);
assert.equal(afterCollapse.collapseType, "body");
assert.equal(afterCollapse.gameOver, true, "붕괴는 gameOver 로 재출력 대기");
assert.equal(afterCollapse.lastEvent.collapsed, true, "collapse marks lastEvent so the result panel is suppressed");

// ── 회수: 해결 후 HOME 으로 돌아가 진입 = extract ───────────────────────
const backHome = api.simulateStep(careful, -1, 0); // safe -> HOME
assert.equal(backHome.currentId, "start");
assert.equal(backHome.extracted, true, "returning to HOME extracts");
assert.equal(backHome.securedLoot.parts, 2, "loot secured on extract");

// ── 전투 진입: 드론 방 '밀어붙임/강제' → mode="combat", 방 미해결 ─────────
const atDrone = api.clone(initial);
Object.assign(atDrone, { currentId: "combat", visited: ["start", "safe"], pending: { roomId: "combat" } });

// 밀어붙임 → 전투 진입(즉시 판정 없음, 방 미해결).
const pushCombat = api.simulateChoose(atDrone, "push", WIN);
assert.equal(pushCombat.mode, "combat", "drone room push launches combat");
assert.equal(pushCombat.pending, null, "choice strip closes on combat launch");
assert.equal(pushCombat.visited.includes("combat"), false, "drone room not resolved until combat won");
assert.equal(pushCombat.lastEvent, null, "no instant roll on combat launch");
assert.ok(pushCombat.combatCtx && pushCombat.combatCtx.roomId === "combat", "combat context remembers the room");
assert.equal(pushCombat.combatCtx.forced, false);
assert.equal(pushCombat.integrity, initial.integrity, "no HP loss just from entering combat");

// 강제 → 전투 진입하되 강제의 사회적 비용은 지금 치른다.
const forceCombat = api.simulateChoose(atDrone, "force", WIN);
assert.equal(forceCombat.mode, "combat", "drone room force launches combat");
assert.equal(forceCombat.combatCtx.forced, true);
assert.equal(forceCombat.forced, 1, "force still counts");
assert.equal(forceCombat.ethics, 13, "force still contaminates ethics on combat launch");
assert.equal(forceCombat.trust, 55, "force still costs trust on combat launch");
assert.equal(forceCombat.rightArm, 90, "force combat launch costs right arm by 10");
assert.equal(forceCombat.statusEvent.portraitKey, "combined", "force combat launch queues combined portrait event");
assert.equal(forceCombat.visited.includes("combat"), false, "still unresolved until combat won");

// 조심히 → 전투 없이 즉시 해결(기존).
const carefulCombat = api.simulateChoose(atDrone, "careful", WIN);
assert.equal(carefulCombat.mode, "grid", "careful (회피) does not launch combat");
assert.equal(carefulCombat.visited.includes("combat"), true, "careful resolves the room instantly");
assert.ok(carefulCombat.lastEvent && carefulCombat.lastEvent.success, "careful uses the instant roll");

// ── 전투 피해: 탄막(-8) / 접촉(-10) → integrity 감소, 0 이하 → 신체 붕괴 ──
const bulletHit = api.simulateCombatHit(pushCombat, "bullet");
assert.equal(bulletHit.integrity, pushCombat.integrity - 8, "bullet costs 8 HP");
assert.equal(bulletHit.rightArm, pushCombat.rightArm - 6, "combat bullet hit costs right arm by 6");
assert.equal(bulletHit.statusEvent.portraitKey, "hurt", "combat hit queues hurt portrait event");
assert.equal(bulletHit.mode, "combat", "hit does not end combat while HP remains");
const contactHit = api.simulateCombatHit(pushCombat, "contact");
assert.equal(contactHit.integrity, pushCombat.integrity - 10, "contact costs 10 HP");
assert.equal(contactHit.rightArm, pushCombat.rightArm - 6, "combat contact hit costs right arm by 6");

// HP 가 낮을 때 전투 피격 → 신체 붕괴(gameOver).
const combatLowHp = api.clone(pushCombat); combatLowHp.integrity = 6;
const combatDeath = api.simulateCombatHit(combatLowHp, "contact"); // -10 → <=0
assert.equal(combatDeath.integrity, 0);
assert.equal(combatDeath.collapseType, "body", "dying in combat is 신체 붕괴");
assert.equal(combatDeath.gameOver, true);
assert.equal(combatDeath.mode, "grid", "collapse tidies combat mode");

// ── 제압: resolveCombatWin → 드론 방 성공 해결, mode="grid" ──────────────
const droneRoom = api.roomById("combat");
const won = api.simulateResolveCombatWin(pushCombat);
assert.equal(won.mode, "grid", "winning combat returns to the grid");
assert.equal(won.visited.includes("combat"), true, "combat win resolves the drone room");
assert.equal(won.combatCtx, null, "combat context cleared");
assert.ok(won.lastEvent && won.lastEvent.success, "combat win shows a success result panel");
assert.equal(won.lastEvent.line, droneRoom.lines.success, "push win uses the success line");
assert.deepEqual(won.lastEvent.reward, droneRoom.reward, "combat win carries the room reward");
assert.ok(won.pendingLoot.power > 0, "combat win pays out the drone room loot");
assert.ok(won.stability < pushCombat.stability, "combat win charges a one-time 정신력 stress");

// 강제로 진입한 전투를 이기면 force 대사·보상.
const forceWon = api.simulateResolveCombatWin(forceCombat);
assert.equal(forceWon.lastEvent.line, droneRoom.lines.force, "forced combat win uses the force line");
assert.ok(forceWon.pendingLoot.parts > 0, "forced combat win pays the bigger reward (x1.4)");

// ── 그리드/전투 입력 격리(순수 층에서 확인 가능한 부분) ──────────────────
// 전투 중엔 이동/선택이 무시된다.
const noMove = api.simulateStep(pushCombat, 0, 1);
assert.equal(noMove.currentId, "combat", "movement ignored while in combat");
assert.equal(noMove.mode, "combat");
const noChoose = api.simulateChoose(pushCombat, "careful", WIN);
assert.deepEqual(noChoose.mode, "combat", "choose ignored while in combat (no pending)");

// ── 반동 점프(X): 조준의 '반대'로 튕긴다 — 앞으로 대시가 아니다 ──────────
// recoilDir 은 항상 shot 방향의 정규화된 반대 벡터.
assert.deepEqual(api.recoilDirFor(1, 0), { x: -1, y: 0 }, "shot right → recoil left");
assert.deepEqual(api.recoilDirFor(-1, 0), { x: 1, y: 0 }, "shot left → recoil right");
assert.deepEqual(api.recoilDirFor(0, -1), { x: 0, y: 1 }, "shot up(screen -y) → recoil down(+y)");
assert.deepEqual(api.recoilDirFor(0, 1), { x: 0, y: -1 }, "shot down(+y) → recoil up(-y)");
{
  // 대각선도 정규화된 반대 방향.
  const d = api.recoilDirFor(1, -1);
  assert.ok(d.x < 0 && d.y > 0, "diagonal shot up-right → recoil down-left");
  assert.ok(Math.abs(Math.hypot(d.x, d.y) - 1) < 1e-9, "recoil dir is normalized");
}

const T = api.combatTuning;
assert.ok(T.recoilForce > 14, "recoil impulse is stronger than a normal jump (14)");

{
  const bodyRight = api.getCombatRecoilBodyDirection({ ArrowRight: true }, -1);
  assert.deepEqual(bodyRight, { x: 1, y: 0 }, "ArrowRight is the desired body recoil direction");
  const shotFromRight = api.getKeyboardShotDirection({ ArrowRight: true }, -1);
  assert.deepEqual(shotFromRight, { x: -1, y: 0 }, "ArrowRight fires the shot left so the body recoils right");
  const bodyUp = api.getCombatRecoilBodyDirection({ ArrowUp: true }, 1);
  assert.deepEqual(bodyUp, { x: 0, y: -1 }, "ArrowUp is the desired body recoil direction");
  const shotFromUp = api.getKeyboardShotDirection({ ArrowUp: true }, 1);
  assert.deepEqual(shotFromUp, { x: 0, y: 1 }, "ArrowUp fires the shot down so the body recoils up");
  const jumpOnly = api.getKeyboardShotDirection({ KeyW: true }, -1);
  assert.deepEqual(jumpOnly, { x: 1, y: 0 }, "KeyW is jump input; no arrow means shot opposite facing");
  const downLeft = api.getKeyboardShotDirection({ ArrowLeft: true, ArrowDown: true }, 1);
  assert.ok(downLeft.x > 0 && downLeft.y < 0, "mixed keyboard recoil direction fires the opposite shot");
  assert.ok(Math.abs(Math.hypot(downLeft.x, downLeft.y) - 1) < 1e-9, "keyboard shot direction is normalized");
  const fallback = api.getKeyboardShotDirection({}, -1);
  assert.deepEqual(fallback, { x: 1, y: 0 }, "no direction shoots opposite facing so recoil follows facing");
}

// 오른쪽으로 쏘면 몸은 왼쪽으로 튕긴다 → vx 가 더 음수(조준과 반대). 앞으로 대시면 vx 가 양수가 됨(금지).
{
  const r = api.applyRecoilVelocity(0, 0, 1, 0);
  assert.ok(r.vx < 0, "shot right flings the body LEFT (opposite), not a forward dash");
  assert.equal(r.vx, -T.recoilForce, "additive recoil impulse (no prior velocity)");
}
// 이미 오른쪽으로 이동 중이어도, 오른쪽으로 쏘면 반동이 그 속도를 깎아 더 음의 방향으로 민다.
{
  const before = 4.2;                                   // moveSpeed 로 우측 이동 중
  const r = api.applyRecoilVelocity(before, 0, 1, 0);
  assert.ok(r.vx < before, "recoil always pushes AGAINST the shot dir, even mid-move");
  assert.equal(r.vx, before - T.recoilForce, "recoil is additive to current velocity");
}
// 위로 쏘면(화면 -y) 몸은 아래로(+y) 튕긴다. (아래 상한 maxRecoilFall 로 클램프)
{
  const r = api.applyRecoilVelocity(0, 0, 0, -1);
  assert.ok(r.vy > 0, "shot up(screen) flings the body DOWN (+y)");
  assert.equal(r.vy, Math.min(T.recoilForce, T.maxRecoilFall), "downward recoil = +recoilForce clamped to maxRecoilFall");
}
// 아래로 쏘면 위로(-y) 튕긴다.
{
  const r = api.applyRecoilVelocity(0, 0, 0, 1);
  assert.ok(r.vy < 0, "shot down flings the body UP (-y)");
}
// 반동은 결코 조준과 같은 방향이 아니다: 반동 성분 부호가 shot 부호와 반대(또는 0).
for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]]) {
  const d = api.recoilDirFor(sx, sy);
  assert.ok(sx === 0 || Math.sign(d.x) === -Math.sign(sx), `recoil x opposes shot x for (${sx},${sy})`);
  assert.ok(sy === 0 || Math.sign(d.y) === -Math.sign(sy), `recoil y opposes shot y for (${sx},${sy})`);
}
// 클램프 상한 준수: 큰 초기 속도 + 반동이 상한을 넘지 않는다.
{
  const capH = api.applyRecoilVelocity(-999, 0, 1, 0);
  assert.equal(capH.vx, -T.maxRecoilH, "horizontal recoil clamped to -maxRecoilH");
  const capUp = api.applyRecoilVelocity(0, -999, 0, 1);   // 위로 쏘지 않았지만 위 성분 상한 검증
  assert.equal(capUp.vy, -T.maxRecoilUp, "upward velocity clamped to -maxRecoilUp");
  const capFall = api.applyRecoilVelocity(0, 999, 0, -1);
  assert.equal(capFall.vy, T.maxRecoilFall, "downward velocity clamped to +maxRecoilFall");
}

// Portable combat physics: deterministic, seconds-based, no rAF required.
assert.equal(api.approach(0, 10, 4), 4, "approach moves upward by amt");
assert.equal(api.approach(9, 10, 4), 10, "approach clamps upward at target");
assert.equal(api.approach(10, 0, 4), 6, "approach moves downward by amt");
assert.equal(api.approach(1, 0, 4), 0, "approach clamps downward at target");

{
  const sim = api.createCombatState();
  assert.equal("mouseX" in sim.input, false, "combat does not store mouse aim x");
  assert.equal("mouseY" in sim.input, false, "combat does not store mouse aim y");
  api.stepCombatPhysics(sim, { jumpPressed: true }, 0);
  assert.equal(sim.player.vy, T.jumpVelocity, "jump sets vy=-920 before gravity on dash-free frame");
  assert.equal(sim.player.onGround, false, "jump leaves the ground");
}

{
  const sim = api.createCombatState();
  for (let i = 0; i < 9; i += 1) {
    api.stepCombatPhysics(sim, { moveAxis: 1, sprintHeld: true }, T.sprintBuildTime / 9);
  }
  assert.equal(sim.player.sprintCharge, 1, "Shift hold builds sprint charge with movement");
  assert.ok(sim.player.vx > T.runSpeed, "sprint target exceeds run speed");
}

{
  const sim = api.createCombatState();
  sim.player.vx = T.slideMinSpeed;
  api.stepCombatPhysics(sim, { moveAxis: 1, crouchPressed: true, crouchHeld: true }, 0);
  assert.equal(sim.player.height, T.crouchHeight, "S/Down starts crouch-height slide");
  assert.ok(sim.player.slideTimer > 0, "slide timer starts from crouch press at speed");
  assert.ok(Math.abs(sim.player.vx) > T.slideMinSpeed, "slide preserves and boosts speed");
}

{
  const sim = api.createCombatState();
  api.stepCombatPhysics(sim, { crouchHeld: true }, 0);
  assert.equal(sim.player.height, T.crouchHeight, "holding S/Down crouches on ground");
  api.stepCombatPhysics(sim, { crouchHeld: false }, 0);
  assert.equal(sim.player.height, T.playerH, "releasing S/Down exits crouch");
}

{
  const sim = api.createCombatState();
  sim.player.y -= 20;
  sim.player.onGround = false;
  api.stepCombatPhysics(sim, {}, 0.016);
  assert.equal(Number(sim.player.vy.toFixed(3)), Number((T.gravity * 0.016).toFixed(3)), "gravity integrates in px/s^2");
}

{
  const sim = api.createCombatState();
  api.startCombatDash(sim, 1);
  api.stepCombatPhysics(sim, {}, 0.033);
  api.stepCombatPhysics(sim, {}, T.dashWindup - 0.033);
  api.stepCombatPhysics(sim, {}, 0.001);
  assert.ok(Math.abs(sim.player.vx - T.dashSpeed) < 1e-6, "dash active speed is 124/0.095 px/s");
  assert.ok(Math.abs(T.dashSpeed - 1305.2631578947369) < 1e-9, "dash speed matches portable spec");
}

{
  const sim = api.createCombatState();
  sim.player.y -= 20;
  sim.player.onGround = false;
  api.startCombatDash(sim, 0, -1);
  api.stepCombatPhysics(sim, {}, 0.033);
  api.stepCombatPhysics(sim, {}, T.dashWindup - 0.033);
  api.stepCombatPhysics(sim, {}, 0.001);
  assert.ok(sim.player.vy < 0, "air dash can use ArrowUp direction");
  assert.ok(Math.abs(sim.player.vy + T.dashSpeed) < 1e-6, "directional air dash uses main dash speed");
}

{
  const sim = api.createCombatState();
  api.stepCombatPhysics(sim, {
    firePressed: true,
    shotDir: api.getKeyboardShotDirection({ ArrowRight: true }, sim.player.facing),
  }, 0);
  assert.equal(sim.player.vx, T.recoilForce, "Right+X recoils the body right in the main-game control model");
  assert.equal(sim.shots.length, 1, "keyboard fire creates a shot effect");
  assert.equal(sim.rightArmDamageQueued, 1, "each X recoil queues right arm damage by 1");
}

{
  const sim = api.createCombatState();
  api.stepCombatPhysics(sim, {
    firePressed: true,
    shotDir: api.getKeyboardShotDirection({ ArrowLeft: true }, sim.player.facing),
  }, 0);
  assert.equal(sim.player.vx, -T.recoilForce, "Left+X fires right and recoils the body left");
  assert.equal(sim.enemy.stagger, 100 - T.shotStaggerDamage, "Left+X shoots the right-side drone");
}

{
  const sim = api.createCombatState();
  const fired = api.performCombatRecoilShot(sim, { x: 1, y: 0 });
  assert.equal(sim.player.vx, -T.recoilForce, "recoil shot right pushes body left");
  assert.equal(sim.rightArmDamageQueued, 1, "manual recoil shot queues right arm damage by 1");
  assert.deepEqual(fired.hits.map((hit) => hit.source), ["shot"], "shot segment hits the drone in the aim direction");
  assert.equal(sim.enemy.stagger, 100 - T.shotStaggerDamage, "shot hit reduces stagger");
  api.stepCombatPhysics(sim, { moveAxis: 1, dashPressed: true }, 0.016);
  assert.equal(sim.player.dashWindupTimer, 0, "dash input ignored during recoil lock");
  assert.ok(sim.player.vx < -T.recoilForce + 20, "movement does not overwrite recoil inertia during lock");
  assert.equal(sim.player.recoilMovementLocked, true, "recoil lock remains active inside recoil timer");
}

{
  const sim = api.createCombatState();
  Object.assign(sim.enemy, {
    x: 160,
    y: 100,
    vx: 0,
    patrolLeft: 160,
    patrolRight: 160,
    stagger: 100,
  });
  const fired = api.performCombatRecoilShot(sim, { x: 1, y: 0 });
  assert.deepEqual(fired.hits.map((hit) => hit.source), ["blast"], "close blast can hit a target outside the shot line");
  assert.equal(sim.enemy.stagger, 100 - T.blastStaggerDamage, "blast hit reduces stagger");
}

{
  const sim = api.createCombatState();
  Object.assign(sim.enemy, {
    x: 10,
    y: T.floor - T.enemyH,
    vx: 0,
    patrolLeft: 10,
    patrolRight: 10,
    stagger: 100,
  });
  const fired = api.performCombatRecoilShot(sim, { x: 1, y: 0 });
  assert.equal(fired.hits.length, 0, "recoil body path starts with no shot/blast hit");
  api.stepCombatPhysics(sim, { applyHit: false }, 0.033);
  assert.ok(
    sim.player.x < sim.enemy.x + sim.enemy.width && sim.player.x + sim.player.width > sim.enemy.x,
    "recoil movement overlaps the enemy body"
  );
  assert.equal(sim.enemy.stagger, 100, "body overlap during recoil is not an attack hit");
}

console.log("signal residue prototype validation passed");

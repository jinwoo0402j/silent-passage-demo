import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
require(path.join(root, "signal-residue.js"));

const api = globalThis.SignalResidue;
assert.ok(api, "SignalResidue API should exist");

function resetWorld() {
  api.setWorld(api.normalizeWorld(api.DEFAULT_WORLD).world, "embedded");
}

// ── 월드 정규화 ─────────────────────────────────────────────────────────
{
  const n = api.normalizeWorld(api.DEFAULT_WORLD);
  assert.equal(n.ok, true, "DEFAULT_WORLD normalizes ok");
  assert.equal(n.errors.length, 0, "DEFAULT_WORLD has no normalization warnings");

  assert.equal(api.normalizeWorld(null).ok, false, "null world fails");
  assert.equal(api.normalizeWorld({ rooms: [] }).ok, false, "empty rooms fails");
  assert.equal(
    api.normalizeWorld({ rooms: [{ id: "a", x: 0, y: 0 }] }).ok, false,
    "missing startRoomId fails"
  );
  assert.equal(
    api.normalizeWorld({
      meta: { startRoomId: "a" },
      rooms: [{ id: "a", x: 0, y: 0 }, { id: "a", x: 1, y: 0 }]
    }).ok, false,
    "duplicate room id fails"
  );
  assert.equal(
    api.normalizeWorld({
      meta: { startRoomId: "a" },
      rooms: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 0, y: 0 }]
    }).ok, false,
    "coordinate overlap fails"
  );
  assert.equal(
    api.normalizeWorld({
      meta: { startRoomId: "a" },
      rooms: [{ id: "a", x: -1, y: 0 }]
    }).ok, false,
    "negative coords fail"
  );

  // 소프트 보정: 스케줄 불량 참조 → null + errors, 무선택지 장면 → 확인 주입, 효과 강제.
  const soft = api.normalizeWorld({
    meta: { startRoomId: "a", startSlot: 99 },
    rooms: [{
      id: "a", x: 0, y: 0,
      actions: [{ label: "조사", type: "scene", scene: { lines: ["줄"], choices: [] } }]
    }],
    npcs: [{
      id: "n1",
      schedule: { "0": "ghost-room", "1": "a" },
      actions: [{ id: "t", label: "말", type: "scene",
        scene: { lines: [], choices: [{ text: "x", effects: { hp: "3", junk: 9 } }] } }]
    }]
  });
  assert.equal(soft.ok, true, "soft issues still normalize ok");
  assert.ok(soft.errors.length >= 3, "soft issues are recorded");
  assert.equal(soft.world.meta.startSlot, 0, "out-of-range startSlot coerced to 0");
  assert.equal(soft.world.npcs[0].schedule["0"], null, "broken schedule ref coerced to null");
  assert.equal(soft.world.npcs[0].schedule["1"], "a", "valid schedule ref kept");
  const roomAction = soft.world.rooms[0].actions[0];
  assert.equal(roomAction.scene.choices.length, 1, "choice-less scene gets a default choice");
  assert.equal(roomAction.scene.choices[0].text, "확인");
  const npcChoice = soft.world.npcs[0].actions[0].scene.choices[0];
  assert.equal(npcChoice.effects.hp, 3, "string effect coerced to number");
  assert.equal("junk" in npcChoice.effects, false, "unknown effect key dropped");
  assert.deepEqual(Object.keys(npcChoice.effects).sort(), ["clue", "hp", "mind", "parts", "power"],
    "effects always carry the 5 keys");
}

// ── 정규화 보정: 중복 행동 id / 불량 kind ────────────────────────────────
{
  const fixed = api.normalizeWorld({
    meta: { startRoomId: "a" },
    rooms: [{
      id: "a", x: 0, y: 0, kind: "bad kind!",
      actions: [
        { id: "dup", label: "일", type: "scene", scene: { lines: [], choices: [] } },
        { id: "dup", label: "이", type: "scene", scene: { lines: [], choices: [] } }
      ]
    }]
  });
  assert.equal(fixed.ok, true);
  assert.equal(fixed.world.rooms[0].kind, "safe", "invalid kind coerced to safe (CSS class safety)");
  const ids = fixed.world.rooms[0].actions.map((a) => a.id);
  assert.deepEqual(ids, ["dup", "dup-2"], "duplicate action ids get suffixed so both stay reachable");
  assert.ok(fixed.errors.some((e) => e.includes("중복 행동 id")), "dedupe is recorded");
}

// ── 내장 월드 ↔ 배포 파일 동일성 ─────────────────────────────────────────
{
  const fileRaw = JSON.parse(readFileSync(path.join(root, "world", "locations.json"), "utf8"));
  const fromFile = api.normalizeWorld(fileRaw);
  assert.equal(fromFile.ok, true, "world/locations.json normalizes ok");
  assert.deepEqual(fromFile.world, api.normalizeWorld(api.DEFAULT_WORLD).world,
    "world/locations.json must stay content-identical to DEFAULT_WORLD");
}

// ── 구조 / 초기 상태 ─────────────────────────────────────────────────────
resetWorld();
assert.equal(api.getWorld().rooms.length, 2, "only start + safe remain");
assert.equal(api.isAdjacent(api.roomById("start"), api.roomById("safe")), true);

const initial = api.createState();
assert.equal(initial.currentId, "start");
assert.equal(initial.day, 1);
assert.equal(initial.slot, 0);
assert.equal(initial.integrity, 100, "HP starts at 100");
assert.equal(initial.stability, 82, "정신력 starts at 82");
assert.deepEqual(initial.loot, { parts: 0, power: 0, clue: 0 });
assert.equal(initial.scene, null);
assert.equal(initial.location, null, "boot starts on the grid, not inside a location");
assert.equal(initial.statusEvent, null);

// ── 대사 판별(타이핑 연출 대상) — 여는 따옴표 시작 = 대사, 지문 = 즉시 표시 ──
assert.equal(api.isDialogueLine("“……아빠, 듣고 있어요?”"), true, "curly-quote line is speech");
assert.equal(api.isDialogueLine('"큰따옴표 대사"'), true, "straight-quote line is speech");
assert.equal(api.isDialogueLine("「기록된 문장」"), true, "corner-bracket line is speech");
assert.equal(api.isDialogueLine("단말이 지난 교신 기록을 되감는다."), false, "narration is not speech");
assert.equal(api.isDialogueLine("  “공백 뒤 따옴표”"), true, "leading whitespace is trimmed");

// 도착 연출을 소진해 허브까지 진행.
function toHub(s) {
  while (s.location && s.location.phase === "arrival") s = api.simulateAdvanceLocation(s);
  return s;
}
// 허브에서 나가 격자로 복귀(도착 연출이 남아 있으면 먼저 소진).
function backToGrid(s) {
  return api.simulateExitLocation(toHub(s));
}

// ── 이동 = 시간 1슬롯, 진입 즉시 visited + 장소 씬 ───────────────────────
const atSafe = api.simulateStep(initial, 1, 0);
assert.equal(atSafe.currentId, "safe", "arrow moves in immediately");
assert.equal(atSafe.slot, 1, "moving costs one slot");
assert.equal(atSafe.visited.includes("safe"), true, "room is visited on entry");
assert.equal(atSafe.blocked, false);
const atSafeHub = toHub(atSafe);

// 마우스 클릭 이동도 동일.
assert.equal(api.simulateMoveTo(initial, "safe").currentId, "safe");
assert.equal(api.simulateMoveTo(initial, "safe").slot, 1, "click move also costs a slot");

// 도달 불가 방향은 차단(시간 소모 없음).
const blocked = api.simulateStep(initial, 0, -1);
assert.equal(blocked.currentId, "start");
assert.equal(blocked.blocked, true);
assert.equal(blocked.slot, 0, "blocked move costs no time");

// 날짜 롤오버: 슬롯 4개를 넘기면 다음 날 아침. (이동마다 장소 씬을 나가야 다음 이동 가능)
{
  let s = api.createState();
  for (let i = 0; i < 4; i += 1) s = backToGrid(api.simulateStep(s, i % 2 === 0 ? 1 : -1, 0));
  assert.equal(s.day, 2, "after 4 slot-costing moves a new day starts");
  assert.equal(s.slot, 0);
  assert.ok(s.log.some((line) => line.includes("2일차")), "day rollover is logged");
}

// ── 장소 씬: 이동 → 도착 연출 → 허브 → 나가기 ───────────────────────────
{
  // arrival 정규화: 빈/비문자 줄 제거, 필드 없으면 [].
  const arr = api.normalizeWorld({
    meta: { startRoomId: "a" },
    rooms: [{ id: "a", x: 0, y: 0, arrival: ["한 줄", 3, ""] }, { id: "b", x: 1, y: 0 }]
  });
  assert.equal(arr.ok, true);
  assert.deepEqual(arr.world.rooms[0].arrival, ["한 줄"], "arrival keeps only non-empty strings");
  assert.deepEqual(arr.world.rooms[1].arrival, [], "missing arrival normalizes to []");

  // 진입 = 도착 연출(arrival) 스냅샷.
  assert.ok(atSafe.location, "entering a room opens the location scene");
  assert.equal(atSafe.location.roomId, "safe");
  assert.equal(atSafe.location.phase, "arrival");
  assert.equal(atSafe.location.lines.length, 2, "safe room has 2 arrival lines");
  assert.equal(atSafe.location.lineIndex, 0);

  // 도착 연출 중엔 행동 시작·나가기 불가.
  const early = api.simulateAction(atSafe, { npcId: null, actionId: "safe-shelf" });
  assert.equal(early.scene, null, "cannot start actions during arrival");
  assert.ok(api.simulateExitLocation(atSafe).location, "cannot exit during arrival");

  // Z 진행 — 시간 소모 없음, 마지막 줄을 넘기면 허브.
  let s = api.simulateAdvanceLocation(atSafe);
  assert.equal(s.location.phase, "arrival");
  assert.equal(s.location.lineIndex, 1);
  s = api.simulateAdvanceLocation(s);
  assert.equal(s.location.phase, "hub", "past last arrival line → hub");
  assert.equal(s.slot, atSafe.slot, "arrival advance costs no time");

  // 체류 중 이동 잠금(시간 소모 없음).
  const stuck = api.simulateStep(s, -1, 0);
  assert.equal(stuck.currentId, "safe");
  assert.equal(stuck.blocked, true);
  assert.equal(stuck.slot, s.slot, "blocked move in location costs no time");

  // 나가기 = 격자 복귀, 시간 소모 없음.
  const out = api.simulateExitLocation(s);
  assert.equal(out.location, null, "exit returns to the grid");
  assert.equal(out.slot, s.slot, "exit costs no time");
  assert.equal(out.currentId, "safe");

  // 격자에서 재입장(무료) — 연출 생략, 허브 직행.
  const back = api.simulateEnterLocation(out);
  assert.equal(back.location.phase, "hub", "re-entry skips arrival");
  assert.equal(back.slot, out.slot, "re-entry costs no time");

  // arrival 없는 방은 desc 한 줄 폴백; 둘 다 없으면 즉시 허브.
  const bare = api.normalizeWorld({
    meta: { startRoomId: "a", slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 0, desc: "설명 한 줄" }]
  });
  assert.equal(bare.ok, true);
  api.setWorld(bare.world);
  const s0 = api.createState();
  const atB = api.simulateStep(s0, 1, 0);
  assert.equal(atB.location.phase, "arrival", "desc-only room still plays arrival");
  assert.deepEqual(atB.location.lines, ["설명 한 줄"], "desc fallback is a single line");
  const backA = api.simulateStep(api.simulateExitLocation(api.simulateAdvanceLocation(atB)), -1, 0);
  assert.equal(backA.location.phase, "hub", "no arrival + no desc → hub immediately");
  resetWorld();
}

// ── 허브 체류: 연속 상호작용 · NPC 스케줄 갱신 · 날짜 롤오버 ──────────────
{
  // atSafeHub: 창고 · 낮(slot 1) — 노인 있음. 상호작용이 슬롯을 넘기면 노인은 start 로 이동.
  let s = api.simulateAction(atSafeHub, { npcId: "npc-scav", actionId: "scav-talk" });
  s = api.simulateAdvanceScene(s);
  s = api.simulateAdvanceScene(s);
  s = api.simulateSceneChoice(s, 0);
  s = api.simulateCloseScene(s);
  assert.ok(s.location && s.location.phase === "hub", "closing a scene returns to the hub");
  assert.ok(s.lastResult, "hub keeps the last result");
  assert.deepEqual(api.availableActions(s).map((a) => a.actionId), ["safe-shelf", "safe-drone"],
    "NPC who left this slot disappears from the hub");
  const gone = api.simulateAction(s, { npcId: "npc-scav", actionId: "scav-talk" });
  assert.equal(gone.scene, null, "cannot start an action on a departed NPC");

  // 같은 체류에서 두 번째 상호작용 즉시 가능. 나가기는 lastResult 를 지우지 않는다.
  const again = api.simulateAction(s, { npcId: null, actionId: "safe-shelf" });
  assert.ok(again.scene, "second interaction starts without leaving");
  const left = api.simulateExitLocation(s);
  assert.ok(left.lastResult, "exit keeps the result panel");

  // 허브에서 슬롯을 계속 소모하면 날짜가 넘어간다(체류 유지).
  let d = api.clone(atSafeHub);
  for (let i = 0; i < 3; i += 1) {
    d = api.simulateAction(d, { npcId: null, actionId: "safe-shelf" });
    d = api.simulateAdvanceScene(d);
    d = api.simulateSceneChoice(d, 0);
    d = api.simulateCloseScene(d);
  }
  assert.equal(d.day, 2, "hub interactions roll the day over");
  assert.ok(d.location && d.location.phase === "hub", "still in the hub after rollover");
}

// ── 안개 공개: 현재 / 방문 / 인접 ────────────────────────────────────────
{
  const wide = api.normalizeWorld({
    meta: { startRoomId: "a", slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "a", x: 0, y: 0 }, { id: "b", x: 1, y: 0 }, { id: "c", x: 2, y: 0 }
    ]
  });
  assert.equal(wide.ok, true);
  api.setWorld(wide.world);
  const s = api.createState();
  assert.equal(api.isRevealed(s, "a"), true, "current room revealed");
  assert.equal(api.isRevealed(s, "b"), true, "adjacent room revealed");
  assert.equal(api.isRevealed(s, "c"), false, "far room fogged");
  const moved = api.simulateStep(s, 1, 0);
  assert.equal(api.isRevealed(moved, "c"), true, "fog lifts as you approach");
  assert.equal(api.isRevealed(moved, "a"), true, "visited room stays revealed");
  resetWorld();
}

// ── NPC 스케줄 조회 ─────────────────────────────────────────────────────
{
  const s0 = api.createState();                      // 아침
  assert.deepEqual(api.npcsInRoom(s0, "safe").map((n) => n.id), ["npc-scav"], "아침: 창고");
  assert.deepEqual(api.npcsInRoom(s0, "start").map((n) => n.id), [], "아침: 회수 지점 비어 있음");
  const s2 = api.clone(s0); s2.slot = 2;             // 저녁
  assert.deepEqual(api.npcsInRoom(s2, "start").map((n) => n.id), ["npc-scav"], "저녁: 회수 지점");
  const s3 = api.clone(s0); s3.slot = 3;             // 밤
  assert.deepEqual(api.npcsInRoom(s3, "safe").map((n) => n.id), [], "밤: 부재");
  assert.deepEqual(api.npcsInRoom(s3, "start").map((n) => n.id), [], "밤: 부재");
}

// ── 행동 목록: 장소 행동 먼저, 그다음 NPC — 시간대 따라 변함 ───────────────
{
  const acts = api.availableActions(atSafe);         // 창고 · 낮 (노인 있음)
  assert.deepEqual(acts.map((a) => a.actionId), ["safe-shelf", "safe-drone", "scav-talk"],
    "room actions first, then present NPC actions");
  assert.equal(acts[2].npcName, "고물상 노인");
  assert.equal(acts[1].type, "combat");

  const night = api.clone(atSafe); night.slot = 3;   // 밤 — 노인 부재
  assert.deepEqual(api.availableActions(night).map((a) => a.actionId), ["safe-shelf", "safe-drone"],
    "absent NPC's actions disappear");

  const home = api.createState();                    // 회수 지점 · 아침
  assert.deepEqual(api.availableActions(home).map((a) => a.actionId), ["start-log"]);
}

// ── 장면 흐름: lines → choices → 효과+시간 → result → close ──────────────
{
  let s = api.simulateAction(atSafeHub, { npcId: "npc-scav", actionId: "scav-talk" });
  assert.ok(s.scene, "scene opens");
  assert.equal(s.scene.phase, "lines");
  assert.equal(s.scene.lines.length, 2);
  assert.equal(s.slot, atSafeHub.slot, "starting a scene costs no time yet");

  // 장면 중 이동 잠금.
  const stuck = api.simulateStep(s, -1, 0);
  assert.equal(stuck.currentId, "safe", "cannot move mid-scene");
  assert.equal(stuck.blocked, true);

  s = api.simulateAdvanceScene(s);
  assert.equal(s.scene.phase, "lines", "still lines after first advance");
  s = api.simulateAdvanceScene(s);
  assert.equal(s.scene.phase, "choices", "past last line → choices");

  const chosen = api.simulateSceneChoice(s, 0);      // 구역 소식: clue +1
  assert.equal(chosen.scene.phase, "result");
  assert.equal(chosen.loot.clue, atSafeHub.loot.clue + 1, "choice effects applied");
  assert.equal(chosen.slot, s.slot + 1, "resolving a choice costs one slot");
  assert.equal(chosen.scene.resultText, "“동쪽 격벽 너머, 밤엔 불빛이 돈다더라.”");

  const closed = api.simulateCloseScene(chosen);
  assert.equal(closed.scene, null, "scene closes");
  assert.ok(closed.lastResult, "result panel data kept");
  assert.equal(closed.lastResult.text, chosen.scene.resultText);

  // 다음 이동이 결과판을 지운다. (이동은 허브를 나간 뒤에만 가능)
  const movedOn = api.simulateStep(api.simulateExitLocation(closed), -1, 0);
  assert.equal(movedOn.lastResult, null, "moving clears the result panel");
}

// ── 소모형 선택지: 재고 없으면 선택 불가 (공짜 소모 방지) ──────────────────
{
  let s = api.clone(atSafeHub);                       // parts 0
  s = api.simulateAction(s, { npcId: "npc-scav", actionId: "scav-talk" });
  s = api.simulateAdvanceScene(s);
  s = api.simulateAdvanceScene(s);
  const before = api.clone(s);
  s = api.simulateSceneChoice(s, 1);                  // 부품 나눠 주기: parts -1, mind +3
  assert.equal(s.scene.phase, "choices", "unaffordable choice is rejected");
  assert.equal(s.stability, before.stability, "no free +정신력 without the parts");
  assert.equal(s.slot, before.slot, "rejected choice costs no time");

  let rich = api.clone(atSafeHub); rich.loot.parts = 2;
  rich = api.simulateAction(rich, { npcId: "npc-scav", actionId: "scav-talk" });
  rich = api.simulateAdvanceScene(rich);
  rich = api.simulateAdvanceScene(rich);
  rich = api.simulateSceneChoice(rich, 1);
  assert.equal(rich.loot.parts, 1, "affordable choice deducts the cost");
  assert.equal(rich.stability, atSafeHub.stability + 3, "and pays the benefit");
}

// ── sceneBySlot: 시간대 전용 장면 ────────────────────────────────────────
{
  const evening = api.createState();                 // 저녁의 회수 지점 — 노인이 내려와 있다
  evening.slot = 2;
  const hub = api.simulateEnterLocation(evening);    // 재입장으로 허브 진입
  const s = api.simulateAction(hub, { npcId: "npc-scav", actionId: "scav-talk" });
  assert.ok(s.scene, "scene opens from slot override");
  assert.equal(s.scene.lines[0], "저녁, 노인은 회수 지점 근처까지 내려와 있다.",
    "slot 2 uses the sceneBySlot override");
  assert.equal(s.scene.choices[0].text, "왜 밤을 피하냐고 묻는다");
}

// 부재 NPC 의 행동은 시작할 수 없다.
{
  const night = api.clone(atSafeHub); night.slot = 3;
  const s = api.simulateAction(night, { npcId: "npc-scav", actionId: "scav-talk" });
  assert.equal(s.scene, null, "cannot talk to an absent NPC");
}

// ── 전투: 데이터 트리거 → 승리 시 win 효과 + 시간 소모 → 허브 복귀 ────────
{
  const launched = api.simulateAction(atSafeHub, { npcId: null, actionId: "safe-drone" });
  assert.equal(launched.mode, "combat", "combat action launches combat");
  assert.equal(launched.scene, null);
  assert.ok(launched.location, "combat from the hub keeps the location context");
  assert.equal(launched.slot, atSafeHub.slot, "combat launch costs no time yet");
  assert.deepEqual(launched.combatCtx.win.effects, { hp: 0, mind: -4, parts: 3, power: 6, clue: 0 },
    "combat context carries the win payload");

  // 전투 중 그리드 입력 무시.
  const noMove = api.simulateStep(launched, -1, 0);
  assert.equal(noMove.currentId, "safe", "movement ignored in combat");
  const noAct = api.simulateAction(launched, { npcId: null, actionId: "safe-shelf" });
  assert.equal(noAct.scene, null, "actions ignored in combat");

  const won = api.simulateResolveCombatWin(launched);
  assert.equal(won.mode, "grid", "winning leaves combat mode");
  assert.ok(won.location && won.location.phase === "hub", "winning returns to the location hub");
  assert.equal(won.location.roomId, "safe");
  assert.equal(won.combatCtx, null);
  assert.equal(won.loot.power, atSafeHub.loot.power + 6, "win effects pay out");
  assert.equal(won.loot.parts, atSafeHub.loot.parts + 3);
  assert.equal(won.stability, atSafeHub.stability - 4, "win effects can also cost 정신력");
  assert.equal(won.slot, atSafeHub.slot + 1, "combat resolution costs one slot");
  assert.equal(won.lastResult.text, "드론이 멎었다. 코어에서 전력 셀을 뽑아냈다.");

  // 승리 대가로 정신력 0 → 자아 한계.
  const brittle = api.clone(launched); brittle.stability = 4;
  const grim = api.simulateResolveCombatWin(brittle);
  assert.equal(grim.gameOver, true, "win costs can trigger game over");
  assert.equal(grim.gameOverReason, "mind");
  assert.equal(grim.location, null, "game over clears the location context");
}

// ── 전투 피해: 탄막 -8 / 접촉 -10, 0 이하 → 신체 한계 ─────────────────────
{
  const inCombat = api.simulateAction(atSafeHub, { npcId: null, actionId: "safe-drone" });
  const bullet = api.simulateCombatHit(inCombat, "bullet");
  assert.equal(bullet.integrity, inCombat.integrity - 8, "bullet costs 8 HP");
  assert.equal(bullet.mode, "combat", "hit does not end combat while HP remains");
  const contact = api.simulateCombatHit(inCombat, "contact");
  assert.equal(contact.integrity, inCombat.integrity - 10, "contact costs 10 HP");

  const lowHp = api.clone(inCombat); lowHp.integrity = 6;
  const dead = api.simulateCombatHit(lowHp, "contact");
  assert.equal(dead.integrity, 0);
  assert.equal(dead.gameOver, true, "dying in combat is game over");
  assert.equal(dead.gameOverReason, "body");
  assert.equal(dead.mode, "grid", "game over tidies combat mode");
  assert.equal(dead.location, null, "game over clears the location context");
}

// ── 장면 효과로 게임 오버 (정신력 우선) ──────────────────────────────────
{
  let s = api.clone(atSafeHub); s.stability = 3;
  s = api.simulateAction(s, { npcId: null, actionId: "safe-shelf" });
  s = api.simulateAdvanceScene(s);
  s = api.simulateSceneChoice(s, 1);                 // hp -2 · mind -4
  assert.equal(s.gameOver, true);
  assert.equal(s.gameOverReason, "mind", "정신력 한계가 먼저 판정된다");
  assert.equal(s.scene, null, "game over clears the scene");
  assert.equal(s.location, null, "game over clears the location context");

  // 게임 오버 중엔 이동/행동/재입장이 무시된다.
  assert.equal(api.simulateStep(s, -1, 0).currentId, s.currentId);
  assert.equal(api.simulateAction(s, { npcId: null, actionId: "safe-shelf" }).scene, null);
  assert.equal(api.simulateEnterLocation(s).location, null, "re-entry ignored after game over");

  let b = api.clone(atSafeHub); b.integrity = 1; b.stability = 80;
  b = api.simulateAction(b, { npcId: null, actionId: "safe-shelf" });
  b = api.simulateAdvanceScene(b);
  b = api.simulateSceneChoice(b, 1);                 // hp -2
  assert.equal(b.gameOverReason, "body");
}

// ── 딸 상태판: 초상화 순수 헬퍼 (오른팔 없음) ─────────────────────────────
assert.equal(api.getPortraitKey(initial, 0), "normal", "healthy status uses normal portrait");
{
  const anxious = api.clone(initial); anxious.stability = 54;
  assert.equal(api.getPortraitKey(anxious, 0), "anxious", "mental threshold selects anxious");
  const hurt = api.clone(initial); hurt.integrity = 69;
  assert.equal(api.getPortraitKey(hurt, 0), "hurt", "body threshold selects hurt");
  const combined = api.clone(initial); combined.integrity = 69; combined.stability = 54;
  assert.equal(api.getPortraitKey(combined, 0), "combined", "both thresholds select combined");
  const eventState = api.clone(initial);
  eventState.statusEvent = { portraitKey: "hurt", until: 1600 };
  assert.equal(api.getPortraitKey(eventState, 800), "hurt", "recent event overrides thresholds");
  assert.equal(api.getPortraitKey(eventState, 1601), "normal", "expired event falls back");
  const status = api.getDaughterStatus(initial, 0);
  assert.equal(status.bodyStage.key, "stable");
  assert.equal(status.mindStage.key, "stable");
  assert.equal("rightArmStage" in status, false, "right arm tracking removed");
  assert.equal(api.getBodyStage(0).key, "collapse");
  assert.equal(api.getMindStage(0).key, "collapse");
}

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

// ═══ 버프/디버프 시스템 ═══════════════════════════════════════════════════

function resetBuffs() {
  api.setBuffs(api.normalizeBuffsDoc(api.DEFAULT_BUFFS).buffs, "embedded");
}

// ── 버프 카탈로그 정규화 ─────────────────────────────────────────────────
{
  const n = api.normalizeBuffsDoc(api.DEFAULT_BUFFS);
  assert.equal(n.ok, true, "DEFAULT_BUFFS normalizes ok");
  assert.equal(n.errors.length, 0, "DEFAULT_BUFFS has no normalization warnings");
  const menhera = n.buffs.find((b) => b.id === "menhera");
  assert.ok(menhera, "menhera exists in the default catalog");
  assert.equal(menhera.kind, "debuff");
  assert.equal(menhera.stackMode, "stack");
  assert.equal(menhera.maxStacks, 5);
  assert.equal(menhera.duration, null, "menhera is permanent until removed");
  assert.equal(menhera.tick.mind, -1, "menhera ticks mind -1 per stack");
  assert.equal(menhera.incoming.mindTakenPct, 25, "menhera amplifies mind damage +25%/stack");

  // 하드 실패: 문서 불량 / id 누락 / id 패턴 위반 / 중복 id.
  assert.equal(api.normalizeBuffsDoc(null).ok, false, "null buffs doc fails");
  assert.equal(api.normalizeBuffsDoc({}).ok, false, "missing buffs array fails");
  assert.equal(api.normalizeBuffsDoc({ buffs: [{ name: "이름만" }] }).ok, false, "missing buff id fails");
  assert.equal(api.normalizeBuffsDoc({ buffs: [{ id: "한글id" }] }).ok, false, "non-ascii buff id fails");
  assert.equal(
    api.normalizeBuffsDoc({ buffs: [{ id: "a" }, { id: "a" }] }).ok, false,
    "duplicate buff id fails"
  );
  assert.equal(api.normalizeBuffsDoc({ buffs: [] }).ok, true, "empty catalog is valid");

  // 소프트 보정: stackMode 오타 → refresh, refresh 는 maxStacks 1 강제,
  // 미지 효과 키 drop+기록, duration 소수 반올림, 문자열 수치 강제.
  const soft = api.normalizeBuffsDoc({
    buffs: [{
      id: "soft-test", stackMode: "stacck", maxStacks: 3, duration: 2.6,
      tick: { mind: "-2", junk: 9 },
      incoming: { mindTakenPct: "25", ghostPct: 1 },
      combat: { bulletDamagePct: 10 }
    }]
  });
  assert.equal(soft.ok, true, "soft issues still normalize ok");
  assert.ok(soft.errors.length >= 4, "soft issues are recorded");
  const st = soft.buffs[0];
  assert.equal(st.stackMode, "refresh", "unknown stackMode coerced to refresh");
  assert.equal(st.maxStacks, 1, "refresh mode forces maxStacks 1");
  assert.equal(st.duration, 3, "fractional duration rounded");
  assert.equal(st.tick.mind, -2, "string tick coerced to number");
  assert.equal("junk" in st.tick, false, "unknown tick key dropped");
  assert.deepEqual(Object.keys(st.tick).sort(), ["clue", "hp", "mind", "parts", "power"],
    "tick always carries the 5 keys");
  assert.equal(st.incoming.mindTakenPct, 25);
  assert.equal("ghostPct" in st.incoming, false, "unknown incoming key dropped");
  assert.equal(st.presentation.badge, "SO", "badge defaults to first two id letters");
  assert.equal(st.kind, "buff", "kind defaults to buff");
}

// ── 내장 버프 ↔ 배포 파일 동일성 ─────────────────────────────────────────
{
  const fileRaw = JSON.parse(readFileSync(path.join(root, "world", "buffs.json"), "utf8"));
  const fromFile = api.normalizeBuffsDoc(fileRaw);
  assert.equal(fromFile.ok, true, "world/buffs.json normalizes ok");
  assert.equal(fromFile.errors.length, 0, "world/buffs.json has no normalization warnings");
  assert.deepEqual(fromFile.buffs, api.normalizeBuffsDoc(api.DEFAULT_BUFFS).buffs,
    "world/buffs.json must stay content-identical to DEFAULT_BUFFS");
}

// ── 회귀 가드: effects 안에 buffs 를 넣으면 미지 키로 버려진다 ─────────────
{
  const n = api.normalizeWorld({
    meta: { startRoomId: "a" },
    rooms: [{
      id: "a", x: 0, y: 0,
      actions: [{ id: "t", label: "t", type: "scene",
        scene: { lines: [], choices: [{ text: "x", effects: { buffs: 1, mind: -1 } }] } }]
    }]
  });
  assert.equal(n.ok, true);
  const choice = n.world.rooms[0].actions[0].scene.choices[0];
  assert.equal("buffs" in choice.effects, false, "effects.buffs is an unknown effect key");
  assert.ok(n.errors.some((e) => e.includes('"buffs"')), "effects.buffs drop is recorded");
  assert.deepEqual(choice.buffs, [], "choice always carries a buffs ops array");
}

// ── 선택지/전투 승리 버프 op 정규화: normalizeWorld 생존 + 정크 수리 ───────
const buffWorldRaw = {
  meta: { startRoomId: "a", slots: ["아침", "낮", "저녁", "밤"] },
  rooms: [
    {
      id: "a", x: 0, y: 0,
      actions: [
        {
          id: "curse", label: "잔향", type: "scene",
          scene: {
            lines: [],
            choices: [
              { text: "받는다", effects: { mind: -2 }, buffs: [{ op: "grant", id: "menhera" }], result: "잔향이 스민다." },
              { text: "정화", effects: {}, buffs: [{ op: "remove", id: "menhera" }], result: "고요해졌다." },
              { text: "정크", effects: {}, buffs: [{ op: "??", id: "menhera" }, { op: "grant" }, { op: "grant", id: "menhera", stacks: "2.6" }] }
            ]
          }
        },
        { id: "fight", label: "교전", type: "combat", win: { effects: { parts: 1 }, buffs: [{ op: "grant", id: "menhera", stacks: 2 }], result: null } }
      ]
    },
    { id: "b", x: 1, y: 0 }
  ]
};
{
  const n = api.normalizeWorld(buffWorldRaw);
  assert.equal(n.ok, true, "world with buff ops normalizes ok");
  const choices = n.world.rooms[0].actions[0].scene.choices;
  assert.deepEqual(choices[0].buffs, [{ op: "grant", id: "menhera", stacks: 1 }],
    "grant survives normalizeWorld with default stacks 1");
  assert.deepEqual(choices[1].buffs, [{ op: "remove", id: "menhera", stacks: null }],
    "remove without stacks means remove-all");
  assert.deepEqual(choices[2].buffs, [{ op: "grant", id: "menhera", stacks: 3 }],
    "junk ops dropped, string stacks rounded");
  assert.ok(n.errors.some((e) => e.includes("buffs[")), "junk buff ops are recorded");
  assert.deepEqual(n.world.rooms[0].actions[1].win.buffs, [{ op: "grant", id: "menhera", stacks: 2 }],
    "combat win buff ops survive");
}

// ── applyBuffOps: 중첩 상한 / 타이머 갱신 / 부분·전부 제거 / 미지 id ───────
{
  resetWorld();
  resetBuffs();
  const s0 = api.createState();
  assert.deepEqual(s0.buffs, [], "state starts with no buffs");

  const one = api.simulateApplyBuffOps(s0, [{ op: "grant", id: "menhera", stacks: 1 }]);
  assert.deepEqual(one.buffs, [{ id: "menhera", stacks: 1, remaining: null }],
    "grant creates the entry with the buff's duration");
  assert.ok(one.log.some((l) => l.includes("멘헤라 발현")), "grant is logged");

  const three = api.simulateApplyBuffOps(one, [{ op: "grant", id: "menhera", stacks: 2 }]);
  assert.equal(three.buffs[0].stacks, 3, "stack mode adds stacks");
  const capped = api.simulateApplyBuffOps(three, [{ op: "grant", id: "menhera", stacks: 99 }]);
  assert.equal(capped.buffs[0].stacks, 5, "stacks cap at maxStacks");

  const eased = api.simulateApplyBuffOps(capped, [{ op: "remove", id: "menhera", stacks: 2 }]);
  assert.equal(eased.buffs[0].stacks, 3, "partial remove subtracts stacks");
  const cleared = api.simulateApplyBuffOps(eased, [{ op: "remove", id: "menhera", stacks: null }]);
  assert.deepEqual(cleared.buffs, [], "remove-all clears the entry");
  assert.ok(cleared.log.some((l) => l.includes("멘헤라 해소")), "removal is logged");

  const noop = api.simulateApplyBuffOps(s0, [{ op: "remove", id: "menhera" }]);
  assert.deepEqual(noop.buffs, [], "removing an inactive buff is a silent no-op");

  const ghost = api.simulateApplyBuffOps(s0, [{ op: "grant", id: "ghost-buff" }]);
  assert.deepEqual(ghost.buffs, [], "unknown buff id is ignored");
  assert.ok(ghost.log.some((l) => l.includes("ghost-buff")), "unknown id is logged");
}

// ── refresh 모드: 스택 불변, 타이머만 리셋 ────────────────────────────────
{
  const custom = api.normalizeBuffsDoc({
    buffs: [{ id: "fade", name: "잔광", stackMode: "refresh", duration: 3, tick: { mind: -1 } }]
  });
  assert.equal(custom.ok, true);
  api.setBuffs(custom.buffs, "override");
  const s0 = api.createState();
  let s = api.simulateApplyBuffOps(s0, [{ op: "grant", id: "fade", stacks: 5 }]);
  assert.equal(s.buffs[0].stacks, 1, "refresh mode holds at 1 stack");
  assert.equal(s.buffs[0].remaining, 3);
  s.buffs[0].remaining = 1;
  s = api.simulateApplyBuffOps(s, [{ op: "grant", id: "fade" }]);
  assert.equal(s.buffs[0].remaining, 3, "re-grant refreshes the timer");
  assert.equal(s.buffs[0].stacks, 1);
  resetBuffs();
}

// ── 틱: advanceTime 마다 스택 배수 적용, duration N = 정확히 N번 틱 ────────
{
  const custom = api.normalizeBuffsDoc({
    buffs: [
      { id: "menhera", name: "멘헤라", kind: "debuff", stackMode: "stack", maxStacks: 5, duration: null,
        tick: { mind: -1 }, incoming: { mindTakenPct: 25 } },
      { id: "fade", name: "잔광", stackMode: "stack", maxStacks: 3, duration: 2, tick: { mind: -1 } }
    ]
  });
  assert.equal(custom.ok, true);
  api.setBuffs(custom.buffs, "override");
  resetWorld();

  // 이동(시간 1슬롯)마다 스택 배수만큼 깎인다.
  let s = api.createState();
  s.buffs = [{ id: "menhera", stacks: 2, remaining: null }];
  const before = s.stability;
  s = api.simulateStep(s, 1, 0);
  assert.equal(s.stability, before - 2, "tick applies stack-scaled mind loss on movement");
  assert.ok(s.log.some((l) => l.includes("멘헤라 · 정신력 -2")), "tick is logged");
  assert.equal(s.buffs[0].remaining, null, "permanent buff never expires");

  // duration 2 = 두 번 틱 후 소멸.
  let d = api.createState();
  d.buffs = [{ id: "fade", stacks: 1, remaining: 2 }];
  d = api.simulateStep(d, 1, 0);
  assert.equal(d.buffs.length, 1, "duration 2 survives the first tick");
  assert.equal(d.buffs[0].remaining, 1);
  d = api.simulateStep(api.simulateExitLocation(toHub(d)), -1, 0);
  assert.deepEqual(d.buffs, [], "duration 2 expires after exactly two ticks");
  assert.ok(d.log.some((l) => l.includes("잔광 해소")), "expiry is logged");

  // 치명 틱 → 자아 한계 + location 정리 유지(enterLocation 이 덮지 않는다).
  let k = api.createState();
  k.stability = 2;
  k.buffs = [{ id: "menhera", stacks: 5, remaining: null }];
  k = api.simulateStep(k, 1, 0);
  assert.equal(k.gameOver, true, "a lethal tick triggers game over");
  assert.equal(k.gameOverReason, "mind");
  assert.equal(k.location, null, "game over from a move-tick keeps location cleared");

  // 카탈로그에서 사라진 id 는 다음 틱에 조용히 정리된다.
  let g = api.createState();
  g.buffs = [{ id: "gone-buff", stacks: 3, remaining: null }];
  const gBefore = { integrity: g.integrity, stability: g.stability };
  g = api.simulateStep(g, 1, 0);
  assert.deepEqual(g.buffs, [], "unknown active entry is pruned on tick");
  assert.equal(g.integrity, gBefore.integrity, "pruned entry contributes nothing");
  assert.equal(g.stability, gBefore.stability);
  resetBuffs();
}

// ── 배율: 받는 피해 증폭(음수만), 회복·비용 불변, 보상 보너스 ──────────────
{
  resetWorld();
  resetBuffs();
  const s = api.createState();
  s.buffs = [{ id: "menhera", stacks: 2, remaining: null }];

  const amped = api.computeEffectiveEffects(s, { hp: 0, mind: -2, parts: 0, power: 0, clue: 0 });
  assert.equal(amped.mind, -3, "mind -2 at 2 stacks (+50%) rounds to -3");
  assert.equal(amped.hp, 0, "hp untouched without hpTakenPct");

  const heal = api.computeEffectiveEffects(s, { hp: 0, mind: 4, parts: -1, power: 0, clue: 0 });
  assert.equal(heal.mind, 4, "positive mind (heal) is never amplified");
  assert.equal(heal.parts, -1, "costs (negative loot) are never modified — canAfford stays exact");

  // 보상 보너스: 획득(양수)에만 스택당 +N.
  const rewardCat = api.normalizeBuffsDoc({
    buffs: [{ id: "keen", name: "예리함", stackMode: "stack", maxStacks: 3, reward: { clue: 1 } }]
  });
  api.setBuffs(rewardCat.buffs, "override");
  const r = api.createState();
  r.buffs = [{ id: "keen", stacks: 2, remaining: null }];
  const bonus = api.computeEffectiveEffects(r, { hp: 0, mind: 0, parts: 0, power: 0, clue: 2 });
  assert.equal(bonus.clue, 4, "reward bonus adds +1/stack to positive gains");
  const noGain = api.computeEffectiveEffects(r, { hp: 0, mind: 0, parts: 0, power: 0, clue: 0 });
  assert.equal(noGain.clue, 0, "no base gain → no bonus");
  resetBuffs();
}

// ── 장면 선택지 통합: 실효치 적용 + 부여는 시간 진행 뒤(이번 턴 무틱) ───────
{
  const n = api.normalizeWorld(buffWorldRaw);
  api.setWorld(n.world, "override");
  const custom = api.normalizeBuffsDoc({
    buffs: [{ id: "menhera", name: "멘헤라", kind: "debuff", stackMode: "stack", maxStacks: 5, duration: 4,
      tick: { mind: -1 }, incoming: { mindTakenPct: 25 } }]
  });
  api.setBuffs(custom.buffs, "override");

  let s = api.simulateEnterLocation(api.createState()); // arrival 없음 → 허브 직행
  s = api.simulateAction(s, { npcId: null, actionId: "curse" });
  const before = s.stability;
  s = api.simulateSceneChoice(s, 0); // mind -2 + grant menhera
  assert.equal(s.stability, before - 2, "no buff yet → raw effects apply");
  assert.deepEqual(s.buffs, [{ id: "menhera", stacks: 1, remaining: 4 }],
    "grant lands after advanceTime — no tick and no duration loss this turn");
  assert.equal(s.scene.resultEffects.mind, -2, "result panel shows the effective numbers");

  // 이미 1스택인 상태에서 같은 선택 → 피해 증폭(-2 × 1.25 = -2.5 → -3) + 틱(-1) + 중첩.
  let t = api.simulateCloseScene(s);
  t = api.simulateAction(t, { npcId: null, actionId: "curse" });
  const tBefore = t.stability;
  t = api.simulateSceneChoice(t, 0);
  assert.equal(t.stability, tBefore - 3 - 1, "amplified damage (-3) plus one stack tick (-1)");
  assert.equal(t.buffs[0].stacks, 2, "re-grant stacks up");
  assert.equal(t.buffs[0].remaining, 4, "re-grant refreshes the timer after this turn's decrement");
  assert.ok(t.log.some((l) => l.includes("멘헤라 중첩 ×2")), "stack-up is logged");

  // 정화 선택지 → 전부 해제.
  let c = api.simulateCloseScene(t);
  c = api.simulateAction(c, { npcId: null, actionId: "curse" });
  c = api.simulateSceneChoice(c, 1);
  assert.deepEqual(c.buffs, [], "remove op clears the debuff");

  // 전투 승리 보상 buffs.
  let w = api.simulateEnterLocation(api.createState());
  w = api.simulateAction(w, { npcId: null, actionId: "fight" });
  w = api.simulateResolveCombatWin(w);
  assert.deepEqual(w.buffs, [{ id: "menhera", stacks: 2, remaining: 4 }],
    "combat win grants buffs after the time advance");
  resetWorld();
  resetBuffs();
}

// ── 전투 배율: combatMods × 받는 HP 피해 보정 ─────────────────────────────
{
  resetWorld();
  const combatCat = api.normalizeBuffsDoc({
    buffs: [
      { id: "brace", name: "버팀", stackMode: "stack", maxStacks: 2, incoming: { hpTakenPct: -50 } },
      { id: "frenzy", name: "광란", kind: "debuff", stackMode: "stack", maxStacks: 2, combat: { bulletDamagePct: 50 } }
    ]
  });
  api.setBuffs(combatCat.buffs, "override");
  const inCombat = api.simulateAction(toHub(api.simulateStep(api.createState(), 1, 0)),
    { npcId: null, actionId: "safe-drone" });

  const braced = api.clone(inCombat);
  braced.buffs = [{ id: "brace", stacks: 1, remaining: null }];
  assert.equal(api.simulateCombatHit(braced, "bullet").integrity, braced.integrity - 4,
    "hpTakenPct -50 halves bullet damage (8 → 4)");

  const frenzied = api.clone(inCombat);
  frenzied.buffs = [{ id: "frenzy", stacks: 1, remaining: null }];
  assert.equal(api.simulateCombatHit(frenzied, "bullet").integrity, frenzied.integrity - 12,
    "bulletDamagePct +50 raises bullet damage (8 → 12)");

  const both = api.clone(inCombat);
  both.buffs = [{ id: "brace", stacks: 1, remaining: null }, { id: "frenzy", stacks: 1, remaining: null }];
  assert.equal(api.simulateCombatHit(both, "bullet").integrity, both.integrity - 6,
    "classes compose multiplicatively (8 × 1.5 × 0.5 = 6)");

  const immune = api.clone(inCombat);
  immune.buffs = [{ id: "brace", stacks: 2, remaining: null }];
  assert.equal(api.simulateCombatHit(immune, "bullet").integrity, immune.integrity,
    "multiplier floors at 0 — full immunity, never healing");
  resetBuffs();
}

// ── 하위호환: buffs 필드 없는 구버전 상태도 그대로 동작 ────────────────────
{
  resetWorld();
  resetBuffs();
  const legacy = api.clone(api.createState());
  delete legacy.buffs;
  const moved = api.simulateStep(legacy, 1, 0);
  assert.equal(moved.currentId, "safe", "legacy state without buffs still simulates");
  assert.equal(moved.gameOver, false);
  const eff = api.computeEffectiveEffects(legacy, { hp: -2, mind: -2, parts: 0, power: 0, clue: 0 });
  assert.deepEqual(eff, { hp: -2, mind: -2, parts: 0, power: 0, clue: 0 },
    "no buffs → effective equals raw");
}

// ── 교차 파일 참조 무결성: 월드가 참조하는 모든 buffId 가 카탈로그에 존재 ────
{
  const worldRaw = JSON.parse(readFileSync(path.join(root, "world", "locations.json"), "utf8"));
  const buffsRaw = JSON.parse(readFileSync(path.join(root, "world", "buffs.json"), "utf8"));
  const knownIds = new Set((buffsRaw.buffs || []).map((b) => b.id));
  const referenced = new Set();
  const collectScene = (scene) => {
    if (!scene || !Array.isArray(scene.choices)) return;
    scene.choices.forEach((choice) => {
      (Array.isArray(choice.buffs) ? choice.buffs : []).forEach((op) => referenced.add(op.id));
    });
  };
  const collectActions = (actions) => {
    (Array.isArray(actions) ? actions : []).forEach((action) => {
      collectScene(action.scene);
      Object.values(action.sceneBySlot || {}).forEach(collectScene);
      if (action.win && Array.isArray(action.win.buffs)) {
        action.win.buffs.forEach((op) => referenced.add(op.id));
      }
    });
  };
  (worldRaw.rooms || []).forEach((room) => collectActions(room.actions));
  (worldRaw.npcs || []).forEach((npc) => collectActions(npc.actions));
  referenced.forEach((id) => {
    assert.ok(knownIds.has(id), `world/locations.json references unknown buff "${id}"`);
  });
}

resetWorld();
resetBuffs();

console.log("signal residue prototype validation passed");

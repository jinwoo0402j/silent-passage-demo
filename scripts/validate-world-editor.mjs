import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
require(path.join(root, "world-editor.js"));
require(path.join(root, "signal-residue.js")); // 게임 normalizeWorld 와의 계약 교차 검증용

const api = globalThis.SignalResidueWorldEditor;
assert.ok(api, "SignalResidueWorldEditor API should exist");

const errorsOf = (issues) => issues.filter((issue) => issue.severity === "error");
const warningsOf = (issues) => issues.filter((issue) => issue.severity === "warning");
const hasRule = (issues, rule) => issues.some((issue) => issue.rule === rule);

// ── 상수 계약 ───────────────────────────────────────────────────────────
assert.equal(api.WORLD_OVERRIDE_KEY, "signal-residue-world-override-v1");
assert.equal(api.EDITOR_DRAFT_KEY, "signal-residue-world-editor-draft-v1");
assert.equal(api.WORLD_URL, "./world/locations.json");

// ── 시드 문서: 오류 0 ───────────────────────────────────────────────────
const seed = api.createSeedDoc();
assert.equal(errorsOf(api.validateLocationDoc(seed)).length, 0, "seed doc must have 0 errors");
const seedStart = seed.rooms.find((room) => room.id === "start");
const seedSafe = seed.rooms.find((room) => room.id === "safe");
assert.ok(seedStart && seedStart.x === 0 && seedStart.y === 1, "seed start at (0,1)");
assert.ok(seedSafe && seedSafe.x === 1 && seedSafe.y === 1, "seed safe at (1,1)");
assert.equal(seedSafe.name, "창고");
assert.equal(seed.npcs.length, 1, "seed has one example NPC");
assert.deepEqual(Object.keys(seed.npcs[0].schedule).sort(), ["0", "1", "2", "3"], "NPC schedule covers 4 slots");

// ── normalizeDoc: 계약 예시 라운드트립 ──────────────────────────────────
const contractExample = {
  version: 1,
  meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
  rooms: [
    {
      id: "start", x: 0, y: 1, name: "회수 지점", code: "HOME", desc: "…",
      actions: [{
        id: "a1", label: "선반 뒤지기", type: "scene",
        scene: {
          lines: ["…"],
          choices: [{ text: "…", effects: { hp: 0, mind: -5, parts: 2, power: 0, clue: 0 }, result: "…" }]
        }
      }]
    },
    { id: "safe", x: 1, y: 1, name: "창고", code: "STOR", desc: "…", actions: [] }
  ],
  npcs: [{
    id: "npc-x", name: "…", desc: "…",
    schedule: { "0": "safe", "1": "safe", "2": "start", "3": null },
    actions: [{
      id: "t1", label: "말 걸기", type: "scene",
      scene: { lines: ["…"], choices: [{ text: "…", effects: { mind: -1 }, result: "…" }] },
      sceneBySlot: { "2": { lines: ["저녁 대사"], choices: [{ text: "…", effects: {}, result: "…" }] } }
    }]
  }]
};
const normalizedContract = api.normalizeDoc(contractExample);
assert.equal(normalizedContract.version, 1);
assert.equal(normalizedContract.meta.startRoomId, "start");
assert.deepEqual(normalizedContract.meta.slots, ["아침", "낮", "저녁", "밤"]);
assert.deepEqual(
  normalizedContract.rooms[0].actions[0].scene.choices[0].effects,
  { hp: 0, mind: -5, parts: 2, power: 0, clue: 0 }
);
assert.deepEqual(normalizedContract.npcs[0].schedule, { "0": "safe", "1": "safe", "2": "start", "3": null });
assert.ok(normalizedContract.npcs[0].actions[0].sceneBySlot["2"], "sceneBySlot override survives normalize");
assert.deepEqual(
  normalizedContract.npcs[0].actions[0].sceneBySlot["2"].choices[0].effects,
  { hp: 0, mind: 0, parts: 0, power: 0, clue: 0 },
  "missing effects keys fill to 0"
);
const reNormalized = api.normalizeDoc(JSON.parse(api.serializeDoc(normalizedContract)));
assert.deepEqual(reNormalized, api.normalizeDoc(JSON.parse(api.serializeDoc(reNormalized))), "normalize∘serialize is a fixpoint");

// ── normalizeDoc: 쓰레기 수리 ───────────────────────────────────────────
const junk = api.normalizeDoc({
  meta: { startRoomId: "start", startSlot: "1", slots: ["아침", "낮", "저녁", "밤"] },
  rooms: [{
    id: "start", x: "junk", y: 1,
    actions: [
      { id: "a1", label: "x", type: "scene", scene: { lines: "not-an-array", choices: [{ text: "t", effects: { mind: -5 } }] } },
      { id: "a2", label: "y", type: "combat" },
      { id: "a3", label: "z", type: "scene", scene: { lines: ["ok"] } }
    ]
  }],
  npcs: [{ id: "n1", schedule: { "0": 123, "1": "", "2": "start" }, actions: "nope" }]
});
assert.equal(junk.meta.startSlot, 1, "string startSlot coerces to integer");
assert.equal(junk.rooms[0].x, 0, "junk coordinate repairs to 0");
assert.deepEqual(junk.rooms[0].actions[0].scene.lines, [], "non-array lines → []");
assert.deepEqual(
  junk.rooms[0].actions[0].scene.choices[0].effects,
  { hp: 0, mind: -5, parts: 0, power: 0, clue: 0 },
  "missing effect keys fill with 0, signed deltas kept"
);
assert.deepEqual(junk.rooms[0].actions[1].win, { effects: { hp: 0, mind: 0, parts: 0, power: 0, clue: 0 }, buffs: [], result: "" }, "combat without win gets default win");
assert.deepEqual(junk.rooms[0].actions[2].scene.choices, [], "missing choices → []");
assert.deepEqual(junk.npcs[0].schedule, { "0": null, "1": null, "2": "start", "3": null }, "bad schedule values → null, keys follow slots length");
assert.deepEqual(junk.npcs[0].actions, [], "non-array actions → []");

// ── isAdjacent / computeGridBounds ─────────────────────────────────────
assert.equal(api.isAdjacent({ x: 0, y: 1 }, { x: 1, y: 1 }), true);
assert.equal(api.isAdjacent({ x: 0, y: 0 }, { x: 1, y: 1 }), false);
assert.equal(api.isAdjacent({ x: 2, y: 2 }, { x: 2, y: 2 }), false);
assert.deepEqual(api.computeGridBounds([]), { cols: 3, rows: 3 }, "empty map keeps 3×3 minimum");
assert.deepEqual(api.computeGridBounds([{ x: 0, y: 0 }]), { cols: 3, rows: 3 });
assert.deepEqual(api.computeGridBounds([{ x: 4, y: 2 }]), { cols: 6, rows: 4 }, "always one empty ring right/bottom");

// ── 오류 규칙: 각각 발화 ────────────────────────────────────────────────
function baseDoc() {
  return api.normalizeDoc({
    meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "start", x: 0, y: 0, name: "시작", code: "ST", actions: [{ id: "a1", label: "보기", type: "scene", scene: { lines: ["…"], choices: [{ text: "간다", effects: {}, result: "…" }] } }] },
      { id: "east", x: 1, y: 0, name: "동쪽", code: "EA", actions: [{ id: "a1", label: "보기", type: "scene", scene: { lines: ["…"], choices: [{ text: "간다", effects: {}, result: "…" }] } }] }
    ],
    npcs: [{ id: "npc-1", name: "엔", desc: "", schedule: { "0": "start", "1": null, "2": null, "3": null }, actions: [] }]
  });
}
assert.equal(errorsOf(api.validateLocationDoc(baseDoc())).length, 0, "base doc is error-free");

{
  const doc = baseDoc();
  doc.rooms[1].id = "start";
  doc.rooms[1].x = 1;
  assert.ok(hasRule(api.validateLocationDoc(doc), "중복 방 id"), "duplicate room id fires");
}
{
  const doc = baseDoc();
  doc.rooms[1].x = 0;
  doc.rooms[1].y = 0;
  assert.ok(hasRule(api.validateLocationDoc(doc), "좌표 겹침"), "coordinate overlap fires");
}
{
  const doc = baseDoc();
  doc.npcs[0].schedule["0"] = "ghost-room";
  assert.ok(hasRule(api.validateLocationDoc(doc), "깨진 스케줄 참조"), "broken schedule ref fires");
}
{
  const doc = baseDoc();
  doc.meta.startRoomId = "";
  assert.ok(hasRule(api.validateLocationDoc(doc), "시작 방 없음"), "missing startRoomId fires");
}
{
  const doc = baseDoc();
  doc.meta.startRoomId = "nowhere";
  assert.ok(hasRule(api.validateLocationDoc(doc), "시작 방 없음"), "startRoomId not-a-room fires");
}
{
  // 정규화를 거치지 않은 원시 문서: 잘못된 type / win 누락 / 장면 누락
  const raw = {
    meta: { startRoomId: "r1", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [{
      id: "r1", x: 0, y: 0, name: "방", code: "R1",
      actions: [
        { id: "b1", label: "l", type: "weird" },
        { id: "b2", label: "l", type: "combat" },
        { id: "b3", label: "l", type: "scene" }
      ]
    }],
    npcs: []
  };
  const issues = api.validateLocationDoc(raw);
  assert.ok(hasRule(issues, "행동 타입 오류"), "bad action type fires");
  assert.ok(hasRule(issues, "전투 데이터 누락"), "combat missing win fires");
  assert.ok(hasRule(issues, "장면 데이터 누락"), "scene missing lines/choices fires");
}
{
  const doc = baseDoc();
  doc.meta.startSlot = 9;
  assert.ok(hasRule(api.validateLocationDoc(doc), "시작 슬롯 범위"), "startSlot out of range fires");
}
{
  const doc = baseDoc();
  doc.rooms[1].y = -1;
  assert.ok(hasRule(api.validateLocationDoc(doc), "좌표 오류"), "negative coordinate fires");
}

// ── 경고 규칙 ──────────────────────────────────────────────────────────
function lShapedDoc() {
  // L자: start(0,0) → b(1,0) → c(1,1) → d(1,2), 그리고 고립된 island(3,3)
  return api.normalizeDoc({
    meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "start", x: 0, y: 0, name: "시작", code: "S", actions: [{ id: "a1", label: "l", type: "scene", scene: { lines: ["…"], choices: [{ text: "t", effects: {}, result: "" }] } }] },
      { id: "b", x: 1, y: 0, name: "비", code: "B", actions: [{ id: "a1", label: "l", type: "scene", scene: { lines: ["…"], choices: [{ text: "t", effects: {}, result: "" }] } }] },
      { id: "c", x: 1, y: 1, name: "씨", code: "C", actions: [{ id: "a1", label: "l", type: "scene", scene: { lines: ["…"], choices: [{ text: "t", effects: {}, result: "" }] } }] },
      { id: "d", x: 1, y: 2, name: "디", code: "D", actions: [{ id: "a1", label: "l", type: "scene", scene: { lines: ["…"], choices: [{ text: "t", effects: {}, result: "" }] } }] },
      { id: "island", x: 3, y: 3, name: "섬", code: "I", actions: [{ id: "a1", label: "l", type: "scene", scene: { lines: ["…"], choices: [{ text: "t", effects: {}, result: "" }] } }] }
    ],
    npcs: [{ id: "npc-1", name: "엔", desc: "", schedule: { "0": "b", "1": null, "2": null, "3": null }, actions: [] }]
  });
}
{
  const issues = api.validateLocationDoc(lShapedDoc());
  const unreachable = issues.filter((issue) => issue.rule === "도달 불가");
  assert.equal(unreachable.length, 1, "exactly one unreachable room");
  assert.equal(unreachable[0].ref.id, "island", "island flagged unreachable");
}
{
  const doc = baseDoc();
  doc.rooms[0].actions[0].scene.choices[0].text = "  ";
  assert.ok(hasRule(api.validateLocationDoc(doc), "빈 선택지 텍스트"), "empty choice text fires");
}
{
  const doc = baseDoc();
  doc.npcs[0].schedule = { "0": null, "1": null, "2": null, "3": null };
  assert.ok(hasRule(api.validateLocationDoc(doc), "전 시간대 부재"), "all-null schedule fires");
}
{
  const doc = baseDoc();
  doc.rooms[0].actions[0].scene.lines = [];
  doc.rooms[1].actions = [];
  doc.npcs[0].actions.push({ id: "t1", label: "", type: "scene", scene: { lines: ["…"], choices: [{ text: "t", effects: {}, result: "" }] }, sceneBySlot: { "9": { lines: ["x"], choices: [] } } });
  const issues = api.validateLocationDoc(doc);
  assert.ok(hasRule(issues, "빈 장면 대사"), "scene with 0 lines warns");
  assert.ok(hasRule(issues, "행동 없음"), "room with zero actions warns");
  assert.ok(hasRule(issues, "빈 행동 라벨"), "empty action label warns");
  assert.ok(hasRule(issues, "슬롯 범위 밖 장면"), "sceneBySlot key out of range warns");
  assert.ok(warningsOf(issues).length >= 4);
}

// ── reachableRoomIds: L자 4방 맵 ────────────────────────────────────────
{
  const doc = lShapedDoc();
  doc.rooms = doc.rooms.filter((room) => room.id !== "island");
  assert.deepEqual(api.reachableRoomIds(doc).sort(), ["b", "c", "d", "start"], "L-shaped 4-room map fully reachable");
  const withIsland = lShapedDoc();
  assert.deepEqual(api.reachableRoomIds(withIsland).sort(), ["b", "c", "d", "start"], "island excluded from reachable set");
  const noStart = lShapedDoc();
  noStart.meta.startRoomId = "ghost";
  assert.deepEqual(api.reachableRoomIds(noStart), [], "invalid start → nothing reachable");
}

// ── deleteRoomImpact ───────────────────────────────────────────────────
{
  // start(0,0) — mid(1,0) — far(2,0), NPC가 슬롯 0·2에서 mid 참조
  const doc = api.normalizeDoc({
    meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "start", x: 0, y: 0, name: "s", code: "S", actions: [] },
      { id: "mid", x: 1, y: 0, name: "m", code: "M", actions: [] },
      { id: "far", x: 2, y: 0, name: "f", code: "F", actions: [] }
    ],
    npcs: [{ id: "npc-1", name: "엔", desc: "", schedule: { "0": "mid", "1": null, "2": "mid", "3": "far" }, actions: [] }]
  });
  const impact = api.deleteRoomImpact(doc, "mid");
  assert.deepEqual(impact.scheduleRefs, [{ npcId: "npc-1", slots: [0, 2] }], "schedule refs reported with slot indexes");
  assert.deepEqual(impact.orphanedRoomIds, ["far"], "far becomes orphaned when mid is removed");
  assert.equal(impact.isStart, false);

  const startImpact = api.deleteRoomImpact(doc, "start");
  assert.equal(startImpact.isStart, true, "deleting the start room reports isStart");
  assert.deepEqual(startImpact.scheduleRefs, [], "no schedule refs to start");
  // #27: 시작 방 삭제는 "시작 방 비워짐" 경고(isStart)로 충분 — stale startRoomId 로
  // 나머지 전부를 도달 불가로 허위 보고하지 않는다.
  assert.deepEqual(startImpact.orphanedRoomIds, [], "start-room delete must not report every room orphaned");
}

// ── renameRoomIdInDoc ──────────────────────────────────────────────────
{
  const doc = api.normalizeDoc({
    meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "start", x: 0, y: 0, name: "s", code: "S", actions: [] },
      { id: "mid", x: 1, y: 0, name: "m", code: "M", actions: [] }
    ],
    npcs: [{ id: "npc-1", name: "엔", desc: "", schedule: { "0": "mid", "1": "start", "2": null, "3": null }, actions: [] }]
  });

  assert.equal(api.renameRoomIdInDoc(doc, "mid", "corridor"), true, "rename succeeds");
  assert.equal(doc.rooms[1].id, "corridor");
  assert.equal(doc.npcs[0].schedule["0"], "corridor", "schedule cascade");

  assert.equal(api.renameRoomIdInDoc(doc, "start", "origin"), true);
  assert.equal(doc.meta.startRoomId, "origin", "startRoomId cascade");
  assert.equal(doc.npcs[0].schedule["1"], "origin", "schedule cascade for renamed start");

  assert.equal(api.renameRoomIdInDoc(doc, "corridor", "origin"), false, "collision with room id refused");
  assert.equal(doc.rooms[1].id, "corridor", "doc unchanged after refused rename");
  assert.equal(api.renameRoomIdInDoc(doc, "corridor", "npc-1"), false, "collision with npc id refused");
  assert.equal(api.renameRoomIdInDoc(doc, "corridor", "   "), false, "blank id refused");
  assert.equal(api.renameRoomIdInDoc(doc, "ghost", "x"), false, "unknown room refused");
}

// ── serializeDoc: 안정성 / 정렬 / 키 순서 ───────────────────────────────
{
  const doc = api.normalizeDoc({
    meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "c", x: 2, y: 1, name: "씨", code: "C", actions: [] },
      { id: "a", x: 0, y: 0, name: "에이", code: "A", actions: [{ id: "a1", label: "l", type: "combat", win: { effects: { parts: 3 }, result: "승리" } }] },
      { id: "b", x: 1, y: 0, name: "비", code: "B", actions: [] }
    ],
    npcs: [{ id: "npc-1", name: "엔", desc: "", schedule: { "0": "a", "1": null, "2": null, "3": null }, actions: [] }]
  });
  const text = api.serializeDoc(doc);
  const parsed = JSON.parse(text);
  assert.deepEqual(Object.keys(parsed), ["version", "meta", "rooms", "npcs"], "top-level key order fixed");
  assert.deepEqual(Object.keys(parsed.meta), ["startRoomId", "startSlot", "slots"], "meta key order fixed");
  assert.deepEqual(parsed.rooms.map((room) => room.id), ["a", "b", "c"], "rooms sorted by (y,x)");
  assert.deepEqual(Object.keys(parsed.rooms[0]), ["id", "x", "y", "name", "code", "kind", "desc", "actions"], "room key order fixed (kind after code, icon omitted when null)");
  assert.deepEqual(Object.keys(parsed.rooms[0].actions[0]), ["id", "label", "type", "win"], "combat action key order fixed");
  assert.deepEqual(Object.keys(parsed.rooms[0].actions[0].win.effects), ["hp", "mind", "parts", "power", "clue"], "effects key order fixed");
  assert.deepEqual(Object.keys(parsed.npcs[0]), ["id", "name", "desc", "schedule", "actions"], "npc key order fixed");
  assert.equal(api.serializeDoc(JSON.parse(text)), text, "serialize(parse(serialize(doc))) is stable");
}

// ── arrival(도착 연출): 왕복 보존 · 빈 값 생략 · 키 순서 · 게임 계약 ──────
{
  const doc = api.normalizeDoc({
    meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "a", x: 0, y: 0, name: "a", code: "A", arrival: ["첫 줄", "", 3, "둘째 줄"], actions: [] },
      { id: "b", x: 1, y: 0, name: "b", code: "B", actions: [] }
    ],
    npcs: []
  });
  assert.deepEqual(doc.rooms[0].arrival, ["첫 줄", "둘째 줄"], "arrival keeps only non-empty strings");
  assert.deepEqual(doc.rooms[1].arrival, [], "missing arrival normalizes to []");

  const parsed = JSON.parse(api.serializeDoc(doc));
  assert.deepEqual(parsed.rooms[0].arrival, ["첫 줄", "둘째 줄"], "arrival survives serializeDoc");
  assert.deepEqual(
    Object.keys(parsed.rooms[0]),
    ["id", "x", "y", "name", "code", "kind", "desc", "arrival", "actions"],
    "room key order with arrival (after desc)"
  );
  assert.ok(!("arrival" in parsed.rooms[1]), "empty arrival omitted from serialization");
  const fixpoint = api.normalizeDoc(parsed);
  assert.equal(api.serializeDoc(fixpoint), api.serializeDoc(api.normalizeDoc(JSON.parse(api.serializeDoc(fixpoint)))),
    "normalize∘serialize stays a fixpoint with arrival");

  const gameApi = globalThis.SignalResidue;
  if (gameApi && typeof gameApi.normalizeWorld === "function") {
    const n = gameApi.normalizeWorld(parsed);
    assert.equal(n.ok, true, "arrival doc normalizes ok in the game");
    assert.deepEqual(n.world.rooms.find((room) => room.id === "a").arrival, ["첫 줄", "둘째 줄"],
      "arrival reaches the game intact");
  }
}

// ══════════════ 게임 normalizeWorld 계약 정렬 회귀 (리뷰 후속) ══════════════

// ── #15/#24: room kind/icon 왕복 보존 + 게임식 kind 보정 ────────────────
{
  const doc = api.normalizeDoc({
    meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "a", x: 0, y: 0, name: "에이", code: "A", kind: "danger", icon: "lab", actions: [] },
      { id: "b", x: 1, y: 0, name: "비", code: "B", actions: [] }
    ],
    npcs: []
  });
  assert.equal(doc.rooms[0].kind, "danger", "kind survives normalizeDoc");
  assert.equal(doc.rooms[0].icon, "lab", "icon survives normalizeDoc");
  assert.equal(doc.rooms[1].kind, "safe", "missing kind defaults to safe (game default)");
  assert.equal(doc.rooms[1].icon, null, "missing icon defaults to null (game contract)");

  const parsed = JSON.parse(api.serializeDoc(doc));
  assert.equal(parsed.rooms[0].kind, "danger", "kind survives serializeDoc");
  assert.equal(parsed.rooms[0].icon, "lab", "icon survives serializeDoc");
  assert.equal(parsed.rooms[1].kind, "safe", "default kind still emitted (world file ships kind on every room)");
  assert.ok(!("icon" in parsed.rooms[1]), "null icon omitted from serialization");
  assert.deepEqual(
    Object.keys(parsed.rooms[0]),
    ["id", "x", "y", "name", "code", "kind", "icon", "desc", "actions"],
    "room key order with icon"
  );

  const kindWarnings = [];
  const bad = api.normalizeDoc({
    rooms: [{ id: "r", x: 0, y: 0, kind: "safe zone", actions: [] }]
  }, kindWarnings);
  assert.equal(bad.rooms[0].kind, "safe", "class-unsafe kind coerces to safe exactly like the game");
  assert.ok(kindWarnings.some((w) => w.includes("kind")), "kind coercion recorded in warnings channel");
  assert.ok(
    hasRule(api.validateLocationDoc({
      meta: { startRoomId: "r", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
      rooms: [{ id: "r", x: 0, y: 0, name: "r", code: "R", kind: "safe zone", actions: [] }],
      npcs: []
    }), "잘못된 kind"),
    "class-unsafe kind fires validation error"
  );
}

// ── #16/#23: 빈 슬롯 이름은 "?"로 보존 — 슬롯 수·스케줄 키가 밀리지 않는다 ──
{
  const warnings = [];
  const doc = api.normalizeDoc({
    meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "", "저녁", "밤"] },
    rooms: [
      { id: "start", x: 0, y: 0, name: "s", code: "S", actions: [] },
      { id: "safe", x: 1, y: 0, name: "f", code: "F", actions: [] }
    ],
    npcs: [{
      id: "n", name: "엔", desc: "",
      schedule: { "0": "safe", "1": "safe", "2": "start", "3": null },
      actions: [{
        id: "t1", label: "말", type: "scene",
        scene: { lines: ["기본"], choices: [{ text: "t", effects: {}, result: "" }] },
        sceneBySlot: { "2": { lines: ["저녁 대사"], choices: [{ text: "t", effects: {}, result: "" }] } }
      }]
    }]
  }, warnings);
  assert.deepEqual(doc.meta.slots, ["아침", "?", "저녁", "밤"], "blank slot name becomes ?, count preserved (game semantics)");
  assert.deepEqual(doc.npcs[0].schedule, { "0": "safe", "1": "safe", "2": "start", "3": null }, "schedule keys not shifted");
  assert.ok(doc.npcs[0].actions[0].sceneBySlot["2"], "sceneBySlot key still targets the same slot");
  assert.ok(warnings.some((w) => w.includes("슬롯 이름")), "blank slot coercion recorded in warnings channel");

  const parsed = JSON.parse(api.serializeDoc(doc));
  assert.equal(parsed.meta.slots.length, 4, "serializeDoc keeps the slot count");
  assert.deepEqual(Object.keys(parsed.npcs[0].schedule), ["0", "1", "2", "3"], "serialized schedule covers all slots");

  const live = api.normalizeDoc({
    meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [{ id: "start", x: 0, y: 0, name: "s", code: "S", actions: [] }],
    npcs: []
  });
  live.meta.slots[1] = ""; // 슬롯 이름 입력을 비운 라이브 문서
  assert.ok(hasRule(api.validateLocationDoc(live), "빈 슬롯 이름"), "blank slot name in the live doc warns");
}

// ── #17/#29/#33: 좌표 보정 — 숫자 문자열 수용, 소수 trunc, 음수 0 클램프 ──
{
  const warnings = [];
  const doc = api.normalizeDoc({
    meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      { id: "a", x: "1", y: "0", name: "a", code: "A", actions: [] },
      { id: "b", x: 1.5, y: 0, name: "b", code: "B", actions: [] },
      { id: "c", x: -2, y: 3, name: "c", code: "C", actions: [] }
    ],
    npcs: []
  }, warnings);
  assert.equal(doc.rooms[0].x, 1, "numeric-string coordinate coerces via Number() like the game");
  assert.equal(doc.rooms[0].y, 0, "numeric-string y coerces too");
  assert.equal(doc.rooms[1].x, 1, "fractional coordinate truncated to integer");
  assert.equal(doc.rooms[2].x, 0, "negative coordinate clamps to 0");
  assert.equal(warnings.filter((w) => w.includes("좌표")).length, 2, "fraction/negative repairs recorded; clean numeric strings silent");
}

// ── #18: 수치 보정은 게임과 동일한 Math.round ──────────────────────────
{
  const doc = api.normalizeDoc({
    meta: { startRoomId: "r", startSlot: "1", slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [{
      id: "r", x: 0, y: 0, name: "r", code: "R",
      actions: [{
        id: "a1", label: "l", type: "scene",
        scene: { lines: ["x"], choices: [{ text: "t", effects: { hp: -2.7, mind: 1.5 }, result: "" }] }
      }]
    }],
    npcs: []
  });
  assert.deepEqual(
    doc.rooms[0].actions[0].scene.choices[0].effects,
    { hp: -3, mind: 2, parts: 0, power: 0, clue: 0 },
    "effects round like the game (Math.round, not trunc)"
  );
  assert.equal(doc.meta.startSlot, 1, "string startSlot still coerces");
  assert.equal(api.normalizeMeta({ startSlot: 2.5, slots: ["a", "b", "c", "d"] }).startSlot, 3, "startSlot rounds (not truncates)");
}

// ── #19/#25: sceneBySlot 키 — 정수·범위 내만 유지, 나머지는 재해석 없이 폐기 ──
{
  const warnings = [];
  const doc = api.normalizeDoc({
    meta: { startRoomId: "r", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [{ id: "r", x: 0, y: 0, name: "r", code: "R", actions: [] }],
    npcs: [{
      id: "n", name: "엔", desc: "", schedule: { "0": "r" },
      actions: [{
        id: "t1", label: "l", type: "scene",
        scene: { lines: ["기본"], choices: [{ text: "t", effects: {}, result: "" }] },
        sceneBySlot: {
          "2": { lines: ["진짜 저녁"], choices: [{ text: "t", effects: {}, result: "" }] },
          "2.7": { lines: ["가짜"], choices: [] },
          "7": { lines: ["범위 밖"], choices: [] },
          "-3": { lines: ["음수"], choices: [] }
        }
      }]
    }]
  }, warnings);
  const bySlot = doc.npcs[0].actions[0].sceneBySlot;
  assert.deepEqual(Object.keys(bySlot), ["2"], "only integer in-range sceneBySlot keys survive (game semantics)");
  assert.deepEqual(bySlot["2"].lines, ["진짜 저녁"], "fractional key must not clobber the legitimate slot scene");
  assert.equal(warnings.filter((w) => w.includes("슬롯 키")).length, 3, "each dropped sceneBySlot key recorded");
}

// ── #21: 알 수 없는 효과 키 — 조용히 버리지 않고 경고 채널에 기록 ────────
{
  const warnings = [];
  const doc = api.normalizeDoc({
    meta: { startRoomId: "r", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [{
      id: "r", x: 0, y: 0, name: "r", code: "R",
      actions: [{
        id: "a1", label: "l", type: "scene",
        scene: { lines: ["x"], choices: [{ text: "t", effects: { clue: 1, clues: 1, gold: 5 }, result: "" }] }
      }]
    }],
    npcs: []
  }, warnings);
  assert.equal(doc.rooms[0].actions[0].scene.choices[0].effects.clue, 1, "known key kept");
  assert.equal(
    warnings.filter((w) => w.includes("알 수 없는 효과 키")).length, 2,
    "unknown effect keys recorded like the game's errors array"
  );
}

// ── #28: sceneBySlot override 장면도 형태 검증을 받는다 ─────────────────
{
  const doc = baseDoc();
  doc.npcs[0].actions.push({
    id: "t1", label: "말", type: "scene",
    scene: { lines: ["기본"], choices: [{ text: "t", effects: {}, result: "" }] },
    sceneBySlot: {
      "2": { lines: [], choices: [] },
      "3": { lines: ["x"], choices: [{ text: "  ", effects: {}, result: "" }] }
    }
  });
  const issues = api.validateLocationDoc(doc);
  const overrideIssues = issues.filter((issue) => issue.ref.path.includes("sceneBySlot"));
  assert.ok(overrideIssues.some((issue) => issue.rule === "빈 장면 대사"), "empty override lines warns");
  assert.ok(overrideIssues.some((issue) => issue.rule === "빈 장면 선택지"), "empty override choices warns");
  assert.ok(overrideIssues.some((issue) => issue.rule === "빈 선택지 텍스트"), "blank override choice text warns");
}

// ── 게임 계약 왕복: kind/icon·소수 좌표 문서가 에디터 직렬화 후에도 게임에서 ok ──
{
  const gameApi = globalThis.SignalResidue;
  if (gameApi && typeof gameApi.normalizeWorld === "function") {
    const serialized = api.serializeDoc(api.normalizeDoc({
      meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "", "저녁", "밤"] },
      rooms: [
        { id: "a", x: "0", y: 0, name: "a", code: "A", kind: "danger", icon: "lab", actions: [] },
        { id: "b", x: 1.2, y: 0, name: "b", code: "B", actions: [] }
      ],
      npcs: []
    }));
    const n = gameApi.normalizeWorld(JSON.parse(serialized));
    assert.equal(n.ok, true, "editor-serialized doc normalizes ok in the game");
    assert.equal(n.world.rooms.find((room) => room.id === "a").kind, "danger", "kind reaches the game intact");
    assert.equal(n.world.rooms.find((room) => room.id === "a").icon, "lab", "icon reaches the game intact");
    assert.deepEqual(n.world.meta.slots, ["아침", "?", "저녁", "밤"], "slot count agreed between editor and game");
  }
}

// ══════════════ 버프 op — choice/win 의 형제 필드 buffs ══════════════

// ── 상수 계약 ──────────────────────────────────────────────────────────
assert.deepEqual(api.BUFF_OP_TYPES, ["grant", "remove"]);
assert.equal(api.BUFFS_URL, "./world/buffs.json");
assert.equal(api.BUFFS_OVERRIDE_KEY, "signal-residue-buffs-override-v1");

// ── normalizeBuffOps: 게임과 동일한 쓰레기 수리 ─────────────────────────
{
  assert.deepEqual(api.normalizeBuffOps("junk"), [], "non-array buffs → []");
  assert.deepEqual(api.normalizeBuffOps(null), [], "null buffs → [] (경고 없음)");
  const nonArrayWarnings = [];
  api.normalizeBuffOps({ op: "grant" }, nonArrayWarnings, "x");
  assert.equal(nonArrayWarnings.length, 1, "non-array (null 제외) recorded in warnings channel");

  const warnings = [];
  const ops = api.normalizeBuffOps([
    { op: "steal", id: "menhera", stacks: 1 },      // 알 수 없는 op → 폐기
    { op: "grant", stacks: 2 },                      // id 누락 → 폐기
    { op: "grant", id: "", stacks: 2 },              // 빈 id → 폐기
    { op: "grant", id: "menhera", stacks: "2.6" },  // 반올림 → 3
    { op: "grant", id: "menhera", stacks: 0 },      // 클램프 → 1
    { op: "grant", id: "menhera", stacks: -1 },     // 클램프 → 1
    { op: "grant", id: "menhera" },                  // 기본 → 1
    { op: "grant", id: "menhera", stacks: "junk" }, // NaN → 1
    { op: "remove", id: "menhera" },                 // 생략 → null (전부 해제)
    { op: "remove", id: "menhera", stacks: 2 },     // → 2
    { op: "remove", id: "menhera", stacks: "junk" } // NaN → null
  ], warnings, "테스트");
  assert.deepEqual(ops, [
    { op: "grant", id: "menhera", stacks: 3 },
    { op: "grant", id: "menhera", stacks: 1 },
    { op: "grant", id: "menhera", stacks: 1 },
    { op: "grant", id: "menhera", stacks: 1 },
    { op: "grant", id: "menhera", stacks: 1 },
    { op: "remove", id: "menhera", stacks: null },
    { op: "remove", id: "menhera", stacks: 2 },
    { op: "remove", id: "menhera", stacks: null }
  ], "grant/remove coercions match the game");
  assert.equal(warnings.length, 3, "each dropped entry recorded in warnings channel");
}

// ── 직렬화: 키 순서 · 빈 buffs 생략 · fixpoint · 안정성 ─────────────────
{
  const doc = api.normalizeDoc({
    meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      {
        id: "a", x: 0, y: 0, name: "에이", code: "A",
        actions: [
          {
            id: "a1", label: "l", type: "scene",
            scene: {
              lines: ["x"],
              choices: [
                {
                  text: "t", effects: { clue: 1 },
                  buffs: [{ op: "grant", id: "menhera", stacks: 2 }, { op: "remove", id: "menhera" }],
                  result: "r"
                },
                { text: "u", effects: {}, result: "" }
              ]
            }
          },
          { id: "a2", label: "m", type: "combat", win: { effects: { parts: 1 }, buffs: [{ op: "grant", id: "menhera" }], result: "승리" } },
          { id: "a3", label: "n", type: "combat", win: { effects: {}, result: "" } }
        ]
      },
      { id: "b", x: 1, y: 0, name: "비", code: "B", actions: [] }
    ],
    npcs: []
  });
  const text = api.serializeDoc(doc);
  const parsed = JSON.parse(text);
  const choice = parsed.rooms[0].actions[0].scene.choices[0];
  assert.deepEqual(Object.keys(choice), ["text", "effects", "buffs", "result"], "choice key order with buffs");
  assert.deepEqual(choice.buffs, [
    { op: "grant", id: "menhera", stacks: 2 },
    { op: "remove", id: "menhera", stacks: null }
  ], "ops survive serialize; remove-all emits explicit stacks null");
  assert.deepEqual(Object.keys(choice.buffs[0]), ["op", "id", "stacks"], "buff op key order fixed");
  assert.deepEqual(Object.keys(choice.buffs[1]), ["op", "id", "stacks"], "stacks always emitted, even when null");
  const plainChoice = parsed.rooms[0].actions[0].scene.choices[1];
  assert.deepEqual(Object.keys(plainChoice), ["text", "effects", "result"], "choice without ops has no buffs key");
  const win = parsed.rooms[0].actions[1].win;
  assert.deepEqual(Object.keys(win), ["effects", "buffs", "result"], "win key order with buffs");
  assert.deepEqual(win.buffs, [{ op: "grant", id: "menhera", stacks: 1 }], "grant default stacks reaches serialization");
  assert.deepEqual(Object.keys(parsed.rooms[0].actions[2].win), ["effects", "result"], "win without ops has no buffs key");

  assert.equal(api.serializeDoc(JSON.parse(text)), text, "serialize(parse(serialize(doc))) is stable with buffs");
  const fixpoint = api.normalizeDoc(parsed);
  assert.deepEqual(api.normalizeDoc(JSON.parse(api.serializeDoc(fixpoint))), fixpoint, "normalize∘serialize is a fixpoint with buffs");
}

// ── 마이그레이션 가드: buffs 없는 구형 문서는 buffs 키 없이 그대로 유지 ──
{
  const legacy = api.normalizeDoc({
    version: 1,
    meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [{
      id: "a", x: 0, y: 0,
      actions: [{ id: "t", label: "조사", type: "scene",
        scene: { lines: ["줄"], choices: [{ text: "x", effects: { hp: 1 }, result: "r" }] } }]
    }]
  });
  assert.ok(!api.serializeDoc(legacy).includes('"buffs"'),
    "buffs 없는 구형 문서 직렬화에 buffs 키가 생기지 않는다");
  // 배포 월드: 검증 0 에러 + 직렬화 왕복 안정(버프 op 포함 여부와 무관).
  const parsed = JSON.parse(fs.readFileSync(path.join(root, "world", "locations.json"), "utf8"));
  const serialized = api.serializeDoc(api.normalizeDoc(parsed));
  assert.equal(api.serializeDoc(api.normalizeDoc(JSON.parse(serialized))), serialized,
    "locations.json round-trip is stable");
  assert.equal(errorsOf(api.validateLocationDoc(parsed)).length, 0, "today's locations.json validates with 0 errors (1-arg)");
}

// ── validateLocationDoc: 버프 규칙 ──────────────────────────────────────
{
  assert.equal(errorsOf(api.validateLocationDoc(api.createSeedDoc())).length, 0, "1-arg call still works on the seed");

  const ghostDoc = () => {
    const doc = baseDoc();
    doc.rooms[0].actions[0].scene.choices[0].buffs = [{ op: "grant", id: "ghost-buff", stacks: 1 }];
    return doc;
  };
  const withCatalog = api.validateLocationDoc(ghostDoc(), { knownBuffIds: new Set(["menhera"]) });
  const broken = withCatalog.filter((issue) => issue.rule === "깨진 버프 참조");
  assert.equal(broken.length, 1, "unknown buff id fires with a catalog");
  assert.equal(broken[0].severity, "error");
  assert.ok(broken[0].message.includes("ghost-buff"), "message names the missing buff id");
  assert.ok(!hasRule(api.validateLocationDoc(ghostDoc()), "깨진 버프 참조"),
    "without knownBuffIds the unknown-id check is skipped");

  // 빈 id 는 카탈로그 유무와 무관하게 오류.
  const emptyIdDoc = () => {
    const doc = baseDoc();
    doc.rooms[0].actions[0].scene.choices[0].buffs = [{ op: "grant", id: "", stacks: 1 }];
    return doc;
  };
  assert.ok(hasRule(api.validateLocationDoc(emptyIdDoc()), "버프 참조 누락"), "empty buff id errors without catalog");
  assert.ok(hasRule(api.validateLocationDoc(emptyIdDoc(), { knownBuffIds: new Set(["menhera"]) }), "버프 참조 누락"),
    "empty buff id errors with catalog too");

  // 같은 선택지 안의 중복 grant → 경고.
  const dupDoc = baseDoc();
  dupDoc.rooms[0].actions[0].scene.choices[0].buffs = [
    { op: "grant", id: "menhera", stacks: 1 },
    { op: "grant", id: "menhera", stacks: 2 },
    { op: "remove", id: "menhera", stacks: null }
  ];
  const dupIssues = api.validateLocationDoc(dupDoc);
  const dup = dupIssues.filter((issue) => issue.rule === "중복 버프 부여");
  assert.equal(dup.length, 1, "duplicate grant in one choice warns once");
  assert.equal(dup[0].severity, "warning");
  assert.equal(errorsOf(dupIssues).length, 0, "duplicate grant is a warning, not an error");

  // 전투 win 의 op 도 같은 규칙을 받는다.
  const winDoc = baseDoc();
  winDoc.rooms[0].actions.push({
    id: "c1", label: "전투", type: "combat",
    win: {
      effects: { hp: 0, mind: 0, parts: 0, power: 0, clue: 0 },
      buffs: [{ op: "grant", id: "ghost-buff", stacks: 1 }, { op: "grant", id: "ghost-buff", stacks: 1 }],
      result: ""
    }
  });
  const winIssues = api.validateLocationDoc(winDoc, { knownBuffIds: new Set(["menhera"]) });
  assert.ok(hasRule(winIssues, "깨진 버프 참조"), "combat win ops checked against the catalog");
  assert.ok(hasRule(winIssues, "중복 버프 부여"), "duplicate grant in a win warns");
}

// ── 게임 계약 왕복: 에디터 직렬화 문서의 버프 op 가 게임 선택지에 도달 ────
{
  const gameApi = globalThis.SignalResidue;
  if (gameApi && typeof gameApi.normalizeWorld === "function") {
    const serialized = api.serializeDoc(api.normalizeDoc({
      meta: { startRoomId: "a", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
      rooms: [
        {
          id: "a", x: 0, y: 0, name: "a", code: "A",
          actions: [
            {
              id: "a1", label: "l", type: "scene",
              scene: { lines: ["x"], choices: [{ text: "t", effects: {}, buffs: [{ op: "grant", id: "menhera", stacks: 2 }], result: "" }] }
            },
            { id: "a2", label: "m", type: "combat", win: { effects: {}, buffs: [{ op: "remove", id: "menhera" }], result: "" } }
          ]
        },
        { id: "b", x: 1, y: 0, name: "b", code: "B", actions: [] }
      ],
      npcs: []
    }));
    const n = gameApi.normalizeWorld(JSON.parse(serialized));
    assert.equal(n.ok, true, "buff-op doc normalizes ok in the game");
    const gameRoom = n.world.rooms.find((room) => room.id === "a");
    assert.deepEqual(
      gameRoom.actions[0].scene.choices[0].buffs,
      [{ op: "grant", id: "menhera", stacks: 2 }],
      "grant op reaches the game's choice intact"
    );
    assert.deepEqual(
      gameRoom.actions[1].win.buffs,
      [{ op: "remove", id: "menhera", stacks: null }],
      "remove-all op reaches the game's win intact"
    );
  }
}

console.log("validate-world-editor: 모든 검증 통과 (월드 에디터 순수 헬퍼 OK)");

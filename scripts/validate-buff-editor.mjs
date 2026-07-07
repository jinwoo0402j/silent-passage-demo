import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
require(path.join(root, "buff-editor.js"));
require(path.join(root, "signal-residue.js")); // 게임 normalizeBuffsDoc 과의 계약 교차 검증용

const api = globalThis.SignalResidueBuffEditor;
assert.ok(api, "SignalResidueBuffEditor API should exist");
const game = globalThis.SignalResidue;
assert.ok(game, "SignalResidue game API should exist");

const errorsOf = (issues) => issues.filter((issue) => issue.severity === "error");
const warningsOf = (issues) => issues.filter((issue) => issue.severity === "warning");
const hasRule = (issues, rule) => issues.some((issue) => issue.rule === rule);

// ── 상수 계약 ───────────────────────────────────────────────────────────
assert.equal(api.BUFFS_URL, "./world/buffs.json");
assert.equal(api.BUFFS_OVERRIDE_KEY, "signal-residue-buffs-override-v1");
assert.equal(api.BUFFS_URL, game.BUFFS_URL, "BUFFS_URL must match the game");
assert.equal(api.BUFFS_OVERRIDE_KEY, game.BUFFS_OVERRIDE_KEY, "override key must match the game");
assert.equal(api.BUFF_EDITOR_DRAFT_KEY, "signal-residue-buff-editor-draft-v1");
assert.deepEqual(api.TICK_KEYS, ["hp", "mind", "parts", "power", "clue"]);
assert.deepEqual(api.INCOMING_KEYS, ["hpTakenPct", "mindTakenPct"]);
assert.deepEqual(api.COMBAT_MOD_KEYS, ["bulletDamagePct", "contactDamagePct"]);
assert.deepEqual(api.REWARD_KEYS, ["parts", "power", "clue"]);
assert.deepEqual(api.STACK_MODES, ["stack", "refresh"]);
assert.deepEqual(api.KINDS, ["buff", "debuff"]);

// ── 시드 문서: 오류 0 · menhera 포함 ────────────────────────────────────
const seed = api.createSeedBuffDoc();
assert.equal(errorsOf(api.validateBuffDoc(seed)).length, 0, "seed doc must have 0 errors");
const seedMenhera = seed.buffs.find((buff) => buff.id === "menhera");
assert.ok(seedMenhera, "seed contains menhera");
assert.equal(seedMenhera.name, "멘헤라");
assert.equal(seedMenhera.kind, "debuff");
assert.equal(seedMenhera.stackMode, "stack");
assert.equal(seedMenhera.maxStacks, 5);
assert.equal(seedMenhera.duration, null);
assert.equal(seedMenhera.tick.mind, -1);
assert.equal(seedMenhera.incoming.mindTakenPct, 25);

// ── 시드 ↔ 배포 파일: 바이트 단위 일치 + 파일 정규화 무경고 ─────────────
const seedNormalized = api.normalizeBuffDoc(seed);
assert.equal(seedNormalized.warnings.length, 0, "seed normalizes with 0 warnings");
const serializedSeed = api.serializeBuffDoc(seedNormalized.doc);
const shippedText = readFileSync(path.join(root, "world", "buffs.json"), "utf8");
assert.equal(serializedSeed, shippedText, "serialize(seed) must be byte-identical to world/buffs.json");
const shippedNormalized = api.normalizeBuffDoc(JSON.parse(shippedText));
assert.equal(shippedNormalized.warnings.length, 0, "shipped file normalizes with 0 warnings");

// ── normalize∘parse∘serialize 고정점 · serialize 재실행 안정성 ──────────
{
  const reSerialized = api.serializeBuffDoc(api.normalizeBuffDoc(JSON.parse(serializedSeed)).doc);
  assert.equal(reSerialized, serializedSeed, "normalize∘parse∘serialize is a fixpoint on the seed");
  assert.equal(api.serializeBuffDoc(seed), api.serializeBuffDoc(seed), "serialize twice yields identical strings");

  // 비자명 문서(여러 버프, 유한 duration)에서도 고정점.
  const multi = api.normalizeBuffDoc({
    version: 1,
    buffs: [
      { id: "alpha", name: "알파", kind: "buff", stackMode: "stack", maxStacks: 3, duration: 4, tick: { clue: 1 } },
      { id: "beta", name: "베타", kind: "debuff", stackMode: "refresh", maxStacks: 1, duration: null, combat: { bulletDamagePct: 10 } }
    ]
  }).doc;
  const once = api.serializeBuffDoc(multi);
  const twice = api.serializeBuffDoc(api.normalizeBuffDoc(JSON.parse(once)).doc);
  assert.equal(twice, once, "fixpoint holds for a multi-buff doc with finite duration");
  assert.equal(api.normalizeBuffDoc(JSON.parse(once)).warnings.length, 0, "serialized output re-normalizes with 0 warnings");
}

// ── 직렬화 키 순서 고정 + null 명시 직렬화 ──────────────────────────────
{
  const parsed = JSON.parse(serializedSeed);
  assert.deepEqual(Object.keys(parsed), ["version", "buffs"], "top-level key order fixed");
  assert.deepEqual(
    Object.keys(parsed.buffs[0]),
    ["id", "name", "desc", "kind", "stackMode", "maxStacks", "duration", "tick", "incoming", "combat", "reward", "presentation"],
    "buff entry key order fixed"
  );
  assert.deepEqual(Object.keys(parsed.buffs[0].tick), ["hp", "mind", "parts", "power", "clue"], "tick key order fixed");
  assert.deepEqual(Object.keys(parsed.buffs[0].incoming), ["hpTakenPct", "mindTakenPct"], "incoming key order fixed");
  assert.deepEqual(Object.keys(parsed.buffs[0].combat), ["bulletDamagePct", "contactDamagePct"], "combat key order fixed");
  assert.deepEqual(Object.keys(parsed.buffs[0].reward), ["parts", "power", "clue"], "reward key order fixed");
  assert.deepEqual(Object.keys(parsed.buffs[0].presentation), ["badge", "icon", "portraitKey", "fx"], "presentation key order fixed");
  // null 은 생략이 아니라 명시적으로 존재해야 한다 (게임/파일 계약).
  assert.ok("duration" in parsed.buffs[0], "duration null is serialized, not omitted");
  assert.equal(parsed.buffs[0].duration, null);
  assert.ok("icon" in parsed.buffs[0].presentation, "icon null is serialized, not omitted");
  assert.equal(parsed.buffs[0].presentation.icon, null);
}

// ── normalizeBuffDoc: 쓰레기 수리 (게임 normalizeBuffDef 보정 미러) ─────
{
  const { doc, warnings } = api.normalizeBuffDoc({
    version: 1,
    buffs: [
      { id: "a", stackMode: "stack", maxStacks: "2.6", tick: { hp: "2.6", mystery: 4 } },
      { id: "b", stackMode: "stacck" },
      { id: "c", stackMode: "stack", maxStacks: -3 },
      { id: "d", stackMode: "stack", maxStacks: 2, duration: 2.6 },
      { id: "e", stackMode: "stack", maxStacks: 2, duration: null, tick: { mind: -1 } },
      { id: "f", stackMode: "refresh", maxStacks: 5 }
    ]
  });
  const byId = new Map(doc.buffs.map((buff) => [buff.id, buff]));

  assert.equal(byId.get("a").maxStacks, 3, 'string "2.6" maxStacks rounds like the game (Math.round)');
  assert.equal(byId.get("a").tick.hp, 3, 'string "2.6" tick value rounds to 3');
  assert.ok(!("mystery" in byId.get("a").tick), "unknown tick key dropped");
  assert.ok(warnings.some((w) => w.includes("mystery")), "unknown tick key recorded in warnings");
  assert.deepEqual(Object.keys(byId.get("a").tick), ["hp", "mind", "parts", "power", "clue"], "tick always carries exactly the 5 contract keys");

  assert.equal(byId.get("b").stackMode, "refresh", 'unknown stackMode "stacck" coerces to refresh');
  assert.ok(warnings.some((w) => w.includes("stackMode")), "stackMode coercion recorded");

  assert.equal(byId.get("c").maxStacks, 1, "maxStacks -3 clamps to 1");

  assert.equal(byId.get("d").duration, 3, "duration 2.6 rounds to 3");
  assert.ok(warnings.some((w) => w.includes("duration") && w.includes("3")), "duration rounding recorded");

  assert.equal(byId.get("e").duration, null, "duration null stays null (permanent)");

  assert.equal(byId.get("f").maxStacks, 1, "refresh forces maxStacks 1");
  assert.ok(warnings.some((w) => w.includes("refresh")), "refresh force recorded");

  // duration null 은 직렬화 왕복에서도 살아남는다.
  const roundTripped = api.normalizeBuffDoc(JSON.parse(api.serializeBuffDoc(doc))).doc;
  assert.equal(roundTripped.buffs.find((buff) => buff.id === "e").duration, null, "duration null survives serialize round-trip");

  // duration 이 숫자가 아닌 값 → 영구(null) 처리 + 경고.
  const badDuration = api.normalizeBuffDoc({ buffs: [{ id: "g", duration: "영영" }] });
  assert.equal(badDuration.doc.buffs[0].duration, null, "non-numeric duration → null");
  assert.ok(badDuration.warnings.some((w) => w.includes("duration")), "non-numeric duration recorded");

  // buffs 가 배열이 아니면 빈 카탈로그로 보정 — no-throw.
  assert.deepEqual(api.normalizeBuffDoc({ buffs: "junk" }).doc.buffs, [], "non-array buffs → []");
  assert.deepEqual(api.normalizeBuffDoc(null).doc, { version: 1, buffs: [] }, "null input → empty catalog");

  // presentation 보정: badge 기본값은 id 앞 2글자 대문자, 최대 2글자.
  const pres = api.normalizeBuffDoc({
    buffs: [
      { id: "menhera" },
      { id: "x", presentation: { badge: "LONGBADGE", icon: "", portraitKey: 3, fx: null } }
    ]
  }).doc;
  assert.equal(pres.buffs[0].presentation.badge, "ME", "badge defaults to first 2 chars of id, uppercased");
  assert.equal(pres.buffs[1].presentation.badge, "LO", "badge trimmed to 2 chars like the game");
  assert.equal(pres.buffs[1].presentation.icon, null, "empty icon → null");
  assert.equal(pres.buffs[1].presentation.portraitKey, null, "non-string portraitKey → null");
  assert.equal(pres.buffs[1].presentation.fx, null, "null fx stays null");

  // 알 수 없는 kind → buff + 경고 (게임과 동일).
  const badKind = api.normalizeBuffDoc({ buffs: [{ id: "k", kind: "curse" }] });
  assert.equal(badKind.doc.buffs[0].kind, "buff", 'unknown kind coerces to "buff"');
  assert.ok(badKind.warnings.some((w) => w.includes("kind")), "kind coercion recorded");

  // id 불량이어도 항목을 버리지 않는다 — 게임(하드 실패)과 달리 UI 에서 고치게 남긴다.
  const keptId = api.normalizeBuffDoc({ buffs: [{ id: "잘못된 id!" }, {}] }).doc;
  assert.equal(keptId.buffs.length, 2, "invalid/missing id entries are kept for repair");
  assert.equal(keptId.buffs[0].id, "잘못된 id!", "raw id string preserved via toText");
  assert.equal(keptId.buffs[1].id, "", "missing id becomes empty string");
}

// ── validateBuffDoc: 규칙별 발화 (정규화를 거치지 않은 직접 구성 문서) ──
function baseBuff(overrides) {
  return Object.assign({
    id: "base",
    name: "기본",
    desc: "",
    kind: "buff",
    stackMode: "stack",
    maxStacks: 2,
    duration: null,
    tick: { hp: 0, mind: -1, parts: 0, power: 0, clue: 0 },
    incoming: { hpTakenPct: 0, mindTakenPct: 0 },
    combat: { bulletDamagePct: 0, contactDamagePct: 0 },
    reward: { parts: 0, power: 0, clue: 0 },
    presentation: { badge: "BS", icon: null, portraitKey: null, fx: null }
  }, overrides);
}
const docOf = (...buffs) => ({ version: 1, buffs });

assert.equal(api.validateBuffDoc(docOf(baseBuff())).length, 0, "base buff is issue-free");

{
  const issues = api.validateBuffDoc(docOf(baseBuff({ id: "  " })));
  assert.ok(hasRule(issues, "빈 버프 id"), "blank id fires");
  assert.equal(errorsOf(issues).length >= 1, true);
}
{
  const issues = api.validateBuffDoc(docOf(baseBuff(), baseBuff({ name: "복제" })));
  assert.ok(hasRule(issues, "중복 버프 id"), "duplicate id fires");
}
{
  const issues = api.validateBuffDoc(docOf(baseBuff({ id: "2bad id!" })));
  assert.ok(hasRule(issues, "잘못된 id 패턴"), "id pattern violation fires (must match /^[A-Za-z][\\w-]*$/)");
  assert.equal(api.validateBuffDoc(docOf(baseBuff({ id: "ok-id_2" }))).some((i) => i.rule === "잘못된 id 패턴"), false, "valid id passes the pattern");
}
{
  const issues = api.validateBuffDoc(docOf(baseBuff({ name: "  " })));
  assert.ok(hasRule(issues, "빈 이름"), "blank name warns");
  assert.equal(warningsOf(issues).some((i) => i.rule === "빈 이름"), true, "blank name is a warning, not an error");
}
{
  // normalize 는 maxStacks 를 1 로 클램프한다 — 이 규칙은 정규화 밖에서 만들어진
  // (혹은 라이브 편집으로 깨진) 문서를 잡는다. validate-vs-normalize 책임 분리.
  const issues = api.validateBuffDoc(docOf(baseBuff({ maxStacks: 0 })));
  assert.ok(hasRule(issues, "maxStacks 범위"), "maxStacks < 1 fires");
  assert.ok(hasRule(api.validateBuffDoc(docOf(baseBuff({ maxStacks: 2.5 }))), "maxStacks 범위"), "non-integer maxStacks fires");
}
{
  const issues = api.validateBuffDoc(docOf(baseBuff({ stackMode: "refresh", maxStacks: 3 })));
  assert.ok(hasRule(issues, "refresh 스택 초과"), "refresh with maxStacks > 1 warns");
}
{
  const issues = api.validateBuffDoc(docOf(baseBuff({ tick: { hp: 0, mind: 0, parts: 0, power: 0, clue: 0 } })));
  assert.ok(hasRule(issues, "효과 없음"), "all-zero tick/incoming/combat/reward warns");
  // reward 하나라도 0 이 아니면 발화하지 않는다.
  const rewarded = api.validateBuffDoc(docOf(baseBuff({
    tick: { hp: 0, mind: 0, parts: 0, power: 0, clue: 0 },
    reward: { parts: 1, power: 0, clue: 0 }
  })));
  assert.equal(hasRule(rewarded, "효과 없음"), false, "non-zero reward suppresses the no-effect warning");
}
{
  const issues = api.validateBuffDoc(docOf(baseBuff({ presentation: { badge: "", icon: null, portraitKey: null, fx: null } })));
  assert.ok(hasRule(issues, "badge 없음"), "missing badge warns");
}
{
  // issue 형태 계약 — world-editor 와 동일한 {severity, rule, ref, message}.
  const issues = api.validateBuffDoc(docOf(baseBuff({ id: "" })));
  assert.ok(issues.length > 0);
  issues.forEach((issue) => {
    assert.ok(issue.severity === "error" || issue.severity === "warning");
    assert.equal(typeof issue.rule, "string");
    assert.equal(issue.ref.kind, "buff");
    assert.equal(typeof issue.ref.id, "string");
    assert.equal(typeof issue.message, "string");
  });
}

// ── duplicateBuffInDoc: "-2"/"-3" 접미사 (게임의 중복 보정 패턴 미러) ────
{
  const doc = api.createSeedBuffDoc();
  const firstCopy = api.duplicateBuffInDoc(doc, "menhera");
  assert.equal(firstCopy, "menhera-2", "first duplicate gets -2 suffix");
  assert.equal(doc.buffs.length, 2);
  assert.equal(doc.buffs[1].id, "menhera-2", "clone inserted right after the source");
  const secondCopy = api.duplicateBuffInDoc(doc, "menhera");
  assert.equal(secondCopy, "menhera-3", "next duplicate skips the taken -2 suffix");
  assert.equal(doc.buffs[1].id, "menhera-3", "clone inserted right after the source, before the older copy");
  // 깊은 복제 — 사본 편집이 원본에 번지지 않는다.
  doc.buffs[1].tick.mind = -9;
  assert.equal(doc.buffs[0].tick.mind, -1, "clone is deep — original untouched");
  assert.equal(api.duplicateBuffInDoc(doc, "ghost"), null, "unknown id refused");
}

// ── 게임 계약 교차 검증: 에디터 직렬화 문서를 게임이 그대로 수용 ─────────
{
  const gameNormalized = game.normalizeBuffsDoc(JSON.parse(api.serializeBuffDoc(seed)));
  assert.equal(gameNormalized.ok, true, "editor-serialized seed normalizes ok in the game");
  assert.equal(gameNormalized.errors.length, 0, "game records no soft errors for the seed");
  const gameMenhera = gameNormalized.buffs.find((buff) => buff.id === "menhera");
  assert.ok(gameMenhera, "game sees menhera");
  assert.equal(gameMenhera.tick.mind, -1, "tick.mind reaches the game intact");
  assert.equal(gameMenhera.incoming.mindTakenPct, 25, "incoming.mindTakenPct reaches the game intact");
  assert.equal(gameMenhera.maxStacks, 5, "maxStacks reaches the game intact");
  assert.equal(gameMenhera.duration, null, "duration null reaches the game intact");

  // 내장 폴백(DEFAULT_BUFFS)과 시드도 동일 내용 — 카탈로그 3원(파일/시드/내장) 정합.
  const embedded = game.normalizeBuffsDoc(game.DEFAULT_BUFFS);
  assert.equal(embedded.ok, true);
  assert.deepEqual(
    game.normalizeBuffsDoc(JSON.parse(serializedSeed)).buffs,
    embedded.buffs,
    "seed and the game's embedded DEFAULT_BUFFS agree"
  );
}

console.log("validate-buff-editor: 모든 검증 통과 (버프 에디터 순수 헬퍼 OK)");

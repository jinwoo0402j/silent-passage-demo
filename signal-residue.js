/*
 * 관제 잔상 (SIGNAL RESIDUE)
 * 윤회 : 무명 — 관제 모니터 렌즈, 시간대·NPC 스케줄 기반 장소 탐사.
 *
 * 모델: 그리드의 장소를 방향키/클릭으로 이동(이동 = 시간 1슬롯 소모).
 * 장소에 들어가면 그 시간대에 거기 있는 NPC 와 장소 자체의 행동 목록이 뜬다.
 * 행동 = 장면(대사 몇 줄 + 선택지 → 효과) 또는 전투 진입. 행동 해소 = 시간 1슬롯.
 * 아침/낮/저녁/밤 슬롯이 모두 지나면 다음 날. 자원은 HP·정신력·수집물뿐.
 * HP 0 = 신체 한계, 정신력 0 = 자아 한계 → 게임 오버(R 재시작).
 *
 * 월드 데이터: localStorage 오버라이드(월드 에디터 미리보기)
 *   → world/locations.json fetch → 내장 DEFAULT_WORLD 폴백.
 * 순수 시뮬 씨임: globalThis.SignalResidue.
 */
(function () {
  "use strict";

  const WORLD_URL = "./world/locations.json";
  const WORLD_OVERRIDE_KEY = "signal-residue-world-override-v1";
  const BUFFS_URL = "./world/buffs.json";
  const BUFFS_OVERRIDE_KEY = "signal-residue-buffs-override-v1";

  // 내장 폴백 월드 — world/locations.json 과 내용 동일하게 유지한다(테스트로 검증).
  const DEFAULT_WORLD = {
    version: 1,
    meta: { startRoomId: "start", startSlot: 0, slots: ["아침", "낮", "저녁", "밤"] },
    rooms: [
      {
        id: "start", x: 0, y: 1, name: "회수 지점", code: "HOME", kind: "safe",
        desc: "외곽 진입로의 임시 거점. 관제 신호가 가장 또렷하게 닿는다.",
        arrival: [
          "관제 화면이 회수 지점 좌표를 다시 잡는다.",
          "바람에 안테나가 운다. 신호는 아직 또렷하다."
        ],
        actions: [
          {
            id: "start-log", label: "통신 기록 확인", type: "scene",
            scene: {
              lines: [
                "단말이 지난 교신 기록을 되감는다.",
                "“……아빠, 듣고 있어요? 여기 바람 소리가 이상해요.”"
              ],
              choices: [
                { text: "기록을 끝까지 듣는다", effects: { hp: 0, mind: -3, parts: 0, power: 0, clue: 1 }, buffs: [{ op: "grant", id: "menhera", stacks: 1 }], result: "잡음 사이에서 좌표 조각을 받아 적었다. 목소리가 머리에서 떠나지 않는다." },
                { text: "재생을 멈춘다", effects: { hp: 0, mind: 2, parts: 0, power: 0, clue: 0 }, result: "심호흡. 지금은 앞으로 갈 궁리만 한다." }
              ]
            }
          }
        ]
      },
      {
        id: "safe", x: 1, y: 1, name: "창고", code: "창고", kind: "safe",
        desc: "침수선 위에 남은 물류 창고. 선반 대부분은 비었지만 손 닿는 곳은 남아 있다.",
        arrival: [
          "셔터 틈으로 아이가 미끄러져 들어간다.",
          "젖은 골판지 냄새. 선반 그림자 사이로 렌즈가 초점을 맞춘다."
        ],
        actions: [
          {
            id: "safe-shelf", label: "선반 뒤지기", type: "scene",
            scene: {
              lines: ["선반 안쪽, 방수포에 싸인 상자가 손에 걸린다."],
              choices: [
                { text: "겉에 있는 것만 챙긴다", effects: { hp: 0, mind: 0, parts: 2, power: 0, clue: 0 }, result: "부품 몇 점. 손은 다치지 않았다." },
                { text: "안쪽까지 손을 뻗는다", effects: { hp: -2, mind: -4, parts: 4, power: 1, clue: 0 }, result: "날카로운 모서리에 긁혔지만 수확이 크다." }
              ]
            }
          },
          {
            id: "safe-drone", label: "경비 드론 제압", type: "combat",
            win: {
              effects: { hp: 0, mind: -4, parts: 3, power: 6, clue: 0 },
              result: "드론이 멎었다. 코어에서 전력 셀을 뽑아냈다."
            }
          }
        ]
      }
    ],
    npcs: [
      {
        id: "npc-scav", name: "고물상 노인",
        desc: "침수 구역을 돌며 고철을 줍는 노인. 관제 채널 밖의 소문에 밝다.",
        schedule: { "0": "safe", "1": "safe", "2": "start", "3": null },
        actions: [
          {
            id: "scav-talk", label: "말 걸기", type: "scene",
            scene: {
              lines: [
                "노인은 고철 더미에서 눈을 떼지 않는다.",
                "“관제탑 아이로구나. 여긴 낮에도 조용하지 않아.”"
              ],
              choices: [
                { text: "구역 소식을 묻는다", effects: { hp: 0, mind: 0, parts: 0, power: 0, clue: 1 }, result: "“동쪽 격벽 너머, 밤엔 불빛이 돈다더라.”" },
                { text: "부품을 나눠 준다", effects: { hp: 0, mind: 3, parts: -1, power: 0, clue: 0 }, buffs: [{ op: "remove", id: "menhera", stacks: null }], result: "노인이 처음으로 웃었다. 얽힌 마음이 조금 풀린다." }
              ]
            },
            sceneBySlot: {
              "2": {
                lines: [
                  "저녁, 노인은 회수 지점 근처까지 내려와 있다.",
                  "“해 지기 전엔 거처로 돌아가라. 밤엔 나도 안 다닌다.”"
                ],
                choices: [
                  { text: "왜 밤을 피하냐고 묻는다", effects: { hp: 0, mind: -2, parts: 0, power: 0, clue: 1 }, result: "“밤에 도는 건 드론만이 아니야.” 노인의 목소리가 낮아졌다." },
                  { text: "고개만 끄덕인다", effects: { hp: 0, mind: 1, parts: 0, power: 0, clue: 0 }, result: "노인은 어둠 속으로 사라졌다." }
                ]
              }
            }
          }
        ]
      }
    ]
  };

  const LOOT_KEYS = ["parts", "power", "clue"];

  // ── 버프/디버프 카탈로그 ────────────────────────────────────────────────
  // 내장 폴백 버프 — world/buffs.json 과 내용 동일하게 유지한다(테스트로 검증).
  // tick 은 스택당·슬롯당 스탯 델타(배율 미적용 — 자기 증폭 루프 방지).
  // incoming/combat 은 스택당 가산 퍼센트(+25 = 25% 더 받음), reward 는 스택당 +N(획득 시에만).
  const DEFAULT_BUFFS = {
    version: 1,
    buffs: [
      {
        id: "menhera",
        name: "멘헤라",
        desc: "마음이 안쪽으로 접힌다. 매 슬롯 정신력이 깎이고, 정신 피해가 더 아프다.",
        kind: "debuff",
        stackMode: "stack",
        maxStacks: 5,
        duration: null,
        tick: { hp: 0, mind: -1, parts: 0, power: 0, clue: 0 },
        incoming: { hpTakenPct: 0, mindTakenPct: 25 },
        combat: { bulletDamagePct: 0, contactDamagePct: 0 },
        reward: { parts: 0, power: 0, clue: 0 },
        presentation: { badge: "MH", icon: null, portraitKey: "menhera", fx: "menhera" }
      }
    ]
  };

  const INCOMING_KEYS = ["hpTakenPct", "mindTakenPct"];
  const COMBAT_MOD_KEYS = ["bulletDamagePct", "contactDamagePct"];
  const BUFF_ID_PATTERN = /^[A-Za-z][\w-]*$/; // id 는 data-* 속성·로그에 들어간다.

  // ── 월드 정규화 — 순수·no-throw. 하드 실패는 ok:false, 소프트 문제는 보정+errors 기록.
  function normalizeEffects(raw, errors, where) {
    const out = { hp: 0, mind: 0, parts: 0, power: 0, clue: 0 };
    if (raw && typeof raw === "object") {
      Object.entries(raw).forEach(([key, value]) => {
        if (!(key in out)) { errors.push(`${where}: 알 수 없는 효과 키 "${key}" 무시`); return; }
        const n = Number(value);
        out[key] = Number.isFinite(n) ? Math.round(n) : 0;
      });
    }
    return out;
  }

  // 선택지/전투 승리의 버프 op 목록 정규화 — effects 밖 형제 필드(5키 계약 불변).
  // grant: stacks ≥ 1(기본 1). remove: stacks null = 전부 제거, n = n스택 제거.
  function normalizeBuffOps(raw, errors, where) {
    if (!Array.isArray(raw)) {
      if (raw != null) errors.push(`${where}: buffs 는 배열이어야 합니다 — 무시`);
      return [];
    }
    const out = [];
    raw.forEach((entry, i) => {
      const src = entry && typeof entry === "object" ? entry : {};
      const op = src.op === "grant" || src.op === "remove" ? src.op : null;
      const id = typeof src.id === "string" && src.id ? src.id : null;
      if (!op || !id) {
        errors.push(`${where}.buffs[${i}]: op/id 가 올바르지 않습니다 — 항목 무시`);
        return;
      }
      let stacks;
      if (op === "grant") {
        const n = Number(src.stacks);
        stacks = Number.isFinite(n) ? Math.max(1, Math.round(n)) : 1;
      } else if (src.stacks == null) {
        stacks = null;
      } else {
        const n = Number(src.stacks);
        stacks = Number.isFinite(n) ? Math.max(1, Math.round(n)) : null;
      }
      out.push({ op, id, stacks });
    });
    return out;
  }

  function normalizeScene(raw, errors, where) {
    const src = raw && typeof raw === "object" ? raw : {};
    const lines = Array.isArray(src.lines)
      ? src.lines.filter((l) => typeof l === "string" && l.length > 0)
      : [];
    let choices = Array.isArray(src.choices) ? src.choices : [];
    choices = choices.map((c, i) => {
      const choice = c && typeof c === "object" ? c : {};
      return {
        text: typeof choice.text === "string" && choice.text ? choice.text : "확인",
        effects: normalizeEffects(choice.effects, errors, `${where}.choices[${i}]`),
        buffs: normalizeBuffOps(choice.buffs, errors, `${where}.choices[${i}]`),
        result: typeof choice.result === "string" && choice.result ? choice.result : null
      };
    });
    // 선택지 없는 장면도 해소(시간 소모)가 가능해야 한다 → "확인" 기본 주입.
    if (choices.length === 0) choices = [{ text: "확인", effects: normalizeEffects(null, errors, where), buffs: [], result: null }];
    return { lines, choices };
  }

  function normalizeAction(raw, errors, where, ownerId, index, slotCount, usedIds) {
    const src = raw && typeof raw === "object" ? raw : {};
    let id = typeof src.id === "string" && src.id ? src.id : `${ownerId}-a${index}`;
    if (usedIds) {
      // 같은 소유자 안에서 행동 id 가 겹치면 뒤 항목이 영영 실행 불가가 된다 → 접미사로 분리.
      if (usedIds.has(id)) {
        let n = 2;
        while (usedIds.has(`${id}-${n}`)) n += 1;
        errors.push(`${where}: 중복 행동 id "${id}" → "${id}-${n}" 로 보정`);
        id = `${id}-${n}`;
      }
      usedIds.add(id);
    }
    const label = typeof src.label === "string" && src.label ? src.label : "행동";
    if (label === "행동" && src.label !== "행동") errors.push(`${where}: label 누락 — "행동"으로 대체`);
    let type = src.type === "combat" ? "combat" : "scene";
    if (src.type && src.type !== "scene" && src.type !== "combat") {
      errors.push(`${where}: 알 수 없는 type "${src.type}" → scene 으로 보정`);
      type = "scene";
    }
    const action = { id, label, type };
    if (type === "combat") {
      const win = src.win && typeof src.win === "object" ? src.win : {};
      action.win = {
        effects: normalizeEffects(win.effects, errors, `${where}.win`),
        buffs: normalizeBuffOps(win.buffs, errors, `${where}.win`),
        result: typeof win.result === "string" && win.result ? win.result : null
      };
    } else {
      action.scene = normalizeScene(src.scene, errors, `${where}.scene`);
      if (src.sceneBySlot && typeof src.sceneBySlot === "object") {
        const bySlot = {};
        Object.entries(src.sceneBySlot).forEach(([key, value]) => {
          const idx = Number(key);
          if (!Number.isInteger(idx) || idx < 0 || idx >= slotCount) {
            errors.push(`${where}.sceneBySlot: 잘못된 슬롯 키 "${key}" 무시`);
            return;
          }
          bySlot[String(idx)] = normalizeScene(value, errors, `${where}.sceneBySlot[${key}]`);
        });
        if (Object.keys(bySlot).length > 0) action.sceneBySlot = bySlot;
      }
    }
    return action;
  }

  function normalizeWorld(raw) {
    const errors = [];
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.rooms) || raw.rooms.length === 0) {
      return { ok: false, world: null, errors: ["world: rooms 배열이 필요합니다"] };
    }
    const meta = raw.meta && typeof raw.meta === "object" ? raw.meta : {};
    const slots = Array.isArray(meta.slots) && meta.slots.length > 0
      ? meta.slots.map((s) => (typeof s === "string" && s ? s : "?"))
      : ["아침", "낮", "저녁", "밤"];
    const slotCount = slots.length;

    const rooms = [];
    const roomIds = new Set();
    const coords = new Set();
    for (let i = 0; i < raw.rooms.length; i += 1) {
      const src = raw.rooms[i];
      if (!src || typeof src !== "object") continue;
      const id = typeof src.id === "string" && src.id ? src.id : "";
      if (!id) return { ok: false, world: null, errors: [`rooms[${i}]: id 누락`] };
      if (roomIds.has(id)) return { ok: false, world: null, errors: [`rooms: 중복 id "${id}"`] };
      const x = Number(src.x), y = Number(src.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) {
        return { ok: false, world: null, errors: [`room "${id}": 좌표가 0 이상의 정수가 아닙니다`] };
      }
      const key = `${x},${y}`;
      if (coords.has(key)) return { ok: false, world: null, errors: [`room "${id}": (${x},${y}) 좌표 겹침`] };
      roomIds.add(id);
      coords.add(key);
      const actionIds = new Set();
      const actions = (Array.isArray(src.actions) ? src.actions : [])
        .map((a, j) => normalizeAction(a, errors, `room "${id}".actions[${j}]`, id, j, slotCount, actionIds));
      let kind = typeof src.kind === "string" && src.kind ? src.kind : "safe";
      if (!/^[A-Za-z][\w-]*$/.test(kind)) {
        // kind 는 CSS 클래스로 들어간다 — 공백/특수문자면 classList.add 가 던진다.
        errors.push(`room "${id}": 잘못된 kind "${kind}" → safe 로 보정`);
        kind = "safe";
      }
      rooms.push({
        id, x, y,
        name: typeof src.name === "string" && src.name ? src.name : id,
        code: typeof src.code === "string" && src.code ? src.code : id.slice(0, 4).toUpperCase(),
        kind,
        icon: typeof src.icon === "string" && src.icon ? src.icon : null,
        desc: typeof src.desc === "string" ? src.desc : "",
        arrival: Array.isArray(src.arrival)
          ? src.arrival.filter((l) => typeof l === "string" && l.length > 0)
          : [],
        actions
      });
    }
    if (rooms.length === 0) return { ok: false, world: null, errors: ["world: 유효한 방이 없습니다"] };

    const startRoomId = typeof meta.startRoomId === "string" && roomIds.has(meta.startRoomId)
      ? meta.startRoomId : null;
    if (!startRoomId) return { ok: false, world: null, errors: ["meta.startRoomId 가 존재하는 방이 아닙니다"] };
    let startSlot = Number(meta.startSlot);
    if (!Number.isInteger(startSlot) || startSlot < 0 || startSlot >= slotCount) {
      if (meta.startSlot != null) errors.push("meta.startSlot 범위 밖 → 0 으로 보정");
      startSlot = 0;
    }

    const npcs = [];
    const npcIds = new Set();
    (Array.isArray(raw.npcs) ? raw.npcs : []).forEach((src, i) => {
      if (!src || typeof src !== "object") return;
      const id = typeof src.id === "string" && src.id ? src.id : "";
      if (!id) { errors.push(`npcs[${i}]: id 누락 — 항목 제외`); return; }
      if (npcIds.has(id)) { errors.push(`npcs: 중복 id "${id}" — 뒤 항목 제외`); return; }
      npcIds.add(id);
      const schedule = {};
      const rawSchedule = src.schedule && typeof src.schedule === "object" ? src.schedule : {};
      for (let s = 0; s < slotCount; s += 1) {
        const value = rawSchedule[String(s)];
        if (value == null) { schedule[String(s)] = null; continue; }
        if (typeof value === "string" && roomIds.has(value)) { schedule[String(s)] = value; continue; }
        errors.push(`npc "${id}".schedule[${s}]: 알 수 없는 방 "${value}" → 부재 처리`);
        schedule[String(s)] = null;
      }
      const actionIds = new Set();
      const actions = (Array.isArray(src.actions) ? src.actions : [])
        .map((a, j) => normalizeAction(a, errors, `npc "${id}".actions[${j}]`, id, j, slotCount, actionIds));
      npcs.push({
        id,
        name: typeof src.name === "string" && src.name ? src.name : id,
        desc: typeof src.desc === "string" ? src.desc : "",
        schedule,
        actions
      });
    });

    return {
      ok: true,
      world: { version: 1, meta: { startRoomId, startSlot, slots }, rooms, npcs },
      errors
    };
  }

  // ── 버프 카탈로그 정규화 — 순수·no-throw. id 불량/중복은 하드 실패. ─────
  function normalizeBuffDef(raw, index, errors) {
    const src = raw && typeof raw === "object" ? raw : {};
    const id = typeof src.id === "string" && src.id ? src.id : "";
    if (!id) return { ok: false, error: `buffs[${index}]: id 누락` };
    if (!BUFF_ID_PATTERN.test(id)) return { ok: false, error: `buff "${id}": id 는 영문/숫자/-/_ 만 허용` };
    const where = `buff "${id}"`;

    let kind = src.kind === "debuff" ? "debuff" : "buff";
    if (src.kind && src.kind !== "buff" && src.kind !== "debuff") {
      errors.push(`${where}: 알 수 없는 kind "${src.kind}" → buff 로 보정`);
    }
    let stackMode = src.stackMode === "stack" ? "stack" : "refresh";
    if (src.stackMode && src.stackMode !== "stack" && src.stackMode !== "refresh") {
      errors.push(`${where}: 알 수 없는 stackMode "${src.stackMode}" → refresh 로 보정`);
    }
    let maxStacks = Number(src.maxStacks);
    maxStacks = Number.isFinite(maxStacks) ? Math.max(1, Math.round(maxStacks)) : 1;
    if (stackMode === "refresh" && maxStacks > 1) {
      errors.push(`${where}: refresh 모드는 maxStacks 1 로 강제`);
      maxStacks = 1;
    }
    let duration = null;
    if (src.duration != null) {
      const n = Number(src.duration);
      if (Number.isFinite(n)) {
        duration = Math.max(1, Math.round(n));
        if (duration !== n) errors.push(`${where}: duration ${src.duration} → ${duration} 로 보정`);
      } else {
        errors.push(`${where}: duration 이 숫자가 아님 → 영구 처리`);
      }
    }
    const pctBlock = (value, keys, label) => {
      const out = {};
      keys.forEach((key) => { out[key] = 0; });
      if (value && typeof value === "object") {
        Object.entries(value).forEach(([key, v]) => {
          if (!(key in out)) { errors.push(`${where}.${label}: 알 수 없는 키 "${key}" 무시`); return; }
          const n = Number(v);
          out[key] = Number.isFinite(n) ? Math.round(n) : 0;
        });
      }
      return out;
    };
    const pres = src.presentation && typeof src.presentation === "object" ? src.presentation : {};
    return {
      ok: true,
      buff: {
        id,
        name: typeof src.name === "string" && src.name ? src.name : id,
        desc: typeof src.desc === "string" ? src.desc : "",
        kind,
        stackMode,
        maxStacks,
        duration,
        tick: normalizeEffects(src.tick, errors, `${where}.tick`),
        incoming: pctBlock(src.incoming, INCOMING_KEYS, "incoming"),
        combat: pctBlock(src.combat, COMBAT_MOD_KEYS, "combat"),
        reward: pctBlock(src.reward, LOOT_KEYS, "reward"),
        presentation: {
          badge: typeof pres.badge === "string" && pres.badge
            ? pres.badge.slice(0, 2)
            : id.slice(0, 2).toUpperCase(),
          icon: typeof pres.icon === "string" && pres.icon ? pres.icon : null,
          portraitKey: typeof pres.portraitKey === "string" && pres.portraitKey ? pres.portraitKey : null,
          fx: typeof pres.fx === "string" && pres.fx ? pres.fx : null
        }
      }
    };
  }

  function normalizeBuffsDoc(raw) {
    const errors = [];
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.buffs)) {
      return { ok: false, buffs: null, errors: ["buffs: buffs 배열이 필요합니다"] };
    }
    const buffs = [];
    const ids = new Set();
    for (let i = 0; i < raw.buffs.length; i += 1) {
      const n = normalizeBuffDef(raw.buffs[i], i, errors);
      if (!n.ok) return { ok: false, buffs: null, errors: [n.error] };
      if (ids.has(n.buff.id)) return { ok: false, buffs: null, errors: [`buffs: 중복 id "${n.buff.id}"`] };
      ids.add(n.buff.id);
      buffs.push(n.buff);
    }
    return { ok: true, buffs, errors };
  }

  let world = normalizeWorld(DEFAULT_WORLD).world;
  let worldSource = "embedded"; // "embedded" | "file" | "override"
  let buffList = normalizeBuffsDoc(DEFAULT_BUFFS).buffs;
  let buffMap = new Map(buffList.map((b) => [b.id, b]));
  let buffsSource = "embedded"; // "embedded" | "file" | "override"

  function setBuffs(nextBuffs, source) {
    buffList = Array.isArray(nextBuffs) ? nextBuffs : [];
    buffMap = new Map(buffList.map((b) => [b.id, b]));
    if (source) buffsSource = source;
  }
  function getBuffs() { return buffList; }
  function buffDef(id) { return buffMap.get(id) || null; }

  async function loadBuffs() {
    const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : null;
    if (!params || params.get("buffs") !== "default") {
      try { // 1) 버프 에디터 미리보기 오버라이드
        const rawText = typeof localStorage !== "undefined" ? localStorage.getItem(BUFFS_OVERRIDE_KEY) : null;
        if (rawText) {
          const n = normalizeBuffsDoc(JSON.parse(rawText));
          if (n.ok) return { buffs: n.buffs, source: "override", errors: n.errors };
        }
      } catch (_) { /* 손상된 오버라이드는 무시 */ }
      try { // 2) 배포 파일 (file:// 에선 실패 → 폴백)
        const res = await fetch(BUFFS_URL, { cache: "no-store" });
        if (res.ok) {
          const n = normalizeBuffsDoc(await res.json());
          if (n.ok) return { buffs: n.buffs, source: "file", errors: n.errors };
        }
      } catch (_) { /* fetch 불가 환경 */ }
    }
    return { buffs: normalizeBuffsDoc(DEFAULT_BUFFS).buffs, source: "embedded", errors: [] };
  }

  function setWorld(nextWorld, source) {
    world = nextWorld;
    if (source) worldSource = source;
    gridBuilt = false; // 그리드 DOM 캐시 무효화 — 다음 렌더에서 재구축.
    cellEls.clear();
  }
  function getWorld() { return world; }

  async function loadWorld() {
    const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : null;
    if (!params || params.get("world") !== "default") {
      try { // 1) 월드 에디터 미리보기 오버라이드
        const rawText = typeof localStorage !== "undefined" ? localStorage.getItem(WORLD_OVERRIDE_KEY) : null;
        if (rawText) {
          const n = normalizeWorld(JSON.parse(rawText));
          if (n.ok) return { world: n.world, source: "override", errors: n.errors };
        }
      } catch (_) { /* 손상된 오버라이드는 무시 */ }
      try { // 2) 배포 파일 (file:// 에선 실패 → 폴백)
        const res = await fetch(WORLD_URL, { cache: "no-store" });
        if (res.ok) {
          const n = normalizeWorld(await res.json());
          if (n.ok) return { world: n.world, source: "file", errors: n.errors };
        }
      } catch (_) { /* fetch 불가 환경 */ }
    }
    return { world: normalizeWorld(DEFAULT_WORLD).world, source: "embedded", errors: [] };
  }

  // 전투 규칙(초기 수치 — 그대로).
  const COMBAT = {
    enemyStagger: 100,      // 제압 게이지 최대
    bulletDamage: 8,        // 탄막 피격 → integrity -8
    contactDamage: 10       // 적 접촉 → integrity -10
  };

  const STATUS_EVENT_MS = 1600;
  const STATUS_PORTRAITS = {
    normal: "./assets/ui/signal-residue/type07a-status-normal.png",
    anxious: "./assets/ui/signal-residue/type07a-status-anxious.png",
    hurt: "./assets/ui/signal-residue/type07a-status-hurt.png",
    combined: "./assets/ui/signal-residue/type07a-status-combined.png",
    menhera: "./assets/ui/signal-residue/type07a-status-menhera.png",
  };
  // 에셋이 아직 없을 수 있는 초상화는 로드 프로브 성공 전까지 잠근다 — 깨진 img 방지.
  const PORTRAIT_OK = { menhera: false };
  function probePortrait(key) {
    if (typeof Image === "undefined" || !STATUS_PORTRAITS[key]) return;
    const probe = new Image();
    probe.onload = () => { PORTRAIT_OK[key] = true; renderIfMounted(); };
    probe.src = STATUS_PORTRAITS[key];
  }

  function createState() {
    return {
      currentId: world.meta.startRoomId,
      visited: [world.meta.startRoomId],
      day: 1,
      slot: world.meta.startSlot,   // world.meta.slots 인덱스
      integrity: 100,               // HP — 신체 내구도. 0 이면 신체 한계.
      stability: 82,                // 정신력 — 자아 안정도. 0 이면 자아 한계.
      loot: { parts: 0, power: 0, clue: 0 },
      buffs: [],                    // [{ id, stacks, remaining }] — remaining null = 영구.
      statusEvent: null,            // { portraitKey, until } — 최근 사건 표정 우선 표시.
      buffEvent: null,              // { id, until } — 방금 부여/중첩된 버프 아이콘 팝.
      scene: null,                  // 진행 중 장면 ctx (startAction 에서 구성)
      location: null,               // 장소 체류 ctx { roomId, lines, lineIndex, phase:"arrival"|"hub" }
      lastResult: null,             // { label, text, effects } — 다음 이동까지 유지되는 결과판
      blocked: false,
      mode: "grid",                 // "grid" | "combat" — 전투 중엔 그리드 입력 무시, 반대도.
      combatCtx: null,              // { roomId, npcId, actionId, label, win } — 전투 승리 보상 맥락
      gameOver: false,
      gameOverReason: null,         // "body" | "mind"
      log: ["외곽 진입. 회수 지점에서 관제를 시작한다."]
    };
  }

  let state = createState();
  let statusRefreshTimer = 0;

  // ── 순수 헬퍼 ──────────────────────────────────────────────────────────
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  // 월드 데이터 문자열이 innerHTML 에 들어가는 경로용 — 오버라이드 JSON 주입 차단.
  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
    ));
  }
  function pushLog(line) {
    state.log.unshift(line);
    if (state.log.length > 80) state.log.length = 80; // 무한 성장 방지
  }
  function roomById(id) { return world.rooms.find((r) => r.id === id) || null; }
  function roomAt(x, y) { return world.rooms.find((r) => r.x === x && r.y === y) || null; }
  function currentRoom() { return roomById(state.currentId); }
  function isAdjacent(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1; }
  function adjacentRooms() {
    const cur = currentRoom();
    return world.rooms.filter((r) => cur && isAdjacent(cur, r));
  }
  function isAdjacentToCurrent(room) { return adjacentRooms().some((n) => n.id === room.id); }
  // 방이 안개에서 드러나는가: 현재 방 / 방문한 방 / 현재 방의 인접.
  function isRevealed(room) {
    if (!room) return false;
    return room.id === state.currentId ||
      state.visited.includes(room.id) ||
      isAdjacentToCurrent(room);
  }
  function canEnter(room) { return !!room && adjacentRooms().some((n) => n.id === room.id); }
  function canSelectRoom(room) { return !!room && (room.id === state.currentId || canEnter(room)); }
  function clamp(v) { return Math.max(0, Math.min(100, Math.round(v))); }

  // ── 시간·스케줄 ────────────────────────────────────────────────────────
  function slotKey() { return String(state.slot); }
  function slotLabel(slot = state.slot) { return world.meta.slots[slot] || "?"; }
  // 시간 1슬롯 진행. 마지막 슬롯을 넘기면 다음 날 첫 슬롯.
  function advanceTime() {
    state.slot += 1;
    if (state.slot >= world.meta.slots.length) {
      state.slot = 0;
      state.day += 1;
      pushLog(`──── ${state.day}일차 ${slotLabel()}`);
    }
    tickBuffs(); // 지속 상태(버프/디버프) 틱 — 유일한 턴 진행 지점.
  }
  function npcsInRoom(roomId, slot = state.slot) {
    return world.npcs.filter((npc) => npc.schedule[String(slot)] === roomId);
  }
  // 현재 방에서 지금 고를 수 있는 행동 목록 — 장소 행동 먼저, 그다음 NPC 순서대로.
  function availableActions() {
    if (state.gameOver || state.mode === "combat" || state.scene) return [];
    const room = currentRoom();
    if (!room) return [];
    const list = room.actions.map((action) => ({
      source: "room", npcId: null, npcName: null,
      actionId: action.id, label: action.label, type: action.type
    }));
    npcsInRoom(room.id).forEach((npc) => {
      npc.actions.forEach((action) => {
        list.push({
          source: "npc", npcId: npc.id, npcName: npc.name,
          actionId: action.id, label: action.label, type: action.type
        });
      });
    });
    return list;
  }
  function getNowMs() {
    return typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  }
  function statusValue(v, fallback = 100) {
    return Number.isFinite(v) ? clamp(v) : fallback;
  }

  function getBodyStage(value) {
    const v = statusValue(value);
    if (v <= 0) return { key: "collapse", label: "신체 한계", line: "생체 신호 없음" };
    if (v < 40) return { key: "critical", label: "붕괴 임계", line: "통증 신호 과다" };
    if (v < 70) return { key: "strained", label: "손상 누적", line: "운동 오차 증가" };
    return { key: "stable", label: "육체 안정", line: "활력 징후 유지" };
  }

  function getMindStage(value) {
    const v = statusValue(value, 82);
    if (v <= 0) return { key: "collapse", label: "자아 붕괴", line: "응답 패턴 소실" };
    if (v < 30) return { key: "critical", label: "자아 균열", line: "공포 반응 과다" };
    if (v < 55) return { key: "anxious", label: "불안정", line: "호흡 리듬 흔들림" };
    return { key: "stable", label: "자아 안정", line: "대화 응답 유지" };
  }

  function isStatusEventActive(statusEvent, nowMs) {
    return !!statusEvent &&
      typeof statusEvent.portraitKey === "string" &&
      Number.isFinite(statusEvent.until) &&
      nowMs < statusEvent.until;
  }

  function getBasePortraitKey(inputState) {
    const hp = statusValue(inputState && inputState.integrity);
    const mind = statusValue(inputState && inputState.stability, 82);
    const mentalBad = mind < 55;
    const physicalBad = hp < 70;
    if (mentalBad && physicalBad) return "combined";
    if (mentalBad) return "anxious";
    if (physicalBad) return "hurt";
    return "normal";
  }

  function getPortraitKey(inputState, nowMs = getNowMs()) {
    const event = inputState && inputState.statusEvent;
    if (isStatusEventActive(event, nowMs) && STATUS_PORTRAITS[event.portraitKey]) {
      return event.portraitKey;
    }
    // 사건 플래시 > 버프 전용 초상화(에셋 확인 시) > 기본 hp/mind 임계.
    const source = inputState || state;
    for (const entry of activeBuffs(source)) {
      const def = buffDef(entry.id);
      const pk = def && def.presentation.portraitKey;
      if (pk && portraitKeyAvailable(pk)) return pk;
    }
    return getBasePortraitKey(source);
  }

  function getDaughterStatus(inputState, nowMs = getNowMs()) {
    const source = inputState || state;
    const portraitKey = getPortraitKey(source, nowMs);
    const integrity = statusValue(source.integrity);
    const stability = statusValue(source.stability, 82);
    return {
      portraitKey,
      portraitSrc: STATUS_PORTRAITS[portraitKey],
      eventActive: isStatusEventActive(source.statusEvent, nowMs),
      integrity,
      stability,
      bodyStage: getBodyStage(integrity),
      mindStage: getMindStage(stability),
    };
  }

  function scheduleStatusEventRefresh(until) {
    if (typeof window === "undefined" || typeof window.setTimeout !== "function") return;
    if (!Number.isFinite(until)) return;
    if (statusRefreshTimer) window.clearTimeout(statusRefreshTimer);
    const delay = Math.max(0, until - getNowMs()) + 24;
    statusRefreshTimer = window.setTimeout(() => {
      statusRefreshTimer = 0;
      renderIfMounted();
    }, delay);
  }

  function queueStatusEvent(targetState, portraitKey, nowMs = getNowMs()) {
    if (!targetState || !STATUS_PORTRAITS[portraitKey]) return targetState;
    targetState.statusEvent = { portraitKey, until: nowMs + STATUS_EVENT_MS };
    scheduleStatusEventRefresh(targetState.statusEvent.until);
    return targetState;
  }

  function setStatusEventFromDamage(targetState, damage = {}, nowMs = getNowMs()) {
    const physical = (damage.hp || 0) > 0;
    const mental = (damage.mind || 0) > 0;
    if (physical && mental) return queueStatusEvent(targetState, "combined", nowMs);
    if (mental) return queueStatusEvent(targetState, "anxious", nowMs);
    if (physical) return queueStatusEvent(targetState, "hurt", nowMs);
    return targetState;
  }

  // ── 이동 (방향키 = 즉시 진입, 이동 = 시간 1슬롯) ─────────────────────────
  function step(dx, dy) {
    if (state.gameOver || state.mode === "combat") return false;
    if (state.scene) { state.blocked = true; renderIfMounted(); return false; } // 장면 중엔 이동 잠금
    if (state.location) { state.blocked = true; renderIfMounted(); return false; } // 장소 체류 중엔 이동 잠금
    const cur = currentRoom();
    if (!cur) return false;
    const next = roomAt(cur.x + dx, cur.y + dy);
    if (!canSelectRoom(next) || next.id === state.currentId) {
      state.blocked = true;
      renderIfMounted();
      return false;
    }
    enterCell(next);
    return true;
  }

  // 마우스: 도달 가능한 방을 클릭 = 그 방으로 이동.
  function moveTo(roomId) {
    if (state.gameOver || state.mode === "combat") return false;
    if (state.scene) { state.blocked = true; renderIfMounted(); return false; } // 장면 중엔 이동 잠금
    if (state.location) { state.blocked = true; renderIfMounted(); return false; } // 장소 체류 중엔 이동 잠금
    const room = roomById(roomId);
    if (!room || room.id === state.currentId) return false;
    if (!canEnter(room)) { state.blocked = true; renderIfMounted(); return false; }
    enterCell(room);
    return true;
  }

  function enterCell(room) {
    state.currentId = room.id;
    state.blocked = false;
    state.lastResult = null;
    if (!state.visited.includes(room.id)) state.visited.push(room.id);
    advanceTime(); // 이동 = 시간 1슬롯
    if (state.gameOver) return; // 치명 틱 — enterLocation 이 게임오버 정리를 덮지 않게.
    const present = npcsInRoom(room.id);
    const who = present.length > 0 ? present.map((n) => n.name).join(", ") : null;
    pushLog(`${room.name} 진입 · ${slotLabel()}${who ? ` — ${who}` : ""}`);
    enterLocation(room); // 이동 진입 = 장소 씬(도착 연출부터)
    renderIfMounted();
  }

  // ── 장소 체류(풀스크린 씬): 도착 연출 → 허브 ───────────────────────────
  // phase "arrival" = 도착 대사(Z 진행), "hub" = NPC 카드 + 장소 조사 + 나가기.
  // lines 는 진입 시점 스냅샷(장면 clone 선례) — arrival 없으면 desc 한 줄 폴백.
  function enterLocation(room, opts) {
    const skipArrival = !!(opts && opts.skipArrival);
    const src = room.arrival && room.arrival.length > 0
      ? room.arrival
      : (room.desc ? [room.desc] : []);
    const lines = clone(src);
    state.location = {
      roomId: room.id,
      lines,
      lineIndex: 0,
      phase: !skipArrival && lines.length > 0 ? "arrival" : "hub"
    };
  }

  // 그리드에서 현재 방 재입장 — 시간 소모 없음, 연출 생략(이미 그 자리에 있다).
  function reenterLocation() {
    if (state.gameOver || state.mode === "combat" || state.location || state.scene) return false;
    const room = currentRoom();
    if (!room) return false;
    enterLocation(room, { skipArrival: true });
    renderIfMounted();
    return true;
  }

  // 도착 대사 한 줄 진행. 마지막 줄을 넘기면 허브. 시간 소모 없음.
  function advanceLocation() {
    const loc = state.location;
    if (!loc || loc.phase !== "arrival") return;
    loc.lineIndex += 1;
    if (loc.lineIndex >= loc.lines.length) loc.phase = "hub";
    renderIfMounted();
  }

  // 허브에서 격자 복귀. 시간 소모 없음, lastResult 유지(다음 이동까지).
  function exitLocation() {
    if (!state.location || state.location.phase !== "hub") return false;
    if (state.scene || state.mode === "combat" || state.gameOver) return false;
    const room = currentRoom();
    state.location = null;
    pushLog(`${room ? room.name : "?"} 이탈 — 격자 복귀`);
    renderIfMounted();
    return true;
  }

  // ── 효과 적용 + 한계 판정 ───────────────────────────────────────────────
  // effects = 부호 있는 델타({ hp:-5 } = 피해). 정신력 한계가 먼저다(기존 선례 유지).
  function applyEffects(effects, nowMs = getNowMs()) {
    const eff = effects || {};
    state.integrity = clamp(state.integrity + (eff.hp || 0));
    state.stability = clamp(state.stability + (eff.mind || 0));
    LOOT_KEYS.forEach((key) => {
      state.loot[key] = Math.max(0, (state.loot[key] || 0) + (eff[key] || 0));
    });
    setStatusEventFromDamage(state, {
      hp: Math.max(0, -(eff.hp || 0)),
      mind: Math.max(0, -(eff.mind || 0))
    }, nowMs);
    if (state.stability <= 0) { triggerGameOver("mind"); return; }
    if (state.integrity <= 0) { triggerGameOver("body"); return; }
  }

  // 수집물을 소모하는 선택지는 재고가 있어야 고를 수 있다 — 공짜 소모 방지.
  function canAfford(effects) {
    const eff = effects || {};
    return LOOT_KEYS.every((key) => (state.loot[key] || 0) + (eff[key] || 0) >= 0);
  }

  function effectsText(effects) {
    const eff = effects || {};
    const bits = [];
    if (eff.hp) bits.push(`HP ${eff.hp > 0 ? "+" : ""}${eff.hp}`);
    if (eff.mind) bits.push(`정신력 ${eff.mind > 0 ? "+" : ""}${eff.mind}`);
    LOOT_KEYS.forEach((key) => {
      if (eff[key]) bits.push(`${REWARD_KO[key]} ${eff[key] > 0 ? "+" : ""}${eff[key]}`);
    });
    return bits.join(" · ");
  }

  // ── 버프/디버프 런타임 ──────────────────────────────────────────────────
  // 구버전 상태(buffs 필드 없음)도 심 API 로 들어온다 — 모든 읽기는 이 가드 경유.
  function activeBuffs(s = state) { return Array.isArray(s.buffs) ? s.buffs : []; }

  // 클래스 내 가산(스택 비례), 결과는 0 이상. +25%/스택 → 2스택 = 1.5배.
  function buffMultTotal(section, key, s = state) {
    let sum = 0;
    activeBuffs(s).forEach((entry) => {
      const def = buffDef(entry.id);
      if (!def || !def[section]) return;
      sum += ((def[section][key] || 0) / 100) * (entry.stacks || 0);
    });
    return Math.max(0, 1 + sum);
  }
  function takenMult(kind, s = state) { return buffMultTotal("incoming", `${kind}TakenPct`, s); }
  function combatMult(key, s = state) { return buffMultTotal("combat", `${key}Pct`, s); }

  // 원본 effects → 버프 반영 실효 effects. 피해(음수 hp/mind)만 증폭·경감,
  // 회복(양수)과 비용(음수 loot)은 그대로 → canAfford 는 원본 기준 그대로 정확.
  // 획득(양수 loot)에는 reward 보너스(스택당 +N) 가산.
  function computeEffectiveEffects(effects) {
    const eff = effects || {};
    const out = {
      hp: eff.hp || 0, mind: eff.mind || 0,
      parts: eff.parts || 0, power: eff.power || 0, clue: eff.clue || 0
    };
    if (out.hp < 0) out.hp = -Math.round(-out.hp * takenMult("hp"));
    if (out.mind < 0) out.mind = -Math.round(-out.mind * takenMult("mind"));
    LOOT_KEYS.forEach((key) => {
      if (out[key] <= 0) return;
      let bonus = 0;
      activeBuffs().forEach((entry) => {
        const def = buffDef(entry.id);
        if (def) bonus += (def.reward[key] || 0) * (entry.stacks || 0);
      });
      out[key] = Math.max(0, out[key] + Math.round(bonus));
    });
    return out;
  }

  // 부여 연출 — 전용 초상화 에셋이 준비 안 됐으면 anxious 로 폴백.
  function portraitKeyAvailable(key) {
    return !!STATUS_PORTRAITS[key] && PORTRAIT_OK[key] !== false;
  }

  // 선택지/전투 승리의 버프 op 실행. 순서대로 처리, 미지 id 는 경고 후 무시.
  function applyBuffOps(ops) {
    (Array.isArray(ops) ? ops : []).forEach((op) => {
      const def = buffDef(op.id);
      if (!def) { pushLog(`알 수 없는 상태 "${op.id}" — 무시`); return; }
      if (!Array.isArray(state.buffs)) state.buffs = [];
      const list = state.buffs;
      const idx = list.findIndex((e) => e.id === op.id);
      if (op.op === "grant") {
        if (idx === -1) {
          const stacks = Math.min(op.stacks || 1, def.maxStacks);
          list.push({ id: def.id, stacks, remaining: def.duration });
          pushLog(`${def.name} 발현${stacks > 1 ? ` ×${stacks}` : ""}`);
        } else {
          const entry = list[idx];
          if (def.stackMode === "stack") {
            entry.stacks = Math.min(entry.stacks + (op.stacks || 1), def.maxStacks);
          }
          entry.remaining = def.duration; // 재부여 = 타이머 갱신(모드 공통)
          pushLog(`${def.name} 중첩 ×${entry.stacks}`);
        }
        const pk = def.presentation.portraitKey;
        if (pk) queueStatusEvent(state, portraitKeyAvailable(pk) ? pk : "anxious");
        state.buffEvent = { id: def.id, until: getNowMs() + STATUS_EVENT_MS };
        scheduleStatusEventRefresh(state.buffEvent.until);
      } else if (idx !== -1) { // remove — 비활성 버프는 무음 no-op
        const entry = list[idx];
        if (op.stacks == null || entry.stacks - op.stacks <= 0) {
          list.splice(idx, 1);
          pushLog(`${def.name} 해소`);
        } else {
          entry.stacks -= op.stacks; // 부분 제거 — remaining 유지
          pushLog(`${def.name} 완화 ×${entry.stacks}`);
        }
      }
    });
  }

  // 시간 1슬롯마다: 각 버프의 tick(스택 배수, 배율 미적용) 적용 → remaining 차감.
  // 부여는 advanceTime 뒤(applyBuffOps)라서 duration N = 정확히 N번 틱 후 소멸.
  function tickBuffs() {
    if (state.gameOver) return;
    const snapshot = activeBuffs().slice();
    for (const entry of snapshot) {
      const def = buffDef(entry.id);
      if (!def) { // 카탈로그에서 사라진 잔류 항목 — 조용히 정리
        const i = state.buffs.indexOf(entry);
        if (i !== -1) state.buffs.splice(i, 1);
        continue;
      }
      const scaled = {};
      Object.keys(def.tick).forEach((key) => { scaled[key] = (def.tick[key] || 0) * entry.stacks; });
      const summary = effectsText(scaled);
      if (summary) {
        pushLog(`${def.name} · ${summary}`);
        applyEffects(scaled); // clamp·loot 바닥·초상화·한계 판정 재사용
        if (state.gameOver) return;
      }
      if (entry.remaining != null) {
        entry.remaining -= 1;
        if (entry.remaining <= 0) {
          const i = state.buffs.indexOf(entry);
          if (i !== -1) state.buffs.splice(i, 1);
          pushLog(`${def.name} 해소`);
        }
      }
    }
  }

  function buffOpsText(ops) {
    return (Array.isArray(ops) ? ops : [])
      .map((op) => {
        const def = buffDef(op.id);
        const name = def ? def.name : op.id;
        if (op.op === "grant") return `${name} +${op.stacks || 1}`;
        return op.stacks == null ? `${name} 해소` : `${name} -${op.stacks}`;
      })
      .join(" · ");
  }

  function triggerGameOver(reason) {
    state.gameOver = true;
    state.gameOverReason = reason;
    state.scene = null;
    state.location = null;
    state.lastResult = null;
    state.mode = "grid";
    state.combatCtx = null;
    pushLog(`${reason === "body" ? "신체 한계 — HP 소진" : "자아 한계 — 정신력 소진"} (R — 다시 시작)`);
    renderIfMounted();
  }

  // ── 행동 → 장면 / 전투 ─────────────────────────────────────────────────
  function findActionRef(ref) {
    if (!ref) return null;
    if (ref.npcId == null) {
      const room = currentRoom();
      const action = room && room.actions.find((a) => a.id === ref.actionId);
      return action ? { npc: null, action } : null;
    }
    const npc = npcsInRoom(state.currentId).find((n) => n.id === ref.npcId);
    const action = npc && npc.actions.find((a) => a.id === ref.actionId);
    return action ? { npc, action } : null;
  }

  // 행동 시작. ref = { npcId|null, actionId }. 시간은 여기서 쓰지 않고 해소 시점에 소모.
  // 장소 허브에서만 시작 가능(격자·도착 연출 중엔 거부).
  function startAction(ref) {
    if (state.gameOver || state.mode === "combat" || state.scene) return false;
    if (!state.location || state.location.phase !== "hub") return false;
    const found = findActionRef(ref);
    if (!found) return false;
    const { npc, action } = found;
    state.lastResult = null;
    if (action.type === "combat") {
      state.mode = "combat";
      state.combatCtx = {
        roomId: state.currentId,
        npcId: npc ? npc.id : null,
        actionId: action.id,
        label: action.label,
        win: clone(action.win)
      };
      pushLog(`${action.label} — 교전 개시`);
      renderIfMounted();
      return true;
    }
    const scene = (action.sceneBySlot && action.sceneBySlot[slotKey()]) || action.scene;
    state.scene = {
      source: npc ? "npc" : "room",
      npcId: npc ? npc.id : null,
      npcName: npc ? npc.name : null,
      roomId: state.currentId,
      actionId: action.id,
      label: action.label,
      lines: clone(scene.lines),
      choices: clone(scene.choices),
      lineIndex: 0,
      phase: scene.lines.length > 0 ? "lines" : "choices",
      resultText: null,
      resultEffects: null
    };
    renderIfMounted();
    return true;
  }

  // 장면 대사 한 줄 진행. 마지막 줄을 넘기면 선택지 단계.
  function advanceScene() {
    const scene = state.scene;
    if (!scene || scene.phase !== "lines") return;
    scene.lineIndex += 1;
    if (scene.lineIndex >= scene.lines.length) scene.phase = "choices";
    renderIfMounted();
  }

  // 장면 선택지 확정 → 효과 적용 + 시간 1슬롯 소모 → 결과 단계.
  function chooseSceneOption(index) {
    const scene = state.scene;
    if (!scene || scene.phase !== "choices") return;
    const choice = scene.choices[index];
    if (!choice || !canAfford(choice.effects)) return;
    const effective = computeEffectiveEffects(choice.effects); // 버프 반영 실효치
    const summary = effectsText(effective);
    pushLog(`${scene.label} · ${choice.text}${summary ? ` · ${summary}` : ""}`);
    applyEffects(effective);
    if (state.gameOver) return; // 한계 도달 — 장면은 triggerGameOver 가 정리했다.
    advanceTime(); // 상호작용 = 시간 1슬롯
    if (state.gameOver) return; // 지속 상태 틱으로도 한계 도달 가능.
    applyBuffOps(choice.buffs); // 부여는 시간 진행 뒤 — 이번 턴엔 틱/차감 없음.
    scene.phase = "result";
    scene.resultText = choice.result;
    scene.resultEffects = clone(effective);
    scene.choiceText = choice.text;
    renderIfMounted();
  }

  // 결과 확인 → 장면 닫기. 결과판(lastResult)은 다음 이동까지 유지.
  function closeScene() {
    const scene = state.scene;
    if (!scene || scene.phase !== "result") return;
    state.lastResult = {
      label: scene.label,
      choiceText: scene.choiceText || null,
      text: scene.resultText,
      effects: scene.resultEffects
    };
    state.scene = null;
    renderIfMounted();
  }

  // ── 전투 결과 로직(순수) ────────────────────────────────────────────────
  // 실시간 물리/입력은 DOM 층. 여기서는 결과(HP 변화/붕괴/제압)만 상태에 반영.

  // 전투 피격 1회 적용. type: "bullet" | "contact". 0 이하 → 신체 한계(gameOver).
  function applyCombatHit(type) {
    if (state.mode !== "combat" || state.gameOver) return;
    const key = type === "contact" ? "contactDamage" : "bulletDamage";
    // 버프 배율: 전투 수치 보정 × 받는 HP 피해 보정. 최종 1회만 반올림.
    const dmg = Math.max(0, Math.round(COMBAT[key] * combatMult(key) * takenMult("hp")));
    const now = getNowMs();
    state.integrity = clamp(state.integrity - dmg);
    setStatusEventFromDamage(state, { hp: dmg }, now);
    if (state.integrity <= 0) triggerGameOver("body");
  }

  // 적 제압 → 행동에 지정된 win 효과 적용 + 시간 1슬롯 소모.
  function resolveCombatWin() {
    if (state.mode !== "combat" || state.gameOver) return;
    const ctx = state.combatCtx || {};
    const win = ctx.win || { effects: {}, buffs: [], result: null };
    const label = ctx.label || "교전";
    const effective = computeEffectiveEffects(win.effects); // 버프 반영 실효치
    const summary = effectsText(effective);
    pushLog(`${label} · 제압${summary ? ` · ${summary}` : ""}`);
    applyEffects(effective);
    if (state.gameOver) return; // 승리 대가로 한계 도달 가능(예: 정신력 소모)
    advanceTime(); // 상호작용 = 시간 1슬롯
    if (state.gameOver) return; // 지속 상태 틱으로도 한계 도달 가능.
    applyBuffOps(win.buffs); // 부여는 시간 진행 뒤 — 이번 턴엔 틱/차감 없음.
    state.lastResult = { label, choiceText: "제압", text: win.result, effects: clone(effective) };
    state.mode = "grid";
    state.combatCtx = null;
    renderIfMounted();
  }

  function restart() { state = createState(); renderIfMounted(); }

  // ── 렌더 ────────────────────────────────────────────────────────────────
  function renderIfMounted() { if (!simulating && typeof document !== "undefined") render(); }

  function render() {
    renderWarmth();
    renderHud();
    renderDaughterStatus();
    renderBuffs();
    renderGrid();
    renderLocation();
    renderResult();
    renderFeed();
    renderEvent();
    renderModes();
    // 레티클은 renderModes 가 .in-combat 를 걷어낸 뒤에 재야 offset 이 0 으로 붕괴하지 않는다.
    renderReticle();
  }

  // 전투 오버레이·붕괴 오버레이·그리드 표시를 mode/gameOver 로 전환.
  function renderModes() {
    const frame = document.getElementById("frame");
    if (frame) {
      frame.classList.toggle("in-combat", state.mode === "combat");
      frame.classList.toggle("in-location", !!state.location && state.mode !== "combat" && !state.gameOver);
      frame.classList.toggle("is-gameover", state.gameOver);
    }
    const over = document.getElementById("collapseOverlay");
    if (over) {
      const on = state.gameOver;
      over.classList.toggle("is-on", on);
      over.setAttribute("aria-hidden", on ? "false" : "true");
      if (on) {
        const cause = over.querySelector(".collapse-cause");
        const hint = over.querySelector(".collapse-hint");
        if (cause) cause.textContent = state.gameOverReason === "mind" ? "자아 한계 — 정신력 소진" : "신체 한계 — HP 소진";
        if (hint) hint.textContent = "R — 다시 시작";
      }
    }
    // 전투 루프 생명주기를 state.mode 에 동기화.
    if (state.mode === "combat") {
      if (!combat && !combatRAF) startCombat();
    } else if (combat || combatRAF) {
      stopCombat();
    }
  }

  function renderWarmth() {
    const root = document.documentElement;
    root.style.setProperty("--warm", lerpWarm(state.stability));
    root.style.setProperty("--fog", clampUnit((60 - state.stability) / 60).toFixed(3));
  }

  function renderHud() {
    setMeter("hpMeter", "hpVal", state.integrity);
    setMeter("mindMeter", "mindVal", state.stability);
    setText("dayTag", `DAY ${state.day}`);
    setText("slotTag", slotLabel());
    setText("lootTag", LOOT_KEYS.map((key) => `${REWARD_KO[key]} ${state.loot[key] || 0}`).join(" · "));
  }

  function renderDaughterStatus() {
    const panel = document.getElementById("daughterStatus");
    if (!panel) return;
    const now = getNowMs();
    const status = getDaughterStatus(state, now);
    panel.dataset.portrait = status.portraitKey;

    const portrait = document.getElementById("daughterPortrait");
    if (portrait && portrait.getAttribute("src") !== status.portraitSrc) {
      portrait.setAttribute("src", status.portraitSrc);
    }
    if (portrait) {
      portrait.setAttribute("alt", `딸 상태 초상화 · ${status.portraitKey}`);
    }
    if (status.eventActive && state.statusEvent) scheduleStatusEventRefresh(state.statusEvent.until);
  }

  // ── 버프 스트립 + 연출 ─────────────────────────────────────────────────
  // 화면 연출 판정(순수): fx 를 가진 첫 활성 버프 기준. 1스택=초상화만,
  // 2스택+ = 비네트(tier 1), 4스택+ = 강화+떨림+피드 왜곡(tier 2).
  function buffScreenFx(s = state) {
    for (const entry of activeBuffs(s)) {
      const def = buffDef(entry.id);
      if (!def || !def.presentation.fx) continue;
      return {
        fx: def.presentation.fx,
        tier: entry.stacks >= 4 ? 2 : entry.stacks >= 2 ? 1 : 0,
        level: Math.max(0, Math.min(1, entry.stacks / def.maxStacks)),
        stacks: entry.stacks
      };
    }
    return null;
  }

  // 버프 정의에서 사람이 읽는 효과 줄 생성 — desc 와 달리 수치 드리프트가 없다.
  function buffEffectLines(def) {
    const lines = [];
    const tickSummary = effectsText(def.tick);
    if (tickSummary) lines.push(`매 슬롯 ${tickSummary} (중첩당)`);
    const pct = (v) => `${v > 0 ? "+" : ""}${v}%`;
    if (def.incoming.hpTakenPct) lines.push(`받는 HP 피해 ${pct(def.incoming.hpTakenPct)} (중첩당)`);
    if (def.incoming.mindTakenPct) lines.push(`받는 정신 피해 ${pct(def.incoming.mindTakenPct)} (중첩당)`);
    if (def.combat.bulletDamagePct) lines.push(`탄막 피해 ${pct(def.combat.bulletDamagePct)} (중첩당)`);
    if (def.combat.contactDamagePct) lines.push(`접촉 피해 ${pct(def.combat.contactDamagePct)} (중첩당)`);
    LOOT_KEYS.forEach((key) => {
      if (def.reward[key]) lines.push(`${REWARD_KO[key]} 획득 ${def.reward[key] > 0 ? "+" : ""}${def.reward[key]} (중첩당)`);
    });
    if (lines.length === 0) lines.push("효과 없음");
    return lines;
  }

  function buffChip(entry, def, now) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "bf";
    chip.dataset.kind = def.kind;
    chip.dataset.buff = def.id;
    if (state.buffEvent && state.buffEvent.id === def.id && now < state.buffEvent.until) {
      chip.classList.add("is-new");
      scheduleStatusEventRefresh(state.buffEvent.until);
    }
    const remainText = entry.remaining == null ? "영구" : `남은 ${entry.remaining}슬롯`;
    chip.setAttribute("aria-label",
      `${def.name} ×${entry.stacks} · ${def.kind === "debuff" ? "디버프" : "버프"} · ` +
      `${buffEffectLines(def).join(" · ")} · ${remainText}`);
    const glyph = document.createElement("span");
    glyph.className = "bf-g";
    glyph.textContent = def.presentation.badge;
    if (def.presentation.icon) {
      const img = document.createElement("img");
      img.className = "bf-img";
      img.alt = "";
      img.addEventListener("error", () => img.replaceWith(glyph)); // 에셋 없으면 글리프 폴백
      img.src = def.presentation.icon;
      chip.append(img);
    } else {
      chip.append(glyph);
    }
    if (entry.stacks > 1) {
      const n = document.createElement("i");
      n.className = "bf-n";
      n.textContent = `×${entry.stacks}`;
      chip.append(n);
    }
    if (entry.remaining != null && def.duration) {
      const d = document.createElement("i");
      d.className = "bf-d";
      d.style.setProperty("--left", String(Math.max(0, Math.min(1, entry.remaining / def.duration))));
      chip.append(d);
    }
    return chip;
  }

  function renderBuffs() {
    const panel = document.getElementById("daughterStatus");
    const strip = document.getElementById("buffStrip");
    if (!panel || !strip) return;
    const now = getNowMs();
    const list = activeBuffs()
      .map((entry) => ({ entry, def: buffDef(entry.id) }))
      .filter((x) => x.def);

    const tip = document.getElementById("buffTip");
    const openFor = tip && !tip.hidden ? tip.dataset.for : null;
    strip.replaceChildren();
    if (list.length === 0) {
      strip.hidden = true;
      hideBuffTip();
    } else {
      strip.hidden = false;
      list.forEach(({ entry, def }) => strip.append(buffChip(entry, def, now)));
      if (openFor) { // 재렌더로 칩이 갈려도 열린 툴팁은 이어 붙인다
        const chip = strip.querySelector(`.bf[data-buff="${openFor}"]`);
        if (chip) showBuffTip(chip); else hideBuffTip();
      }
    }

    // 초상화·화면 연출 — 데이터 attr + 강도 변수 하나로 CSS 가 전부 스케일.
    const fx = buffScreenFx();
    const frame = document.getElementById("frame");
    if (fx) {
      panel.dataset.buffFx = fx.fx;
      panel.dataset.buffTier = fx.stacks >= 3 ? "2" : fx.stacks >= 2 ? "1" : "0";
      document.documentElement.style.setProperty("--buff-fx", fx.level.toFixed(3));
      if (frame) frame.dataset.screenFx = fx.tier > 0 ? `${fx.fx}-${fx.tier}` : "";
    } else {
      delete panel.dataset.buffFx;
      delete panel.dataset.buffTier;
      document.documentElement.style.setProperty("--buff-fx", "0");
      if (frame) frame.dataset.screenFx = "";
    }
  }

  function hideBuffTip() {
    const tip = document.getElementById("buffTip");
    if (tip) { tip.hidden = true; delete tip.dataset.for; }
  }

  function showBuffTip(chip) {
    const tip = document.getElementById("buffTip");
    const strip = document.getElementById("buffStrip");
    if (!tip || !strip || !chip) return;
    const entry = activeBuffs().find((e) => e.id === chip.dataset.buff);
    const def = buffDef(chip.dataset.buff);
    if (!entry || !def) { hideBuffTip(); return; }
    tip.replaceChildren();
    const head = document.createElement("div");
    head.className = "tip-head";
    const name = document.createElement("b");
    name.className = "tip-name";
    name.textContent = `${def.name} ×${entry.stacks}`;
    const kind = document.createElement("span");
    kind.className = "tip-kind";
    kind.dataset.kind = def.kind;
    kind.textContent = def.kind === "debuff" ? "디버프" : "버프";
    head.append(name, kind);
    tip.append(head);
    if (def.desc) {
      const desc = document.createElement("p");
      desc.className = "tip-desc";
      desc.textContent = def.desc;
      tip.append(desc);
    }
    buffEffectLines(def).forEach((text) => {
      const line = document.createElement("p");
      line.className = "tip-line";
      line.textContent = text;
      tip.append(line);
    });
    const time = document.createElement("p");
    time.className = "tip-time";
    time.textContent = entry.remaining == null ? "남은 시간 — 영구" : `남은 시간 — ${entry.remaining}슬롯`;
    tip.append(time);
    // rect 기반 배치 + 다음 프레임 재배치 — 열리는 순간 레이아웃이 아직
    // 정리 중이어도(이미지 로드/재렌더 직후) 스트립 아래에 정확히 붙는다.
    const panel = document.getElementById("daughterStatus");
    const place = () => {
      if (tip.hidden || !panel) return;
      const panelRect = panel.getBoundingClientRect();
      const stripRect = strip.getBoundingClientRect();
      tip.style.top = `${stripRect.bottom - panelRect.top + 4}px`;
    };
    tip.dataset.for = def.id;
    tip.hidden = false;
    place();
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(place);
  }

  // 툴팁 입력 위임 — boot() 에서 1회 바인딩(스트립 재빌드에 안전).
  function bindBuffTip() {
    const strip = document.getElementById("buffStrip");
    if (!strip) return;
    strip.addEventListener("mouseover", (event) => {
      const chip = event.target.closest(".bf");
      if (chip) showBuffTip(chip);
    });
    strip.addEventListener("mouseout", (event) => {
      if (!event.relatedTarget || !strip.contains(event.relatedTarget)) hideBuffTip();
    });
    strip.addEventListener("focusin", (event) => {
      const chip = event.target.closest(".bf");
      if (chip) showBuffTip(chip);
    });
    strip.addEventListener("focusout", (event) => {
      if (!event.relatedTarget || !strip.contains(event.relatedTarget)) hideBuffTip();
    });
    strip.addEventListener("click", (event) => { // 터치 = 탭 토글
      const chip = event.target.closest(".bf");
      if (!chip) return;
      const tip = document.getElementById("buffTip");
      if (tip && !tip.hidden && tip.dataset.for === chip.dataset.buff) hideBuffTip();
      else showBuffTip(chip);
    });
    document.addEventListener("click", (event) => {
      if (!event.target.closest("#buffStrip")) hideBuffTip();
    });
  }

  function setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function setMeter(meterId, valId, v) {
    const val = document.getElementById(valId);
    const meter = document.getElementById(meterId);
    if (val) val.textContent = `${v} / 100`;
    if (meter) {
      meter.style.setProperty("--fill", v + "%");
      meter.classList.toggle("is-low", v <= 30);
      meter.classList.toggle("is-crit", v <= 15);
    }
  }

  function renderFeed() {
    const feed = document.getElementById("feed");
    if (!feed) return;
    const cur = currentRoom();
    const zone = cur ? `ZONE ${cur.x},${cur.y}` : "ZONE ?";
    feed.textContent = `FEED 07A · ${zone}${worldSource === "override" ? " · WORLD: OVERRIDE" : ""}`;
    feed.classList.toggle("is-override", worldSource === "override");
    const fx = buffScreenFx();
    feed.classList.toggle("is-distort", !!fx && fx.tier >= 2); // 고스택 정신 간섭 — 피드 왜곡
  }

  // ── 타자 연출 (렌더 전용 — 심 상태 밖) ─────────────────────────────────
  // 대사(따옴표 시작 줄)만 글자 단위 타이핑, 지문은 즉시. 틱은 render() 를 부르지
  // 않고 id 로 현재 줄만 갱신 — 재렌더(replaceChildren)가 끼어들어도 이어 달린다.
  // simulating 중엔 renderIfMounted 가 no-op 이라 헤드리스에선 절대 시작 안 됨.
  const TYPE_MS = 26;
  let typing = { key: null, text: "", shown: 0, timer: 0, done: true, startedAt: 0 };

  // 대사 판별 — 여는 따옴표로 시작하면 화자 발화로 본다(월드 데이터 계약).
  function isDialogueLine(line) { return /^[“"「]/.test(String(line).trim()); }

  function reducedMotion() {
    return typeof window !== "undefined" && !!window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function stopTyping() {
    if (typing.timer) window.clearTimeout(typing.timer);
    typing = { key: null, text: "", shown: 0, timer: 0, done: true, startedAt: 0 };
  }

  // 렌더가 현재 줄을 그리기 직전 호출. key 가 같으면 진행 중 타이머 유지(재렌더 무해).
  function syncTyping(key, text) {
    if (typing.key === key) return;
    stopTyping();
    typing.key = key;
    typing.text = text;
    typing.startedAt = getNowMs();
    if (!isDialogueLine(text) || reducedMotion()) { typing.shown = text.length; return; } // 지문·모션 최소화 = 즉시
    typing.done = false;
    typing.shown = 0;
    typing.timer = window.setTimeout(typeTick, TYPE_MS);
  }

  function typeTick() {
    typing.timer = 0;
    typing.shown += 1;
    paintTypingLine();
    if (typing.shown >= typing.text.length) { typing.done = true; paintTypingLine(); return; }
    typing.timer = window.setTimeout(typeTick, TYPE_MS);
  }

  // 타이핑 중 Z/클릭 = 그 줄 즉시 완성.
  function finishTyping() {
    if (typing.done) return;
    if (typing.timer) { window.clearTimeout(typing.timer); typing.timer = 0; }
    typing.shown = typing.text.length;
    typing.done = true;
    paintTypingLine();
  }

  function paintTypingLine() {
    const el = document.getElementById("typingLine");
    if (el && el.firstChild) {
      el.firstChild.nodeValue = typing.text.slice(0, typing.shown);
      el.classList.toggle("is-typing", !typing.done);
    }
    const hint = document.getElementById("dlgHint");
    if (hint) hint.classList.toggle("is-ready", typing.done);
  }

  // 현재 줄 빌더 — 텍스트 노드 + 커서 span 고정 구조(paintTypingLine 이 firstChild 를 만진다).
  function typedLine(key, text) {
    syncTyping(key, text);
    const p = document.createElement("p");
    p.className = "sc-line" + (isDialogueLine(text) ? " is-speech" : "");
    p.id = "typingLine";
    if (getNowMs() - typing.startedAt < 250) p.classList.add("is-new"); // 글리치는 새 줄 등장 순간만
    p.classList.toggle("is-typing", !typing.done);
    p.append(document.createTextNode(typing.text.slice(0, typing.shown)));
    const cursor = document.createElement("span");
    cursor.className = "type-cursor";
    cursor.textContent = "▌";
    p.append(cursor);
    return p;
  }

  // ── 키보드 포커스 네비 (렌더 전용) — 허브 칩·대화 선택지 공용 ────────────
  // 가상 포커스: .is-focused 클래스만 옮긴다(.focus() 안 씀 — replaceChildren 유실 없음).
  let hubFocus = { sig: "", idx: 0, els: [] };
  let choiceFocus = { sig: "", idx: 0, els: [] };

  function setFocusList(ctx, sig, els) {
    if (ctx.sig !== sig) { ctx.sig = sig; ctx.idx = 0; } // 목록이 바뀌면 처음으로
    ctx.els = els;
    if (ctx.idx >= els.length) ctx.idx = Math.max(0, els.length - 1);
    els.forEach((el, i) => el.classList.toggle("is-focused", i === ctx.idx));
  }

  function moveFocus(ctx, dir) {
    const n = ctx.els.length;
    if (!n) return;
    let i = ctx.idx;
    for (let s = 0; s < n; s += 1) { i = (i + dir + n) % n; if (!ctx.els[i].disabled) break; }
    ctx.idx = i;
    ctx.els.forEach((el, j) => el.classList.toggle("is-focused", j === ctx.idx));
  }

  function activateFocus(ctx) {
    const el = ctx.els[ctx.idx];
    if (el && !el.disabled) el.click();
  }

  // 행동 칩 — 허브 목록 공용.
  function actionChip(entry) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "choice" + (entry.type === "combat" ? " is-risky" : "");
    chip.innerHTML = `<span class="ch-l">${escapeHtml(entry.label)}</span>`;
    chip.addEventListener("click", () => startAction(entry));
    return chip;
  }

  // 장소 오버레이(풀스크린): 도착 연출 → 허브(NPC 카드 + 장소 조사 + 나가기).
  // 전투·게임오버 중에는 숨긴다. 대화(장면) 중에는 오버레이 전체가 통신창(renderDialogue).
  function renderLocation() {
    const wrap = document.getElementById("locationOverlay");
    if (!wrap) return;
    const loc = state.location;
    const show = !!loc && state.mode !== "combat" && !state.gameOver;
    if (!show) {
      stopTyping();
      wrap.classList.remove("is-on");
      wrap.replaceChildren();
      wrap.setAttribute("aria-hidden", "true");
      return;
    }
    const room = currentRoom();
    wrap.replaceChildren();

    const head = document.createElement("div");
    head.className = "rp-head";
    const title = document.createElement("b");
    title.className = "rp-name";
    title.textContent = room ? room.name : "?";
    head.append(title);
    const meta = document.createElement("span");
    meta.className = "rp-desc";
    meta.textContent = `${room ? room.code : "?"} · ${slotLabel()}`;
    head.append(meta);
    wrap.append(head);

    if (loc.phase === "arrival") {
      // 도착 연출 — 대화와 같은 타이핑 처리(지문 즉시·대사 타이핑). 클릭/Z 진행.
      const body = document.createElement("div");
      body.className = "loc-arrival loc-dialogue";
      const lines = document.createElement("div");
      lines.className = "dlg-lines";
      loc.lines.slice(0, loc.lineIndex).forEach((text) => {
        const p = document.createElement("p");
        p.className = "sc-line" + (isDialogueLine(text) ? " is-speech" : "");
        p.textContent = text;
        lines.append(p);
      });
      lines.append(typedLine(`arrival:${loc.roomId}:${loc.lineIndex}`, loc.lines[loc.lineIndex]));
      const hint = document.createElement("span");
      hint.className = "sc-hint" + (typing.done ? " is-ready" : "");
      hint.id = "dlgHint";
      hint.textContent = "▼ Z";
      lines.append(hint);
      body.append(lines);
      body.addEventListener("click", () => { if (!typing.done) finishTyping(); else advanceLocation(); });
      wrap.append(body);
      wrap.classList.add("is-on");
      wrap.setAttribute("aria-hidden", "false");
      return;
    }

    if (state.scene) {
      renderDialogue(wrap, state.scene);
      wrap.classList.add("is-on");
      wrap.setAttribute("aria-hidden", "false");
      return;
    }

    stopTyping(); // 허브엔 타이핑 줄 없음 — 도착 연출 잔여 타이머 정리.

    if (room && room.desc) {
      const desc = document.createElement("p");
      desc.className = "rp-room-desc";
      desc.textContent = room.desc;
      wrap.append(desc);
    }

    const actions = availableActions();
    const npcEntries = new Map(); // npcId → 그 NPC 의 행동 목록
    const roomEntries = [];
    actions.forEach((entry) => {
      if (entry.source === "npc") {
        if (!npcEntries.has(entry.npcId)) npcEntries.set(entry.npcId, []);
        npcEntries.get(entry.npcId).push(entry);
      } else {
        roomEntries.push(entry);
      }
    });

    const body = document.createElement("div");
    body.className = "loc-hub";
    const focusEls = []; // ↑↓ 네비 순서 = 눈에 보이는 DOM 순서

    // 장소 상호작용이 맨 위, NPC 목록은 그 아래. focusEls 도 이 순서(↑↓ = 화면 순서).
    const present = room ? npcsInRoom(room.id) : [];
    if (roomEntries.length > 0) {
      const section = document.createElement("div");
      section.className = "loc-section";
      const label = document.createElement("span");
      label.className = "loc-section-label";
      label.textContent = "장소 조사";
      section.append(label);
      const strip = document.createElement("div");
      strip.className = "rp-actions";
      roomEntries.forEach((entry) => {
        const chip = actionChip(entry);
        strip.append(chip);
        focusEls.push(chip);
      });
      section.append(strip);
      body.append(section);
    }

    if (present.length > 0) {
      const section = document.createElement("div");
      section.className = "loc-section";
      const label = document.createElement("span");
      label.className = "loc-section-label";
      label.textContent = "지금 여기";
      section.append(label);
      present.forEach((npc) => {
        const card = document.createElement("div");
        card.className = "loc-card";
        const head = document.createElement("div");
        head.className = "loc-card-head";
        const icon = document.createElement("span");
        icon.className = "loc-npc-icon";
        icon.setAttribute("aria-hidden", "true");
        head.append(icon);
        const name = document.createElement("b");
        name.className = "loc-card-name";
        name.textContent = npc.name;
        head.append(name);
        card.append(head);
        if (npc.desc) {
          const desc = document.createElement("span");
          desc.className = "loc-card-desc";
          desc.textContent = npc.desc;
          card.append(desc);
        }
        const strip = document.createElement("div");
        strip.className = "rp-actions";
        (npcEntries.get(npc.id) || []).forEach((entry) => {
          const chip = actionChip(entry);
          strip.append(chip);
          focusEls.push(chip);
        });
        card.append(strip);
        section.append(card);
      });
      body.append(section);
    }

    if (present.length === 0 && roomEntries.length === 0) {
      const empty = document.createElement("span");
      empty.className = "rp-empty";
      empty.textContent = "지금 할 수 있는 것이 없다 — 이동으로 시간을 보낸다.";
      body.append(empty);
    }

    wrap.append(body);

    const exit = document.createElement("button");
    exit.type = "button";
    exit.className = "loc-exit";
    exit.textContent = "나가기 (X)";
    exit.addEventListener("click", exitLocation);
    wrap.append(exit);
    focusEls.push(exit);

    const sig = `${room ? room.id : "?"}:${state.slot}:${actions.map((a) => `${a.npcId || ""}/${a.actionId}`).join(",")}`;
    setFocusList(hubFocus, sig, focusEls);

    wrap.classList.add("is-on");
    wrap.setAttribute("aria-hidden", "false");
  }

  // 통신창 대화 — 오버레이 전체 전환. lines(타이핑) → choices(↑↓+Z) → result.
  function renderDialogue(wrap, scene) {
    const body = document.createElement("div");
    body.className = "loc-dialogue";

    const head = document.createElement("div");
    head.className = "dlg-head";
    const who = document.createElement("span");
    who.textContent = scene.npcName ? `▸ 수신 — ${scene.npcName}` : `▸ 기록 — ${scene.label}`;
    head.append(who);
    if (scene.npcName) {
      const label = document.createElement("span");
      label.className = "dlg-label";
      label.textContent = scene.label;
      head.append(label);
    }
    body.append(head);

    const lines = document.createElement("div");
    lines.className = "dlg-lines";
    const shownCount = scene.phase === "lines" ? scene.lineIndex : scene.lines.length;
    scene.lines.slice(0, shownCount).forEach((text) => {
      const p = document.createElement("p");
      p.className = "sc-line" + (isDialogueLine(text) ? " is-speech" : "");
      p.textContent = text;
      lines.append(p);
    });

    if (scene.phase === "lines") {
      const key = `scene:${scene.npcId || scene.roomId}:${scene.actionId}:${scene.lineIndex}`;
      lines.append(typedLine(key, scene.lines[scene.lineIndex]));
      const hint = document.createElement("span");
      hint.className = "sc-hint" + (typing.done ? " is-ready" : "");
      hint.id = "dlgHint";
      hint.textContent = "▼ Z";
      lines.append(hint);
      lines.addEventListener("click", () => { if (!typing.done) finishTyping(); else advanceScene(); });
      body.append(lines);
    } else if (scene.phase === "choices") {
      stopTyping();
      body.append(lines);
      const strip = document.createElement("div");
      strip.className = "dlg-choices";
      const chips = [];
      scene.choices.forEach((choice, i) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "choice";
        chip.innerHTML = `<span class="ch-l">${escapeHtml(choice.text)}</span>`;
        if (!canAfford(choice.effects)) {
          chip.disabled = true;
          chip.title = "수집물이 부족하다";
        }
        chip.addEventListener("click", () => chooseSceneOption(i));
        strip.append(chip);
        chips.push(chip);
      });
      body.append(strip);
      const sig = `choices:${scene.actionId}:${scene.npcId || scene.roomId}:${state.day}:${state.slot}`;
      setFocusList(choiceFocus, sig, chips);
    } else {
      stopTyping();
      body.append(lines);
      const result = document.createElement("div");
      result.className = "dlg-result";
      if (scene.resultText) {
        const line = document.createElement("p");
        line.className = "result-line";
        line.textContent = scene.resultText;
        result.append(line);
      }
      const summary = effectsText(scene.resultEffects);
      if (summary) {
        const stats = document.createElement("span");
        stats.className = "result-stats";
        stats.textContent = summary;
        result.append(stats);
      }
      const hint = document.createElement("span");
      hint.className = "sc-hint is-ready";
      hint.textContent = "Z — 계속";
      result.append(hint);
      body.append(result);
    }

    wrap.append(body);
  }

  // 결과판: 장면/전투 해소 후 남는 요약(lastResult). 다음 이동까지 유지.
  function renderResult() {
    const wrap = document.getElementById("result");
    if (!wrap) return;
    const ev = state.lastResult;
    const show = !!ev && !state.scene && state.mode !== "combat" && !state.gameOver;
    if (!show) {
      wrap.classList.remove("is-on", "is-success", "is-fail");
      wrap.replaceChildren();
      wrap.setAttribute("aria-hidden", "true");
      return;
    }
    wrap.replaceChildren();

    const verdict = document.createElement("span");
    verdict.className = "result-verdict";
    verdict.textContent = ev.choiceText ? `${ev.label} · ${ev.choiceText}` : ev.label;
    wrap.append(verdict);

    const summary = effectsText(ev.effects);
    if (summary) {
      const stats = document.createElement("span");
      stats.className = "result-stats";
      stats.textContent = summary;
      wrap.append(stats);
    }
    if (ev.text) {
      const line = document.createElement("p");
      line.className = "result-line";
      line.textContent = ev.text;
      wrap.append(line);
    }

    const bad = ev.effects && ((ev.effects.hp || 0) < 0 || (ev.effects.mind || 0) < 0);
    wrap.classList.toggle("is-success", !bad);
    wrap.classList.toggle("is-fail", !!bad);
    wrap.classList.add("is-on");
    wrap.setAttribute("aria-hidden", "false");
  }

  // 보상 오브젝트를 사람이 읽는 한 줄로. 수집물 정체는 자리표시(부품/전력/단서).
  const REWARD_KO = { parts: "부품", power: "전력", clue: "단서" };
  function rewardText(reward) {
    return Object.entries(reward)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${REWARD_KO[k] || k} ${v}`)
      .join(" · ");
  }

  const cellEls = new Map();
  let gridBuilt = false;

  const BRACKET =
    `<span class="brk brk-tl"></span><span class="brk brk-tr"></span>` +
    `<span class="brk brk-bl"></span><span class="brk brk-br"></span>`;

  function liveContent(room) {
    return BRACKET +
      `<span class="glyph" aria-hidden="true">${ICONS[room.icon] || ICONS[room.id] || ICONS.safe}</span>` +
      `<span class="code">${escapeHtml(room.code)}</span>`;
  }
  function deadContent() {
    return BRACKET +
      `<span class="glyph dead-bars" aria-hidden="true"><i></i><i></i></span>` +
      `<span class="code">····</span>`;
  }

  // 그리드 바운딩 박스 — 방 좌표에서 열/행 수를 계산한다(3×3 하드코딩 없음).
  function gridBounds() {
    const xs = world.rooms.map((r) => r.x);
    const ys = world.rooms.map((r) => r.y);
    return {
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minY: Math.min(...ys), maxY: Math.max(...ys)
    };
  }

  function buildGrid() {
    const grid = document.getElementById("grid");
    if (!grid) return;
    grid.replaceChildren();
    cellEls.clear();
    const b = gridBounds();
    grid.style.setProperty("--grid-cols", b.maxX - b.minX + 1);
    for (let y = b.minY; y <= b.maxY; y += 1) {
      for (let x = b.minX; x <= b.maxX; x += 1) {
        const room = roomAt(x, y);
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "cell";
        if (!room) {
          cell.classList.add("is-null");
          cell.disabled = true;
          cell.tabIndex = -1;
          cell.setAttribute("aria-hidden", "true");
          grid.append(cell);
          continue;
        }
        cell.classList.add(room.kind);
        cell.dataset.roomId = room.id;
        cell.dataset.live = "0";
        cell.addEventListener("click", () => {
          // 현재 칸 클릭 = 재입장(시간 소모 없음), 인접 칸 = 이동.
          if (room.id === state.currentId) reenterLocation();
          else moveTo(room.id);
        });
        grid.append(cell);
        cellEls.set(room.id, cell);
      }
    }
    ensureReticle(grid);
    gridBuilt = true;
  }

  function renderGrid() {
    const grid = document.getElementById("grid");
    if (!grid) return;
    if (!gridBuilt) buildGrid();

    const adjacentIds = new Set(adjacentRooms().map((r) => r.id));

    world.rooms.forEach((room) => {
      const cell = cellEls.get(room.id);
      if (!cell) return;
      const live = isRevealed(room);
      const reachable = adjacentIds.has(room.id) && room.id !== state.currentId && !state.scene && !state.location;
      const wasLive = cell.dataset.live === "1";

      cell.classList.toggle("is-live", live);
      cell.classList.toggle("is-dead", !live);
      cell.classList.toggle("is-current", room.id === state.currentId);
      cell.classList.toggle("is-visited", state.visited.includes(room.id));
      cell.classList.toggle("is-reachable", reachable);
      cell.classList.toggle("is-anchor", room.id === world.meta.startRoomId);
      cell.classList.toggle("has-npc", live && npcsInRoom(room.id).length > 0);

      cell.disabled = !canSelectRoom(room); // 현재 칸도 활성 — 클릭 = 재입장
      cell.tabIndex = cell.disabled ? -1 : 0;
      cell.setAttribute("aria-label", live ? ariaLabel(room) : "미확인 구역 · 신호 없음");

      if (live !== wasLive) {
        cell.innerHTML = live ? liveContent(room) : deadContent();
        cell.dataset.live = live ? "1" : "0";
      }
    });
  }

  function ariaLabel(room) {
    const bits = [`${room.name}(${room.code})`];
    if (room.id === state.currentId) bits.push("현재 위치 · 재입장 (Z)");
    else if (canEnter(room)) bits.push("이동 가능");
    const present = npcsInRoom(room.id);
    if (present.length > 0) bits.push(present.map((n) => n.name).join(", "));
    return bits.filter(Boolean).join(" · ");
  }

  function ensureReticle(grid) {
    if (document.getElementById("reticle")) return;
    const reticle = document.createElement("div");
    reticle.id = "reticle";
    reticle.className = "reticle";
    reticle.setAttribute("aria-hidden", "true");
    reticle.innerHTML =
      `<span class="rk rk-tl"></span><span class="rk rk-tr"></span>` +
      `<span class="rk rk-bl"></span><span class="rk rk-br"></span>`;
    grid.append(reticle);
  }

  // 레티클은 현재 아이가 있는 셀을 따라 미끄러진다.
  function renderReticle() {
    const grid = document.getElementById("grid");
    if (!grid) return;
    ensureReticle(grid);
    const reticle = document.getElementById("reticle");
    const target = cellEls.get(state.currentId);
    if (!target) { reticle.classList.remove("is-on"); return; }
    reticle.classList.add("is-on");
    reticle.style.setProperty("--rx", target.offsetLeft + "px");
    reticle.style.setProperty("--ry", target.offsetTop + "px");
    reticle.style.setProperty("--rw", target.offsetWidth + "px");
    reticle.style.setProperty("--rh", target.offsetHeight + "px");
  }

  let domEventKey = "";
  function renderEvent() {
    const frame = document.getElementById("frame");
    if (!frame) return;
    const ev = state.lastResult;
    const key = ev ? `${ev.label}:${ev.choiceText}:${state.day}:${state.slot}` : "";
    if (ev && key !== domEventKey) {
      domEventKey = key;
      const bad = ev.effects && ((ev.effects.hp || 0) < 0 || (ev.effects.mind || 0) < 0);
      flash(frame, bad ? "is-hit-bad" : "is-hit-ok");
    } else if (!ev) domEventKey = "";
  }
  function flash(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), 720);
  }

  // ── 색 보간 ────────────────────────────────────────────────────────────
  function clampUnit(v) { return Math.max(0, Math.min(1, v)); }
  function lerpWarm(stability) {
    const apricot = [0xcb, 0xb6, 0xa4], cool = [0x6f, 0x82, 0x88], steel = [0x55, 0x63, 0x6a];
    let c;
    if (stability >= 55) c = mix(cool, apricot, clampUnit((stability - 55) / 35));
    else c = mix(steel, cool, clampUnit((stability - 20) / 35));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }
  function mix(a, b, t) { return a.map((av, i) => Math.round(av + (b[i] - av) * t)); }

  // ── 아이콘 시스템 ──────────────────────────────────────────────────────
  const SVG = (paths, extra) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" ` +
    `stroke-linecap="round" stroke-linejoin="round">${paths}${extra || ""}</svg>`;
  const ICONS = {
    start: SVG(`<path d="M5 20 L5 11 Q12 4.5 19 11 L19 20"/>`, `<path d="M3.5 20 H20.5" stroke-width="2.6"/>`),
    safe: SVG(`<path d="M5 19 L5 7 L19 7 L19 19"/>`),
    memory: SVG(
      `<path d="M4 15 A8 8 0 0 1 20 15"/><path d="M7 15 A5 5 0 0 1 17 15"/><path d="M9.7 15 A2.3 2.3 0 0 1 14.3 15"/>`,
      `<circle cx="12" cy="15" r="0.7" fill="currentColor" stroke="none"/>`),
    power: SVG(`<path d="M13.5 3 L7 13 L11 13 L9.5 21"/>`),
    rare: SVG(`<path d="M12 3 L19.4 7.25 L19.4 15.75 L12 20 L4.6 15.75 L4.6 7.25 Z"/>`),
    combat: SVG(`<path d="M12.8 5 L20 18.5 L4.5 18.5 Z"/>`, `<circle cx="12" cy="14.5" r="1.35" fill="currentColor" stroke="none"/>`),
    locked: SVG(`<path d="M5.5 5.5 H18.5 V18.5 H5.5 Z"/>`, `<path class="lock-bar" d="M5.5 12 H18.5" stroke-width="2"/>`)
  };

  // ── DOM 입력 ───────────────────────────────────────────────────────────
  function onKeydown(event) {
    // R 은 어느 상태에서든 재시작(현재 로드된 월드 유지).
    if (event.key === "r" || event.key === "R") { event.preventDefault(); stopCombat(); restart(); return; }

    // 게임 오버: R 로만 재시작.
    if (state.gameOver) return;

    // 전투 중: 그리드 입력은 무시, 전투 입력만 처리.
    if (state.mode === "combat") { onCombatKeydown(event); return; }

    const advanceKey = event.key === "z" || event.key === "Z" || event.key === "Enter" || event.key === " ";
    const confirmKey = event.key === "z" || event.key === "Z" || event.key === "Enter"; // Space 는 오발 방지로 제외

    // 장면(대화) 진행 중: 타이핑 스킵 → 진행, 선택지는 ↑↓ + Z/Enter.
    if (state.scene) {
      if (state.scene.phase === "choices") {
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          event.preventDefault();
          moveFocus(choiceFocus, event.key === "ArrowUp" ? -1 : 1);
        } else if (confirmKey) {
          event.preventDefault();
          activateFocus(choiceFocus);
        }
        return;
      }
      if (advanceKey) {
        event.preventDefault();
        if (!typing.done) finishTyping();
        else if (state.scene.phase === "lines") advanceScene();
        else if (state.scene.phase === "result") closeScene();
      }
      return;
    }

    // 장소 체류 중: 도착 연출은 타이핑 스킵 → 진행, 허브는 ↑↓+Z 네비 / X 나가기.
    if (state.location) {
      if (state.location.phase === "arrival") {
        if (advanceKey) {
          event.preventDefault();
          if (!typing.done) finishTyping();
          else advanceLocation();
        }
        return; // 도착 연출 중엔 다른 입력 없음
      }
      if (event.key === "x" || event.key === "X" || event.key === "Escape") {
        event.preventDefault();
        exitLocation();
        return;
      }
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        event.preventDefault();
        moveFocus(hubFocus, event.key === "ArrowUp" ? -1 : 1);
        return;
      }
      if (confirmKey) {
        event.preventDefault();
        activateFocus(hubFocus);
      }
      return;
    }

    // 격자: Z = 현재 방 재입장(시간 소모 없음). Enter 는 셀 버튼 활성화용으로 남긴다.
    if (event.key === "z" || event.key === "Z") {
      event.preventDefault();
      reenterLocation();
      return;
    }

    const moves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      if (!step(dx, dy)) nudgeReticle(dx, dy);
    }
  }

  function onKeyup(event) {
    if (state.mode === "combat") onCombatKeyup(event);
  }

  // ── 실시간 전투 (DOM 전용: rAF · 키상태맵 · 물리 · 충돌 · i-frame · 후딜) ──
  // 순수 결과(HP 변화/제압/사망)는 applyCombatHit / resolveCombatWin 로만 상태에 반영.
  let combat = null;
  let combatRAF = 0;
  const keys = Object.create(null);

  function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }
  // Portable physics combat surface. This copies the main game's control
  // interpretation and movement constants without importing the game runtime.
  const COMBAT_PHYSICS = {
    w: 480,
    h: 270,
    floor: 232,
    playerW: 24,
    playerH: 36,
    enemyW: 32,
    enemyH: 44,
    runSpeed: 410,
    sprintSpeed: 640,
    sprintBuildTime: 0.26,
    sprintDecayTime: 0.18,
    sprintJumpCarryTime: 0.34,
    sprintJumpMinSpeed: 540,
    crouchHeight: 24,
    crouchSpeedMultiplier: 0.45,
    slideMinSpeed: 430,
    slideDuration: 0.42,
    slideFriction: 980,
    slideSpeedMultiplier: 1.16,
    slideJumpCarryTime: 0.36,
    slideJumpMinSpeed: 690,
    slideJumpSpeedMultiplier: 1.14,
    groundAccel: 5200,
    groundDecel: 6200,
    airControl: 0.88,
    airInertiaDecelMultiplier: 0.18,
    airTurnDecelMultiplier: 0.52,
    jumpVelocity: -920,
    coyoteTime: 0.1,
    jumpBuffer: 0.12,
    jumpCutMultiplier: 0.45,
    dashDistance: 124,
    dashDuration: 0.095,
    dashWindup: 0.035,
    dashCarryWindow: 0.13,
    dashCarrySpeedMultiplier: 0.58,
    dashCooldown: 0.45,
    recoilForce: 1250,
    maxRecoilH: 1900,
    maxRecoilUp: 1650,
    maxRecoilFall: 720,
    recoilShotTime: 0.16,
    recoilSpinTime: 0.36,
    shotStartOffset: 18,
    shotRange: 540,
    shotHitRadius: 44,
    shotStaggerDamage: 25,
    blastOffset: 72,
    blastRadius: 112,
    blastStaggerDamage: 25,
    shotEffectTime: 0.12,
    blastEffectTime: 0.18,
    gravity: 2350,
    contactCooldown: 0.5,
    enemyPatrolSpeed: 46,
  };
  COMBAT_PHYSICS.dashSpeed = COMBAT_PHYSICS.dashDistance / COMBAT_PHYSICS.dashDuration;
  COMBAT_PHYSICS.dashCarrySpeed = COMBAT_PHYSICS.dashSpeed * COMBAT_PHYSICS.dashCarrySpeedMultiplier;

  function clampNumber(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function approach(cur, target, amt) {
    return cur < target ? Math.min(cur + amt, target) : Math.max(cur - amt, target);
  }

  function createCombatState() {
    return {
      t: 0,
      lastTs: null,
      ended: false,
      player: {
        x: 72,
        y: COMBAT_PHYSICS.floor - COMBAT_PHYSICS.playerH,
        width: COMBAT_PHYSICS.playerW,
        height: COMBAT_PHYSICS.playerH,
        standHeight: COMBAT_PHYSICS.playerH,
        crouchHeight: COMBAT_PHYSICS.crouchHeight,
        vx: 0,
        vy: 0,
        onGround: true,
        wasOnGround: true,
        facing: 1,
        coyoteTimer: COMBAT_PHYSICS.coyoteTime,
        jumpBufferTimer: 0,
        dashWindupTimer: 0,
        dashTimer: 0,
        dashCarryTimer: 0,
        dashCarrySpeed: 0,
        dashCooldownTimer: 0,
        dashAvailable: true,
        dashVectorX: 1,
        dashVectorY: 0,
        sprintPrimed: false,
        sprintActive: false,
        sprintCharge: 0,
        sprintDirection: 0,
        sprintJumpCarryTimer: 0,
        sprintJumpCarrySpeed: 0,
        slideTimer: 0,
        slideDirection: 0,
        slideSpeed: 0,
        recoilShotTimer: 0,
        recoilSpinTimer: 0,
        recoilMovementLocked: false,
      },
      enemy: {
        x: 356,
        y: COMBAT_PHYSICS.floor - COMBAT_PHYSICS.enemyH,
        width: COMBAT_PHYSICS.enemyW,
        height: COMBAT_PHYSICS.enemyH,
        vx: -COMBAT_PHYSICS.enemyPatrolSpeed,
        patrolLeft: 318,
        patrolRight: 396,
        stagger: COMBAT.enemyStagger,
        hitFlashTimer: 0,
        subdued: false,
      },
      platform: { x: 0, y: COMBAT_PHYSICS.floor, width: COMBAT_PHYSICS.w, height: 38 },
      shots: [],
      blasts: [],
      input: {
        jumpPressed: false,
        jumpReleased: false,
        dashPressed: false,
        firePressed: false,
        crouchPressed: false,
      },
      lastContactAt: -999,
    };
  }

  function combatEls() {
    return {
      overlay: document.getElementById("combatOverlay"),
      arena: document.getElementById("cbArena"),
      canvas: document.getElementById("cbCanvas"),
    };
  }

  function startCombat() {
    const el = combatEls();
    if (!el.overlay) return;
    combat = createCombatState();
    for (const k in keys) delete keys[k];
    el.overlay.classList.add("is-on");
    el.overlay.setAttribute("aria-hidden", "false");
    if (el.canvas) {
      el.canvas.focus?.();
    }
    combatRAF = requestAnimationFrame(combatTick);
  }

  function stopCombat() {
    if (combatRAF) { cancelAnimationFrame(combatRAF); combatRAF = 0; }
    combat = null;
    for (const k in keys) delete keys[k];
    const el = combatEls();
    if (el.overlay) { el.overlay.classList.remove("is-on"); el.overlay.setAttribute("aria-hidden", "true"); }
  }

  function setCombatKey(code, down) {
    if (down && !keys[code]) {
      if (code === "Space" || code === "KeyW" || code === "KeyZ") {
        combat.input.jumpPressed = true;
      }
      if (code === "ShiftLeft" || code === "ShiftRight") {
        combat.input.dashPressed = true;
      }
      if (code === "KeyX") {
        combat.input.firePressed = true;
      }
      if (code === "ArrowDown" || code === "KeyS") {
        combat.input.crouchPressed = true;
      }
    }
    keys[code] = down;
  }

  function onCombatKeydown(event) {
    if (!combat || combat.ended) return;
    const code = event.code || event.key;
    const handled = (
      code === "ArrowLeft" || code === "ArrowRight" || code === "ArrowUp" || code === "ArrowDown" ||
      code === "KeyA" || code === "KeyD" || code === "KeyW" || code === "KeyZ" ||
      code === "KeyS" || code === "KeyX" ||
      code === "Space" || code === "ShiftLeft" || code === "ShiftRight"
    );
    if (handled) event.preventDefault();
    setCombatKey(code, true);
  }

  function onCombatKeyup(event) {
    if (!combat) return;
    const code = event.code || event.key;
    if ((code === "Space" || code === "KeyW" || code === "KeyZ") && keys[code]) {
      combat.input.jumpReleased = true;
    }
    keys[code] = false;
  }

  function getMoveAxis(inputKeys = keys) {
    return (inputKeys.ArrowRight || inputKeys.KeyD ? 1 : 0) -
      (inputKeys.ArrowLeft || inputKeys.KeyA ? 1 : 0);
  }

  function getArrowDirection(inputKeys = keys, fallbackFacing = 1) {
    const left = inputKeys.ArrowLeft;
    const right = inputKeys.ArrowRight;
    const up = inputKeys.ArrowUp;
    const down = inputKeys.ArrowDown;
    const dirX = (right ? 1 : 0) - (left ? 1 : 0);
    const dirY = (down ? 1 : 0) - (up ? 1 : 0);
    return normalizeCombatVector(dirX, dirY, fallbackFacing || 1, 0);
  }

  function getCombatRecoilBodyDirection(inputKeys = keys, fallbackFacing = 1) {
    return getArrowDirection(inputKeys, fallbackFacing);
  }

  function getKeyboardShotDirection(inputKeys = keys, fallbackFacing = 1) {
    const bodyDir = getCombatRecoilBodyDirection(inputKeys, fallbackFacing);
    return { x: -bodyDir.x + 0, y: -bodyDir.y + 0 };
  }

  function isCrouchHeld(inputKeys = keys) {
    return Boolean(inputKeys.ArrowDown || inputKeys.KeyS);
  }

  function isSprintHeld(inputKeys = keys) {
    return Boolean(inputKeys.ShiftLeft || inputKeys.ShiftRight);
  }

  function getCombatShotOrigin(player) {
    return {
      x: player.x + player.width * 0.5,
      y: player.y + player.height * 0.45,
    };
  }

  function normalizeCombatVector(x, y, fallbackX = 1, fallbackY = 0) {
    const len = Math.hypot(x, y);
    if (len < 0.001) return normalizeCombatVector(fallbackX, fallbackY, 1, 0);
    return { x: x / len, y: y / len };
  }

  function getAimShotDirection(model, inputKeys = keys) {
    const p = model.player;
    return getKeyboardShotDirection(inputKeys, p.facing || 1);
  }

  function recoilDirFor(shotX, shotY) {
    const len = Math.hypot(shotX, shotY) || 1;
    return { x: -shotX / len + 0, y: -shotY / len + 0 };
  }

  function applyRecoilVelocity(vx, vy, shotX, shotY) {
    const r = recoilDirFor(shotX, shotY);
    return {
      vx: clampNumber(vx + r.x * COMBAT_PHYSICS.recoilForce, -COMBAT_PHYSICS.maxRecoilH, COMBAT_PHYSICS.maxRecoilH),
      vy: clampNumber(vy + r.y * COMBAT_PHYSICS.recoilForce, -COMBAT_PHYSICS.maxRecoilUp, COMBAT_PHYSICS.maxRecoilFall),
    };
  }

  function setCombatPlayerHeight(player, height) {
    const next = clampNumber(height, 12, player.standHeight);
    if (Math.abs(next - player.height) < 0.001) return;
    const footY = player.y + player.height;
    player.height = next;
    player.y = footY - player.height;
  }

  function tryEnterCombatCrouch(player) {
    if (!player.onGround || player.slideTimer > 0) return false;
    setCombatPlayerHeight(player, player.crouchHeight);
    return true;
  }

  function tryExitCombatCrouch(player) {
    setCombatPlayerHeight(player, player.standHeight);
    return true;
  }

  function clearCombatSlide(player) {
    player.slideTimer = 0;
    player.slideDirection = 0;
    player.slideSpeed = 0;
  }

  function tryStartCombatSlide(player, moveAxis) {
    if (!player.onGround || player.slideTimer > 0 || player.height !== player.standHeight) return false;
    const speed = Math.abs(player.vx);
    if (speed < COMBAT_PHYSICS.slideMinSpeed) return false;
    const direction = Math.sign(player.vx) || Math.sign(moveAxis) || player.facing || 1;
    setCombatPlayerHeight(player, player.crouchHeight);
    player.slideDirection = direction;
    player.slideTimer = COMBAT_PHYSICS.slideDuration;
    player.slideSpeed = Math.max(speed, COMBAT_PHYSICS.slideMinSpeed) * COMBAT_PHYSICS.slideSpeedMultiplier;
    player.vx = player.slideDirection * player.slideSpeed;
    player.facing = player.slideDirection;
    return true;
  }

  function updateCombatSlide(player, dt) {
    if (player.slideTimer <= 0 || player.slideDirection === 0) return false;
    player.slideTimer = Math.max(0, player.slideTimer - dt);
    player.slideSpeed = Math.max(0, player.slideSpeed - COMBAT_PHYSICS.slideFriction * dt);
    if (player.slideTimer === 0 || player.slideSpeed <= 0) {
      clearCombatSlide(player);
      return false;
    }
    player.vx = player.slideDirection * player.slideSpeed;
    player.facing = player.slideDirection;
    return true;
  }

  function getCombatSprintTargetSpeed(player, moveAxis, sprintHeld) {
    if (!sprintHeld || moveAxis === 0 || player.height !== player.standHeight) {
      return COMBAT_PHYSICS.runSpeed;
    }
    if (!player.onGround && player.sprintCharge <= 0) return COMBAT_PHYSICS.runSpeed;
    return COMBAT_PHYSICS.runSpeed +
      (COMBAT_PHYSICS.sprintSpeed - COMBAT_PHYSICS.runSpeed) * player.sprintCharge;
  }

  function armCombatSprintJumpCarry(player) {
    const direction = Math.sign(player.vx) || player.facing || 1;
    const speed = Math.max(Math.abs(player.vx), COMBAT_PHYSICS.sprintJumpMinSpeed);
    player.sprintJumpCarryTimer = COMBAT_PHYSICS.sprintJumpCarryTime;
    player.sprintJumpCarrySpeed = direction * speed;
  }

  function armCombatSlideJumpCarry(player) {
    const direction = player.slideDirection || Math.sign(player.vx) || player.facing || 1;
    const speed = Math.max(
      Math.abs(player.vx),
      Math.abs(player.slideSpeed),
      COMBAT_PHYSICS.slideJumpMinSpeed
    ) * COMBAT_PHYSICS.slideJumpSpeedMultiplier;
    player.sprintJumpCarryTimer = COMBAT_PHYSICS.slideJumpCarryTime;
    player.sprintJumpCarrySpeed = direction * speed;
  }

  function getSegmentRectHitT(x1, y1, x2, y2, rect, padding = 0) {
    const minX = rect.x - padding;
    const minY = rect.y - padding;
    const maxX = rect.x + rect.width + padding;
    const maxY = rect.y + rect.height + padding;
    const dx = x2 - x1;
    const dy = y2 - y1;
    let tMin = 0;
    let tMax = 1;
    const clip = (start, delta, min, max) => {
      if (Math.abs(delta) < 0.000001) return start >= min && start <= max;
      const inv = 1 / delta;
      let a = (min - start) * inv;
      let b = (max - start) * inv;
      if (a > b) { const tmp = a; a = b; b = tmp; }
      tMin = Math.max(tMin, a);
      tMax = Math.min(tMax, b);
      return tMin <= tMax;
    };
    if (!clip(x1, dx, minX, maxX) || !clip(y1, dy, minY, maxY)) return null;
    return tMin >= 0 && tMin <= 1 ? tMin : null;
  }

  function getCombatBlastHit(blast, rect) {
    const nearestX = clampNumber(blast.x, rect.x, rect.x + rect.width);
    const nearestY = clampNumber(blast.y, rect.y, rect.y + rect.height);
    const distance = Math.hypot(nearestX - blast.x, nearestY - blast.y);
    if (distance > blast.radius) return null;
    return {
      nearestX,
      nearestY,
      distance,
      falloff: clampNumber(1 - distance / Math.max(1, blast.radius), 0, 1),
    };
  }

  function makeCombatShot(player, shotDir) {
    const origin = getCombatShotOrigin(player);
    return {
      originX: origin.x,
      originY: origin.y,
      startX: origin.x + shotDir.x * COMBAT_PHYSICS.shotStartOffset,
      startY: origin.y + shotDir.y * COMBAT_PHYSICS.shotStartOffset,
      endX: origin.x + shotDir.x * COMBAT_PHYSICS.shotRange,
      endY: origin.y + shotDir.y * COMBAT_PHYSICS.shotRange,
      dirX: shotDir.x,
      dirY: shotDir.y,
      hitRadius: COMBAT_PHYSICS.shotHitRadius,
      life: COMBAT_PHYSICS.shotEffectTime,
      duration: COMBAT_PHYSICS.shotEffectTime,
      hit: false,
    };
  }

  function makeCombatBlast(player, shotDir) {
    const origin = getCombatShotOrigin(player);
    return {
      x: origin.x + shotDir.x * COMBAT_PHYSICS.blastOffset,
      y: origin.y + shotDir.y * COMBAT_PHYSICS.blastOffset,
      originX: origin.x,
      originY: origin.y,
      dirX: shotDir.x,
      dirY: shotDir.y,
      radius: COMBAT_PHYSICS.blastRadius,
      life: COMBAT_PHYSICS.blastEffectTime,
      duration: COMBAT_PHYSICS.blastEffectTime,
      hit: false,
    };
  }

  function findCombatShotHit(shot, rect) {
    const t = getSegmentRectHitT(
      shot.startX,
      shot.startY,
      shot.endX,
      shot.endY,
      rect,
      shot.hitRadius
    );
    if (t === null) return null;
    return {
      t,
      x: shot.startX + (shot.endX - shot.startX) * t,
      y: shot.startY + (shot.endY - shot.startY) * t,
    };
  }

  function markCombatEnemyHit(model, source, amount) {
    const e = model.enemy;
    if (!e || e.subdued) return false;
    e.stagger = Math.max(0, e.stagger - amount);
    e.hitFlashTimer = Math.max(e.hitFlashTimer || 0, source === "blast" ? 0.2 : 0.16);
    if (e.stagger <= 0) {
      e.subdued = true;
      model.ended = true;
    }
    return true;
  }

  function resolveCombatAttackHits(model, shot, blast) {
    const e = model.enemy;
    const hits = [];
    const shotHit = findCombatShotHit(shot, e);
    if (shotHit && markCombatEnemyHit(model, "shot", COMBAT_PHYSICS.shotStaggerDamage)) {
      shot.hit = true;
      shot.hitX = shotHit.x;
      shot.hitY = shotHit.y;
      hits.push({ source: "shot", ...shotHit });
    }
    const blastHit = getCombatBlastHit(blast, e);
    if (blastHit && markCombatEnemyHit(model, "blast", COMBAT_PHYSICS.blastStaggerDamage)) {
      blast.hit = true;
      blast.hitX = blastHit.nearestX;
      blast.hitY = blastHit.nearestY;
      hits.push({ source: "blast", ...blastHit });
    }
    return hits;
  }

  function performCombatRecoilShot(model, shot) {
    const p = model.player;
    const requestedDir = shot || getAimShotDirection(model);
    const dir = normalizeCombatVector(requestedDir.x, requestedDir.y, p.facing || 1, 0);
    const shotEffect = makeCombatShot(p, dir);
    const blastEffect = makeCombatBlast(p, dir);
    const v = applyRecoilVelocity(p.vx, p.vy, dir.x, dir.y);
    p.vx = v.vx;
    p.vy = v.vy;
    p.onGround = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p.recoilShotTimer = COMBAT_PHYSICS.recoilShotTime;
    p.recoilSpinTimer = p.wasOnGround ? 0 : COMBAT_PHYSICS.recoilSpinTime;
    p.recoilMovementLocked = true;
    if (Math.abs(dir.x) > 0.08) p.facing = Math.sign(dir.x);
    const hits = resolveCombatAttackHits(model, shotEffect, blastEffect);
    model.shots.push(shotEffect);
    model.blasts.push(blastEffect);
    return {
      shotDir: { x: dir.x, y: dir.y },
      recoilDir: recoilDirFor(dir.x, dir.y),
      vx: p.vx,
      vy: p.vy,
      shot: shotEffect,
      blast: blastEffect,
      hits,
    };
  }

  function startCombatDash(model, dirX, dirY = 0) {
    const p = model.player;
    const length = Math.max(0.001, Math.hypot(dirX, dirY));
    const dashX = dirX / length;
    const dashY = dirY / length;
    p.dashAvailable = false;
    p.dashCooldownTimer = COMBAT_PHYSICS.dashCooldown;
    p.dashVectorX = dashX;
    p.dashVectorY = dashY;
    p.dashWindupTimer = COMBAT_PHYSICS.dashWindup;
    p.dashTimer = 0;
    p.dashCarryTimer = 0;
    p.dashCarrySpeed = 0;
    p.vx = 0;
    p.vy = 0;
    p.onGround = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    if (Math.abs(dashX) > 0.08) p.facing = Math.sign(dashX);
    clearCombatSlide(p);
    tryExitCombatCrouch(p);
  }

  function updateCombatEnemy(model, dt) {
    const e = model.enemy;
    if (e.subdued) return;
    e.x += e.vx * dt;
    if (e.x < e.patrolLeft) { e.x = e.patrolLeft; e.vx = Math.abs(e.vx); }
    if (e.x > e.patrolRight) { e.x = e.patrolRight; e.vx = -Math.abs(e.vx); }
    e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
  }

  function resolveCombatPlayerCollisions(model, dt) {
    const p = model.player;
    const floor = model.platform.y;
    const prevY = p.y;
    p.onGround = false;
    p.y += p.vy * dt;
    if (p.vy >= 0 && prevY + p.height <= floor && p.y + p.height >= floor) {
      p.y = floor - p.height;
      p.vy = 0;
      p.onGround = true;
    }
    p.x += p.vx * dt;
    if (p.x < 0) { p.x = 0; p.vx = 0; }
    if (p.x + p.width > COMBAT_PHYSICS.w) {
      p.x = COMBAT_PHYSICS.w - p.width;
      p.vx = 0;
    }
  }

  function stepCombatPhysics(model, input = {}, rawDt = 0) {
    const dt = Math.min(0.033, Math.max(0, rawDt));
    if (!model || model.ended || model.enemy.subdued) return model;
    const p = model.player;
    model.t += dt;
    p.wasOnGround = p.onGround;

    if (p.onGround) p.coyoteTimer = COMBAT_PHYSICS.coyoteTime;
    else p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);
    p.recoilShotTimer = Math.max(0, p.recoilShotTimer - dt);
    p.recoilSpinTimer = Math.max(0, p.recoilSpinTimer - dt);
    p.dashCarryTimer = Math.max(0, p.dashCarryTimer - dt);
    p.dashCooldownTimer = Math.max(0, p.dashCooldownTimer - dt);
    p.sprintJumpCarryTimer = Math.max(0, p.sprintJumpCarryTimer - dt);
    if (p.dashCarryTimer === 0) p.dashCarrySpeed = 0;
    if (p.sprintJumpCarryTimer === 0) p.sprintJumpCarrySpeed = 0;
    model.shots = model.shots.filter((shot) => {
      shot.life = Math.max(0, shot.life - dt);
      return shot.life > 0;
    });
    model.blasts = model.blasts.filter((blast) => {
      blast.life = Math.max(0, blast.life - dt);
      return blast.life > 0;
    });

    if (input.jumpPressed) p.jumpBufferTimer = COMBAT_PHYSICS.jumpBuffer;
    if (input.firePressed) performCombatRecoilShot(model, input.shotDir);
    if (model.enemy.subdued) return model;

    const recoilMovementLocked = p.recoilShotTimer > 0 || p.recoilSpinTimer > 0;
    p.recoilMovementLocked = recoilMovementLocked;
    let moveAxis = recoilMovementLocked ? 0 : (Number(input.moveAxis) || 0);
    let dashPressed = recoilMovementLocked ? false : Boolean(input.dashPressed);
    const sprintHeld = recoilMovementLocked ? false : Boolean(input.sprintHeld);
    const crouchHeld = recoilMovementLocked ? false : Boolean(input.crouchHeld);
    const crouchPressed = recoilMovementLocked ? false : Boolean(input.crouchPressed);

    if (p.onGround && p.dashCooldownTimer === 0) p.dashAvailable = true;
    if ((dashPressed || sprintHeld) && !recoilMovementLocked) p.sprintPrimed = true;
    const canBuildSprint = sprintHeld && p.sprintPrimed && moveAxis !== 0 && p.height === p.standHeight;
    if (canBuildSprint) {
      if (p.sprintDirection !== 0 && p.sprintDirection !== moveAxis) {
        p.sprintCharge = Math.max(0, p.sprintCharge - dt * 5);
      } else {
        p.sprintCharge = clampNumber(p.sprintCharge + dt / COMBAT_PHYSICS.sprintBuildTime, 0, 1);
      }
      p.sprintDirection = moveAxis;
    } else {
      p.sprintCharge = clampNumber(p.sprintCharge - dt / COMBAT_PHYSICS.sprintDecayTime, 0, 1);
      if (p.sprintCharge === 0) {
        p.sprintDirection = 0;
        if (!sprintHeld && p.dashTimer === 0) p.sprintPrimed = false;
      }
    }
    p.sprintActive = p.sprintCharge > 0.12 && moveAxis !== 0 && p.height === p.standHeight;

    if (crouchPressed && p.onGround && p.dashTimer === 0 && p.dashWindupTimer === 0) {
      tryStartCombatSlide(p, moveAxis);
    }

    if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0 && (p.height === p.standHeight || p.slideTimer > 0)) {
      const slideJumping = p.slideTimer > 0;
      if (slideJumping) {
        armCombatSlideJumpCarry(p);
        clearCombatSlide(p);
        tryExitCombatCrouch(p);
      } else if (p.sprintCharge >= 0.55 && Math.abs(p.vx) >= COMBAT_PHYSICS.runSpeed * 0.92) {
        armCombatSprintJumpCarry(p);
      }
      p.vy = COMBAT_PHYSICS.jumpVelocity;
      p.onGround = false;
      p.coyoteTimer = 0;
      p.jumpBufferTimer = 0;
    }
    if (input.jumpReleased && p.vy < 0) {
      p.vy *= COMBAT_PHYSICS.jumpCutMultiplier;
    }

    if (
      dashPressed &&
      p.dashAvailable &&
      p.dashCooldownTimer === 0 &&
      p.dashWindupTimer === 0 &&
      p.dashTimer === 0 &&
      p.height === p.standHeight
    ) {
      if (p.onGround) {
        startCombatDash(model, Math.sign(moveAxis) || p.facing || 1, 0);
      } else {
        const dashDir = input.dashDir || { x: p.facing || 1, y: 0 };
        startCombatDash(model, dashDir.x, dashDir.y);
      }
    }

    let skipHorizontal = false;
    let skipGravity = false;
    if (p.dashWindupTimer > 0) {
      p.dashWindupTimer = Math.max(0, p.dashWindupTimer - dt);
      p.vx = 0;
      p.vy = 0;
      skipHorizontal = true;
      skipGravity = true;
      if (p.dashWindupTimer === 0) p.dashTimer = COMBAT_PHYSICS.dashDuration;
    } else if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      p.vx = COMBAT_PHYSICS.dashSpeed * p.dashVectorX;
      p.vy = COMBAT_PHYSICS.dashSpeed * p.dashVectorY;
      skipHorizontal = true;
      skipGravity = true;
      if (p.dashTimer === 0 && p.dashVectorX !== 0) {
        p.dashCarryTimer = COMBAT_PHYSICS.dashCarryWindow;
        p.dashCarrySpeed = COMBAT_PHYSICS.dashCarrySpeed * p.dashVectorX;
      }
    } else if (p.slideTimer > 0 && p.onGround && updateCombatSlide(p, dt)) {
      skipHorizontal = true;
    }

    if (!skipHorizontal) {
      const baseTargetSpeed = p.height === p.crouchHeight && p.onGround
        ? moveAxis * COMBAT_PHYSICS.runSpeed * COMBAT_PHYSICS.crouchSpeedMultiplier
        : moveAxis * getCombatSprintTargetSpeed(p, moveAxis, sprintHeld && p.sprintPrimed);
      const target = p.sprintJumpCarryTimer > 0 && moveAxis !== 0
        ? moveAxis * Math.max(Math.abs(baseTargetSpeed), Math.abs(p.sprintJumpCarrySpeed))
        : baseTargetSpeed;
      const accel = p.onGround ? COMBAT_PHYSICS.groundAccel : COMBAT_PHYSICS.groundAccel * COMBAT_PHYSICS.airControl;
      const decel = p.onGround ? COMBAT_PHYSICS.groundDecel : COMBAT_PHYSICS.groundDecel * COMBAT_PHYSICS.airControl;
      const currentDirection = Math.sign(p.vx);
      const targetDirection = Math.sign(target);
      const preservingAirInertia = !p.onGround &&
        Math.abs(p.vx) > Math.abs(target) &&
        (moveAxis === 0 || currentDirection === targetDirection);
      const reversingAirDirection = !p.onGround &&
        moveAxis !== 0 && currentDirection !== 0 &&
        targetDirection !== 0 && currentDirection !== targetDirection;
      let rate = moveAxis !== 0 ? accel : decel;
      if (preservingAirInertia) rate = decel * COMBAT_PHYSICS.airInertiaDecelMultiplier;
      else if (reversingAirDirection) rate = decel * COMBAT_PHYSICS.airTurnDecelMultiplier;
      p.vx = approach(p.vx, target, rate * dt);

      if (
        p.onGround &&
        p.dashCarryTimer > 0 &&
        p.dashCarrySpeed !== 0 &&
        (moveAxis === 0 || Math.sign(moveAxis) === Math.sign(p.dashCarrySpeed)) &&
        Math.abs(p.vx) < Math.abs(p.dashCarrySpeed)
      ) {
        p.vx = approach(p.vx, p.dashCarrySpeed, COMBAT_PHYSICS.groundAccel * 1.2 * dt);
      }
      if (
        !p.onGround &&
        p.sprintJumpCarryTimer > 0 &&
        p.sprintJumpCarrySpeed !== 0 &&
        (moveAxis === 0 || Math.sign(moveAxis) === Math.sign(p.sprintJumpCarrySpeed)) &&
        Math.abs(p.vx) < Math.abs(p.sprintJumpCarrySpeed)
      ) {
        p.vx = approach(p.vx, p.sprintJumpCarrySpeed, COMBAT_PHYSICS.groundAccel * COMBAT_PHYSICS.airControl * 1.25 * dt);
      }
      if (moveAxis !== 0) p.facing = Math.sign(moveAxis);
    }

    if (!skipGravity) p.vy += COMBAT_PHYSICS.gravity * dt;
    resolveCombatPlayerCollisions(model, dt);
    updateCombatEnemy(model, dt);

    if (p.onGround) {
      p.dashAvailable = p.dashCooldownTimer === 0;
      p.recoilSpinTimer = 0;
      if (p.slideTimer <= 0) {
        if (crouchHeld) tryEnterCombatCrouch(p);
        else tryExitCombatCrouch(p);
      }
    } else if (p.slideTimer > 0) {
      clearCombatSlide(p);
      tryExitCombatCrouch(p);
    }

    if (model.t - model.lastContactAt > COMBAT_PHYSICS.contactCooldown &&
        aabb(p.x, p.y, p.width, p.height, model.enemy.x, model.enemy.y, model.enemy.width, model.enemy.height)) {
      model.lastContactAt = model.t;
      if (input.applyHit === true) applyCombatHit("contact");
    }
    return model;
  }

  function combatTick(ts) {
    if (!combat) return;
    if (combat.lastTs == null) combat.lastTs = ts;
    const dt = Math.min(0.033, Math.max(0, (ts - combat.lastTs) / 1000));
    combat.lastTs = ts;
    const frameInput = {
      moveAxis: getMoveAxis(keys),
      jumpPressed: combat.input.jumpPressed,
      jumpReleased: combat.input.jumpReleased,
      dashPressed: combat.input.dashPressed,
      firePressed: combat.input.firePressed,
      crouchPressed: combat.input.crouchPressed,
      crouchHeld: isCrouchHeld(keys),
      sprintHeld: isSprintHeld(keys),
      dashDir: getArrowDirection(keys, combat.player.facing || 1),
      shotDir: getAimShotDirection(combat, keys),
      applyHit: true,
    };
    stepCombatPhysics(combat, frameInput, dt);
    // 피격 → 게임오버 → renderModes → stopCombat 재진입으로 combat 이 null 이 될 수 있다.
    if (!combat) return;
    combat.input.jumpPressed = false;
    combat.input.jumpReleased = false;
    combat.input.dashPressed = false;
    combat.input.firePressed = false;
    combat.input.crouchPressed = false;
    drawCombat();
    if (combat?.enemy?.subdued) {
      stopCombat();
      resolveCombatWin();
      return;
    }
    if (state.mode === "combat" && !state.gameOver) combatRAF = requestAnimationFrame(combatTick);
    else combatRAF = 0;
  }

  function drawCombat() {
    const el = combatEls();
    if (!el.overlay || !el.canvas || !combat) return;
    const ctx = el.canvas.getContext("2d");
    const p = combat.player;
    const e = combat.enemy;
    ctx.clearRect(0, 0, COMBAT_PHYSICS.w, COMBAT_PHYSICS.h);
    ctx.fillStyle = "#071013";
    ctx.fillRect(0, 0, COMBAT_PHYSICS.w, COMBAT_PHYSICS.h);
    ctx.fillStyle = "rgba(120,198,201,0.06)";
    for (let x = 0; x < COMBAT_PHYSICS.w; x += 24) ctx.fillRect(x, 0, 1, COMBAT_PHYSICS.h);
    for (let y = 0; y < COMBAT_PHYSICS.h; y += 18) ctx.fillRect(0, y, COMBAT_PHYSICS.w, 1);

    ctx.fillStyle = "rgba(120,198,201,0.22)";
    ctx.fillRect(0, combat.platform.y, COMBAT_PHYSICS.w, 2);
    ctx.fillStyle = "rgba(84,105,123,0.28)";
    ctx.fillRect(0, combat.platform.y + 2, COMBAT_PHYSICS.w, COMBAT_PHYSICS.h - combat.platform.y);

    for (const blast of combat.blasts) {
      const alpha = clampNumber(blast.life / Math.max(0.001, blast.duration), 0, 1);
      ctx.strokeStyle = `rgba(255,214,186,${0.16 + alpha * 0.42})`;
      ctx.fillStyle = `rgba(255,214,186,${0.03 + alpha * 0.08})`;
      ctx.lineWidth = blast.hit ? 2 : 1;
      ctx.beginPath();
      ctx.arc(blast.x, blast.y, blast.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    for (const shot of combat.shots) {
      const alpha = clampNumber(shot.life / Math.max(0.001, shot.duration), 0, 1);
      ctx.strokeStyle = `rgba(245,248,251,${0.24 + alpha * 0.58})`;
      ctx.lineWidth = shot.hit ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(shot.startX, shot.startY);
      ctx.lineTo(shot.hit ? shot.hitX : shot.endX, shot.hit ? shot.hitY : shot.endY);
      ctx.stroke();
    }

    const aim = getAimShotDirection(combat, keys);
    const cx = p.x + p.width * 0.5;
    const cy = p.y + p.height * 0.45;
    ctx.strokeStyle = "rgba(203,182,164,0.48)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + aim.x * 58, cy + aim.y * 58);
    ctx.stroke();

    ctx.fillStyle = e.subdued ? "rgba(111,130,136,0.55)" : e.hitFlashTimer > 0 ? "#f0a09c" : "#d46a66";
    ctx.fillRect(e.x, e.y, e.width, e.height);
    ctx.fillStyle = p.recoilMovementLocked ? "#cbb6a4" : "#78c6c9";
    ctx.fillRect(p.x, p.y, p.width, p.height);

    ctx.strokeStyle = "rgba(214,173,98,0.72)";
    ctx.strokeRect(10, 10, COMBAT_PHYSICS.w - 20, 6);
    ctx.fillStyle = "rgba(214,173,98,0.78)";
    ctx.fillRect(11, 11, (COMBAT_PHYSICS.w - 22) * (e.stagger / COMBAT.enemyStagger), 4);
  }

  function nudgeReticle(dx, dy) {
    const reticle = document.getElementById("reticle");
    const frame = document.getElementById("frame");
    if (reticle) {
      reticle.style.setProperty("--nudge-x", dx * 6 + "px");
      reticle.style.setProperty("--nudge-y", dy * 6 + "px");
      reticle.classList.remove("is-nudge");
      void reticle.offsetWidth;
      reticle.classList.add("is-nudge");
    }
    if (frame) { frame.classList.remove("is-reject"); void frame.offsetWidth; frame.classList.add("is-reject"); }
  }

  // ── 순수 시뮬레이션 API ─────────────────────────────────────────────────
  // simulating 동안엔 renderIfMounted 를 잠근다 — 브라우저에서 simulate* 를 불러도
  // 임시 상태가 실제 UI 를 덧칠하거나 전투 루프를 켜지 않게.
  let simulating = false;
  function withState(inputState, fn) {
    const prev = state;
    state = clone(inputState);
    simulating = true;
    try { fn(); } finally { simulating = false; }
    const out = clone(state);
    state = prev;
    return out;
  }

  const api = {
    // ── 월드 데이터 ──────────────────────────────────────────────────────
    DEFAULT_WORLD, WORLD_URL, WORLD_OVERRIDE_KEY,
    normalizeWorld,
    // 테스트/미리보기용 월드 주입. 주입 후 상태는 createState() 로 다시 만들 것.
    setWorld: (nextWorld, source) => setWorld(nextWorld, source),
    getWorld,
    // ── 버프 카탈로그 ────────────────────────────────────────────────────
    DEFAULT_BUFFS, BUFFS_URL, BUFFS_OVERRIDE_KEY,
    normalizeBuffsDoc,
    // 테스트/미리보기용 버프 카탈로그 주입(normalizeBuffsDoc 통과 배열).
    setBuffs: (nextBuffs, source) => setBuffs(nextBuffs, source),
    getBuffs, buffDef,
    // 버프 반영 실효 effects(순수 — inputState 기준).
    computeEffectiveEffects: (inputState, effects) => {
      const prev = state;
      state = clone(inputState);
      const out = computeEffectiveEffects(effects);
      state = prev;
      return out;
    },
    // 버프 op(grant/remove) 적용 시뮬.
    simulateApplyBuffOps: (inputState, ops) => withState(inputState, () => applyBuffOps(ops)),
    clone, roomById, roomAt, isAdjacent,
    // 대사 판별(여는 따옴표 시작 = 타이핑 연출 대상) — 콘텐츠 계약.
    isDialogueLine,
    createState,
    getDaughterStatus,
    getPortraitKey,
    getBodyStage,
    getMindStage,
    // 안개 공개 규칙 조회(inputState 기준).
    isRevealed: (inputState, roomId) => {
      const prev = state; state = clone(inputState);
      const out = isRevealed(roomById(roomId));
      state = prev; return out;
    },
    // 그 시간대에 그 방에 있는 NPC 목록.
    npcsInRoom: (inputState, roomId) => {
      const prev = state; state = clone(inputState);
      const out = clone(npcsInRoom(roomId != null ? roomId : state.currentId));
      state = prev; return out;
    },
    // 현재 방에서 고를 수 있는 행동 목록(장소 행동 먼저, NPC 순서 고정).
    availableActions: (inputState) => {
      const prev = state; state = clone(inputState);
      const out = availableActions();
      state = prev; return out;
    },
    slotLabel: (inputState) => world.meta.slots[inputState.slot] || "?",
    // 방향키 이동(= 시간 1슬롯).
    simulateStep: (inputState, dx, dy) => withState(inputState, () => step(dx, dy)),
    // 셀 클릭 이동.
    simulateMoveTo: (inputState, roomId) => withState(inputState, () => moveTo(roomId)),
    // 격자에서 현재 방 재입장(시간 소모 없음 · 허브 직행).
    simulateEnterLocation: (inputState) => withState(inputState, () => reenterLocation()),
    // 도착 대사 한 줄 진행(마지막 줄을 넘기면 phase "hub").
    simulateAdvanceLocation: (inputState) => withState(inputState, () => advanceLocation()),
    // 허브 → 격자 복귀(시간 소모 없음, lastResult 유지).
    simulateExitLocation: (inputState) => withState(inputState, () => exitLocation()),
    // 행동 시작. ref = { npcId|null, actionId }. scene → state.scene, combat → mode="combat".
    simulateAction: (inputState, ref) => withState(inputState, () => startAction(ref)),
    // 장면 대사 한 줄 진행.
    simulateAdvanceScene: (inputState) => withState(inputState, () => advanceScene()),
    // 장면 선택지 확정(효과 적용 + 시간 1슬롯).
    simulateSceneChoice: (inputState, index) => withState(inputState, () => chooseSceneOption(index)),
    // 결과 확인 → 장면 닫기(lastResult 유지).
    simulateCloseScene: (inputState) => withState(inputState, () => closeScene()),
    // ── 전투 결과 로직(순수) — 실시간 물리는 DOM 층, 결과만 상태 반영 ──
    // 전투 피해 1회. type: "bullet"(-8) | "contact"(-10). 0 이하 → 신체 한계.
    simulateCombatHit: (inputState, type) => withState(inputState, () => applyCombatHit(type)),
    // 적 제압 → combatCtx.win 효과 적용 + 시간 1슬롯, mode="grid".
    simulateResolveCombatWin: (inputState) => withState(inputState, () => resolveCombatWin()),
    // 재시작(현재 월드 기준 초기 상태).
    simulateRestart: () => createState(),
    // ── 반동 점프 순수 수학(headless 검증용) ──────────────────────────────
    // 조준 방향의 정규화된 '반대' 벡터. shot 오른쪽 (1,0) → (-1,0).
    recoilDirFor: (shotX, shotY) => recoilDirFor(shotX, shotY),
    // 현재 속도에 반동 임펄스를 더하고 CB 상한으로 클램프한 결과.
    applyRecoilVelocity: (vx, vy, shotX, shotY) => applyRecoilVelocity(vx, vy, shotX, shotY),
    approach,
    createCombatState,
    performCombatRecoilShot,
    startCombatDash,
    stepCombatPhysics,
    getArrowDirection,
    getCombatRecoilBodyDirection,
    getKeyboardShotDirection,
    findCombatShotHit,
    getCombatBlastHit,
    resolveCombatAttackHits,
    getCombatShotOrigin,
    // 반동/이동 튜닝값(테스트 검증용).
    combatTuning: {
      ...COMBAT_PHYSICS,
      maxRecoilH: COMBAT_PHYSICS.maxRecoilH,
      maxRecoilUp: COMBAT_PHYSICS.maxRecoilUp,
      maxRecoilFall: COMBAT_PHYSICS.maxRecoilFall
    }
  };

  globalThis.SignalResidue = api;

  if (typeof document !== "undefined") {
    // 로드 순번 토큰 — 늦게 끝난 이전 로드(fetch)가 더 새 오버라이드를 덮어쓰지 않게.
    let loadSeq = 0;
    const requestWorldLoad = () => {
      const seq = ++loadSeq;
      loadWorld().then(({ world: loaded, source }) => {
        if (seq !== loadSeq) return; // 더 새 로드가 이미 시작됨
        setWorld(loaded, source);
        state = createState();
        render();
      });
    };
    // 버프 카탈로그 로드 — 월드와 달리 상태를 리셋하지 않는다(정의만 교체,
    // 활성 항목 중 사라진 id 는 다음 틱에 정리).
    let buffsLoadSeq = 0;
    const requestBuffsLoad = () => {
      const seq = ++buffsLoadSeq;
      loadBuffs().then(({ buffs: loaded, source }) => {
        if (seq !== buffsLoadSeq) return;
        setBuffs(loaded, source);
        render();
      });
    };
    const boot = () => {
      const rb = document.getElementById("restartButton");
      if (rb) rb.addEventListener("click", restart);
      document.addEventListener("keydown", onKeydown);
      document.addEventListener("keyup", onKeyup);
      bindBuffTip();
      probePortrait("menhera"); // 전용 초상화 에셋 존재 확인 — 없으면 CSS 필터만.
      render(); // 내장 월드로 즉시 페인트 → 로드 완료 시 교체.
      window.addEventListener("resize", renderReticle);
      requestWorldLoad();
      requestBuffsLoad();
      // 에디터 미리보기 핫리로드: 오버라이드 키가 바뀌면 다시 로드.
      window.addEventListener("storage", (event) => {
        if (event.key === WORLD_OVERRIDE_KEY) requestWorldLoad();
        if (event.key === BUFFS_OVERRIDE_KEY) requestBuffsLoad();
      });
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();

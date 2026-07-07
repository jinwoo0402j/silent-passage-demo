/*
 * 월드 에디터 (World Editor) — 관제 잔상(SIGNAL RESIDUE) 개발 도구.
 * world/locations.json 계약 문서를 편집한다. 빌드 스텝 없음, 바닐라 IIFE.
 *
 * 구조:
 *   1) 순수 헬퍼 (normalize / serialize / validate / impact / rename / seed)
 *   2) globalThis.SignalResidueWorldEditor API (node 테스트가 사용)
 *   3) DOM 와이어링 (document 없으면 여기서 종료)
 */
(function () {
  "use strict";

  const WORLD_OVERRIDE_KEY = "signal-residue-world-override-v1";
  const EDITOR_DRAFT_KEY = "signal-residue-world-editor-draft-v1";
  const WORLD_URL = "./world/locations.json";
  const EFFECT_KEYS = ["hp", "mind", "parts", "power", "clue"];
  const BUFF_OP_TYPES = ["grant", "remove"];
  // 게임과 동일한 버프 카탈로그 소스 — 에디터는 id/이름/종류만 읽는다.
  const BUFFS_URL = "./world/buffs.json";
  const BUFFS_OVERRIDE_KEY = "signal-residue-buffs-override-v1";
  const DEFAULT_SLOTS = ["아침", "낮", "저녁", "밤"];
  const ACTION_TYPES = ["scene", "combat"];
  const ROOM_KINDS = ["safe", "memory", "risk", "danger"];
  // 게임 normalizeWorld 와 동일 — kind 는 CSS 클래스로 들어가므로 클래스-안전 문자열만 허용.
  const KIND_PATTERN = /^[A-Za-z][\w-]*$/;
  const UNDO_CAP = 30;

  /* ══════════════════════════ 1) 순수 헬퍼 ══════════════════════════ */

  function deepClone(value) {
    if (value === null || typeof value !== "object") {
      return value;
    }
    return JSON.parse(JSON.stringify(value));
  }

  function toInteger(value, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return fallback;
    }
    return Math.trunc(num);
  }

  // 게임 normalizeWorld 의 수치 보정과 동일한 반올림 (effects / startSlot).
  function toRoundedInteger(value, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return fallback;
    }
    return Math.round(num);
  }

  // 좌표: 게임처럼 숫자 문자열도 수용(Number 강제), 소수/음수는 잘라내고 0 이상으로 보정.
  function repairCoordinate(value, warnings, where) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      if (warnings && value !== null && typeof value !== "undefined") {
        warnings.push(`${where}: 좌표 "${String(value)}" → 0 으로 보정`);
      }
      return 0;
    }
    const repaired = Math.max(0, Math.trunc(num));
    if (repaired !== num && warnings) {
      warnings.push(`${where}: 좌표 ${String(num)} → ${repaired} 로 보정`);
    }
    return repaired;
  }

  function toText(value, fallback = "") {
    if (typeof value === "string") {
      return value;
    }
    if (value === null || typeof value === "undefined") {
      return fallback;
    }
    return String(value);
  }

  function normalizeEffects(value, warnings, where) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const effects = {};
    EFFECT_KEYS.forEach((key) => {
      effects[key] = 0;
    });
    Object.keys(source).forEach((key) => {
      if (!EFFECT_KEYS.includes(key)) {
        // 게임 normalizeEffects 와 동일 — 알 수 없는 키는 버리되 흔적을 남긴다.
        if (warnings) {
          warnings.push(`${where || "effects"}: 알 수 없는 효과 키 "${key}" 무시`);
        }
        return;
      }
      effects[key] = toRoundedInteger(source[key], 0);
    });
    return effects;
  }

  // 게임 normalizeBuffOps 와 동일한 보정 — 선택지/전투 승리의 effects 밖 형제 필드.
  // grant: stacks = 반올림 후 1 이상(기본 1). remove: stacks null = 전부 해제, n = n스택 해제.
  function normalizeBuffOps(value, warnings, where) {
    if (!Array.isArray(value)) {
      if (value !== null && typeof value !== "undefined" && warnings) {
        warnings.push(`${where || "buffs"}: buffs 는 배열이어야 합니다 — 무시`);
      }
      return [];
    }
    const out = [];
    value.forEach((entry, index) => {
      const source = entry && typeof entry === "object" && !Array.isArray(entry) ? entry : {};
      const op = BUFF_OP_TYPES.includes(source.op) ? source.op : null;
      const id = typeof source.id === "string" && source.id ? source.id : null;
      if (!op || !id) {
        // 게임과 동일 — 잘못된 항목은 버리되 흔적을 남긴다.
        if (warnings) {
          warnings.push(`${where || "buffs"}.buffs[${index}]: op/id 가 올바르지 않습니다 — 항목 무시`);
        }
        return;
      }
      let stacks;
      if (op === "grant") {
        const num = Number(source.stacks);
        stacks = Number.isFinite(num) ? Math.max(1, Math.round(num)) : 1;
      } else if (source.stacks === null || typeof source.stacks === "undefined") {
        stacks = null;
      } else {
        const num = Number(source.stacks);
        stacks = Number.isFinite(num) ? Math.max(1, Math.round(num)) : null;
      }
      out.push({ op, id, stacks });
    });
    return out;
  }

  function normalizeChoice(value, warnings, where) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return {
      text: toText(source.text),
      effects: normalizeEffects(source.effects, warnings, where),
      buffs: normalizeBuffOps(source.buffs, warnings, where),
      result: toText(source.result)
    };
  }

  function normalizeScene(value, warnings, where) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return {
      lines: Array.isArray(source.lines) ? source.lines.map((line) => toText(line)) : [],
      choices: Array.isArray(source.choices)
        ? source.choices.map((choice, index) => normalizeChoice(choice, warnings, where ? `${where}.choices[${index}]` : undefined))
        : []
    };
  }

  function normalizeAction(value, index, slotCount, warnings, where) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const type = source.type === "combat" ? "combat" : "scene";
    const action = {
      id: toText(source.id) || `action-${index + 1}`,
      label: toText(source.label),
      type
    };
    const ctx = where || `행동 "${action.id}"`;
    if (type === "combat") {
      const win = source.win && typeof source.win === "object" ? source.win : {};
      action.win = {
        effects: normalizeEffects(win.effects, warnings, `${ctx}.win`),
        buffs: normalizeBuffOps(win.buffs, warnings, `${ctx}.win`),
        result: toText(win.result)
      };
    } else {
      action.scene = normalizeScene(source.scene, warnings, `${ctx}.scene`);
      if (source.sceneBySlot && typeof source.sceneBySlot === "object" && !Array.isArray(source.sceneBySlot)) {
        const count = Number.isInteger(slotCount) && slotCount > 0 ? slotCount : DEFAULT_SLOTS.length;
        const bySlot = {};
        Object.keys(source.sceneBySlot).forEach((key) => {
          // 게임 normalizeAction 과 동일 — 정수 키만, 슬롯 범위 밖·소수 키는 재해석 없이 버린다.
          const idx = Number(key);
          if (!Number.isInteger(idx) || idx < 0 || idx >= count) {
            if (warnings) {
              warnings.push(`${ctx}.sceneBySlot: 잘못된 슬롯 키 "${key}" 무시`);
            }
            return;
          }
          bySlot[String(idx)] = normalizeScene(source.sceneBySlot[key], warnings, `${ctx}.sceneBySlot[${key}]`);
        });
        if (Object.keys(bySlot).length > 0) {
          action.sceneBySlot = bySlot;
        }
      }
    }
    return action;
  }

  function normalizeSchedule(value, slotCount) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const schedule = {};
    for (let index = 0; index < slotCount; index += 1) {
      const key = String(index);
      const entry = source[key];
      if (typeof entry === "string" && entry.length > 0) {
        schedule[key] = entry;
      } else {
        schedule[key] = null;
      }
    }
    return schedule;
  }

  function normalizeRoom(value, index, slotCount, warnings) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const id = toText(source.id) || `room-${index + 1}`;
    const x = repairCoordinate(source.x, warnings, `방 "${id}".x`);
    const y = repairCoordinate(source.y, warnings, `방 "${id}".y`);
    // 게임 normalizeWorld 와 동일 — kind 기본 safe, 클래스-불가 문자열은 safe 로 보정. icon 은 문자열|null.
    let kind = typeof source.kind === "string" && source.kind ? source.kind : "safe";
    if (!KIND_PATTERN.test(kind)) {
      if (warnings) {
        warnings.push(`방 "${id}": 잘못된 kind "${kind}" → safe 로 보정`);
      }
      kind = "safe";
    }
    return {
      id,
      x,
      y,
      name: toText(source.name),
      code: toText(source.code),
      kind,
      icon: typeof source.icon === "string" && source.icon ? source.icon : null,
      desc: toText(source.desc),
      // 게임 normalizeWorld 와 동일 — 도착 연출 대사(선택), 빈/비문자 줄 제거.
      arrival: Array.isArray(source.arrival)
        ? source.arrival.filter((line) => typeof line === "string" && line.length > 0)
        : [],
      actions: Array.isArray(source.actions)
        ? source.actions.map((action, actionIndex) => normalizeAction(
          action, actionIndex, slotCount, warnings, `방 "${id}".actions[${actionIndex}]`
        ))
        : []
    };
  }

  function normalizeNpc(value, index, slotCount, warnings) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const id = toText(source.id) || `npc-${index + 1}`;
    return {
      id,
      name: toText(source.name),
      desc: toText(source.desc),
      schedule: normalizeSchedule(source.schedule, slotCount),
      actions: Array.isArray(source.actions)
        ? source.actions.map((action, actionIndex) => normalizeAction(
          action, actionIndex, slotCount, warnings, `NPC "${id}".actions[${actionIndex}]`
        ))
        : []
    };
  }

  function normalizeMeta(value, warnings) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    // 게임 normalizeWorld 와 동일 — 슬롯 수는 유지하고 빈/비문자 이름만 "?" 로 보정.
    // (필터로 슬롯을 지우면 스케줄·sceneBySlot 키가 통째로 밀린다.)
    const slots = Array.isArray(source.slots) && source.slots.length > 0
      ? source.slots.map((slot, slotIndex) => {
        if (typeof slot === "string" && slot.length > 0) {
          return slot;
        }
        if (warnings) {
          warnings.push(`meta.slots[${slotIndex}]: 빈 슬롯 이름 → "?" 로 보정`);
        }
        return "?";
      })
      : DEFAULT_SLOTS.slice();
    return {
      startRoomId: toText(source.startRoomId),
      startSlot: toRoundedInteger(source.startSlot, 0),
      slots
    };
  }

  function normalizeDoc(value, warnings) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const meta = normalizeMeta(source.meta, warnings);
    const slotCount = meta.slots.length;
    return {
      version: 1,
      meta,
      rooms: Array.isArray(source.rooms)
        ? source.rooms.map((room, index) => normalizeRoom(room, index, slotCount, warnings))
        : [],
      npcs: Array.isArray(source.npcs)
        ? source.npcs.map((npc, index) => normalizeNpc(npc, index, slotCount, warnings))
        : []
    };
  }

  /* ── 직렬화: 키 순서 고정 + rooms (y,x) 정렬 ───────────────────────── */

  function orderedEffects(effects) {
    const normalized = normalizeEffects(effects);
    const out = {};
    EFFECT_KEYS.forEach((key) => {
      out[key] = normalized[key];
    });
    return out;
  }

  function orderedBuffOp(op) {
    // stacks 는 항상 명시 — remove 의 null(전부 해제)이 "생략"과 구분되도록.
    return { op: op.op, id: op.id, stacks: op.stacks };
  }

  function orderedScene(scene) {
    const normalized = normalizeScene(scene);
    return {
      lines: normalized.lines.slice(),
      choices: normalized.choices.map((choice) => {
        const out = {
          text: choice.text,
          effects: orderedEffects(choice.effects)
        };
        if (choice.buffs.length > 0) {
          out.buffs = choice.buffs.map(orderedBuffOp); // 비었으면 생략 — 기존 문서 직렬화 안정
        }
        out.result = choice.result;
        return out;
      })
    };
  }

  function orderedAction(action) {
    const out = {
      id: action.id,
      label: action.label,
      type: action.type
    };
    if (action.type === "combat") {
      const win = action.win && typeof action.win === "object" ? action.win : {};
      out.win = { effects: orderedEffects(win.effects) };
      const winBuffs = normalizeBuffOps(win.buffs);
      if (winBuffs.length > 0) {
        out.win.buffs = winBuffs.map(orderedBuffOp); // 비었으면 생략 — 기존 문서 직렬화 안정
      }
      out.win.result = toText(win.result);
      return out;
    }
    out.scene = orderedScene(action.scene);
    if (action.sceneBySlot && typeof action.sceneBySlot === "object") {
      const keys = Object.keys(action.sceneBySlot).sort((a, b) => Number(a) - Number(b));
      if (keys.length > 0) {
        out.sceneBySlot = {};
        keys.forEach((key) => {
          out.sceneBySlot[key] = orderedScene(action.sceneBySlot[key]);
        });
      }
    }
    return out;
  }

  function serializeDoc(doc) {
    const normalized = normalizeDoc(doc);
    const rooms = normalized.rooms.slice().sort((a, b) => (a.y - b.y) || (a.x - b.x));
    const out = {
      version: 1,
      meta: {
        startRoomId: normalized.meta.startRoomId,
        startSlot: normalized.meta.startSlot,
        slots: normalized.meta.slots.slice()
      },
      rooms: rooms.map((room) => {
        const entry = {
          id: room.id,
          x: room.x,
          y: room.y,
          name: room.name,
          code: room.code,
          kind: room.kind
        };
        if (room.icon) {
          entry.icon = room.icon;
        }
        entry.desc = room.desc;
        if (room.arrival && room.arrival.length > 0) {
          entry.arrival = room.arrival.slice(); // 비었으면 생략 — 기존 문서 직렬화 안정
        }
        entry.actions = room.actions.map(orderedAction);
        return entry;
      }),
      npcs: normalized.npcs.map((npc) => {
        const schedule = {};
        Object.keys(npc.schedule)
          .sort((a, b) => Number(a) - Number(b))
          .forEach((key) => {
            schedule[key] = npc.schedule[key];
          });
        return {
          id: npc.id,
          name: npc.name,
          desc: npc.desc,
          schedule,
          actions: npc.actions.map(orderedAction)
        };
      })
    };
    return JSON.stringify(out, null, 2);
  }

  /* ── 격자 기하 ─────────────────────────────────────────────────────── */

  function isAdjacent(a, b) {
    if (!a || !b) {
      return false;
    }
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
  }

  function computeGridBounds(rooms) {
    const list = Array.isArray(rooms) ? rooms : [];
    let maxX = -1;
    let maxY = -1;
    list.forEach((room) => {
      if (!room || typeof room !== "object") {
        return;
      }
      const x = toInteger(room.x, 0);
      const y = toInteger(room.y, 0);
      if (x > maxX) {
        maxX = x;
      }
      if (y > maxY) {
        maxY = y;
      }
    });
    return {
      cols: Math.max(2, maxX + 1) + 1,
      rows: Math.max(2, maxY + 1) + 1
    };
  }

  function reachableRoomIds(doc) {
    const source = doc && typeof doc === "object" ? doc : {};
    const rooms = Array.isArray(source.rooms) ? source.rooms.filter((room) => room && typeof room === "object") : [];
    const startId = source.meta && typeof source.meta.startRoomId === "string" ? source.meta.startRoomId : "";
    const byId = new Map();
    rooms.forEach((room) => {
      if (typeof room.id === "string" && room.id && !byId.has(room.id)) {
        byId.set(room.id, room);
      }
    });
    if (!startId || !byId.has(startId)) {
      return [];
    }
    const visited = new Set([startId]);
    const queue = [byId.get(startId)];
    while (queue.length > 0) {
      const current = queue.shift();
      rooms.forEach((room) => {
        if (!visited.has(room.id) && isAdjacent(current, room)) {
          visited.add(room.id);
          queue.push(room);
        }
      });
    }
    return Array.from(visited);
  }

  /* ── 검증 ─────────────────────────────────────────────────────────── */

  function makeIssue(severity, rule, kind, id, path, message) {
    return { severity, rule, ref: { kind, id, path }, message };
  }

  // 선택지/전투 승리의 buffs op 목록 검증. knownBuffIds(Set)가 없으면
  // 카탈로그 대조(깨진 버프 참조)만 건너뛴다 — 나머지 검사는 항상 수행.
  function validateBuffOps(issues, kind, entityId, buffs, buffsPath, label, knownBuffIds) {
    if (!Array.isArray(buffs)) {
      return;
    }
    const grantedIds = new Set();
    buffs.forEach((op, opIndex) => {
      if (!op || typeof op !== "object") {
        return;
      }
      const opPath = `${buffsPath}.${opIndex}`;
      const id = toText(op.id).trim();
      if (!id) {
        // 게임은 id 없는 항목을 조용히 버린다 — 에디터에선 저장 전에 고치도록 오류로 표시.
        issues.push(makeIssue(
          "error", "버프 참조 누락", kind, entityId, opPath,
          `${label}: ${opIndex + 1}번째 버프 항목의 id가 비어 있습니다. (게임은 항목 무시)`
        ));
        return;
      }
      if (knownBuffIds && !knownBuffIds.has(id)) {
        issues.push(makeIssue(
          "error", "깨진 버프 참조", kind, entityId, opPath,
          `${label}: 버프 "${id}"가 버프 목록에 존재하지 않습니다.`
        ));
      }
      if (op.op === "grant") {
        if (grantedIds.has(id)) {
          issues.push(makeIssue(
            "warning", "중복 버프 부여", kind, entityId, opPath,
            `${label}: 버프 "${id}" 부여(grant)가 중복됩니다.`
          ));
        } else {
          grantedIds.add(id);
        }
      }
    });
  }

  function validateSceneShape(issues, kind, entityId, actionLabel, scene, scenePath, knownBuffIds) {
    if (!scene || typeof scene !== "object" || !Array.isArray(scene.lines) || !Array.isArray(scene.choices)) {
      issues.push(makeIssue(
        "error", "장면 데이터 누락", kind, entityId, scenePath,
        `행동 "${actionLabel || "?"}": scene.lines / scene.choices 배열이 필요합니다.`
      ));
      return;
    }
    if (scene.lines.length === 0) {
      issues.push(makeIssue(
        "warning", "빈 장면 대사", kind, entityId, `${scenePath}.lines`,
        `행동 "${actionLabel}": 장면 대사(lines)가 비어 있습니다.`
      ));
    }
    if (scene.choices.length === 0) {
      issues.push(makeIssue(
        "warning", "빈 장면 선택지", kind, entityId, `${scenePath}.choices`,
        `행동 "${actionLabel}": 선택지(choices)가 비어 있습니다.`
      ));
    }
    scene.choices.forEach((choice, choiceIndex) => {
      const text = choice && typeof choice === "object" ? choice.text : "";
      if (!toText(text).trim()) {
        issues.push(makeIssue(
          "warning", "빈 선택지 텍스트", kind, entityId, `${scenePath}.choices.${choiceIndex}.text`,
          `행동 "${actionLabel}" 선택지 ${choiceIndex + 1}: text가 비어 있습니다.`
        ));
      }
      validateBuffOps(
        issues, kind, entityId,
        choice && typeof choice === "object" ? choice.buffs : null,
        `${scenePath}.choices.${choiceIndex}.buffs`,
        `행동 "${actionLabel}" 선택지 ${choiceIndex + 1}`,
        knownBuffIds
      );
    });
  }

  function validateActions(issues, kind, entityId, actions, slotCount, knownBuffIds) {
    const actionIds = new Set();
    actions.forEach((action, actionIndex) => {
      if (!action || typeof action !== "object") {
        return;
      }
      const actionPath = `actions.${toText(action.id) || actionIndex}`;
      const actionId = toText(action.id);
      if (!actionId.trim()) {
        issues.push(makeIssue(
          "error", "빈 행동 id", kind, entityId, actionPath,
          `${entityId}: ${actionIndex + 1}번째 행동의 id가 비어 있습니다.`
        ));
      } else if (actionIds.has(actionId)) {
        issues.push(makeIssue(
          "error", "중복 행동 id", kind, entityId, actionPath,
          `${entityId}: 행동 id "${actionId}"가 중복됩니다.`
        ));
      } else {
        actionIds.add(actionId);
      }
      if (!toText(action.label).trim()) {
        issues.push(makeIssue(
          "warning", "빈 행동 라벨", kind, entityId, `${actionPath}.label`,
          `${entityId}: 행동 "${actionId || actionIndex + 1}"의 라벨이 비어 있습니다.`
        ));
      }
      if (!ACTION_TYPES.includes(action.type)) {
        issues.push(makeIssue(
          "error", "행동 타입 오류", kind, entityId, `${actionPath}.type`,
          `${entityId}: 행동 "${actionId || "?"}"의 type "${toText(action.type) || "(없음)"}"은 scene|combat 이어야 합니다.`
        ));
        return;
      }
      if (action.type === "combat") {
        if (!action.win || typeof action.win !== "object") {
          issues.push(makeIssue(
            "error", "전투 데이터 누락", kind, entityId, `${actionPath}.win`,
            `${entityId}: 전투 행동 "${actionId || "?"}"에 win 데이터가 없습니다.`
          ));
        } else {
          validateBuffOps(
            issues, kind, entityId, action.win.buffs, `${actionPath}.win.buffs`,
            `${entityId}: 전투 행동 "${actionId || "?"}" 승리(win)`, knownBuffIds
          );
        }
        return;
      }
      validateSceneShape(issues, kind, entityId, action.id, action.scene, `${actionPath}.scene`, knownBuffIds);
      if (action.sceneBySlot && typeof action.sceneBySlot === "object") {
        Object.keys(action.sceneBySlot).forEach((slotKey) => {
          const slotIndex = Number(slotKey);
          if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= slotCount) {
            issues.push(makeIssue(
              "warning", "슬롯 범위 밖 장면", kind, entityId, `${actionPath}.sceneBySlot.${slotKey}`,
              `${entityId}: 행동 "${actionId}"의 sceneBySlot 키 "${slotKey}"가 슬롯 범위(0..${slotCount - 1}) 밖입니다.`
            ));
            return;
          }
          // 시간대 override 장면도 기본 장면과 같은 형태 검사를 받는다.
          validateSceneShape(
            issues, kind, entityId, `${action.id} (슬롯 ${slotKey})`,
            action.sceneBySlot[slotKey], `${actionPath}.sceneBySlot.${slotKey}`, knownBuffIds
          );
        });
      }
    });
  }

  function validateLocationDoc(doc, options = {}) {
    const issues = [];
    const source = doc && typeof doc === "object" ? doc : {};
    // knownBuffIds(Set)가 오면 버프 id 를 카탈로그와 대조한다. 없으면(카탈로그
    // 미로드 등) 깨진 버프 참조 검사만 건너뛴다 — 1인자 호출은 그대로 동작.
    const knownBuffIds = options && options.knownBuffIds && typeof options.knownBuffIds.has === "function"
      ? options.knownBuffIds
      : null;
    const meta = source.meta && typeof source.meta === "object" ? source.meta : {};
    const slots = Array.isArray(meta.slots) && meta.slots.length > 0 ? meta.slots : DEFAULT_SLOTS;
    const slotCount = slots.length;
    const rooms = Array.isArray(source.rooms) ? source.rooms.filter((room) => room && typeof room === "object") : [];
    const npcs = Array.isArray(source.npcs) ? source.npcs.filter((npc) => npc && typeof npc === "object") : [];

    const roomIds = new Set();
    const codeOwners = new Map();
    const cellOwners = new Map();

    rooms.forEach((room, roomIndex) => {
      const roomId = toText(room.id);
      if (!roomId.trim()) {
        issues.push(makeIssue(
          "error", "빈 방 id", "room", roomId, "id",
          `${roomIndex + 1}번째 방의 id가 비어 있습니다.`
        ));
      } else if (roomIds.has(roomId)) {
        issues.push(makeIssue(
          "error", "중복 방 id", "room", roomId, "id",
          `방 id "${roomId}"가 중복됩니다.`
        ));
      } else {
        roomIds.add(roomId);
      }

      const x = room.x;
      const y = room.y;
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) {
        issues.push(makeIssue(
          "error", "좌표 오류", "room", roomId, "x",
          `방 "${roomId}": 좌표 (${String(x)}, ${String(y)})는 0 이상의 정수여야 합니다.`
        ));
      } else {
        const cellKey = `${x},${y}`;
        if (cellOwners.has(cellKey)) {
          issues.push(makeIssue(
            "error", "좌표 겹침", "room", roomId, "x",
            `방 "${roomId}"와 "${cellOwners.get(cellKey)}"가 같은 칸 (${x}, ${y})에 있습니다.`
          ));
        } else {
          cellOwners.set(cellKey, roomId);
        }
      }

      if (typeof room.kind !== "undefined" && room.kind !== null && room.kind !== "") {
        if (typeof room.kind !== "string" || !KIND_PATTERN.test(room.kind)) {
          // 게임은 이 값을 safe 로 보정한다 — 에디터에선 저장 전에 고치도록 오류로 표시.
          issues.push(makeIssue(
            "error", "잘못된 kind", "room", roomId, "kind",
            `방 "${roomId}": kind "${toText(room.kind)}"는 영문자로 시작하는 클래스-안전 문자열이어야 합니다. (게임은 safe 로 보정)`
          ));
        }
      }

      if (!toText(room.name).trim()) {
        issues.push(makeIssue(
          "warning", "빈 방 이름", "room", roomId, "name",
          `방 "${roomId}": 이름이 비어 있습니다.`
        ));
      }
      const code = toText(room.code).trim();
      if (!code) {
        issues.push(makeIssue(
          "warning", "빈 방 코드", "room", roomId, "code",
          `방 "${roomId}": 코드가 비어 있습니다.`
        ));
      } else if (codeOwners.has(code)) {
        issues.push(makeIssue(
          "warning", "중복 방 코드", "room", roomId, "code",
          `방 "${roomId}": 코드 "${code}"가 "${codeOwners.get(code)}"와 중복됩니다.`
        ));
      } else {
        codeOwners.set(code, roomId);
      }

      const actions = Array.isArray(room.actions) ? room.actions : [];
      if (actions.length === 0) {
        issues.push(makeIssue(
          "warning", "행동 없음", "room", roomId, "actions",
          `방 "${roomId}": 행동이 하나도 없습니다.`
        ));
      }
      validateActions(issues, "room", roomId, actions, slotCount, knownBuffIds);
    });

    const npcIds = new Set();
    npcs.forEach((npc, npcIndex) => {
      const npcId = toText(npc.id);
      if (!npcId.trim()) {
        issues.push(makeIssue(
          "error", "빈 NPC id", "npc", npcId, "id",
          `${npcIndex + 1}번째 NPC의 id가 비어 있습니다.`
        ));
      } else if (npcIds.has(npcId)) {
        issues.push(makeIssue(
          "error", "중복 NPC id", "npc", npcId, "id",
          `NPC id "${npcId}"가 중복됩니다.`
        ));
      } else {
        npcIds.add(npcId);
        if (roomIds.has(npcId)) {
          issues.push(makeIssue(
            "error", "방·NPC id 충돌", "npc", npcId, "id",
            `NPC id "${npcId}"가 방 id와 충돌합니다.`
          ));
        }
      }

      const schedule = npc.schedule && typeof npc.schedule === "object" ? npc.schedule : {};
      let presentSomewhere = false;
      for (let slotIndex = 0; slotIndex < slotCount; slotIndex += 1) {
        const key = String(slotIndex);
        const entry = schedule[key];
        if (entry === null || typeof entry === "undefined") {
          continue;
        }
        presentSomewhere = true;
        if (typeof entry !== "string" || !roomIds.has(entry)) {
          issues.push(makeIssue(
            "error", "깨진 스케줄 참조", "npc", npcId, `schedule.${key}`,
            `NPC "${npcId}": 슬롯 ${key}(${toText(slots[slotIndex])})의 방 "${toText(entry)}"이 존재하지 않습니다.`
          ));
        }
      }
      if (!presentSomewhere) {
        issues.push(makeIssue(
          "warning", "전 시간대 부재", "npc", npcId, "schedule",
          `NPC "${npcId}": 모든 시간대에서 부재(null)입니다.`
        ));
      }

      validateActions(issues, "npc", npcId, Array.isArray(npc.actions) ? npc.actions : [], slotCount, knownBuffIds);
    });

    const startRoomId = toText(meta.startRoomId);
    if (!startRoomId.trim()) {
      issues.push(makeIssue(
        "error", "시작 방 없음", "meta", "meta", "startRoomId",
        "meta.startRoomId가 비어 있습니다."
      ));
    } else if (!roomIds.has(startRoomId)) {
      issues.push(makeIssue(
        "error", "시작 방 없음", "meta", "meta", "startRoomId",
        `meta.startRoomId "${startRoomId}"에 해당하는 방이 없습니다.`
      ));
    } else {
      const reachable = new Set(reachableRoomIds(source));
      rooms.forEach((room) => {
        const roomId = toText(room.id);
        if (roomId && roomIds.has(roomId) && !reachable.has(roomId)) {
          issues.push(makeIssue(
            "warning", "도달 불가", "room", roomId, "x",
            `방 "${roomId}": 시작 방 "${startRoomId}"에서 인접 이동으로 도달할 수 없습니다.`
          ));
        }
      });
    }

    const startSlot = meta.startSlot;
    if (!Number.isInteger(startSlot) || startSlot < 0 || startSlot >= slotCount) {
      issues.push(makeIssue(
        "error", "시작 슬롯 범위", "meta", "meta", "startSlot",
        `meta.startSlot ${String(startSlot)}은 0..${slotCount - 1} 범위여야 합니다.`
      ));
    }

    if (Array.isArray(meta.slots)) {
      meta.slots.forEach((slot, slotIndex) => {
        if (typeof slot !== "string" || slot.trim().length === 0) {
          issues.push(makeIssue(
            "warning", "빈 슬롯 이름", "meta", "meta", `slots.${slotIndex}`,
            `슬롯 ${slotIndex}의 이름이 비어 있습니다. 내보내면 "?"로 저장됩니다.`
          ));
        }
      });
    }

    return issues;
  }

  /* ── 삭제 영향 / id 변경 / 시드 문서 ────────────────────────────────── */

  function deleteRoomImpact(doc, roomId) {
    const source = doc && typeof doc === "object" ? doc : {};
    const rooms = Array.isArray(source.rooms) ? source.rooms : [];
    const npcs = Array.isArray(source.npcs) ? source.npcs : [];
    const scheduleRefs = [];
    npcs.forEach((npc) => {
      if (!npc || typeof npc !== "object") {
        return;
      }
      const schedule = npc.schedule && typeof npc.schedule === "object" ? npc.schedule : {};
      const slots = Object.keys(schedule)
        .filter((key) => schedule[key] === roomId)
        .map((key) => Number(key))
        .filter((index) => Number.isInteger(index))
        .sort((a, b) => a - b);
      if (slots.length > 0) {
        scheduleRefs.push({ npcId: toText(npc.id), slots });
      }
    });

    const isStart = Boolean(source.meta && source.meta.startRoomId === roomId);
    // 시작 방 삭제 시엔 startRoomId 가 비워질 뿐이라 "전부 도달 불가"는 허위 경고다 —
    // isStart 플래그가 이미 경고하므로 고아 목록은 비운다.
    let orphanedRoomIds = [];
    if (!isStart) {
      const before = new Set(reachableRoomIds(source));
      const simulated = {
        meta: source.meta,
        rooms: rooms.filter((room) => !room || room.id !== roomId)
      };
      const after = new Set(reachableRoomIds(simulated));
      orphanedRoomIds = Array.from(before).filter((id) => id !== roomId && !after.has(id));
    }

    return {
      scheduleRefs,
      orphanedRoomIds,
      isStart
    };
  }

  function renameRoomIdInDoc(doc, oldId, newId) {
    const source = doc && typeof doc === "object" ? doc : null;
    if (!source) {
      return false;
    }
    const trimmed = toText(newId).trim();
    if (!trimmed || trimmed === oldId) {
      return false;
    }
    const rooms = Array.isArray(source.rooms) ? source.rooms : [];
    const npcs = Array.isArray(source.npcs) ? source.npcs : [];
    const target = rooms.find((room) => room && room.id === oldId);
    if (!target) {
      return false;
    }
    const collision = rooms.some((room) => room && room !== target && room.id === trimmed)
      || npcs.some((npc) => npc && npc.id === trimmed);
    if (collision) {
      return false;
    }
    target.id = trimmed;
    npcs.forEach((npc) => {
      if (!npc || typeof npc !== "object") {
        return;
      }
      const schedule = npc.schedule && typeof npc.schedule === "object" ? npc.schedule : {};
      Object.keys(schedule).forEach((key) => {
        if (schedule[key] === oldId) {
          schedule[key] = trimmed;
        }
      });
    });
    if (source.meta && source.meta.startRoomId === oldId) {
      source.meta.startRoomId = trimmed;
    }
    return true;
  }

  function createSeedDoc() {
    return normalizeDoc({
      version: 1,
      meta: { startRoomId: "start", startSlot: 0, slots: DEFAULT_SLOTS.slice() },
      rooms: [
        {
          id: "start",
          x: 0,
          y: 1,
          name: "회수 지점",
          code: "HOME",
          desc: "회수 신호가 시작되는 원점. 여기서 하루가 시작된다.",
          actions: [
            {
              id: "a1",
              label: "주변 살피기",
              type: "scene",
              scene: {
                lines: ["차가운 공기 속에서 회수 신호가 약하게 깜빡인다."],
                choices: [
                  {
                    text: "신호 좌표를 기록한다",
                    effects: { hp: 0, mind: 0, parts: 0, power: 0, clue: 1 },
                    result: "좌표가 기록됐다. 단서가 하나 늘었다."
                  }
                ]
              }
            }
          ]
        },
        {
          id: "safe",
          x: 1,
          y: 1,
          name: "창고",
          code: "STOR",
          desc: "무너진 선반 사이에 쓸 만한 부품이 남아 있다.",
          actions: [
            {
              id: "a1",
              label: "선반 뒤지기",
              type: "scene",
              scene: {
                lines: ["먼지 쌓인 선반 아래에서 금속이 부딪히는 소리가 난다."],
                choices: [
                  {
                    text: "손을 넣어 꺼낸다",
                    effects: { hp: 0, mind: -5, parts: 2, power: 0, clue: 0 },
                    result: "부품 2개를 얻었지만 어둠 속의 감촉이 오래 남는다."
                  }
                ]
              }
            }
          ]
        }
      ],
      npcs: [
        {
          id: "npc-keeper",
          name: "창고지기",
          desc: "창고에 머무는 낡은 관리 개체. 저녁이면 회수 지점 쪽으로 이동한다.",
          schedule: { "0": "safe", "1": "safe", "2": "start", "3": null },
          actions: [
            {
              id: "t1",
              label: "말 걸기",
              type: "scene",
              scene: {
                lines: ["창고지기가 렌즈를 느리게 돌리며 당신을 바라본다."],
                choices: [
                  {
                    text: "부품에 대해 묻는다",
                    effects: { hp: 0, mind: 0, parts: 0, power: 0, clue: 1 },
                    result: "선반 아래 칸을 가리키는 짧은 신호를 받았다."
                  }
                ]
              }
            }
          ]
        }
      ]
    });
  }

  /* ══════════════════ 2) 전역 API (node 테스트 사용) ══════════════════ */

  globalThis.SignalResidueWorldEditor = {
    WORLD_OVERRIDE_KEY,
    EDITOR_DRAFT_KEY,
    WORLD_URL,
    EFFECT_KEYS: EFFECT_KEYS.slice(),
    BUFF_OP_TYPES: BUFF_OP_TYPES.slice(),
    BUFFS_URL,
    BUFFS_OVERRIDE_KEY,
    deepClone,
    normalizeDoc,
    normalizeMeta,
    normalizeRoom,
    normalizeNpc,
    normalizeAction,
    normalizeScene,
    normalizeChoice,
    normalizeEffects,
    normalizeBuffOps,
    normalizeSchedule,
    serializeDoc,
    isAdjacent,
    computeGridBounds,
    reachableRoomIds,
    validateLocationDoc,
    deleteRoomImpact,
    renameRoomIdInDoc,
    createSeedDoc
  };

  if (typeof document === "undefined") {
    return;
  }

  /* ══════════════════════ 3) DOM 와이어링 ══════════════════════ */

  const els = {
    statusLabel: document.getElementById("statusLabel"),
    addNpcButton: document.getElementById("addNpcButton"),
    importFileInput: document.getElementById("importFileInput"),
    exportJsonButton: document.getElementById("exportJsonButton"),
    previewSaveButton: document.getElementById("previewSaveButton"),
    previewClearButton: document.getElementById("previewClearButton"),
    validationToggle: document.getElementById("validationToggle"),
    validationDropdown: document.getElementById("validationDropdown"),
    settingsButton: document.getElementById("settingsButton"),
    settingsPopover: document.getElementById("settingsPopover"),
    startSlotSelect: document.getElementById("startSlotSelect"),
    slotNameGrid: document.getElementById("slotNameGrid"),
    reloadFileButton: document.getElementById("reloadFileButton"),
    discardDraftButton: document.getElementById("discardDraftButton"),
    errorBadge: document.getElementById("errorBadge"),
    warningBadge: document.getElementById("warningBadge"),
    validationList: document.getElementById("validationList"),
    gridSection: document.getElementById("gridSection"),
    gridBoard: document.getElementById("gridBoard"),
    gridSizeLabel: document.getElementById("gridSizeLabel"),
    slotFilterIndicator: document.getElementById("slotFilterIndicator"),
    timelineBoard: document.getElementById("timelineBoard"),
    timelineCanvas: document.getElementById("timelineCanvas"),
    timelineConnectors: document.getElementById("timelineConnectors"),
    timelinePopover: document.getElementById("timelinePopover"),
    inspectorPanel: document.getElementById("inspectorPanel"),
    inspectorBreadcrumb: document.getElementById("inspectorBreadcrumb"),
    inspectorBody: document.getElementById("inspectorBody")
  };

  const state = {
    doc: normalizeDoc(null),
    selection: { kind: null, id: null },
    drill: { actionId: null, sceneSlot: null },
    slotFilter: 0,
    validationResults: [],
    loadWarnings: [],
    dirty: false,
    loadedFrom: "",
    statusMessage: "준비 중…",
    undoStack: []
  };

  let autosaveTimer = null;
  let suppressNextClick = false;
  let dragState = null;
  // 팝오버/드롭다운 상태는 undo 스냅샷(state.doc)에 끼지 않도록 모듈 전역 transient.
  let timelinePopover = null; // { npcId, slotKey } | null
  let openPanel = null; // "validation" | "settings" | null
  // 버프 카탈로그도 문서가 아니라 참조 자료 — state.doc 밖 모듈 전역 transient.
  let buffCatalog = { loaded: false, ids: [], names: new Map(), kinds: new Map() };

  /* ── DOM 쪽 공용 헬퍼 ──────────────────────────────────────────────── */

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function safeGetItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function safeSetItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function safeRemoveItem(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      /* 무시 */
    }
  }

  function roomById(id) {
    return state.doc.rooms.find((room) => room.id === id) || null;
  }

  function npcById(id) {
    return state.doc.npcs.find((npc) => npc.id === id) || null;
  }

  function roomAt(x, y) {
    // 좌표가 어쩌다 소수로 남아도 격자에서 보이고 고칠 수 있도록 정수로 잘라 비교한다.
    return state.doc.rooms.find((room) => toInteger(room.x, -1) === x && toInteger(room.y, -1) === y) || null;
  }

  function selectedEntity() {
    if (state.selection.kind === "room") {
      return roomById(state.selection.id);
    }
    if (state.selection.kind === "npc") {
      return npcById(state.selection.id);
    }
    return null;
  }

  function selectedAction() {
    const entity = selectedEntity();
    if (!entity || !state.drill.actionId) {
      return null;
    }
    return entity.actions.find((action) => action.id === state.drill.actionId) || null;
  }

  function allEntityIds() {
    const ids = new Set();
    state.doc.rooms.forEach((room) => ids.add(room.id));
    state.doc.npcs.forEach((npc) => ids.add(npc.id));
    return ids;
  }

  function nextRoomId() {
    const ids = allEntityIds();
    let index = 2;
    while (ids.has(`room-${index}`)) {
      index += 1;
    }
    return `room-${index}`;
  }

  function nextNpcId() {
    const ids = allEntityIds();
    let index = 1;
    while (ids.has(`npc-${index}`)) {
      index += 1;
    }
    return `npc-${index}`;
  }

  function nextActionId(entity, base = "a") {
    const ids = new Set(entity.actions.map((action) => action.id));
    let index = 1;
    while (ids.has(`${base}${index}`)) {
      index += 1;
    }
    return `${base}${index}`;
  }

  function issuesFor(kind, id) {
    return state.validationResults.filter((issue) => issue.ref.kind === kind && issue.ref.id === id);
  }

  function worstSeverity(issues) {
    if (issues.some((issue) => issue.severity === "error")) {
      return "error";
    }
    if (issues.length > 0) {
      return "warning";
    }
    return null;
  }

  function errorCount() {
    return state.validationResults.filter((issue) => issue.severity === "error").length;
  }

  function warningCount() {
    return state.validationResults.filter((issue) => issue.severity === "warning").length;
  }

  /* ── 상태 변경 파이프라인 (mutate / undo / autosave) ───────────────── */

  function pushUndo() {
    const snapshot = JSON.stringify(state.doc);
    if (state.undoStack[state.undoStack.length - 1] === snapshot) {
      return;
    }
    state.undoStack.push(snapshot);
    while (state.undoStack.length > UNDO_CAP) {
      state.undoStack.shift();
    }
  }

  function cancelAutosave() {
    if (autosaveTimer) {
      window.clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
  }

  function scheduleAutosave() {
    cancelAutosave();
    autosaveTimer = window.setTimeout(() => {
      autosaveTimer = null;
      safeSetItem(EDITOR_DRAFT_KEY, JSON.stringify({
        savedAt: new Date().toISOString(),
        doc: state.doc
      }));
    }, 800);
  }

  function runValidation() {
    state.validationResults = validateLocationDoc(state.doc, {
      // 카탈로그를 아직 못 읽었으면 깨진 버프 참조 검사는 건너뛴다 (허위 오류 방지).
      knownBuffIds: buffCatalog.loaded ? new Set(buffCatalog.ids) : undefined
    });
  }

  function commitMutation(options = {}) {
    state.dirty = true;
    scheduleAutosave();
    runValidation();
    renderAll(options);
  }

  function mutate(label, fn, options = {}) {
    if (options.structural) {
      pushUndo();
    }
    fn(state.doc);
    void label;
    commitMutation(options);
  }

  function undo() {
    const snapshot = state.undoStack.pop();
    if (!snapshot) {
      setStatus("되돌릴 항목이 없습니다");
      return;
    }
    state.doc = normalizeDoc(JSON.parse(snapshot));
    if (state.selection.kind && !selectedEntity()) {
      state.selection = { kind: null, id: null };
      state.drill = { actionId: null, sceneSlot: null };
    }
    if (state.drill.actionId && !selectedAction()) {
      state.drill = { actionId: null, sceneSlot: null };
    }
    state.dirty = true;
    scheduleAutosave();
    runValidation();
    renderAll();
    setStatus("되돌렸습니다");
  }

  function setStatus(message) {
    state.statusMessage = message;
    renderStatus();
  }

  function renderStatus() {
    els.statusLabel.textContent = state.statusMessage + (state.dirty ? " ●" : "");
    els.statusLabel.classList.toggle("is-dirty", state.dirty);
  }

  /* ── 렌더링 ─────────────────────────────────────────────────────────── */

  function renderAll(options = {}) {
    renderStatus();
    if (options.skipDocSettings !== true) {
      renderSettingsPopover();
    }
    renderValidation();
    renderGrid();
    renderTimeline();
    if (options.skipInspector !== true) {
      renderInspector();
    }
  }

  function roomOptionHtml(currentValue, allowNull, nullLabel) {
    const options = [];
    const selectedAttr = (value) => (value === currentValue ? " selected" : "");
    if (allowNull) {
      options.push(`<option value=""${currentValue === "" || currentValue === null ? " selected" : ""}>${escapeHtml(nullLabel)}</option>`);
    }
    const known = state.doc.rooms.some((room) => room.id === currentValue);
    if (currentValue && !known) {
      options.push(`<option value="${escapeHtml(currentValue)}" selected>깨진 참조: ${escapeHtml(currentValue)}</option>`);
    }
    state.doc.rooms.forEach((room) => {
      options.push(`<option value="${escapeHtml(room.id)}"${selectedAttr(room.id)}>${escapeHtml(room.id)} · ${escapeHtml(room.name || "(이름 없음)")}</option>`);
    });
    return options.join("");
  }

  function renderSettingsPopover() {
    els.startSlotSelect.innerHTML = state.doc.meta.slots.map((slot, index) => (
      `<option value="${index}"${state.doc.meta.startSlot === index ? " selected" : ""}>${index} · ${escapeHtml(slot)}</option>`
    )).join("");
    els.slotNameGrid.innerHTML = state.doc.meta.slots.map((slot, index) => (
      `<label><span>슬롯 ${index}</span><input type="text" data-slot-name-index="${index}" value="${escapeHtml(slot)}"></label>`
    )).join("");
  }

  function renderValidation() {
    els.errorBadge.textContent = `오류 ${errorCount()}`;
    els.warningBadge.textContent = `경고 ${warningCount() + state.loadWarnings.length}`;
    // 불러오기(import/fetch) 시 정규화가 보정·폐기한 내용 — 게임의 errors 배열에 대응.
    const loadNotesHtml = state.loadWarnings.map((message) => `
      <div class="validation-item is-warning">
        <strong>[보정] 불러오기 정규화</strong>
        <span>${escapeHtml(message)}</span>
      </div>
    `).join("");
    if (state.validationResults.length === 0) {
      els.validationList.innerHTML = loadNotesHtml
        || `<p class="validation-empty">문제 없음 — 문서가 계약을 만족합니다.</p>`;
      return;
    }
    els.validationList.innerHTML = loadNotesHtml + state.validationResults.map((issue) => `
      <button type="button" class="validation-item is-${issue.severity}"
        data-ref-kind="${escapeHtml(issue.ref.kind)}"
        data-ref-id="${escapeHtml(issue.ref.id)}"
        data-ref-path="${escapeHtml(issue.ref.path)}">
        <strong>[${issue.severity === "error" ? "오류" : "경고"}] ${escapeHtml(issue.rule)}</strong>
        <span>${escapeHtml(issue.message)}</span>
      </button>
    `).join("");
  }

  function clampSlotFilter() {
    // undo/import 로 슬롯 수가 줄어도 필터가 범위 밖을 가리키지 않게 방어.
    if (!Number.isInteger(state.slotFilter)
      || state.slotFilter < 0
      || state.slotFilter >= state.doc.meta.slots.length) {
      state.slotFilter = 0;
    }
  }

  function renderGrid() {
    clampSlotFilter();
    const bounds = computeGridBounds(state.doc.rooms);
    els.gridSizeLabel.textContent = `${bounds.cols}×${bounds.rows}`;
    els.slotFilterIndicator.textContent = `표시 시간대: ${state.doc.meta.slots[state.slotFilter] || "?"}`;

    els.gridBoard.style.gridTemplateColumns = `repeat(${bounds.cols}, 132px)`;
    const slotKey = String(state.slotFilter);
    const cells = [];
    for (let y = 0; y < bounds.rows; y += 1) {
      for (let x = 0; x < bounds.cols; x += 1) {
        const room = roomAt(x, y);
        if (!room) {
          cells.push(`
            <button type="button" class="grid-cell is-empty" data-x="${x}" data-y="${y}" title="(${x}, ${y}) 장소 추가">
              <span class="cell-plus">+</span>
            </button>
          `);
          continue;
        }
        const issues = issuesFor("room", room.id);
        const hasError = issues.some((issue) => issue.severity === "error");
        const selected = state.selection.kind === "room" && state.selection.id === room.id;
        const npcsHere = state.doc.npcs.filter((npc) => npc.schedule[slotKey] === room.id);
        // 셀 안은 <button> — 중첩 버튼은 불가라 칩은 role="button" span 으로 만든다.
        const npcChips = npcsHere.length > 0
          ? `<span class="npc-chips">${npcsHere.map((npc) => {
            const chipActive = state.selection.kind === "npc" && state.selection.id === npc.id;
            return `<span class="npc-chip${chipActive ? " is-active" : ""}" role="button" tabindex="0" data-npc-id="${escapeHtml(npc.id)}" title="NPC 선택: ${escapeHtml(npc.name || npc.id)}">${escapeHtml(npc.name || npc.id)}</span>`;
          }).join("")}</span>`
          : "";
        const startTag = state.doc.meta.startRoomId === room.id ? '<span class="start-tag">START</span>' : "";
        cells.push(`
          <button type="button"
            class="grid-cell is-room${selected ? " is-selected" : ""}${hasError ? " has-error" : ""}"
            data-x="${x}" data-y="${y}" data-room-id="${escapeHtml(room.id)}">
            ${startTag}
            <span class="cell-code">${escapeHtml(room.code || "····")}</span>
            <span class="cell-name">${escapeHtml(room.name || "(이름 없음)")}</span>
            <span class="cell-id">${escapeHtml(room.id)}</span>
            ${npcChips}
          </button>
        `);
      }
    }
    els.gridBoard.innerHTML = cells.join("");
  }

  function flashRoomCell(roomId) {
    const cell = els.gridBoard.querySelector(`.grid-cell[data-room-id="${CSS.escape(roomId)}"]`);
    if (!cell) {
      return;
    }
    cell.classList.remove("is-flash");
    void cell.offsetWidth;
    cell.classList.add("is-flash");
    window.setTimeout(() => cell.classList.remove("is-flash"), 1500);
  }

  function flashTimelineLane(npcId) {
    const lane = els.timelineBoard.querySelector(`.lane-header[data-npc-id="${CSS.escape(npcId)}"]`);
    if (!lane) {
      return;
    }
    lane.classList.remove("is-flash");
    void lane.offsetWidth;
    lane.classList.add("is-flash");
    window.setTimeout(() => lane.classList.remove("is-flash"), 1500);
  }

  /* ── 일정 타임라인 (하단 페인) ─────────────────────────────────────── */

  function renderTimeline() {
    // 문서가 어떤 경로로 바뀌었든 열려 있던 노드 팝오버는 더는 유효하지 않다.
    closeTimelinePopover();
    clampSlotFilter();
    const slots = state.doc.meta.slots;
    els.timelineBoard.style.setProperty("--slot-count", String(slots.length));

    const parts = [];
    parts.push('<div class="timeline-head-cell timeline-corner" aria-hidden="true"></div>');
    slots.forEach((slot, index) => {
      parts.push(`
        <button type="button" class="timeline-head-cell timeline-slot-head${state.slotFilter === index ? " is-active" : ""}"
          data-slot-index="${index}" title="맵 그리드에 이 시간대의 NPC 를 표시">
          ${index} · ${escapeHtml(slot)}
        </button>
      `);
    });

    if (state.doc.npcs.length === 0) {
      parts.push(`
        <div class="timeline-empty">
          <button type="button" class="timeline-empty-add" data-timeline-action="add-npc">+ NPC — 일정을 편집할 NPC 를 추가하세요</button>
        </div>
      `);
    } else {
      state.doc.npcs.forEach((npc) => {
        const severity = worstSeverity(issuesFor("npc", npc.id));
        const laneActive = state.selection.kind === "npc" && state.selection.id === npc.id;
        parts.push(`
          <button type="button" class="lane-header${laneActive ? " is-active" : ""}${severity ? ` has-${severity}` : ""}"
            data-npc-id="${escapeHtml(npc.id)}" title="NPC 선택: ${escapeHtml(npc.name || npc.id)}">
            <span class="lane-name">${escapeHtml(npc.name || "(이름 없음)")}</span>
            <span class="lane-id">${escapeHtml(npc.id)}</span>
          </button>
        `);
        slots.forEach((slot, index) => {
          const key = String(index);
          const value = npc.schedule[key];
          const room = value ? roomById(value) : null;
          const broken = Boolean(value) && !room;
          const hasOverride = npc.actions.some((action) => action.sceneBySlot && action.sceneBySlot[key]);
          const classes = ["timeline-node"];
          if (!value) {
            classes.push("is-absent");
          }
          if (broken) {
            classes.push("is-broken");
          }
          if (state.slotFilter === index) {
            classes.push("in-filter");
          }
          let body;
          if (broken) {
            body = `<span class="node-code">깨진 참조</span><span class="node-name">${escapeHtml(value)}</span>`;
          } else if (room) {
            body = `<span class="node-code">${escapeHtml(room.code || room.id)}</span><span class="node-name">${escapeHtml(room.name || "(이름 없음)")}</span>`;
          } else {
            body = '<span class="node-absent">부재</span>';
          }
          parts.push(`
            <button type="button" class="${classes.join(" ")}"
              data-npc-id="${escapeHtml(npc.id)}" data-slot-key="${key}"
              title="${escapeHtml(npc.name || npc.id)} · ${escapeHtml(slot)} 위치 바꾸기">
              ${body}
              ${hasOverride ? '<span class="override-badge" title="이 시간대 전용 장면 있음"></span>' : ""}
            </button>
          `);
        });
      });
    }
    els.timelineBoard.innerHTML = parts.join("");
    renderTimelineConnectors();
  }

  function renderTimelineConnectors() {
    const svg = els.timelineConnectors;
    const canvas = els.timelineCanvas;
    // 캔버스(스크롤과 함께 움직이는 좌표계) 기준으로 그리면 스크롤 위치와 무관하다.
    const canvasRect = canvas.getBoundingClientRect();
    svg.setAttribute("width", String(canvas.offsetWidth));
    svg.setAttribute("height", String(canvas.offsetHeight));
    svg.setAttribute("viewBox", `0 0 ${canvas.offsetWidth} ${canvas.offsetHeight}`);

    const paths = [];
    state.doc.npcs.forEach((npc) => {
      const nodes = Array.from(
        els.timelineBoard.querySelectorAll(`.timeline-node[data-npc-id="${CSS.escape(npc.id)}"]`)
      );
      for (let index = 0; index + 1 < nodes.length; index += 1) {
        const a = nodes[index];
        const b = nodes[index + 1];
        const aRect = a.getBoundingClientRect();
        const bRect = b.getBoundingClientRect();
        const x1 = aRect.right - canvasRect.left;
        const y1 = aRect.top + aRect.height / 2 - canvasRect.top;
        const x2 = bRect.left - canvasRect.left;
        const y2 = bRect.top + bRect.height / 2 - canvasRect.top;
        if (x2 - x1 < 2) {
          continue;
        }
        const aValue = npc.schedule[String(index)];
        const bValue = npc.schedule[String(index + 1)];
        if (!aValue || !bValue) {
          // 부재와 맞닿는 구간 — 흐릿한 점선으로만 이어 준다.
          paths.push(`<path class="connector is-faint" d="M ${x1} ${y1} L ${x2} ${y2}"></path>`);
          continue;
        }
        if (aValue === bValue) {
          paths.push(`<path class="connector" d="M ${x1} ${y1} L ${x2} ${y2}"></path>`);
          continue;
        }
        // 다른 장소로 이동 — 계단형 엘보로 "이동"을 표시.
        const midX = (x1 + x2) / 2;
        const lift = Math.min(12, Math.max(8, (x2 - x1) / 4));
        paths.push(`<path class="connector is-move" d="M ${x1} ${y1} L ${midX - 4} ${y1} L ${midX - 4} ${y1 - lift} L ${midX + 4} ${y1 - lift} L ${midX + 4} ${y2} L ${x2} ${y2}"></path>`);
      }
    });
    svg.innerHTML = paths.join("");
  }

  /* ── 타임라인 노드 팝오버 ──────────────────────────────────────────── */

  function roomMenuHtml(currentValue) {
    const items = [];
    const isAbsent = currentValue === "" || currentValue === null;
    items.push(`<button type="button" class="menu-item is-absent-item${isAbsent ? " is-current" : ""}" data-room-value="">부재</button>`);
    const known = state.doc.rooms.some((room) => room.id === currentValue);
    if (currentValue && !known) {
      items.push(`<button type="button" class="menu-item is-broken-item is-current" data-room-value="${escapeHtml(currentValue)}">깨진 참조: ${escapeHtml(currentValue)}</button>`);
    }
    state.doc.rooms.forEach((room) => {
      items.push(`<button type="button" class="menu-item${room.id === currentValue ? " is-current" : ""}" data-room-value="${escapeHtml(room.id)}">${escapeHtml(room.code || room.id)} · ${escapeHtml(room.name || "(이름 없음)")}</button>`);
    });
    return items.join("");
  }

  function openTimelinePopover(npcId, slotKey, anchor) {
    const npc = npcById(npcId);
    if (!npc) {
      return;
    }
    timelinePopover = { npcId, slotKey };
    const current = npc.schedule[slotKey];
    const slotName = state.doc.meta.slots[Number(slotKey)] || slotKey;
    els.timelinePopover.innerHTML = `
      <div class="popover-title">${escapeHtml(npc.name || npc.id)} · ${escapeHtml(slotName)}</div>
      <div class="menu-list">${roomMenuHtml(current === null ? "" : current)}</div>
    `;
    els.timelinePopover.hidden = false;
    // 앵커 노드 근처, 캔버스 안으로 클램프해서 배치.
    const canvasRect = els.timelineCanvas.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const popWidth = els.timelinePopover.offsetWidth;
    const popHeight = els.timelinePopover.offsetHeight;
    let left = anchorRect.left - canvasRect.left;
    let top = anchorRect.bottom - canvasRect.top + 6;
    if (top + popHeight > els.timelineCanvas.offsetHeight) {
      top = Math.max(0, anchorRect.top - canvasRect.top - popHeight - 6);
    }
    left = Math.max(0, Math.min(left, els.timelineCanvas.offsetWidth - popWidth - 4));
    els.timelinePopover.style.left = `${Math.round(left)}px`;
    els.timelinePopover.style.top = `${Math.round(top)}px`;
  }

  function closeTimelinePopover() {
    if (!timelinePopover) {
      return;
    }
    timelinePopover = null;
    els.timelinePopover.hidden = true;
    els.timelinePopover.innerHTML = "";
  }

  function onTimelinePopoverClick(event) {
    const item = event.target.closest("[data-room-value]");
    if (!item || !timelinePopover) {
      return;
    }
    const { npcId, slotKey } = timelinePopover;
    const value = item.dataset.roomValue;
    closeTimelinePopover();
    const npc = npcById(npcId);
    if (!npc) {
      return;
    }
    mutate("스케줄 변경", () => {
      npc.schedule[slotKey] = value === "" ? null : value;
    });
  }

  function onTimelineClick(event) {
    const head = event.target.closest(".timeline-slot-head");
    if (head) {
      state.slotFilter = Number(head.dataset.slotIndex);
      renderGrid();
      renderTimeline();
      return;
    }
    const lane = event.target.closest(".lane-header");
    if (lane) {
      selectEntity("npc", lane.dataset.npcId);
      return;
    }
    const emptyAdd = event.target.closest('[data-timeline-action="add-npc"]');
    if (emptyAdd) {
      addNpc();
      return;
    }
    const node = event.target.closest(".timeline-node");
    if (node) {
      const npcId = node.dataset.npcId;
      const slotKey = node.dataset.slotKey;
      if (timelinePopover && timelinePopover.npcId === npcId && timelinePopover.slotKey === slotKey) {
        closeTimelinePopover();
        return;
      }
      openTimelinePopover(npcId, slotKey, node);
    }
  }

  /* ── 톱바 드롭다운/팝오버 ──────────────────────────────────────────── */

  function closePanel() {
    openPanel = null;
    els.validationDropdown.hidden = true;
    els.settingsPopover.hidden = true;
    els.validationToggle.setAttribute("aria-expanded", "false");
    els.settingsButton.setAttribute("aria-expanded", "false");
  }

  function togglePanel(name) {
    if (openPanel === name) {
      closePanel();
      return;
    }
    closePanel();
    openPanel = name;
    if (name === "validation") {
      runValidation();
      renderValidation();
      els.validationDropdown.hidden = false;
      els.validationToggle.setAttribute("aria-expanded", "true");
    } else {
      renderSettingsPopover();
      els.settingsPopover.hidden = false;
      els.settingsButton.setAttribute("aria-expanded", "true");
    }
  }

  function dismissTransientPanels(event) {
    if (timelinePopover
      && !els.timelinePopover.contains(event.target)
      && !event.target.closest(".timeline-node")) {
      closeTimelinePopover();
    }
    if (openPanel === "validation"
      && !els.validationDropdown.contains(event.target)
      && !els.validationToggle.contains(event.target)) {
      closePanel();
    }
    if (openPanel === "settings"
      && !els.settingsPopover.contains(event.target)
      && !els.settingsButton.contains(event.target)) {
      closePanel();
    }
  }

  /* ── 인스펙터 렌더링 ───────────────────────────────────────────────── */

  function renderInspector() {
    renderBreadcrumb();
    const entity = selectedEntity();
    if (!entity) {
      els.inspectorBody.innerHTML = `<p class="inspector-empty">격자에서 장소를 클릭하거나 타임라인에서 NPC를 선택하세요.</p>`;
      return;
    }
    if (state.drill.actionId) {
      const action = selectedAction();
      if (action) {
        els.inspectorBody.innerHTML = actionDrillHtml(entity, action);
        return;
      }
      state.drill = { actionId: null, sceneSlot: null };
    }
    els.inspectorBody.innerHTML = state.selection.kind === "room"
      ? roomViewHtml(entity)
      : npcViewHtml(entity);
  }

  function renderBreadcrumb() {
    const entity = selectedEntity();
    if (!entity) {
      els.inspectorBreadcrumb.innerHTML = `<span class="crumb-current">선택 없음</span>`;
      return;
    }
    const entityLabel = state.selection.kind === "room"
      ? `${escapeHtml(entity.name || entity.id)} (${entity.x},${entity.y})`
      : `NPC · ${escapeHtml(entity.name || entity.id)}`;
    const action = state.drill.actionId ? selectedAction() : null;
    if (!action) {
      els.inspectorBreadcrumb.innerHTML = `<span class="crumb-current">${entityLabel}</span>`;
      return;
    }
    els.inspectorBreadcrumb.innerHTML = `
      <button type="button" data-editor-action="back-to-entity">${entityLabel}</button>
      <span class="crumb-sep">›</span>
      <span class="crumb-current">행동 · ${escapeHtml(action.label || action.id)}</span>
      <span class="crumb-sep">(Esc로 돌아가기)</span>
    `;
  }

  function actionListHtml(entity) {
    const rows = entity.actions.map((action) => `
      <div class="action-row" data-action-id="${escapeHtml(action.id)}">
        <span class="action-label">${escapeHtml(action.label || "(라벨 없음)")} <span class="entity-id">${escapeHtml(action.id)}</span></span>
        <span class="type-pill is-${action.type === "combat" ? "combat" : "scene"}">${action.type === "combat" ? "COMBAT" : "SCENE"}</span>
        <button type="button" data-editor-action="edit-action" data-action-id="${escapeHtml(action.id)}">편집</button>
        <button type="button" data-editor-action="duplicate-action" data-action-id="${escapeHtml(action.id)}">복제</button>
        <button type="button" class="danger-button" data-editor-action="delete-action" data-action-id="${escapeHtml(action.id)}">삭제</button>
      </div>
    `).join("");
    return `
      <h3 class="section-title">행동 (${entity.actions.length})</h3>
      ${rows || '<p class="inspector-empty">행동이 없습니다.</p>'}
      <button type="button" class="wide-button" data-editor-action="add-action">+ 행동</button>
    `;
  }

  function kindOptionsHtml(current) {
    const labels = { safe: "safe — 안전", memory: "memory — 기억", risk: "risk — 위험", danger: "danger — 위협" };
    const options = ROOM_KINDS.slice();
    const kind = typeof current === "string" && current ? current : "safe";
    if (!options.includes(kind)) {
      options.push(kind); // 알 수 없는(그러나 유효한) kind 는 파괴하지 않고 보존
    }
    return options.map((value) => (
      `<option value="${escapeHtml(value)}"${value === kind ? " selected" : ""}>${escapeHtml(labels[value] || value)}</option>`
    )).join("");
  }

  function roomViewHtml(room) {
    const isStart = state.doc.meta.startRoomId === room.id;
    return `
      <label class="field">
        <span>id (변경 시 스케줄·시작 지점 참조가 함께 바뀝니다)</span>
        <input type="text" data-field="id" value="${escapeHtml(room.id)}">
      </label>
      <div class="field-grid">
        <label class="field">
          <span>이름</span>
          <input type="text" data-field="name" value="${escapeHtml(room.name)}">
        </label>
        <label class="field">
          <span>코드 (격자 표기)</span>
          <input type="text" data-field="code" value="${escapeHtml(room.code)}">
        </label>
      </div>
      <div class="field-grid">
        <label class="field">
          <span>종류 (kind — 게임 맵 색상)</span>
          <select data-field="kind">${kindOptionsHtml(room.kind)}</select>
        </label>
        <label class="field">
          <span>아이콘 (icon — 비우면 장소 id로 자동)</span>
          <input type="text" data-field="icon" value="${escapeHtml(room.icon || "")}" placeholder="예: memory, power">
        </label>
      </div>
      <label class="field">
        <span>설명</span>
        <textarea data-field="desc" spellcheck="false">${escapeHtml(room.desc)}</textarea>
      </label>
      <label class="field">
        <span>도착 연출 (한 줄 = 대사 한 줄 · 비우면 설명 1줄 사용)</span>
        <textarea data-field="arrival-lines" spellcheck="false">${escapeHtml((room.arrival || []).join("\n"))}</textarea>
      </label>
      <div class="coords-display" title="이동은 격자 드래그 또는 Shift+화살표">
        <span>x: ${room.x}</span><span>y: ${room.y}</span><span>좌표는 격자에서 이동</span>
      </div>
      ${actionListHtml(room)}
      <div class="button-row">
        <button type="button" data-editor-action="set-start-room"${isStart ? " disabled" : ""}>${isStart ? "시작 지점 ✓" : "시작 지점으로 지정"}</button>
        <button type="button" class="danger-button" data-editor-action="delete-room">장소 삭제</button>
      </div>
    `;
  }

  function npcViewHtml(npc) {
    const scheduleRows = state.doc.meta.slots.map((slot, index) => {
      const key = String(index);
      const current = npc.schedule[key];
      return `
        <div class="schedule-row">
          <span class="slot-label">${index} · ${escapeHtml(slot)}</span>
          <select data-schedule-slot="${key}">${roomOptionHtml(current === null ? "" : current, true, "부재")}</select>
        </div>
      `;
    }).join("");
    return `
      <label class="field">
        <span>id</span>
        <input type="text" data-field="id" value="${escapeHtml(npc.id)}">
      </label>
      <label class="field">
        <span>이름</span>
        <input type="text" data-field="name" value="${escapeHtml(npc.name)}">
      </label>
      <label class="field">
        <span>설명</span>
        <textarea data-field="desc" spellcheck="false">${escapeHtml(npc.desc)}</textarea>
      </label>
      <h3 class="section-title">스케줄 (시간대별 위치)</h3>
      <div class="schedule-table">${scheduleRows}</div>
      ${actionListHtml(npc)}
      <div class="button-row">
        <button type="button" class="danger-button" data-editor-action="delete-npc">NPC 삭제</button>
      </div>
    `;
  }

  function effectsGridHtml(effects, attrs) {
    const normalized = normalizeEffects(effects);
    return `
      <div class="effects-grid">
        ${EFFECT_KEYS.map((key) => `
          <label>
            <span>${key}</span>
            <input type="number" step="1" value="${normalized[key]}" data-effect-key="${key}" ${attrs}>
          </label>
        `).join("")}
      </div>
    `;
  }

  function buffOptionHtml(currentValue) {
    const options = [];
    const known = buffCatalog.ids.includes(currentValue);
    if (!currentValue) {
      // 빈 id — select 가 첫 카탈로그 항목을 가짜로 보여주지 않도록 명시 placeholder.
      options.push('<option value="" selected>— 버프 선택 —</option>');
    } else if (!known) {
      // roomOptionHtml 과 동일 — 카탈로그에 없는 id 도 파괴하지 않고 보이게 유지.
      options.push(`<option value="${escapeHtml(currentValue)}" selected>깨진 참조 — ${escapeHtml(currentValue)}</option>`);
    }
    buffCatalog.ids.forEach((id) => {
      const name = buffCatalog.names.get(id);
      const label = name ? `${name} (${id})` : id;
      options.push(`<option value="${escapeHtml(id)}"${id === currentValue ? " selected" : ""}>${escapeHtml(label)}</option>`);
    });
    return options.join("");
  }

  // 선택지/전투 승리 공용 "버프" 섹션. scopeAttrs 예: data-choice-index="0" 또는
  // data-buff-scope="win" (data-effect-scope 패턴을 따른다).
  function buffOpsHtml(buffs, scopeAttrs) {
    const ops = Array.isArray(buffs) ? buffs : []; // 인덱스가 문서와 1:1 — 재정규화하지 않는다.
    const rows = ops.map((op, opIndex) => {
      const isRemove = op && op.op === "remove";
      const idValue = op && typeof op.id === "string" ? op.id : "";
      const stacks = op && typeof op.stacks === "number" && Number.isFinite(op.stacks) ? String(op.stacks) : "";
      const idField = buffCatalog.ids.length > 0
        ? `<select data-buff-op-field="id" data-buff-op-index="${opIndex}" ${scopeAttrs}>${buffOptionHtml(idValue)}</select>`
        : `<input type="text" data-buff-op-field="id" data-buff-op-index="${opIndex}" ${scopeAttrs} value="${escapeHtml(idValue)}" placeholder="버프 id">`;
      return `
        <div class="buff-op-row field-grid" data-buff-op-index="${opIndex}">
          <select data-buff-op-field="op" data-buff-op-index="${opIndex}" ${scopeAttrs} title="grant = 부여, remove = 해제">
            <option value="grant"${isRemove ? "" : " selected"}>부여</option>
            <option value="remove"${isRemove ? " selected" : ""}>해제</option>
          </select>
          ${idField}
          <input type="number" step="1" min="1" data-buff-op-field="stacks" data-buff-op-index="${opIndex}" ${scopeAttrs}
            value="${stacks}"${isRemove ? ' placeholder="전부" title="비우면 전부 해제"' : ""}>
          <button type="button" class="danger-button" data-editor-action="delete-buff-op" data-buff-op-index="${opIndex}" ${scopeAttrs}>삭제</button>
        </div>
      `;
    }).join("");
    return `
      <div class="buff-ops">
        <span class="field-label">버프 (부여/해제)</span>
        ${rows}
        <button type="button" data-editor-action="add-buff-op" ${scopeAttrs}>+ 버프</button>
      </div>
    `;
  }

  function sceneFormHtml(scene, slotAttr) {
    const choices = scene.choices.map((choice, index) => `
      <div class="choice-card" data-choice-index="${index}">
        <div class="choice-card-head">
          <span>선택지 ${index + 1}</span>
          <button type="button" class="danger-button" data-editor-action="delete-choice" data-choice-index="${index}">삭제</button>
        </div>
        <label class="field">
          <span>텍스트</span>
          <input type="text" data-choice-index="${index}" data-choice-field="text" value="${escapeHtml(choice.text)}">
        </label>
        ${effectsGridHtml(choice.effects, `data-choice-index="${index}"`)}
        ${buffOpsHtml(choice.buffs, `data-choice-index="${index}"`)}
        <label class="field">
          <span>결과 문구</span>
          <textarea data-choice-index="${index}" data-choice-field="result" spellcheck="false">${escapeHtml(choice.result)}</textarea>
        </label>
      </div>
    `).join("");
    return `
      <label class="field">
        <span>대사 (줄바꿈 = 한 줄, 빈 줄은 제거)</span>
        <textarea data-field="scene-lines" spellcheck="false">${escapeHtml(scene.lines.join("\n"))}</textarea>
      </label>
      <h3 class="section-title">선택지 (${scene.choices.length})</h3>
      ${choices || '<p class="inspector-empty">선택지가 없습니다.</p>'}
      <button type="button" class="wide-button" data-editor-action="add-choice">+ 선택지</button>
      ${slotAttr}
    `;
  }

  function actionDrillHtml(entity, action) {
    const head = `
      <label class="field">
        <span>라벨</span>
        <input type="text" data-field="action-label" value="${escapeHtml(action.label)}">
      </label>
      <label class="field">
        <span>타입</span>
        <select data-field="action-type">
          <option value="scene"${action.type !== "combat" ? " selected" : ""}>scene — 장면/선택지</option>
          <option value="combat"${action.type === "combat" ? " selected" : ""}>combat — 전투</option>
        </select>
      </label>
    `;

    if (action.type === "combat") {
      const win = action.win || { effects: normalizeEffects(null), buffs: [], result: "" };
      return `
        ${head}
        <h3 class="section-title">승리 (win)</h3>
        ${effectsGridHtml(win.effects, 'data-effect-scope="win"')}
        ${buffOpsHtml(win.buffs, 'data-buff-scope="win"')}
        <label class="field">
          <span>승리 결과 문구</span>
          <textarea data-field="win-result" spellcheck="false">${escapeHtml(win.result)}</textarea>
        </label>
      `;
    }

    const isNpc = state.selection.kind === "npc";
    let slotTabsHtml = "";
    if (isNpc) {
      const bySlot = action.sceneBySlot || {};
      const tabs = [
        `<button type="button" data-scene-slot="base" class="${state.drill.sceneSlot === null ? "is-active" : ""}">기본</button>`
      ];
      state.doc.meta.slots.forEach((slot, index) => {
        const key = String(index);
        const hasOverride = Boolean(bySlot[key]);
        tabs.push(`
          <button type="button" data-scene-slot="${key}" class="${state.drill.sceneSlot === key ? "is-active" : ""}">
            ${escapeHtml(slot)}${hasOverride ? '<span class="override-dot"></span>' : ""}
          </button>
        `);
      });
      slotTabsHtml = `<div class="scene-slot-tabs">${tabs.join("")}</div>`;
    } else {
      state.drill.sceneSlot = null;
    }

    const slotKey = state.drill.sceneSlot;
    if (slotKey !== null) {
      const override = action.sceneBySlot && action.sceneBySlot[slotKey];
      if (!override) {
        const slotName = state.doc.meta.slots[Number(slotKey)] || slotKey;
        return `
          ${head}
          ${slotTabsHtml}
          <p class="inline-note">"${escapeHtml(slotName)}" 시간대에는 전용 장면이 없어 기본 장면이 사용됩니다.</p>
          <button type="button" class="wide-button" data-editor-action="create-slot-override">이 시간대 전용 장면 만들기 (기본 복사)</button>
        `;
      }
      return `
        ${head}
        ${slotTabsHtml}
        ${sceneFormHtml(override, `<div class="button-row"><button type="button" class="danger-button" data-editor-action="delete-slot-override">override 삭제</button></div>`)}
      `;
    }

    return `
      ${head}
      ${slotTabsHtml}
      ${sceneFormHtml(action.scene, "")}
    `;
  }

  /* ── 편집 오퍼레이션 ───────────────────────────────────────────────── */

  function selectEntity(kind, id) {
    state.selection = { kind, id };
    state.drill = { actionId: null, sceneSlot: null };
    renderAll();
  }

  function addRoomAt(x, y) {
    if (roomAt(x, y)) {
      return;
    }
    const id = nextRoomId();
    mutate("장소 추가", (doc) => {
      doc.rooms.push({
        id,
        x,
        y,
        name: "새 장소",
        code: "",
        kind: "safe",
        icon: null,
        desc: "",
        actions: []
      });
    }, { structural: true });
    selectEntity("room", id);
  }

  function addNpc() {
    const id = nextNpcId();
    mutate("NPC 추가", (doc) => {
      doc.npcs.push(normalizeNpc({ id, name: "새 NPC", desc: "" }, doc.npcs.length, doc.meta.slots.length));
    }, { structural: true });
    selectEntity("npc", id);
  }

  function moveRoom(room, x, y) {
    if (x < 0 || y < 0) {
      return false;
    }
    const occupant = roomAt(x, y);
    if (occupant && occupant !== room) {
      return false;
    }
    mutate("방 이동", () => {
      room.x = x;
      room.y = y;
    }, { structural: true });
    return true;
  }

  function requestDeleteRoom(room) {
    const impact = deleteRoomImpact(state.doc, room.id);
    const lines = [`장소 "${room.id}" (${room.name || "이름 없음"}) 삭제:`];
    if (impact.isStart) {
      lines.push("· 시작 지점입니다 — meta.startRoomId가 비워집니다.");
    }
    if (impact.scheduleRefs.length > 0) {
      const total = impact.scheduleRefs.reduce((sum, ref) => sum + ref.slots.length, 0);
      const npcNames = impact.scheduleRefs.map((ref) => ref.npcId).join(", ");
      lines.push(`· NPC 스케줄 참조 ${total}건이 부재(null)로 바뀝니다. (${npcNames})`);
    }
    if (impact.orphanedRoomIds.length > 0) {
      lines.push(`· 도달 불가가 되는 장소: ${impact.orphanedRoomIds.join(", ")}`);
    }
    if (impact.isStart === false && impact.scheduleRefs.length === 0 && impact.orphanedRoomIds.length === 0) {
      lines.push("· 다른 데이터에 영향 없음.");
    }
    lines.push("", "계속할까요?");
    if (!window.confirm(lines.join("\n"))) {
      return;
    }
    mutate("방 삭제", (doc) => {
      doc.rooms = doc.rooms.filter((entry) => entry.id !== room.id);
      doc.npcs.forEach((npc) => {
        Object.keys(npc.schedule).forEach((key) => {
          if (npc.schedule[key] === room.id) {
            npc.schedule[key] = null;
          }
        });
      });
      if (doc.meta.startRoomId === room.id) {
        doc.meta.startRoomId = "";
      }
    }, { structural: true });
    if (state.selection.kind === "room" && state.selection.id === room.id) {
      state.selection = { kind: null, id: null };
      state.drill = { actionId: null, sceneSlot: null };
      renderAll();
    }
  }

  function requestDeleteNpc(npc) {
    if (!window.confirm(`NPC "${npc.id}" (${npc.name || "이름 없음"})을(를) 삭제할까요?`)) {
      return;
    }
    mutate("NPC 삭제", (doc) => {
      doc.npcs = doc.npcs.filter((entry) => entry.id !== npc.id);
    }, { structural: true });
    if (state.selection.kind === "npc" && state.selection.id === npc.id) {
      state.selection = { kind: null, id: null };
      state.drill = { actionId: null, sceneSlot: null };
      renderAll();
    }
  }

  function renameSelectedEntity(rawValue) {
    const entity = selectedEntity();
    if (!entity) {
      return;
    }
    const trimmed = String(rawValue).trim();
    const oldId = entity.id;
    if (trimmed === oldId) {
      renderInspector();
      return;
    }
    if (!trimmed) {
      window.alert("id가 비어 있습니다.");
      renderInspector();
      return;
    }
    if (state.selection.kind === "room") {
      pushUndo();
      const ok = renameRoomIdInDoc(state.doc, oldId, trimmed);
      if (!ok) {
        state.undoStack.pop();
        window.alert(`id "${trimmed}"는 이미 사용 중이거나 사용할 수 없습니다.`);
        renderInspector();
        return;
      }
    } else {
      const ids = allEntityIds();
      if (ids.has(trimmed)) {
        window.alert(`id "${trimmed}"는 이미 사용 중입니다.`);
        renderInspector();
        return;
      }
      pushUndo();
      entity.id = trimmed;
    }
    state.selection.id = trimmed;
    commitMutation();
    setStatus(`id 변경: ${oldId} → ${trimmed}`);
  }

  function activeDrillScene(action) {
    if (action.type !== "scene") {
      return null;
    }
    if (state.drill.sceneSlot === null) {
      return action.scene;
    }
    return (action.sceneBySlot && action.sceneBySlot[state.drill.sceneSlot]) || null;
  }

  // data-buff-scope="win" 또는 data-choice-index 로 이벤트 타깃이 가리키는
  // buffs 배열을 찾는다. (정규화된 문서엔 항상 배열이 있지만 방어적으로 채워 넣는다.)
  function buffOpsFromTarget(element, action) {
    if (!action) {
      return null;
    }
    if (element.dataset.buffScope === "win") {
      if (action.type !== "combat" || !action.win || typeof action.win !== "object") {
        return null;
      }
      if (!Array.isArray(action.win.buffs)) {
        action.win.buffs = [];
      }
      return action.win.buffs;
    }
    const choiceIndexRaw = element.dataset.choiceIndex;
    if (typeof choiceIndexRaw === "undefined") {
      return null;
    }
    const scene = activeDrillScene(action);
    const choice = scene && scene.choices[Number(choiceIndexRaw)];
    if (!choice) {
      return null;
    }
    if (!Array.isArray(choice.buffs)) {
      choice.buffs = [];
    }
    return choice.buffs;
  }

  function sceneHasContent(action) {
    const scene = action.scene || { lines: [], choices: [] };
    return scene.lines.length > 0 || scene.choices.length > 0
      || Boolean(action.sceneBySlot && Object.keys(action.sceneBySlot).length > 0);
  }

  function combatHasContent(action) {
    const win = action.win || {};
    const effects = normalizeEffects(win.effects);
    return Boolean(String(win.result || "").trim())
      || EFFECT_KEYS.some((key) => effects[key] !== 0)
      // 편집 중(id 미선택)인 op 도 사용자가 만든 데이터 — 조용히 파괴하지 않는다.
      || (Array.isArray(win.buffs) && win.buffs.length > 0);
  }

  function switchActionType(action, nextType) {
    if (action.type === nextType) {
      return;
    }
    if (nextType === "combat") {
      if (sceneHasContent(action) && !window.confirm("장면 대사·선택지·시간대 override가 삭제됩니다. 전투로 전환할까요?")) {
        renderInspector();
        return;
      }
      mutate("타입 전환", () => {
        delete action.scene;
        delete action.sceneBySlot;
        action.type = "combat";
        action.win = { effects: normalizeEffects(null), buffs: [], result: "" };
      }, { structural: true });
    } else {
      if (combatHasContent(action) && !window.confirm("전투(win) 데이터가 삭제됩니다. 장면으로 전환할까요?")) {
        renderInspector();
        return;
      }
      mutate("타입 전환", () => {
        delete action.win;
        action.type = "scene";
        action.scene = { lines: [], choices: [] };
      }, { structural: true });
    }
    state.drill.sceneSlot = null;
    renderInspector();
  }

  /* ── 인스펙터 위임 이벤트 ──────────────────────────────────────────── */

  function onInspectorInput(event) {
    const target = event.target;
    const entity = selectedEntity();
    if (!entity) {
      return;
    }
    const action = selectedAction();
    const field = target.dataset.field;

    if (field === "id") {
      return; /* change 시점에 처리 */
    }
    if (field === "name" || field === "code" || field === "desc") {
      mutate("필드 수정", () => {
        entity[field] = target.value;
      }, { skipInspector: true });
      return;
    }
    if (field === "icon" && state.selection.kind === "room") {
      mutate("icon 수정", () => {
        entity.icon = target.value ? target.value : null; // 게임 계약: 문자열|null (빈 값 = id 자동)
      }, { skipInspector: true });
      return;
    }
    if (field === "arrival-lines" && state.selection.kind === "room") {
      mutate("도착 연출 수정", () => {
        entity.arrival = target.value.split(/\r?\n/).filter((line) => line.trim().length > 0);
      }, { skipInspector: true });
      return;
    }
    if (!action) {
      return;
    }
    if (field === "action-label") {
      mutate("라벨 수정", () => {
        action.label = target.value;
      }, { skipInspector: true });
      return;
    }
    if (field === "win-result") {
      mutate("승리 문구", () => {
        if (action.win) {
          action.win.result = target.value;
        }
      }, { skipInspector: true });
      return;
    }
    if (field === "scene-lines") {
      const scene = activeDrillScene(action);
      if (!scene) {
        return;
      }
      mutate("대사 수정", () => {
        scene.lines = target.value.split(/\r?\n/).filter((line) => line.trim().length > 0);
      }, { skipInspector: true });
      return;
    }

    if (target.dataset.buffOpField === "stacks") {
      const ops = buffOpsFromTarget(target, action);
      const op = ops && ops[Number(target.dataset.buffOpIndex)];
      if (!op) {
        return;
      }
      mutate("버프 스택", () => {
        if (op.op === "remove" && target.value.trim() === "") {
          op.stacks = null; // remove 빈 입력 = 전부 해제 (게임 계약의 null)
          return;
        }
        const num = Number(target.value);
        if (op.op === "grant") {
          op.stacks = Number.isFinite(num) ? Math.max(1, Math.round(num)) : 1;
        } else {
          op.stacks = Number.isFinite(num) ? Math.max(1, Math.round(num)) : null;
        }
      }, { skipInspector: true });
      return;
    }

    const effectKey = target.dataset.effectKey;
    const choiceIndexRaw = target.dataset.choiceIndex;

    if (effectKey && target.dataset.effectScope === "win") {
      mutate("전투 효과", () => {
        if (action.win) {
          action.win.effects[effectKey] = toRoundedInteger(target.value, 0);
        }
      }, { skipInspector: true });
      return;
    }
    if (typeof choiceIndexRaw !== "undefined") {
      const scene = activeDrillScene(action);
      const choice = scene && scene.choices[Number(choiceIndexRaw)];
      if (!choice) {
        return;
      }
      if (effectKey) {
        mutate("선택지 효과", () => {
          choice.effects[effectKey] = toRoundedInteger(target.value, 0);
        }, { skipInspector: true });
        return;
      }
      const choiceField = target.dataset.choiceField;
      if (choiceField === "text" || choiceField === "result") {
        mutate("선택지 수정", () => {
          choice[choiceField] = target.value;
        }, { skipInspector: true });
      }
    }
  }

  function onInspectorChange(event) {
    const target = event.target;
    const entity = selectedEntity();
    if (!entity) {
      return;
    }
    const field = target.dataset.field;
    if (field === "id") {
      renameSelectedEntity(target.value);
      return;
    }
    if (field === "action-type") {
      const action = selectedAction();
      if (action) {
        switchActionType(action, target.value === "combat" ? "combat" : "scene");
      }
      return;
    }
    if (field === "kind" && state.selection.kind === "room") {
      mutate("kind 변경", () => {
        entity.kind = target.value && KIND_PATTERN.test(target.value) ? target.value : "safe";
      });
      return;
    }
    const scheduleSlot = target.dataset.scheduleSlot;
    if (typeof scheduleSlot !== "undefined" && state.selection.kind === "npc") {
      mutate("스케줄 변경", () => {
        entity.schedule[scheduleSlot] = target.value === "" ? null : target.value;
      });
      return;
    }
    const buffOpField = target.dataset.buffOpField;
    if (buffOpField === "op" || buffOpField === "id") {
      const ops = buffOpsFromTarget(target, selectedAction());
      const op = ops && ops[Number(target.dataset.buffOpIndex)];
      if (!op) {
        return;
      }
      if (buffOpField === "op") {
        mutate("버프 op 변경", () => {
          const next = target.value === "remove" ? "remove" : "grant";
          if (op.op === next) {
            return;
          }
          op.op = next;
          if (next === "grant" && op.stacks === null) {
            op.stacks = 1; // remove(전부 해제) → grant 전환 시 기본 1스택
          }
        });
        return;
      }
      // id — 카탈로그 select 또는 (카탈로그 없음) 텍스트 입력의 확정 값.
      mutate("버프 id 변경", () => {
        op.id = target.value.trim();
      });
      return;
    }
    if (target.dataset.effectKey || target.dataset.choiceField || buffOpField === "stacks" || field === "scene-lines") {
      /* input 단계에서 doc 반영 완료 — 인스펙터는 다시 그리지 않는다.
         (전체 재렌더는 Tab 이동 중 포커스를 파괴해 키보드 입력을 불가능하게 만든다) */
      runValidation();
      renderAll({ skipInspector: true });
    }
  }

  function onInspectorClick(event) {
    const button = event.target.closest("[data-editor-action]");
    if (!button) {
      return;
    }
    const actionName = button.dataset.editorAction;
    const entity = selectedEntity();
    if (!entity) {
      return;
    }

    if (actionName === "back-to-entity") {
      state.drill = { actionId: null, sceneSlot: null };
      renderAll();
      return;
    }
    if (actionName === "set-start-room" && state.selection.kind === "room") {
      mutate("시작 지점", (doc) => {
        doc.meta.startRoomId = entity.id;
      });
      return;
    }
    if (actionName === "delete-room" && state.selection.kind === "room") {
      requestDeleteRoom(entity);
      return;
    }
    if (actionName === "delete-npc" && state.selection.kind === "npc") {
      requestDeleteNpc(entity);
      return;
    }
    if (actionName === "add-action") {
      const id = nextActionId(entity, state.selection.kind === "npc" ? "t" : "a");
      mutate("행동 추가", () => {
        entity.actions.push({ id, label: "새 행동", type: "scene", scene: { lines: [], choices: [] } });
      }, { structural: true });
      state.drill = { actionId: id, sceneSlot: null };
      renderAll();
      return;
    }
    if (actionName === "edit-action") {
      state.drill = { actionId: button.dataset.actionId, sceneSlot: null };
      renderAll();
      return;
    }
    if (actionName === "duplicate-action") {
      const source = entity.actions.find((action) => action.id === button.dataset.actionId);
      if (!source) {
        return;
      }
      const clone = deepClone(source);
      const ids = new Set(entity.actions.map((action) => action.id));
      let newId = `${source.id}-copy`;
      while (ids.has(newId)) {
        newId = `${newId}-copy`;
      }
      clone.id = newId;
      const insertAt = entity.actions.indexOf(source) + 1;
      mutate("행동 복제", () => {
        entity.actions.splice(insertAt, 0, clone);
      }, { structural: true });
      return;
    }
    if (actionName === "delete-action") {
      const source = entity.actions.find((action) => action.id === button.dataset.actionId);
      if (!source) {
        return;
      }
      if (!window.confirm(`행동 "${source.label || source.id}"을(를) 삭제할까요?`)) {
        return;
      }
      mutate("행동 삭제", () => {
        entity.actions = entity.actions.filter((action) => action.id !== source.id);
      }, { structural: true });
      if (state.drill.actionId === source.id) {
        state.drill = { actionId: null, sceneSlot: null };
        renderAll();
      }
      return;
    }

    const action = selectedAction();
    if (!action) {
      return;
    }
    if (actionName === "add-choice") {
      const scene = activeDrillScene(action);
      if (!scene) {
        return;
      }
      mutate("선택지 추가", () => {
        scene.choices.push(normalizeChoice(null));
      }, { structural: true });
      return;
    }
    if (actionName === "delete-choice") {
      const scene = activeDrillScene(action);
      const index = Number(button.dataset.choiceIndex);
      if (!scene || !scene.choices[index]) {
        return;
      }
      mutate("선택지 삭제", () => {
        scene.choices.splice(index, 1);
      }, { structural: true });
      return;
    }
    if (actionName === "add-buff-op") {
      const ops = buffOpsFromTarget(button, action);
      if (!ops) {
        return;
      }
      mutate("버프 추가", () => {
        ops.push({ op: "grant", id: buffCatalog.ids[0] || "", stacks: 1 });
      }, { structural: true });
      return;
    }
    if (actionName === "delete-buff-op") {
      const ops = buffOpsFromTarget(button, action);
      const opIndex = Number(button.dataset.buffOpIndex);
      if (!ops || !ops[opIndex]) {
        return;
      }
      mutate("버프 삭제", () => {
        ops.splice(opIndex, 1);
      }, { structural: true });
      return;
    }
    if (actionName === "create-slot-override") {
      const slotKey = state.drill.sceneSlot;
      if (slotKey === null) {
        return;
      }
      mutate("override 생성", () => {
        if (!action.sceneBySlot) {
          action.sceneBySlot = {};
        }
        action.sceneBySlot[slotKey] = deepClone(action.scene);
      }, { structural: true });
      return;
    }
    if (actionName === "delete-slot-override") {
      const slotKey = state.drill.sceneSlot;
      if (slotKey === null || !action.sceneBySlot || !action.sceneBySlot[slotKey]) {
        return;
      }
      if (!window.confirm("이 시간대 전용 장면(override)을 삭제할까요? 기본 장면이 다시 사용됩니다.")) {
        return;
      }
      mutate("override 삭제", () => {
        delete action.sceneBySlot[slotKey];
        if (Object.keys(action.sceneBySlot).length === 0) {
          delete action.sceneBySlot;
        }
      }, { structural: true });
      return;
    }
  }

  function onInspectorSlotTabClick(event) {
    const tab = event.target.closest("[data-scene-slot]");
    if (!tab) {
      return false;
    }
    const value = tab.dataset.sceneSlot;
    state.drill.sceneSlot = value === "base" ? null : value;
    renderInspector();
    return true;
  }

  /* ── 격자 포인터 상호작용 ──────────────────────────────────────────── */

  function clearDropHighlights() {
    els.gridBoard.querySelectorAll(".is-drop-ok").forEach((cell) => cell.classList.remove("is-drop-ok"));
  }

  function cellFromPoint(clientX, clientY) {
    const element = document.elementFromPoint(clientX, clientY);
    return element ? element.closest(".grid-cell") : null;
  }

  function onGridPointerDown(event) {
    if (event.target.closest(".npc-chip")) {
      return; // 칩은 드래그 시작점이 아니다 — 클릭/Enter 로 NPC 선택만.
    }
    if (event.button !== 0) {
      return;
    }
    const cell = event.target.closest(".grid-cell");
    if (!cell || !cell.dataset.roomId) {
      return;
    }
    dragState = {
      pointerId: event.pointerId,
      roomId: cell.dataset.roomId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      originCell: cell
    };
    cell.setPointerCapture(event.pointerId);
  }

  function onGridPointerMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) {
      return;
    }
    if (!dragState.moved) {
      const distance = Math.hypot(event.clientX - dragState.startX, event.clientY - dragState.startY);
      if (distance < 4) {
        return;
      }
      dragState.moved = true;
      dragState.originCell.classList.add("is-dragging");
    }
    clearDropHighlights();
    const target = cellFromPoint(event.clientX, event.clientY);
    if (target && !target.dataset.roomId) {
      target.classList.add("is-drop-ok");
    }
  }

  function onGridPointerUp(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) {
      return;
    }
    const drag = dragState;
    dragState = null;
    drag.originCell.classList.remove("is-dragging");
    clearDropHighlights();
    try {
      drag.originCell.releasePointerCapture(event.pointerId);
    } catch (error) {
      /* 무시 */
    }
    if (!drag.moved) {
      return; /* 클릭 이벤트가 선택을 처리 */
    }
    suppressNextClick = true;
    // 드래그 후 호환 click 이벤트가 아예 오지 않는 경우(그리드 재렌더로 mousedown 타깃이
    // 분리됨)에도 플래그가 남아 다음 정상 클릭을 삼키지 않도록 같은 태스크 뒤에 해제한다.
    window.setTimeout(() => {
      suppressNextClick = false;
    }, 0);
    const room = roomById(drag.roomId);
    const target = cellFromPoint(event.clientX, event.clientY);
    if (!room || !target || !target.dataset.x) {
      return;
    }
    const x = Number(target.dataset.x);
    const y = Number(target.dataset.y);
    if (room.x === x && room.y === y) {
      return;
    }
    if (target.dataset.roomId) {
      target.classList.remove("is-reject");
      void target.offsetWidth;
      target.classList.add("is-reject");
      window.setTimeout(() => target.classList.remove("is-reject"), 450);
      setStatus(`(${x}, ${y})에는 이미 장소가 있습니다`);
      return;
    }
    moveRoom(room, x, y);
  }

  function onGridPointerCancel() {
    if (!dragState) {
      return;
    }
    dragState.originCell.classList.remove("is-dragging");
    clearDropHighlights();
    dragState = null;
  }

  function onGridClick(event) {
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    const chip = event.target.closest(".npc-chip");
    if (chip) {
      selectEntity("npc", chip.dataset.npcId);
      return; // 칩 클릭은 방 선택으로 번지지 않는다.
    }
    const cell = event.target.closest(".grid-cell");
    if (!cell) {
      return;
    }
    if (cell.dataset.roomId) {
      selectEntity("room", cell.dataset.roomId);
      return;
    }
    addRoomAt(Number(cell.dataset.x), Number(cell.dataset.y));
  }

  function onGridKeyDown(event) {
    if (event.key !== "Enter" && event.key !== " ") {
      return;
    }
    const chip = event.target.closest(".npc-chip");
    if (!chip) {
      return;
    }
    event.preventDefault();
    const npcId = chip.dataset.npcId;
    selectEntity("npc", npcId);
    // 재렌더로 칩이 교체됐으니 같은 NPC 칩에 포커스를 되돌린다.
    const fresh = els.gridBoard.querySelector(`.npc-chip[data-npc-id="${CSS.escape(npcId)}"]`);
    if (fresh) {
      fresh.focus();
    }
  }

  /* ── 키보드 ────────────────────────────────────────────────────────── */

  function isFormField(element) {
    if (!element) {
      return false;
    }
    const tag = element.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || element.isContentEditable;
  }

  function onKeyDown(event) {
    const inField = isFormField(event.target);

    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
      if (inField) {
        return; /* 필드 내 브라우저 undo 우선 */
      }
      event.preventDefault();
      undo();
      return;
    }

    if (event.key === "Escape") {
      // 우선순위: 열린 팝오버/드롭다운 → 필드 blur → 행동 드릴 탈출.
      if (timelinePopover || openPanel) {
        closeTimelinePopover();
        closePanel();
        return;
      }
      if (inField) {
        event.target.blur();
        return;
      }
      if (state.drill.actionId) {
        state.drill = { actionId: null, sceneSlot: null };
        renderAll();
      }
      return;
    }

    if (inField) {
      return;
    }

    if ((event.key === "Delete" || event.key === "Backspace")
      && state.selection.kind === "room" && !state.drill.actionId) {
      const room = selectedEntity();
      if (room) {
        event.preventDefault();
        requestDeleteRoom(room);
      }
      return;
    }

    if (event.shiftKey && state.selection.kind === "room") {
      const deltas = {
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0]
      };
      const delta = deltas[event.key];
      if (delta) {
        const room = selectedEntity();
        if (room) {
          event.preventDefault();
          moveRoom(room, room.x + delta[0], room.y + delta[1]);
        }
      }
    }
  }

  /* ── import / export / preview ─────────────────────────────────────── */

  function downloadBlob(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function applyLoadedDoc(doc, sourceLabel, options = {}) {
    // 직전 편집이 예약해 둔 autosave 가 버린 임시본을 되살리지 못하게 반드시 취소.
    cancelAutosave();
    closePanel();
    closeTimelinePopover();
    state.doc = doc;
    state.selection = { kind: null, id: null };
    state.drill = { actionId: null, sceneSlot: null };
    state.undoStack = [];
    state.dirty = options.markDirty === true;
    state.loadedFrom = sourceLabel;
    state.loadWarnings = Array.isArray(options.warnings) ? options.warnings : [];
    if (state.slotFilter >= state.doc.meta.slots.length) {
      state.slotFilter = 0;
    }
    if (state.dirty) {
      scheduleAutosave();
    }
    runValidation();
    renderAll();
  }

  function confirmDiscardDirty() {
    if (!state.dirty) {
      return true;
    }
    return window.confirm("저장되지 않은 변경이 있습니다. 버리고 계속할까요?");
  }

  async function importJsonFile(file) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const warnings = [];
    applyLoadedDoc(normalizeDoc(parsed, warnings), `import:${file.name}`, { markDirty: true, warnings });
    setStatus(warnings.length > 0
      ? `가져옴: ${file.name} — 정규화 보정 ${warnings.length}건 (검증 패널 참고)`
      : `가져옴: ${file.name}`);
  }

  async function loadFromWorldFile(options = {}) {
    cancelAutosave(); // fetch 대기 중 만료되는 autosave 가 버린 임시본을 다시 쓰지 않도록
    const response = await fetch(WORLD_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    const parsed = await response.json();
    safeRemoveItem(EDITOR_DRAFT_KEY);
    const warnings = [];
    applyLoadedDoc(normalizeDoc(parsed, warnings), WORLD_URL, { warnings });
    setStatus(options.statusMessage || "world/locations.json 불러옴");
  }

  /* ── 버프 카탈로그 (world/buffs.json · 버프 에디터 오버라이드) ─────── */

  function applyBuffCatalog(parsed) {
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.buffs)) {
      return false;
    }
    const ids = [];
    const names = new Map();
    const kinds = new Map();
    parsed.buffs.forEach((buff) => {
      if (!buff || typeof buff !== "object" || typeof buff.id !== "string" || !buff.id || names.has(buff.id)) {
        return;
      }
      ids.push(buff.id);
      names.set(buff.id, toText(buff.name));
      kinds.set(buff.id, toText(buff.kind));
    });
    buffCatalog = { loaded: true, ids, names, kinds };
    // 카탈로그가 생겼으니 깨진 버프 참조 검사·선택 UI 를 갱신한다.
    runValidation();
    renderAll();
    return true;
  }

  // 최선 노력·논블로킹 — 게임 loadBuffs 와 같은 우선순위(오버라이드 → 파일).
  // 실패해도 에디터는 동작한다 (버프 id 직접 입력 + 참조 검사 생략).
  async function loadBuffCatalog() {
    const rawText = safeGetItem(BUFFS_OVERRIDE_KEY);
    if (rawText) {
      try {
        if (applyBuffCatalog(JSON.parse(rawText))) {
          return;
        }
      } catch (error) {
        /* 손상된 오버라이드 — 파일로 폴백 */
      }
    }
    try {
      const response = await fetch(BUFFS_URL, { cache: "no-store" });
      if (response.ok) {
        applyBuffCatalog(await response.json());
      }
    } catch (error) {
      /* fetch 불가 환경 (file:// 등) — 카탈로그 없이 진행 */
    }
  }

  function exportJson() {
    const errors = errorCount();
    if (errors > 0 && !window.confirm(`오류 ${errors}건이 있습니다. 그대로 내보낼까요?`)) {
      return;
    }
    downloadBlob("locations.json", serializeDoc(state.doc), "application/json");
    setStatus("locations.json 내보냄");
  }

  function savePreviewOverride() {
    if (safeSetItem(WORLD_OVERRIDE_KEY, serializeDoc(state.doc))) {
      const errors = errorCount();
      // 오류가 있으면 게임 normalizeWorld 가 override 를 거부하고 배포 파일로 조용히
      // 되돌아갈 수 있다 — "게임이 읽습니다"라고 단언하지 않는다.
      setStatus(errors > 0
        ? `미리보기 저장됨 (오류 ${errors}건 — 게임이 무시할 수 있음)`
        : "미리보기 저장됨 — 게임이 override를 읽습니다");
    } else {
      setStatus("미리보기 저장 실패 (localStorage 사용 불가)");
    }
  }

  function clearPreviewOverride() {
    safeRemoveItem(WORLD_OVERRIDE_KEY);
    setStatus("미리보기 해제됨 — 게임이 world/locations.json을 읽습니다");
  }

  /* ── 검증 목록 클릭 → 이동 ─────────────────────────────────────────── */

  function onValidationClick(event) {
    const item = event.target.closest(".validation-item");
    if (!item) {
      return;
    }
    const kind = item.dataset.refKind;
    const id = item.dataset.refId;
    const path = item.dataset.refPath || "";
    if (kind !== "room" && kind !== "npc") {
      return;
    }
    const entity = kind === "room" ? roomById(id) : npcById(id);
    if (!entity) {
      return;
    }
    closePanel(); // 드롭다운에서 항목으로 이동했으니 닫는다.
    state.selection = { kind, id };
    const actionMatch = /^actions\.([^.]+)/.exec(path);
    if (actionMatch && entity.actions.some((action) => action.id === actionMatch[1])) {
      state.drill = { actionId: actionMatch[1], sceneSlot: null };
    } else {
      state.drill = { actionId: null, sceneSlot: null };
    }
    renderAll();
    if (kind === "room") {
      flashRoomCell(id);
    } else {
      flashTimelineLane(id);
      const slotKey = String(state.slotFilter);
      const roomId = entity.schedule && entity.schedule[slotKey];
      if (roomId && roomById(roomId)) {
        flashRoomCell(roomId);
      }
    }
  }

  /* ── 이벤트 배선 ───────────────────────────────────────────────────── */

  function wireEvents() {
    els.addNpcButton.addEventListener("click", addNpc);
    els.validationToggle.addEventListener("click", () => togglePanel("validation"));
    els.settingsButton.addEventListener("click", () => togglePanel("settings"));
    els.exportJsonButton.addEventListener("click", exportJson);
    els.previewSaveButton.addEventListener("click", savePreviewOverride);
    els.previewClearButton.addEventListener("click", clearPreviewOverride);

    els.importFileInput.addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) {
        return;
      }
      if (!confirmDiscardDirty()) {
        els.importFileInput.value = "";
        return;
      }
      try {
        await importJsonFile(file);
      } catch (error) {
        window.alert(`JSON import 실패: ${error.message}`);
      } finally {
        els.importFileInput.value = "";
      }
    });

    els.reloadFileButton.addEventListener("click", async () => {
      if (!confirmDiscardDirty()) {
        return;
      }
      try {
        await loadFromWorldFile({ statusMessage: "world/locations.json 다시 불러옴" });
      } catch (error) {
        window.alert(`world/locations.json을 불러올 수 없습니다: ${error.message}`);
      }
    });

    els.discardDraftButton.addEventListener("click", async () => {
      if (!window.confirm("임시 저장본을 버리고 파일 상태로 되돌릴까요?")) {
        return;
      }
      safeRemoveItem(EDITOR_DRAFT_KEY);
      try {
        await loadFromWorldFile({ statusMessage: "임시 저장본 버림 — 파일에서 다시 불러옴" });
      } catch (error) {
        applyLoadedDoc(createSeedDoc(), "seed");
        setStatus("임시 저장본 버림 — world/locations.json 없음, 새 문서로 시작");
      }
    });

    els.startSlotSelect.addEventListener("change", () => {
      mutate("시작 슬롯", (doc) => {
        doc.meta.startSlot = toRoundedInteger(els.startSlotSelect.value, 0);
      });
    });
    els.slotNameGrid.addEventListener("input", (event) => {
      const index = Number(event.target.dataset.slotNameIndex);
      if (!Number.isInteger(index)) {
        return;
      }
      mutate("슬롯 이름", (doc) => {
        doc.meta.slots[index] = event.target.value;
      }, { skipDocSettings: true, skipInspector: true });
    });
    els.slotNameGrid.addEventListener("change", () => {
      mutate("슬롯 이름 확정", (doc) => {
        doc.meta.slots = doc.meta.slots.map((slot) => String(slot));
      });
    });

    els.validationList.addEventListener("click", onValidationClick);

    els.timelineBoard.addEventListener("click", onTimelineClick);
    els.timelinePopover.addEventListener("click", onTimelinePopoverClick);
    window.addEventListener("resize", renderTimelineConnectors);

    els.gridBoard.addEventListener("pointerdown", onGridPointerDown);
    els.gridBoard.addEventListener("pointermove", onGridPointerMove);
    els.gridBoard.addEventListener("pointerup", onGridPointerUp);
    els.gridBoard.addEventListener("pointercancel", onGridPointerCancel);
    els.gridBoard.addEventListener("click", onGridClick);
    els.gridBoard.addEventListener("keydown", onGridKeyDown);

    els.gridSection.addEventListener("dragover", (event) => {
      event.preventDefault();
      els.gridSection.classList.add("is-drop-target");
    });
    els.gridSection.addEventListener("dragleave", (event) => {
      if (!els.gridSection.contains(event.relatedTarget)) {
        els.gridSection.classList.remove("is-drop-target");
      }
    });
    els.gridSection.addEventListener("drop", async (event) => {
      event.preventDefault();
      els.gridSection.classList.remove("is-drop-target");
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (!file) {
        return;
      }
      if (!confirmDiscardDirty()) {
        return;
      }
      try {
        await importJsonFile(file);
      } catch (error) {
        window.alert(`JSON import 실패: ${error.message}`);
      }
    });

    els.inspectorPanel.addEventListener("input", onInspectorInput);
    els.inspectorPanel.addEventListener("change", onInspectorChange);
    els.inspectorPanel.addEventListener("click", (event) => {
      if (onInspectorSlotTabClick(event)) {
        return;
      }
      onInspectorClick(event);
    });

    // 격자 살짝 밖에 파일을 떨어뜨려도 탭이 JSON 파일로 이동해 세션이 날아가지 않도록
    // 문서 전체에서 브라우저 기본 드롭 동작을 막는다. (격자 위 드롭은 위 핸들러가 처리)
    document.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    document.addEventListener("drop", (event) => {
      event.preventDefault();
    });

    // 드롭다운·⚙·노드 팝오버는 바깥을 누르면 닫힌다 (해당 트리거/내용물 위는 예외).
    document.addEventListener("pointerdown", dismissTransientPanels);

    document.addEventListener("keydown", onKeyDown);

    // 버프 에디터 미리보기 핫리로드: 오버라이드 키가 바뀌면 카탈로그 다시 로드 (게임과 같은 패턴).
    window.addEventListener("storage", (event) => {
      if (event.key === BUFFS_OVERRIDE_KEY) {
        loadBuffCatalog();
      }
    });
  }

  /* ── 부트 ──────────────────────────────────────────────────────────── */

  async function boot() {
    // 버프 카탈로그는 문서 로드와 독립 — 논블로킹으로 시작 (실패해도 에디터 동작).
    loadBuffCatalog();

    const overrideSuffix = safeGetItem(WORLD_OVERRIDE_KEY) !== null
      ? " · 미리보기 override 활성"
      : "";

    // fetch 를 기다리는 동안 사용자가 이미 편집을 시작했다면 그 문서를 지우지 않는다.
    const keepDirtyDoc = () => {
      if (!state.dirty) {
        return false;
      }
      setStatus(`편집 중인 문서 유지 — 자동 불러오기 건너뜀${overrideSuffix}`);
      return true;
    };

    // ?doc= 명시 요청이 임시 저장본보다 우선한다 (링크가 약속한 문서를 연다).
    // 임시 저장본은 지우지 않으므로 일반 부팅에서는 계속 복원된다.
    const docParam = new URLSearchParams(window.location.search).get("doc");
    if (docParam) {
      try {
        const response = await fetch(docParam, { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`${response.status} ${response.statusText}`);
        }
        const parsed = await response.json();
        if (keepDirtyDoc()) {
          return;
        }
        const warnings = [];
        applyLoadedDoc(normalizeDoc(parsed, warnings), docParam, { warnings });
        setStatus(`불러옴: ${docParam}${overrideSuffix}`);
        return;
      } catch (error) {
        window.alert(`?doc= 자동 로드 실패: ${error.message}`);
      }
    }

    const draftRaw = safeGetItem(EDITOR_DRAFT_KEY);
    if (draftRaw) {
      try {
        const draft = JSON.parse(draftRaw);
        if (draft && typeof draft === "object" && draft.doc) {
          if (keepDirtyDoc()) {
            return;
          }
          applyLoadedDoc(normalizeDoc(draft.doc), "draft", { markDirty: true });
          setStatus(`임시 저장본 복원됨${overrideSuffix}`);
          return;
        }
      } catch (error) {
        safeRemoveItem(EDITOR_DRAFT_KEY);
      }
    }

    try {
      const response = await fetch(WORLD_URL, { cache: "no-store" });
      if (response.ok) {
        const parsed = await response.json();
        if (keepDirtyDoc()) {
          return;
        }
        const warnings = [];
        applyLoadedDoc(normalizeDoc(parsed, warnings), WORLD_URL, { warnings });
        setStatus(`world/locations.json 불러옴${overrideSuffix}`);
        return;
      }
    } catch (error) {
      /* 파일 없음 — 시드로 진행 */
    }

    if (keepDirtyDoc()) {
      return;
    }
    applyLoadedDoc(createSeedDoc(), "seed");
    setStatus(`world/locations.json 없음 — 새 문서로 시작${overrideSuffix}`);
  }

  wireEvents();
  renderAll();
  boot();
})();

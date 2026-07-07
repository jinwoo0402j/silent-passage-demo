/*
 * 버프 에디터 (Buff Editor) — 관제 잔상(SIGNAL RESIDUE) 개발 도구.
 * world/buffs.json 버프 카탈로그 계약 문서를 편집한다. 빌드 스텝 없음, 바닐라 IIFE.
 *
 * 구조:
 *   1) 순수 헬퍼 (normalize / serialize / validate / duplicate / seed)
 *   2) globalThis.SignalResidueBuffEditor API (node 테스트가 사용)
 *   3) DOM 와이어링 (document 없으면 여기서 종료)
 */
(function () {
  "use strict";

  const BUFFS_URL = "./world/buffs.json";
  const BUFFS_OVERRIDE_KEY = "signal-residue-buffs-override-v1";
  const BUFF_EDITOR_DRAFT_KEY = "signal-residue-buff-editor-draft-v1";

  // 게임 normalizeBuffDef 와 동일한 키 계약 — 키 목록·순서는 직렬화에 그대로 쓰인다.
  const TICK_KEYS = ["hp", "mind", "parts", "power", "clue"];
  const INCOMING_KEYS = ["hpTakenPct", "mindTakenPct"];
  const COMBAT_MOD_KEYS = ["bulletDamagePct", "contactDamagePct"];
  const REWARD_KEYS = ["parts", "power", "clue"];
  const PRESENTATION_KEYS = ["badge", "icon", "portraitKey", "fx"];
  const STACK_MODES = ["stack", "refresh"];
  const KINDS = ["buff", "debuff"];
  // 게임 BUFF_ID_PATTERN 과 동일 — id 는 data-* 속성·로그에 들어간다.
  const BUFF_ID_PATTERN = /^[A-Za-z][\w-]*$/;

  /* ══════════════════════════ 1) 순수 헬퍼 ══════════════════════════ */

  function deepClone(value) {
    if (value === null || typeof value !== "object") {
      return value;
    }
    return JSON.parse(JSON.stringify(value));
  }

  // 게임 normalizeBuffDef 의 수치 보정과 동일한 반올림 (tick / incoming / combat / reward).
  function toRoundedInteger(value, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return fallback;
    }
    return Math.round(num);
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

  // 게임 pctBlock/normalizeEffects 와 동일 — 알 수 없는 키는 버리되 흔적을 남기고,
  // 숫자 문자열은 Number 강제 후 반올림, 나머지는 0.
  function normalizeStatBlock(value, keys, warnings, where) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const out = {};
    keys.forEach((key) => {
      out[key] = 0;
    });
    Object.keys(source).forEach((key) => {
      if (!keys.includes(key)) {
        if (warnings) {
          warnings.push(`${where}: 알 수 없는 키 "${key}" 무시`);
        }
        return;
      }
      out[key] = toRoundedInteger(source[key], 0);
    });
    return out;
  }

  // 게임 normalizeBuffDef 를 미러링하되, 게임은 id 불량이면 카탈로그 전체를 거부(하드 실패)
  // 하는 반면 에디터는 항목을 살려서 UI 에서 고치게 한다 — id 문제는 validateBuffDoc 이 표시.
  function normalizeBuffEntry(value, index, warnings) {
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const id = toText(source.id);
    const where = `버프 "${id || `#${index + 1}`}"`;

    let kind = source.kind === "debuff" ? "debuff" : "buff";
    if (source.kind && source.kind !== "buff" && source.kind !== "debuff") {
      warnings.push(`${where}: 알 수 없는 kind "${toText(source.kind)}" → buff 로 보정`);
      kind = "buff";
    }
    let stackMode = source.stackMode === "stack" ? "stack" : "refresh";
    if (source.stackMode && source.stackMode !== "stack" && source.stackMode !== "refresh") {
      warnings.push(`${where}: 알 수 없는 stackMode "${toText(source.stackMode)}" → refresh 로 보정`);
      stackMode = "refresh";
    }
    const maxStacksNum = Number(source.maxStacks);
    let maxStacks = Number.isFinite(maxStacksNum) ? Math.max(1, Math.round(maxStacksNum)) : 1;
    if (stackMode === "refresh" && maxStacks > 1) {
      warnings.push(`${where}: refresh 모드는 maxStacks 1 로 강제`);
      maxStacks = 1;
    }
    // duration: null = 영구(선택지로만 해제). 숫자는 슬롯 수(1 이상 정수)로 보정.
    let duration = null;
    if (source.duration != null) {
      const num = Number(source.duration);
      if (Number.isFinite(num)) {
        duration = Math.max(1, Math.round(num));
        if (duration !== num) {
          warnings.push(`${where}: duration ${toText(source.duration)} → ${duration} 로 보정`);
        }
      } else {
        warnings.push(`${where}: duration 이 숫자가 아님 → 영구(null) 처리`);
      }
    }
    const pres = source.presentation && typeof source.presentation === "object" && !Array.isArray(source.presentation)
      ? source.presentation
      : {};
    return {
      id,
      name: toText(source.name),
      desc: toText(source.desc),
      kind,
      stackMode,
      maxStacks,
      duration,
      tick: normalizeStatBlock(source.tick, TICK_KEYS, warnings, `${where}.tick`),
      incoming: normalizeStatBlock(source.incoming, INCOMING_KEYS, warnings, `${where}.incoming`),
      combat: normalizeStatBlock(source.combat, COMBAT_MOD_KEYS, warnings, `${where}.combat`),
      reward: normalizeStatBlock(source.reward, REWARD_KEYS, warnings, `${where}.reward`),
      presentation: {
        // 게임과 동일 — badge 기본값은 id 앞 2글자 대문자, 최대 2글자.
        badge: typeof pres.badge === "string" && pres.badge ? pres.badge.slice(0, 2) : id.slice(0, 2).toUpperCase(),
        icon: typeof pres.icon === "string" && pres.icon ? pres.icon : null,
        portraitKey: typeof pres.portraitKey === "string" && pres.portraitKey ? pres.portraitKey : null,
        fx: typeof pres.fx === "string" && pres.fx ? pres.fx : null
      }
    };
  }

  // 게임 normalizeBuffsDoc(하드 실패)과 달리 에디터는 no-throw·수리 우선 —
  // 어떤 입력이든 { doc, warnings } 를 돌려주고, 남은 문제는 validateBuffDoc 이 표시한다.
  function normalizeBuffDoc(value) {
    const warnings = [];
    const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    if (typeof source.buffs !== "undefined" && !Array.isArray(source.buffs)) {
      warnings.push("buffs: 배열이 아님 → 빈 카탈로그로 보정");
    }
    const buffs = Array.isArray(source.buffs)
      ? source.buffs.map((buff, index) => normalizeBuffEntry(buff, index, warnings))
      : [];
    return { doc: { version: 1, buffs }, warnings };
  }

  /* ── 직렬화: 키 순서 고정 + 리프 블록 한 줄 표기 (world/buffs.json 과 동일) ── */

  function inlineBlockJson(block, keys) {
    const parts = keys.map((key) => `${JSON.stringify(key)}: ${JSON.stringify(block[key])}`);
    return `{ ${parts.join(", ")} }`;
  }

  // duration/icon/portraitKey/fx 의 null 은 생략하지 않고 명시적으로 직렬화한다 —
  // serialize(seed) 가 world/buffs.json 과 바이트 단위로 같아야 한다.
  function serializeBuffDoc(doc) {
    const normalized = normalizeBuffDoc(doc).doc;
    const lines = ["{", '  "version": 1,'];
    if (normalized.buffs.length === 0) {
      lines.push('  "buffs": []');
    } else {
      lines.push('  "buffs": [');
      normalized.buffs.forEach((buff, index) => {
        lines.push("    {");
        lines.push(`      "id": ${JSON.stringify(buff.id)},`);
        lines.push(`      "name": ${JSON.stringify(buff.name)},`);
        lines.push(`      "desc": ${JSON.stringify(buff.desc)},`);
        lines.push(`      "kind": ${JSON.stringify(buff.kind)},`);
        lines.push(`      "stackMode": ${JSON.stringify(buff.stackMode)},`);
        lines.push(`      "maxStacks": ${JSON.stringify(buff.maxStacks)},`);
        lines.push(`      "duration": ${JSON.stringify(buff.duration)},`);
        lines.push(`      "tick": ${inlineBlockJson(buff.tick, TICK_KEYS)},`);
        lines.push(`      "incoming": ${inlineBlockJson(buff.incoming, INCOMING_KEYS)},`);
        lines.push(`      "combat": ${inlineBlockJson(buff.combat, COMBAT_MOD_KEYS)},`);
        lines.push(`      "reward": ${inlineBlockJson(buff.reward, REWARD_KEYS)},`);
        lines.push(`      "presentation": ${inlineBlockJson(buff.presentation, PRESENTATION_KEYS)}`);
        lines.push(index < normalized.buffs.length - 1 ? "    }," : "    }");
      });
      lines.push("  ]");
    }
    lines.push("}");
    return `${lines.join("\n")}\n`;
  }

  /* ── 검증 — 정규화가 이미 고친 것 말고, 저장 전에 사람이 고쳐야 할 것 ── */

  function makeIssue(severity, rule, id, path, message) {
    return { severity, rule, ref: { kind: "buff", id, path }, message };
  }

  function allEffectsZero(buff) {
    const blocks = [
      [buff.tick, TICK_KEYS],
      [buff.incoming, INCOMING_KEYS],
      [buff.combat, COMBAT_MOD_KEYS],
      [buff.reward, REWARD_KEYS]
    ];
    return blocks.every(([block, keys]) => {
      const source = block && typeof block === "object" ? block : {};
      return keys.every((key) => toRoundedInteger(source[key], 0) === 0);
    });
  }

  function validateBuffDoc(doc) {
    const issues = [];
    const source = doc && typeof doc === "object" ? doc : {};
    const buffs = Array.isArray(source.buffs)
      ? source.buffs.filter((buff) => buff && typeof buff === "object")
      : [];
    const seenIds = new Set();

    buffs.forEach((buff, index) => {
      const id = toText(buff.id);
      if (!id.trim()) {
        issues.push(makeIssue(
          "error", "빈 버프 id", id, "id",
          `${index + 1}번째 버프의 id가 비어 있습니다.`
        ));
      } else {
        if (seenIds.has(id)) {
          issues.push(makeIssue(
            "error", "중복 버프 id", id, "id",
            `버프 id "${id}"가 중복됩니다. (게임은 카탈로그 전체를 거부)`
          ));
        } else {
          seenIds.add(id);
        }
        if (!BUFF_ID_PATTERN.test(id)) {
          issues.push(makeIssue(
            "error", "잘못된 id 패턴", id, "id",
            `버프 "${id}": id 는 영문자로 시작하고 영문/숫자/-/_ 만 쓸 수 있습니다. (게임은 카탈로그 전체를 거부)`
          ));
        }
      }

      if (!toText(buff.name).trim()) {
        issues.push(makeIssue(
          "warning", "빈 이름", id, "name",
          `버프 "${id || `#${index + 1}`}": 이름이 비어 있습니다.`
        ));
      }

      const maxStacks = buff.maxStacks;
      if (!Number.isInteger(maxStacks) || maxStacks < 1) {
        issues.push(makeIssue(
          "error", "maxStacks 범위", id, "maxStacks",
          `버프 "${id}": maxStacks ${String(maxStacks)}는 1 이상의 정수여야 합니다.`
        ));
      } else if (buff.stackMode === "refresh" && maxStacks > 1) {
        issues.push(makeIssue(
          "warning", "refresh 스택 초과", id, "maxStacks",
          `버프 "${id}": refresh 모드는 중첩되지 않습니다 — 게임이 maxStacks 1 로 강제합니다.`
        ));
      }

      if (allEffectsZero(buff)) {
        issues.push(makeIssue(
          "warning", "효과 없음", id, "tick",
          `버프 "${id}": tick/incoming/combat/reward 가 모두 0 입니다 — 표시만 되고 아무 일도 하지 않습니다.`
        ));
      }

      const pres = buff.presentation && typeof buff.presentation === "object" ? buff.presentation : {};
      if (!toText(pres.badge).trim()) {
        issues.push(makeIssue(
          "warning", "badge 없음", id, "presentation.badge",
          `버프 "${id}": 관제 화면 배지(badge)가 비어 있습니다.`
        ));
      }
    });

    return issues;
  }

  /* ── 복제 / 시드 문서 ─────────────────────────────────────────────── */

  // 게임 normalizeAction 의 중복 id 접미사 패턴과 동일 — "-2", "-3", …
  function duplicateBuffInDoc(doc, id) {
    const source = doc && typeof doc === "object" ? doc : {};
    const buffs = Array.isArray(source.buffs) ? source.buffs : [];
    const target = buffs.find((buff) => buff && buff.id === id);
    if (!target) {
      return null;
    }
    const ids = new Set(buffs.map((buff) => (buff && typeof buff === "object" ? buff.id : "")));
    let n = 2;
    while (ids.has(`${id}-${n}`)) {
      n += 1;
    }
    const clone = deepClone(target);
    clone.id = `${id}-${n}`;
    buffs.splice(buffs.indexOf(target) + 1, 0, clone);
    return clone.id;
  }

  // world/buffs.json 배포 카탈로그와 내용 동일 — 테스트가 바이트 단위로 검증한다.
  function createSeedBuffDoc() {
    return normalizeBuffDoc({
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
    }).doc;
  }

  /* ══════════════════ 2) 전역 API (node 테스트 사용) ══════════════════ */

  globalThis.SignalResidueBuffEditor = {
    BUFFS_URL,
    BUFFS_OVERRIDE_KEY,
    BUFF_EDITOR_DRAFT_KEY,
    TICK_KEYS: TICK_KEYS.slice(),
    INCOMING_KEYS: INCOMING_KEYS.slice(),
    COMBAT_MOD_KEYS: COMBAT_MOD_KEYS.slice(),
    REWARD_KEYS: REWARD_KEYS.slice(),
    STACK_MODES: STACK_MODES.slice(),
    KINDS: KINDS.slice(),
    normalizeBuffDoc,
    serializeBuffDoc,
    validateBuffDoc,
    createSeedBuffDoc,
    duplicateBuffInDoc,
    deepClone
  };

  if (typeof document === "undefined") {
    return;
  }

  /* ══════════════════════ 3) DOM 와이어링 ══════════════════════ */

  const els = {
    statusLabel: document.getElementById("statusLabel"),
    importFileInput: document.getElementById("importFileInput"),
    exportJsonButton: document.getElementById("exportJsonButton"),
    previewSaveButton: document.getElementById("previewSaveButton"),
    previewClearButton: document.getElementById("previewClearButton"),
    reloadFileButton: document.getElementById("reloadFileButton"),
    validationToggle: document.getElementById("validationToggle"),
    validationDropdown: document.getElementById("validationDropdown"),
    errorBadge: document.getElementById("errorBadge"),
    warningBadge: document.getElementById("warningBadge"),
    validationList: document.getElementById("validationList"),
    buffList: document.getElementById("buffList"),
    addBuffButton: document.getElementById("addBuffButton"),
    duplicateBuffButton: document.getElementById("duplicateBuffButton"),
    deleteBuffButton: document.getElementById("deleteBuffButton"),
    inspectorPanel: document.getElementById("inspectorPanel"),
    inspectorBody: document.getElementById("inspectorBody")
  };

  const state = {
    doc: normalizeBuffDoc(null).doc,
    selectedId: null,
    validationResults: [],
    loadWarnings: [],
    dirty: false,
    loadedFrom: "",
    statusMessage: "준비 중…"
  };

  let autosaveTimer = null;
  let validationOpen = false;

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

  function selectedBuff() {
    if (state.selectedId === null) {
      return null;
    }
    return state.doc.buffs.find((buff) => buff.id === state.selectedId) || null;
  }

  function issuesFor(id) {
    return state.validationResults.filter((issue) => issue.ref.id === id);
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

  function nextBuffId() {
    const ids = new Set(state.doc.buffs.map((buff) => buff.id));
    let index = 1;
    while (ids.has(`buff-${index}`)) {
      index += 1;
    }
    return `buff-${index}`;
  }

  /* ── 상태 변경 파이프라인 (mutate / autosave) ──────────────────────── */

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
      safeSetItem(BUFF_EDITOR_DRAFT_KEY, JSON.stringify({
        savedAt: new Date().toISOString(),
        doc: state.doc
      }));
    }, 800);
  }

  function runValidation() {
    state.validationResults = validateBuffDoc(state.doc);
  }

  function commitMutation(options = {}) {
    state.dirty = true;
    scheduleAutosave();
    runValidation();
    renderAll(options);
  }

  function mutate(label, fn, options = {}) {
    fn(state.doc);
    void label;
    commitMutation(options);
  }

  function setStatus(message) {
    state.statusMessage = message;
    renderStatus();
  }

  /* ── 렌더링 ─────────────────────────────────────────────────────────── */

  function renderAll(options = {}) {
    renderStatus();
    renderValidation();
    renderBuffList();
    if (options.skipInspector !== true) {
      renderInspector();
    }
  }

  function renderStatus() {
    els.statusLabel.textContent = state.statusMessage + (state.dirty ? " ●" : "");
    els.statusLabel.classList.toggle("is-dirty", state.dirty);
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
        || `<p class="validation-empty">문제 없음 — 카탈로그가 계약을 만족합니다.</p>`;
      return;
    }
    els.validationList.innerHTML = loadNotesHtml + state.validationResults.map((issue) => `
      <button type="button" class="validation-item is-${issue.severity}"
        data-ref-id="${escapeHtml(issue.ref.id)}"
        data-ref-path="${escapeHtml(issue.ref.path || "")}">
        <strong>[${issue.severity === "error" ? "오류" : "경고"}] ${escapeHtml(issue.rule)}</strong>
        <span>${escapeHtml(issue.message)}</span>
      </button>
    `).join("");
  }

  function renderBuffList() {
    if (state.doc.buffs.length === 0) {
      els.buffList.innerHTML = `<p class="list-empty">버프가 없습니다 — "+ 버프 추가"로 시작하세요.</p>`;
      return;
    }
    els.buffList.innerHTML = state.doc.buffs.map((buff) => {
      const severity = worstSeverity(issuesFor(buff.id));
      const selected = buff.id === state.selectedId;
      const badge = toText(buff.presentation && buff.presentation.badge) || "··";
      return `
        <button type="button" class="buff-row${selected ? " is-selected" : ""}"
          data-buff-id="${escapeHtml(buff.id)}">
          <span class="buff-badge is-${buff.kind === "debuff" ? "debuff" : "buff"}">${escapeHtml(badge)}</span>
          <span class="buff-row-main">
            <span class="buff-row-name">${escapeHtml(buff.name || "(이름 없음)")}${severity ? `<span class="severity-dot is-${severity}" title="${severity === "error" ? "오류" : "경고"}"></span>` : ""}</span>
            <span class="buff-row-id">${escapeHtml(buff.id || "(id 없음)")}</span>
          </span>
          <span class="kind-pill is-${buff.kind === "debuff" ? "debuff" : "buff"}">${buff.kind === "debuff" ? "DEBUFF" : "BUFF"}</span>
        </button>
      `;
    }).join("");
  }

  const STAT_LABELS = {
    hp: "HP",
    mind: "정신력",
    parts: "부품",
    power: "전력",
    clue: "단서",
    hpTakenPct: "받는 HP 피해 %",
    mindTakenPct: "받는 정신 피해 %",
    bulletDamagePct: "탄막 피해 %",
    contactDamagePct: "접촉 피해 %"
  };

  // world-editor 의 effectsGridHtml 대응 — 4개 수치 블록이 같은 빌더를 공유한다.
  function statGridHtml(block, keys, group) {
    const source = block && typeof block === "object" ? block : {};
    return `
      <div class="effects-grid cols-${keys.length}">
        ${keys.map((key) => `
          <label>
            <span>${escapeHtml(STAT_LABELS[key] || key)}</span>
            <input type="number" step="1" value="${toRoundedInteger(source[key], 0)}"
              data-stat-group="${group}" data-stat-key="${key}">
          </label>
        `).join("")}
      </div>
    `;
  }

  function renderInspector() {
    const buff = selectedBuff();
    if (!buff) {
      els.inspectorBody.innerHTML = `<p class="inspector-empty">왼쪽 목록에서 버프를 선택하거나 새 버프를 추가하세요.</p>`;
      return;
    }
    const permanent = buff.duration === null;
    const pres = buff.presentation || {};
    els.inspectorBody.innerHTML = `
      <label class="field">
        <span>id (게임 로그·data-* 속성에 들어갑니다 — 영문자 시작, 영문/숫자/-/_)</span>
        <input type="text" data-field="id" value="${escapeHtml(buff.id)}">
      </label>
      <label class="field">
        <span>이름</span>
        <input type="text" data-field="name" value="${escapeHtml(buff.name)}">
      </label>
      <label class="field">
        <span>설명 (관제 UI 툴팁)</span>
        <textarea data-field="desc" spellcheck="false">${escapeHtml(buff.desc)}</textarea>
      </label>
      <div class="field-grid">
        <label class="field">
          <span>종류 (kind)</span>
          <select data-field="kind">
            <option value="buff"${buff.kind !== "debuff" ? " selected" : ""}>buff — 이로움</option>
            <option value="debuff"${buff.kind === "debuff" ? " selected" : ""}>debuff — 해로움</option>
          </select>
        </label>
        <label class="field">
          <span>중첩 방식 (stackMode)</span>
          <select data-field="stackMode">
            <option value="stack"${buff.stackMode === "stack" ? " selected" : ""}>stack — 중첩 누적</option>
            <option value="refresh"${buff.stackMode !== "stack" ? " selected" : ""}>refresh — 갱신만 (1중첩)</option>
          </select>
        </label>
      </div>
      <div class="field-grid">
        <label class="field">
          <span>최대 중첩 (maxStacks)</span>
          <input type="number" step="1" min="1" data-field="maxStacks" value="${escapeHtml(String(buff.maxStacks))}">
        </label>
        <div class="field">
          <span>지속 슬롯 (duration)</span>
          <div class="duration-row">
            <input type="number" step="1" min="1" data-field="duration"
              value="${permanent ? 1 : escapeHtml(String(buff.duration))}"${permanent ? " disabled" : ""}>
            <label class="checkbox-inline">
              <input type="checkbox" data-field="permanent"${permanent ? " checked" : ""}>
              <span>영구 (선택지로만 해제)</span>
            </label>
          </div>
        </div>
      </div>
      <h3 class="section-title">슬롯당 스탯 변화 (tick · 중첩당)</h3>
      ${statGridHtml(buff.tick, TICK_KEYS, "tick")}
      <h3 class="section-title">받는 피해 (incoming · 중첩당 가산 %)</h3>
      ${statGridHtml(buff.incoming, INCOMING_KEYS, "incoming")}
      <h3 class="section-title">전투 피해 (combat · 중첩당 가산 %)</h3>
      ${statGridHtml(buff.combat, COMBAT_MOD_KEYS, "combat")}
      <h3 class="section-title">획득 보너스 (reward · 중첩당 +N)</h3>
      ${statGridHtml(buff.reward, REWARD_KEYS, "reward")}
      <h3 class="section-title">표시 (presentation)</h3>
      <div class="field-grid">
        <label class="field">
          <span>배지 (badge — 최대 2글자)</span>
          <input type="text" maxlength="2" data-field="badge" value="${escapeHtml(toText(pres.badge))}">
        </label>
        <label class="field">
          <span>아이콘 경로 (icon — 비우면 없음)</span>
          <input type="text" data-field="icon" value="${escapeHtml(toText(pres.icon))}" placeholder="예: assets/buff-menhera.png">
        </label>
      </div>
      <div class="field-grid">
        <label class="field">
          <span>초상 키 (portraitKey)</span>
          <input type="text" data-field="portraitKey" value="${escapeHtml(toText(pres.portraitKey))}">
        </label>
        <label class="field">
          <span>연출 키 (fx)</span>
          <input type="text" data-field="fx" value="${escapeHtml(toText(pres.fx))}">
        </label>
      </div>
    `;
  }

  /* ── 검증 드롭다운 토글 ────────────────────────────────────────────── */

  function closeValidationPanel() {
    validationOpen = false;
    els.validationDropdown.hidden = true;
    els.validationToggle.setAttribute("aria-expanded", "false");
  }

  function toggleValidationPanel() {
    if (validationOpen) {
      closeValidationPanel();
      return;
    }
    validationOpen = true;
    runValidation();
    renderValidation();
    els.validationDropdown.hidden = false;
    els.validationToggle.setAttribute("aria-expanded", "true");
  }

  function dismissTransientPanels(event) {
    if (validationOpen
      && !els.validationDropdown.contains(event.target)
      && !els.validationToggle.contains(event.target)) {
      closeValidationPanel();
    }
  }

  /* ── 편집 오퍼레이션 ───────────────────────────────────────────────── */

  function selectBuff(id) {
    state.selectedId = id;
    renderAll();
  }

  function addBuff() {
    const id = nextBuffId();
    mutate("버프 추가", (doc) => {
      const warnings = [];
      doc.buffs.push(normalizeBuffEntry({
        id,
        name: "새 버프",
        desc: "",
        kind: "buff",
        stackMode: "refresh",
        maxStacks: 1,
        duration: null
      }, doc.buffs.length, warnings));
    });
    selectBuff(id);
    setStatus(`버프 추가: ${id}`);
  }

  function duplicateSelectedBuff() {
    const buff = selectedBuff();
    if (!buff) {
      return;
    }
    let newId = null;
    mutate("버프 복제", (doc) => {
      newId = duplicateBuffInDoc(doc, buff.id);
    });
    if (newId) {
      selectBuff(newId);
      setStatus(`버프 복제: ${buff.id} → ${newId}`);
    }
  }

  function deleteSelectedBuff() {
    const buff = selectedBuff();
    if (!buff) {
      return;
    }
    if (!window.confirm(`버프 "${buff.id}" (${buff.name || "이름 없음"})을(를) 삭제할까요?`)) {
      return;
    }
    const index = state.doc.buffs.indexOf(buff);
    mutate("버프 삭제", (doc) => {
      doc.buffs = doc.buffs.filter((entry) => entry !== buff);
    });
    const fallback = state.doc.buffs[Math.min(index, state.doc.buffs.length - 1)] || null;
    state.selectedId = fallback ? fallback.id : null;
    renderAll();
    setStatus(`버프 삭제: ${buff.id}`);
  }

  function commitIdChange(rawValue) {
    const buff = selectedBuff();
    if (!buff) {
      return;
    }
    const trimmed = toText(rawValue).trim();
    if (trimmed === buff.id) {
      renderInspector();
      return;
    }
    const oldId = buff.id;
    // 중복·패턴 위반은 막지 않고 그대로 반영한다 — validateBuffDoc 이 오류로 표시한다.
    buff.id = trimmed;
    state.selectedId = trimmed;
    commitMutation();
    setStatus(`id 변경: ${oldId || "(비어 있음)"} → ${trimmed || "(비어 있음)"}`);
  }

  /* ── 인스펙터 위임 이벤트 ──────────────────────────────────────────── */

  function onInspectorInput(event) {
    const target = event.target;
    const buff = selectedBuff();
    if (!buff) {
      return;
    }
    const field = target.dataset.field;

    if (field === "id") {
      return; /* change 시점에 처리 */
    }
    if (field === "name" || field === "desc") {
      mutate("필드 수정", () => {
        buff[field] = target.value;
      }, { skipInspector: true });
      return;
    }
    if (field === "badge" || field === "icon" || field === "portraitKey" || field === "fx") {
      mutate("표시 수정", () => {
        if (!buff.presentation || typeof buff.presentation !== "object") {
          buff.presentation = { badge: "", icon: null, portraitKey: null, fx: null };
        }
        if (field === "badge") {
          buff.presentation.badge = target.value.slice(0, 2); // 게임 계약: 최대 2글자
        } else {
          buff.presentation[field] = target.value ? target.value : null; // 게임 계약: 문자열|null
        }
      }, { skipInspector: true });
      return;
    }
    const statGroup = target.dataset.statGroup;
    const statKey = target.dataset.statKey;
    if (statGroup && statKey) {
      mutate("효과 수정", () => {
        if (!buff[statGroup] || typeof buff[statGroup] !== "object") {
          buff[statGroup] = {};
        }
        buff[statGroup][statKey] = toRoundedInteger(target.value, 0);
      }, { skipInspector: true });
    }
  }

  function onInspectorChange(event) {
    const target = event.target;
    const buff = selectedBuff();
    if (!buff) {
      return;
    }
    const field = target.dataset.field;
    if (field === "id") {
      commitIdChange(target.value);
      return;
    }
    if (field === "kind") {
      mutate("kind 변경", () => {
        buff.kind = target.value === "debuff" ? "debuff" : "buff";
      });
      return;
    }
    if (field === "stackMode") {
      mutate("stackMode 변경", () => {
        buff.stackMode = target.value === "stack" ? "stack" : "refresh";
      });
      return;
    }
    if (field === "maxStacks") {
      // 반올림만 하고 1 로 클램프하지 않는다 — 범위 밖 값은 검증 패널이 오류로 알려 준다.
      mutate("maxStacks 변경", () => {
        buff.maxStacks = toRoundedInteger(target.value, 1);
      });
      return;
    }
    if (field === "duration") {
      mutate("duration 변경", () => {
        buff.duration = Math.max(1, toRoundedInteger(target.value, 1));
      });
      return;
    }
    if (field === "permanent") {
      mutate("영구 전환", () => {
        buff.duration = target.checked ? null : 1;
      });
      return;
    }
    if (target.dataset.statGroup) {
      /* input 단계에서 doc 반영 완료 — 포커스 보호를 위해 인스펙터는 유지. */
      runValidation();
      renderAll({ skipInspector: true });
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
    closeValidationPanel();
    state.doc = doc;
    state.selectedId = doc.buffs.length > 0 ? doc.buffs[0].id : null;
    state.dirty = options.markDirty === true;
    state.loadedFrom = sourceLabel;
    state.loadWarnings = Array.isArray(options.warnings) ? options.warnings : [];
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
    const { doc, warnings } = normalizeBuffDoc(parsed);
    applyLoadedDoc(doc, `import:${file.name}`, { markDirty: true, warnings });
    setStatus(warnings.length > 0
      ? `가져옴: ${file.name} — 정규화 보정 ${warnings.length}건 (검증 패널 참고)`
      : `가져옴: ${file.name}`);
  }

  async function loadFromBuffsFile(options = {}) {
    cancelAutosave(); // fetch 대기 중 만료되는 autosave 가 버린 임시본을 다시 쓰지 않도록
    const response = await fetch(BUFFS_URL, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    const parsed = await response.json();
    safeRemoveItem(BUFF_EDITOR_DRAFT_KEY);
    const { doc, warnings } = normalizeBuffDoc(parsed);
    applyLoadedDoc(doc, BUFFS_URL, { warnings });
    setStatus(options.statusMessage || "world/buffs.json 불러옴");
  }

  function exportJson() {
    const errors = errorCount();
    if (errors > 0 && !window.confirm(`오류 ${errors}건이 있습니다. 그대로 내보낼까요?`)) {
      return;
    }
    downloadBlob("buffs.json", serializeBuffDoc(state.doc), "application/json");
    setStatus("buffs.json 내보냄");
  }

  function savePreviewOverride() {
    if (safeSetItem(BUFFS_OVERRIDE_KEY, serializeBuffDoc(state.doc))) {
      const errors = errorCount();
      // 게임 normalizeBuffsDoc 은 id 불량/중복이면 카탈로그 전체를 거부하고
      // 배포 파일로 조용히 되돌아간다 — "게임이 읽습니다"라고 단언하지 않는다.
      setStatus(errors > 0
        ? `미리보기 저장됨 (오류 ${errors}건 — 게임이 카탈로그를 거부할 수 있음)`
        : "미리보기 저장됨 — 게임이 override를 읽습니다");
    } else {
      setStatus("미리보기 저장 실패 (localStorage 사용 불가)");
    }
  }

  function clearPreviewOverride() {
    safeRemoveItem(BUFFS_OVERRIDE_KEY);
    setStatus("미리보기 해제됨 — 게임이 world/buffs.json을 읽습니다");
  }

  /* ── 검증 목록 클릭 → 이동 ─────────────────────────────────────────── */

  function onValidationClick(event) {
    const item = event.target.closest(".validation-item[data-ref-id]");
    if (!item) {
      return;
    }
    const id = item.dataset.refId;
    if (!state.doc.buffs.some((buff) => buff.id === id)) {
      return;
    }
    closeValidationPanel(); // 드롭다운에서 항목으로 이동했으니 닫는다.
    selectBuff(id);
  }

  /* ── 이벤트 배선 ───────────────────────────────────────────────────── */

  function wireEvents() {
    els.validationToggle.addEventListener("click", toggleValidationPanel);
    els.exportJsonButton.addEventListener("click", exportJson);
    els.previewSaveButton.addEventListener("click", savePreviewOverride);
    els.previewClearButton.addEventListener("click", clearPreviewOverride);
    els.addBuffButton.addEventListener("click", addBuff);
    els.duplicateBuffButton.addEventListener("click", duplicateSelectedBuff);
    els.deleteBuffButton.addEventListener("click", deleteSelectedBuff);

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
        await loadFromBuffsFile({ statusMessage: "world/buffs.json 다시 불러옴" });
      } catch (error) {
        window.alert(`world/buffs.json을 불러올 수 없습니다: ${error.message}`);
      }
    });

    els.buffList.addEventListener("click", (event) => {
      const row = event.target.closest(".buff-row");
      if (row) {
        selectBuff(row.dataset.buffId);
      }
    });

    els.validationList.addEventListener("click", onValidationClick);

    els.inspectorPanel.addEventListener("input", onInspectorInput);
    els.inspectorPanel.addEventListener("change", onInspectorChange);

    // 드롭다운은 바깥을 누르면 닫힌다 (해당 트리거/내용물 위는 예외).
    document.addEventListener("pointerdown", dismissTransientPanels);

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && validationOpen) {
        closeValidationPanel();
      }
    });
  }

  /* ── 부트 ──────────────────────────────────────────────────────────── */

  async function boot() {
    const overrideSuffix = safeGetItem(BUFFS_OVERRIDE_KEY) !== null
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
        const { doc, warnings } = normalizeBuffDoc(parsed);
        applyLoadedDoc(doc, docParam, { warnings });
        setStatus(`불러옴: ${docParam}${overrideSuffix}`);
        return;
      } catch (error) {
        window.alert(`?doc= 자동 로드 실패: ${error.message}`);
      }
    }

    const draftRaw = safeGetItem(BUFF_EDITOR_DRAFT_KEY);
    if (draftRaw) {
      try {
        const draft = JSON.parse(draftRaw);
        if (draft && typeof draft === "object" && draft.doc) {
          if (keepDirtyDoc()) {
            return;
          }
          applyLoadedDoc(normalizeBuffDoc(draft.doc).doc, "draft", { markDirty: true });
          setStatus(`임시 저장본 복원됨${overrideSuffix}`);
          return;
        }
      } catch (error) {
        safeRemoveItem(BUFF_EDITOR_DRAFT_KEY);
      }
    }

    try {
      const response = await fetch(BUFFS_URL, { cache: "no-store" });
      if (response.ok) {
        const parsed = await response.json();
        if (keepDirtyDoc()) {
          return;
        }
        const { doc, warnings } = normalizeBuffDoc(parsed);
        applyLoadedDoc(doc, BUFFS_URL, { warnings });
        setStatus(`world/buffs.json 불러옴${overrideSuffix}`);
        return;
      }
    } catch (error) {
      /* 파일 없음 — 시드로 진행 */
    }

    if (keepDirtyDoc()) {
      return;
    }
    applyLoadedDoc(createSeedBuffDoc(), "seed");
    setStatus(`world/buffs.json 없음 — 배포 카탈로그 시드로 시작${overrideSuffix}`);
  }

  wireEvents();
  renderAll();
  boot();
})();

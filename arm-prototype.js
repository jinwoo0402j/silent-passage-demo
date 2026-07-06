(function () {
  "use strict";

  // ---- Nicer copy for computed status judgments, keyed by param ----
  const STATUS_COPY = {
    armCollapsed: (label) => ({ title: `${label} 붕괴`, desc: "무결성 0. 이 팔로는 싸울 수 없다.", sev: "crisis" }),
    armLimit: (label) => ({ title: `${label} 한계`, desc: "다음 충격에 붕괴할 수 있다.", sev: "warn" }),
    dualCollapse: { title: "양팔 붕괴", desc: "전투 불능. 수리하거나, 남의 팔을 취하거나, 무너진다.", sev: "crisis" },
    burden: {
      pain: { title: "통증 임계", desc: "신호가 판단을 덮는다.", sev: "crisis" },
      guilt: { title: "죄책 임계", desc: "손이 무거워진다.", sev: "crisis" },
      identityDrift: { title: "자아 이탈 심화", desc: "내가 누구의 손으로 그녀를 만졌는지 흐려진다.", sev: "crisis" },
      memoryResidue: { title: "기억 잔류 과다", desc: "남의 기억이 내 것처럼 새어나온다.", sev: "crisis" },
      stress: { title: "과부하", desc: "연산이 흔들린다.", sev: "crisis" },
      dependence: { title: "의존 심화", desc: "빌린 힘 없이는 서지 못한다.", sev: "crisis" }
    },
    resource: {
      combatEfficiency: { title: "전투력 고갈", desc: "다음 교전을 버티기 어렵다.", sev: "crisis" },
      trust: { title: "신뢰 붕괴", desc: "그녀가 너를 낯설게 본다.", sev: "crisis" },
      stability: { title: "불안정", desc: "시스템이 오래 버티지 못한다.", sev: "crisis" }
    }
  };

  // Per-location background art (used when a scene has no explicit image).
  const LOCATION_IMAGE = {
    "쉘터": "assets/backgrounds/shelter_bg.png",
    "옥상": "assets/backgrounds/title-flooded-city-dawn.png",
    "침수 도시": "assets/backgrounds/title-flooded-city-dawn.png",
    "임시 다리": "assets/backgrounds/title-flooded-city-dawn.png"
  };

  const state = {
    scenario: null,
    paramByKey: new Map(),
    sceneById: new Map(),
    values: {},
    flags: new Set(),
    currentId: null,
    route: [],
    log: [],
    history: [],
    aftermath: null,
    endedId: null,
    lastDeltas: {}
  };

  const els = {};
  const IDS = [
    "titleLabel", "runPill", "backButton", "restartButton",
    "sceneFrame", "sceneImage", "sceneFallback", "sceneFallbackTag",
    "locationLabel", "stepLabel", "sceneTag", "sceneTitle", "crisisRow",
    "lineList", "aftermath", "aftermathText", "aftermathDeltas", "choiceList",
    "armGrid", "armStatePill", "resourceList", "burdenList",
    "statusList", "statusCountPill", "flagList", "flagCountPill",
    "routeList", "eventLog",
    "endingScreen", "endingEyebrow", "endingTitle", "endingText", "endingSummary", "endingRestart"
  ];

  // ---------------------------------------------------------------- load

  function num(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }

  function normalizeScenario(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const meta = source.meta && typeof source.meta === "object" ? source.meta : {};
    const params = (Array.isArray(source.params) ? source.params : []).map((p, i) => {
      const min = num(p.min, 0);
      const max = Math.max(min, num(p.max, 10));
      return {
        key: String(p.key || `param-${i}`),
        label: String(p.label || p.key || `P${i}`),
        init: clampTo(num(p.init, min), min, max),
        min, max,
        kind: ["arm", "resource", "burden"].includes(p.kind) ? p.kind : "resource",
        desc: typeof p.desc === "string" ? p.desc : ""
      };
    });
    const scenes = (Array.isArray(source.scenes) ? source.scenes : []).map((s, i) => normalizeScene(s, i));
    const endings = (Array.isArray(source.endings) ? source.endings : []).map((e, i) => ({
      id: String(e.id || `end-${i}`),
      title: String(e.title || "엔딩"),
      priority: num(e.priority, 0),
      when: Array.isArray(e.when) ? e.when.filter(isCond) : [],
      fromScene: e.fromScene ? String(e.fromScene) : null,
      text: Array.isArray(e.text) ? e.text.map(String) : (e.text ? [String(e.text)] : [])
    }));
    return {
      meta: {
        title: String(meta.title || "신체 · 팔 프로토타입"),
        subtitle: String(meta.subtitle || ""),
        intro: Array.isArray(meta.intro) ? meta.intro.map(String) : []
      },
      params,
      startId: source.startId ? String(source.startId) : (scenes[0] ? scenes[0].id : null),
      scenes,
      endings
    };
  }

  function normalizeScene(s, i) {
    const source = s && typeof s === "object" ? s : {};
    return {
      id: String(source.id || `scene-${i}`),
      title: String(source.title || source.id || `장면 ${i + 1}`),
      location: typeof source.location === "string" ? source.location : "",
      tag: typeof source.tag === "string" ? source.tag : "",
      image: typeof source.image === "string" ? source.image : "",
      lines: (Array.isArray(source.lines) ? source.lines : []).map((l) => ({
        speaker: String((l && l.speaker) || "나레이션"),
        text: String((l && l.text) || "")
      })),
      choices: (Array.isArray(source.choices) ? source.choices : []).map(normalizeChoice),
      auto: source.auto ? String(source.auto) : null,
      terminal: source.terminal === true
    };
  }

  function normalizeChoice(c) {
    const source = c && typeof c === "object" ? c : {};
    return {
      text: String(source.text || "(빈 선택지)"),
      subtext: typeof source.subtext === "string" ? source.subtext : "",
      requires: Array.isArray(source.requires) ? source.requires.filter(isCond) : [],
      requireFlags: strArray(source.requireFlags),
      effects: (Array.isArray(source.effects) ? source.effects : [])
        .filter((e) => e && typeof e.target === "string" && Number.isFinite(e.delta))
        .map((e) => ({ target: String(e.target), delta: e.delta })),
      setTargets: (Array.isArray(source.setTargets) ? source.setTargets : [])
        .filter((t) => t && typeof t.target === "string" && Number.isFinite(t.value))
        .map((t) => ({ target: String(t.target), value: t.value })),
      setFlags: strArray(source.setFlags),
      clearFlags: strArray(source.clearFlags),
      resultLine: typeof source.resultLine === "string" ? source.resultLine : "",
      goto: source.goto ? String(source.goto) : null
    };
  }

  function isCond(c) {
    return c && typeof c.target === "string" &&
      ["gte", "lte", "gt", "lt", "eq"].includes(c.op) &&
      Number.isFinite(c.value);
  }

  function strArray(value) {
    return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
  }

  function clampTo(v, min, max) {
    if (!Number.isFinite(v)) return min;
    return Math.min(max, Math.max(min, v));
  }

  function clampParam(key, v) {
    const p = state.paramByKey.get(key);
    if (!p) return v;
    return clampTo(v, p.min, p.max);
  }

  function validateReferences(scenario) {
    const warnings = [];
    const ids = new Set();
    const dupes = new Set();
    scenario.scenes.forEach((s) => {
      if (ids.has(s.id)) dupes.add(s.id);
      else ids.add(s.id);
    });
    dupes.forEach((id) => warnings.push(`중복 scene id "${id}" — 마지막 정의만 사용되고 이전 장면은 도달 불가`));

    const paramKeys = new Set(scenario.params.map((p) => p.key));
    const checkTarget = (target, where) => {
      if (!paramKeys.has(target)) warnings.push(`${where}: 알 수 없는 param target "${target}"`);
    };

    if (!scenario.startId || !ids.has(scenario.startId)) {
      warnings.push(`startId "${scenario.startId}" 없음`);
    }
    scenario.scenes.forEach((scene) => {
      scene.choices.forEach((choice) => {
        if (choice.goto && !ids.has(choice.goto)) {
          warnings.push(`${scene.id}: 깨진 goto "${choice.goto}"`);
        }
        choice.effects.forEach((e) => checkTarget(e.target, `${scene.id} 선택지 "${choice.text}" effect`));
        choice.setTargets.forEach((t) => checkTarget(t.target, `${scene.id} 선택지 "${choice.text}" setTarget`));
        choice.requires.forEach((c) => checkTarget(c.target, `${scene.id} 선택지 "${choice.text}" requires`));
      });
      if (scene.auto && !ids.has(scene.auto)) {
        warnings.push(`${scene.id}: 깨진 auto "${scene.auto}"`);
      }
      if (!scene.terminal && !scene.choices.length && !scene.auto) {
        warnings.push(`${scene.id}: 진행 불가(선택/auto/terminal 없음)`);
      }
    });
    const armCount = scenario.params.filter((p) => p.kind === "arm").length;
    if (armCount < 2) {
      warnings.push(`arm 종류(kind:"arm") 파라미터가 ${armCount}개 — 팔 시스템에는 최소 2개 필요`);
    }
    scenario.endings.forEach((e) => {
      if (e.fromScene && !ids.has(e.fromScene)) warnings.push(`엔딩 ${e.id}: 깨진 fromScene "${e.fromScene}"`);
      e.when.forEach((c) => checkTarget(c.target, `엔딩 ${e.id} when`));
    });
    return warnings;
  }

  // ---------------------------------------------------------------- run

  function resetValues() {
    state.values = {};
    state.paramByKey.forEach((p, key) => { state.values[key] = p.init; });
  }

  function sceneById(id) {
    return state.sceneById.get(id) || null;
  }

  function currentScene() {
    return sceneById(state.currentId);
  }

  function restart() {
    resetValues();
    state.flags = new Set();
    state.route = [];
    state.log = [];
    state.history = [];
    state.aftermath = null;
    state.endedId = null;
    state.lastDeltas = {};
    hideEnding();
    intro();
    enterScene(state.scenario.startId, "start");
    renderAll();
  }

  function intro() {
    (state.scenario.meta.intro || []).forEach((line) => addLog("도입", line));
  }

  function enterScene(id, reason) {
    const scene = sceneById(id);
    if (!scene) {
      addLog("이동 실패", id || "(빈 target)", true);
      return;
    }
    // Non-choice transitions apply no effects, so they must not carry over the
    // previous choice's delta flash or aftermath strip.
    if (reason !== "choice") {
      state.lastDeltas = {};
      state.aftermath = null;
    }
    state.currentId = scene.id;
    state.route.push({ id: scene.id, title: scene.title, reason });
    addLog(reason === "start" ? "시작" : "진입", `${scene.id} — ${scene.title}`);
    if (scene.terminal) {
      resolveTerminalEnding(scene);
    }
  }

  function snapshot() {
    return {
      values: Object.assign({}, state.values),
      flags: [...state.flags],
      currentId: state.currentId,
      route: state.route.map((r) => Object.assign({}, r)),
      log: state.log.map((l) => Object.assign({}, l)),
      aftermath: state.aftermath ? deepAftermath(state.aftermath) : null,
      endedId: state.endedId,
      lastDeltas: Object.assign({}, state.lastDeltas)
    };
  }

  function deepAftermath(a) {
    return { text: a.text, result: a.result, deltas: a.deltas.map((d) => Object.assign({}, d)) };
  }

  function restore(snap) {
    state.values = Object.assign({}, snap.values);
    state.flags = new Set(snap.flags);
    state.currentId = snap.currentId;
    state.route = snap.route.map((r) => Object.assign({}, r));
    state.log = snap.log.map((l) => Object.assign({}, l));
    state.aftermath = snap.aftermath ? deepAftermath(snap.aftermath) : null;
    state.endedId = snap.endedId;
    // Restored view is a settled state, not a fresh mutation — no delta flash.
    state.lastDeltas = {};
    if (state.endedId) {
      const ending = state.scenario.endings.find((e) => e.id === state.endedId);
      if (ending) showEnding(ending, false); else hideEnding();
    } else {
      hideEnding();
    }
    renderAll();
  }

  function addLog(title, detail, danger) {
    state.log.unshift({ title, detail, danger: !!danger, step: state.route.length });
    if (state.log.length > 80) state.log.length = 80;
  }

  function evalCond(cond) {
    const v = state.values[cond.target];
    if (typeof v !== "number") return false;
    switch (cond.op) {
      case "gte": return v >= cond.value;
      case "lte": return v <= cond.value;
      case "gt": return v > cond.value;
      case "lt": return v < cond.value;
      case "eq": return v === cond.value;
      default: return false;
    }
  }

  function choiceLock(choice) {
    const reasons = [];
    choice.requires.forEach((cond) => {
      if (!evalCond(cond)) {
        const p = state.paramByKey.get(cond.target);
        reasons.push(`${p ? p.label : cond.target} ${opWord(cond.op)}${cond.value}`);
      }
    });
    choice.requireFlags.forEach((flag) => {
      if (!state.flags.has(flag)) reasons.push(`플래그:${flag}`);
    });
    if (choice.goto && !sceneById(choice.goto)) reasons.push("깨진 경로");
    return reasons;
  }

  function opWord(op) {
    return { gte: "≥", lte: "≤", gt: ">", lt: "<", eq: "=" }[op] || op;
  }

  function applyChoice(choice) {
    const before = Object.assign({}, state.values);
    choice.effects.forEach((e) => {
      if (!state.paramByKey.has(e.target)) return;
      state.values[e.target] = clampParam(e.target, (state.values[e.target] || 0) + e.delta);
    });
    choice.setTargets.forEach((t) => {
      if (!state.paramByKey.has(t.target)) return;
      state.values[t.target] = clampParam(t.target, t.value);
    });
    choice.setFlags.forEach((f) => state.flags.add(f));
    choice.clearFlags.forEach((f) => state.flags.delete(f));

    const deltas = [];
    state.paramByKey.forEach((p, key) => {
      const diff = (state.values[key] || 0) - (before[key] || 0);
      if (diff !== 0) deltas.push({ key, label: p.label, diff, to: state.values[key] });
    });
    state.lastDeltas = {};
    deltas.forEach((d) => { state.lastDeltas[d.key] = d.diff; });
    return deltas;
  }

  function choose(index) {
    if (state.endedId) return;
    const scene = currentScene();
    const choice = scene && scene.choices[index];
    if (!choice) return;
    if (choiceLock(choice).length) return;

    state.history.push(snapshot());
    const deltas = applyChoice(choice);
    state.aftermath = { text: choice.text, result: choice.resultLine, deltas };
    addLog("선택", choice.text);

    // hard threshold endings pre-empt navigation
    const thresholdEnding = pickThresholdEnding();
    if (thresholdEnding) {
      showEnding(thresholdEnding, true);
      renderAll();
      return;
    }

    if (choice.goto && sceneById(choice.goto)) {
      enterScene(choice.goto, "choice");
    } else if (choice.goto) {
      addLog("이동 실패", choice.goto, true);
    }
    renderAll();
  }

  function advanceAuto() {
    if (state.endedId) return;
    const scene = currentScene();
    if (!scene || !scene.auto) return;
    state.history.push(snapshot());
    addLog("계속", scene.auto);
    enterScene(scene.auto, "auto");
    renderAll();
  }

  function pickThresholdEnding() {
    const candidates = state.scenario.endings
      .filter((e) => e.when.length > 0 && e.when.every(evalCond));
    if (!candidates.length) return null;
    return candidates.sort((a, b) => b.priority - a.priority)[0];
  }

  function resolveTerminalEnding(scene) {
    let ending = state.scenario.endings.find((e) => e.fromScene === scene.id);
    if (!ending) {
      ending = {
        id: `terminal-${scene.id}`,
        title: scene.title,
        priority: 0,
        when: [],
        fromScene: scene.id,
        text: scene.lines.map((l) => l.text).filter(Boolean)
      };
    }
    showEnding(ending, true);
  }

  function back() {
    const prev = state.history.pop();
    if (prev) restore(prev);
  }

  // ---------------------------------------------------------------- status

  function computeStatus() {
    const out = [];
    const armParams = state.scenario.params.filter((p) => p.kind === "arm");
    const collapsed = armParams.filter((p) => (state.values[p.key] || 0) <= p.min);
    if (collapsed.length >= 2) {
      out.push(Object.assign({ key: "dual" }, STATUS_COPY.dualCollapse));
    } else {
      collapsed.forEach((p) => out.push(Object.assign({ key: p.key }, STATUS_COPY.armCollapsed(p.label))));
    }
    armParams.forEach((p) => {
      const v = state.values[p.key] || 0;
      if (v > p.min && v <= p.min + 1) {
        out.push(Object.assign({ key: `${p.key}-limit` }, STATUS_COPY.armLimit(p.label)));
      }
    });
    state.scenario.params.forEach((p) => {
      const v = state.values[p.key] || 0;
      const span = p.max - p.min || 1;
      const ratio = (v - p.min) / span;
      if (p.kind === "burden") {
        if (ratio >= 0.8) {
          const copy = (STATUS_COPY.burden[p.key]) || { title: `${p.label} 임계`, desc: "위험 수위.", sev: "crisis" };
          out.push(Object.assign({ key: `${p.key}-hi` }, copy));
        } else if (ratio >= 0.55) {
          out.push({ key: `${p.key}-mid`, title: `${p.label} 상승`, desc: "부담이 쌓인다.", sev: "warn" });
        }
      } else if (p.kind === "resource") {
        if (ratio <= 0.12) {
          const copy = (STATUS_COPY.resource[p.key]) || { title: `${p.label} 고갈`, desc: "여력이 없다.", sev: "crisis" };
          out.push(Object.assign({ key: `${p.key}-lo` }, copy));
        } else if (ratio <= 0.3) {
          out.push({ key: `${p.key}-low`, title: `${p.label} 낮음`, desc: "여유가 줄었다.", sev: "warn" });
        }
      }
    });
    return out;
  }

  // ---------------------------------------------------------------- render

  function renderAll() {
    renderTop();
    renderScene();
    renderHud();
    renderStatus();
    renderTracker();
  }

  function renderTop() {
    els.titleLabel.textContent = state.scenario.meta.title;
    els.backButton.disabled = state.history.length === 0;
    els.runPill.textContent = state.endedId ? "종료" : "진행 중";
    els.runPill.className = state.endedId ? "pill is-warning" : "pill";
  }

  function renderScene() {
    const scene = currentScene();
    els.locationLabel.textContent = scene ? (scene.location || "—") : "—";
    els.stepLabel.textContent = `${Math.max(state.route.length - 1, 0)} steps`;
    els.sceneTag.textContent = scene ? (scene.tag || "Scene") : "Scene";
    els.sceneTitle.textContent = scene ? scene.title : "—";
    els.sceneFallbackTag.textContent = scene ? (scene.location || scene.tag || "SILENT PASSAGE") : "SILENT PASSAGE";

    renderImage(scene);
    renderLines(scene);
    renderAftermath();
    renderChoices(scene);
  }

  function renderImage(scene) {
    const frame = els.sceneFrame;
    const src = (scene && (scene.image || LOCATION_IMAGE[scene.location])) || "";
    if (!src) {
      els.sceneImage.removeAttribute("src");
      frame.classList.add("is-fallback");
      return;
    }
    frame.classList.remove("is-fallback");
    if (els.sceneImage.getAttribute("src") !== src) els.sceneImage.src = src;
  }

  function speakerClass(speaker) {
    if (speaker === "나레이션") return "is-narration";
    if (speaker === "나") return "is-self";
    return "";
  }

  function renderLines(scene) {
    els.lineList.replaceChildren();
    const lines = (scene && scene.lines) || [];
    if (!lines.length) {
      const empty = document.createElement("div");
      empty.className = "script-line is-narration";
      empty.textContent = "…";
      els.lineList.append(empty);
      return;
    }
    lines.forEach((line) => {
      const item = document.createElement("div");
      item.className = `script-line ${speakerClass(line.speaker)}`.trim();
      const speaker = document.createElement("span");
      speaker.className = "speaker";
      speaker.textContent = line.speaker;
      const text = document.createElement("span");
      text.className = "text";
      text.textContent = line.text;
      item.append(speaker, text);
      els.lineList.append(item);
    });
    els.lineList.scrollTop = 0;
  }

  function renderAftermath() {
    const a = state.aftermath;
    if (!a || (!a.result && !a.deltas.length)) {
      els.aftermath.hidden = true;
      return;
    }
    els.aftermath.hidden = false;
    els.aftermathText.textContent = a.result || a.text;
    els.aftermathDeltas.replaceChildren();
    a.deltas.forEach((d) => {
      const chip = document.createElement("span");
      const param = state.paramByKey.get(d.key);
      chip.className = `delta-chip ${deltaClass(param ? param.kind : "resource", d.diff)}`;
      chip.textContent = `${d.label} ${d.diff > 0 ? "+" : ""}${d.diff}`;
      els.aftermathDeltas.append(chip);
    });
  }

  function autoSubtext(choice) {
    const parts = [];
    choice.effects.forEach((e) => {
      const p = state.paramByKey.get(e.target);
      parts.push(`${p ? p.label : e.target} ${e.delta > 0 ? "+" : ""}${e.delta}`);
    });
    choice.setTargets.forEach((t) => {
      const p = state.paramByKey.get(t.target);
      parts.push(`${p ? p.label : t.target} → ${t.value}`);
    });
    return parts.join(" · ");
  }

  function choiceStyle(choice) {
    const armMax = (key) => { const p = state.paramByKey.get(key); return p ? p.max : Infinity; };
    const isSteal = choice.setTargets.some((t) => {
      const p = state.paramByKey.get(t.target);
      return p && p.kind === "arm" && t.value >= armMax(t.target);
    }) || choice.setFlags.includes("stolen-arm");
    if (isSteal) return "is-steal";
    const isRepair = choice.effects.some((e) => {
      const p = state.paramByKey.get(e.target);
      return p && p.kind === "arm" && e.delta > 0;
    });
    return isRepair ? "is-repair" : "";
  }

  function restoreChoiceFocus(hadFocus) {
    if (!hadFocus) return;
    const first = els.choiceList.querySelector("button:not([disabled])");
    if (first) first.focus();
  }

  function renderChoices(scene) {
    const hadFocus = els.choiceList.contains(document.activeElement);
    els.choiceList.replaceChildren();
    if (!scene || state.endedId) return;

    if (scene.choices.length) {
      scene.choices.forEach((choice, index) => {
        const reasons = choiceLock(choice);
        const button = document.createElement("button");
        button.type = "button";
        button.className = `choice-button ${choiceStyle(choice)}`.trim();
        if (reasons.length) button.classList.add("is-locked");
        button.disabled = reasons.length > 0;
        button.dataset.choiceIndex = String(index);
        const title = document.createElement("strong");
        title.textContent = choice.text;
        const sub = document.createElement("span");
        sub.className = "choice-sub";
        sub.textContent = reasons.length
          ? `잠김: ${reasons.join(", ")}`
          : (choice.subtext || autoSubtext(choice) || "");
        button.append(title, sub);
        els.choiceList.append(button);
      });
      restoreChoiceFocus(hadFocus);
      return;
    }

    if (scene.auto) {
      const target = sceneById(scene.auto);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "choice-button is-auto";
      button.dataset.auto = "true";
      const title = document.createElement("strong");
      title.textContent = "계속";
      const sub = document.createElement("span");
      sub.className = "choice-sub";
      sub.textContent = target ? `→ ${target.title}` : "→ (깨진 경로)";
      button.disabled = !target;
      button.append(title, sub);
      els.choiceList.append(button);
      restoreChoiceFocus(hadFocus);
      return;
    }

    if (!scene.terminal) {
      const dead = document.createElement("div");
      dead.className = "ending-inline";
      dead.textContent = "막다른 노드 (진행 경로 없음)";
      els.choiceList.append(dead);
    }
  }

  function renderHud() {
    els.armGrid.replaceChildren();
    els.resourceList.replaceChildren();
    els.burdenList.replaceChildren();

    const armParams = state.scenario.params.filter((p) => p.kind === "arm");
    let anyCollapsed = false;
    let anyLow = false;
    armParams.forEach((p) => {
      const tile = buildArmTile(p);
      els.armGrid.append(tile.node);
      if (tile.collapsed) anyCollapsed = true;
      if (tile.low) anyLow = true;
    });
    els.armStatePill.textContent = anyCollapsed ? "붕괴" : (anyLow ? "손상" : "정상");
    els.armStatePill.className = anyCollapsed ? "pill is-danger" : (anyLow ? "pill is-warning" : "pill");

    state.scenario.params.filter((p) => p.kind === "resource").forEach((p) => {
      els.resourceList.append(buildMeter(p));
    });
    state.scenario.params.filter((p) => p.kind === "burden").forEach((p) => {
      els.burdenList.append(buildMeter(p));
    });
  }

  function buildArmTile(p) {
    const v = state.values[p.key] || 0;
    const collapsed = v <= p.min;
    const low = !collapsed && v <= p.min + 1;
    const critical = !collapsed && v <= p.min + Math.max(1, Math.round((p.max - p.min) * 0.34));

    const tile = document.createElement("div");
    tile.className = "arm-tile";
    if (collapsed) tile.classList.add("is-collapsed");
    else if (low) tile.classList.add("is-critical");
    else if (critical) tile.classList.add("is-low");
    if (state.lastDeltas[p.key]) tile.classList.add("flash");

    const head = document.createElement("div");
    head.className = "arm-head";
    const name = document.createElement("span");
    name.className = "arm-name";
    name.textContent = p.label;
    const value = document.createElement("span");
    value.className = "arm-value";
    value.textContent = `${v} / ${p.max}`;
    appendDeltaBadge(value, state.lastDeltas[p.key], p.kind);
    const stateTag = document.createElement("span");
    stateTag.className = `arm-state ${collapsed ? "" : ""}`;
    head.append(name, value);

    const track = document.createElement("div");
    track.className = "arm-track";
    const total = Math.max(1, p.max - p.min);
    for (let i = 0; i < total; i += 1) {
      const seg = document.createElement("div");
      seg.className = "arm-seg";
      if (i < (v - p.min)) seg.classList.add("is-on");
      track.append(seg);
    }

    tile.append(head, track);
    if (collapsed) {
      const note = document.createElement("div");
      note.className = "arm-state";
      note.style.color = "var(--danger)";
      note.style.fontSize = "11px";
      note.textContent = "붕괴 — 수리 / 강탈 / 약화 지속";
      tile.append(note);
    }
    return { node: tile, collapsed, low: low || collapsed };
  }

  function buildMeter(p) {
    const v = state.values[p.key] || 0;
    const span = p.max - p.min || 1;
    const ratio = clampTo((v - p.min) / span, 0, 1);

    const wrap = document.createElement("div");
    wrap.className = `meter kind-${p.kind}`;
    if (p.kind === "burden" && ratio >= 0.7) wrap.classList.add("is-high");
    if (p.kind === "resource" && ratio <= 0.2) wrap.classList.add("is-low");
    if (state.lastDeltas[p.key]) wrap.classList.add("flash");

    const head = document.createElement("div");
    head.className = "meter-head";
    const name = document.createElement("span");
    name.className = "meter-name";
    name.textContent = p.label;
    if (p.desc) {
      const desc = document.createElement("span");
      desc.className = "meter-desc";
      desc.textContent = p.desc;
      name.append(desc);
    }
    const value = document.createElement("span");
    value.className = "meter-value";
    value.textContent = `${v}`;
    appendDeltaBadge(value, state.lastDeltas[p.key], p.kind);

    head.append(name, value);

    const track = document.createElement("div");
    track.className = "meter-track";
    const fill = document.createElement("div");
    fill.className = "meter-fill";
    fill.style.width = `${Math.round(ratio * 100)}%`;
    track.append(fill);

    wrap.append(head, track);
    return wrap;
  }

  // Color by meaning, not sign: for burdens a rise is bad (red), a drop is good.
  function deltaClass(kind, diff) {
    const beneficial = kind === "burden" ? diff < 0 : diff > 0;
    return beneficial ? "is-up" : "is-down";
  }

  function appendDeltaBadge(container, diff, kind) {
    if (!diff) return;
    const badge = document.createElement("span");
    badge.className = `delta-badge ${deltaClass(kind, diff)}`;
    badge.textContent = `${diff > 0 ? "+" : ""}${diff}`;
    container.append(badge);
  }

  function renderStatus() {
    const items = computeStatus();
    els.statusList.replaceChildren();
    const crisisCount = items.filter((i) => i.sev === "crisis").length;
    els.statusCountPill.textContent = String(items.length);
    els.statusCountPill.className = crisisCount ? "pill is-danger" : (items.length ? "pill is-warning" : "pill");

    els.sceneFrame.classList.toggle("is-crisis", crisisCount > 0);

    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "status-empty";
      empty.textContent = "특이 상태 없음";
      els.statusList.append(empty);
    } else {
      items.forEach((item) => {
        const chip = document.createElement("div");
        chip.className = `status-chip sev-${item.sev}`;
        const title = document.createElement("strong");
        title.textContent = item.title;
        const desc = document.createElement("span");
        desc.textContent = item.desc;
        chip.append(title, desc);
        els.statusList.append(chip);
      });
    }

    // crisis mirror in script header
    els.crisisRow.replaceChildren();
    items.filter((i) => i.sev === "crisis").slice(0, 3).forEach((item) => {
      const chip = document.createElement("span");
      chip.className = "chip is-danger";
      chip.textContent = item.title;
      els.crisisRow.append(chip);
    });
  }

  function renderTracker() {
    els.flagCountPill.textContent = String(state.flags.size);
    els.flagList.replaceChildren();
    if (!state.flags.size) {
      const chip = document.createElement("span");
      chip.className = "chip is-muted";
      chip.textContent = "플래그 없음";
      els.flagList.append(chip);
    } else {
      state.flags.forEach((flag) => {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = flag;
        els.flagList.append(chip);
      });
    }

    els.routeList.replaceChildren();
    state.route.forEach((entry) => {
      const li = document.createElement("li");
      const strong = document.createElement("strong");
      strong.textContent = entry.title || entry.id;
      const span = document.createElement("span");
      span.textContent = ` · ${entry.reason}`;
      li.append(strong, span);
      els.routeList.append(li);
    });

    els.eventLog.replaceChildren();
    state.log.forEach((entry) => {
      const div = document.createElement("div");
      div.className = `log-entry ${entry.danger ? "is-danger" : ""}`.trim();
      div.textContent = `${entry.title}: ${entry.detail}`;
      els.eventLog.append(div);
    });
  }

  // ---------------------------------------------------------------- ending

  function showEnding(ending, log) {
    state.endedId = ending.id;
    if (log) addLog("엔딩", `${ending.title}`, ending.priority > 0 && ending.when.length > 0);
    els.endingScreen.hidden = false;
    els.endingTitle.textContent = ending.title;
    els.endingText.replaceChildren();
    (ending.text.length ? ending.text : ["…"]).forEach((line) => {
      const p = document.createElement("p");
      p.textContent = line;
      els.endingText.append(p);
    });
    els.endingSummary.replaceChildren();
    state.scenario.params.forEach((p) => {
      const chip = document.createElement("span");
      chip.className = "sum-chip";
      chip.textContent = `${p.label} ${state.values[p.key]}`;
      els.endingSummary.append(chip);
    });
    renderTop();
    renderChoices(currentScene());
  }

  function hideEnding() {
    els.endingScreen.hidden = true;
  }

  // ---------------------------------------------------------------- wire

  function wireEvents() {
    els.restartButton.addEventListener("click", restart);
    els.endingRestart.addEventListener("click", restart);
    els.backButton.addEventListener("click", back);
    els.choiceList.addEventListener("click", (event) => {
      const choiceButton = event.target.closest("[data-choice-index]");
      if (choiceButton) { choose(Number(choiceButton.dataset.choiceIndex)); return; }
      if (event.target.closest("[data-auto]")) advanceAuto();
    });
  }

  function init() {
    IDS.forEach((id) => { els[id] = document.getElementById(id); });
    const raw = window.ARM_SCENARIO;
    state.scenario = normalizeScenario(raw);
    state.paramByKey = new Map(state.scenario.params.map((p) => [p.key, p]));
    state.sceneById = new Map(state.scenario.scenes.map((s) => [s.id, s]));

    const warnings = validateReferences(state.scenario);
    if (warnings.length) {
      console.warn("[arm-prototype] 시나리오 검증 경고:\n" + warnings.map((w) => " · " + w).join("\n"));
    }
    if (!raw) {
      console.warn("[arm-prototype] window.ARM_SCENARIO 미발견 — 폴백 사용");
    }

    wireEvents();
    restart();
  }

  window.ArmPrototype = {
    getState: () => ({
      currentId: state.currentId,
      values: Object.assign({}, state.values),
      flags: [...state.flags],
      route: state.route.map((r) => Object.assign({}, r)),
      endedId: state.endedId,
      scenes: state.scenario ? state.scenario.scenes.length : 0
    }),
    getWarnings: () => validateReferences(state.scenario),
    choose,
    restart,
    back,
    jumpTo: (id) => { state.history.push(snapshot()); enterScene(id, "jump"); renderAll(); },
    setValue: (key, v) => { if (state.paramByKey.has(key)) { state.values[key] = clampParam(key, v); renderAll(); } }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

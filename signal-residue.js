/*
 * 관제 잔상 (SIGNAL RESIDUE)
 * 윤회 : 무명 — 외부 던전 원정 그리드, 관제 모니터 렌즈.
 *
 * 입력 모델: 방향키 = 즉시 이동(진입 확정). 도달 가능한 방으로 바로 들어간다.
 * 진입한 방(미방문)에서는 "그 방에서 할 수 있는 선택지"가 뜨고, 각 선택지에
 * 성공 확률이 붙는다. 조심히 / 밀어붙임 / 강제 명령 — 효율↔인간성 축.
 * 선택지를 고르면 확률 판정 → 성공(보상+가벼운 소모) / 실패(붕괴 수준 피해).
 * HP 0 = 신체 붕괴, 정신력 0 = 자아 붕괴 → 재출력(반복할수록 회복 상한↓ → 자아 소실).
 *
 * 자원은 HP·정신력 둘뿐(회수 신호 등 별도 자원 없음). 원정 중 정확히 표시.
 * 순수 시뮬 씨임: globalThis.SignalResidue.
 */
(function () {
  "use strict";

  const ROOMS = [
    null,
    { id: "memory", x: 1, y: 0, name: "기억 단말", code: "MEM", kind: "memory",
      reward: { clue: 1 }, damage: 0, stress: 12, line: "“이 목소리... 저랑 닮았어요.”",
      lines: {
        success: "읽었어요. 이 목소리... 저랑 닮았는데, 이제 조금 덜 무서워요.",
        fail: "머리가... 다 섞여요. 아빠, 나 이거 왜 기억하는 거예요?",
        force: "다 열었어요. 안 지우고 싶었는데... 아빠가 시켰으니까요."
      } },
    { id: "locked", x: 2, y: 0, name: "잠긴 격벽", code: "LOCK", kind: "danger", locked: true,
      reward: { parts: 10, clue: 1 }, damage: 18, stress: 20, line: "“팔 출력 제한을 풀면... 아플 것 같아요.”",
      lines: {
        success: "열렸어요. 팔이 뜨겁긴 한데... 아직 참을 만해요.",
        fail: "제한이... 안 풀려요. 손이 자꾸 떨려서, 미안해요.",
        force: "출력 제한, 풀었어요. 아빠, 나 아직 나 맞죠?"
      } },
    { id: "start", x: 0, y: 1, name: "회수 지점", code: "HOME", kind: "safe",
      reward: {}, damage: 0, stress: 0, line: "“여기면 바로 돌아갈 수 있죠?”" },
    { id: "safe", x: 1, y: 1, name: "창고", code: "창고", kind: "safe",
      reward: { parts: 4 }, damage: 2, stress: 3, line: "“이 정도면 괜찮아요.”",
      lines: {
        success: "봐요, 이 정도면 안 아팠어요.",
        fail: "어... 놓쳤어요. 미안해요.",
        force: "명령이면 할게요. 근데 여긴 굳이 안 그래도 됐잖아요."
      } },
    { id: "combat", x: 2, y: 1, name: "감시 드론", code: "드론", kind: "danger",
      reward: { power: 6, parts: 3 }, damage: 12, stress: 10, line: "“저거 지나가면 더 안쪽까지 갈 수 있어요.”",
      lines: {
        success: "지나갔어요. 더 안쪽, 갈 수 있어요.",
        fail: "긁혔어요... 아직 괜찮아요, 괜찮아요.",
        force: "밀어붙였어요. 손이... 좀 뜨거워요."
      } },
    null,
    { id: "power", x: 1, y: 2, name: "전력실", code: "PWR", kind: "risk",
      reward: { power: 8 }, damage: 7, stress: 6, line: "“발 조심하면 돼요.”",
      lines: {
        success: "발 조심했어요. 봐요, 다치지 않았죠?",
        fail: "찌릿— 했어요. 놀랐을 뿐이에요, 아빠. 괜찮아요.",
        force: "다 뽑아 왔어요. 시키신 대로요. 손끝이 좀 저려요."
      } },
    { id: "rare", x: 2, y: 2, name: "희귀 부품", code: "PART", kind: "risk",
      reward: { parts: 7, power: 3 }, damage: 10, stress: 9, line: "“저거 있으면 다음엔 덜 아프게 고칠 수 있겠죠?”",
      lines: {
        success: "챙겼어요. 이거면 다음엔 덜 아프게 고칠 수 있겠죠?",
        fail: "떨어뜨렸어요... 손이 안 닿았어요. 미안해요, 아빠.",
        force: "억지로 뜯어 왔어요. 이렇게까지 안 해도 됐는데... 아빠가 원하면요."
      } }
  ];

  const HOME_ID = "start";

  // 방에서 할 수 있는 선택지 — 효율↔인간성 축.
  //  조심히(연민): 성공률↑, 보상↓, 정신 소모↓.   밀어붙임: 기준.
  //  강제 명령(착취): 아이를 장비로 씀 → 성공률↑·보상↑, 정신력·신뢰 급감·윤리 오염.
  const CAREFUL = { id: "careful", label: "조심히", chanceMod: 16, reward: 0.6, hpMod: 0.8, mindMod: 0.5, forced: false };
  const PUSH    = { id: "push",    label: "밀어붙임", chanceMod: 0,  reward: 1.0, hpMod: 1.0, mindMod: 1.0, forced: false };
  const FORCE   = { id: "force",   label: "강제 명령", chanceMod: 12, reward: 1.4, hpMod: 1.0, mindMod: 1.9, forced: true };
  const FORCE_OPEN = { id: "force", label: "강제 개방", chanceMod: 12, reward: 1.4, hpMod: 1.0, mindMod: 1.9, forced: true };

  const BASE_CHANCE = { safe: 95, memory: 82, risk: 72, danger: 58 };
  const HP_CAP_STEP = 6;
  const MIND_CAP_STEP = 15;

  // 전투 규칙(초기 수치 — 그대로).
  const COMBAT = {
    enemyStagger: 100,      // 제압 게이지 최대
    bulletDamage: 8,        // 탄막 피격 → integrity -8
    contactDamage: 10,      // 적 접촉 → integrity -10
    reboundAttackDamage: 25 // X 반동 공격 명중 → enemyStagger -25
  };

  const INITIAL_STATE = {
    currentId: HOME_ID,
    visited: [HOME_ID],
    pending: null,       // { roomId } — 진입한 미해결 방의 선택지 대기
    blocked: false,
    pendingLoot: { parts: 0, power: 0, clue: 0 },
    securedLoot: { parts: 0, power: 0, clue: 0 },
    integrity: 100,      // HP — 신체 내구도. 0 이면 신체 붕괴.
    stability: 82,       // 정신력 — 자아 안정도. 0 이면 자아 붕괴.
    trust: 64,
    adminTrust: 45,
    ethics: 0,
    forced: 0,
    reprints: 0,
    collapseType: null,  // "body" | "mind"
    lost: false,
    lastEvent: null,     // { roomId, choiceId, chance, roll, success, hp, mind, line, reward }
    extracted: false,
    mode: "grid",        // "grid" | "combat" — 전투 중엔 그리드 입력 무시, 반대도.
    combatCtx: null,     // { roomId, forced } — 전투를 띄운 방의 맥락(제압 시 그 방을 성공 처리)
    gameOver: false,     // 붕괴 발생(재출력 대기). Z 입력 전까지 조작 잠금.
    gameOverReason: null,// "body" | "mind"
    log: ["회수 신호 확인. 아이를 도시 외곽에 투입했다."]
  };

  let state = clone(INITIAL_STATE);

  // ── 순수 헬퍼 ──────────────────────────────────────────────────────────
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function roomById(id) { return ROOMS.find((r) => r && r.id === id) || null; }
  function roomAt(x, y) { return ROOMS.find((r) => r && r.x === x && r.y === y) || null; }
  function currentRoom() { return roomById(state.currentId); }
  function isAdjacent(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1; }
  function adjacentRooms() {
    const cur = currentRoom();
    return ROOMS.filter((r) => r && cur && isAdjacent(cur, r));
  }
  function isAdjacentToCurrent(room) { return adjacentRooms().some((n) => n.id === room.id); }
  // 방이 안개에서 드러나는가: 현재 방 / 방문한 방 / (현재 방의 인접 && 미해결 선택지 없음).
  // 진입한 방을 선택으로 해결하기 전에는 그 방의 이웃(다음 이동 대상)이 계속 안개에 가려진다.
  function isRevealed(room) {
    if (!room) return false;
    return room.id === state.currentId ||
      state.visited.includes(room.id) ||
      (isAdjacentToCurrent(room) && !state.pending);
  }
  function canEnter(room) { return !!room && !room.locked && adjacentRooms().some((n) => n.id === room.id); }
  function canForce(room) { return !!room && !!room.locked && adjacentRooms().some((n) => n.id === room.id); }
  function canSelectRoom(room) { return !!room && (room.id === state.currentId || canEnter(room) || canForce(room)); }
  function depthOf(room) {
    const h = roomById(HOME_ID);
    return Math.abs(room.x - h.x) + Math.abs(room.y - h.y);
  }
  function clamp(v) { return Math.max(0, Math.min(100, Math.round(v))); }

  // 방의 선택지 목록. 잠긴 격벽은 강제 개방만 가능.
  function roomChoices(room) {
    if (!room || room.id === HOME_ID) return [];
    if (room.locked) return [FORCE_OPEN];
    return [CAREFUL, PUSH, FORCE];
  }

  // 선택지 성공 확률: 방 성격 + 선택지 보정 - 정신적 압박(정신력 낮으면 공포).
  function choiceChance(room, choice) {
    let base = BASE_CHANCE[room.kind] != null ? BASE_CHANCE[room.kind] : 70;
    base += choice.chanceMod;
    if (state.stability < 40) base -= Math.round((40 - state.stability) * 0.6);
    return Math.max(5, Math.min(99, Math.round(base)));
  }

  // ── 이동 (방향키 = 즉시 진입 확정) ──────────────────────────────────────
  function step(dx, dy) {
    if (state.extracted || state.gameOver || state.mode === "combat") return false;
    if (state.pending) { state.blocked = true; renderIfMounted(); return false; } // 선택 전엔 이동 잠금
    const cur = currentRoom();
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
    if (state.extracted || state.gameOver || state.mode === "combat") return false;
    if (state.pending) { state.blocked = true; renderIfMounted(); return false; } // 선택 전엔 이동 잠금
    const room = roomById(roomId);
    if (!room || room.id === state.currentId) return false;
    if (!canEnter(room) && !canForce(room)) { state.blocked = true; renderIfMounted(); return false; }
    enterCell(room);
    return true;
  }

  function enterCell(room) {
    state.currentId = room.id;
    state.blocked = false;
    state.lastEvent = null;

    if (room.id === HOME_ID) {
      state.pending = null;
      if (state.visited.length > 1) extract(); // 회수 지점으로 돌아옴 = 회수
      else renderIfMounted();
      return;
    }
    if (!state.visited.includes(room.id)) {
      // 미방문 방: 선택지 제시. 확정하기 전엔 다음 칸으로 이동할 수 없다.
      state.pending = { roomId: room.id };
    } else {
      state.pending = null; // 이미 해결한 방은 자유 통행
    }
    renderIfMounted();
  }

  // 선택의 도덕적 비용(선택 성격에 따라, 결과와 무관하게 적용).
  function applyChoiceCost(choice) {
    if (choice.forced) {
      state.trust = clamp(state.trust - 9);
      state.adminTrust = clamp(state.adminTrust + 8);
      state.ethics = clamp(state.ethics + 13);
      state.forced += 1;
    } else if (choice.id === "careful") {
      state.trust = clamp(state.trust + 2);
      state.adminTrust = clamp(state.adminTrust + 1);
    } else {
      state.trust = clamp(state.trust - 1);
      state.adminTrust = clamp(state.adminTrust + 2);
      state.ethics = clamp(state.ethics + (state.stability < 35 ? 3 : 0));
    }
  }

  // ── 선택지 확정 → 확률 판정 ─────────────────────────────────────────────
  function choose(choiceId, rng) {
    if (state.extracted || state.gameOver || state.mode === "combat" || !state.pending) return;
    const room = roomById(state.pending.roomId);
    if (!room || state.currentId !== room.id) return;
    rng = typeof rng === "function" ? rng : Math.random;
    const list = roomChoices(room);
    const choice = list.find((c) => c.id === choiceId) || list[0];

    // 드론 방에서 '밀어붙임/강제' → 즉시 판정 대신 실시간 전투로 진입.
    // (조심히=회피는 전투 없이 기존 즉시 판정.)
    if (room.id === "combat" && (choice.id === "push" || choice.id === "force")) {
      // 방은 아직 해결하지 않는다(전투 승리가 곧 성공). 선택지만 닫는다.
      state.pending = null;
      if (choice.forced) applyChoiceCost(choice); // 강제는 사회적 비용을 지금 치른다.
      state.mode = "combat";
      state.combatCtx = { roomId: room.id, forced: !!choice.forced };
      state.lastEvent = null;
      renderIfMounted();
      return;
    }

    // 해결됨.
    if (!state.visited.includes(room.id)) state.visited.push(room.id);
    state.pending = null;

    applyChoiceCost(choice);

    // 판정.
    const chance = choiceChance(room, choice);
    const roll = Math.floor(rng() * 100);
    const success = roll < chance;
    let hp, mind;
    if (success) {
      addLoot(room.reward, choice.reward);
      hp = Math.round(room.damage * 0.35 * choice.hpMod) + (choice.forced ? 4 : 0);
      mind = Math.round(room.stress * 0.5 * choice.mindMod) + (choice.forced ? 8 : 0);
    } else {
      hp = Math.round(room.damage * 1.5 * choice.hpMod) + 12 + (choice.forced ? 4 : 0);
      mind = Math.round(room.stress * 1.5 * choice.mindMod) + 12 + (choice.forced ? 8 : 0);
    }
    state.integrity = clamp(state.integrity - hp);
    state.stability = clamp(state.stability - mind);
    // 결과판용: 상황별 아이 대사(성공/실패/강제 버킷) + 성공 시 이번에 얻은 보상(자리표시).
    const bucket = choice.forced ? "force" : success ? "success" : "fail";
    const line = (room.lines && room.lines[bucket]) || room.line;
    state.lastEvent = {
      roomId: room.id, choiceId: choice.id, chance, roll, success, hp, mind,
      line, reward: success ? room.reward : null
    };
    state.log.unshift(
      `${room.name} · ${choice.label} · ${success ? "성공" : "실패"} (확률 ${chance}% / 판정 ${roll}) · HP-${hp} 정신-${mind}`
    );

    // 붕괴 판정 — 정신력이 먼저다.
    // 붕괴가 나면 결과판을 띄우지 않는다(renderResult가 collapseType/reprints로 걸러냄).
    // TODO 다음 블록: 붕괴 화면 전체 연출
    if (state.stability <= 0) { collapse("mind"); return; }
    if (state.integrity <= 0) { collapse("body"); return; }
    renderIfMounted();
  }

  // 1단계: 붕괴 표시. 재출력은 아직 하지 않는다(Z 입력으로 reprint() 를 부른다).
  // integrity<=0 → 신체 붕괴, stability<=0 → 자아 붕괴. 전투 중 사망은 신체 붕괴.
  function collapse(type) {
    state.collapseType = type;
    // 이번 판정이 붕괴로 이어졌음을 표시 → 결과판 대신 붕괴 오버레이로 분기.
    if (state.lastEvent) state.lastEvent.collapsed = true;
    state.gameOver = true;
    state.gameOverReason = type;
    state.pending = null;
    // 조작 잠금·전투 루프 정지를 위해 mode 를 정리한다(그리드로 되돌림).
    state.mode = "grid";
    state.combatCtx = null;
    state.log.unshift(`${type === "body" ? "신체 붕괴" : "자아 붕괴"} — 재출력 대기 (Z)`);
    renderIfMounted();
  }

  // 2단계: Z 입력 → 재출력. 기존 escalation 수치 유지.
  function reprint() {
    if (!state.gameOver || state.lost || state.extracted) return;
    state.reprints += 1;
    const hpCap = clamp(100 - state.reprints * HP_CAP_STEP);
    const mindCap = clamp(90 - state.reprints * MIND_CAP_STEP);
    if (mindCap <= 0) {
      // 자아 소실 = 진짜 종료(재출력 불가). 기존 lost 처리 재사용.
      state.integrity = 0;
      state.stability = 0;
      state.lost = true;
      state.extracted = true;
      state.pending = null;
      state.gameOver = false;
      state.gameOverReason = null;
      state.log.unshift("재출력 한계. 자아 소실 — 아이는 더 이상 아이가 아니다.");
      renderIfMounted();
      return;
    }
    // 재출력: 맵 구조는 유지, 위치·진행만 초기화.
    state.integrity = hpCap;
    state.stability = mindCap;
    state.currentId = HOME_ID;
    state.visited = [HOME_ID];
    state.pending = null;
    state.lastEvent = null;
    state.mode = "grid";
    state.combatCtx = null;
    state.gameOver = false;
    state.gameOverReason = null;
    state.collapseType = null;
    state.blocked = false;
    state.log.unshift(
      `재출력 #${state.reprints} (HP ${hpCap} / 정신력 ${mindCap}) — 맵 유지, 회수 지점 복귀.`
    );
    renderIfMounted();
  }

  // ── 전투 결과 로직(순수) ────────────────────────────────────────────────
  // 실시간 물리/입력은 DOM 층. 여기서는 결과(HP 변화/붕괴/제압)만 상태에 반영.

  // 전투 피격 1회 적용. type: "bullet" | "contact". 0 이하 → 신체 붕괴(gameOver).
  function applyCombatHit(type) {
    if (state.mode !== "combat" || state.gameOver) return;
    const dmg = type === "contact" ? COMBAT.contactDamage : COMBAT.bulletDamage;
    state.integrity = clamp(state.integrity - dmg);
    if (state.integrity <= 0) collapse("body"); // 전투 중 사망 = 신체 붕괴
  }

  // 적 제압 → 드론 방을 '성공'으로 해결(기존 result-panel 흐름 재사용).
  function resolveCombatWin() {
    if (state.mode !== "combat" || state.gameOver) return;
    const ctx = state.combatCtx || { roomId: "combat", forced: false };
    const room = roomById(ctx.roomId) || roomById("combat");
    if (!state.visited.includes(room.id)) state.visited.push(room.id);
    // 전투 승리 = 그 방의 '성공' 결과. 보상 지급 + 절제된 정신적 대가 한 번.
    addLoot(room.reward, ctx.forced ? FORCE.reward : PUSH.reward);
    const mind = Math.round(room.stress * 0.5) + (ctx.forced ? 8 : 0);
    state.stability = clamp(state.stability - mind);
    const bucket = ctx.forced ? "force" : "success";
    const line = (room.lines && room.lines[bucket]) || room.line;
    state.lastEvent = {
      roomId: room.id, choiceId: ctx.forced ? "force" : "push",
      chance: 100, roll: 0, success: true, hp: 0, mind,
      line, reward: room.reward
    };
    state.mode = "grid";
    state.combatCtx = null;
    state.log.unshift(`${room.name} · ${ctx.forced ? "강제" : "밀어붙임"} · 제압 (전투) · 정신-${mind}`);
    // 제압으로 정신력이 0 이하가 되면 자아 붕괴.
    if (state.stability <= 0) { collapse("mind"); return; }
    renderIfMounted();
  }

  function addLoot(reward, scale) {
    Object.entries(reward).forEach(([key, value]) => {
      state.pendingLoot[key] = Math.round((state.pendingLoot[key] || 0) + value * scale);
    });
  }

  function extract() {
    if (state.extracted) return;
    Object.keys(state.pendingLoot).forEach((key) => {
      state.securedLoot[key] += state.pendingLoot[key];
      state.pendingLoot[key] = 0;
    });
    state.extracted = true;
    state.pending = null;
    state.adminTrust = clamp(state.adminTrust - 6);
    state.ethics = clamp(state.ethics - 3);
    state.trust = clamp(state.trust + 4);
    state.log.unshift("회수했다. 얻은 것은 적지만 아이는 돌아왔다.");
    renderIfMounted();
  }

  function restart() { state = clone(INITIAL_STATE); renderIfMounted(); }

  // ── 렌더 ────────────────────────────────────────────────────────────────
  function renderIfMounted() { if (typeof document !== "undefined") render(); }

  function render() {
    renderWarmth();
    renderHud();
    renderGrid();
    renderReticle();
    renderChoices();
    renderResult();
    renderFeed();
    renderEvent();
    renderModes();
  }

  // 전투 오버레이·붕괴 오버레이·그리드 표시를 mode/gameOver 로 전환.
  function renderModes() {
    const frame = document.getElementById("frame");
    if (frame) {
      frame.classList.toggle("in-combat", state.mode === "combat");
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
        if (cause) cause.textContent = state.gameOverReason === "mind" ? "자아 붕괴" : "신체 붕괴";
        if (hint) hint.textContent = "Z — 재출력";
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
    root.classList.toggle("is-extracted", state.extracted);
  }

  function renderHud() {
    setMeter("hpMeter", "hpVal", state.integrity);
    setMeter("mindMeter", "mindVal", state.stability);
    const rp = document.getElementById("reprintTag");
    if (rp) {
      rp.textContent = state.reprints > 0 ? `재출력 ×${state.reprints}` : "";
      rp.classList.toggle("is-on", state.reprints > 0);
    }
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
    if (state.lost) { feed.textContent = "FEED 07A · SIGNAL LOST · 자아 소실"; return; }
    if (state.extracted) { feed.textContent = "FEED 07A · SIGNAL LOST · 회수됨"; return; }
    const cur = currentRoom();
    feed.textContent = `FEED 07A · ZONE ${cur.x},${cur.y}`;
  }

  // 선택지 스트립: 진입한 미해결 방에서만 뜬다. 각 칩에 성공 확률.
  function renderChoices() {
    const wrap = document.getElementById("choices");
    if (!wrap) return;
    if (!state.pending || state.extracted || state.mode === "combat" || state.gameOver) {
      wrap.classList.remove("is-on");
      wrap.replaceChildren();
      wrap.setAttribute("aria-hidden", "true");
      return;
    }
    const room = roomById(state.pending.roomId);
    const list = roomChoices(room);
    wrap.replaceChildren();
    list.forEach((choice, i) => {
      const chance = choiceChance(room, choice);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "choice" + (choice.forced ? " is-force" : "") + (chance < 60 ? " is-risky" : "");
      chip.dataset.choiceId = choice.id;
      chip.innerHTML =
        `<span class="ch-n">${i + 1}</span>` +
        `<span class="ch-l">${choice.label}</span>` +
        `<span class="ch-p">${chance}%</span>`;
      chip.addEventListener("click", () => choose(choice.id));
      wrap.append(chip);
    });
    wrap.classList.add("is-on");
    wrap.setAttribute("aria-hidden", "false");
  }

  // 결과판: 선택 확정 후(!pending) lastEvent 가 있고 붕괴가 아닐 때, 선택지 자리에 뜬다.
  // 다음 이동으로 lastEvent 가 지워질 때까지 유지. renderChoices 와 상호배타.
  function renderResult() {
    const wrap = document.getElementById("result");
    if (!wrap) return;
    const ev = state.lastEvent;
    const show = !!ev && !state.pending && !ev.collapsed && !state.extracted &&
      state.mode !== "combat" && !state.gameOver;
    if (!show) {
      wrap.classList.remove("is-on", "is-success", "is-fail");
      wrap.replaceChildren();
      wrap.setAttribute("aria-hidden", "true");
      return;
    }
    wrap.replaceChildren();

    const verdict = document.createElement("span");
    verdict.className = "result-verdict";
    verdict.textContent = ev.success ? "성공" : "실패";

    const stats = document.createElement("span");
    stats.className = "result-stats";
    stats.textContent = `HP -${ev.hp} · 정신력 -${ev.mind}`;

    wrap.append(verdict, stats);

    // 얻은 보상 — 성공 시에만. 수집물의 정체는 미정(자리표시).
    if (ev.success && ev.reward) {
      const gained = rewardText(ev.reward);
      if (gained) {
        const loot = document.createElement("span");
        loot.className = "result-loot";
        loot.textContent = `획득 ${gained}`;
        wrap.append(loot);
      }
    }

    // 아이 대사 — 온기색으로 '목소리'처럼 뜬다.
    if (ev.line) {
      const line = document.createElement("p");
      line.className = "result-line";
      line.textContent = ev.line;
      wrap.append(line);
    }

    wrap.classList.toggle("is-success", ev.success);
    wrap.classList.toggle("is-fail", !ev.success);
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
      `<span class="glyph" aria-hidden="true">${ICONS[room.id] || ""}</span>` +
      `<span class="code">${room.code}</span>` +
      (room.locked ? `<span class="bait" aria-hidden="true"></span>` : "");
  }
  function deadContent() {
    return BRACKET +
      `<span class="glyph dead-bars" aria-hidden="true"><i></i><i></i></span>` +
      `<span class="code">····</span>`;
  }

  function buildGrid() {
    const grid = document.getElementById("grid");
    if (!grid) return;
    grid.replaceChildren();
    cellEls.clear();
    ROOMS.forEach((room) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cell";
      if (!room) {
        cell.classList.add("is-null");
        cell.disabled = true;
        cell.tabIndex = -1;
        cell.setAttribute("aria-hidden", "true");
        grid.append(cell);
        return;
      }
      cell.classList.add(room.kind);
      cell.dataset.roomId = room.id;
      cell.dataset.live = "0";
      cell.addEventListener("click", () => moveTo(room.id));
      grid.append(cell);
      cellEls.set(room.id, cell);
    });
    ensureReticle(grid);
    gridBuilt = true;
  }

  function renderGrid() {
    const grid = document.getElementById("grid");
    if (!grid) return;
    if (!gridBuilt) buildGrid();

    const adjacentIds = new Set(adjacentRooms().map((r) => r.id));

    ROOMS.forEach((room) => {
      if (!room) return;
      const cell = cellEls.get(room.id);
      if (!cell) return;
      const live = isRevealed(room);
      const reachable = adjacentIds.has(room.id) && room.id !== state.currentId && !state.extracted && !state.pending;
      const wasLive = cell.dataset.live === "1";

      cell.classList.toggle("is-live", live);
      cell.classList.toggle("is-dead", !live);
      cell.classList.toggle("is-current", room.id === state.currentId);
      cell.classList.toggle("is-visited", state.visited.includes(room.id));
      cell.classList.toggle("is-reachable", reachable);
      cell.classList.toggle("is-locked", !!room.locked);
      cell.classList.toggle("is-pending", state.pending && state.pending.roomId === room.id);
      cell.classList.toggle("is-anchor", room.id === HOME_ID);
      cell.classList.toggle("is-deep", live && depthOf(room) >= 3);

      cell.disabled = state.extracted || !canSelectRoom(room) || room.id === state.currentId;
      cell.tabIndex = cell.disabled ? -1 : 0;
      cell.setAttribute("aria-label", live ? ariaLabel(room) : "미확인 구역 · 신호 없음");

      if (live !== wasLive) {
        cell.innerHTML = live ? liveContent(room) : deadContent();
        cell.dataset.live = live ? "1" : "0";
      }
    });
  }

  function ariaLabel(room) {
    // 타일은 '거기 무엇이 있는가'만 말한다 — 결과(전투/위험/안전)는 방에 들어가 선택할 때 드러난다.
    const bits = [`${room.name}(${room.code})`];
    if (room.id === state.currentId) bits.push("현재 위치");
    else if (canForce(room)) bits.push("잠김 — 강제 개방 필요");
    else if (canEnter(room)) bits.push("이동 가능");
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
    const target = state.extracted ? null : cellEls.get(state.currentId);
    if (!target) { reticle.classList.remove("is-on"); return; }
    reticle.classList.add("is-on");
    reticle.classList.toggle("is-pending", !!state.pending);
    reticle.classList.toggle("is-deep", depthOf(currentRoom()) >= 3);
    reticle.style.setProperty("--rx", target.offsetLeft + "px");
    reticle.style.setProperty("--ry", target.offsetTop + "px");
    reticle.style.setProperty("--rw", target.offsetWidth + "px");
    reticle.style.setProperty("--rh", target.offsetHeight + "px");
  }

  let domEventKey = "";
  let domReprints = 0;
  function renderEvent() {
    const frame = document.getElementById("frame");
    if (!frame) return;
    const ev = state.lastEvent;
    const key = ev ? `${ev.roomId}:${ev.roll}:${state.visited.length}:${state.reprints}` : "";
    if (ev && key !== domEventKey) { domEventKey = key; flash(frame, ev.success ? "is-hit-ok" : "is-hit-bad"); }
    else if (!ev) domEventKey = "";
    if (state.reprints > domReprints) flash(frame, "is-reprint");
    domReprints = state.reprints;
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
    // R 은 어느 상태에서든 재출력 리셋.
    if (event.key === "r" || event.key === "R") { event.preventDefault(); stopCombat(); restart(); return; }

    // 붕괴 대기: Z 로만 재출력.
    if (state.gameOver) {
      if (event.key === "z" || event.key === "Z" || event.key === "Enter") {
        event.preventDefault();
        reprint();
      }
      return;
    }

    // 전투 중: 그리드 입력은 무시, 전투 입력만 처리.
    if (state.mode === "combat") { onCombatKeydown(event); return; }

    const moves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (moves[event.key]) {
      event.preventDefault();
      const [dx, dy] = moves[event.key];
      if (!step(dx, dy)) nudgeReticle(dx, dy); // 이동하면 대기 중 선택지는 물러남으로 취소
      return;
    }
    // 선택지 숫자 단축키.
    if (state.pending && /^[1-9]$/.test(event.key)) {
      const list = roomChoices(roomById(state.pending.roomId));
      const pick = list[Number(event.key) - 1];
      if (pick) { event.preventDefault(); choose(pick.id); }
      return;
    }
    if (event.key === "z" || event.key === "Z" || event.key === "Enter") {
      event.preventDefault();
      if (state.pending) {
        const list = roomChoices(roomById(state.pending.roomId));
        if (list[0]) choose(list[0].id); // 기본 = 첫 선택지(가장 안전한 쪽)
      } else if (state.currentId === HOME_ID && state.visited.length > 1) {
        extract();
      }
      return;
    }
  }

  function onKeyup(event) {
    if (state.mode === "combat") onCombatKeyup(event);
  }

  // ── 실시간 전투 (DOM 전용: rAF · 키상태맵 · 물리 · 충돌 · i-frame · 후딜) ──
  // 순수 결과(HP 변화/제압/사망)는 applyCombatHit / resolveCombatWin 로만 상태에 반영.
  const CB = {
    // 무대(로컬 좌표, px). 실제 표시 크기는 CSS 가 스케일.
    w: 640, h: 260, floor: 210,
    playerW: 26, playerH: 34, enemyW: 34, enemyH: 46,
    gravity: 0.9, moveSpeed: 4.2, jumpV: -14,
    iframeMs: 250,        // Shift 회피 무적(~0.25s)
    // 반동 점프(대시 아님). systems.js 840/1180/1180/760·160ms 를 px/frame 스케일로.
    recoilForce: 15,      // 조준 반대로 더해지는 반동 임펄스 (jump 14 보다 강한 발사감)
    maxRecoilH: 21,       // 반동 수평 상한 (force/maxH ≈ 0.71, systems.js 비율)
    maxRecoilUp: 21,      // 위로 상한 (= maxH)
    maxRecoilFall: 14,    // 아래로 상한 (≈0.64×maxH)
    recoilMs: 160,        // 반동 포즈 + 공격 판정 창 (0.16s)
    controlLockMs: 100,   // 조작 잠금 (0.10s) — 이 동안 일반 이동이 vx 를 덮지 않음
    bulletSpeed: 3.2, bulletR: 7, bulletEveryMs: 900, contactCooldownMs: 500
  };
  let combat = null;   // 실시간 전투 로컬 상태
  let combatRAF = 0;
  const keys = Object.create(null);

  function combatEls() {
    return {
      overlay: document.getElementById("combatOverlay"),
      arena: document.getElementById("cbArena"),
      scale: document.getElementById("cbScale"),
      player: document.getElementById("cbPlayer"),
      enemy: document.getElementById("cbEnemy"),
      bullets: document.getElementById("cbBullets"),
      stagger: document.getElementById("cbStaggerFill"),
      prompt: document.getElementById("cbPrompt")
    };
  }

  // 640px 고정 스테이지를 실제 무대 폭에 맞춰 스케일.
  function fitCombatScale() {
    const el = combatEls();
    if (!el.arena || !el.scale) return;
    const w = el.arena.clientWidth || CB.w;
    el.scale.style.setProperty("--cb-scale", (w / CB.w).toFixed(4));
  }

  function startCombat() {
    const el = combatEls();
    if (!el.overlay) return; // headless
    combat = {
      px: 90, py: CB.floor - CB.playerH, vx: 0, vy: 0, onGround: true, facing: 1,
      ex: CB.w - 150, ey: CB.floor - CB.enemyH,
      stagger: COMBAT.enemyStagger,
      iframeUntil: 0,
      recoilUntil: 0, attackHitboxUntil: 0, controlLockUntil: 0, recoilDirX: 0, recoilDirY: 0, recoilHitThisShot: false,
      lastBulletAt: 0, lastContactAt: 0,
      bullets: [], subdued: false, t: 0
    };
    for (const k in keys) delete keys[k];
    el.overlay.classList.add("is-on");
    el.overlay.setAttribute("aria-hidden", "false");
    if (el.prompt) el.prompt.classList.remove("is-on");
    if (el.bullets) el.bullets.replaceChildren();
    fitCombatScale();
    combatRAF = requestAnimationFrame(combatTick);
  }

  function stopCombat() {
    if (combatRAF) { cancelAnimationFrame(combatRAF); combatRAF = 0; }
    combat = null;
    for (const k in keys) delete keys[k];
    const el = combatEls();
    if (el.overlay) { el.overlay.classList.remove("is-on"); el.overlay.setAttribute("aria-hidden", "true"); }
  }

  function onCombatKeydown(event) {
    const k = event.key;
    if (k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === " " ||
        k === "Shift" || k === "x" || k === "X" || k === "z" || k === "Z") {
      event.preventDefault();
    }
    // 제압 완료 후 Z = 그리드 복귀(방 성공 처리).
    if (combat && combat.subdued && (k === "z" || k === "Z" || k === "Enter")) {
      const el = combatEls();
      stopCombat();
      resolveCombatWin();
      return;
    }
    if (!combat || combat.subdued) return;
    const now = combat.t;
    if (k === "Shift") { combat.iframeUntil = now + CB.iframeMs; return; }
    if (k === "x" || k === "X") { startRecoil(now); return; }
    keys[k] = true;
  }

  function onCombatKeyup(event) { keys[event.key] = false; }

  // ── 반동 점프 순수 수학(headless 검증용) ──────────────────────────────────
  // 조준(shot) 방향을 정규화한 것의 '반대'. 화면 y는 위가 음수.
  function recoilDirFor(shotX, shotY) {
    const len = Math.hypot(shotX, shotY) || 1;
    // + 0 : -0 을 +0 으로 정규화(방향/부호 판정에 -0 이 새지 않게).
    return { x: -shotX / len + 0, y: -shotY / len + 0 };
  }
  // 현재 속도에 반동 임펄스를 더하고 CB 상한으로 클램프한 결과(순수).
  function applyRecoilVelocity(vx, vy, shotX, shotY) {
    const r = recoilDirFor(shotX, shotY);
    const nvx = Math.max(-CB.maxRecoilH, Math.min(CB.maxRecoilH, vx + r.x * CB.recoilForce));
    const nvy = Math.max(-CB.maxRecoilUp, Math.min(CB.maxRecoilFall, vy + r.y * CB.recoilForce));
    return { vx: nvx, vy: nvy };
  }

  // 반동 점프 — dash attack이 아니다. 조준의 반대로 몸이 튕기고 그 궤적이 공격.
  function startRecoil(now) {
    if (!combat) return;
    if (now < combat.recoilUntil) return;                 // 반동 창 동안 재발사 금지(연타 방지)
    // 조준(shot) 방향: 눌린 방향키, 없으면 바라보는 방향. 화면 y는 위가 음수.
    let sx = (keys["ArrowRight"] ? 1 : 0) - (keys["ArrowLeft"] ? 1 : 0);
    let syInput = (keys["ArrowUp"] ? 1 : 0) - (keys["ArrowDown"] ? 1 : 0); // 위 조준=+1
    let sy = -syInput;                                    // 화면좌표: 위 조준 → shotY 음수
    if (sx === 0 && sy === 0) sx = combat.facing;         // 기본: 바라보는 방향으로 쏨
    const len = Math.hypot(sx, sy) || 1;
    const shotX = sx / len, shotY = sy / len;
    const recoilX = -shotX, recoilY = -shotY;             // 쏜 방향의 반대
    combat.recoilDirX = recoilX; combat.recoilDirY = recoilY;
    const v = applyRecoilVelocity(combat.vx, combat.vy, shotX, shotY); // 관성 유지(additive+clamp)
    combat.vx = v.vx; combat.vy = v.vy;
    combat.onGround = false;
    combat.recoilUntil = now + CB.recoilMs;
    combat.attackHitboxUntil = now + CB.recoilMs;
    combat.controlLockUntil = now + CB.controlLockMs;
    combat.recoilHitThisShot = false;
    if (Math.abs(shotX) > 0.08) combat.facing = Math.sign(shotX);
  }

  function combatTick(ts) {
    if (!combat) return;
    if (combat.lastTs == null) combat.lastTs = ts;
    const dt = Math.min(48, ts - combat.lastTs);
    combat.lastTs = ts;
    combat.t += dt;
    stepCombat(dt);
    drawCombat();
    if (state.mode === "combat" && !state.gameOver) combatRAF = requestAnimationFrame(combatTick);
    else combatRAF = 0;
  }

  function aabb(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  function stepCombat(dt) {
    if (combat.subdued) return; // 제압 후엔 물리·탄막 정지, Z 대기.
    const now = combat.t;
    const controlLocked = now < combat.controlLockUntil;
    const attacking = now < combat.attackHitboxUntil;

    // 좌우 이동 / 반동 관성. 조작 잠금 중엔 입력으로 반동 속도를 덮지 않는다(관성 유지). systems.js:10546
    if (!controlLocked) {
      const mv = (keys["ArrowRight"] ? 1 : 0) - (keys["ArrowLeft"] ? 1 : 0);
      if (mv !== 0) combat.facing = mv;
      if (Math.abs(combat.vx) > CB.moveSpeed + 0.01) {
        // 반동 관성이 남음 → 즉시 덮지 않고 약한 공중 제어 + 서서히 감쇠.
        combat.vx += mv * 0.5;
        combat.vx *= combat.onGround ? 0.86 : 0.985;
        combat.vx = Math.max(-CB.maxRecoilH, Math.min(CB.maxRecoilH, combat.vx));
      } else {
        combat.vx = mv * CB.moveSpeed;
      }
    }

    // 점프(잠금 중 금지).
    if (!controlLocked && (keys["ArrowUp"] || keys[" "]) && combat.onGround) {
      combat.vy = CB.jumpV; combat.onGround = false;
    }

    // 중력·적분.
    combat.vy += CB.gravity;
    combat.px += combat.vx;
    combat.py += combat.vy;
    if (combat.px < 8) combat.px = 8;
    if (combat.px > CB.w - CB.playerW - 8) combat.px = CB.w - CB.playerW - 8;
    if (combat.py >= CB.floor - CB.playerH) { combat.py = CB.floor - CB.playerH; combat.vy = 0; combat.onGround = true; }

    const invuln = now < combat.iframeUntil;

    // 반동 궤적 = 공격. 공격 창 동안 몸이 적과 겹치면 제압(반동 1회당 1히트).
    if (attacking && !combat.recoilHitThisShot &&
        aabb(combat.px, combat.py, CB.playerW, CB.playerH, combat.ex, combat.ey, CB.enemyW, CB.enemyH)) {
      combat.recoilHitThisShot = true;
      combat.stagger -= COMBAT.reboundAttackDamage;
      combat.hitFlashUntil = now + 140;
      if (combat.stagger <= 0) { combat.stagger = 0; subdue(); return; }
    }

    // 적 접촉 피해 — 반동 공격 중이 아닐 때만, 쿨다운·i-frame 존중.
    if (!attacking && !invuln && now - combat.lastContactAt > CB.contactCooldownMs &&
        aabb(combat.px, combat.py, CB.playerW, CB.playerH, combat.ex, combat.ey, CB.enemyW, CB.enemyH)) {
      combat.lastContactAt = now;
      applyCombatHit("contact");
      if (state.gameOver) return;
    }

    // 적 탄막 발사.
    if (now - combat.lastBulletAt > CB.bulletEveryMs) {
      combat.lastBulletAt = now;
      const cy = combat.ey + CB.enemyH * 0.4;
      const dx = (combat.px + CB.playerW / 2) - (combat.ex);
      const dy = (combat.py + CB.playerH / 2) - cy;
      const len = Math.hypot(dx, dy) || 1;
      combat.bullets.push({ x: combat.ex, y: cy, vx: (dx / len) * CB.bulletSpeed, vy: (dy / len) * CB.bulletSpeed });
    }

    // 탄막 이동·충돌.
    for (let i = combat.bullets.length - 1; i >= 0; i--) {
      const b = combat.bullets[i];
      b.x += b.vx; b.y += b.vy;
      if (b.x < -20 || b.x > CB.w + 20 || b.y < -20 || b.y > CB.h + 20) { combat.bullets.splice(i, 1); continue; }
      if (aabb(combat.px, combat.py, CB.playerW, CB.playerH, b.x - CB.bulletR, b.y - CB.bulletR, CB.bulletR * 2, CB.bulletR * 2)) {
        combat.bullets.splice(i, 1);
        if (!invuln) { applyCombatHit("bullet"); if (state.gameOver) return; }
      }
    }
  }

  function subdue() {
    combat.subdued = true;
    combat.bullets = [];
    const el = combatEls();
    if (el.prompt) { el.prompt.textContent = "제압 · Z 복귀"; el.prompt.classList.add("is-on"); }
  }

  function drawCombat() {
    const el = combatEls();
    if (!el.overlay) return;
    fitCombatScale();
    const now = combat.t;
    const invuln = now < combat.iframeUntil;
    const recoiling = now < combat.recoilUntil;
    if (el.player) {
      el.player.style.transform = `translate(${combat.px}px, ${combat.py}px)`;
      el.player.classList.toggle("is-invuln", invuln);
      el.player.classList.toggle("is-recoil", recoiling);
    }
    if (el.enemy) {
      el.enemy.style.transform = `translate(${combat.ex}px, ${combat.ey}px)`;
      el.enemy.classList.toggle("is-hit", now < (combat.hitFlashUntil || 0));
      el.enemy.classList.toggle("is-subdued", combat.subdued);
    }
    if (el.stagger) el.stagger.style.width = Math.max(0, (combat.stagger / COMBAT.enemyStagger) * 100) + "%";
    if (el.bullets) {
      // 재사용 없이 매 프레임 재구성(탄막 수가 적어 충분).
      const frag = [];
      for (const b of combat.bullets) frag.push(`<span class="cb-bullet" style="transform:translate(${b.x - CB.bulletR}px,${b.y - CB.bulletR}px)"></span>`);
      el.bullets.innerHTML = frag.join("");
    }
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
  function withState(inputState, fn) {
    const prev = state;
    state = clone(inputState);
    fn();
    const out = clone(state);
    state = prev;
    return out;
  }

  const api = {
    ROOMS, INITIAL_STATE, HOME_ID,
    clone, roomById, roomAt, isAdjacent, canEnter, canForce, canSelectRoom, depthOf, roomChoices,
    createState: () => clone(INITIAL_STATE),
    // 안개 공개 규칙 조회(inputState 기준). 진입한 방을 해결하기 전엔 그 이웃이 가려진다.
    isRevealed: (inputState, roomId) => {
      const prev = state; state = clone(inputState);
      const out = isRevealed(roomById(roomId));
      state = prev; return out;
    },
    // 방의 선택지 + 성공 확률 조회(inputState 기준).
    chances: (inputState, roomId) => {
      const prev = state; state = clone(inputState);
      const room = roomById(roomId);
      const out = roomChoices(room).map((c) => ({ id: c.id, label: c.label, chance: choiceChance(room, c), forced: c.forced }));
      state = prev; return out;
    },
    // 방향키 이동. opts.choice 로 진입 직후 선택지까지 확정 가능.
    simulateStep: (inputState, dx, dy, opts) =>
      withState(inputState, () => { step(dx, dy); if (opts && opts.choice) choose(opts.choice, opts.rng); }),
    // 셀 클릭 이동.
    simulateMoveTo: (inputState, roomId) => withState(inputState, () => moveTo(roomId)),
    // 선택지 확정. opts.rng 로 판정 고정. (드론 방 push/force → mode="combat" 전환)
    simulateChoose: (inputState, choiceId, opts) => withState(inputState, () => choose(choiceId, opts && opts.rng)),
    // HOME 회수(현재 위치가 HOME 일 때).
    simulateExtract: (inputState) => withState(inputState, () => { if (state.currentId === HOME_ID && state.visited.length > 1) extract(); }),
    // ── 전투 결과 로직(순수) — 실시간 물리는 DOM 층, 결과만 상태 반영 ──
    // 전투 피해 1회. type: "bullet"(-8) | "contact"(-10). 0 이하 → 신체 붕괴.
    simulateCombatHit: (inputState, type) => withState(inputState, () => applyCombatHit(type)),
    // 적 제압 → 드론 방 성공 해결(reward/visited/line/정신력 stress), mode="grid".
    simulateResolveCombatWin: (inputState) => withState(inputState, () => resolveCombatWin()),
    // 붕괴(gameOver) 상태에서 재출력 → escalation 적용/자아 소실 판정, mode="grid".
    simulateReprint: (inputState) => withState(inputState, () => reprint()),
    // ── 반동 점프 순수 수학(headless 검증용) ──────────────────────────────
    // 조준 방향의 정규화된 '반대' 벡터. shot 오른쪽 (1,0) → (-1,0).
    recoilDirFor: (shotX, shotY) => recoilDirFor(shotX, shotY),
    // 현재 속도에 반동 임펄스를 더하고 CB 상한으로 클램프한 결과.
    applyRecoilVelocity: (vx, vy, shotX, shotY) => applyRecoilVelocity(vx, vy, shotX, shotY),
    // 반동 튜닝값(테스트 클램프 검증용).
    combatTuning: { recoilForce: CB.recoilForce, maxRecoilH: CB.maxRecoilH, maxRecoilUp: CB.maxRecoilUp, maxRecoilFall: CB.maxRecoilFall }
  };

  globalThis.SignalResidue = api;

  if (typeof document !== "undefined") {
    const boot = () => {
      const rb = document.getElementById("restartButton");
      if (rb) rb.addEventListener("click", restart);
      document.addEventListener("keydown", onKeydown);
      document.addEventListener("keyup", onKeyup);
      render();
      window.addEventListener("resize", renderReticle);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
  }
})();

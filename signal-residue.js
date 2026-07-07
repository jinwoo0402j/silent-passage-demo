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
    contactDamage: 10       // 적 접촉 → integrity -10
  };

  const STATUS_EVENT_MS = 1600;
  const RIGHT_ARM_DAMAGE = {
    recoil: 1,
    combatHit: 6,
    force: 10,
    lockedFail: 14,
  };
  const STATUS_PORTRAITS = {
    normal: "./assets/ui/signal-residue/type07a-status-normal.png",
    anxious: "./assets/ui/signal-residue/type07a-status-anxious.png",
    hurt: "./assets/ui/signal-residue/type07a-status-hurt.png",
    combined: "./assets/ui/signal-residue/type07a-status-combined.png",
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
    rightArm: 100,       // 오른팔 출력 회로. v1은 오른팔만 별도 추적.
    statusEvent: null,   // { portraitKey, until } — 최근 사건 표정 우선 표시.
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
  let statusRefreshTimer = 0;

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
  function getNowMs() {
    return typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  }
  function statusValue(v, fallback = 100) {
    return Number.isFinite(v) ? clamp(v) : fallback;
  }

  function getRightArmStage(value) {
    const v = statusValue(value);
    if (v <= 0) return { key: "offline", label: "출력 끊김", line: "오른팔 응답 없음" };
    if (v < 40) return { key: "critical", label: "손상", line: "회로 노이즈 증가" };
    if (v < 70) return { key: "strained", label: "열화", line: "손끝 떨림 감지" };
    return { key: "stable", label: "출력 안정", line: "반동 회로 정상" };
  }

  function getBodyStage(value) {
    const v = statusValue(value);
    if (v <= 0) return { key: "collapse", label: "신체 붕괴", line: "재출력 대기" };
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
    const rightArm = statusValue(inputState && inputState.rightArm);
    const mentalBad = mind < 55;
    const physicalBad = hp < 70 || rightArm < 70;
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
    return getBasePortraitKey(inputState || INITIAL_STATE);
  }

  function getDaughterStatus(inputState, nowMs = getNowMs()) {
    const source = inputState || INITIAL_STATE;
    const portraitKey = getPortraitKey(source, nowMs);
    const rightArm = statusValue(source.rightArm);
    const integrity = statusValue(source.integrity);
    const stability = statusValue(source.stability, 82);
    return {
      portraitKey,
      portraitSrc: STATUS_PORTRAITS[portraitKey],
      eventActive: isStatusEventActive(source.statusEvent, nowMs),
      integrity,
      stability,
      rightArm,
      bodyStage: getBodyStage(integrity),
      mindStage: getMindStage(stability),
      rightArmStage: getRightArmStage(rightArm),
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
    const physical = (damage.hp || 0) > 0 || (damage.arm || 0) > 0;
    const mental = (damage.mind || 0) > 0 || !!damage.forced;
    if (physical && mental) return queueStatusEvent(targetState, "combined", nowMs);
    if (mental) return queueStatusEvent(targetState, "anxious", nowMs);
    if (physical) return queueStatusEvent(targetState, "hurt", nowMs);
    return targetState;
  }

  function applyRightArmDamage(targetState, amount, eventKind = "arm", nowMs = getNowMs(), queueEvent = true) {
    if (!targetState || !Number.isFinite(amount) || amount <= 0) return targetState;
    targetState.rightArm = clamp((Number.isFinite(targetState.rightArm) ? targetState.rightArm : 100) - amount);
    if (queueEvent) {
      const forced = eventKind === "force";
      setStatusEventFromDamage(targetState, { arm: amount, forced }, nowMs);
    }
    return targetState;
  }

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
      if (choice.forced) {
        const now = getNowMs();
        applyChoiceCost(choice); // 강제는 사회적 비용을 지금 치른다.
        applyRightArmDamage(state, RIGHT_ARM_DAMAGE.force, "force", now, false);
        setStatusEventFromDamage(state, { arm: RIGHT_ARM_DAMAGE.force, forced: true }, now);
      }
      state.mode = "combat";
      state.combatCtx = { roomId: room.id, forced: !!choice.forced };
      state.lastEvent = null;
      renderIfMounted();
      return;
    }

    // 해결됨.
    if (!state.visited.includes(room.id)) state.visited.push(room.id);
    state.pending = null;

    const now = getNowMs();
    let armDamage = 0;
    applyChoiceCost(choice);
    if (choice.forced) {
      armDamage += RIGHT_ARM_DAMAGE.force;
      applyRightArmDamage(state, RIGHT_ARM_DAMAGE.force, "force", now, false);
    }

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
    if (room.locked && !success) {
      armDamage += RIGHT_ARM_DAMAGE.lockedFail;
      applyRightArmDamage(state, RIGHT_ARM_DAMAGE.lockedFail, "locked-fail", now, false);
    }
    state.integrity = clamp(state.integrity - hp);
    state.stability = clamp(state.stability - mind);
    setStatusEventFromDamage(state, { hp, mind, arm: armDamage, forced: choice.forced }, now);
    // 결과판용: 상황별 아이 대사(성공/실패/강제 버킷) + 성공 시 이번에 얻은 보상(자리표시).
    const bucket = choice.forced ? "force" : success ? "success" : "fail";
    const line = (room.lines && room.lines[bucket]) || room.line;
    state.lastEvent = {
      roomId: room.id, choiceId: choice.id, chance, roll, success, hp, mind,
      rightArm: armDamage,
      line, reward: success ? room.reward : null
    };
    state.log.unshift(
      `${room.name} · ${choice.label} · ${success ? "성공" : "실패"} (확률 ${chance}% / 판정 ${roll}) · HP-${hp} 정신-${mind}${armDamage ? ` 오른팔-${armDamage}` : ""}`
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
    state.rightArm = hpCap;
    state.statusEvent = null;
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
    const now = getNowMs();
    state.integrity = clamp(state.integrity - dmg);
    applyRightArmDamage(state, RIGHT_ARM_DAMAGE.combatHit, "combat-hit", now, false);
    setStatusEventFromDamage(state, { hp: dmg, arm: RIGHT_ARM_DAMAGE.combatHit }, now);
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
    setStatusEventFromDamage(state, { mind }, getNowMs());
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
    renderDaughterStatus();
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

  function renderDaughterStatus() {
    const panel = document.getElementById("daughterStatus");
    if (!panel) return;
    const now = getNowMs();
    const status = getDaughterStatus(state, now);
    panel.dataset.portrait = status.portraitKey;
    panel.dataset.armStage = status.rightArmStage.key;

    const portrait = document.getElementById("daughterPortrait");
    if (portrait && portrait.getAttribute("src") !== status.portraitSrc) {
      portrait.setAttribute("src", status.portraitSrc);
    }
    if (portrait) {
      portrait.setAttribute("alt", `딸 상태 초상화 · ${status.portraitKey}`);
    }

    setText("rightArmState", status.rightArmStage.label);
    setText("rightArmLine", status.rightArmStage.line);
    setText("rightArmValue", `${status.rightArm} / 100`);

    const arm = document.getElementById("rightArmCircuit");
    if (arm) {
      arm.dataset.stage = status.rightArmStage.key;
      arm.style.setProperty("--arm-fill", `${status.rightArm}%`);
    }
    if (status.eventActive && state.statusEvent) scheduleStatusEventRefresh(state.statusEvent.until);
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
      rightArmDamageQueued: 0,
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
    model.rightArmDamageQueued = (model.rightArmDamageQueued || 0) + RIGHT_ARM_DAMAGE.recoil;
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
    if (combat && combat.rightArmDamageQueued > 0) {
      const armDamage = combat.rightArmDamageQueued;
      const now = getNowMs();
      combat.rightArmDamageQueued = 0;
      applyRightArmDamage(state, armDamage, "recoil", now, false);
      setStatusEventFromDamage(state, { arm: armDamage }, now);
      renderDaughterStatus();
    }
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
    getDaughterStatus,
    getPortraitKey,
    getRightArmStage,
    applyRightArmDamage,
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

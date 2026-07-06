(function () {
  "use strict";

  const ROOMS = [
    null,
    {
      id: "memory",
      x: 1,
      y: 0,
      name: "기억 단말",
      icon: "◇",
      code: "MEM",
      kind: "memory",
      hint: "기억 단서 / 정신 부담",
      desc: "깨진 단말에서 히로인의 이름과 비슷한 음성이 반복된다.",
      reward: { clue: 1 },
      damage: 0,
      stress: 12,
      line: "“이 목소리... 저랑 닮았어요. 이상해요.”"
    },
    {
      id: "locked",
      x: 2,
      y: 0,
      name: "잠긴 격벽",
      icon: "▣",
      code: "LOCK",
      kind: "danger",
      locked: true,
      hint: "강제 명령 필요 / 큰 보상",
      desc: "격벽 너머에는 희귀 부품 상자가 보인다. 수동 개방은 불가능하다.",
      reward: { parts: 10, clue: 1 },
      damage: 18,
      stress: 20,
      line: "“팔 출력 제한을 풀면 열 수는 있어요. 근데... 아플 것 같아요.”"
    },
    {
      id: "start",
      x: 0,
      y: 1,
      name: "회수 지점",
      icon: "⌂",
      code: "HOME",
      kind: "safe",
      hint: "언제든 귀환 가능",
      desc: "드론 회수 신호가 닿는 마지막 안전 구역.",
      reward: {},
      damage: 0,
      stress: 0,
      line: "“여기면 바로 돌아갈 수 있죠?”"
    },
    {
      id: "safe",
      x: 1,
      y: 1,
      name: "안전 창고",
      icon: "□",
      code: "SAFE",
      kind: "safe",
      hint: "부품 소량 / 낮은 위험",
      desc: "반쯤 잠긴 창고. 쓸 만한 부품이 조금 남아 있다.",
      reward: { parts: 4 },
      damage: 2,
      stress: 3,
      line: "“이 정도면 괜찮아요. 챙기고 돌아가도 돼요.”"
    },
    {
      id: "combat",
      x: 2,
      y: 1,
      name: "감시 드론",
      icon: "!",
      code: "HOST",
      kind: "danger",
      hint: "전투 / 자원 증가",
      desc: "망가진 감시 드론이 통로를 긁으며 왕복한다.",
      reward: { power: 6, parts: 3 },
      damage: 12,
      stress: 10,
      line: "“저거 지나가면 더 안쪽까지 갈 수 있어요.”"
    },
    null,
    {
      id: "power",
      x: 1,
      y: 2,
      name: "전력실",
      icon: "⌁",
      code: "PWR",
      kind: "risk",
      hint: "전력 / 중간 위험",
      desc: "물이 찬 바닥 아래로 전선이 떠 있다. 전력 팩은 아직 살아 있다.",
      reward: { power: 8 },
      damage: 7,
      stress: 6,
      line: "“발 조심하면 돼요. 천천히 하면요.”"
    },
    {
      id: "rare",
      x: 2,
      y: 2,
      name: "희귀 부품",
      icon: "⬡",
      code: "PART",
      kind: "risk",
      hint: "큰 보상 / 귀환 거리 증가",
      desc: "출력 장치에 쓸 수 있는 부품이 보인다. 여기까지 오면 회수 신호가 약해진다.",
      reward: { parts: 7, power: 3 },
      damage: 10,
      stress: 9,
      line: "“저거 있으면 다음엔 덜 아프게 고칠 수 있겠죠?”"
    }
  ];

  const INITIAL_STATE = {
    currentId: "start",
    visited: ["start"],
    pendingLoot: { parts: 0, power: 0, clue: 0 },
    securedLoot: { parts: 0, power: 0, clue: 0 },
    integrity: 100,
    stability: 82,
    trust: 64,
    adminTrust: 45,
    ethics: 0,
    forced: 0,
    extracted: false,
    selectedId: "start",
    log: ["회수 신호 확인. 아이를 도시 외곽에 투입했다."]
  };

  let state = clone(INITIAL_STATE);
  let moveNoticeTimer = null;

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function roomById(id) {
    return ROOMS.find((room) => room && room.id === id) || null;
  }

  function currentRoom() {
    return roomById(state.currentId);
  }

  function selectedRoom() {
    return roomById(state.selectedId) || currentRoom();
  }

  function roomAt(x, y) {
    return ROOMS.find((room) => room && room.x === x && room.y === y) || null;
  }

  function isAdjacent(a, b) {
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
  }

  function adjacentRooms() {
    const current = currentRoom();
    return ROOMS.filter((room) => room && current && isAdjacent(current, room));
  }

  function canEnter(room) {
    return room && !room.locked && adjacentRooms().some((next) => next.id === room.id);
  }

  function canForce(room) {
    return room && room.locked && adjacentRooms().some((next) => next.id === room.id);
  }

  function canSelectRoom(room) {
    return room && (room.id === state.currentId || canEnter(room) || canForce(room));
  }

  function moveCursor(dx, dy) {
    if (state.extracted) return false;
    const selected = selectedRoom();
    if (!selected) return false;
    const next = roomAt(selected.x + dx, selected.y + dy);
    if (!canSelectRoom(next)) {
      showMoveBlocked();
      return false;
    }
    state.selectedId = next.id;
    clearMoveBlocked();
    renderIfMounted();
    return true;
  }

  function activateSelected() {
    if (state.extracted) return;
    const room = selectedRoom();
    if (!room || room.id === state.currentId) return;
    if (canEnter(room)) enterRoom(room.id);
    else if (canForce(room)) enterRoom(room.id, true);
  }

  function handleKeydown(event) {
    const keyActions = {
      ArrowUp: () => moveCursor(0, -1),
      ArrowDown: () => moveCursor(0, 1),
      ArrowLeft: () => moveCursor(-1, 0),
      ArrowRight: () => moveCursor(1, 0),
      z: activateSelected,
      Z: activateSelected
    };
    const action = keyActions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  function showMoveBlocked() {
    if (typeof document === "undefined") return;
    const mapPanel = document.querySelector(".map-panel");
    if (!mapPanel) return;
    let notice = document.getElementById("moveNotice");
    if (!notice) {
      notice = document.createElement("div");
      notice.id = "moveNotice";
      notice.className = "move-notice";
      notice.setAttribute("role", "status");
      mapPanel.append(notice);
    }
    notice.textContent = "이동 불가";
    notice.classList.remove("is-active");
    void notice.offsetWidth;
    notice.classList.add("is-active");
    if (moveNoticeTimer) clearTimeout(moveNoticeTimer);
    moveNoticeTimer = setTimeout(() => {
      notice.classList.remove("is-active");
    }, 650);
  }

  function clearMoveBlocked() {
    if (moveNoticeTimer) {
      clearTimeout(moveNoticeTimer);
      moveNoticeTimer = null;
    }
    if (typeof document === "undefined") return;
    document.getElementById("moveNotice")?.classList.remove("is-active");
  }

  function enterRoom(roomId, forced = false) {
    const room = roomById(roomId);
    if (!room || state.extracted) return;
    if (!forced && !canEnter(room)) return;
    if (forced && !canForce(room)) return;

    state.currentId = room.id;
    state.selectedId = room.id;
    clearMoveBlocked();
    if (!state.visited.includes(room.id)) {
      state.visited.push(room.id);
      addLoot(room.reward, forced ? 1.35 : 1);
      state.integrity = clamp(state.integrity - room.damage - (forced ? 4 : 0));
      state.stability = clamp(state.stability - room.stress - (forced ? 13 : 0));
      state.trust = clamp(state.trust + (forced ? -9 : room.kind === "safe" ? 2 : -1));
      state.adminTrust = clamp(state.adminTrust + (forced ? 8 : 2));
      state.ethics = clamp(state.ethics + (forced ? 13 : state.stability < 35 ? 3 : 0));
      if (forced) state.forced += 1;
    }

    if (state.integrity <= 0 || state.stability <= 0) {
      state.extracted = true;
      state.log.unshift("기능 정지. 회수 선택이 사라졌다.");
      renderIfMounted();
      return;
    }

    state.log.unshift(forced ? `강제 명령: ${room.name} 진입.` : `${room.name} 진입.`);
    renderIfMounted();
  }

  function addLoot(reward, scale) {
    Object.entries(reward).forEach(([key, value]) => {
      state.pendingLoot[key] = Math.round(state.pendingLoot[key] + value * scale);
    });
  }

  function extract() {
    if (state.extracted) return;
    Object.keys(state.pendingLoot).forEach((key) => {
      state.securedLoot[key] += state.pendingLoot[key];
      state.pendingLoot[key] = 0;
    });
    state.extracted = true;
    state.adminTrust = clamp(state.adminTrust - 6);
    state.ethics = clamp(state.ethics - 3);
    state.trust = clamp(state.trust + 4);
    state.log.unshift("회수했다. 얻은 것은 적지만 아이는 돌아왔다.");
    renderIfMounted();
  }

  function restart() {
    state = clone(INITIAL_STATE);
    renderIfMounted();
  }

  function clamp(value) {
    return Math.max(0, Math.min(100, Math.round(value)));
  }

  function lootText(loot) {
    const labels = { parts: "부품", power: "전력", clue: "단서" };
    return Object.entries(loot)
      .filter(([, value]) => value > 0)
      .map(([key, value]) => `${labels[key]} ${value}`)
      .join(", ") || "없음";
  }

  function heroineLine(room) {
    if (state.extracted && state.integrity <= 0) return "“...”";
    if (state.extracted) return "“돌아와서 다행이에요. 조금 아깝긴 하지만요.”";
    if (state.forced >= 1 && state.stability < 55) return "“명령이면 갈게요. 근데 조금만 천천히 말해줘요.”";
    if (state.stability < 35) return "“아빠, 저 지금은 돌아가고 싶어요.”";
    return room.line;
  }

  function render() {
    renderGrid();
  }

  function renderIfMounted() {
    if (typeof document !== "undefined") {
      render();
    }
  }

  function renderGrid() {
    const grid = document.getElementById("grid");
    grid.replaceChildren();
    const adjacentIds = new Set(adjacentRooms().map((room) => room.id));
    const selectedId = selectedRoom()?.id;
    ROOMS.forEach((room, index) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cell";
      if (!room) {
        cell.classList.add("is-empty");
        cell.disabled = true;
        grid.append(cell);
        return;
      }
      const visible = room.id === state.currentId || state.visited.includes(room.id) || adjacentIds.has(room.id);
      if (visible) {
        cell.classList.add(room.kind);
        if (room.locked) cell.classList.add("is-locked");
      } else {
        cell.classList.add("is-unknown");
      }
      if (room.id === state.currentId) cell.classList.add("is-current");
      if (room.id === selectedId) cell.classList.add("is-selected");
      if (state.visited.includes(room.id)) cell.classList.add("is-visited");
      if (adjacentIds.has(room.id) && room.id !== state.currentId && !state.extracted) cell.classList.add("is-adjacent");
      cell.disabled = state.extracted || !visible || room.id === state.currentId || (!canEnter(room) && !canForce(room));
      cell.dataset.roomId = room.id;
      cell.setAttribute("aria-label", visible ? `${room.name}: ${room.hint}` : "미확인 구역");
      cell.innerHTML = visible
        ? `<span class="cell-icon" aria-hidden="true">${room.icon}</span><span class="cell-code">${room.code}</span>`
        : '<span class="cell-icon unknown-icon" aria-hidden="true">?</span><span class="cell-code">UNK</span>';
      cell.addEventListener("click", () => {
        state.selectedId = room.id;
        if (canEnter(room)) enterRoom(room.id);
        else if (canForce(room)) {
          render();
        }
      });
      grid.append(cell);
    });
  }

  const api = {
    ROOMS,
    INITIAL_STATE,
    clone,
    roomById,
    roomAt,
    isAdjacent,
    canSelectRoom,
    selectedRoom,
    moveCursor,
    activateSelected,
    createState: () => clone(INITIAL_STATE),
    simulateEnter: (inputState, roomId, forced = false) => {
      const prev = state;
      state = clone(inputState);
      enterRoom(roomId, forced);
      const output = clone(state);
      state = prev;
      return output;
    },
    simulateCursor: (inputState, dx, dy, activate = false) => {
      const prev = state;
      state = clone(inputState);
      moveCursor(dx, dy);
      if (activate) activateSelected();
      const output = clone(state);
      state = prev;
      return output;
    }
  };

  globalThis.ExpeditionGridPrototype = api;

  if (typeof document !== "undefined") {
    document.getElementById("restartButton")?.addEventListener("click", restart);
    document.addEventListener("keydown", handleKeydown);
    render();
  }
})();

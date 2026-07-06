(function () {
  "use strict";

  const DEFAULT_DOC = "worldlines/07a-rooftop-sequence.worldline.json";
  const DEFAULT_IMAGE = "assets/backgrounds/shelter_bg.png";
  const NULL_TEXT = "(없음)";

  const state = {
    doc: { startId: null, nodes: [] },
    currentId: null,
    flags: new Set(),
    tags: new Set(),
    visited: new Set(),
    route: [],
    log: [],
    snapshots: [],
    search: "",
    docUrl: DEFAULT_DOC,
    defaultImage: DEFAULT_IMAGE
  };

  const els = {
    backButton: document.getElementById("backButton"),
    restartButton: document.getElementById("restartButton"),
    editorLink: document.getElementById("editorLink"),
    importFileInput: document.getElementById("importFileInput"),
    sceneImage: document.getElementById("sceneImage"),
    sceneFallback: document.getElementById("sceneFallback"),
    sceneFallbackTag: document.getElementById("sceneFallbackTag"),
    currentNodeLabel: document.getElementById("currentNodeLabel"),
    stepLabel: document.getElementById("stepLabel"),
    sceneTitle: document.getElementById("sceneTitle"),
    currentTagRow: document.getElementById("currentTagRow"),
    lineList: document.getElementById("lineList"),
    choiceList: document.getElementById("choiceList"),
    statusPill: document.getElementById("statusPill"),
    visitedCount: document.getElementById("visitedCount"),
    flagCount: document.getElementById("flagCount"),
    tagCount: document.getElementById("tagCount"),
    flagList: document.getElementById("flagList"),
    tagList: document.getElementById("tagList"),
    routeList: document.getElementById("routeList"),
    eventLog: document.getElementById("eventLog"),
    nodeCountLabel: document.getElementById("nodeCountLabel"),
    nodeSearchInput: document.getElementById("nodeSearchInput"),
    debugMap: document.getElementById("debugMap"),
    debugNodeList: document.getElementById("debugNodeList")
  };

  function normalizeStringArray(value) {
    return Array.isArray(value) ? value.map((entry) => String(entry)).filter(Boolean) : [];
  }

  function normalizeLineArray(value) {
    return Array.isArray(value) ? value.map((entry) => String(entry)) : [];
  }

  function normalizeChoice(choice) {
    const source = choice && typeof choice === "object" ? choice : {};
    return {
      text: typeof source.text === "string" ? source.text : String(source.text ?? ""),
      target: typeof source.target === "string" ? source.target : String(source.target ?? ""),
      set_flags: normalizeStringArray(source.set_flags),
      require_flags: normalizeStringArray(source.require_flags)
    };
  }

  function normalizeNode(node, index) {
    const source = node && typeof node === "object" ? node : {};
    return {
      id: typeof source.id === "string" && source.id ? source.id : `prototype-node-${String(index + 1).padStart(3, "0")}`,
      worldline_tags: normalizeStringArray(source.worldline_tags),
      lines: normalizeLineArray(source.lines),
      choices: Array.isArray(source.choices) ? source.choices.map(normalizeChoice) : [],
      continuation: source.continuation === null || typeof source.continuation === "undefined" ? null : String(source.continuation),
      x: typeof source.x === "number" && Number.isFinite(source.x) ? source.x : 80 + (index % 4) * 330,
      y: typeof source.y === "number" && Number.isFinite(source.y) ? source.y : 80 + Math.floor(index / 4) * 230,
      image: imageFromNode(source)
    };
  }

  function imageFromNode(source) {
    return String(source.image || source.image_url || source.background || source.background_image || "").trim();
  }

  function normalizeDoc(doc) {
    const source = doc && typeof doc === "object" ? doc : {};
    return {
      startId: source.startId === null || typeof source.startId === "undefined" ? null : String(source.startId),
      nodes: Array.isArray(source.nodes) ? source.nodes.map(normalizeNode) : []
    };
  }

  function nodeById(id) {
    return state.doc.nodes.find((node) => node.id === id) || null;
  }

  function startNode() {
    return nodeById(state.doc.startId) || state.doc.nodes[0] || null;
  }

  function currentNode() {
    return nodeById(state.currentId);
  }

  function resetRun(startId = null, reason = "start") {
    const node = startId ? nodeById(startId) : startNode();
    state.currentId = node?.id || null;
    state.flags = new Set();
    state.tags = new Set();
    state.visited = new Set();
    state.route = [];
    state.log = [];
    state.snapshots = [];
    enterCurrentNode(reason);
    renderAll();
  }

  function enterCurrentNode(reason) {
    const node = currentNode();
    if (!node) {
      addLog("노드 없음", "문서에 시작 가능한 노드가 없습니다.");
      return;
    }
    node.worldline_tags.forEach((tag) => state.tags.add(tag));
    state.visited.add(node.id);
    state.route.push({ id: node.id, reason, flags: [...state.flags], tags: [...state.tags] });
    addLog(reason === "jump" ? "디버그 점프" : "노드 진입", node.id);
  }

  function addLog(title, detail) {
    state.log.unshift({ title, detail, step: state.route.length });
    if (state.log.length > 80) {
      state.log.length = 80;
    }
  }

  function snapshot() {
    return {
      currentId: state.currentId,
      flags: [...state.flags],
      tags: [...state.tags],
      visited: [...state.visited],
      route: state.route.map((entry) => ({ ...entry, flags: [...entry.flags], tags: [...entry.tags] })),
      log: state.log.map((entry) => ({ ...entry }))
    };
  }

  function restore(snapshotValue) {
    state.currentId = snapshotValue.currentId;
    state.flags = new Set(snapshotValue.flags);
    state.tags = new Set(snapshotValue.tags);
    state.visited = new Set(snapshotValue.visited);
    state.route = snapshotValue.route.map((entry) => ({ ...entry, flags: [...entry.flags], tags: [...entry.tags] }));
    state.log = snapshotValue.log.map((entry) => ({ ...entry }));
    renderAll();
  }

  function moveTo(id, reason, setFlags = []) {
    if (!nodeById(id)) {
      addLog("이동 실패", id || "(빈 target)");
      renderAll();
      return;
    }
    state.snapshots.push(snapshot());
    setFlags.forEach((flag) => state.flags.add(flag));
    if (setFlags.length) {
      addLog("플래그 ON", setFlags.join(", "));
    }
    state.currentId = id;
    enterCurrentNode(reason);
    renderAll();
  }

  function choose(index) {
    const node = currentNode();
    const choice = node?.choices[index];
    if (!node || !choice) {
      return;
    }
    const missing = missingFlags(choice);
    if (missing.length) {
      addLog("잠긴 선택지", `${choice.text || NULL_TEXT}: ${missing.join(", ")}`);
      renderAll();
      return;
    }
    addLog("선택", choice.text || NULL_TEXT);
    moveTo(choice.target, choice.text || "choice", choice.set_flags);
  }

  function continueNode() {
    const node = currentNode();
    if (!node || !node.continuation) {
      return;
    }
    addLog("계속", node.continuation);
    moveTo(node.continuation, "continue");
  }

  function jumpToNode(id) {
    resetRun(id, "jump");
  }

  function missingFlags(choice) {
    return choice.require_flags.filter((flag) => !state.flags.has(flag));
  }

  function renderAll() {
    renderScene();
    renderTracker();
    renderDebugger();
  }

  function renderScene() {
    const node = currentNode();
    els.backButton.disabled = state.snapshots.length === 0;
    els.currentNodeLabel.textContent = node?.id || "노드 없음";
    els.stepLabel.textContent = `${Math.max(state.route.length - 1, 0)} steps`;
    els.sceneTitle.textContent = node?.id || "노드 없음";

    els.currentTagRow.replaceChildren();
    if (node?.worldline_tags.length) {
      node.worldline_tags.forEach((tag) => els.currentTagRow.append(chip(tag)));
    } else {
      els.currentTagRow.append(chip("태그 없음", "is-muted"));
    }

    renderImage(node);
    renderLines(node);
    renderChoices(node);
  }

  function renderImage(node) {
    const src = node?.image || state.defaultImage;
    els.sceneFallbackTag.textContent = node?.worldline_tags[0] || "WORLDLINE";
    if (!src) {
      els.sceneImage.removeAttribute("src");
      els.sceneImage.closest(".scene-frame").classList.add("is-fallback");
      return;
    }
    els.sceneImage.closest(".scene-frame").classList.remove("is-fallback");
    if (els.sceneImage.getAttribute("src") !== src) {
      els.sceneImage.src = src;
    }
  }

  function renderLines(node) {
    els.lineList.replaceChildren();
    const lines = node?.lines || [];
    if (!lines.length) {
      const empty = document.createElement("div");
      empty.className = "script-line";
      empty.textContent = "대사 없음";
      els.lineList.append(empty);
      return;
    }
    lines.forEach((line) => {
      const item = document.createElement("div");
      item.className = "script-line";
      item.textContent = line;
      els.lineList.append(item);
    });
  }

  function renderChoices(node) {
    els.choiceList.replaceChildren();
    if (!node) {
      return;
    }
    if (node.choices.length) {
      node.choices.forEach((choice, index) => {
        const missing = missingFlags(choice);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "choice-button";
        button.classList.toggle("is-locked", missing.length > 0);
        button.disabled = missing.length > 0 || !nodeById(choice.target);
        button.dataset.choiceIndex = String(index);
        const title = document.createElement("strong");
        title.textContent = choice.text || "(빈 선택지)";
        const meta = document.createElement("span");
        meta.textContent = choiceMeta(choice, missing);
        button.append(title, meta);
        els.choiceList.append(button);
      });
      return;
    }
    if (node.continuation) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "choice-button is-continuation";
      button.dataset.continue = "true";
      const title = document.createElement("strong");
      title.textContent = "계속";
      const meta = document.createElement("span");
      meta.textContent = `-> ${node.continuation}`;
      button.append(title, meta);
      button.disabled = !nodeById(node.continuation);
      els.choiceList.append(button);
      return;
    }
    const ending = document.createElement("div");
    ending.className = "ending";
    ending.textContent = "세계선의 끝";
    els.choiceList.append(ending);
  }

  function choiceMeta(choice, missing) {
    const parts = [`-> ${choice.target || "(빈 target)"}`];
    if (choice.set_flags.length) {
      parts.push(`+${choice.set_flags.join(" +")}`);
    }
    if (choice.require_flags.length) {
      parts.push(missing.length ? `잠김: ${missing.join(", ")}` : `필요: ${choice.require_flags.join(", ")}`);
    }
    if (!nodeById(choice.target)) {
      parts.push("깨진 target");
    }
    return parts.join("  ");
  }

  function renderTracker() {
    els.statusPill.textContent = currentNode() ? "실행 중" : "대기";
    els.visitedCount.textContent = String(state.visited.size);
    els.flagCount.textContent = String(state.flags.size);
    els.tagCount.textContent = String(state.tags.size);

    renderChipList(els.flagList, [...state.flags], "플래그 없음");
    renderChipList(els.tagList, [...state.tags], "태그 없음");

    els.routeList.replaceChildren();
    state.route.forEach((entry) => {
      const item = document.createElement("li");
      const strong = document.createElement("strong");
      strong.textContent = entry.id;
      const span = document.createElement("span");
      span.textContent = ` ${entry.reason}`;
      item.append(strong, span);
      els.routeList.append(item);
    });

    els.eventLog.replaceChildren();
    state.log.forEach((entry) => {
      const item = document.createElement("div");
      item.className = "log-entry";
      item.textContent = `${entry.title}: ${entry.detail}`;
      els.eventLog.append(item);
    });
  }

  function renderChipList(container, values, emptyText) {
    container.replaceChildren();
    if (!values.length) {
      container.append(chip(emptyText, "is-muted"));
      return;
    }
    values.forEach((value) => container.append(chip(value)));
  }

  function chip(text, className = "") {
    const element = document.createElement("span");
    element.className = `chip ${className}`.trim();
    element.textContent = text;
    return element;
  }

  function renderDebugger() {
    const filtered = filteredNodes();
    els.nodeCountLabel.textContent = `${state.doc.nodes.length} nodes`;
    renderDebugMap(filtered);
    renderDebugNodeList(filtered);
  }

  function filteredNodes() {
    const query = state.search.trim().toLowerCase();
    if (!query) {
      return state.doc.nodes;
    }
    return state.doc.nodes.filter((node) => {
      const haystack = [node.id, ...node.worldline_tags, ...node.lines].join("\n").toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderDebugNodeList(nodes) {
    els.debugNodeList.replaceChildren();
    nodes.forEach((node) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "debug-node";
      button.dataset.nodeId = node.id;
      button.title = "두 번 클릭해 이 노드부터 진행";
      button.classList.toggle("is-current", node.id === state.currentId);
      button.classList.toggle("is-visited", state.visited.has(node.id));
      const title = document.createElement("strong");
      title.textContent = node.id;
      const meta = document.createElement("span");
      meta.textContent = `${node.worldline_tags.join(", ") || "태그 없음"} · ${node.choices.length} choices`;
      button.append(title, meta);
      els.debugNodeList.append(button);
    });
  }

  function renderDebugMap(nodes) {
    const svg = els.debugMap;
    svg.replaceChildren();
    if (!nodes.length) {
      svg.setAttribute("viewBox", "0 0 320 210");
      return;
    }
    const visibleIds = new Set(nodes.map((node) => node.id));
    const bounds = graphBounds(nodes);
    const width = 320;
    const height = 210;
    const pad = 18;
    const scale = Math.min((width - pad * 2) / Math.max(bounds.width, 1), (height - pad * 2) / Math.max(bounds.height, 1));
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

    state.doc.nodes.forEach((source) => {
      if (!visibleIds.has(source.id)) {
        return;
      }
      outgoingIds(source).forEach((targetId) => {
        const target = nodeById(targetId);
        if (!target || !visibleIds.has(target.id)) {
          return;
        }
        const start = mapPoint(source, bounds, scale, pad);
        const end = mapPoint(target, bounds, scale, pad);
        const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", `M ${start.x} ${start.y} L ${end.x} ${end.y}`);
        path.classList.add("debug-edge");
        path.classList.toggle("is-visited", state.visited.has(source.id) && state.visited.has(target.id));
        svg.append(path);
      });
    });

    nodes.forEach((node) => {
      const point = mapPoint(node, bounds, scale, pad);
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      group.classList.add("debug-map-node");
      group.classList.toggle("is-current", node.id === state.currentId);
      group.classList.toggle("is-visited", state.visited.has(node.id));
      group.setAttribute("tabindex", "0");
      group.dataset.nodeId = node.id;
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(point.x - 20));
      rect.setAttribute("y", String(point.y - 9));
      rect.setAttribute("width", "40");
      rect.setAttribute("height", "18");
      rect.setAttribute("rx", "4");
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", String(point.x));
      text.setAttribute("y", String(point.y + 3));
      text.setAttribute("text-anchor", "middle");
      text.textContent = shortNodeLabel(node.id);
      group.append(rect, text);
      svg.append(group);
    });
  }

  function graphBounds(nodes) {
    const minX = Math.min(...nodes.map((node) => node.x));
    const minY = Math.min(...nodes.map((node) => node.y));
    const maxX = Math.max(...nodes.map((node) => node.x));
    const maxY = Math.max(...nodes.map((node) => node.y));
    return { minX, minY, maxX, maxY, width: maxX - minX || 1, height: maxY - minY || 1 };
  }

  function mapPoint(node, bounds, scale, pad) {
    return {
      x: pad + (node.x - bounds.minX) * scale,
      y: pad + (node.y - bounds.minY) * scale
    };
  }

  function outgoingIds(node) {
    const ids = [];
    node.choices.forEach((choice) => {
      if (choice.target) {
        ids.push(choice.target);
      }
    });
    if (node.continuation) {
      ids.push(node.continuation);
    }
    return ids;
  }

  function shortNodeLabel(id) {
    return id.replace(/^shelter-/, "").replace(/-\d+$/, "").slice(0, 8);
  }

  function wireEvents() {
    els.restartButton.addEventListener("click", () => resetRun());
    els.backButton.addEventListener("click", () => {
      const previous = state.snapshots.pop();
      if (previous) {
        restore(previous);
      }
    });
    els.importFileInput.addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) {
        return;
      }
      try {
        const parsed = JSON.parse(await file.text());
        loadDoc(parsed, file.name);
      } catch (error) {
        window.alert(`JSON Import 실패: ${error.message}`);
      } finally {
        els.importFileInput.value = "";
      }
    });
    els.choiceList.addEventListener("click", (event) => {
      const choiceButton = event.target.closest("[data-choice-index]");
      if (choiceButton) {
        choose(Number(choiceButton.dataset.choiceIndex));
        return;
      }
      if (event.target.closest("[data-continue]")) {
        continueNode();
      }
    });
    els.nodeSearchInput.addEventListener("input", () => {
      state.search = els.nodeSearchInput.value;
      renderDebugger();
    });
    els.debugNodeList.addEventListener("dblclick", (event) => {
      const item = event.target.closest("[data-node-id]");
      if (item) {
        jumpToNode(item.dataset.nodeId);
      }
    });
    els.debugNodeList.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") {
        return;
      }
      const item = event.target.closest("[data-node-id]");
      if (item) {
        jumpToNode(item.dataset.nodeId);
      }
    });
    els.debugMap.addEventListener("dblclick", (event) => {
      const item = event.target.closest("[data-node-id]");
      if (item) {
        jumpToNode(item.dataset.nodeId);
      }
    });
    els.debugMap.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") {
        return;
      }
      const item = event.target.closest("[data-node-id]");
      if (item) {
        jumpToNode(item.dataset.nodeId);
      }
    });
    els.sceneImage.addEventListener("error", () => {
      els.sceneImage.closest(".scene-frame").classList.add("is-fallback");
    });
    els.sceneImage.addEventListener("load", () => {
      els.sceneImage.closest(".scene-frame").classList.remove("is-fallback");
    });
  }

  function loadDoc(doc, sourceLabel = "") {
    state.doc = normalizeDoc(doc);
    state.docUrl = sourceLabel || state.docUrl;
    state.search = "";
    els.nodeSearchInput.value = "";
    resetRun();
  }

  async function loadDocUrl(url) {
    state.docUrl = url;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    loadDoc(await response.json(), url);
  }

  function configureLinks() {
    const doc = new URLSearchParams(window.location.search).get("doc") || DEFAULT_DOC;
    state.docUrl = doc;
    els.editorLink.href = `./worldline-editor.html?doc=${encodeURIComponent(doc).replace(/%2F/g, "/")}`;
    return doc;
  }

  window.StoryPrototype = {
    getState: () => ({
      currentId: state.currentId,
      flags: [...state.flags],
      tags: [...state.tags],
      visited: [...state.visited],
      route: state.route.map((entry) => ({ ...entry })),
      nodes: state.doc.nodes.length
    }),
    jumpToNode,
    resetRun,
    loadDoc
  };

  wireEvents();
  loadDocUrl(configureLinks()).catch((error) => {
    addLog("문서 로드 실패", error.message);
    renderAll();
  });
})();

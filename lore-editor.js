(function () {
  "use strict";

  const CARD_WIDTH = 270;
  const CARD_HEIGHT = 148;
  const MIN_NODE_STEP_X = CARD_WIDTH + 170;
  const MIN_NODE_STEP_Y = CARD_HEIGHT + 132;
  const WATERFALL_STEP_X = CARD_WIDTH + 130;
  const WATERFALL_STEP_Y = CARD_HEIGHT + 116;
  const WATERFALL_CENTER_X = 1040;
  const WATERFALL_ORIGIN_Y = 80;
  const MIN_READABLE_SCALE = 0.42;
  const NULL_VALUE = "__NULL__";
  const ALL_VALUE = "__ALL__";

  const CATEGORIES = [
    { value: "character", label: "인물", color: "#4cc9f0" },
    { value: "place", label: "장소", color: "#6ee7b7" },
    { value: "event", label: "사건", color: "#f9c74f" },
    { value: "rule", label: "규칙·설정", color: "#c084fc" },
    { value: "faction", label: "세력", color: "#ff6b7a" },
    { value: "theme", label: "테마", color: "#90be6d" },
    { value: "clue", label: "떡밥", color: "#60a5fa" },
    { value: "item", label: "물건", color: "#f9844a" }
  ];

  const EDGE_TYPES = [
    { value: "causes", label: "원인" },
    { value: "belongs_to", label: "소속" },
    { value: "located_in", label: "위치" },
    { value: "conflicts_with", label: "충돌" },
    { value: "reveals", label: "드러냄" },
    { value: "requires", label: "조건" },
    { value: "results_in", label: "결과" },
    { value: "hides", label: "은폐" },
    { value: "repeats", label: "반복" },
    { value: "symbolizes", label: "상징" }
  ];

  const VISIBILITIES = [
    { value: "internal", label: "내부 설정" },
    { value: "player-visible", label: "플레이어 공개" },
    { value: "spoiler", label: "스포일러" }
  ];

  const WATERFALL_STAGES = [
    {
      label: "1 상실",
      description: "모든 사건의 결핍",
      nodeIds: ["lore-mother"],
      categories: []
    },
    {
      label: "2 재구현",
      description: "상실을 되돌리려는 기술",
      nodeIds: ["lore-resurrection-tech"],
      categories: ["rule"]
    },
    {
      label: "3 이상 현상",
      description: "재출력과 무명화",
      nodeIds: ["lore-reprint", "lore-namelessness"],
      categories: ["place"]
    },
    {
      label: "4 대상과 통제",
      description: "히로인과 통제 기관",
      nodeIds: ["lore-father", "lore-heroine", "lore-central-facility"],
      categories: ["character"]
    },
    {
      label: "5 운용 구조",
      description: "관리자·은폐·도시",
      nodeIds: ["lore-managers", "lore-triple-concealment", "lore-player-drone", "lore-flooded-city"],
      categories: ["faction", "item"]
    },
    {
      label: "6 폭로와 선택",
      description: "관문·떡밥·반전",
      nodeIds: ["lore-food-manager", "lore-choice-axis", "lore-heroine-origin-clue", "lore-rooftop-reveal", "lore-military"],
      categories: ["event", "clue"]
    },
    {
      label: "7 주제",
      description: "선택 뒤에 남는 질문",
      nodeIds: ["lore-cannot-stop", "lore-compassion-question"],
      categories: ["theme"]
    }
  ];

  const WATERFALL_CATEGORY_ORDER = new Map(
    WATERFALL_STAGES.flatMap((stage, index) => stage.categories.map((category) => [category, index]))
  );

  const WATERFALL_NODE_ORDER = new Map(
    WATERFALL_STAGES.flatMap((stage, stageIndex) =>
      stage.nodeIds.map((id, nodeIndex) => [id, stageIndex * 100 + nodeIndex])
    )
  );

  const WATERFALL_NODE_SLOT = new Map([
    ["lore-mother", 0],
    ["lore-resurrection-tech", 0],
    ["lore-reprint", 0],
    ["lore-namelessness", 1],
    ["lore-father", -1],
    ["lore-heroine", 0],
    ["lore-central-facility", 1],
    ["lore-managers", -2],
    ["lore-triple-concealment", -1],
    ["lore-player-drone", 1],
    ["lore-flooded-city", 2],
    ["lore-food-manager", -2],
    ["lore-choice-axis", -1],
    ["lore-heroine-origin-clue", 0],
    ["lore-rooftop-reveal", 1],
    ["lore-military", 2],
    ["lore-cannot-stop", 0],
    ["lore-compassion-question", 1]
  ]);

  const state = {
    doc: { nodes: [], edges: [] },
    selectedNodeId: null,
    highlightId: null,
    graph: { panX: 80, panY: 60, scale: 1, layoutMode: "free" },
    filters: { search: "", category: ALL_VALUE, visibility: ALL_VALUE, scope: "all" },
    validationResults: []
  };

  const els = {
    addNodeButton: document.getElementById("addNodeButton"),
    addEdgeButton: document.getElementById("addEdgeButton"),
    validateButton: document.getElementById("validateButton"),
    validatePanelButton: document.getElementById("validatePanelButton"),
    fitViewButton: document.getElementById("fitViewButton"),
    spreadButton: document.getElementById("spreadButton"),
    waterfallButton: document.getElementById("waterfallButton"),
    importFileInput: document.getElementById("importFileInput"),
    exportJsonButton: document.getElementById("exportJsonButton"),
    exportMarkdownButton: document.getElementById("exportMarkdownButton"),
    refreshMarkdownButton: document.getElementById("refreshMarkdownButton"),
    searchInput: document.getElementById("searchInput"),
    categoryFilter: document.getElementById("categoryFilter"),
    visibilityFilter: document.getElementById("visibilityFilter"),
    categoryQuickFilters: document.getElementById("categoryQuickFilters"),
    nodeNavigator: document.getElementById("nodeNavigator"),
    nodeCountLabel: document.getElementById("nodeCountLabel"),
    zoomLabel: document.getElementById("zoomLabel"),
    selectionLabel: document.getElementById("selectionLabel"),
    errorBadge: document.getElementById("errorBadge"),
    warningBadge: document.getElementById("warningBadge"),
    validationList: document.getElementById("validationList"),
    legendList: document.getElementById("legendList"),
    markdownExportArea: document.getElementById("markdownExportArea"),
    graphSection: document.querySelector(".graph-section"),
    graphViewport: document.getElementById("graphViewport"),
    graphWorld: document.getElementById("graphWorld"),
    stageLayer: document.getElementById("stageLayer"),
    edgeLayer: document.getElementById("edgeLayer"),
    nodeLayer: document.getElementById("nodeLayer"),
    emptyState: document.getElementById("emptyState"),
    emptyAddButton: document.getElementById("emptyAddButton"),
    zoomOutButton: document.getElementById("zoomOutButton"),
    zoomResetButton: document.getElementById("zoomResetButton"),
    zoomInButton: document.getElementById("zoomInButton"),
    editorPanel: document.getElementById("editorPanel"),
    relationPanel: document.getElementById("relationPanel")
  };

  let highlightTimer = null;

  function normalizeStringArray(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.map((entry) => String(entry)).filter((entry) => entry.length > 0);
  }

  function normalizeCategory(value) {
    return CATEGORIES.some((category) => category.value === value) ? value : "theme";
  }

  function normalizeVisibility(value) {
    return VISIBILITIES.some((entry) => entry.value === value) ? value : "internal";
  }

  function normalizeEdgeType(value) {
    return EDGE_TYPES.some((entry) => entry.value === value) ? value : "reveals";
  }

  function normalizeCoordinate(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
  }

  function autoPosition(index) {
    const column = index % 4;
    const row = Math.floor(index / 4);
    return { x: 80 + column * 360, y: 80 + row * 240 };
  }

  function normalizeNode(node, index) {
    const source = node && typeof node === "object" ? node : {};
    const fallback = autoPosition(index);
    return {
      id: stringOrFallback(source.id, nextNodeId(index + 1)),
      title: stringOrFallback(source.title, "새 설정"),
      category: normalizeCategory(source.category),
      summary: String(source.summary ?? ""),
      body: String(source.body ?? ""),
      tags: normalizeStringArray(source.tags),
      visibility: normalizeVisibility(source.visibility),
      importance: clampInteger(source.importance, 1, 5, 3),
      script_refs: normalizeStringArray(source.script_refs),
      x: normalizeCoordinate(source.x, fallback.x),
      y: normalizeCoordinate(source.y, fallback.y)
    };
  }

  function normalizeEdge(edge, index) {
    const source = edge && typeof edge === "object" ? edge : {};
    return {
      id: stringOrFallback(source.id, nextEdgeId(index + 1)),
      source: typeof source.source === "string" ? source.source : String(source.source ?? ""),
      target: typeof source.target === "string" ? source.target : String(source.target ?? ""),
      type: normalizeEdgeType(source.type),
      label: String(source.label ?? ""),
      note: String(source.note ?? ""),
      strength: clampInteger(source.strength, 1, 3, 2)
    };
  }

  function normalizeDoc(doc) {
    const source = doc && typeof doc === "object" ? doc : {};
    return {
      nodes: Array.isArray(source.nodes) ? source.nodes.map(normalizeNode) : [],
      edges: Array.isArray(source.edges) ? source.edges.map(normalizeEdge) : []
    };
  }

  function stringOrFallback(value, fallback) {
    return typeof value === "string" && value.trim() ? value : fallback;
  }

  function clampInteger(value, min, max, fallback) {
    const number = Number.parseInt(value, 10);
    if (!Number.isFinite(number)) {
      return fallback;
    }
    return Math.max(min, Math.min(max, number));
  }

  function nextNodeId(startAt = 1) {
    const ids = new Set(state.doc.nodes.map((node) => node.id));
    let index = startAt;
    while (ids.has(`lore-node-${String(index).padStart(3, "0")}`)) {
      index += 1;
    }
    return `lore-node-${String(index).padStart(3, "0")}`;
  }

  function nextEdgeId(startAt = 1) {
    const ids = new Set(state.doc.edges.map((edge) => edge.id));
    let index = startAt;
    while (ids.has(`lore-edge-${String(index).padStart(3, "0")}`)) {
      index += 1;
    }
    return `lore-edge-${String(index).padStart(3, "0")}`;
  }

  function selectedNode() {
    return nodeById(state.selectedNodeId);
  }

  function nodeById(id) {
    return state.doc.nodes.find((node) => node.id === id) || null;
  }

  function categoryInfo(value) {
    return CATEGORIES.find((category) => category.value === value) || CATEGORIES[0];
  }

  function edgeTypeLabel(value) {
    return (EDGE_TYPES.find((entry) => entry.value === value) || EDGE_TYPES[0]).label;
  }

  function visibilityLabel(value) {
    return (VISIBILITIES.find((entry) => entry.value === value) || VISIBILITIES[0]).label;
  }

  function colorForNode(node) {
    return categoryInfo(node.category).color;
  }

  function parseList(value) {
    return String(value)
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  function formatList(value) {
    return Array.isArray(value) ? value.join(", ") : "";
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function renderAll(options = {}) {
    const renderEditorForm = options.editor !== false;
    renderDocControls();
    renderGraph();
    renderLegend();
    renderValidation();
    renderMarkdownExport();
    if (renderEditorForm) {
      renderEditor();
      renderRelations();
    }
  }

  function renderDocControls() {
    const visibleNodes = filteredNodes();
    els.nodeCountLabel.textContent = `${state.doc.nodes.length} nodes`;
    els.zoomLabel.textContent = `${Math.round(state.graph.scale * 100)}%`;
    els.selectionLabel.textContent = state.selectedNodeId || "선택 없음";
    renderFilterOptions();
    renderCategoryQuickFilters();
    renderScopeTabs();
    renderNodeNavigator(visibleNodes);
  }

  function renderFilterOptions() {
    if (!els.categoryFilter.options.length) {
      els.categoryFilter.append(optionElement(ALL_VALUE, "전체"));
      CATEGORIES.forEach((category) => {
        els.categoryFilter.append(optionElement(category.value, category.label));
      });
    }
    if (!els.visibilityFilter.options.length) {
      els.visibilityFilter.append(optionElement(ALL_VALUE, "전체"));
      VISIBILITIES.forEach((entry) => {
        els.visibilityFilter.append(optionElement(entry.value, entry.label));
      });
    }
    els.searchInput.value = state.filters.search;
    els.categoryFilter.value = state.filters.category;
    els.visibilityFilter.value = state.filters.visibility;
  }

  function renderCategoryQuickFilters() {
    const items = [
      { value: ALL_VALUE, label: "전체", count: state.doc.nodes.length },
      ...CATEGORIES.map((category) => ({
        value: category.value,
        label: category.label,
        count: state.doc.nodes.filter((node) => node.category === category.value).length,
        color: category.color
      }))
    ];
    els.categoryQuickFilters.replaceChildren();
    items.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.categoryFilter = item.value;
      button.className = "category-chip-button";
      button.classList.toggle("is-active", state.filters.category === item.value);
      button.setAttribute("aria-pressed", state.filters.category === item.value ? "true" : "false");
      if (item.color) {
        button.style.setProperty("--chip-color", item.color);
      }

      const label = document.createElement("span");
      label.textContent = item.label;
      button.append(label);

      const count = document.createElement("strong");
      count.textContent = String(item.count);
      button.append(count);

      els.categoryQuickFilters.append(button);
    });
  }

  function renderScopeTabs() {
    document.querySelectorAll("[data-scope]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.scope === state.filters.scope);
    });
  }

  function renderNodeNavigator(nodes) {
    els.nodeNavigator.replaceChildren();
    if (!nodes.length) {
      const empty = document.createElement("div");
      empty.className = "node-nav-empty";
      empty.textContent = state.doc.nodes.length ? "필터 결과 없음" : "설정 없음";
      els.nodeNavigator.append(empty);
      return;
    }

    nodes.forEach((node) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "node-nav-item";
      button.dataset.nodeId = node.id;
      button.style.setProperty("--node-color", colorForNode(node));
      button.classList.toggle("is-active", node.id === state.selectedNodeId);
      button.setAttribute("aria-pressed", node.id === state.selectedNodeId ? "true" : "false");

      const title = document.createElement("span");
      title.className = "node-nav-id";
      title.textContent = node.title || node.id;
      button.append(title);

      const meta = document.createElement("span");
      meta.className = "node-nav-meta";
      meta.textContent = [
        categoryInfo(node.category).label,
        visibilityLabel(node.visibility),
        `중요도 ${node.importance}`
      ].join(" · ");
      button.append(meta);

      const summary = document.createElement("span");
      summary.className = "node-nav-summary";
      summary.textContent = node.summary || node.id;
      button.append(summary);

      els.nodeNavigator.append(button);
    });
  }

  function optionElement(value, label) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    return option;
  }

  function filteredNodes() {
    return state.doc.nodes.filter((node) => passesFilters(node));
  }

  function passesFilters(node) {
    if (state.filters.category !== ALL_VALUE && node.category !== state.filters.category) {
      return false;
    }
    if (state.filters.visibility !== ALL_VALUE && node.visibility !== state.filters.visibility) {
      return false;
    }
    const query = state.filters.search.trim().toLowerCase();
    if (!query) {
      return true;
    }
    return [
      node.id,
      node.title,
      node.summary,
      node.body,
      node.tags.join(" "),
      node.script_refs.join(" ")
    ].join(" ").toLowerCase().includes(query);
  }

  function scopeDistanceMap() {
    if (state.filters.scope === "all" || !state.selectedNodeId) {
      return null;
    }
    const maxDepth = state.filters.scope === "one" ? 1 : 2;
    const queue = [{ id: state.selectedNodeId, depth: 0 }];
    const distances = new Map([[state.selectedNodeId, 0]]);

    while (queue.length) {
      const current = queue.shift();
      if (current.depth >= maxDepth) {
        continue;
      }
      relatedNodeIds(current.id).forEach((id) => {
        if (distances.has(id)) {
          return;
        }
        distances.set(id, current.depth + 1);
        queue.push({ id, depth: current.depth + 1 });
      });
    }
    return distances;
  }

  function relatedNodeIds(id) {
    const ids = new Set();
    state.doc.edges.forEach((edge) => {
      if (edge.source === id && edge.target) {
        ids.add(edge.target);
      }
      if (edge.target === id && edge.source) {
        ids.add(edge.source);
      }
    });
    return ids;
  }

  function renderGraph() {
    els.emptyState.classList.toggle("is-visible", state.doc.nodes.length === 0);
    applyGraphTransform();
    renderWaterfallGuides();
    renderNodes();
    renderEdges();
  }

  function applyGraphTransform() {
    els.graphWorld.style.transform = `translate(${state.graph.panX}px, ${state.graph.panY}px) scale(${state.graph.scale})`;
    els.zoomLabel.textContent = `${Math.round(state.graph.scale * 100)}%`;
  }

  function renderNodes() {
    const distanceMap = scopeDistanceMap();
    els.nodeLayer.replaceChildren();
    state.doc.nodes.forEach((node) => {
      if (!passesFilters(node)) {
        return;
      }
      const dimmed = distanceMap && !distanceMap.has(node.id);
      const card = document.createElement("article");
      card.className = "lore-card";
      card.tabIndex = 0;
      card.dataset.nodeId = node.id;
      card.style.setProperty("--node-color", colorForNode(node));
      card.style.transform = `translate(${node.x}px, ${node.y}px)`;
      card.classList.toggle("is-selected", node.id === state.selectedNodeId);
      card.classList.toggle("is-highlighted", node.id === state.highlightId);
      card.classList.toggle("is-dimmed", Boolean(dimmed));

      const inner = document.createElement("div");
      inner.className = "lore-inner";

      const title = document.createElement("h3");
      title.className = "lore-title";
      title.textContent = node.title || "(제목 없음)";
      inner.append(title);

      const id = document.createElement("div");
      id.className = "lore-id";
      id.textContent = node.id;
      inner.append(id);

      const tags = document.createElement("div");
      tags.className = "tag-row";
      const category = document.createElement("span");
      category.className = "tag-chip";
      category.textContent = categoryInfo(node.category).label;
      category.style.borderColor = colorForNode(node);
      tags.append(category);
      node.tags.slice(0, 3).forEach((tag) => {
        const chip = document.createElement("span");
        chip.className = "tag-chip";
        chip.textContent = tag;
        tags.append(chip);
      });
      inner.append(tags);

      const summary = document.createElement("p");
      summary.className = "lore-summary";
      summary.textContent = node.summary || "(요약 없음)";
      inner.append(summary);

      const meta = document.createElement("div");
      meta.className = "lore-meta-row";
      meta.append(smallBadge(visibilityLabel(node.visibility)));
      meta.append(smallBadge(`중요도 ${node.importance}`));
      meta.append(smallBadge(`${connectedEdges(node.id).length} links`));
      inner.append(meta);

      card.append(inner);
      els.nodeLayer.append(card);
    });
  }

  function smallBadge(text) {
    const badge = document.createElement("span");
    badge.className = "lore-badge";
    badge.textContent = text;
    return badge;
  }

  function connectedEdges(nodeId) {
    return state.doc.edges.filter((edge) => edge.source === nodeId || edge.target === nodeId);
  }

  function renderWaterfallGuides() {
    els.stageLayer.replaceChildren();
    if (!shouldShowWaterfallGuides()) {
      return;
    }
    const bounds = graphBounds();
    const width = Math.max(bounds.maxX + 140, WATERFALL_CENTER_X + 3 * WATERFALL_STEP_X + CARD_WIDTH + 220);
    WATERFALL_STAGES.forEach((stage, index) => {
      const guide = document.createElement("div");
      guide.className = "stage-guide";
      guide.style.transform = `translate(0px, ${WATERFALL_ORIGIN_Y + index * WATERFALL_STEP_Y - 48}px)`;
      guide.style.width = `${width}px`;

      const label = document.createElement("div");
      label.className = "stage-guide-label";
      const title = document.createElement("strong");
      title.textContent = stage.label;
      const description = document.createElement("span");
      description.textContent = stage.description;
      label.append(title, description);
      guide.append(label);
      els.stageLayer.append(guide);
    });
  }

  function shouldShowWaterfallGuides() {
    return state.graph.layoutMode === "waterfall" || hasWaterfallCoordinates(state.doc.nodes);
  }

  function hasWaterfallCoordinates(nodes) {
    if (!nodes.length) {
      return false;
    }
    const stageY = new Set(WATERFALL_STAGES.map((_, index) => WATERFALL_ORIGIN_Y + index * WATERFALL_STEP_Y));
    const aligned = nodes.filter((node) => stageY.has(node.y)).length;
    return aligned >= Math.ceil(nodes.length * 0.65);
  }

  function renderEdges() {
    const distanceMap = scopeDistanceMap();
    const visibleNodeIds = new Set(state.doc.nodes.filter(passesFilters).map((node) => node.id));
    const width = Math.max(2400, graphBounds().maxX + 500);
    const height = Math.max(1600, graphBounds().maxY + 500);
    els.edgeLayer.setAttribute("width", String(width));
    els.edgeLayer.setAttribute("height", String(height));
    els.edgeLayer.setAttribute("viewBox", `0 0 ${width} ${height}`);
    els.edgeLayer.replaceChildren(svgDefs());

    state.doc.edges.forEach((edge) => {
      const source = nodeById(edge.source);
      const target = nodeById(edge.target);
      if (!source || !target || !visibleNodeIds.has(source.id) || !visibleNodeIds.has(target.id)) {
        return;
      }
      const dimmed = distanceMap && (!distanceMap.has(source.id) || !distanceMap.has(target.id));
      const color = colorForNode(source);
      const { start, end, labelPoint } = edgeAnchorPoints(source, target);
      const pathData = edgePathData(start, end);

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      path.setAttribute("stroke", color);
      path.setAttribute("marker-end", `url(#arrow-${edge.source.replace(/[^a-zA-Z0-9_-]/g, "-")})`);
      path.classList.add("edge-path");
      path.classList.toggle("is-dimmed", Boolean(dimmed));
      els.edgeLayer.append(path);

      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", String(labelPoint.x));
      label.setAttribute("y", String(labelPoint.y - 8));
      label.setAttribute("text-anchor", "middle");
      label.classList.add("edge-label");
      label.classList.toggle("is-dimmed", Boolean(dimmed));
      label.textContent = edge.label || edgeTypeLabel(edge.type);
      els.edgeLayer.append(label);
    });
  }

  function edgeAnchorPoints(source, target) {
    const sourceCenter = { x: source.x + CARD_WIDTH / 2, y: source.y + CARD_HEIGHT / 2 };
    const targetCenter = { x: target.x + CARD_WIDTH / 2, y: target.y + CARD_HEIGHT / 2 };
    if (!shouldShowWaterfallGuides()) {
      return {
        start: sourceCenter,
        end: targetCenter,
        labelPoint: { x: (sourceCenter.x + targetCenter.x) / 2, y: (sourceCenter.y + targetCenter.y) / 2 }
      };
    }

    if (Math.abs(targetCenter.y - sourceCenter.y) >= 42) {
      const forward = targetCenter.y >= sourceCenter.y;
      const start = { x: sourceCenter.x, y: source.y + (forward ? CARD_HEIGHT : 0) };
      const end = { x: targetCenter.x, y: target.y + (forward ? 0 : CARD_HEIGHT) };
      return {
        start,
        end,
        labelPoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
      };
    }

    const forward = targetCenter.x >= sourceCenter.x;
    const start = { x: source.x + (forward ? CARD_WIDTH : 0), y: sourceCenter.y };
    const end = { x: target.x + (forward ? 0 : CARD_WIDTH), y: targetCenter.y };
    return {
      start,
      end,
      labelPoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }
    };
  }

  function edgePathData(start, end) {
    if (shouldShowWaterfallGuides()) {
      if (Math.abs(end.y - start.y) >= 28) {
        const midY = Math.round((start.y + end.y) / 2);
        return `M ${start.x} ${start.y} V ${midY} H ${end.x} V ${end.y}`;
      }
      const midX = Math.round((start.x + end.x) / 2);
      return `M ${start.x} ${start.y} H ${midX} V ${end.y} H ${end.x}`;
    }
    const dx = Math.max(80, Math.abs(end.x - start.x) * 0.42);
    return `M ${start.x} ${start.y} C ${start.x + dx} ${start.y}, ${end.x - dx} ${end.y}, ${end.x} ${end.y}`;
  }

  function svgDefs() {
    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    const seen = new Set();
    state.doc.nodes.forEach((node) => {
      const id = `arrow-${node.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
      if (seen.has(id)) {
        return;
      }
      seen.add(id);
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
      marker.setAttribute("id", id);
      marker.setAttribute("markerWidth", "10");
      marker.setAttribute("markerHeight", "10");
      marker.setAttribute("refX", "8");
      marker.setAttribute("refY", "3");
      marker.setAttribute("orient", "auto");
      marker.setAttribute("markerUnits", "strokeWidth");
      const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
      arrow.setAttribute("d", "M 0 0 L 8 3 L 0 6 z");
      arrow.setAttribute("fill", colorForNode(node));
      marker.append(arrow);
      defs.append(marker);
    });
    return defs;
  }

  function graphBounds() {
    if (!state.doc.nodes.length) {
      return { minX: 0, minY: 0, maxX: 1200, maxY: 900, width: 1200, height: 900 };
    }
    const showGuides = state.graph.layoutMode === "waterfall" || hasWaterfallCoordinates(state.doc.nodes);
    const minX = Math.min(...state.doc.nodes.map((node) => node.x), showGuides ? 0 : Number.POSITIVE_INFINITY) - 80;
    const minY = Math.min(...state.doc.nodes.map((node) => node.y)) - 180;
    const maxX = Math.max(...state.doc.nodes.map((node) => node.x + CARD_WIDTH)) + 220;
    const maxY = Math.max(...state.doc.nodes.map((node) => node.y + CARD_HEIGHT)) + 220;
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
  }

  function renderLegend() {
    els.legendList.replaceChildren();
    CATEGORIES.forEach((category) => {
      const item = document.createElement("div");
      item.className = "legend-item";
      const swatch = document.createElement("span");
      swatch.className = "legend-swatch";
      swatch.style.setProperty("--category-color", category.color);
      const name = document.createElement("span");
      name.className = "legend-name";
      const count = state.doc.nodes.filter((node) => node.category === category.value).length;
      name.textContent = `${category.label} · ${count}`;
      item.append(swatch, name);
      els.legendList.append(item);
    });
  }

  function renderValidation() {
    const errors = state.validationResults.filter((result) => result.severity === "error").length;
    const warnings = state.validationResults.filter((result) => result.severity === "warning").length;
    els.errorBadge.textContent = `오류 ${errors}`;
    els.warningBadge.textContent = `경고 ${warnings}`;
    els.validationList.replaceChildren();
    if (!state.validationResults.length) {
      const empty = document.createElement("div");
      empty.className = "empty-panel";
      empty.textContent = "결과 없음";
      els.validationList.append(empty);
      return;
    }

    state.validationResults.forEach((result) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `validation-item is-${result.severity}`;
      button.innerHTML = `
        <strong>${escapeHtml(result.title)}</strong>
        <span>${escapeHtml(result.detail)}</span>
      `;
      if (result.nodeId) {
        button.addEventListener("click", () => focusNode(result.nodeId));
      }
      els.validationList.append(button);
    });
  }

  function renderEditor() {
    const node = selectedNode();
    if (!node) {
      els.editorPanel.innerHTML = `
        <div class="panel-title-row">
          <h2>설정 편집</h2>
          <span class="pill">NONE</span>
        </div>
        <div class="empty-panel">왼쪽 목록이나 그래프에서 설정을 선택하세요.</div>
      `;
      return;
    }

    els.editorPanel.innerHTML = `
      <div class="panel-title-row">
        <h2>설정 편집</h2>
        <span class="pill">${escapeHtml(node.category)}</span>
      </div>
      <label class="field">
        <span>id</span>
        <input data-node-field="id" value="${escapeHtml(node.id)}">
      </label>
      <label class="field">
        <span>title</span>
        <input data-node-field="title" value="${escapeHtml(node.title)}">
      </label>
      <div class="field-grid">
        <label class="field">
          <span>category</span>
          <select data-node-field="category">${selectOptions(CATEGORIES, node.category)}</select>
        </label>
        <label class="field">
          <span>visibility</span>
          <select data-node-field="visibility">${selectOptions(VISIBILITIES, node.visibility)}</select>
        </label>
      </div>
      <label class="field">
        <span>importance</span>
        <select data-node-field="importance">
          ${[1, 2, 3, 4, 5].map((value) => `<option value="${value}" ${node.importance === value ? "selected" : ""}>${value}</option>`).join("")}
        </select>
      </label>
      <label class="field">
        <span>summary</span>
        <textarea data-node-field="summary" spellcheck="false">${escapeHtml(node.summary)}</textarea>
      </label>
      <label class="field">
        <span>body</span>
        <textarea data-node-field="body" spellcheck="false">${escapeHtml(node.body)}</textarea>
      </label>
      <label class="field">
        <span>tags (쉼표 구분)</span>
        <input data-node-field="tags" value="${escapeHtml(formatList(node.tags))}">
      </label>
      <label class="field">
        <span>script_refs (한 줄 = 한 참조)</span>
        <textarea data-node-field="script_refs" spellcheck="false">${escapeHtml(node.script_refs.join("\n"))}</textarea>
      </label>
      <div class="editor-actions">
        <button type="button" data-editor-action="focus">그래프에서 보기</button>
        <button type="button" data-editor-action="duplicate">복제</button>
        <button type="button" class="danger-button" data-editor-action="delete">삭제</button>
      </div>
    `;
  }

  function selectOptions(items, selectedValue) {
    return items.map((item) => {
      const selected = item.value === selectedValue ? "selected" : "";
      return `<option value="${escapeHtml(item.value)}" ${selected}>${escapeHtml(item.label)}</option>`;
    }).join("");
  }

  function renderRelations() {
    const node = selectedNode();
    if (!node) {
      els.relationPanel.innerHTML = `
        <div class="panel-title-row">
          <h2>관계 편집</h2>
          <span class="pill">0 links</span>
        </div>
        <div class="empty-panel">설정을 선택하면 관계를 편집할 수 있습니다.</div>
      `;
      return;
    }

    const edges = connectedEdges(node.id);
    const rows = edges.map((edge) => renderEdgeEditor(edge)).join("");
    els.relationPanel.innerHTML = `
      <div class="panel-title-row">
        <h2>관계 편집</h2>
        <span class="pill">${edges.length} links</span>
      </div>
      <div class="relation-actions">
        <button type="button" data-relation-action="add-out">나가는 관계 추가</button>
        <button type="button" data-relation-action="add-in">들어오는 관계 추가</button>
      </div>
      ${rows || '<div class="empty-panel">연결된 관계 없음</div>'}
    `;
  }

  function renderEdgeEditor(edge) {
    return `
      <div class="edge-editor" data-edge-id="${escapeHtml(edge.id)}">
        <div class="edge-header">
          <strong>${escapeHtml(edge.label || edgeTypeLabel(edge.type))}</strong>
          <button type="button" class="small-button danger-button" data-edge-action="delete">삭제</button>
        </div>
        <div class="field-grid">
          <label class="field">
            <span>source</span>
            <select data-edge-field="source">${nodeSelectOptions(edge.source)}</select>
          </label>
          <label class="field">
            <span>target</span>
            <select data-edge-field="target">${nodeSelectOptions(edge.target)}</select>
          </label>
        </div>
        <div class="field-grid">
          <label class="field">
            <span>type</span>
            <select data-edge-field="type">${selectOptions(EDGE_TYPES, edge.type)}</select>
          </label>
          <label class="field">
            <span>strength</span>
            <select data-edge-field="strength">
              ${[1, 2, 3].map((value) => `<option value="${value}" ${edge.strength === value ? "selected" : ""}>${value}</option>`).join("")}
            </select>
          </label>
        </div>
        <label class="field">
          <span>label</span>
          <input data-edge-field="label" value="${escapeHtml(edge.label)}">
        </label>
        <label class="field">
          <span>note</span>
          <textarea data-edge-field="note" spellcheck="false">${escapeHtml(edge.note)}</textarea>
        </label>
      </div>
    `;
  }

  function nodeSelectOptions(selectedValue) {
    const options = [optionHtml("", "빈 참조", selectedValue === "")];
    state.doc.nodes.forEach((node) => {
      options.push(optionHtml(node.id, `${node.title} (${node.id})`, selectedValue === node.id));
    });
    if (selectedValue && !nodeById(selectedValue)) {
      options.push(optionHtml(selectedValue, `깨진 참조: ${selectedValue}`, true));
    }
    return options.join("");
  }

  function optionHtml(value, label, selected) {
    return `<option value="${escapeHtml(value)}" ${selected ? "selected" : ""}>${escapeHtml(label)}</option>`;
  }

  function validateDoc(doc) {
    const results = [];
    const idCounts = new Map();
    const titleCounts = new Map();
    const nodeIds = new Set(doc.nodes.map((node) => node.id));
    const nodesById = new Map(doc.nodes.map((node) => [node.id, node]));
    const degree = new Map(doc.nodes.map((node) => [node.id, 0]));

    doc.nodes.forEach((node) => {
      idCounts.set(node.id, (idCounts.get(node.id) || 0) + 1);
      const titleKey = node.title.trim().toLowerCase();
      if (titleKey) {
        titleCounts.set(titleKey, (titleCounts.get(titleKey) || 0) + 1);
      }
    });

    doc.nodes.forEach((node) => {
      if (idCounts.get(node.id) > 1) {
        results.push({
          severity: "error",
          nodeId: node.id,
          title: "중복 id",
          detail: `${node.id}가 여러 설정에서 사용됩니다.`
        });
      }
      if (!node.title.trim()) {
        results.push({
          severity: "warning",
          nodeId: node.id,
          title: "빈 제목",
          detail: `${node.id}의 제목이 비어 있습니다.`
        });
      }
      if (node.importance >= 4 && !node.summary.trim()) {
        results.push({
          severity: "warning",
          nodeId: node.id,
          title: "핵심 설정 요약 없음",
          detail: `${node.title || node.id}는 중요도가 높지만 요약이 없습니다.`
        });
      }
    });

    titleCounts.forEach((count, key) => {
      if (count <= 1) {
        return;
      }
      doc.nodes.filter((node) => node.title.trim().toLowerCase() === key).forEach((node) => {
        results.push({
          severity: "warning",
          nodeId: node.id,
          title: "중복 제목",
          detail: `${node.title} 제목이 여러 번 등장합니다.`
        });
      });
    });

    doc.edges.forEach((edge) => {
      const sourceExists = edge.source && nodeIds.has(edge.source);
      const targetExists = edge.target && nodeIds.has(edge.target);
      if (!sourceExists || !targetExists) {
        results.push({
          severity: "error",
          nodeId: sourceExists ? edge.source : targetExists ? edge.target : null,
          title: "깨진 관계 참조",
          detail: `${edge.id}: ${edge.source || "(빈 source)"} -> ${edge.target || "(빈 target)"}`
        });
      } else {
        degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
        degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
      }
      if (edge.type === "conflicts_with" && !edge.note.trim()) {
        results.push({
          severity: "warning",
          nodeId: sourceExists ? edge.source : targetExists ? edge.target : null,
          title: "충돌 관계 설명 없음",
          detail: `${edge.id}는 충돌 관계지만 해결/의도 메모가 없습니다.`
        });
      }
    });

    doc.nodes.forEach((node) => {
      if ((degree.get(node.id) || 0) === 0) {
        results.push({
          severity: node.importance >= 4 ? "warning" : "warning",
          nodeId: node.id,
          title: "고립된 설정",
          detail: `${node.title || node.id}가 어떤 관계로도 연결되지 않았습니다.`
        });
      }
    });

    doc.edges.forEach((edge) => {
      const source = nodesById.get(edge.source);
      const target = nodesById.get(edge.target);
      if (!source || !target) {
        return;
      }
      const hasPlayerVisible = source.visibility === "player-visible" || target.visibility === "player-visible";
      const hasHidden = source.visibility === "spoiler" || target.visibility === "spoiler" || source.visibility === "internal" || target.visibility === "internal";
      if (hasPlayerVisible && hasHidden && ["reveals", "results_in", "requires"].includes(edge.type)) {
        results.push({
          severity: "warning",
          nodeId: source.visibility === "player-visible" ? source.id : target.id,
          title: "공개 설정의 숨은 설정 직접 연결",
          detail: `${source.title} -> ${target.title} 관계가 스포일러/내부 설정을 직접 드러낼 수 있습니다.`
        });
      }
    });

    return results;
  }

  function runValidation() {
    state.validationResults = validateDoc(state.doc);
    renderValidation();
  }

  function addNode() {
    const position = state.doc.nodes.length ? nextPosition() : { x: 80, y: 80 };
    const node = {
      id: nextNodeId(),
      title: "새 설정",
      category: "theme",
      summary: "",
      body: "",
      tags: [],
      visibility: "internal",
      importance: 3,
      script_refs: [],
      x: position.x,
      y: position.y
    };
    state.doc.nodes.push(node);
    state.selectedNodeId = node.id;
    state.validationResults = [];
    renderAll();
    focusNode(node.id);
  }

  function nextPosition() {
    const maxX = Math.max(...state.doc.nodes.map((node) => node.x));
    const minY = Math.min(...state.doc.nodes.map((node) => node.y));
    return { x: maxX + 360, y: minY };
  }

  function addEdge(direction = "out") {
    const current = selectedNode() || state.doc.nodes[0] || null;
    if (!current) {
      addNode();
      return;
    }
    const fallbackTarget = state.doc.nodes.find((node) => node.id !== current.id) || current;
    const edge = {
      id: nextEdgeId(),
      source: direction === "in" ? fallbackTarget.id : current.id,
      target: direction === "in" ? current.id : fallbackTarget.id,
      type: "reveals",
      label: "",
      note: "",
      strength: 2
    };
    state.doc.edges.push(edge);
    state.validationResults = [];
    renderAll();
    focusNode(current.id);
  }

  function duplicateNode() {
    const node = selectedNode();
    if (!node) {
      return;
    }
    const clone = JSON.parse(JSON.stringify(node));
    clone.id = nextNodeId();
    clone.title = `${node.title} 복사`;
    clone.x += 60;
    clone.y += 60;
    state.doc.nodes.push(clone);
    state.selectedNodeId = clone.id;
    renderAll();
    focusNode(clone.id);
  }

  function deleteSelectedNode() {
    const node = selectedNode();
    if (!node || !window.confirm(`${node.title || node.id} 설정을 삭제할까요? 연결 관계는 빈 참조로 남습니다.`)) {
      return;
    }
    state.doc.nodes = state.doc.nodes.filter((entry) => entry !== node);
    state.doc.edges.forEach((edge) => {
      if (edge.source === node.id) {
        edge.source = "";
      }
      if (edge.target === node.id) {
        edge.target = "";
      }
    });
    state.selectedNodeId = state.doc.nodes[0]?.id || null;
    state.validationResults = [];
    renderAll();
    if (state.selectedNodeId) {
      focusNode(state.selectedNodeId);
    }
  }

  function renameNode(node, newId) {
    const trimmed = newId.trim();
    if (!trimmed || trimmed === node.id) {
      return;
    }
    if (state.doc.nodes.some((entry) => entry !== node && entry.id === trimmed)) {
      window.alert(`이미 존재하는 id입니다: ${trimmed}`);
      renderEditor();
      return;
    }
    const oldId = node.id;
    node.id = trimmed;
    state.doc.edges.forEach((edge) => {
      if (edge.source === oldId) {
        edge.source = trimmed;
      }
      if (edge.target === oldId) {
        edge.target = trimmed;
      }
    });
    if (state.selectedNodeId === oldId) {
      state.selectedNodeId = trimmed;
    }
  }

  function deleteEdge(edgeId) {
    state.doc.edges = state.doc.edges.filter((edge) => edge.id !== edgeId);
    state.validationResults = [];
    renderAll();
  }

  function onEditorInput(event) {
    const field = event.target.dataset.nodeField;
    if (!field) {
      return;
    }
    const node = selectedNode();
    if (!node) {
      return;
    }
    if (field === "id") {
      return;
    }
    if (field === "tags") {
      node.tags = parseList(event.target.value);
    } else if (field === "script_refs") {
      node.script_refs = event.target.value.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean);
    } else if (field === "importance") {
      node.importance = clampInteger(event.target.value, 1, 5, 3);
    } else {
      node[field] = event.target.value;
    }
    state.validationResults = [];
    renderAll({ editor: false });
  }

  function onEditorChange(event) {
    const field = event.target.dataset.nodeField;
    if (!field) {
      return;
    }
    const node = selectedNode();
    if (!node) {
      return;
    }
    if (field === "id") {
      renameNode(node, event.target.value);
    } else if (field === "category") {
      node.category = normalizeCategory(event.target.value);
    } else if (field === "visibility") {
      node.visibility = normalizeVisibility(event.target.value);
    } else if (field === "importance") {
      node.importance = clampInteger(event.target.value, 1, 5, 3);
    }
    state.validationResults = [];
    renderAll();
  }

  function onEditorClick(event) {
    const action = event.target.closest("[data-editor-action]")?.dataset.editorAction;
    if (!action) {
      return;
    }
    if (action === "focus" && state.selectedNodeId) {
      focusNode(state.selectedNodeId);
    } else if (action === "duplicate") {
      duplicateNode();
    } else if (action === "delete") {
      deleteSelectedNode();
    }
  }

  function onRelationInput(event) {
    const edgeEditor = event.target.closest("[data-edge-id]");
    const field = event.target.dataset.edgeField;
    if (!edgeEditor || !field) {
      return;
    }
    const edge = state.doc.edges.find((entry) => entry.id === edgeEditor.dataset.edgeId);
    if (!edge) {
      return;
    }
    if (field === "strength") {
      edge.strength = clampInteger(event.target.value, 1, 3, 2);
    } else {
      edge[field] = event.target.value;
    }
    if (field === "type") {
      edge.type = normalizeEdgeType(edge.type);
    }
    state.validationResults = [];
    renderAll({ editor: false });
  }

  function onRelationChange(event) {
    if (event.target.dataset.edgeField) {
      onRelationInput(event);
      renderAll();
    }
  }

  function onRelationClick(event) {
    const relationAction = event.target.closest("[data-relation-action]")?.dataset.relationAction;
    if (relationAction === "add-out") {
      addEdge("out");
      return;
    }
    if (relationAction === "add-in") {
      addEdge("in");
      return;
    }
    const edgeButton = event.target.closest("[data-edge-action]");
    if (!edgeButton) {
      return;
    }
    const edgeId = edgeButton.closest("[data-edge-id]")?.dataset.edgeId;
    if (edgeButton.dataset.edgeAction === "delete" && edgeId) {
      deleteEdge(edgeId);
    }
  }

  function focusNode(id, select = true, revealGraph = true) {
    const node = nodeById(id);
    if (!node) {
      return;
    }
    if (select) {
      state.selectedNodeId = id;
    }
    flashNode(id);
    state.graph.scale = clamp(state.graph.scale, 0.55, 1.15);
    const rect = els.graphViewport.getBoundingClientRect();
    state.graph.panX = rect.width / 2 - (node.x + CARD_WIDTH / 2) * state.graph.scale;
    state.graph.panY = rect.height / 2 - (node.y + CARD_HEIGHT / 2) * state.graph.scale;
    renderAll({ editor: select });
    if (revealGraph) {
      els.graphSection.scrollIntoView({ block: "start", behavior: "auto" });
    }
  }

  function flashNode(id) {
    state.highlightId = id;
    if (highlightTimer) {
      window.clearTimeout(highlightTimer);
    }
    highlightTimer = window.setTimeout(() => {
      if (state.highlightId === id) {
        state.highlightId = null;
        renderGraph();
        renderDocControls();
      }
    }, 1600);
  }

  function fitView() {
    if (!state.doc.nodes.length) {
      state.graph.panX = 80;
      state.graph.panY = 60;
      state.graph.scale = 1;
      renderGraph();
      renderDocControls();
      return;
    }
    const bounds = graphBounds();
    const rect = els.graphViewport.getBoundingClientRect();
    const scaleX = rect.width / bounds.width;
    const scaleY = rect.height / bounds.height;
    state.graph.scale = clamp(Math.min(scaleX, scaleY, 1.15), MIN_READABLE_SCALE, 1.15);
    state.graph.panX = (rect.width - bounds.width * state.graph.scale) / 2 - bounds.minX * state.graph.scale;
    state.graph.panY = (rect.height - bounds.height * state.graph.scale) / 2 - bounds.minY * state.graph.scale;
    renderGraph();
    renderDocControls();
  }

  function spreadNodeSpacing() {
    if (!state.doc.nodes.length) {
      return;
    }
    const xMap = expandedCoordinateMap(state.doc.nodes.map((node) => node.x), MIN_NODE_STEP_X);
    const yMap = expandedCoordinateMap(state.doc.nodes.map((node) => node.y), MIN_NODE_STEP_Y);
    state.doc.nodes.forEach((node) => {
      node.x = xMap.get(node.x) ?? node.x;
      node.y = yMap.get(node.y) ?? node.y;
    });
    if (state.selectedNodeId) {
      flashNode(state.selectedNodeId);
    }
    renderAll();
    fitView();
  }

  function arrangeWaterfallLayout() {
    if (!state.doc.nodes.length) {
      return;
    }
    const rows = new Map();
    state.doc.nodes.forEach((node) => {
      const rank = waterfallGroupIndex(node);
      if (!rows.has(rank)) {
        rows.set(rank, []);
      }
      rows.get(rank).push(node);
    });

    const sortedRows = [...rows.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([stageIndex, nodes]) => ({ stageIndex, nodes: nodes.sort(compareWaterfallNodes) }));

    sortedRows.forEach(({ stageIndex, nodes }) => {
      nodes.forEach((node, columnIndex) => {
        const slot = waterfallSlotForNode(node, columnIndex, nodes.length);
        node.x = Math.round(WATERFALL_CENTER_X + slot * WATERFALL_STEP_X);
        node.y = WATERFALL_ORIGIN_Y + stageIndex * WATERFALL_STEP_Y;
      });
    });

    state.graph.layoutMode = "waterfall";
    if (state.selectedNodeId) {
      flashNode(state.selectedNodeId);
    }
    renderAll();
    fitView();
  }

  function waterfallGroupIndex(node) {
    const explicitStage = WATERFALL_STAGES.findIndex((stage) => stage.nodeIds.includes(node.id));
    if (explicitStage >= 0) {
      return explicitStage;
    }
    return WATERFALL_CATEGORY_ORDER.get(node.category) ?? WATERFALL_STAGES.length;
  }

  function waterfallSlotForNode(node, index, total) {
    if (WATERFALL_NODE_SLOT.has(node.id)) {
      return WATERFALL_NODE_SLOT.get(node.id);
    }
    return index - (total - 1) / 2;
  }

  function compareWaterfallNodes(a, b) {
    const rankDelta = waterfallGroupIndex(a) - waterfallGroupIndex(b);
    if (rankDelta !== 0) {
      return rankDelta;
    }
    const orderDelta = (WATERFALL_NODE_ORDER.get(a.id) ?? 9999) - (WATERFALL_NODE_ORDER.get(b.id) ?? 9999);
    if (orderDelta !== 0) {
      return orderDelta;
    }
    const importanceDelta = b.importance - a.importance;
    if (importanceDelta !== 0) {
      return importanceDelta;
    }
    const connectionDelta = connectedEdges(b.id).length - connectedEdges(a.id).length;
    if (connectionDelta !== 0) {
      return connectionDelta;
    }
    return a.id.localeCompare(b.id);
  }

  function expandedCoordinateMap(values, minStep) {
    const unique = [...new Set(values)].sort((a, b) => a - b);
    const result = new Map();
    let previous = null;
    unique.forEach((value) => {
      const next = previous === null ? value : Math.max(value, previous + minStep);
      result.set(value, next);
      previous = next;
    });
    return result;
  }

  function zoomAt(delta, clientX, clientY) {
    const rect = els.graphViewport.getBoundingClientRect();
    const before = {
      x: (clientX - rect.left - state.graph.panX) / state.graph.scale,
      y: (clientY - rect.top - state.graph.panY) / state.graph.scale
    };
    const nextScale = clamp(state.graph.scale * delta, 0.25, 2.2);
    state.graph.panX = clientX - rect.left - before.x * nextScale;
    state.graph.panY = clientY - rect.top - before.y * nextScale;
    state.graph.scale = nextScale;
    renderGraph();
    renderDocControls();
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function exportMarkdown(doc) {
    const lines = ["# 세계관 설정 맵", ""];
    lines.push("## 설정", "");
    doc.nodes.forEach((node) => {
      lines.push(`### ${node.title || node.id}`);
      lines.push("");
      lines.push(`- id: ${node.id}`);
      lines.push(`- category: ${categoryInfo(node.category).label}`);
      lines.push(`- visibility: ${visibilityLabel(node.visibility)}`);
      lines.push(`- importance: ${node.importance}`);
      if (node.tags.length) {
        lines.push(`- tags: ${node.tags.join(", ")}`);
      }
      if (node.script_refs.length) {
        lines.push(`- script_refs: ${node.script_refs.join(", ")}`);
      }
      if (node.summary.trim()) {
        lines.push("");
        lines.push(node.summary.trim());
      }
      if (node.body.trim()) {
        lines.push("");
        lines.push(node.body.trim());
      }
      lines.push("");
    });

    lines.push("## 관계", "");
    doc.edges.forEach((edge) => {
      const source = nodeById(edge.source);
      const target = nodeById(edge.target);
      lines.push(`- ${source?.title || edge.source || "(빈 source)"} --${edge.label || edgeTypeLabel(edge.type)}--> ${target?.title || edge.target || "(빈 target)"}`);
      if (edge.note.trim()) {
        lines.push(`  - ${edge.note.trim()}`);
      }
    });
    return lines.join("\n");
  }

  function renderMarkdownExport() {
    els.markdownExportArea.value = exportMarkdown(state.doc);
  }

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

  async function importJsonFile(file) {
    const text = await file.text();
    const parsed = JSON.parse(text);
    loadDoc(parsed);
  }

  async function importJsonUrl(url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    const parsed = await response.json();
    loadDoc(parsed);
  }

  function loadDoc(doc) {
    state.doc = normalizeDoc(doc);
    state.selectedNodeId = state.doc.nodes[0]?.id || null;
    state.highlightId = null;
    state.validationResults = [];
    state.graph.layoutMode = hasWaterfallCoordinates(state.doc.nodes) ? "waterfall" : "free";
    renderAll();
    fitView();
  }

  function midpoint() {
    const rect = els.graphViewport.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function onWheel(event) {
    event.preventDefault();
    zoomAt(event.deltaY < 0 ? 1.08 : 0.92, event.clientX, event.clientY);
  }

  function onGraphPointerDown(event) {
    const card = event.target.closest(".lore-card");
    if (card) {
      beginNodeDrag(event, card);
      return;
    }
    beginPan(event);
  }

  function beginNodeDrag(event, card) {
    const node = nodeById(card.dataset.nodeId);
    if (!node) {
      return;
    }
    event.preventDefault();
    card.setPointerCapture(event.pointerId);
    const start = {
      x: event.clientX,
      y: event.clientY,
      nodeX: node.x,
      nodeY: node.y,
      moved: false
    };

    function move(moveEvent) {
      const dx = (moveEvent.clientX - start.x) / state.graph.scale;
      const dy = (moveEvent.clientY - start.y) / state.graph.scale;
      if (Math.abs(dx) + Math.abs(dy) > 2) {
        start.moved = true;
      }
      state.graph.layoutMode = "free";
      node.x = Math.round(start.nodeX + dx);
      node.y = Math.round(start.nodeY + dy);
      card.style.transform = `translate(${node.x}px, ${node.y}px)`;
      renderEdges();
    }

    function up(upEvent) {
      card.releasePointerCapture(upEvent.pointerId);
      card.removeEventListener("pointermove", move);
      card.removeEventListener("pointerup", up);
      card.removeEventListener("pointercancel", up);
      if (!start.moved) {
        state.selectedNodeId = node.id;
        renderAll();
      } else {
        renderMarkdownExport();
      }
    }

    card.addEventListener("pointermove", move);
    card.addEventListener("pointerup", up);
    card.addEventListener("pointercancel", up);
  }

  function beginPan(event) {
    event.preventDefault();
    els.graphViewport.setPointerCapture(event.pointerId);
    const start = {
      x: event.clientX,
      y: event.clientY,
      panX: state.graph.panX,
      panY: state.graph.panY
    };

    function move(moveEvent) {
      state.graph.panX = start.panX + moveEvent.clientX - start.x;
      state.graph.panY = start.panY + moveEvent.clientY - start.y;
      applyGraphTransform();
    }

    function up(upEvent) {
      els.graphViewport.releasePointerCapture(upEvent.pointerId);
      els.graphViewport.removeEventListener("pointermove", move);
      els.graphViewport.removeEventListener("pointerup", up);
      els.graphViewport.removeEventListener("pointercancel", up);
      renderDocControls();
    }

    els.graphViewport.addEventListener("pointermove", move);
    els.graphViewport.addEventListener("pointerup", up);
    els.graphViewport.addEventListener("pointercancel", up);
  }

  function onNodeNavigatorClick(event) {
    const item = event.target.closest("[data-node-id]");
    if (!item) {
      return;
    }
    focusNode(item.dataset.nodeId);
  }

  function onScopeClick(event) {
    const button = event.target.closest("[data-scope]");
    if (!button) {
      return;
    }
    state.filters.scope = button.dataset.scope;
    renderAll({ editor: false });
  }

  function onCategoryQuickFilterClick(event) {
    const button = event.target.closest("[data-category-filter]");
    if (!button) {
      return;
    }
    state.filters.category = button.dataset.categoryFilter;
    renderAll({ editor: false });
  }

  function wireEvents() {
    els.addNodeButton.addEventListener("click", addNode);
    els.emptyAddButton.addEventListener("click", addNode);
    els.addEdgeButton.addEventListener("click", () => addEdge("out"));
    els.validateButton.addEventListener("click", runValidation);
    els.validatePanelButton.addEventListener("click", runValidation);
    els.fitViewButton.addEventListener("click", fitView);
    els.spreadButton.addEventListener("click", spreadNodeSpacing);
    els.waterfallButton.addEventListener("click", arrangeWaterfallLayout);
    els.refreshMarkdownButton.addEventListener("click", renderMarkdownExport);
    els.exportJsonButton.addEventListener("click", () => {
      downloadBlob("lore-doc.json", JSON.stringify(state.doc, null, 2), "application/json");
    });
    els.exportMarkdownButton.addEventListener("click", () => {
      downloadBlob("lore-bible.md", exportMarkdown(state.doc), "text/markdown;charset=utf-8");
    });
    els.importFileInput.addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) {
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
    els.searchInput.addEventListener("input", () => {
      state.filters.search = els.searchInput.value;
      renderAll({ editor: false });
    });
    els.categoryFilter.addEventListener("change", () => {
      state.filters.category = els.categoryFilter.value;
      renderAll({ editor: false });
    });
    els.visibilityFilter.addEventListener("change", () => {
      state.filters.visibility = els.visibilityFilter.value;
      renderAll({ editor: false });
    });
    els.categoryQuickFilters.addEventListener("click", onCategoryQuickFilterClick);
    document.querySelector(".scope-tabs").addEventListener("click", onScopeClick);
    els.nodeNavigator.addEventListener("click", onNodeNavigatorClick);
    els.zoomOutButton.addEventListener("click", () => zoomAt(0.85, midpoint().x, midpoint().y));
    els.zoomResetButton.addEventListener("click", () => {
      state.graph.scale = 1;
      renderGraph();
      renderDocControls();
    });
    els.zoomInButton.addEventListener("click", () => zoomAt(1.18, midpoint().x, midpoint().y));
    els.graphViewport.addEventListener("wheel", onWheel, { passive: false });
    els.graphViewport.addEventListener("pointerdown", onGraphPointerDown);
    els.editorPanel.addEventListener("input", onEditorInput);
    els.editorPanel.addEventListener("change", onEditorChange);
    els.editorPanel.addEventListener("click", onEditorClick);
    els.relationPanel.addEventListener("input", onRelationInput);
    els.relationPanel.addEventListener("change", onRelationChange);
    els.relationPanel.addEventListener("click", onRelationClick);
  }

  window.LoreEditor = {
    getDoc: () => JSON.parse(JSON.stringify(state.doc)),
    setDoc: loadDoc,
    validateDoc,
    exportMarkdown,
    arrangeWaterfallLayout,
    focusNode
  };

  wireEvents();
  renderAll();
  const autoloadDoc = new URLSearchParams(window.location.search).get("doc");
  if (autoloadDoc) {
    importJsonUrl(autoloadDoc).catch((error) => {
      window.alert(`JSON 자동 로드 실패: ${error.message}`);
    });
  }
})();

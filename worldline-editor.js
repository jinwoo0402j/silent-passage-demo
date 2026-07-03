(function () {
  "use strict";

  const CARD_WIDTH = 260;
  const CARD_HEIGHT = 150;
  const NULL_VALUE = "__NULL__";
  const UNTITLED_TAG = "(태그 없음)";
  const PALETTE = [
    "#4cc9f0",
    "#f9c74f",
    "#6ee7b7",
    "#ff6b7a",
    "#c084fc",
    "#f8961e",
    "#90be6d",
    "#f472b6",
    "#60a5fa",
    "#f9844a",
    "#43aa8b",
    "#e0e7ff"
  ];

  const state = {
    doc: { startId: null, nodes: [] },
    selectedId: null,
    highlightId: null,
    graph: { panX: 80, panY: 60, scale: 1 },
    validationResults: [],
    tagColors: new Map(),
    reader: createReaderState()
  };

  const els = {
    addNodeButton: document.getElementById("addNodeButton"),
    validateButton: document.getElementById("validateButton"),
    validatePanelButton: document.getElementById("validatePanelButton"),
    fitViewButton: document.getElementById("fitViewButton"),
    importFileInput: document.getElementById("importFileInput"),
    exportJsonButton: document.getElementById("exportJsonButton"),
    exportTextButton: document.getElementById("exportTextButton"),
    refreshTextButton: document.getElementById("refreshTextButton"),
    startNodeSelect: document.getElementById("startNodeSelect"),
    nodeNavigator: document.getElementById("nodeNavigator"),
    nodeCountLabel: document.getElementById("nodeCountLabel"),
    zoomLabel: document.getElementById("zoomLabel"),
    selectionLabel: document.getElementById("selectionLabel"),
    errorBadge: document.getElementById("errorBadge"),
    warningBadge: document.getElementById("warningBadge"),
    validationList: document.getElementById("validationList"),
    legendList: document.getElementById("legendList"),
    textExportArea: document.getElementById("textExportArea"),
    graphSection: document.querySelector(".graph-section"),
    graphViewport: document.getElementById("graphViewport"),
    graphWorld: document.getElementById("graphWorld"),
    edgeLayer: document.getElementById("edgeLayer"),
    nodeLayer: document.getElementById("nodeLayer"),
    emptyState: document.getElementById("emptyState"),
    zoomOutButton: document.getElementById("zoomOutButton"),
    zoomResetButton: document.getElementById("zoomResetButton"),
    zoomInButton: document.getElementById("zoomInButton"),
    editorPanel: document.getElementById("editorPanel"),
    readerPanel: document.getElementById("readerPanel")
  };

  let highlightTimer = null;

  function createReaderState() {
    return {
      currentId: null,
      flags: new Set(),
      tags: new Set(),
      history: []
    };
  }

  function normalizeStringArray(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.map((entry) => String(entry)).filter((entry) => entry.length > 0);
  }

  function normalizeLineArray(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    return value.map((entry) => String(entry));
  }

  function normalizeCoordinate(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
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

  function autoPosition(index) {
    return {
      x: 80 + (index % 4) * 330,
      y: 80 + Math.floor(index / 4) * 230
    };
  }

  function normalizeNode(node, index) {
    const source = node && typeof node === "object" ? node : {};
    const fallbackPosition = autoPosition(index);
    return {
      id: typeof source.id === "string" && source.id ? source.id : nextNodeId(index + 1),
      worldline_tags: normalizeStringArray(source.worldline_tags),
      lines: normalizeLineArray(source.lines),
      choices: Array.isArray(source.choices) ? source.choices.map(normalizeChoice) : [],
      continuation: source.continuation === null || typeof source.continuation === "undefined"
        ? null
        : String(source.continuation),
      x: normalizeCoordinate(source.x, fallbackPosition.x),
      y: normalizeCoordinate(source.y, fallbackPosition.y)
    };
  }

  function normalizeDoc(doc) {
    const source = doc && typeof doc === "object" ? doc : {};
    return {
      startId: source.startId === null || typeof source.startId === "undefined" ? null : String(source.startId),
      nodes: Array.isArray(source.nodes) ? source.nodes.map(normalizeNode) : []
    };
  }

  function nextNodeId(startAt = 1) {
    const ids = new Set(state.doc.nodes.map((node) => node.id));
    let index = startAt;
    while (ids.has(`shelter-node-${String(index).padStart(3, "0")}`)) {
      index += 1;
    }
    return `shelter-node-${String(index).padStart(3, "0")}`;
  }

  function selectedNode() {
    return state.doc.nodes.find((node) => node.id === state.selectedId) || null;
  }

  function nodeById(id) {
    return state.doc.nodes.find((node) => node.id === id) || null;
  }

  function nodeIds() {
    return state.doc.nodes.map((node) => node.id);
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

  function getPrimaryTag(node) {
    return node.worldline_tags[0] || UNTITLED_TAG;
  }

  function colorForTag(tag) {
    const key = tag || UNTITLED_TAG;
    if (!state.tagColors.has(key)) {
      state.tagColors.set(key, PALETTE[state.tagColors.size % PALETTE.length]);
    }
    return state.tagColors.get(key);
  }

  function colorForNode(node) {
    return colorForTag(getPrimaryTag(node));
  }

  function renderAll(options = {}) {
    const renderEditorForm = options.editor !== false;
    renderDocControls();
    renderGraph();
    renderLegend();
    renderValidation();
    renderTextExport();
    renderReader();
    if (renderEditorForm) {
      renderEditor();
    }
  }

  function renderDocControls() {
    els.nodeCountLabel.textContent = `${state.doc.nodes.length} nodes`;
    els.zoomLabel.textContent = `${Math.round(state.graph.scale * 100)}%`;
    els.selectionLabel.textContent = state.selectedId ? state.selectedId : "선택 없음";

    const current = state.doc.startId;
    els.startNodeSelect.replaceChildren();
    els.startNodeSelect.append(optionElement(NULL_VALUE, "없음"));
    if (current && !nodeById(current)) {
      els.startNodeSelect.append(optionElement(current, `깨진 시작: ${current}`));
    }
    state.doc.nodes.forEach((node) => {
      els.startNodeSelect.append(optionElement(node.id, node.id));
    });
    els.startNodeSelect.value = current === null ? NULL_VALUE : current;
    renderNodeNavigator();
  }

  function renderNodeNavigator() {
    els.nodeNavigator.replaceChildren();
    if (!state.doc.nodes.length) {
      const empty = document.createElement("div");
      empty.className = "node-nav-empty";
      empty.textContent = "노드 없음";
      els.nodeNavigator.append(empty);
      return;
    }

    state.doc.nodes.forEach((node) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "node-nav-item";
      button.dataset.nodeId = node.id;
      button.style.setProperty("--node-color", colorForNode(node));
      button.classList.toggle("is-active", node.id === state.selectedId);
      button.setAttribute("aria-pressed", node.id === state.selectedId ? "true" : "false");

      const id = document.createElement("span");
      id.className = "node-nav-id";
      id.textContent = node.id;
      button.append(id);

      const meta = document.createElement("span");
      meta.className = "node-nav-meta";
      meta.textContent = [
        node.id === state.doc.startId ? "START" : "NODE",
        node.worldline_tags.join(", ") || "태그 없음"
      ].join(" · ");
      button.append(meta);

      els.nodeNavigator.append(button);
    });
  }

  function optionElement(value, label) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    return option;
  }

  function renderGraph() {
    els.emptyState.classList.toggle("is-visible", state.doc.nodes.length === 0);
    applyGraphTransform();
    renderNodes();
    renderEdges();
  }

  function applyGraphTransform() {
    els.graphWorld.style.transform = `translate(${state.graph.panX}px, ${state.graph.panY}px) scale(${state.graph.scale})`;
    els.zoomLabel.textContent = `${Math.round(state.graph.scale * 100)}%`;
  }

  function renderNodes() {
    els.nodeLayer.replaceChildren();
    state.doc.nodes.forEach((node) => {
      const card = document.createElement("article");
      card.className = "node-card";
      card.tabIndex = 0;
      card.dataset.nodeId = node.id;
      card.style.setProperty("--node-color", colorForNode(node));
      card.style.transform = `translate(${node.x}px, ${node.y}px)`;
      card.classList.toggle("is-selected", node.id === state.selectedId);
      card.classList.toggle("is-highlighted", node.id === state.highlightId);
      card.classList.toggle("is-start", node.id === state.doc.startId);

      const inner = document.createElement("div");
      inner.className = "node-inner";

      const id = document.createElement("h3");
      id.className = "node-id";
      id.textContent = node.id;
      inner.append(id);

      const tags = document.createElement("div");
      tags.className = "tag-row";
      (node.worldline_tags.length ? node.worldline_tags : [UNTITLED_TAG]).forEach((tag) => {
        const chip = document.createElement("span");
        chip.className = "tag-chip";
        chip.textContent = tag;
        chip.style.borderColor = colorForTag(tag);
        tags.append(chip);
      });
      inner.append(tags);

      const preview = document.createElement("p");
      preview.className = "node-preview";
      preview.textContent = node.lines.slice(0, 2).join(" / ") || "(대사 없음)";
      inner.append(preview);

      const edgeList = document.createElement("div");
      edgeList.className = "node-edge-list";
      node.choices.forEach((choice) => {
        edgeList.append(nodeEdgeRow(">", `${choice.text || "(빈 선택지)"} -> ${choice.target || "(빈 대상)"}`, choice));
      });
      if (node.continuation !== null) {
        edgeList.append(nodeEdgeRow("=>", node.continuation || "(빈 참조)", null));
      }
      if (!node.choices.length && node.continuation === null) {
        edgeList.append(nodeEdgeRow("end", "세계선의 끝", null));
      }
      inner.append(edgeList);

      card.append(inner);
      els.nodeLayer.append(card);
    });
  }

  function nodeEdgeRow(symbol, label, choice) {
    const row = document.createElement("div");
    row.className = "node-edge-row";

    const sign = document.createElement("span");
    sign.className = "edge-symbol";
    sign.textContent = symbol;
    row.append(sign);

    const text = document.createElement("span");
    text.textContent = label;
    row.append(text);

    if (choice && (choice.set_flags.length || choice.require_flags.length)) {
      const flags = document.createElement("span");
      flags.className = "flag-line";
      flags.textContent = [
        ...choice.set_flags.map((flag) => `+${flag}`),
        ...choice.require_flags.map((flag) => `?${flag}`)
      ].join(" ");
      row.append(document.createElement("span"));
      row.append(flags);
    }

    return row;
  }

  function renderEdges() {
    const edges = [];
    state.doc.nodes.forEach((node) => {
      node.choices.forEach((choice) => {
        const target = nodeById(choice.target);
        if (target) {
          edges.push({ source: node, target, type: "choice" });
        }
      });
      if (node.continuation !== null) {
        const target = nodeById(node.continuation);
        if (target) {
          edges.push({ source: node, target, type: "continuation" });
        }
      }
    });

    const bounds = graphBounds();
    els.edgeLayer.setAttribute("width", String(bounds.width));
    els.edgeLayer.setAttribute("height", String(bounds.height));
    els.edgeLayer.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
    els.edgeLayer.style.left = `${bounds.minX}px`;
    els.edgeLayer.style.top = `${bounds.minY}px`;
    els.edgeLayer.replaceChildren();

    const defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
    edges.forEach((edge, index) => {
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
      marker.setAttribute("id", `arrow-${index}`);
      marker.setAttribute("markerWidth", "10");
      marker.setAttribute("markerHeight", "10");
      marker.setAttribute("refX", "8");
      marker.setAttribute("refY", "3");
      marker.setAttribute("orient", "auto");
      marker.setAttribute("markerUnits", "strokeWidth");
      const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
      arrow.setAttribute("d", "M0,0 L0,6 L9,3 z");
      arrow.setAttribute("fill", colorForNode(edge.source));
      marker.append(arrow);
      defs.append(marker);
    });
    els.edgeLayer.append(defs);

    edges.forEach((edge, index) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      const sx = edge.source.x + CARD_WIDTH;
      const sy = edge.source.y + CARD_HEIGHT / 2;
      const tx = edge.target.x;
      const ty = edge.target.y + CARD_HEIGHT / 2;
      const dx = Math.max(80, Math.abs(tx - sx) * 0.45);
      const localSx = sx - bounds.minX;
      const localSy = sy - bounds.minY;
      const localTx = tx - bounds.minX;
      const localTy = ty - bounds.minY;
      path.setAttribute("d", `M ${localSx} ${localSy} C ${localSx + dx} ${localSy}, ${localTx - dx} ${localTy}, ${localTx} ${localTy}`);
      path.setAttribute("stroke", colorForNode(edge.source));
      path.setAttribute("marker-end", `url(#arrow-${index})`);
      path.classList.add("edge-path");
      if (edge.type === "continuation") {
        path.classList.add("is-continuation");
      }
      els.edgeLayer.append(path);
    });
  }

  function graphBounds() {
    if (!state.doc.nodes.length) {
      return { minX: 0, minY: 0, width: 1200, height: 800 };
    }
    const minX = Math.min(...state.doc.nodes.map((node) => node.x)) - 180;
    const minY = Math.min(...state.doc.nodes.map((node) => node.y)) - 180;
    const maxX = Math.max(...state.doc.nodes.map((node) => node.x + CARD_WIDTH)) + 220;
    const maxY = Math.max(...state.doc.nodes.map((node) => node.y + CARD_HEIGHT)) + 220;
    return {
      minX,
      minY,
      width: Math.max(800, maxX - minX),
      height: Math.max(600, maxY - minY)
    };
  }

  function renderLegend() {
    els.legendList.replaceChildren();
    const tags = [];
    const seen = new Set();
    state.doc.nodes.forEach((node) => {
      const tag = getPrimaryTag(node);
      if (!seen.has(tag)) {
        tags.push(tag);
        seen.add(tag);
      }
    });
    if (!tags.length) {
      const empty = document.createElement("div");
      empty.className = "empty-panel";
      empty.textContent = "태그 없음";
      els.legendList.append(empty);
      return;
    }
    tags.forEach((tag) => {
      const item = document.createElement("div");
      item.className = "legend-item";
      item.innerHTML = `<span class="legend-swatch"></span><span class="legend-name"></span>`;
      item.style.setProperty("--tag-color", colorForTag(tag));
      item.querySelector(".legend-name").textContent = tag;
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
      button.innerHTML = `<strong></strong><span></span>`;
      button.querySelector("strong").textContent = `${result.severity === "error" ? "오류" : "경고"} · ${result.rule}`;
      button.querySelector("span").textContent = result.message;
      button.addEventListener("click", () => {
        if (result.nodeId) {
          focusNode(result.nodeId);
        }
      });
      els.validationList.append(button);
    });
  }

  function renderTextExport() {
    els.textExportArea.value = exportSpecText(state.doc);
  }

  function renderEditor() {
    const node = selectedNode();
    if (!node) {
      els.editorPanel.innerHTML = `
        <div class="panel-title-row">
          <h2>노드 편집</h2>
        </div>
        <div class="empty-panel">선택 없음</div>
      `;
      return;
    }

    const continuationOptions = continuationOptionHtml(node.continuation);
    const nodeOptionHtml = nodeIds().map((id) => `<option value="${escapeHtml(id)}"></option>`).join("");
    const choicesHtml = node.choices.map((choice, index) => `
      <div class="choice-editor" data-choice-index="${index}">
        <div class="choice-header">
          <h3>선택지 ${index + 1}</h3>
          <button type="button" class="small-button danger-button" data-action="delete-choice">삭제</button>
        </div>
        <label class="field">
          <span>text</span>
          <input type="text" data-choice-field="text" value="${escapeHtml(choice.text)}">
        </label>
        <label class="field">
          <span>target</span>
          <input type="text" list="nodeIdList" data-choice-field="target" value="${escapeHtml(choice.target)}">
        </label>
        <div class="field-grid">
          <label class="field">
            <span>set_flags</span>
            <input type="text" data-choice-field="set_flags" value="${escapeHtml(formatList(choice.set_flags))}">
          </label>
          <label class="field">
            <span>require_flags</span>
            <input type="text" data-choice-field="require_flags" value="${escapeHtml(formatList(choice.require_flags))}">
          </label>
        </div>
      </div>
    `).join("");

    els.editorPanel.innerHTML = `
      <div class="panel-title-row">
        <h2>노드 편집</h2>
        <span class="pill">${escapeHtml(node.id === state.doc.startId ? "START" : "NODE")}</span>
      </div>
      <datalist id="nodeIdList">${nodeOptionHtml}</datalist>
      <label class="field">
        <span>id</span>
        <input type="text" data-node-field="id" value="${escapeHtml(node.id)}" autocomplete="off">
      </label>
      <label class="field">
        <span>worldline_tags</span>
        <input type="text" data-node-field="worldline_tags" value="${escapeHtml(formatList(node.worldline_tags))}">
      </label>
      <label class="field">
        <span>lines</span>
        <textarea data-node-field="lines" spellcheck="false">${escapeHtml(node.lines.join("\n"))}</textarea>
      </label>
      <label class="field">
        <span>continuation</span>
        <select data-node-field="continuation">${continuationOptions}</select>
      </label>
      <div class="choice-actions">
        <button type="button" data-action="add-choice">+ 선택지</button>
        <button type="button" class="danger-button" data-action="delete-node">노드 삭제</button>
      </div>
      ${choicesHtml}
    `;
  }

  function continuationOptionHtml(current) {
    const ids = nodeIds();
    const currentIsKnown = current === null || current === "" || ids.includes(current);
    const selectedValue = current === null ? NULL_VALUE : current;
    const selectedAttr = (value) => value === selectedValue ? " selected" : "";
    const options = [
      `<option value="${NULL_VALUE}"${selectedAttr(NULL_VALUE)}>없음</option>`,
      `<option value=""${selectedAttr("")}>빈 참조</option>`
    ];
    if (!currentIsKnown) {
      options.push(`<option value="${escapeHtml(current)}"${selectedAttr(current)}>깨진 참조: ${escapeHtml(current)}</option>`);
    }
    ids.forEach((id) => {
      options.push(`<option value="${escapeHtml(id)}"${selectedAttr(id)}>${escapeHtml(id)}</option>`);
    });
    return options.join("");
  }

  function renderReader() {
    const reader = state.reader;
    const current = nodeById(reader.currentId);
    const start = state.doc.startId && nodeById(state.doc.startId) ? state.doc.startId : null;
    if (!reader.currentId && start) {
      resetReader(false);
      return;
    }

    if (!current) {
      els.readerPanel.innerHTML = `
        <div class="panel-title-row">
          <h2>리딩 시뮬레이터</h2>
        </div>
        <div class="empty-panel">시작 노드 없음</div>
        <div class="reader-actions">
          <button type="button" data-reader-action="restart">처음부터</button>
        </div>
      `;
      return;
    }

    const linesHtml = current.lines.length
      ? current.lines.map((line) => `<div class="reader-line">${escapeHtml(line)}</div>`).join("")
      : `<div class="reader-line">(대사 없음)</div>`;
    const choicesHtml = readerChoicesHtml(current);
    const flagsHtml = setToChips(reader.flags, "플래그 없음");
    const tagsHtml = setToChips(reader.tags, "태그 없음");

    els.readerPanel.innerHTML = `
      <div class="panel-title-row">
        <h2>리딩 시뮬레이터</h2>
        <span class="pill">${escapeHtml(current.id)}</span>
      </div>
      <div class="reader-lines">${linesHtml}</div>
      <div class="reader-choices">${choicesHtml}</div>
      <div class="reader-actions">
        <button type="button" data-reader-action="undo" ${reader.history.length ? "" : "disabled"}>이전</button>
        <button type="button" data-reader-action="restart">처음부터</button>
      </div>
      <div class="reader-meta">
        <div>
          <span class="field-label">flags</span>
          <div class="tag-row">${flagsHtml}</div>
        </div>
        <div>
          <span class="field-label">worldline_tags</span>
          <div class="tag-row">${tagsHtml}</div>
        </div>
      </div>
    `;
  }

  function setToChips(set, emptyLabel) {
    const entries = [...set];
    if (!entries.length) {
      return `<span class="status-chip">${escapeHtml(emptyLabel)}</span>`;
    }
    return entries.map((entry) => `<span class="flag-chip">${escapeHtml(entry)}</span>`).join("");
  }

  function readerChoicesHtml(node) {
    if (node.choices.length) {
      return node.choices.map((choice, index) => {
        const missing = choice.require_flags.filter((flag) => !state.reader.flags.has(flag));
        const targetExists = Boolean(nodeById(choice.target));
        const locked = missing.length > 0 || !targetExists;
        const detail = missing.length
          ? `잠김: ${missing.join(", ")}`
          : targetExists ? choice.target : "깨진 대상";
        return `
          <button type="button" class="reader-choice" data-reader-action="choice" data-choice-index="${index}" ${locked ? "disabled" : ""}>
            ${escapeHtml(choice.text || "(빈 선택지)")}
            <small>${escapeHtml(detail)}</small>
          </button>
        `;
      }).join("");
    }

    if (node.continuation !== null) {
      const targetExists = Boolean(nodeById(node.continuation));
      return `
        <button type="button" class="reader-choice" data-reader-action="continue" ${targetExists ? "" : "disabled"}>
          계속
          <small>${escapeHtml(targetExists ? node.continuation : "깨진 연결")}</small>
        </button>
      `;
    }

    return `<div class="empty-panel">세계선의 끝</div>`;
  }

  function addNode() {
    const point = nextNodePosition();
    const node = {
      id: nextNodeId(),
      worldline_tags: [],
      lines: [],
      choices: [],
      continuation: null,
      x: point.x,
      y: point.y
    };
    state.doc.nodes.push(node);
    if (!state.doc.startId) {
      state.doc.startId = node.id;
    }
    state.selectedId = node.id;
    resetReader(false);
    renderAll();
    focusNode(node.id);
  }

  function nextNodePosition() {
    if (!state.doc.nodes.length) {
      const center = visibleWorldCenter();
      return {
        x: Math.round(center.x - CARD_WIDTH / 2),
        y: Math.round(center.y - CARD_HEIGHT / 2)
      };
    }
    const maxX = Math.max(...state.doc.nodes.map((node) => node.x));
    const minY = Math.min(...state.doc.nodes.map((node) => node.y));
    return {
      x: Math.round(maxX + 330),
      y: Math.round(minY)
    };
  }

  function visibleWorldCenter() {
    const rect = els.graphViewport.getBoundingClientRect();
    return {
      x: (rect.width / 2 - state.graph.panX) / state.graph.scale,
      y: (rect.height / 2 - state.graph.panY) / state.graph.scale
    };
  }

  function renameNode(node, newId) {
    const oldId = node.id;
    const trimmed = newId.trim();
    if (!trimmed) {
      window.alert("id가 비어 있습니다.");
      renderEditor();
      return;
    }
    if (trimmed !== oldId && state.doc.nodes.some((entry) => entry.id === trimmed)) {
      window.alert("중복 id는 사용할 수 없습니다.");
      renderEditor();
      return;
    }
    applyNodeIdChange(node, trimmed, true);
  }

  function applyNodeIdChange(node, newId, renderEditorForm) {
    const oldId = node.id;
    const trimmed = newId.trim();
    if (trimmed === oldId) {
      return;
    }
    node.id = trimmed;
    state.doc.nodes.forEach((entry) => {
      entry.choices.forEach((choice) => {
        if (choice.target === oldId) {
          choice.target = trimmed;
        }
      });
      if (entry.continuation === oldId) {
        entry.continuation = trimmed;
      }
    });
    if (state.doc.startId === oldId) {
      state.doc.startId = trimmed;
    }
    if (state.selectedId === oldId) {
      state.selectedId = trimmed;
    }
    if (state.reader.currentId === oldId) {
      state.reader.currentId = trimmed;
    }
    state.reader.history = [];
    renderAll({ editor: renderEditorForm });
  }

  function deleteSelectedNode() {
    const node = selectedNode();
    if (!node) {
      return;
    }
    if (!window.confirm(`${node.id} 삭제`)) {
      return;
    }
    const deletedId = node.id;
    state.doc.nodes = state.doc.nodes.filter((entry) => entry.id !== deletedId);
    state.doc.nodes.forEach((entry) => {
      entry.choices.forEach((choice) => {
        if (choice.target === deletedId) {
          choice.target = "";
        }
      });
      if (entry.continuation === deletedId) {
        entry.continuation = "";
      }
    });
    if (state.doc.startId === deletedId) {
      state.doc.startId = null;
    }
    state.selectedId = state.doc.nodes[0]?.id || null;
    resetReader(false);
    renderAll();
  }

  function validateDoc(doc) {
    const results = [];
    const ids = new Set(doc.nodes.map((node) => node.id));
    const incoming = new Set();
    const setFlags = new Set();

    doc.nodes.forEach((node) => {
      node.choices.forEach((choice, choiceIndex) => {
        choice.set_flags.forEach((flag) => setFlags.add(flag));
        if (!choice.target || !ids.has(choice.target)) {
          results.push({
            severity: "error",
            rule: "끊긴 참조",
            nodeId: node.id,
            message: `${node.id} 선택지 ${choiceIndex + 1}: target "${choice.target || "(빈 값)"}"`
          });
        } else {
          incoming.add(choice.target);
        }
      });
      if (node.continuation !== null) {
        if (!node.continuation || !ids.has(node.continuation)) {
          results.push({
            severity: "error",
            rule: "끊긴 참조",
            nodeId: node.id,
            message: `${node.id}: continuation "${node.continuation || "(빈 값)"}"`
          });
        } else {
          incoming.add(node.continuation);
        }
      }
    });

    doc.nodes.forEach((node) => {
      if (node.id !== doc.startId && !incoming.has(node.id)) {
        results.push({
          severity: "warning",
          rule: "고아 노드",
          nodeId: node.id,
          message: `${node.id}: 어떤 참조도 이 노드로 들어오지 않습니다.`
        });
      }
      node.choices.forEach((choice, choiceIndex) => {
        if (!choice.text.trim()) {
          results.push({
            severity: "warning",
            rule: "빈 선택지 텍스트",
            nodeId: node.id,
            message: `${node.id} 선택지 ${choiceIndex + 1}: text가 비어 있습니다.`
          });
        }
        choice.require_flags.forEach((flag) => {
          if (!setFlags.has(flag)) {
            results.push({
              severity: "warning",
              rule: "플래그 불일치",
              nodeId: node.id,
              message: `${node.id} 선택지 ${choiceIndex + 1}: require_flags "${flag}"를 켜는 선택지가 없습니다.`
            });
          }
        });
      });
    });

    return results;
  }

  function runValidation() {
    state.validationResults = validateDoc(state.doc);
    renderValidation();
  }

  function resetReader(shouldRender = true) {
    state.reader = createReaderState();
    const start = state.doc.startId && nodeById(state.doc.startId) ? nodeById(state.doc.startId) : null;
    if (start) {
      state.reader.currentId = start.id;
      addNodeTagsToReader(start);
    }
    if (shouldRender) {
      renderReader();
    }
  }

  function addNodeTagsToReader(node) {
    node.worldline_tags.forEach((tag) => state.reader.tags.add(tag));
  }

  function readerSnapshot() {
    return {
      currentId: state.reader.currentId,
      flags: new Set(state.reader.flags),
      tags: new Set(state.reader.tags)
    };
  }

  function restoreReader(snapshot) {
    state.reader.currentId = snapshot.currentId;
    state.reader.flags = new Set(snapshot.flags);
    state.reader.tags = new Set(snapshot.tags);
  }

  function chooseReaderChoice(choiceIndex) {
    const current = nodeById(state.reader.currentId);
    if (!current) {
      return;
    }
    const choice = current.choices[choiceIndex];
    if (!choice || !nodeById(choice.target)) {
      return;
    }
    const missing = choice.require_flags.filter((flag) => !state.reader.flags.has(flag));
    if (missing.length) {
      return;
    }
    state.reader.history.push(readerSnapshot());
    choice.set_flags.forEach((flag) => state.reader.flags.add(flag));
    state.reader.currentId = choice.target;
    addNodeTagsToReader(nodeById(choice.target));
    renderReader();
    focusNode(choice.target, false, false);
  }

  function continueReader() {
    const current = nodeById(state.reader.currentId);
    if (!current || current.continuation === null || !nodeById(current.continuation)) {
      return;
    }
    state.reader.history.push(readerSnapshot());
    state.reader.currentId = current.continuation;
    addNodeTagsToReader(nodeById(current.continuation));
    renderReader();
    focusNode(current.continuation, false, false);
  }

  function undoReader() {
    const snapshot = state.reader.history.pop();
    if (!snapshot) {
      return;
    }
    restoreReader(snapshot);
    renderReader();
    if (state.reader.currentId) {
      focusNode(state.reader.currentId, false, false);
    }
  }

  function focusNode(id, select = true, revealGraph = true) {
    const node = nodeById(id);
    if (!node) {
      return;
    }
    if (select) {
      state.selectedId = id;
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
    state.graph.scale = clamp(Math.min(scaleX, scaleY, 1.2), 0.35, 1.2);
    state.graph.panX = (rect.width - bounds.width * state.graph.scale) / 2 - bounds.minX * state.graph.scale;
    state.graph.panY = (rect.height - bounds.height * state.graph.scale) / 2 - bounds.minY * state.graph.scale;
    renderGraph();
    renderDocControls();
  }

  function zoomAt(delta, clientX, clientY) {
    const rect = els.graphViewport.getBoundingClientRect();
    const before = {
      x: (clientX - rect.left - state.graph.panX) / state.graph.scale,
      y: (clientY - rect.top - state.graph.panY) / state.graph.scale
    };
    const nextScale = clamp(state.graph.scale * delta, 0.28, 2.2);
    state.graph.panX = clientX - rect.left - before.x * nextScale;
    state.graph.panY = clientY - rect.top - before.y * nextScale;
    state.graph.scale = nextScale;
    renderGraph();
    renderDocControls();
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function exportSpecText(doc) {
    return doc.nodes.map((node) => {
      const lines = [`# ${node.id}  [${node.worldline_tags.join(",")}]`, ...node.lines];
      node.choices.forEach((choice) => {
        const setTokens = choice.set_flags.map((flag) => ` +${flag}`).join("");
        const requireTokens = choice.require_flags.map((flag) => ` ?${flag}`).join("");
        lines.push(`> ${choice.text} -> ${choice.target}${setTokens}${requireTokens}`);
      });
      if (node.continuation !== null) {
        lines.push(`=> ${node.continuation}`);
      }
      return lines.join("\n");
    }).join("\n\n");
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
    state.doc = normalizeDoc(parsed);
    state.selectedId = state.doc.nodes[0]?.id || null;
    state.validationResults = [];
    resetReader(false);
    renderAll();
    fitView();
  }

  async function importJsonUrl(url) {
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`${response.status} ${response.statusText}`);
    }
    const parsed = await response.json();
    state.doc = normalizeDoc(parsed);
    state.selectedId = state.doc.nodes[0]?.id || null;
    state.validationResults = [];
    resetReader(false);
    renderAll();
    fitView();
  }

  function insertGeneratedNodes(nodes) {
    const normalized = normalizeDoc({ startId: null, nodes }).nodes;
    const existing = new Set(nodeIds());
    normalized.forEach((node, index) => {
      let id = node.id || nextNodeId(index + 1);
      while (existing.has(id)) {
        id = `${id}-copy`;
      }
      node.id = id;
      existing.add(id);
      state.doc.nodes.push(node);
    });
    if (!state.doc.startId && state.doc.nodes[0]) {
      state.doc.startId = state.doc.nodes[0].id;
    }
    state.selectedId = normalized[0]?.id || state.selectedId;
    renderAll();
  }

  async function generateBranch(_context) {
    return [];
  }

  function wireEvents() {
    els.addNodeButton.addEventListener("click", addNode);
    els.validateButton.addEventListener("click", runValidation);
    els.validatePanelButton.addEventListener("click", runValidation);
    els.fitViewButton.addEventListener("click", fitView);
    els.refreshTextButton.addEventListener("click", renderTextExport);
    els.exportJsonButton.addEventListener("click", () => {
      downloadBlob("worldline-doc.json", JSON.stringify(state.doc, null, 2), "application/json");
    });
    els.exportTextButton.addEventListener("click", () => {
      downloadBlob("worldline-script.txt", exportSpecText(state.doc), "text/plain;charset=utf-8");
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
    els.startNodeSelect.addEventListener("change", () => {
      const nextStartId = els.startNodeSelect.value === NULL_VALUE ? null : els.startNodeSelect.value;
      state.doc.startId = nextStartId;
      resetReader(false);
      if (nextStartId) {
        focusNode(nextStartId);
      } else {
        renderAll();
      }
    });
    els.zoomOutButton.addEventListener("click", () => zoomAt(0.85, midpoint().x, midpoint().y));
    els.zoomResetButton.addEventListener("click", () => {
      state.graph.scale = 1;
      renderGraph();
      renderDocControls();
    });
    els.zoomInButton.addEventListener("click", () => zoomAt(1.18, midpoint().x, midpoint().y));
    els.graphViewport.addEventListener("wheel", onWheel, { passive: false });
    els.graphViewport.addEventListener("pointerdown", onGraphPointerDown);
    els.nodeNavigator.addEventListener("click", onNodeNavigatorClick);
    els.editorPanel.addEventListener("input", onEditorInput);
    els.editorPanel.addEventListener("change", onEditorChange);
    els.editorPanel.addEventListener("click", onEditorClick);
    els.readerPanel.addEventListener("click", onReaderClick);
  }

  function midpoint() {
    const rect = els.graphViewport.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function onNodeNavigatorClick(event) {
    const item = event.target.closest("[data-node-id]");
    if (!item) {
      return;
    }
    focusNode(item.dataset.nodeId);
  }

  function onWheel(event) {
    event.preventDefault();
    zoomAt(event.deltaY < 0 ? 1.08 : 0.92, event.clientX, event.clientY);
  }

  function onGraphPointerDown(event) {
    const card = event.target.closest(".node-card");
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
        state.selectedId = node.id;
        renderAll();
      } else {
        renderTextExport();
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
    }

    els.graphViewport.addEventListener("pointermove", move);
    els.graphViewport.addEventListener("pointerup", up);
    els.graphViewport.addEventListener("pointercancel", up);
  }

  function onEditorInput(event) {
    const node = selectedNode();
    if (!node) {
      return;
    }

    const field = event.target.dataset.nodeField;
    if (field === "id") {
      const value = event.target.value.trim();
      if (!value) {
        event.target.setCustomValidity("id가 비어 있습니다.");
        return;
      }
      const duplicate = state.doc.nodes.some((entry) => entry !== node && entry.id === value);
      if (duplicate) {
        event.target.setCustomValidity("중복 id는 사용할 수 없습니다.");
        return;
      }
      event.target.setCustomValidity("");
      applyNodeIdChange(node, value, false);
      return;
    }
    if (field === "worldline_tags") {
      node.worldline_tags = parseList(event.target.value);
      renderAll({ editor: false });
      return;
    }
    if (field === "lines") {
      node.lines = event.target.value === "" ? [] : event.target.value.split(/\r?\n/);
      renderAll({ editor: false });
      return;
    }

    const choiceField = event.target.dataset.choiceField;
    if (choiceField) {
      const wrapper = event.target.closest(".choice-editor");
      const choice = node.choices[Number(wrapper.dataset.choiceIndex)];
      if (!choice) {
        return;
      }
      if (choiceField === "set_flags" || choiceField === "require_flags") {
        choice[choiceField] = parseList(event.target.value);
      } else {
        choice[choiceField] = event.target.value;
      }
      renderAll({ editor: false });
    }
  }

  function onEditorChange(event) {
    const node = selectedNode();
    if (!node) {
      return;
    }
    const field = event.target.dataset.nodeField;
    if (field === "id") {
      renameNode(node, event.target.value);
      return;
    }
    if (field === "continuation") {
      node.continuation = event.target.value === NULL_VALUE ? null : event.target.value;
      renderAll({ editor: false });
    }
  }

  function onEditorClick(event) {
    const action = event.target.dataset.action;
    if (!action) {
      return;
    }
    const node = selectedNode();
    if (!node) {
      return;
    }
    if (action === "add-choice") {
      node.choices.push({ text: "", target: "", set_flags: [], require_flags: [] });
      renderAll();
      return;
    }
    if (action === "delete-choice") {
      const wrapper = event.target.closest(".choice-editor");
      node.choices.splice(Number(wrapper.dataset.choiceIndex), 1);
      renderAll();
      return;
    }
    if (action === "delete-node") {
      deleteSelectedNode();
    }
  }

  function onReaderClick(event) {
    const action = event.target.closest("[data-reader-action]")?.dataset.readerAction;
    if (!action) {
      return;
    }
    if (action === "choice") {
      chooseReaderChoice(Number(event.target.closest("[data-choice-index]").dataset.choiceIndex));
    } else if (action === "continue") {
      continueReader();
    } else if (action === "undo") {
      undoReader();
    } else if (action === "restart") {
      resetReader();
    }
  }

  window.generateBranch = window.generateBranch || generateBranch;
  window.WorldlineEditor = {
    getDoc: () => structuredClone(state.doc),
    setDoc: (doc) => {
      state.doc = normalizeDoc(doc);
      state.selectedId = state.doc.nodes[0]?.id || null;
      state.validationResults = [];
      resetReader(false);
      renderAll();
      fitView();
    },
    validateDoc,
    exportSpecText,
    insertGeneratedNodes,
    generateBranch: (context) => window.generateBranch(context)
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

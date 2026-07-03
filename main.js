import { GAME_DATA } from "./level-data.js?v=20260702-melee-brute-v1";
import {
  LEVEL_OVERRIDE_KEY,
  LEVEL_OVERRIDES_KEY,
  RUN_CONFIG_KEY,
  createGameDataWithExternalLevels,
  createRuntimeGameData,
  extractEditableLevelData,
  saveLevelOverride,
  shouldUseLocalLevelOverrideFromUrl,
} from "./level-store.js?v=20260628-camera-priority-controller-v23";
import {
  SPRINT_TUNING_FIELDS,
  SPRINT_TUNING_KEY,
  applySprintTuning,
  clearSprintTuning,
  extractSprintTuning,
  loadSprintTuning,
  saveSprintTuning,
} from "./movement-tuning.js?v=20260702-down-dash-sprint-v3";
import {
  AUDIO_OPTION_CHANNELS,
  applyAudioOptions,
  loadAudioOptions,
  resetAudioOptions,
  saveAudioOptions,
} from "./audio-options.js?v=20260619-shelter-voice-v9";
import {
  loadTtsEnabled,
  resetTtsEnabled,
  saveTtsEnabled,
} from "./tts-client.js?v=20260620-sfx-v1";
import {
  GAME_OPTION_CONTROLS,
  applyGameOptions,
  loadGameOptions,
  resetGameOptions,
  saveGameOptions,
} from "./game-options.js?v=20260619-text-speed-v1";
import { renderGame } from "./render.js?v=20260702-melee-brute-v1";
import {
  restoreSavedGame,
  saveCurrentGame,
  shouldStartFromUrlLevel,
  startNewSavedRun,
} from "./save-game.js?v=20260702-down-dash-sprint-v3";
import {
  MOVEMENT_STATES,
  SCENES,
  computeArmWeaponStats,
  createInitialState,
  createLevelRuntimeState,
  createRunState,
  ensureWeaponLoadoutState,
  normalizePartInstance,
  saveMetaState,
} from "./state.js?v=20260702-down-dash-sprint-v3";
import { activateTitleMenuSelection, beginVaultEscape, bindInput, playGameSfx, updateGame } from "./systems.js?v=20260702-melee-brute-v1";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const liveEditButton = document.getElementById("liveEditButton");
const debugButton = document.getElementById("debugButton");
const movementTuningButton = document.getElementById("movementTuningButton");
const soundOptionsButton = document.getElementById("soundOptionsButton");
const soundOptionsPanel = document.getElementById("soundOptionsPanel");
const soundOptionsFields = document.getElementById("soundOptionsFields");
const soundOptionsCloseButton = document.getElementById("soundOptionsCloseButton");
const soundOptionsResetButton = document.getElementById("soundOptionsResetButton");
const movementTuningPanel = document.getElementById("movementTuningPanel");
const movementTuningFields = document.getElementById("movementTuningFields");
const movementTuningCloseButton = document.getElementById("movementTuningCloseButton");
const movementTuningSaveButton = document.getElementById("movementTuningSaveButton");
const movementTuningSaveTestButton = document.getElementById("movementTuningSaveTestButton");
const movementTuningLoadTestButton = document.getElementById("movementTuningLoadTestButton");
const movementTuningResetButton = document.getElementById("movementTuningResetButton");
const sceneActionButton = document.getElementById("sceneActionButton");
const shelterChatForm = document.getElementById("shelterChatForm");
const shelterChatInput = document.getElementById("shelterChatInput");
const touchControls = document.getElementById("touchControls");
const touchButtons = Array.from(document.querySelectorAll(".touch-button"));
const stageShell = document.querySelector(".stage-shell");
const MOVEMENT_TUNING_TEST_KEY = "rulebound-movement-tuning-test-v1";
const LOCAL_OVERRIDE_STORAGE_KEYS = Object.freeze([
  LEVEL_OVERRIDE_KEY,
  LEVEL_OVERRIDES_KEY,
  RUN_CONFIG_KEY,
  SPRINT_TUNING_KEY,
  MOVEMENT_TUNING_TEST_KEY,
  "face-off-input-trace",
]);
const testDebugButton = document.createElement("button");
testDebugButton.id = "testDebugButton";
testDebugButton.className = "test-debug-button";
testDebugButton.type = "button";
testDebugButton.textContent = "TEST *";
testDebugButton.title = "* 키로 테스트 디버그 패널 토글, 8 키로 밤 전환";
const testDebugPanel = document.createElement("section");
testDebugPanel.id = "testDebugPanel";
testDebugPanel.className = "test-debug-panel";
testDebugPanel.hidden = true;
testDebugPanel.innerHTML = `
  <div class="test-debug-header">
    <div>
      <p class="test-debug-eyebrow">Test Debug</p>
      <h2>테스트 디버그</h2>
    </div>
    <button class="test-debug-close" type="button" data-test-action="close">닫기</button>
  </div>
  <div class="test-debug-actions">
    <button type="button" data-test-action="setupVaultEscape">Vault test setup</button>
    <button type="button" data-test-action="maxAmmo">탄환 최대로 수정</button>
    <button type="button" data-test-action="applyLevelZeroMovement">Lv.0</button>
    <button type="button" data-test-action="restartRun">다시 시작하기</button>
    <button type="button" data-test-action="resetLevel">레벨 처음으로 돌아가기</button>
    <button type="button" data-test-action="respawnEnemies">맵의 적 전부 리스폰</button>
    <button type="button" data-test-action="setNight">밤으로 전환</button>
    <button type="button" data-test-action="equipArSniper">AR / 스나이퍼 장착</button>
    <button type="button" data-test-action="equipShotgunMachinegun">샷건 / 머신건 장착</button>
  </div>
`;
stageShell?.append(testDebugButton, testDebugPanel);
const faceOffDebugPanel = document.createElement("pre");
faceOffDebugPanel.setAttribute("aria-label", "Face-off debug");
Object.assign(faceOffDebugPanel.style, {
  position: "fixed",
  left: "10px",
  bottom: "10px",
  zIndex: "99999",
  margin: "0",
  padding: "10px 12px",
  maxWidth: "520px",
  maxHeight: "46vh",
  overflow: "auto",
  pointerEvents: "none",
  color: "#dff7ff",
  background: "rgba(0, 0, 0, 0.78)",
  border: "1px solid rgba(255,255,255,0.28)",
  borderRadius: "6px",
  font: "12px/1.35 Consolas, 'Cascadia Mono', monospace",
  whiteSpace: "pre-wrap",
  textShadow: "0 1px 2px rgba(0,0,0,0.75)",
});
document.body.appendChild(faceOffDebugPanel);
const inputTraceDownloadButton = document.createElement("button");
inputTraceDownloadButton.type = "button";
inputTraceDownloadButton.textContent = "Input Log";
inputTraceDownloadButton.title = "Download input trace log";
Object.assign(inputTraceDownloadButton.style, {
  position: "fixed",
  left: "10px",
  bottom: "calc(46vh + 28px)",
  zIndex: "100000",
  display: "none",
  padding: "8px 10px",
  border: "1px solid rgba(147,234,255,0.5)",
  borderRadius: "6px",
  color: "#dff7ff",
  background: "rgba(0, 0, 0, 0.78)",
  font: "700 12px/1 Consolas, 'Cascadia Mono', monospace",
  cursor: "pointer",
});
document.body.appendChild(inputTraceDownloadButton);
const inputTracePanel = document.createElement("section");
inputTracePanel.setAttribute("aria-label", "Input trace output");
Object.assign(inputTracePanel.style, {
  position: "fixed",
  inset: "48px 48px auto auto",
  zIndex: "100001",
  display: "none",
  width: "min(720px, calc(100vw - 96px))",
  maxHeight: "calc(100vh - 96px)",
  padding: "12px",
  border: "1px solid rgba(147,234,255,0.52)",
  borderRadius: "8px",
  background: "rgba(0,0,0,0.88)",
  boxShadow: "0 24px 70px rgba(0,0,0,0.45)",
});
const inputTraceTextArea = document.createElement("textarea");
inputTraceTextArea.readOnly = true;
Object.assign(inputTraceTextArea.style, {
  width: "100%",
  height: "min(520px, calc(100vh - 174px))",
  resize: "vertical",
  margin: "0 0 10px",
  padding: "10px",
  border: "1px solid rgba(255,255,255,0.22)",
  borderRadius: "6px",
  color: "#dff7ff",
  background: "rgba(4,10,16,0.94)",
  font: "12px/1.4 Consolas, 'Cascadia Mono', monospace",
});
const inputTraceCloseButton = document.createElement("button");
inputTraceCloseButton.type = "button";
inputTraceCloseButton.textContent = "Close";
Object.assign(inputTraceCloseButton.style, {
  padding: "8px 10px",
  border: "1px solid rgba(255,255,255,0.28)",
  borderRadius: "6px",
  color: "#dff7ff",
  background: "rgba(15,52,70,0.72)",
  font: "700 12px/1 Consolas, 'Cascadia Mono', monospace",
  cursor: "pointer",
});
inputTracePanel.append(inputTraceTextArea, inputTraceCloseButton);
document.body.appendChild(inputTracePanel);
const CROW_TUNING_FIELDS = [
  { key: "width", label: "Crow Width", min: 36, max: 320, step: 1 },
  { key: "height", label: "Crow Height", min: 24, max: 220, step: 1 },
  { key: "fireCooldown", label: "Crow Attack Cooldown", min: 0.25, max: 14, step: 0.05 },
  { key: "initialCooldown", label: "Crow First Attack", min: 0, max: 14, step: 0.05 },
  { key: "diveSpeed", label: "Crow Dive Speed", min: 300, max: 3200, step: 10 },
  { key: "backCatchPaddingX", label: "Crow Back Width Bonus", min: 0, max: 120, step: 1 },
  { key: "backCatchForgivenessY", label: "Crow Back Snap Height", min: 0, max: 72, step: 1 },
];
const FACE_OFF_TUNING_FIELDS = [
  { key: "enemyLineCharDelay", label: "Text Char Delay", min: 0.015, max: 0.12, step: 0.005 },
  { key: "enemyLineHoldDuration", label: "Enemy Line Hold", min: 0.2, max: 3, step: 0.05 },
  { key: "choiceSlideDuration", label: "Choice Slide", min: 0.08, max: 1, step: 0.02 },
];
const LEVEL_ZERO_MOVEMENT_TUNING = {
  runSpeed: 410,
  sprintSpeed: 640,
  sprintBuildMs: 260,
  sprintDecayMs: 180,
  sprintJumpCarryMs: 340,
  sprintJumpMinSpeed: 540,
  slideMinSpeed: 430,
  slideDurationMs: 420,
  slideFriction: 980,
  slideSpeedMultiplier: 1.16,
  slideJumpCarryMs: 360,
  slideJumpMinSpeed: 690,
  slideJumpSpeedMultiplier: 1.14,
  hoverFallSpeed: 185,
  hoverGravityMultiplier: 0.22,
  hoverStartMaxFallSpeed: 280,
  hoverAirControlMultiplier: 1.0,
  groundAccel: 5200,
  groundDecel: 6200,
  airControlMultiplier: 0.88,
  airInertiaDecelMultiplier: 0.18,
  airTurnDecelMultiplier: 0.52,
  jumpVelocity: -920,
  dashDurationMs: 95,
  dashWindupMs: 35,
  dashDistance: 124,
  dashCarryWindowMs: 130,
  dashCarrySpeedMultiplier: 0.58,
  dashJumpMinSpeed: 520,
  braceDetectPaddingX: 24,
  braceDetectPaddingY: 24,
  braceHoldStartSpeed: 24,
  braceHoldMaxDurationMs: 300,
  braceHoldAccel: 780,
  braceHoldFallSpeed: 130,
  braceHoldMoveMultiplier: 0.82,
  braceBoostHorizontal: 520,
  braceBoostVertical: 900,
  wallSpeedRetentionMinSpeed: 220,
  wallRunStartSpeed: 300,
  wallRunAccel: 1700,
  wallRunMaxSpeed: 760,
  wallRunExitMinBoost: 640,
  wallRunExitHorizontal: 210,
  wallJumpHorizontal: 720,
  wallJumpVertical: 1120,
  recoilShotCharges: 1,
  recoilShotForce: 1250,
  recoilShotMaxHorizontalSpeed: 1900,
  recoilShotMaxUpSpeed: 1650,
  recoilShotMaxFallSpeed: 720,
  recoilShotStackSpeedMultiplier: 3,
  recoilShotFocusTimeScale: 0.05,
  recoilSpinDurationMs: 180,
  recoilSpinLoopCount: 2,
};

function applyMovementTuningValues(data, tuning) {
  if (!data?.player?.movement || !tuning) {
    return;
  }
  applySprintTuning(data.player.movement, tuning, GAME_DATA.player.movement);
  Object.entries(tuning).forEach(([key, value]) => {
    if (key in data.player.movement) {
      data.player.movement[key] = value;
    }
  });
}

function getUrlMovementPreset(params) {
  const raw = String(params?.get("movementPreset") || params?.get("movement") || "").trim().toLowerCase();
  if (raw === "level-zero" || raw === "lv0" || raw === "fast") {
    return "level-zero";
  }
  return "";
}

function applyUrlMovementPreset(data, params) {
  const preset = getUrlMovementPreset(params);
  if (preset === "level-zero") {
    applyMovementTuningValues(data, LEVEL_ZERO_MOVEMENT_TUNING);
  }
  document.documentElement.dataset.movementPreset = preset;
}

function applyRuntimeMovementOverrides(data, params) {
  if (!data?.player?.movement) {
    return;
  }
  applySprintTuning(
    data.player.movement,
    loadSprintTuning(data.player.movement),
    data.player.movement,
  );
  applyUrlMovementPreset(data, params);
}

function installRuntimeLevelLoadHook(data, params) {
  Object.defineProperty(data, "__afterRuntimeLevelLoad", {
    value(nextData) {
      applyRuntimeMovementOverrides(nextData, params);
    },
    enumerable: false,
    configurable: true,
  });
}

const dom = {
  canvas,
  ctx,
  liveEditButton,
  debugButton,
  testDebugButton,
  testDebugPanel,
  movementTuningButton,
  soundOptionsButton,
  soundOptionsPanel,
  soundOptionsFields,
  soundOptionsCloseButton,
  soundOptionsResetButton,
  movementTuningPanel,
  movementTuningFields,
  movementTuningCloseButton,
  movementTuningSaveButton,
  movementTuningSaveTestButton,
  movementTuningLoadTestButton,
  movementTuningResetButton,
  sceneActionButton,
  shelterChatForm,
  shelterChatInput,
  touchControls,
  touchButtons,
};

function isUrlFlagEnabled(params, name) {
  const value = params.get(name);
  return value === "1" || value === "true" || value === name;
}

function shouldForceModernControls(params) {
  return shouldStartFromUrlLevel()
    || isUrlFlagEnabled(params, "modernControls")
    || isUrlFlagEnabled(params, "keyboardControls");
}

const TITLE_SAVE_KEY = "yunhoe_save";

function normalizeTitleSave(raw) {
  if (!raw || typeof raw !== "object" || raw.exists !== true) {
    return null;
  }
  return {
    deaths: Math.max(0, Math.floor(Number(raw.deaths) || 0)),
    sanity: Math.max(0, Math.min(100, Math.floor(Number(raw.sanity ?? 100) || 0))),
    reachedLettingGoEnding: Boolean(raw.reachedLettingGoEnding),
    managers: {
      N: raw.managers?.N || "active",
      E: raw.managers?.E || "active",
      S: raw.managers?.S || "active",
      W: raw.managers?.W || "active",
      C: raw.managers?.C || "active",
    },
    stage: Math.max(1, Math.floor(Number(raw.stage) || 1)),
    exists: true,
    entryIntent: ["new", "continue"].includes(raw.entryIntent) ? raw.entryIntent : null,
  };
}

function loadSave() {
  try {
    return normalizeTitleSave(JSON.parse(window.localStorage.getItem(TITLE_SAVE_KEY) || "null"));
  } catch {
    return null;
  }
}

function applyTitleEntryState(currentState, data, params) {
  if (shouldStartFromUrlLevel()) {
    startNewSavedRun(currentState, data, {
      clearSaved: false,
      persist: false,
      useUrlLevel: true,
    });
    return;
  }

  if (params.has("shelterCgPreview") || params.get("partsLoop") === "1") {
    return;
  }

  const titleSave = loadSave();
  if (!titleSave) {
    window.location.replace("./index.html");
    return;
  }

  const entryIntent = params.get("entry") || titleSave.entryIntent || "continue";
  currentState.titleSave = titleSave;
  currentState.save = currentState.save || {};
  document.documentElement.dataset.titleEntryIntent = entryIntent;
  document.documentElement.dataset.titleSaveLoaded = "true";

  if (entryIntent === "continue") {
    if (restoreSavedGame(currentState, data)) {
      return;
    }
    console.warn("Title requested continue, but no gameplay save was found. Starting a fresh run.");
  }

  startNewSavedRun(currentState, data, {
    clearSaved: true,
    persist: true,
    useUrlLevel: false,
  });
}

function syncGameEntryDebugDataset(currentState) {
  document.documentElement.dataset.gameScene = currentState.scene || "";
  document.documentElement.dataset.gameHasRun = String(Boolean(currentState.save?.hasRun));
  document.documentElement.dataset.gameCurrentLevelId = currentState.run?.currentLevelId || "";
  document.documentElement.dataset.gameStatusText = currentState.statusText || "";
}

const BASE_GAME_DATA = await createGameDataWithExternalLevels(GAME_DATA);
applyAudioOptions(loadAudioOptions());
applyGameOptions(loadGameOptions());
const urlParams = new URLSearchParams(window.location.search);
if (isUrlFlagEnabled(urlParams, "resetOverrides")) {
  LOCAL_OVERRIDE_STORAGE_KEYS.forEach((key) => window.localStorage.removeItem(key));
}
if (isUrlFlagEnabled(urlParams, "resetMeta") || isUrlFlagEnabled(urlParams, "resetShelter")) {
  window.localStorage.removeItem("rulebound-extraction-meta-v1");
  window.localStorage.removeItem("rulebound-local-profile-v1");
}
const runtimeData = createRuntimeGameData(BASE_GAME_DATA, null, {
  applyLevelOverride: shouldUseLocalLevelOverrideFromUrl(),
  useUrlLevel: shouldStartFromUrlLevel(),
});
const baseSprintTuning = extractSprintTuning(runtimeData.player.movement);
applyRuntimeMovementOverrides(runtimeData, urlParams);
installRuntimeLevelLoadHook(runtimeData, urlParams);

const state = createInitialState(runtimeData);
state.forceModernControls = shouldForceModernControls(urlParams);
if (state.forceModernControls) {
  state.capsLockActive = false;
}
document.documentElement.dataset.forceModernControls = String(Boolean(state.forceModernControls));
window.__faceOffState = state;
window.__faceOffData = runtimeData;
try {
  applyTitleEntryState(state, runtimeData, urlParams);
} catch (error) {
  window.__titleEntryError = error ? `${error.name}: ${error.message}` : "Unknown title entry error";
  document.documentElement.dataset.titleEntryError = window.__titleEntryError;
  console.error("Title entry failed", error);
}
syncGameEntryDebugDataset(state);
const SHELTER_CG_PREVIEW_ASSETS = {
  neutral: "shelterHomeNeutralCg",
  anxious: "shelterHomeAnxiousCg",
  warm: "shelterHomeWarmCg",
  tired: "shelterHomeTiredCg",
  hurt: "shelterHomeHurtCg",
  angry: "shelterHomeAngryCg",
};

function applyShelterCgPreviewFromUrl(currentState, data, params) {
  const emotion = String(params.get("shelterCgPreview") || "").trim();
  const assetKey = SHELTER_CG_PREVIEW_ASSETS[emotion];
  if (!assetKey) {
    return;
  }
  currentState.scene = SCENES.SHELTER;
  currentState.sceneTimer = 0;
  currentState.shelter = currentState.shelter && typeof currentState.shelter === "object"
    ? currentState.shelter
    : { menuIndex: 0 };
  const talk = currentState.shelter.talk && typeof currentState.shelter.talk === "object"
    ? currentState.shelter.talk
    : {};
  currentState.shelter.talk = {
    ...talk,
    active: true,
    pending: false,
    line: `CG preview: ${emotion} / ${assetKey}`,
    emotion,
    eventArtAssetKey: assetKey,
    eventBaseArtAssetKey: "shelterHomeCharmCg",
    blockScriptedEventStart: true,
    lineIndex: 0,
    lineShownAt: currentState.pulse || 0,
    choices: [],
    choiceIndex: 0,
    lastChoice: null,
    reaction: {
      emotion,
      startedAt: currentState.pulse || 0,
      requestId: 0,
      choice: "preview",
    },
    choiceReaction: null,
    eventResult: null,
    error: data.art?.[assetKey]?.src ? "" : `Missing art asset: ${assetKey}`,
  };
}

applyShelterCgPreviewFromUrl(state, runtimeData, urlParams);
if (urlParams.get("partsLoop") === "1") {
  const testPart = normalizePartInstance(runtimeData, "watchman-right-arm");
  if (testPart) {
    state.meta.partInventory = [testPart];
    state.meta.attachedParts = [];
    state.meta.seenDreamIds = [];
    state.scene = SCENES.SHELTER;
    state.sceneTimer = 0;
    state.statusText = "피난처 · Q: 파츠 장착 / R: 휴식 · 잔몽";
    saveMetaState(state.meta);
  }
}
window.__faceOffState = state;
window.__faceOffData = runtimeData;
bindInput(state);
shelterChatForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = String(shelterChatInput?.value || "").replace(/\s+/g, " ").trim();
  if (!text || shelterChatInput?.disabled) {
    return;
  }
  window.dispatchEvent(new CustomEvent("silent-passage-shelter-chat-submit", { detail: { text } }));
  shelterChatInput.value = "";
});
shelterChatInput?.addEventListener("keydown", (event) => {
  event.stopPropagation();
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    shelterChatForm?.requestSubmit();
  }
});
shelterChatInput?.addEventListener("keyup", (event) => {
  event.stopPropagation();
});
inputTraceDownloadButton.addEventListener("click", () => {
  downloadInputTrace(state);
});
inputTraceCloseButton.addEventListener("click", () => {
  inputTracePanel.style.display = "none";
});

let lastFrame = performance.now();

function formatNumber(value, digits = 3) {
  return Number.isFinite(value) ? Number(value).toFixed(digits) : String(value);
}

function pushInputTrace(currentState, label, details = {}) {
  const debug = currentState.debug || (currentState.debug = {});
  const trace = Array.isArray(debug.inputTrace) ? debug.inputTrace : [];
  const frame = Number.isFinite(currentState.debugFrame) ? currentState.debugFrame : 0;
  const fields = Object.entries(details)
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  trace.push(`#${frame} ${label}${fields ? ` ${fields}` : ""}`);
  debug.inputTrace = trace.slice(-500);
  window.__inputTraceText = debug.inputTrace.join("\n");
}

function getInputTraceDownloadText(currentState) {
  const run = currentState.run;
  const mouse = currentState.mouse || {};
  const aim = run?.recoilAim || {};
  const lines = [
    "FACE-OFF INPUT TRACE",
    `generatedAt=${new Date().toISOString()}`,
    `frame=${currentState.debugFrame ?? 0}`,
    `scene=${currentState.scene}`,
    `status=${currentState.statusText ?? ""}`,
    `mouse primary=${Boolean(mouse.primaryDown)} justPrimary=${Boolean(mouse.primaryJustPressed)} secondary=${Boolean(mouse.secondaryDown)} justSecondary=${Boolean(mouse.secondaryJustPressed)}`,
    `aim active=${Boolean(aim.active)} aiming=${Boolean(aim.aiming)} focus=${Boolean(run?.focusActive)} faceOff=${Boolean(run?.faceOff?.active)}`,
    "",
    ...(currentState.debug?.inputTrace || []),
  ];
  return lines.join("\n");
}

function downloadInputTrace(currentState) {
  const text = getInputTraceDownloadText(currentState);
  window.__inputTraceText = text;
  try {
    localStorage.setItem("face-off-input-trace", text);
  } catch {
    // Best-effort debug capture.
  }
  inputTraceTextArea.value = text;
  inputTracePanel.style.display = "block";
  inputTraceTextArea.focus();
  inputTraceTextArea.select();
  inputTraceDownloadButton.textContent = "Log Ready";
  setTimeout(() => {
    inputTraceDownloadButton.textContent = "Input Log";
  }, 1400);
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  link.href = url;
  link.download = `face-off-input-trace-${stamp}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function updateFaceOffDebugPanel(currentState, now, error = null) {
  const run = currentState.run;
  const faceOff = run?.faceOff;
  const faceOffEnemy = faceOff?.targetId
    ? (run?.humanoidEnemies || []).find((enemy) => enemy.id === faceOff.targetId)
    : null;
  const shouldShow = Boolean(
    error ||
    currentState.debug?.active
  );
  faceOffDebugPanel.hidden = !shouldShow;
  inputTraceDownloadButton.style.display = shouldShow ? "block" : "none";
  if (!shouldShow) {
    return;
  }

  const entryDuration = Math.max(0.001, faceOff?.entryTransitionDuration ?? 1);
  const entryStartedAt = faceOff?.entryTransitionStartedAt ?? 0;
  const entryElapsed = entryStartedAt > 0 ? Math.max(0, (now - entryStartedAt) / 1000) : 0;
  const entryRenderRemaining = entryStartedAt > 0
    ? Math.max(0, 1 - entryElapsed / entryDuration)
    : Math.max(0, (faceOff?.entryTransitionTimer ?? 0) / entryDuration);
  const pressed = Array.from(currentState.pressed || []).join(",");
  const justPressed = Array.from(currentState.justPressed || []).join(",");
  const text = [
    "FACE-OFF DEBUG",
    `frame=${currentState.debugFrame} now=${formatNumber(now / 1000, 2)} dt=${formatNumber(currentState.debugLastDt, 4)}`,
    `scene=${currentState.scene} status=${currentState.statusText}`,
    `active=${Boolean(faceOff?.active)} target=${faceOff?.targetId ?? "-"} acquire=${faceOff?.acquireTargetId ?? "-"} progress=${formatNumber(faceOff?.acquireProgress ?? 0)}`,
    `entryTimer=${formatNumber(faceOff?.entryTransitionTimer ?? 0)} startedAt=${formatNumber(entryStartedAt / 1000, 2)} elapsed=${formatNumber(entryElapsed)} renderRemain=${formatNumber(entryRenderRemaining)}`,
    `line=${faceOff?.enemyLineIndex ?? 0}/${faceOff?.enemyLine?.length ?? 0} choice=${formatNumber(faceOff?.choiceRevealProgress ?? 0)} ready=${Boolean(faceOff?.choicesReady)}`,
    `result=${faceOff?.result ?? "-"} resultTimer=${formatNumber(faceOff?.resultTimer ?? 0)} message=${faceOff?.message ?? "-"}`,
    `aftermath=${faceOffEnemy?.state ?? "-"} exhaustion=${faceOffEnemy?.exhaustionHits ?? 0}/${faceOffEnemy?.exhaustionLimit ?? 2} hover=${faceOff?.hoverPart ?? "-"} selected=${faceOff?.selectedPart ?? "-"}`,
    `loot=${Boolean(run?.loot?.active)} liveEdit=${Boolean(currentState.liveEdit?.active)} recoilAim=${Boolean(run?.recoilAim?.active)} secondary=${Boolean(currentState.mouse?.secondaryDown)}`,
    `mouse=${formatNumber(currentState.mouse?.screenX ?? 0, 1)},${formatNumber(currentState.mouse?.screenY ?? 0, 1)} primary=${Boolean(currentState.mouse?.primaryDown)} justPrimary=${Boolean(currentState.mouse?.primaryJustPressed)}`,
    "INPUT TRACE RECENT",
    ...(currentState.debug?.inputTrace || []).slice(-32),
    `pressed=[${pressed}] just=[${justPressed}]`,
    error ? `ERROR=${error?.stack || error?.message || String(error)}` : "",
  ].filter(Boolean).join("\n");
  faceOffDebugPanel.textContent = text;
  window.__faceOffDebugText = text;
}

function clampValue(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getCameraZoom(data, currentState = null) {
  return clampValue(currentState?.run?.cameraZoom ?? data.world.camera?.zoom ?? 1, 0.5, 2.5);
}

function isLiveEditAvailable(currentState, data) {
  return currentState.scene === SCENES.EXPEDITION && currentState.run && data.world.mode === "movementLab";
}

function saveRuntimeOverride(data, currentState) {
  saveLevelOverride(extractEditableLevelData(data), BASE_GAME_DATA, data.currentLevelId);
  saveSprintTuning(extractSprintTuning(data.player.movement), GAME_DATA.player.movement);
  if (currentState?.liveEdit) {
    currentState.liveEdit.saveFlashTimer = 1.2;
  }
}

function saveLiveEdit(data, currentState) {
  saveRuntimeOverride(data, currentState);
}

function toggleLiveEdit(currentState) {
  currentState.liveEdit.active = !currentState.liveEdit.active;
  currentState.liveEdit.hoverPlatformIndex = null;
  currentState.liveEdit.selectedPlatformIndex = null;
  currentState.liveEdit.drag = null;
  if (currentState.liveEdit.active && currentState.run) {
    currentState.run.player.vx = 0;
    currentState.run.player.vy = 0;
    currentState.run.player.attackWindow = 0;
    currentState.run.player.dashTimer = 0;
    currentState.run.player.lightActive = false;
  }
}

function jumpToExpedition(currentState, data) {
  if (currentState.scene === SCENES.EXPEDITION && currentState.run) {
    return;
  }

  currentState.resultSummary = null;
  currentState.liveEdit.active = false;
  currentState.run = createRunState(data, currentState.meta);
  currentState.scene = SCENES.EXPEDITION;
  currentState.sceneTimer = 0;
}

function openLevelEditor(data, currentState) {
  saveRuntimeOverride(data, currentState);
  const levelId = encodeURIComponent(data.currentLevelId || data.defaultLevelId || "movement-lab-01");
  window.location.href = `./editor.html?level=${levelId}&localOverride=1`;
}

function getCanvasPoint(targetCanvas, event) {
  const rect = targetCanvas.getBoundingClientRect();
  const scaleX = targetCanvas.width / rect.width;
  const scaleY = targetCanvas.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY,
  };
}

function screenToWorld(currentState, data, screen) {
  const zoom = getCameraZoom(data, currentState);
  return {
    x: screen.x / zoom + currentState.run.cameraX,
    y: screen.y / zoom + currentState.run.cameraY,
  };
}

function pointInPlatform(point, platform) {
  return (
    point.x >= platform.x
    && point.x <= platform.x + platform.width
    && point.y >= platform.y
    && point.y <= platform.y + platform.height
  );
}

function findPlatformAtPoint(data, point) {
  for (let index = data.platforms.length - 1; index >= 0; index -= 1) {
    if (pointInPlatform(point, data.platforms[index])) {
      return index;
    }
  }
  return null;
}

function snapValue(value, step) {
  return Math.round(value / step) * step;
}

function pressVirtualKey(currentState, code) {
  if (!currentState.pressed.has(code)) {
    currentState.justPressed.add(code);
  }
  currentState.pressed.add(code);
}

function releaseVirtualKey(currentState, code) {
  currentState.pressed.delete(code);
}

function consumeShortcutState(currentState, code) {
  currentState.justPressed.delete(code);
  currentState.pressed.delete(code);
}

function getSceneActionLabel(currentState) {
  if (currentState.scene === SCENES.TITLE) {
    const hasRun = Boolean(currentState.save?.hasRun);
    if (hasRun && currentState.titleMenu?.confirmingNewRun) {
      return "삭제 후 시작";
    }
    const selectedIndex = hasRun
      ? Math.max(0, Math.min(1, Math.floor(currentState.titleMenu?.menuIndex ?? 1)))
      : 0;
    return selectedIndex === 1 ? "이어하기" : "처음부터";
  }
  if (currentState.scene === SCENES.SHELTER) {
    return "출격";
  }
  if (currentState.scene === SCENES.RESULTS) {
    return "계속";
  }
  if (currentState.scene === SCENES.GAME_OVER) {
    return "재시도";
  }
  return "";
}

function getTitleCanvasMenuIndex(point, currentState) {
  if (!point || currentState.scene !== SCENES.TITLE) {
    return null;
  }
  const hasRun = Boolean(currentState.save?.hasRun);
  const rowX = 82;
  const rowY = 316;
  const rowW = 344;
  const rowH = 56;
  const rowGap = 68;
  const count = hasRun ? 2 : 1;
  for (let index = 0; index < count; index += 1) {
    const top = rowY + index * rowGap;
    if (point.x >= rowX && point.x <= rowX + rowW && point.y >= top && point.y <= top + rowH) {
      return index;
    }
  }
  return null;
}

function formatVolumePercent(value) {
  return `${Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 100)}%`;
}

function formatTextSpeed(value) {
  return `${Math.round(Math.max(15, Math.min(90, Number(value) || 30)))} cps`;
}

function formatToggle(value) {
  return value ? "On" : "Off";
}

function renderSoundOptionsFields() {
  if (!soundOptionsFields) {
    return;
  }
  const audioOptions = loadAudioOptions();
  const gameOptions = loadGameOptions();
  const ttsEnabled = loadTtsEnabled();
  const audioFields = AUDIO_OPTION_CHANNELS.map((channel) => {
    const value = audioOptions[channel.id] ?? 1;
    return `
      <div class="sound-options-field">
        <label for="sound-${channel.id}">${channel.label}</label>
        <output for="sound-${channel.id}" data-audio-output="${channel.id}">${formatVolumePercent(value)}</output>
        <input
          id="sound-${channel.id}"
          type="range"
          min="0"
          max="100"
          step="1"
          value="${Math.round(value * 100)}"
          data-audio-channel="${channel.id}"
        >
        <small>${channel.description}</small>
      </div>
    `;
  }).join("");
  const voiceToggleField = `
    <div class="sound-options-field">
      <label for="tts-enabled">Voice Lines</label>
      <output for="tts-enabled" data-tts-output="enabled">${formatToggle(ttsEnabled)}</output>
      <input
        id="tts-enabled"
        type="checkbox"
        ${ttsEnabled ? "checked" : ""}
        data-tts-option="enabled"
      >
      <small>Read Type-07A shelter dialogue</small>
    </div>
  `;
  const voiceAuditionField = `
    <div class="sound-options-field">
      <label>Voice Audition</label>
      <a href="./voice-audition.html" class="sound-options-link">Open presets</a>
      <small>Compare and select Type-07A voice presets</small>
    </div>
  `;
  const gameFields = GAME_OPTION_CONTROLS.map((control) => {
    const value = gameOptions[control.id] ?? 30;
    return `
      <div class="sound-options-field">
        <label for="game-${control.id}">${control.label}</label>
        <output for="game-${control.id}" data-game-output="${control.id}">${formatTextSpeed(value)}</output>
        <input
          id="game-${control.id}"
          type="range"
          min="${control.min}"
          max="${control.max}"
          step="${control.step}"
          value="${Math.round(value)}"
          data-game-option="${control.id}"
        >
        <small>${control.description}</small>
      </div>
    `;
  }).join("");
  soundOptionsFields.innerHTML = `${audioFields}${voiceToggleField}${voiceAuditionField}${gameFields}`;
}

function setSoundOptionsPanelOpen(open) {
  if (!soundOptionsPanel || !soundOptionsButton) {
    return;
  }
  soundOptionsPanel.hidden = !open;
  soundOptionsButton.classList.toggle("is-active", open);
  if (open) {
    renderSoundOptionsFields();
  }
}

function updateSoundOptionsFromInput(currentDom, input) {
  const channel = input?.dataset?.audioChannel;
  const gameOption = input?.dataset?.gameOption;
  const ttsOption = input?.dataset?.ttsOption;
  if (channel) {
    const options = loadAudioOptions();
    options[channel] = Math.max(0, Math.min(1, Number(input.value) / 100));
    saveAudioOptions(options);
    const output = currentDom.soundOptionsFields?.querySelector(`[data-audio-output="${channel}"]`);
    if (output) {
      output.textContent = formatVolumePercent(options[channel]);
    }
    return;
  }
  if (ttsOption === "enabled") {
    const enabled = saveTtsEnabled(Boolean(input.checked));
    const output = currentDom.soundOptionsFields?.querySelector('[data-tts-output="enabled"]');
    if (output) {
      output.textContent = formatToggle(enabled);
    }
    return;
  }
  if (gameOption) {
    const options = loadGameOptions();
    options[gameOption] = Number(input.value);
    saveGameOptions(options);
    const output = currentDom.soundOptionsFields?.querySelector(`[data-game-output="${gameOption}"]`);
    if (output) {
      output.textContent = formatTextSpeed(options[gameOption]);
    }
  }
}

function syncLiveEditButton(currentDom, currentState, data) {
  if (!currentDom.liveEditButton) {
    return;
  }

  const available = isLiveEditAvailable(currentState, data);
  currentDom.liveEditButton.hidden = false;
  currentDom.liveEditButton.disabled = false;
  currentDom.liveEditButton.textContent = currentState.liveEdit.active
    ? "편집 ON"
    : available
      ? "라이브 편집"
      : "탐사 후 사용";
  currentDom.liveEditButton.classList.toggle("is-active", currentState.liveEdit.active);
  currentDom.liveEditButton.classList.toggle("is-unavailable", !available);
  currentDom.liveEditButton.setAttribute("aria-pressed", currentState.liveEdit.active ? "true" : "false");
  currentDom.liveEditButton.title = available
    ? "플랫폼을 바로 드래그해서 위치를 바꾼다"
    : "탐사 화면에서만 켤 수 있다";
}

function syncDebugButton(currentDom, currentState) {
  if (!currentDom.debugButton) {
    return;
  }

  currentDom.debugButton.textContent = currentState.debug.active ? "디버그 ON" : "디버그";
  currentDom.debugButton.classList.toggle("is-active", currentState.debug.active);
  currentDom.debugButton.setAttribute("aria-pressed", currentState.debug.active ? "true" : "false");
  currentDom.debugButton.title = "B, F3, ` 으로 토글";
}

function syncTestDebugPanel(currentDom, currentState) {
  const active = Boolean(currentState.testDebug?.active);
  if (currentDom.testDebugPanel) {
    currentDom.testDebugPanel.hidden = !active;
  }
  if (currentDom.testDebugButton) {
    currentDom.testDebugButton.classList.toggle("is-active", active);
    currentDom.testDebugButton.setAttribute("aria-pressed", active ? "true" : "false");
  }
}

function setTestDebugPanelOpen(currentDom, currentState, active) {
  currentState.testDebug = currentState.testDebug || {};
  currentState.testDebug.active = Boolean(active);
  if (currentState.testDebug.active && currentDom.movementTuningPanel) {
    currentDom.movementTuningPanel.hidden = true;
    syncMovementTuningButton(currentDom);
  }
  syncTestDebugPanel(currentDom, currentState);
}

function syncMovementTuningButton(currentDom) {
  if (!currentDom.movementTuningButton || !currentDom.movementTuningPanel) {
    return;
  }

  const isOpen = !currentDom.movementTuningPanel.hidden;
  currentDom.movementTuningButton.classList.toggle("is-active", isOpen);
  currentDom.movementTuningButton.setAttribute("aria-pressed", isOpen ? "true" : "false");
}

function renderMovementTuningFields(currentDom, movement) {
  if (!currentDom.movementTuningFields) {
    return;
  }

  const formatValue = (value, step) => {
    const safeValue = Number.isFinite(Number(value)) ? Number(value) : 0;
    const stepText = String(step);
    const decimals = stepText.includes(".") ? stepText.split(".")[1].length : 0;
    return decimals > 0 ? safeValue.toFixed(decimals) : String(Math.round(safeValue));
  };

  const movementFields = SPRINT_TUNING_FIELDS.map(({ key, label, min, max, step }) => `
    <label class="movement-tuning-field">
      <span>${label}</span>
      <input
        type="number"
        min="${min}"
        max="${max}"
        step="${step}"
        data-sprint-field="${key}"
        value="${formatValue(movement[key], step)}"
      >
    </label>
  `).join("");

  const crow = runtimeData.hostileDrones?.find((entry) => entry.visualKind === "crow") ?? runtimeData.hostileDrones?.[0];
  const crowFields = crow
    ? CROW_TUNING_FIELDS.map(({ key, label, min, max, step }) => `
      <label class="movement-tuning-field">
        <span>${label}</span>
        <input
          type="number"
          min="${min}"
          max="${max}"
          step="${step}"
          data-crow-field="${key}"
          value="${formatValue(crow[key], step)}"
        >
      </label>
    `).join("")
    : "";
  const faceOff = runtimeData.faceOff ?? {};
  const faceOffFields = FACE_OFF_TUNING_FIELDS.map(({ key, label, min, max, step }) => `
    <label class="movement-tuning-field">
      <span>${label}</span>
      <input
        type="number"
        min="${min}"
        max="${max}"
        step="${step}"
        data-faceoff-field="${key}"
        value="${formatValue(faceOff[key], step)}"
      >
    </label>
  `).join("");

  currentDom.movementTuningFields.innerHTML = `
    <div class="movement-tuning-section">Movement</div>
    ${movementFields}
    <div class="movement-tuning-section">Crow</div>
    ${crowFields}
    <div class="movement-tuning-section">Face-off Dialogue</div>
    ${faceOffFields}
  `;
}

function setMovementTuningPanelOpen(currentDom, isOpen) {
  if (!currentDom.movementTuningPanel) {
    return;
  }

  currentDom.movementTuningPanel.hidden = !isOpen;
  syncMovementTuningButton(currentDom);
}

function applySprintFieldValue(data, field, value) {
  const config = SPRINT_TUNING_FIELDS.find((entry) => entry.key === field);
  if (!config) {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  const stepText = String(config.step);
  const isIntegerStep = !stepText.includes(".");
  const clamped = Math.max(config.min, Math.min(config.max, numeric));
  const next = isIntegerStep ? Math.round(clamped) : clamped;
  data.player.movement[field] = next;
  return next;
}

function applyFaceOffFieldValue(data, field, value) {
  const config = FACE_OFF_TUNING_FIELDS.find((entry) => entry.key === field);
  if (!config || !data.faceOff) {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  const stepText = String(config.step);
  const decimals = stepText.includes(".") ? stepText.split(".")[1].length : 0;
  const clamped = Math.max(config.min, Math.min(config.max, numeric));
  const next = Number(clamped.toFixed(decimals));
  data.faceOff[field] = next;
  return next;
}

function syncFaceOffTuningToRun(currentState, data) {
  const faceOff = currentState.run?.faceOff;
  if (!faceOff || !data.faceOff) {
    return;
  }

  faceOff.enemyLineCharDelay = data.faceOff.enemyLineCharDelay ?? faceOff.enemyLineCharDelay;
  faceOff.choiceRevealHold = data.faceOff.enemyLineHoldDuration ?? faceOff.choiceRevealHold;
  faceOff.choiceRevealDuration = data.faceOff.choiceSlideDuration ?? faceOff.choiceRevealDuration;
}

function syncMovementTuningToRun(currentState, data) {
  const player = currentState.run?.player;
  if (!player) {
    return;
  }

  const nextMax = Math.max(1, Math.floor(data.player.movement.maxDashCount ?? 1));
  if (!Number.isFinite(player.dashMaxCount) || player.dashMaxCount <= 0) {
    player.dashMaxCount = nextMax;
  }
  if (!Number.isFinite(player.dashCharges)) {
    player.dashCharges = player.dashMaxCount;
  }

  if (nextMax !== player.dashMaxCount) {
    const grewBy = nextMax - player.dashMaxCount;
    player.dashMaxCount = nextMax;
    player.dashCharges = clampValue(
      player.dashCharges + Math.max(0, grewBy),
      0,
      player.dashMaxCount,
    );
  } else {
    player.dashCharges = clampValue(player.dashCharges, 0, player.dashMaxCount);
  }

  player.dashAvailable = player.dashCharges > 0 && player.dashCooldownTimer === 0;

  const nextShotMax = Math.max(1, Math.floor(data.player.movement.recoilShotCharges ?? 1));
  if (!Number.isFinite(player.recoilShotMaxCharges) || player.recoilShotMaxCharges <= 0) {
    player.recoilShotMaxCharges = nextShotMax;
  }
  if (!Number.isFinite(player.recoilShotCharges)) {
    player.recoilShotCharges = player.recoilShotMaxCharges;
  }

  if (nextShotMax !== player.recoilShotMaxCharges) {
    const grewBy = nextShotMax - player.recoilShotMaxCharges;
    player.recoilShotMaxCharges = nextShotMax;
    player.recoilShotCharges = clampValue(
      player.recoilShotCharges + Math.max(0, grewBy),
      0,
      player.recoilShotMaxCharges,
    );
  } else {
    player.recoilShotCharges = clampValue(player.recoilShotCharges, 0, player.recoilShotMaxCharges);
  }
}

function extractTuningValues(fields, source = {}) {
  return Object.fromEntries(
    fields.map(({ key }) => [key, source?.[key]]),
  );
}

function getPrimaryCrowTuningSource(data) {
  return data.hostileDrones?.find((entry) => entry.visualKind === "crow") ?? data.hostileDrones?.[0] ?? null;
}

function createMovementTuningTestSnapshot(data) {
  return {
    version: 1,
    savedAt: Date.now(),
    movement: extractSprintTuning(data.player.movement),
    crow: extractTuningValues(CROW_TUNING_FIELDS, getPrimaryCrowTuningSource(data)),
    faceOff: extractTuningValues(FACE_OFF_TUNING_FIELDS, data.faceOff),
  };
}

function saveMovementTuningTestSnapshot(data) {
  const snapshot = createMovementTuningTestSnapshot(data);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(MOVEMENT_TUNING_TEST_KEY, JSON.stringify(snapshot));
  }
  return snapshot;
}

function loadMovementTuningTestSnapshot() {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(MOVEMENT_TUNING_TEST_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function applyMovementTuningTestSnapshot(data, currentState, snapshot) {
  if (!snapshot) {
    return false;
  }

  applySprintTuning(data.player.movement, snapshot.movement, GAME_DATA.player.movement);

  CROW_TUNING_FIELDS.forEach(({ key }) => {
    if (snapshot.crow?.[key] !== undefined) {
      applyCrowFieldValue(data, key, snapshot.crow[key]);
    }
  });

  FACE_OFF_TUNING_FIELDS.forEach(({ key }) => {
    if (snapshot.faceOff?.[key] !== undefined) {
      applyFaceOffFieldValue(data, key, snapshot.faceOff[key]);
    }
  });

  syncMovementTuningToRun(currentState, data);
  syncCrowTuningToRun(currentState, data);
  syncFaceOffTuningToRun(currentState, data);
  return true;
}

function applyLevelZeroMovementTuning(data, currentState) {
  applyMovementTuningValues(data, LEVEL_ZERO_MOVEMENT_TUNING);
  syncMovementTuningToRun(currentState, data);
  return true;
}

function ensureExpeditionRun(currentState, data) {
  if (currentState.scene === SCENES.EXPEDITION && currentState.run) {
    return currentState.run;
  }
  currentState.resultSummary = null;
  currentState.liveEdit.active = false;
  currentState.run = createRunState(data, currentState.meta);
  currentState.scene = SCENES.EXPEDITION;
  currentState.sceneTimer = 0;
  return currentState.run;
}

function setRunNotice(currentState, message) {
  currentState.statusText = message;
  if (currentState.run) {
    currentState.run.message = message;
    currentState.run.noticeTimer = 1.8;
  }
}

function clearRunActionEffects(run) {
  if (!run) {
    return;
  }
  run.enemyShots = [];
  run.playerBullets = [];
  run.damageNumbers = [];
  run.dodgeSlowTimer = 0;
  run.dodgeSlowDuration = 0;
  run.dodgeFx = [];
  run.attackFx = [];
  run.recoilFx = [];
  run.weaponMissiles = [];
  run.weaponBarriers = [];
  run.particles = [];
  run.afterimages = [];
  run.recoilFocusAfterimages = [];
  run.recoilFocusAfterimageTimer = 0;
  run.screenShakeTimer = 0;
  run.screenShakeIntensity = 0;
  if (run.recoilAim) {
    run.recoilAim.active = false;
    run.recoilAim.aiming = false;
  }
  if (run.faceOff) {
    run.faceOff.active = false;
    run.faceOff.acquireTargetId = null;
    run.faceOff.acquireTimer = 0;
    run.faceOff.acquireProgress = 0;
  }
}

function resetPlayerToLevelStart(run, data) {
  const entrance = (data.entrances || []).find((entry) => entry.id === "start")
    || (data.entrances || [])[0]
    || data.player.spawn;
  const player = run.player;
  player.x = Number.isFinite(entrance?.x) ? entrance.x : data.player.spawn.x;
  player.y = Number.isFinite(entrance?.y) ? entrance.y : data.player.spawn.y;
  player.vx = 0;
  player.vy = 0;
  player.facing = Math.sign(entrance?.facing ?? player.facing ?? 1) || 1;
  player.onGround = true;
  player.wasOnGround = true;
  player.movementState = MOVEMENT_STATES.GROUNDED;
  player.attackCooldown = 0;
  player.attackWindow = 0;
  player.attackHits = new Set();
  player.lightActive = false;
  player.dashTimer = 0;
  player.dashCooldownTimer = 0;
  player.dashDirection = 0;
  player.slideTimer = 0;
  player.hoverActive = false;
  player.hoverBoostActive = false;
  player.wallSliding = false;
  player.wallRunActive = false;
  player.wallRunTimer = 0;
  player.braceHolding = false;
  player.braceHoldActive = false;
  player.braceReleaseTimer = 0;
  player.recoilShotTimer = 0;
  player.recoilShotActive = false;
  player.recoilShotAirborne = false;
  player.recoilShotFacing = player.facing || 1;
  player.recoilShotPitch = 0;
  player.recoilSpinTimer = 0;
  player.recoilFocusActive = false;
  player.recoilFocusBlend = 0;
  player.weaponReloadHoldConsumed = false;
  player.armSwitchReloadHoldConsumed = false;
  player.recoilJumpChargeActive = false;
  player.recoilJumpChargeFocusSpent = 0;
  player.recoilJumpChargeMultiplier = 1;
  player.recoilJumpChargePendingMultiplier = 1;
  player.recoilJumpChargePendingShot = false;
  player.recoilJumpLastDirX = player.facing || 1;
  player.recoilJumpLastDirY = 0;
  player.recoilJumpChargeEffectStep = 0;
}

function snapCameraToPlayer(currentDom, run, data) {
  const config = data.world.camera || {};
  const zoom = getCameraZoom(data, { run });
  const viewportWidth = currentDom.canvas.width / zoom;
  const viewportHeight = currentDom.canvas.height / zoom;
  const focusX = config.lookAheadEnabled ? (config.neutralFocusX ?? 0.5) : (run.cameraFocusX ?? 0.5);
  const focusY = config.lookAheadEnabled ? (config.neutralFocusY ?? 0.5) : (run.cameraFocusY ?? 0.5);
  const targetX = run.player.x + run.player.width * 0.5 - viewportWidth * focusX;
  const targetY = run.player.y + run.player.height * 0.5 - viewportHeight * focusY;
  const maxX = Math.max(0, data.world.width - viewportWidth);
  const maxY = Math.max(0, data.world.height - viewportHeight);
  run.cameraZoom = zoom;
  run.cameraFocusX = focusX;
  run.cameraFocusY = focusY;
  run.cameraX = clampValue(targetX, 0, maxX);
  run.cameraY = clampValue(targetY, 0, maxY);
  run.cameraTargetX = run.cameraX;
  run.cameraTargetY = run.cameraY;
  run.cameraTargetZoom = zoom;
  run.cameraLookDirection = run.player.facing || 1;
  run.cameraLookAhead = 0;
  run.cameraDownLookAhead = 0;
  run.cameraSpeedRatio = 0;
  run.cameraSpeedRawRatio = 0;
  run.cameraSpeedHoldRatio = 0;
  run.cameraSpeedHoldReturning = false;
  run.cameraFallHoldTimer = 0;
  run.cameraFallRatio = 0;
  run.cameraFallTargetYOffset = 0;
}

function fillDebugAmmo(currentState, data) {
  const run = ensureExpeditionRun(currentState, data);
  const weapons = ensureWeaponLoadoutState(run, data);
  Object.values(weapons.arms || {}).forEach((arm) => {
    const stats = computeArmWeaponStats(data, arm);
    arm.magazine = stats.magazineSize;
    arm.reloadTimer = 0;
    arm.reloadDuration = 0;
    arm.fireCooldownTimer = 0;
    weapons.reserveAmmo[stats.ammoType] = Math.max(999, weapons.reserveAmmo[stats.ammoType] ?? 0);
  });
  syncMovementTuningToRun(currentState, data);
  if (run.player) {
    run.player.dashCharges = run.player.dashMaxCount;
    run.player.dashAvailable = true;
    run.player.recoilShotCharges = run.player.recoilShotMaxCharges;
    run.player.recoilShotCooldownTimer = 0;
  }
  setRunNotice(currentState, "테스트: 탄환 최대");
  saveCurrentGame(currentState, data);
}

function restartDebugRun(currentDom, currentState, data) {
  currentState.resultSummary = null;
  currentState.liveEdit.active = false;
  currentState.run = createRunState(data, currentState.meta);
  currentState.scene = SCENES.EXPEDITION;
  currentState.sceneTimer = 0;
  snapCameraToPlayer(currentDom, currentState.run, data);
  setRunNotice(currentState, "테스트: 다시 시작");
  saveCurrentGame(currentState, data);
}

function resetDebugLevel(currentDom, currentState, data) {
  const run = ensureExpeditionRun(currentState, data);
  const fresh = createLevelRuntimeState(data);
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  if (currentLevelId && run.levelStates) {
    delete run.levelStates[currentLevelId];
  }
  run.interactables = fresh.interactables;
  run.lootCrates = fresh.lootCrates;
  run.loot = fresh.loot;
  run.encounters = fresh.encounters;
  run.threats = fresh.threats;
  run.hostileDrones = fresh.hostileDrones;
  run.humanoidEnemies = fresh.humanoidEnemies;
  run.faceOff = fresh.faceOff;
  clearRunActionEffects(run);
  resetPlayerToLevelStart(run, data);
  snapCameraToPlayer(currentDom, run, data);
  setRunNotice(currentState, "테스트: 레벨 처음으로 이동");
  saveCurrentGame(currentState, data);
}

function respawnDebugEnemies(currentState, data) {
  const run = ensureExpeditionRun(currentState, data);
  const fresh = createLevelRuntimeState(data);
  run.encounters = fresh.encounters;
  run.threats = fresh.threats;
  run.hostileDrones = fresh.hostileDrones;
  run.humanoidEnemies = fresh.humanoidEnemies;
  run.faceOff = fresh.faceOff;
  clearRunActionEffects(run);
  setRunNotice(currentState, "테스트: 맵 적 리스폰");
  saveCurrentGame(currentState, data);
}

function setDebugNight(currentState, data) {
  const run = ensureExpeditionRun(currentState, data);
  const nightAt = Number.isFinite(data.world?.nightAt) ? data.world.nightAt : 150;
  run.time = Math.max(Number(run.time) || 0, nightAt);
  run.timePhase = "night";
  run.nightActive = true;
  run.nightTransitionTimer = 1.4;
  setRunNotice(currentState, "테스트: 밤으로 전환");
  saveCurrentGame(currentState, data);
}

function equipDebugWeaponPreset(currentState, data, preset) {
  const run = ensureExpeditionRun(currentState, data);
  const weapons = ensureWeaponLoadoutState(run, data);
  const presets = {
    arSniper: {
      label: "AR / 스나이퍼",
      selectedSide: "left",
      arms: {
        left: { armId: "ar-arm-a", modules: ["spread-reducer", "magazine-extender"] },
        right: { armId: "sniper-arm-a", modules: ["recoil-amplifier"] },
      },
    },
    shotgunMachinegun: {
      label: "샷건 / 머신건",
      selectedSide: "right",
      arms: {
        left: { armId: "shotgun-arm-a", modules: ["recoil-amplifier", "impact-barrier", "spread-reducer"] },
        right: { armId: "machinegun-arm-a", modules: ["magazine-extender", "spread-reducer"] },
      },
    },
  };
  const next = presets[preset];
  if (!next) {
    return;
  }

  ["left", "right"].forEach((side) => {
    const armPreset = next.arms[side];
    const arm = weapons.arms[side] || {};
    arm.side = side;
    arm.armId = armPreset.armId;
    arm.modules = [...armPreset.modules];
    arm.reloadTimer = 0;
    arm.reloadDuration = 0;
    arm.fireCooldownTimer = 0;
    const stats = computeArmWeaponStats(data, arm);
    arm.magazine = stats.magazineSize;
    weapons.reserveAmmo[stats.ammoType] = Math.max(weapons.reserveAmmo[stats.ammoType] ?? 0, stats.magazineSize * 6);
    weapons.arms[side] = arm;
  });

  weapons.selectedSide = next.selectedSide;
  setRunNotice(currentState, `테스트: ${next.label} 장착`);
  saveCurrentGame(currentState, data);
}

function resetVaultEscapeDebugState(run, data) {
  const fresh = createLevelRuntimeState(data);
  run.vaultDoors = fresh.vaultDoors;
  run.vaultLoot = fresh.vaultLoot;
  run.escapeExits = fresh.escapeExits;
  run.vaultEscape = fresh.vaultEscape;
  run.loot = fresh.loot;
  run.enemyShots = [];
  run.playerBullets = [];
  run.damageNumbers = [];
  run.dodgeFx = [];
  return fresh;
}

function movePlayerBesideDebugTarget(player, target, side = "left") {
  if (!player || !target) {
    return;
  }
  const targetBottom = Number(target.y) + Number(target.height);
  const targetCenterX = Number(target.x) + Number(target.width) * 0.5;
  player.x = targetCenterX - Number(player.width) * 0.5;
  player.y = targetBottom - Number(player.height);
  player.vx = 0;
  player.vy = 0;
  player.facing = side === "right" ? -1 : 1;
  player.onGround = true;
  player.wasOnGround = true;
  player.movementState = MOVEMENT_STATES.GROUNDED;
  player.attackCooldown = 0;
  player.attackWindow = 0;
  player.attackHits = new Set();
  player.dashTimer = 0;
  player.dashWindupTimer = 0;
  player.dashCooldownTimer = 0;
  player.slideTimer = 0;
  player.hoverActive = false;
  player.lightActive = false;
  player.invulnTimer = 0;
}

function setupVaultEscapeDebug(currentDom, currentState, data) {
  const run = ensureExpeditionRun(currentState, data);
  currentState.scene = SCENES.EXPEDITION;
  currentState.sceneTimer = 0;
  currentState.resultSummary = null;
  currentState.liveEdit.active = false;

  const fresh = resetVaultEscapeDebugState(run, data);
  if ((!Array.isArray(run.humanoidEnemies) || run.humanoidEnemies.length === 0) && fresh.humanoidEnemies?.length) {
    run.humanoidEnemies = fresh.humanoidEnemies;
  }
  if ((!Array.isArray(run.hostileDrones) || run.hostileDrones.length === 0) && fresh.hostileDrones?.length) {
    run.hostileDrones = fresh.hostileDrones;
  }
  if ((!Array.isArray(run.threats) || run.threats.length === 0) && fresh.threats?.length) {
    run.threats = fresh.threats;
  }
  run.faceOff = fresh.faceOff;

  const door = run.vaultDoors?.[0];
  if (!door) {
    setRunNotice(currentState, "TEST: no vault door in this level.");
    return;
  }

  movePlayerBesideDebugTarget(run.player, door, "left");
  beginVaultEscape(run, door);
  fillDebugAmmo(currentState, data);
  snapCameraToPlayer(currentDom, run, data);
  setTestDebugPanelOpen(currentDom, currentState, false);
  setRunNotice(currentState, "TEST: vault timer started.");
  saveCurrentGame(currentState, data);
}

function runTestDebugAction(currentDom, currentState, data, action) {
  if (action === "close") {
    setTestDebugPanelOpen(currentDom, currentState, false);
    return;
  }
  if (action === "maxAmmo") {
    fillDebugAmmo(currentState, data);
  } else if (action === "applyLevelZeroMovement") {
    applyLevelZeroMovementTuning(data, currentState);
    renderMovementTuningFields(currentDom, data.player.movement);
    setRunNotice(currentState, "테스트: Lv.0 이동 튜닝 적용");
  } else if (action === "restartRun") {
    restartDebugRun(currentDom, currentState, data);
  } else if (action === "resetLevel") {
    resetDebugLevel(currentDom, currentState, data);
  } else if (action === "respawnEnemies") {
    respawnDebugEnemies(currentState, data);
  } else if (action === "setNight") {
    setDebugNight(currentState, data);
  } else if (action === "equipArSniper") {
    equipDebugWeaponPreset(currentState, data, "arSniper");
  } else if (action === "equipShotgunMachinegun") {
    equipDebugWeaponPreset(currentState, data, "shotgunMachinegun");
  } else if (action === "setupVaultEscape") {
    setupVaultEscapeDebug(currentDom, currentState, data);
  }
}

function isTestDebugToggleKey(event) {
  return event.code === "NumpadMultiply" || event.key === "*";
}

function setDevControlsOpen(currentDom, currentState, open) {
  currentState.devControlsOpen = Boolean(open);
  if (!currentState.devControlsOpen) {
    setSoundOptionsPanelOpen(false);
    setMovementTuningPanelOpen(currentDom, false);
    setTestDebugPanelOpen(currentDom, currentState, false);
  }
  syncBrowserControls(currentDom, currentState);
}

function syncBrowserControls(currentDom, currentState) {
  const shelterTalkActive = currentState.scene === SCENES.SHELTER && (
    Boolean(currentState.shelter?.talk?.active)
    || Boolean(currentState.run?.shelterRest?.active && currentState.run.shelterRest.phase === "talk")
  );
  const shelterBridgeActive = currentState.scene === SCENES.SHELTER && (
    Boolean(currentState.shelter?.autoEventBridge)
    || Boolean(currentState.run?.shelterRest?.active && currentState.run.shelterRest.autoEventBridge)
  );
  const shelterOpeningActive = currentState.scene === SCENES.SHELTER && Boolean(currentState.openingIntro?.active);
  const shelterCinematicActive = shelterTalkActive || shelterBridgeActive || shelterOpeningActive;
  const devControlsOpen = Boolean(currentState.devControlsOpen);
  document.body.classList.toggle("is-map-overlay-active", Boolean(currentState.run?.mapOverlay?.active));
  document.body.classList.toggle("is-inventory-overlay-active", Boolean(currentState.run?.inventoryOverlay?.active));
  document.body.classList.toggle("is-shelter-talk-active", shelterCinematicActive);
  document.body.classList.toggle("is-dev-controls-open", devControlsOpen);

  if (currentDom.sceneActionButton) {
    const sceneActionVisible = currentState.scene !== SCENES.EXPEDITION && !shelterCinematicActive;
    currentDom.sceneActionButton.hidden = !sceneActionVisible;
    currentDom.sceneActionButton.textContent = getSceneActionLabel(currentState);
  }

  if (currentDom.shelterChatForm && currentDom.shelterChatInput) {
    currentDom.shelterChatForm.hidden = true;
    currentDom.shelterChatForm.classList.remove("is-pending");
    currentDom.shelterChatInput.disabled = true;
    currentDom.shelterChatInput.value = "";
    if (document.activeElement === currentDom.shelterChatInput) {
      currentDom.shelterChatInput.blur();
    }
    currentDom.shelterChatWasActive = false;
    currentDom.shelterChatWasPending = false;
  }

  if (currentDom.touchControls) {
    const hidden = currentState.scene !== SCENES.EXPEDITION || currentState.liveEdit.active || Boolean(currentState.run?.inventoryOverlay?.active);
    currentDom.touchControls.hidden = hidden;
    if (hidden) {
      currentDom.touchButtons.forEach((button) => {
        button.classList.remove("is-pressed");
        if (button.dataset.code) {
          releaseVirtualKey(currentState, button.dataset.code);
        }
      });
    }
  }
}

function bindTouchHold(button, currentState, code) {
  const release = () => {
    button.classList.remove("is-pressed");
    releaseVirtualKey(currentState, code);
  };

  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    button.classList.add("is-pressed");
    pressVirtualKey(currentState, code);
    if (button.setPointerCapture) {
      button.setPointerCapture(event.pointerId);
    }
  });

  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("lostpointercapture", release);
  button.addEventListener("pointerleave", (event) => {
    if (event.buttons === 0) {
      release();
    }
  });
}

function bindUi(currentDom, currentState, data) {
  const getWorldPoint = (event) => screenToWorld(currentState, data, getCanvasPoint(currentDom.canvas, event));
  const pointerLockAimEnabled = false;
  const isAimPointerLocked = () => document.pointerLockElement === currentDom.canvas;
  const requestAimPointerLock = () => {
    if (!pointerLockAimEnabled) {
      return;
    }
    if (isAimPointerLocked() || !currentDom.canvas.requestPointerLock) {
      return;
    }
    try {
      const lockRequest = currentDom.canvas.requestPointerLock();
      if (lockRequest && typeof lockRequest.catch === "function") {
        lockRequest.catch(() => {});
      }
    } catch {
      // Pointer lock is a reliability upgrade for mouse chords; normal mouse input remains as fallback.
    }
  };
  const releaseAimPointerLock = () => {
    if (isAimPointerLocked() && document.exitPointerLock) {
      document.exitPointerLock();
    }
  };
  const isFaceOffVirtualCursorActive = () => (
    currentState.scene === SCENES.EXPEDITION &&
    currentState.run?.faceOff?.active
  );
  const isMapOverlayActive = () => (
    currentState.scene === SCENES.EXPEDITION &&
    Boolean(currentState.run?.mapOverlay?.active)
  );
  const getMapOverlay = () => currentState.run?.mapOverlay || null;
  const stopMapOverlayDrag = () => {
    const overlay = getMapOverlay();
    if (!overlay) {
      return;
    }
    overlay.dragging = false;
    overlay.dragPointerId = null;
  };
  const syncVirtualMouseFromMovement = (event) => {
    const rect = currentDom.canvas.getBoundingClientRect();
    const scaleX = currentDom.canvas.width / Math.max(1, rect.width);
    const scaleY = currentDom.canvas.height / Math.max(1, rect.height);
    let movementX = typeof event.movementX === "number" ? event.movementX : 0;
    let movementY = typeof event.movementY === "number" ? event.movementY : 0;
    if (movementX === 0 && movementY === 0) {
      const previousClientX = Number.isFinite(currentState.mouse.clientX) ? currentState.mouse.clientX : event.clientX;
      const previousClientY = Number.isFinite(currentState.mouse.clientY) ? currentState.mouse.clientY : event.clientY;
      movementX = event.clientX - previousClientX;
      movementY = event.clientY - previousClientY;
    }
    currentState.mouse.clientX = event.clientX;
    currentState.mouse.clientY = event.clientY;
    currentState.mouse.screenX = clampValue(
      currentState.mouse.screenX + movementX * scaleX,
      0,
      currentDom.canvas.width
    );
    currentState.mouse.screenY = clampValue(
      currentState.mouse.screenY + movementY * scaleY,
      0,
      currentDom.canvas.height
    );
    currentState.mouse.onCanvas = true;
  };
  const syncMouseFromEvent = (event) => {
    if (isFaceOffVirtualCursorActive()) {
      syncVirtualMouseFromMovement(event);
      return;
    }

    if (isAimPointerLocked()) {
      if (
        (event.movementX !== 0 || event.movementY !== 0) &&
        typeof event.movementX === "number" &&
        typeof event.movementY === "number"
      ) {
        syncVirtualMouseFromMovement(event);
      }
      currentState.mouse.onCanvas = true;
      return;
    }

    const point = getCanvasPoint(currentDom.canvas, event);
    currentState.mouse.clientX = event.clientX;
    currentState.mouse.clientY = event.clientY;
    currentState.mouse.screenX = clampValue(point.x, 0, currentDom.canvas.width);
    currentState.mouse.screenY = clampValue(point.y, 0, currentDom.canvas.height);
    currentState.mouse.onCanvas = (
      point.x >= 0 &&
      point.x <= currentDom.canvas.width &&
      point.y >= 0 &&
      point.y <= currentDom.canvas.height
    );
  };
  const markPrimaryMouseDown = () => {
    if (!currentState.mouse.primaryDown) {
      currentState.mouse.primaryJustPressed = true;
    }
    currentState.mouse.primaryDown = true;
    pushInputTrace(currentState, "markP", {
      p: Number(currentState.mouse.primaryDown),
      pj: Number(currentState.mouse.primaryJustPressed),
      s: Number(currentState.mouse.secondaryDown),
    });
  };
  const markSecondaryMouseDown = () => {
    if (!currentState.mouse.secondaryDown) {
      currentState.mouse.secondaryJustPressed = true;
    }
    currentState.mouse.secondaryDown = true;
    pushInputTrace(currentState, "markS", {
      p: Number(currentState.mouse.primaryDown),
      pj: Number(currentState.mouse.primaryJustPressed),
      s: Number(currentState.mouse.secondaryDown),
      sj: Number(currentState.mouse.secondaryJustPressed),
    });
  };
  const clearMouseButtons = () => {
    currentState.mouse.primaryDown = false;
    currentState.mouse.secondaryDown = false;
    currentState.mouse.primaryJustPressed = false;
    currentState.mouse.secondaryJustPressed = false;
    stopMapOverlayDrag();
    releaseAimPointerLock();
  };
  const clearPrimaryMouseButton = () => {
    currentState.mouse.primaryDown = false;
    currentState.mouse.primaryJustPressed = false;
  };
  const releasePrimaryMouseButton = () => {
    currentState.mouse.primaryDown = false;
  };
  const isPrimaryMouseCombatBlocked = () => (
    currentState.scene === SCENES.EXPEDITION &&
    !currentState.liveEdit.active &&
    !isMapOverlayActive() &&
    !currentState.run?.inventoryOverlay?.active &&
    !currentState.run?.loot?.active &&
    !isFaceOffVirtualCursorActive()
  );
  const isLegacyMouseControlsActive = () => Boolean(
    currentState.capsLockActive && !currentState.forceModernControls
  );
  const releaseMouseButtons = () => {
    currentState.mouse.primaryDown = false;
    currentState.mouse.secondaryDown = false;
    currentState.mouse.secondaryJustPressed = false;
    stopMapOverlayDrag();
    releaseAimPointerLock();
  };
  const syncMouseButtonsFromEvent = (event) => {
    if (typeof event.buttons !== "number") {
      return;
    }
    if (event.buttons === 0) {
      if (currentState.mouse.secondaryDown && event.button === 0) {
        clearPrimaryMouseButton();
        pushInputTrace(currentState, "sync0KeepS", {
          b: event.button,
          bs: event.buttons,
          pj: Number(currentState.mouse.primaryJustPressed),
        });
        return;
      }
      releaseMouseButtons();
      pushInputTrace(currentState, "sync0Release", {
        b: event.button,
        bs: event.buttons,
        pj: Number(currentState.mouse.primaryJustPressed),
      });
      return;
    }
    const primaryPressed = (event.buttons & 1) !== 0;
    const secondaryPressed = (event.buttons & 2) !== 0;
    const blockPrimaryCombat = isPrimaryMouseCombatBlocked();
    if (blockPrimaryCombat && primaryPressed) {
      clearPrimaryMouseButton();
    } else if (primaryPressed && !currentState.mouse.primaryDown) {
      pushInputTrace(currentState, "syncPrimaryEdge", {
        b: event.button,
        bs: event.buttons,
        pj: Number(currentState.mouse.primaryJustPressed),
        s: Number(currentState.mouse.secondaryDown),
      });
      markPrimaryMouseDown();
    } else if (!primaryPressed && currentState.mouse.primaryDown) {
      pushInputTrace(currentState, "syncPrimaryRelease", {
        b: event.button,
        bs: event.buttons,
        pj: Number(currentState.mouse.primaryJustPressed),
        s: Number(currentState.mouse.secondaryDown),
      });
      releasePrimaryMouseButton();
    }
    if (secondaryPressed) {
      markSecondaryMouseDown();
    }
  };
  const handleRecoilMouseDown = (event) => {
    syncMouseFromEvent(event);

    if (isMapOverlayActive()) {
      return false;
    }

    if (currentState.scene !== SCENES.EXPEDITION || currentState.liveEdit.active) {
      return false;
    }

    if (!isLegacyMouseControlsActive() && !isFaceOffVirtualCursorActive()) {
      currentState.mouse.primaryDown = false;
      currentState.mouse.secondaryDown = false;
      currentState.mouse.primaryJustPressed = false;
      currentState.mouse.secondaryJustPressed = false;
      return false;
    }

    const buttons = typeof event.buttons === "number" ? event.buttons : 0;
    const secondaryPressed = event.button === 2 || (buttons & 2) !== 0;
    const primaryPressed = event.button === 0 || (buttons & 1) !== 0;
    pushInputTrace(currentState, `down:${event.type}`, {
      b: event.button,
      bs: buttons,
      pp: Number(primaryPressed),
      sp: Number(secondaryPressed),
      p: Number(currentState.mouse.primaryDown),
      pj: Number(currentState.mouse.primaryJustPressed),
      s: Number(currentState.mouse.secondaryDown),
    });
    if (!primaryPressed && !secondaryPressed) {
      return false;
    }

    if (secondaryPressed) {
      markSecondaryMouseDown();
      requestAimPointerLock();
    }
    if (primaryPressed && isPrimaryMouseCombatBlocked()) {
      clearPrimaryMouseButton();
    } else if (primaryPressed) {
      markPrimaryMouseDown();
    }
    event.preventDefault();
    return true;
  };
  const handleMiddleMouseSwitch = (event) => {
    if (event.button !== 1 || currentState.scene !== SCENES.EXPEDITION || currentState.liveEdit.active) {
      return false;
    }
    pressVirtualKey(currentState, "MouseMiddle");
    event.preventDefault();
    return true;
  };
  const beginMapOverlayDrag = (event) => {
    if (!isMapOverlayActive() || event.button !== 0) {
      return false;
    }
    syncMouseFromEvent(event);
    const overlay = getMapOverlay();
    if (!overlay) {
      return false;
    }
    overlay.dragging = true;
    overlay.dragPointerId = Number.isFinite(event.pointerId) ? event.pointerId : null;
    overlay.dragStartX = currentState.mouse.screenX;
    overlay.dragStartY = currentState.mouse.screenY;
    overlay.dragStartPanX = Number.isFinite(overlay.panX) ? overlay.panX : 0;
    overlay.dragStartPanY = Number.isFinite(overlay.panY) ? overlay.panY : 0;
    currentDom.canvas.style.cursor = "grabbing";
    event.preventDefault();
    return true;
  };
  const updateMapOverlayDrag = (event) => {
    if (!isMapOverlayActive()) {
      return false;
    }
    syncMouseFromEvent(event);
    const overlay = getMapOverlay();
    if (!overlay) {
      return false;
    }
    if (!overlay.dragging || (Number.isFinite(overlay.dragPointerId) && event.pointerId !== overlay.dragPointerId)) {
      currentDom.canvas.style.cursor = "grab";
      return false;
    }
    overlay.panX = overlay.dragStartPanX + currentState.mouse.screenX - overlay.dragStartX;
    overlay.panY = overlay.dragStartPanY + currentState.mouse.screenY - overlay.dragStartY;
    currentDom.canvas.style.cursor = "grabbing";
    event.preventDefault();
    return true;
  };
  const zoomMapOverlay = (event) => {
    if (!isMapOverlayActive()) {
      return false;
    }
    const overlay = getMapOverlay();
    if (!overlay) {
      return false;
    }
    const currentZoom = clampValue(Number(overlay.zoom ?? 1), 0.55, 3.25);
    const nextZoom = clampValue(currentZoom * Math.exp(-event.deltaY * 0.0015), 0.55, 3.25);
    overlay.zoom = nextZoom;
    event.preventDefault();
    return true;
  };
  let flashTimer = null;

  renderMovementTuningFields(currentDom, data.player.movement);
  setMovementTuningPanelOpen(currentDom, false);
  renderSoundOptionsFields();
  setSoundOptionsPanelOpen(false);

  let sceneActionTitleActivationTime = 0;
  const activateSceneAction = (event = null) => {
    const now = window.performance?.now?.() ?? Date.now();
    if (activateTitleMenuSelection(currentState, data)) {
      sceneActionTitleActivationTime = now;
      event?.preventDefault?.();
      event?.stopPropagation?.();
      return;
    }
    if (event?.type === "pointerdown") {
      return;
    }
    if (event?.type === "click" && sceneActionTitleActivationTime > 0 && now - sceneActionTitleActivationTime < 500) {
      event.preventDefault();
      return;
    }
    playGameSfx("uiConfirm", { cooldownMs: 120 });
    pressVirtualKey(currentState, "KeyC");
    window.setTimeout(() => releaseVirtualKey(currentState, "KeyC"), 80);
  };

  currentDom.sceneActionButton?.addEventListener("pointerdown", activateSceneAction);
  currentDom.sceneActionButton?.addEventListener("click", activateSceneAction);

  const activateTitleCanvasSelection = (event) => {
    if (event.button !== undefined && event.button !== 0) {
      return false;
    }
    const point = getCanvasPoint(currentDom.canvas, event);
    const titleMenuIndex = getTitleCanvasMenuIndex(point, currentState);
    if (titleMenuIndex === null) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation?.();
    activateTitleMenuSelection(currentState, data, titleMenuIndex);
    return true;
  };

  currentDom.canvas?.addEventListener("pointerdown", activateTitleCanvasSelection);
  currentDom.canvas?.addEventListener("click", activateTitleCanvasSelection);

  currentDom.debugButton?.addEventListener("click", () => {
    currentState.debug.active = !currentState.debug.active;
    syncDebugButton(currentDom, currentState);
  });

  currentDom.testDebugButton?.addEventListener("click", () => {
    setSoundOptionsPanelOpen(false);
    setTestDebugPanelOpen(currentDom, currentState, !currentState.testDebug?.active);
  });

  currentDom.testDebugPanel?.addEventListener("click", (event) => {
    const action = event.target?.dataset?.testAction;
    if (!action) {
      return;
    }
    runTestDebugAction(currentDom, currentState, data, action);
  });

  currentDom.liveEditButton?.addEventListener("click", () => {
    if (!isLiveEditAvailable(currentState, data)) {
      currentDom.liveEditButton.classList.remove("is-flash");
      void currentDom.liveEditButton.offsetWidth;
      currentDom.liveEditButton.classList.add("is-flash");
      if (flashTimer) {
        clearTimeout(flashTimer);
      }
      flashTimer = window.setTimeout(() => {
        currentDom.liveEditButton.classList.remove("is-flash");
        flashTimer = null;
      }, 280);
      return;
    }
    toggleLiveEdit(currentState);
    syncLiveEditButton(currentDom, currentState, data);
  });

  currentDom.movementTuningButton?.addEventListener("click", () => {
    const nextOpen = currentDom.movementTuningPanel.hidden;
    if (nextOpen) {
      setTestDebugPanelOpen(currentDom, currentState, false);
      setSoundOptionsPanelOpen(false);
    }
    setMovementTuningPanelOpen(currentDom, nextOpen);
  });

  currentDom.movementTuningCloseButton?.addEventListener("click", () => {
    setMovementTuningPanelOpen(currentDom, false);
  });

  currentDom.soundOptionsButton?.addEventListener("click", () => {
    playGameSfx("uiConfirm", { cooldownMs: 120 });
    const nextOpen = currentDom.soundOptionsPanel?.hidden ?? true;
    if (nextOpen) {
      setTestDebugPanelOpen(currentDom, currentState, false);
      setMovementTuningPanelOpen(currentDom, false);
    }
    setSoundOptionsPanelOpen(nextOpen);
  });

  currentDom.soundOptionsCloseButton?.addEventListener("click", () => {
    setSoundOptionsPanelOpen(false);
  });

  currentDom.soundOptionsResetButton?.addEventListener("click", () => {
    resetAudioOptions();
    resetGameOptions();
    resetTtsEnabled();
    renderSoundOptionsFields();
  });

  currentDom.soundOptionsFields?.addEventListener("input", (event) => {
    updateSoundOptionsFromInput(currentDom, event.target);
  });

  currentDom.soundOptionsFields?.addEventListener("change", (event) => {
    updateSoundOptionsFromInput(currentDom, event.target);
  });

  currentDom.movementTuningSaveButton?.addEventListener("click", () => {
    saveRuntimeOverride(data, currentState);
    syncMovementTuningToRun(currentState, data);
    syncCrowTuningToRun(currentState, data);
    syncFaceOffTuningToRun(currentState, data);
    renderMovementTuningFields(currentDom, data.player.movement);
  });

  currentDom.movementTuningSaveTestButton?.addEventListener("click", () => {
    saveMovementTuningTestSnapshot(data);
    setRunNotice(currentState, "TEST 이동 튜닝 저장.");
  });

  currentDom.movementTuningLoadTestButton?.addEventListener("click", () => {
    const loaded = applyMovementTuningTestSnapshot(data, currentState, loadMovementTuningTestSnapshot());
    if (!loaded) {
      setRunNotice(currentState, "TEST 이동 튜닝 없음.");
      return;
    }
    renderMovementTuningFields(currentDom, data.player.movement);
    setRunNotice(currentState, "TEST 이동 튜닝 불러옴.");
  });

  currentDom.movementTuningResetButton?.addEventListener("click", () => {
    clearSprintTuning();
    applySprintTuning(data.player.movement, baseSprintTuning, GAME_DATA.player.movement);
    syncMovementTuningToRun(currentState, data);
    data.hostileDrones = GAME_DATA.hostileDrones.map((crow) => ({
      ...crow,
      patrol: crow.patrol ? { ...crow.patrol } : undefined,
    }));
    data.faceOff.enemyLineCharDelay = GAME_DATA.faceOff.enemyLineCharDelay;
    data.faceOff.enemyLineHoldDuration = GAME_DATA.faceOff.enemyLineHoldDuration;
    data.faceOff.choiceSlideDuration = GAME_DATA.faceOff.choiceSlideDuration;
    syncCrowTuningToRun(currentState, data);
    syncFaceOffTuningToRun(currentState, data);
    renderMovementTuningFields(currentDom, data.player.movement);
  });

  currentDom.movementTuningFields?.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const field = target.dataset.sprintField;
    if (field) {
      const next = applySprintFieldValue(data, field, target.value);
      if (next === null) {
        return;
      }
      syncMovementTuningToRun(currentState, data);
      target.value = String(next);
      return;
    }

    const crowField = target.dataset.crowField;
    if (crowField) {
      const next = applyCrowFieldValue(data, crowField, target.value);
      if (next === null) {
        return;
      }
      syncCrowTuningToRun(currentState, data);
      target.value = String(next);
      return;
    }

    const faceOffField = target.dataset.faceoffField;
    if (!faceOffField) {
      return;
    }
    const next = applyFaceOffFieldValue(data, faceOffField, target.value);
    if (next === null) {
      return;
    }
    syncFaceOffTuningToRun(currentState, data);
    target.value = String(next);
  });

  currentDom.touchButtons.forEach((button) => {
    const code = button.dataset.code;
    if (code) {
      bindTouchHold(button, currentState, code);
    }
  });

  currentDom.canvas.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  currentDom.canvas.addEventListener("pointermove", (event) => {
    if (updateMapOverlayDrag(event)) {
      return;
    }
    syncMouseFromEvent(event);
    syncMouseButtonsFromEvent(event);
    if (currentState.scene === SCENES.EXPEDITION && currentState.run && !currentState.liveEdit.active && !isMapOverlayActive()) {
      currentDom.canvas.style.cursor = "none";
    }
  });

  currentDom.canvas.addEventListener("pointerleave", () => {
    currentState.mouse.onCanvas = false;
    if (!currentState.liveEdit.active) {
      currentDom.canvas.style.cursor = "";
    }
  });

  currentDom.canvas.addEventListener("pointerdown", (event) => {
    syncMouseFromEvent(event);
    if (event.button === 0) {
      if (isPrimaryMouseCombatBlocked()) {
        clearPrimaryMouseButton();
      } else {
        markPrimaryMouseDown();
      }
    } else if (event.button === 2) {
      markSecondaryMouseDown();
    }
    if (beginMapOverlayDrag(event)) {
      if (currentDom.canvas.setPointerCapture) {
        try {
          currentDom.canvas.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture is best-effort; window-level pointer handlers still finish the drag.
        }
      }
      return;
    }
    if (handleRecoilMouseDown(event)) {
      if (currentDom.canvas.setPointerCapture) {
        try {
          currentDom.canvas.setPointerCapture(event.pointerId);
        } catch {
          // Pointer lock can make pointer capture invalid; mouse input is already routed to the canvas.
        }
      }
    }
  });

  currentDom.canvas.addEventListener("mousedown", (event) => {
    syncMouseFromEvent(event);
    if (event.button === 0) {
      if (isPrimaryMouseCombatBlocked()) {
        clearPrimaryMouseButton();
      } else {
        markPrimaryMouseDown();
      }
    } else if (event.button === 2) {
      markSecondaryMouseDown();
    }
    if (handleMiddleMouseSwitch(event)) {
      return;
    }
    if (isMapOverlayActive()) {
      event.preventDefault();
      return;
    }
    handleRecoilMouseDown(event);
  });

  const handleWeaponWheel = (event) => {
    if (
      !isMapOverlayActive()
      && !currentState.run?.inventoryOverlay?.active
      && currentState.scene === SCENES.EXPEDITION
      && !currentState.liveEdit.active
    ) {
      pressVirtualKey(currentState, event.deltaY < 0 ? "MouseWheelUp" : "MouseWheelDown");
      window.setTimeout(() => {
        releaseVirtualKey(currentState, "MouseWheelUp");
        releaseVirtualKey(currentState, "MouseWheelDown");
      }, 40);
      event.preventDefault();
      event.stopPropagation();
      return true;
    }
    return false;
  };

  currentDom.canvas.addEventListener("wheel", (event) => {
    if (handleWeaponWheel(event)) {
      return;
    }
    zoomMapOverlay(event);
  }, { passive: false });

  window.addEventListener("wheel", (event) => {
    if (event.defaultPrevented) {
      return;
    }
    handleWeaponWheel(event);
  }, { passive: false });

  currentDom.canvas.addEventListener("auxclick", (event) => {
    if (event.button === 1) {
      event.preventDefault();
    }
  });

  window.addEventListener("mousedown", (event) => {
    const buttons = typeof event.buttons === "number" ? event.buttons : 0;
    const aimingOrCombinedClick =
      isFaceOffVirtualCursorActive() ||
      currentState.mouse.secondaryDown ||
      event.button === 2 ||
      (buttons & 2) !== 0 ||
      ((buttons & 1) !== 0 && (buttons & 2) !== 0);
    if (!aimingOrCombinedClick) {
      return;
    }

    handleRecoilMouseDown(event);
  }, true);

  currentDom.canvas.addEventListener("pointerdown", (event) => {
    if (!isLiveEditAvailable(currentState, data) || event.button !== 0 || !currentState.liveEdit.active) {
      return;
    }

    const world = getWorldPoint(event);
    const hitIndex = findPlatformAtPoint(data, world);
    currentState.liveEdit.selectedPlatformIndex = hitIndex;
    currentState.liveEdit.hoverPlatformIndex = hitIndex;

    if (hitIndex === null) {
      currentState.liveEdit.drag = null;
      return;
    }

    const platform = data.platforms[hitIndex];
    currentState.liveEdit.drag = {
      index: hitIndex,
      offsetX: world.x - platform.x,
      offsetY: world.y - platform.y,
      moved: false,
    };
    event.preventDefault();
  });

  window.addEventListener("pointermove", (event) => {
    if (updateMapOverlayDrag(event)) {
      return;
    }

    if (isFaceOffVirtualCursorActive() || currentState.mouse.secondaryDown || currentState.mouse.primaryDown) {
      syncMouseFromEvent(event);
      syncMouseButtonsFromEvent(event);
    }

    if (isFaceOffVirtualCursorActive()) {
      currentDom.canvas.style.cursor = "none";
      return;
    }

    if (!isLiveEditAvailable(currentState, data) || !currentState.run) {
      currentDom.canvas.style.cursor = "";
      return;
    }

    if (!currentState.liveEdit.active) {
      currentDom.canvas.style.cursor = "none";
      return;
    }

    const world = getWorldPoint(event);
    currentDom.canvas.style.cursor = currentState.liveEdit.drag ? "grabbing" : "grab";

    if (currentState.liveEdit.drag) {
      const platform = data.platforms[currentState.liveEdit.drag.index];
      if (!platform) {
        currentState.liveEdit.drag = null;
        return;
      }

      const snap = data.scale?.subTileSize ?? 16;
      const nextX = snapValue(world.x - currentState.liveEdit.drag.offsetX, snap);
      const nextY = snapValue(world.y - currentState.liveEdit.drag.offsetY, snap);
      const maxX = Math.max(0, data.world.width - platform.width);
      const maxY = Math.max(0, data.world.height - platform.height);
      if (nextX !== platform.x || nextY !== platform.y) {
        platform.x = clampValue(nextX, 0, maxX);
        platform.y = clampValue(nextY, 0, maxY);
        currentState.liveEdit.drag.moved = true;
      }
      return;
    }

    currentState.liveEdit.hoverPlatformIndex = findPlatformAtPoint(data, world);
  });

  window.addEventListener("pointerup", (event) => {
    if (isMapOverlayActive()) {
      stopMapOverlayDrag();
    }
    const primaryReleaseDuringFocus = event.button === 0 && currentState.mouse.secondaryDown;
    pushInputTrace(currentState, `up:${event.type}`, {
      b: event.button,
      bs: typeof event.buttons === "number" ? event.buttons : "?",
      prf: Number(primaryReleaseDuringFocus),
      pj: Number(currentState.mouse.primaryJustPressed),
      s: Number(currentState.mouse.secondaryDown),
    });
    if (event.buttons === 0 && !primaryReleaseDuringFocus) {
      releaseMouseButtons();
    } else if (event.buttons !== 0) {
      syncMouseButtonsFromEvent(event);
    }
    if (event.button === 0) {
      releasePrimaryMouseButton();
    }
    if (event.button === 2) {
      currentState.mouse.secondaryDown = false;
      releaseAimPointerLock();
    }
    if (event.button === 1) {
      releaseVirtualKey(currentState, "MouseMiddle");
    }

    if (!isLiveEditAvailable(currentState, data) || !currentState.liveEdit.active || !currentState.liveEdit.drag) {
      return;
    }

    if (currentState.liveEdit.drag.moved) {
      saveLiveEdit(data, currentState);
    }

    currentState.liveEdit.drag = null;
  });

  window.addEventListener("mouseup", (event) => {
    if (isMapOverlayActive()) {
      stopMapOverlayDrag();
    }
    const primaryReleaseDuringFocus = event.button === 0 && currentState.mouse.secondaryDown;
    pushInputTrace(currentState, `up:${event.type}`, {
      b: event.button,
      bs: typeof event.buttons === "number" ? event.buttons : "?",
      prf: Number(primaryReleaseDuringFocus),
      pj: Number(currentState.mouse.primaryJustPressed),
      s: Number(currentState.mouse.secondaryDown),
    });
    if (event.buttons === 0 && !primaryReleaseDuringFocus) {
      releaseMouseButtons();
      return;
    }
    if (event.buttons !== 0) {
      syncMouseButtonsFromEvent(event);
    }
    if (event.button === 0) {
      releasePrimaryMouseButton();
    }
    if (event.button === 2) {
      currentState.mouse.secondaryDown = false;
      releaseAimPointerLock();
    }
    if (event.button === 1) {
      releaseVirtualKey(currentState, "MouseMiddle");
    }
  });

  window.addEventListener("pointercancel", clearMouseButtons);

  document.addEventListener("pointerlockchange", () => {
    if (isAimPointerLocked()) {
      return;
    }
    if (currentState.mouse.secondaryDown) {
      currentState.mouse.secondaryDown = false;
      currentState.mouse.primaryDown = false;
      currentState.mouse.secondaryJustPressed = false;
    }
  });

  window.addEventListener("blur", () => {
    clearMouseButtons();
  });

  window.addEventListener("keydown", (event) => {
    const lowerKey = event.key.toLowerCase();
    const code = event.code;

    if ((event.ctrlKey || event.metaKey) && lowerKey === "s") {
      event.preventDefault();
      saveRuntimeOverride(data, currentState);
      return;
    }

    if ((event.ctrlKey || event.metaKey) && code === "KeyM") {
      event.preventDefault();
      if (event.repeat) {
        return;
      }
      consumeShortcutState(currentState, code);
      openLevelEditor(data, currentState);
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.repeat && ["BracketLeft", "KeyP", "KeyL", "KeyB", "KeyM", "KeyT", "F5"].includes(code)) {
      event.preventDefault();
      return;
    }

    if (code === "BracketLeft") {
      event.preventDefault();
      consumeShortcutState(currentState, code);
      setDevControlsOpen(currentDom, currentState, !currentState.devControlsOpen);
      return;
    }

    if (currentState.scene === SCENES.TITLE && ["Enter", "NumpadEnter", "KeyC", "KeyZ"].includes(code)) {
      event.preventDefault();
      consumeShortcutState(currentState, code);
      activateTitleMenuSelection(currentState, data);
      return;
    }

    if (code === "KeyP") {
      event.preventDefault();
      consumeShortcutState(currentState, code);
      jumpToExpedition(currentState, data);
      return;
    }

    if (code === "KeyL" && isLiveEditAvailable(currentState, data)) {
      event.preventDefault();
      consumeShortcutState(currentState, code);
      toggleLiveEdit(currentState);
      syncLiveEditButton(currentDom, currentState, data);
      return;
    }

    if (isTestDebugToggleKey(event)) {
      event.preventDefault();
      if (event.repeat) {
        return;
      }
      consumeShortcutState(currentState, code);
      setTestDebugPanelOpen(currentDom, currentState, !currentState.testDebug?.active);
      return;
    }

    if (code === "KeyB") {
      event.preventDefault();
      consumeShortcutState(currentState, code);
      currentState.debug.active = !currentState.debug.active;
      syncDebugButton(currentDom, currentState);
      return;
    }

    if (code === "KeyT") {
      event.preventDefault();
      consumeShortcutState(currentState, code);
      const nextOpen = currentDom.movementTuningPanel.hidden;
      if (nextOpen) {
        setTestDebugPanelOpen(currentDom, currentState, false);
      }
      setMovementTuningPanelOpen(currentDom, nextOpen);
      return;
    }

    if (code === "F5") {
      event.preventDefault();
      consumeShortcutState(currentState, code);
      setupVaultEscapeDebug(currentDom, currentState, data);
    }
  });
}

function syncAimPointerLock(currentDom, currentState) {
  if (
    document.pointerLockElement === currentDom.canvas &&
    (
      currentState.scene !== SCENES.EXPEDITION ||
      currentState.liveEdit.active ||
      !currentState.mouse?.secondaryDown
    ) &&
    document.exitPointerLock
  ) {
    document.exitPointerLock();
  }
}

function getCrowTuningConfig(field) {
  return CROW_TUNING_FIELDS.find((entry) => entry.key === field) ?? null;
}

function updateCrowCollisionInsets(crow) {
  crow.solidInsetX = Math.max(0, Math.round(crow.width * 0.11));
  crow.solidInsetY = Math.max(0, Math.round(crow.height * 0.15));
  crow.damageInsetX = Math.max(0, Math.round(crow.width * 0.07));
  crow.damageInsetY = Math.max(0, Math.round(crow.height * 0.11));
}

function applyCrowFieldValue(data, field, value) {
  const config = getCrowTuningConfig(field);
  if (!config || !Array.isArray(data.hostileDrones)) {
    return null;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return null;
  }

  const stepText = String(config.step);
  const isIntegerStep = !stepText.includes(".");
  const clamped = Math.max(config.min, Math.min(config.max, numeric));
  const next = isIntegerStep ? Math.round(clamped) : Number(clamped.toFixed(stepText.split(".")[1]?.length ?? 0));

  data.hostileDrones
    .filter((crow) => crow.visualKind === "crow")
    .forEach((crow) => {
      crow[field] = next;
      if (field === "width" || field === "height") {
        updateCrowCollisionInsets(crow);
      }
    });

  return next;
}

function syncCrowTuningToRun(currentState, data) {
  const runCrows = currentState.run?.hostileDrones;
  if (!Array.isArray(runCrows) || !Array.isArray(data.hostileDrones)) {
    return;
  }

  for (const source of data.hostileDrones) {
    const target = runCrows.find((crow) => crow.id === source.id);
    if (!target) {
      continue;
    }

    const centerX = target.x + target.width * 0.5;
    const centerY = target.y + target.height * 0.5;
    CROW_TUNING_FIELDS.forEach(({ key }) => {
      target[key] = source[key];
    });
    target.solidInsetX = source.solidInsetX;
    target.solidInsetY = source.solidInsetY;
    target.backCatchPaddingX = source.backCatchPaddingX;
    target.backCatchForgivenessY = source.backCatchForgivenessY;
    target.damageInsetX = source.damageInsetX;
    target.damageInsetY = source.damageInsetY;
    target.x = centerX - target.width * 0.5;
    target.y = centerY - target.height * 0.5;
    target.attackCooldown = Math.min(target.attackCooldown ?? 0, target.fireCooldown ?? target.attackCooldown ?? 0);
  }
}

function frame(now) {
  const dt = Math.min(0.033, (now - lastFrame) / 1000);
  lastFrame = now;
  state.debugFrame += 1;
  state.debugLastNow = now;
  state.debugLastDt = dt;

  try {
    updateGame(state, runtimeData, dt);
    syncAimPointerLock(dom, state);
    syncLiveEditButton(dom, state, runtimeData);
    syncDebugButton(dom, state);
    syncTestDebugPanel(dom, state);
    syncMovementTuningButton(dom);
    syncBrowserControls(dom, state);
    renderGame(dom, state, runtimeData);
    updateFaceOffDebugPanel(state, now);
  } catch (error) {
    console.error(error);
    updateFaceOffDebugPanel(state, now, error);
  }
  requestAnimationFrame(frame);
}

bindUi(dom, state, runtimeData);
syncLiveEditButton(dom, state, runtimeData);
syncDebugButton(dom, state);
syncTestDebugPanel(dom, state);
syncMovementTuningButton(dom);
syncBrowserControls(dom, state);
window.addEventListener("beforeunload", () => {
  saveCurrentGame(state, runtimeData);
});
renderGame(dom, state, runtimeData);
updateFaceOffDebugPanel(state, performance.now());
requestAnimationFrame(frame);

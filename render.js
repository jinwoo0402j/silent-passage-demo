import {
  MOVEMENT_STATES,
  SCENES,
  SHELTER_UPGRADES,
  computeArmWeaponStats,
  ensureWeaponLoadoutState,
  getShelterUpgradeCost,
  getShelterUpgradeLevel,
  hasUnlocked,
} from "./state.js?v=20260702-down-dash-sprint-v3";
import { getShelterSubtitleCharsPerSecond } from "./game-options.js?v=20260619-text-speed-v1";
import { clamp, formatOutcome, lerp } from "./utils.js";

const imageCache = new Map();
const shelterCinematicVisualStates = new WeakMap();
let spriteTintCanvas = null;
let spriteTintContext = null;
let nightOverlayCanvas = null;
let nightOverlayContext = null;
const SCREEN_WIDTH = 1280;
const SCREEN_HEIGHT = 720;
const SHELTER_CG_CROSSFADE_SECONDS = 0.36;
const MAP_EXPLORE_CELL_SIZE = 320;
const NIGHT_TRANSITION_SECONDS = 1.4;
const INVENTORY_BODY_PORTRAIT_SRC = "./assets/ui/body-status-operator-v1.png?v=20260526-sfx-v1";
const TITLE_MENU_OPTIONS = [
  { id: "new", label: "처음부터", detail: "새 런 준비" },
  { id: "continue", label: "이어하기", detail: "저장된 런 복귀" },
];
const SHELTER_HUB_MENU = [
  { id: "parts", label: "파츠 접합", icon: "parts" },
  { id: "drone", label: "드론 관리", icon: "drone" },
  { id: "records", label: "기록 확인", icon: "log" },
  { id: "rest", label: "휴식", icon: "rest" },
  { id: "exit", label: "출격", icon: "exit" },
];
const SHELTER_REST_MENU = [
  { id: "photo", label: "CG 촬영", icon: "photo", detail: "피난처 배경과 Type-07A를 CG 일러스트로 저장한다." },
  { id: "records", label: "CG 기록", icon: "log", detail: "저장한 CG와 잔몽 기록을 확인한다." },
  { id: "background", label: "배경 감상", icon: "background", detail: "해금된 피난처 배경을 크게 본다." },
  { id: "rest", label: "휴식 완료", icon: "rest", detail: "체력, 정신력, 배터리와 탄약이 회복됐다." },
  { id: "exit", label: "밖으로 나가기", icon: "exit", detail: "피난처 밖으로 돌아가 탐사를 이어간다." },
];
const SHELTER_HUB_UPGRADE_MENU = [
  { id: "upgrade", label: "업그레이드", icon: "parts", detail: "파츠와 보급을 정비한다." },
  { id: "exit", label: "출격", icon: "exit", detail: "피난처 밖으로 나가 원정을 시작한다." },
];
const SHELTER_REST_TALK_ITEM = {
  id: "talk",
  label: "대화",
  icon: "log",
  detail: "쉘터의 상대와 짧게 이야기를 나눈다.",
};

function getShelterRestMenuItems() {
  return [SHELTER_REST_TALK_ITEM, ...SHELTER_REST_MENU];
}

function getShelterHomeMenuItems() {
  return [SHELTER_REST_TALK_ITEM, ...SHELTER_HUB_UPGRADE_MENU];
}

const LOW_PERFORMANCE_MODE = typeof window !== "undefined"
  && (
    window.__SILENT_PASSAGE_PERF === "lite" ||
    new URLSearchParams(window.location.search).get("perf") === "lite"
  );
const BACKGROUND_TILE_COLOR = "#70746f";
const SHADOW_TILE_COLOR = "#24313a";
const LEGACY_TILE_COLORS = new Set(["#4f6f7d", "#284157", "#34383a"]);
const LOOT_RARITY_META = {
  common: { label: "COMMON", color: "#dce7ec", glow: "rgba(220, 231, 236, 0.16)" },
  uncommon: { label: "UNCOMMON", color: "#8ef0c2", glow: "rgba(142, 240, 194, 0.2)" },
  rare: { label: "RARE", color: "#87e1ff", glow: "rgba(135, 225, 255, 0.28)" },
  epic: { label: "EPIC", color: "#b79cff", glow: "rgba(183, 156, 255, 0.3)" },
  relic: { label: "RELIC", color: "#f6e98a", glow: "rgba(246, 233, 138, 0.34)" },
};

function isMovementLab(data) {
  return data.world.mode === "movementLab";
}

function isShelterRouteExit(routeExit, data) {
  const shelterLevelId = data.shelter?.levelId || "shelter-hub-01";
  return routeExit?.kind === "shelter"
    || routeExit?.type === "shelter"
    || routeExit?.toLevelId === shelterLevelId;
}

function getRunTimePhaseLabel(run) {
  if (run?.timePhase === "night") {
    return "밤";
  }
  if (run?.timePhase === "dusk") {
    return "황혼";
  }
  return "낮";
}

function isShelterPortalOpen(run) {
  if (!run) {
    return true;
  }
  return run.timePhase === "night"
    && !(Number.isFinite(run.shelterExitCooldown) && run.shelterExitCooldown > 0);
}

function getRenderStoryFlags(state) {
  return Array.isArray(state?.meta?.storyFlags) ? state.meta.storyFlags : [];
}

function npcPlacementVisible(state, placement) {
  const flags = getRenderStoryFlags(state);
  const showWhen = placement?.showWhen && typeof placement.showWhen === "object" ? placement.showWhen : {};
  const required = Array.isArray(showWhen.requiredStoryFlags) ? showWhen.requiredStoryFlags : [];
  const missing = Array.isArray(showWhen.missingStoryFlags) ? showWhen.missingStoryFlags : [];
  return required.every((flag) => flags.includes(flag))
    && missing.every((flag) => !flags.includes(flag));
}

function getActiveNpcPlacementsForRender(state, data) {
  const levelId = data?.currentLevelId || state?.run?.currentLevelId || data?.levelId || "";
  return Array.isArray(data?.npcPlacements)
    ? data.npcPlacements.filter((placement) => (
      placement
      && placement.levelId === levelId
      && npcPlacementVisible(state, placement)
    ))
    : [];
}

function getNpcProfileForRender(data, placement) {
  return data?.npcProfiles?.[placement?.npcId] || {
    name: placement?.npcId || "NPC",
    role: "",
    visual: { color: "#d7e7dc", accentColor: "#93eaff" },
  };
}

function getDuskProgress(run, data) {
  if (!run || run.timePhase === "day") {
    return 0;
  }
  if (run.timePhase === "night") {
    return 1;
  }
  const duskAt = Number.isFinite(data?.world?.duskAt) ? data.world.duskAt : 90;
  const nightAt = Number.isFinite(data?.world?.nightAt) ? data.world.nightAt : 150;
  return clamp(((run.time ?? duskAt) - duskAt) / Math.max(1, nightAt - duskAt), 0, 1);
}

function getBodyPartRatio(run, key) {
  const part = run?.playerBody?.[key];
  if (!part) {
    return 1;
  }
  return clamp(Number(part.hp ?? part.maxHp ?? 100) / Math.max(1, Number(part.maxHp ?? 100)), 0, 1);
}

function getHeadVisionPenalty(run) {
  const ratio = getBodyPartRatio(run, "head");
  if (ratio <= 0) {
    return 0.38;
  }
  if (ratio <= 0.4) {
    return 0.24;
  }
  if (ratio <= 0.7) {
    return 0.12;
  }
  return 0;
}

function getVisionPressure(run, data) {
  const headPenalty = getHeadVisionPenalty(run);
  const basePressure = (() => {
    if (!run || run.timePhase === "day") {
      return 0;
    }
    if (run.timePhase === "night") {
      return 1;
    }
    return 0.35 + getDuskProgress(run, data) * 0.45;
  })();
  return clamp(basePressure + headPenalty, 0, 1.35);
}

function getTimeVisionPressure(run, data) {
  if (!run || run.timePhase === "day") {
    return 0;
  }
  if (run.timePhase === "night") {
    return 1;
  }
  return 0.35 + getDuskProgress(run, data) * 0.45;
}

function getNightPostProcessStrength(run, data) {
  return Math.max(getTimeVisionPressure(run, data), getHeadVisionPenalty(run));
}

function getWeaponKickCameraOffset(run) {
  const kick = run?.weaponKick;
  if (!kick || !Number.isFinite(kick.timer) || !Number.isFinite(kick.duration) || kick.duration <= 0) {
    return { x: 0, y: 0 };
  }
  const progress = clamp(kick.timer / kick.duration, 0, 1);
  if (progress <= 0) {
    return { x: 0, y: 0 };
  }
  const falloff = progress * progress;
  const seed = Number(kick.seed || 0);
  const intensity = Number(kick.intensity || 0);
  const wobblePhase = (1 - progress) * 17 + seed;
  const wobbleX = Math.sin(wobblePhase * Math.PI * 2) * intensity * 0.28;
  const wobbleY = Math.cos((wobblePhase + 0.37) * Math.PI * 2) * intensity * 0.22;
  return {
    x: ((kick.dirX || 0) * intensity + wobbleX) * falloff,
    y: ((kick.dirY || 0) * intensity * 0.64 + wobbleY) * falloff,
  };
}

function formatRunClock(seconds = 0) {
  const safeSeconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function getRunTimePressureInfo(run, data) {
  const duskAt = Number.isFinite(data?.world?.duskAt) ? data.world.duskAt : 90;
  const nightAt = Number.isFinite(data?.world?.nightAt) ? data.world.nightAt : 150;
  const time = Math.max(0, Number(run?.time ?? 0));
  if (run?.timePhase === "night") {
    return {
      label: "야간",
      remaining: 0,
      progress: 1,
      urgent: true,
    };
  }
  if (run?.timePhase === "dusk") {
    return {
      label: `밤까지 ${Math.max(0, Math.ceil(nightAt - time))}s`,
      remaining: Math.max(0, nightAt - time),
      progress: clamp((time - duskAt) / Math.max(1, nightAt - duskAt), 0, 1),
      urgent: true,
    };
  }
  return {
    label: `황혼까지 ${Math.max(0, Math.ceil(duskAt - time))}s`,
    remaining: Math.max(0, duskAt - time),
    progress: clamp(time / Math.max(1, duskAt), 0, 1),
    urgent: false,
  };
}

function getFlashlightDirection(run) {
  const aim = run?.recoilAim;
  if (aim && (aim.aiming || aim.active) && (Math.abs(aim.shotDirX || 0) > 0.001 || Math.abs(aim.shotDirY || 0) > 0.001)) {
    const length = Math.hypot(aim.shotDirX || 0, aim.shotDirY || 0) || 1;
    return {
      x: (aim.shotDirX || 0) / length,
      y: (aim.shotDirY || 0) / length,
    };
  }
  return {
    x: Math.sign(run?.player?.facing || 1) || 1,
    y: -0.04,
  };
}

function ensureNightOverlayCanvas() {
  if (typeof document === "undefined") {
    return null;
  }
  if (!nightOverlayCanvas) {
    nightOverlayCanvas = document.createElement("canvas");
    nightOverlayContext = nightOverlayCanvas.getContext("2d");
  }
  if (!nightOverlayContext) {
    return null;
  }
  if (nightOverlayCanvas.width !== SCREEN_WIDTH || nightOverlayCanvas.height !== SCREEN_HEIGHT) {
    nightOverlayCanvas.width = SCREEN_WIDTH;
    nightOverlayCanvas.height = SCREEN_HEIGHT;
  }
  return {
    canvas: nightOverlayCanvas,
    ctx: nightOverlayContext,
  };
}

function isEntityDisabled(entity) {
  return !entity || entity.disabled || entity.state === "disabled" || entity.dead;
}

function getCameraZoom(data) {
  return clamp(data.world?.camera?.zoom ?? 1, 0.5, 2.5);
}

function getRunCameraZoom(run, data) {
  return clamp(run?.cameraZoom ?? getCameraZoom(data), 0.35, 2.5);
}

function getUiTheme(data) {
  return {
    themeId: data.ui?.themeId || "default",
    accent: data.ui?.accent || "#e7f47e",
    accentSecondary: data.ui?.accentSecondary || "#93eaff",
    textMain: "#f5f8fb",
    textDim: "rgba(239, 245, 251, 0.74)",
    textMute: "rgba(239, 245, 251, 0.48)",
    panel: "rgba(8, 12, 18, 0.48)",
    panelStrong: "rgba(4, 10, 16, 0.74)",
    panelSoft: "rgba(14, 22, 30, 0.32)",
    line: "rgba(255, 255, 255, 0.14)",
    lineStrong: "rgba(255, 255, 255, 0.26)",
    skyTop: "#dbe7f1",
    skyMid: "#96a8bb",
    skyLow: "#354756",
    groundDark: "#24333d",
    groundMid: "#43545c",
    groundLight: "#74827c",
    shadow: "rgba(0, 0, 0, 0.34)",
  };
}

function getImageAsset(src) {
  if (!src) {
    return null;
  }
  if (!imageCache.has(src)) {
    const image = new Image();
    image.src = src;
    imageCache.set(src, image);
  }
  return imageCache.get(src);
}

function getSpriteTintSurface(width, height) {
  if (typeof document === "undefined") {
    return null;
  }
  if (!spriteTintCanvas) {
    spriteTintCanvas = document.createElement("canvas");
    spriteTintContext = spriteTintCanvas.getContext("2d");
  }
  if (!spriteTintContext) {
    return null;
  }
  if (spriteTintCanvas.width !== width || spriteTintCanvas.height !== height) {
    spriteTintCanvas.width = width;
    spriteTintCanvas.height = height;
  }
  spriteTintContext.setTransform(1, 0, 0, 1, 0, 0);
  spriteTintContext.globalAlpha = 1;
  spriteTintContext.globalCompositeOperation = "source-over";
  spriteTintContext.filter = "none";
  spriteTintContext.shadowBlur = 0;
  spriteTintContext.clearRect(0, 0, width, height);
  return {
    canvas: spriteTintCanvas,
    context: spriteTintContext,
  };
}

function drawSpriteTint(ctx, frame, fillTint) {
  const sourceWidth = Number.isFinite(frame.sourceWidth) ? frame.sourceWidth : frame.image.naturalWidth;
  const sourceHeight = Number.isFinite(frame.sourceHeight) ? frame.sourceHeight : frame.image.naturalHeight;
  const sourceX = Number.isFinite(frame.sourceWidth) ? (frame.sourceX ?? 0) : 0;
  const sourceY = Number.isFinite(frame.sourceHeight) ? (frame.sourceY ?? 0) : 0;
  const tintWidth = Math.max(1, Math.ceil(sourceWidth));
  const tintHeight = Math.max(1, Math.ceil(sourceHeight));
  const surface = getSpriteTintSurface(tintWidth, tintHeight);
  if (!surface) {
    return;
  }

  const tintCtx = surface.context;
  tintCtx.drawImage(
    frame.image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    tintWidth,
    tintHeight
  );
  tintCtx.globalCompositeOperation = "source-atop";
  tintCtx.fillStyle = fillTint;
  tintCtx.fillRect(0, 0, tintWidth, tintHeight);
  tintCtx.globalCompositeOperation = "source-over";

  ctx.drawImage(
    surface.canvas,
    0,
    0,
    tintWidth,
    tintHeight,
    -frame.drawWidth * frame.anchorX,
    -frame.drawHeight * frame.footAnchorY,
    frame.drawWidth,
    frame.drawHeight
  );
}

function beveledPath(ctx, x, y, width, height, cut = 18) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + width - cut, y);
  ctx.lineTo(x + width, y + cut);
  ctx.lineTo(x + width, y + height - cut);
  ctx.lineTo(x + width - cut, y + height);
  ctx.lineTo(x + cut, y + height);
  ctx.lineTo(x, y + height - cut);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

function drawBeveledPanel(ctx, theme, x, y, width, height, options = {}) {
  const {
    cut = 18,
    fill = theme.panel,
    stroke = theme.line,
    glow = false,
    innerLines = true,
  } = options;

  ctx.save();
  beveledPath(ctx, x, y, width, height, cut);
  ctx.fillStyle = fill;
  ctx.fill();

  if (glow) {
    ctx.shadowColor = theme.accentSecondary;
    ctx.shadowBlur = 22;
    ctx.strokeStyle = "rgba(147, 234, 255, 0.22)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  beveledPath(ctx, x, y, width, height, cut);
  ctx.stroke();

  if (innerLines) {
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + cut + 18, y + 14);
    ctx.lineTo(x + width - cut - 48, y + 14);
    ctx.lineTo(x + width - 18, y + 44);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 16, y + height - 18);
    ctx.lineTo(x + 84, y + height - 18);
    ctx.moveTo(x + width - 132, y + height - 18);
    ctx.lineTo(x + width - 42, y + height - 18);
    ctx.stroke();
  }

  ctx.restore();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, color = "#f4efe2", font = ctx.font) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = font;
  let lineIndex = 0;

  String(text || "").split("\n").forEach((paragraph) => {
    const words = paragraph.split(" ");
    let line = "";
    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        ctx.fillText(line, x, y + lineIndex * lineHeight);
        line = word;
        lineIndex += 1;
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, x, y + lineIndex * lineHeight);
      lineIndex += 1;
    }
  });

  ctx.restore();
}

function drawStandingArt(ctx, data, key, x, y, width, height, alpha = 1) {
  const src = data.art?.[key]?.src;
  const image = getImageAsset(src);
  if (!image || !image.complete || !image.naturalWidth) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, x, y, width, height);
  ctx.restore();
}

function drawImageCover(ctx, image, x, y, width, height, alpha = 1) {
  if (!image || !image.complete || !image.naturalWidth || !image.naturalHeight) {
    return false;
  }

  const imageAspect = image.naturalWidth / image.naturalHeight;
  const frameAspect = width / height;
  let sx = 0;
  let sy = 0;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;

  if (imageAspect > frameAspect) {
    sw = image.naturalHeight * frameAspect;
    sx = (image.naturalWidth - sw) / 2;
  } else {
    sh = image.naturalWidth / frameAspect;
    sy = (image.naturalHeight - sh) / 2;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
  ctx.restore();
  return true;
}

function drawImageCoverPan(ctx, image, x, y, width, height, panX = 0, panY = 0, zoom = 1, alpha = 1) {
  if (!image || !image.complete || !image.naturalWidth || !image.naturalHeight) {
    return false;
  }

  const imageAspect = image.naturalWidth / image.naturalHeight;
  const frameAspect = width / height;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;

  if (imageAspect > frameAspect) {
    sw = image.naturalHeight * frameAspect;
  } else {
    sh = image.naturalWidth / frameAspect;
  }

  const photoZoom = clamp(zoom, 1, 1.35);
  sw = Math.max(1, Math.min(image.naturalWidth, sw / photoZoom));
  sh = Math.max(1, Math.min(image.naturalHeight, sh / photoZoom));

  const maxShiftX = Math.max(0, (image.naturalWidth - sw) * 0.5);
  const maxShiftY = Math.max(0, (image.naturalHeight - sh) * 0.5);
  const sx = clamp((image.naturalWidth - sw) * 0.5 + clamp(panX, -1, 1) * maxShiftX * 0.7, 0, image.naturalWidth - sw);
  const sy = clamp((image.naturalHeight - sh) * 0.5 + clamp(panY, -1, 1) * maxShiftY * 0.7, 0, image.naturalHeight - sh);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
  ctx.restore();
  return true;
}

function drawArtPanel(ctx, theme, data, key, x, y, width, height, options = {}) {
  const {
    cut = 18,
    fill = "rgba(7, 12, 18, 0.42)",
    stroke = "rgba(255,255,255,0.16)",
    glow = true,
    alpha = 1,
    overlay = "rgba(6, 10, 16, 0.12)",
  } = options;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut,
    fill,
    stroke,
    glow,
    innerLines: false,
  });

  const src = data.art?.[key]?.src;
  const image = getImageAsset(src);
  if (!image || !image.complete || !image.naturalWidth) {
    return false;
  }

  ctx.save();
  beveledPath(ctx, x + 3, y + 3, width - 6, height - 6, cut);
  ctx.clip();
  drawImageCover(ctx, image, x, y, width, height, alpha);
  if (overlay) {
    ctx.fillStyle = overlay;
    ctx.fillRect(x, y, width, height);
  }
  ctx.restore();
  return true;
}

function drawFullscreenOverlayArt(ctx, data, key, alpha = 1) {
  const src = data.art?.[key]?.src;
  const image = getImageAsset(src);
  if (!image || !image.complete || !image.naturalWidth) {
    return false;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(image, 0, 0, 1280, 720);
  ctx.restore();
  return true;
}

function drawPortraitAsset(ctx, data, centerX, centerY, radius) {
  const assetKey = data.ui?.portraitAssetKey;
  const src = data.art?.[assetKey]?.src;
  const crop = data.ui?.portraitCrop;
  const image = getImageAsset(src);

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.clip();

  const portraitGradient = ctx.createLinearGradient(centerX, centerY - radius, centerX, centerY + radius);
  portraitGradient.addColorStop(0, "rgba(210, 229, 243, 0.94)");
  portraitGradient.addColorStop(1, "rgba(48, 72, 92, 0.94)");
  ctx.fillStyle = portraitGradient;
  ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);

  if (image && image.complete && image.naturalWidth && crop) {
    ctx.drawImage(
      image,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      centerX - radius,
      centerY - radius,
      radius * 2,
      radius * 2
    );
  }

  ctx.restore();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(147, 234, 255, 0.72)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius + 6, -1.2, 1.5);
  ctx.stroke();
}

function drawCharacterBackdrop(ctx, theme, x, y, width, height) {
  const left = x - 26;
  const top = y + 18;
  const right = x + width + 22;
  const bottom = y + height - 12;

  ctx.save();

  const glow = ctx.createRadialGradient(
    x + width * 0.55,
    y + height * 0.36,
    28,
    x + width * 0.55,
    y + height * 0.36,
    width * 0.62
  );
  glow.addColorStop(0, "rgba(147, 234, 255, 0.18)");
  glow.addColorStop(0.48, "rgba(147, 234, 255, 0.08)");
  glow.addColorStop(1, "rgba(147, 234, 255, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x + width * 0.55, y + height * 0.36, width * 0.64, 0, Math.PI * 2);
  ctx.fill();

  drawBeveledPanel(ctx, theme, left, top, right - left, bottom - top, {
    cut: 24,
    fill: "rgba(8, 14, 22, 0.22)",
    stroke: "rgba(147, 234, 255, 0.38)",
    glow: true,
  });

  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left + 42, top + 16);
  ctx.lineTo(right - 88, top + 16);
  ctx.lineTo(right - 20, top + 84);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(left + 16, bottom - 66);
  ctx.lineTo(left + 16, top + 92);
  ctx.lineTo(left + 70, top + 38);
  ctx.stroke();

  ctx.strokeStyle = "rgba(147, 234, 255, 0.6)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(right - 126, top + 26);
  ctx.lineTo(right - 82, top + 26);
  ctx.moveTo(right - 70, top + 26);
  ctx.lineTo(right - 46, top + 26);
  ctx.moveTo(left + 52, bottom - 28);
  ctx.lineTo(left + 92, bottom - 28);
  ctx.stroke();

  ctx.restore();
}

function sceneLabel(scene) {
  if (scene === SCENES.TITLE) {
    return "타이틀";
  }
  if (scene === SCENES.SHELTER) {
    return "피난처";
  }
  if (scene === SCENES.EXPEDITION) {
    return "탐사";
  }
  if (scene === SCENES.RESULTS) {
    return "결과";
  }
  return "실패";
}

function objectiveLines(state) {
  if (state.scene === SCENES.TITLE) {
    if (isMovementLab(state.data)) {
      return [
        "실험실 입장",
        "몸 감각 점검",
      ];
    }
    return [
      "피난처 연결",
      "규칙 확인",
    ];
  }

  if (state.scene === SCENES.SHELTER) {
    if (isMovementLab(state.data)) {
      return [
        "출격",
        "지형 점검",
        "오른쪽 출구",
      ];
    }
    return [
      "출격",
      "규칙 확인",
      "귀환",
    ];
  }

  if (state.scene === SCENES.EXPEDITION && state.run) {
    if (isMovementLab(state.data)) {
      return state.data.world.labObjectives;
    }

    const run = state.run;
    const lines = [];
    if (!run.inventory.badge) {
      lines.push("Recover the transit badge from the western locker.");
    }
    if (!run.encounters.guard.outcome) {
      lines.push("Release the warden by presenting the badge and holding still, or harvest it.");
    }
    if (!run.encounters.ritualist.outcome) {
      lines.push("Read the ritual order and align the pedestals, or harvest the ritualist.");
    }
    lines.push("Extract before the yard turns fully hostile.");
    return lines;
  }

  if (state.scene === SCENES.RESULTS) {
    return isMovementLab(state.data)
      ? [
        "감각 점검",
        "다시 출격",
      ]
      : [
        "결과 확인",
        "피난처 복귀",
      ];
  }

  return [
    "런 무효",
    "피난처 복귀",
  ];
}

function drawBackdropBase(ctx, theme) {
  const sky = ctx.createLinearGradient(0, 0, 0, 720);
  sky.addColorStop(0, theme.skyTop);
  sky.addColorStop(0.38, "#9fb2c5");
  sky.addColorStop(0.72, theme.skyMid);
  sky.addColorStop(1, theme.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 720);

  const bloom = ctx.createRadialGradient(830, 182, 40, 830, 182, 420);
  bloom.addColorStop(0, "rgba(255,255,255,0.76)");
  bloom.addColorStop(0.35, "rgba(233, 242, 248, 0.22)");
  bloom.addColorStop(1, "rgba(233, 242, 248, 0)");
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, 1280, 720);
}

function drawSkyArches(ctx, theme, pulse, offset = 0) {
  const arches = [
    { x: 94 - offset * 0.06, y: 408, radius: 316, thickness: 76, alpha: 0.14 },
    { x: 412 - offset * 0.14, y: 372, radius: 258, thickness: 58, alpha: 0.16 },
    { x: 892 - offset * 0.22, y: 324, radius: 318, thickness: 82, alpha: 0.18 },
    { x: 1172 - offset * 0.3, y: 306, radius: 218, thickness: 64, alpha: 0.18 },
  ];

  arches.forEach((arch, index) => {
    ctx.strokeStyle = `rgba(41, 57, 72, ${arch.alpha})`;
    ctx.lineWidth = arch.thickness;
    ctx.beginPath();
    ctx.arc(arch.x, arch.y, arch.radius, 3.85, 6.2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255,255,255,${0.06 + index * 0.02})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(arch.x + 10, arch.y - 4, arch.radius + arch.thickness * 0.18, 4.02, 6.08);
    ctx.stroke();
  });

  ctx.strokeStyle = "rgba(17, 27, 38, 0.28)";
  ctx.lineWidth = 4;
  for (let index = 0; index < 12; index += 1) {
    const x = 180 + index * 88 - offset * (0.08 + index * 0.004);
    const height = 120 + (index % 4) * 34;
    ctx.beginPath();
    ctx.moveTo(x, 430 - height * 0.42);
    ctx.lineTo(x - 24, 610);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  for (let index = 0; index < 8; index += 1) {
    const x = 520 + index * 76 - offset * 0.18;
    ctx.beginPath();
    ctx.moveTo(x, 76 + Math.sin(pulse * 0.4 + index) * 10);
    ctx.lineTo(x + 48, 146 + Math.cos(pulse * 0.2 + index) * 12);
    ctx.stroke();
  }
}

function drawFogBands(ctx) {
  const mist = ctx.createLinearGradient(0, 300, 0, 620);
  mist.addColorStop(0, "rgba(244,248,252,0)");
  mist.addColorStop(0.22, "rgba(232,239,244,0.24)");
  mist.addColorStop(0.6, "rgba(214,224,232,0.16)");
  mist.addColorStop(1, "rgba(214,224,232,0)");
  ctx.fillStyle = mist;
  ctx.fillRect(0, 250, 1280, 380);

  const lowFog = ctx.createLinearGradient(0, 470, 0, 720);
  lowFog.addColorStop(0, "rgba(217,226,232,0)");
  lowFog.addColorStop(0.36, "rgba(217,226,232,0.16)");
  lowFog.addColorStop(1, "rgba(35,46,56,0.56)");
  ctx.fillStyle = lowFog;
  ctx.fillRect(0, 460, 1280, 260);
}

function drawBirdFlocks(ctx, pulse, offset = 0) {
  ctx.strokeStyle = "rgba(46, 63, 82, 0.28)";
  ctx.lineWidth = 1.2;
  for (let index = 0; index < 28; index += 1) {
    const x = 320 + index * 18 - offset * 0.12 + Math.sin(pulse * 0.3 + index) * 4;
    const y = 130 + (index % 5) * 14 + Math.cos(pulse * 0.4 + index) * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 5, y - 3);
    ctx.lineTo(x + 10, y);
    ctx.stroke();
  }
}

function drawScreenGroundWash(ctx) {
  const wash = ctx.createLinearGradient(0, 468, 0, 720);
  wash.addColorStop(0, "rgba(36, 51, 61, 0)");
  wash.addColorStop(0.4, "rgba(40, 54, 61, 0.32)");
  wash.addColorStop(1, "rgba(17, 27, 33, 0.82)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 456, 1280, 264);

  ctx.fillStyle = "rgba(138, 163, 112, 0.32)";
  ctx.beginPath();
  ctx.moveTo(0, 690);
  ctx.quadraticCurveTo(280, 592, 640, 640);
  ctx.quadraticCurveTo(980, 602, 1280, 664);
  ctx.lineTo(1280, 720);
  ctx.lineTo(0, 720);
  ctx.closePath();
  ctx.fill();
}

function drawScenicBackdrop(ctx, theme, pulse, offset = 0) {
  drawBackdropBase(ctx, theme);
  drawSkyArches(ctx, theme, pulse, offset);
  drawBirdFlocks(ctx, pulse, offset);
  drawFogBands(ctx);
  drawScreenGroundWash(ctx);
}

function drawTitleScene(ctx, state, data) {
  const theme = getUiTheme(data);
  drawScenicBackdrop(ctx, theme, state.pulse, 0);

  drawBeveledPanel(ctx, theme, 58, 42, 526, 300, {
    fill: "rgba(7, 13, 20, 0.54)",
    stroke: "rgba(255,255,255,0.16)",
    glow: true,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText("이동 실험실", 88, 82);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 60px 'Trebuchet MS', sans-serif";
  ctx.fillText(data.title.name, 86, 152);

  ctx.fillStyle = theme.textDim;
  ctx.font = "18px 'Segoe UI', sans-serif";
  ctx.fillText(data.title.subtitle, 88, 188);

  wrapText(
    ctx,
    data.title.description,
    88,
    236,
    440,
    30,
    theme.textDim,
    "16px 'Segoe UI', sans-serif"
  );

  ctx.fillStyle = theme.accent;
  ctx.font = "600 16px 'Segoe UI', sans-serif";
  ctx.fillText(isMovementLab(data) ? "C: 입장" : "C: 피난처", 88, 314);

  drawCharacterBackdrop(ctx, theme, 722, 54, 454, 636);
  drawStandingArt(ctx, data, "operatorStanding", 742, 54, 420, 636, 0.98);

  drawBeveledPanel(ctx, theme, 1006, 404, 228, 174, {
    fill: "rgba(10, 18, 24, 0.42)",
    stroke: "rgba(255,255,255,0.18)",
  });
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText("개요", 1032, 434);
  objectiveLines(state).slice(0, 3).forEach((line, index) => {
    ctx.fillStyle = index === 0 ? theme.textMain : theme.textDim;
    ctx.font = "15px 'Segoe UI', sans-serif";
    ctx.fillText(`${index + 1}`, 1032, 468 + index * 34);
    wrapText(ctx, line, 1054, 468 + index * 34, 148, 22, ctx.fillStyle, "15px 'Segoe UI', sans-serif");
  });
}

function drawShelterScene(ctx, state, data) {
  const theme = getUiTheme(data);
  drawScenicBackdrop(ctx, theme, state.pulse * 0.9, 40);

  drawBeveledPanel(ctx, theme, 62, 54, 566, 336, {
    fill: "rgba(7, 12, 18, 0.58)",
    stroke: "rgba(255,255,255,0.18)",
    glow: true,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText("피난처", 92, 92);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 54px 'Trebuchet MS', sans-serif";
  ctx.fillText("Type-07A", 90, 154);

  ctx.fillStyle = theme.textDim;
  ctx.font = "18px 'Segoe UI', sans-serif";
  ctx.fillText(`${data.shelterNpc.name}, ${data.shelterNpc.role}`, 92, 186);

  wrapText(
    ctx,
    data.shelterNpc.dialogue,
    92,
    238,
    470,
    34,
    theme.textDim,
    "18px 'Segoe UI', sans-serif"
  );

  ctx.fillStyle = theme.accent;
  ctx.font = "600 16px 'Segoe UI', sans-serif";
  ctx.fillText("C: 출격", 92, 360);

  drawBeveledPanel(ctx, theme, 92, 418, 404, 164, {
    fill: "rgba(8, 14, 22, 0.42)",
    stroke: "rgba(255,255,255,0.14)",
  });
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText("목표", 120, 448);
  objectiveLines(state).forEach((line, index) => {
    ctx.fillStyle = theme.textDim;
    ctx.font = "15px 'Segoe UI', sans-serif";
    ctx.fillText("•", 120, 484 + index * 34);
    wrapText(ctx, line, 136, 484 + index * 34, 324, 22, theme.textDim, "15px 'Segoe UI', sans-serif");
  });

  drawCharacterBackdrop(ctx, theme, 744, 70, 472, 652);
  drawStandingArt(ctx, data, "operatorStanding", 762, 80, 452, 650, 1);
}

function drawResultsScene(ctx, state, data, isFailure = false) {
  const theme = getUiTheme(data);
  drawScenicBackdrop(ctx, theme, state.pulse * 0.6, 90);

  ctx.fillStyle = "rgba(7, 10, 16, 0.56)";
  ctx.fillRect(0, 0, 1280, 720);

  drawBeveledPanel(ctx, theme, 170, 116, 940, 488, {
    fill: isFailure ? "rgba(33, 16, 18, 0.8)" : "rgba(8, 14, 22, 0.8)",
    stroke: "rgba(255,255,255,0.14)",
    glow: true,
  });

  drawPortraitAsset(ctx, data, 1000, 190, 58);

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText(isFailure ? "리셋" : "결과", 214, 168);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 48px 'Trebuchet MS', sans-serif";
  ctx.fillText(
    isMovementLab(data)
      ? (isFailure ? "실험 리셋" : "실험 종료")
      : (isFailure ? "런 실패" : "귀환 결과"),
    214,
    226
  );

  if (isMovementLab(data)) {
    wrapText(
      ctx,
      isFailure
        ? "실험이 초기화됐다."
        : "이동 감각 점검을 마쳤다.",
      214,
      278,
      620,
      34,
      theme.textDim,
      "18px 'Segoe UI', sans-serif"
    );

    ctx.fillStyle = theme.textMain;
    ctx.font = "18px 'Segoe UI', sans-serif";
    ctx.fillText(
      `구간: ${state.resultSummary?.timePhase === "night" ? "밤" : state.resultSummary?.timePhase === "dusk" ? "황혼" : "낮"}`,
      214,
      402
    );
    ctx.fillText(`자재: ${state.resultSummary?.materials || 0}`, 214, 438);
    ctx.fillText("상태: HUD 점검", 214, 474);
  } else if (isFailure) {
    wrapText(
      ctx,
      state.resultSummary?.reason === "sanity"
        ? "정신이 먼저 무너졌다."
        : "기체가 먼저 무너졌다.",
      214,
      278,
      620,
      34,
      theme.textDim,
      "18px 'Segoe UI', sans-serif"
    );
    ctx.fillStyle = theme.textMain;
    ctx.font = "18px 'Segoe UI', sans-serif";
    ctx.fillText(`손실 자재: ${state.resultSummary?.lostMaterials || 0}`, 214, 400);
  } else {
    const summary = state.resultSummary;
    wrapText(
      ctx,
      summary.nightReached
        ? "밤 이후 귀환."
        : "밤 전 귀환.",
      214,
      278,
      620,
      34,
      theme.textDim,
      "18px 'Segoe UI', sans-serif"
    );

    ctx.fillStyle = theme.textMain;
    ctx.font = "18px 'Segoe UI', sans-serif";
    ctx.fillText(`자재: ${summary.materials}`, 214, 392);
    ctx.fillText(`신뢰: ${summary.trustDelta >= 0 ? `+${summary.trustDelta}` : summary.trustDelta}`, 214, 428);
    ctx.fillText(`감시자: ${formatOutcome(summary.outcomes.guard)}`, 214, 464);
    ctx.fillText(`의식자: ${formatOutcome(summary.outcomes.ritualist)}`, 214, 500);
  }

  ctx.fillStyle = theme.accent;
  ctx.font = "600 16px 'Segoe UI', sans-serif";
  ctx.fillText("C: 복귀", 214, 564);
}

function drawWorldMegastructures(ctx, run) {
  const arches = [
    { x: 320, y: 940, radius: 520, thickness: 78, alpha: 0.18 },
    { x: 1380, y: 910, radius: 560, thickness: 92, alpha: 0.22 },
    { x: 2320, y: 930, radius: 480, thickness: 72, alpha: 0.18 },
    { x: 3240, y: 902, radius: 430, thickness: 60, alpha: 0.16 },
  ];

  arches.forEach((arch) => {
    ctx.strokeStyle = `rgba(31, 43, 57, ${arch.alpha})`;
    ctx.lineWidth = arch.thickness;
    ctx.beginPath();
    ctx.arc(arch.x, arch.y, arch.radius, 3.8, 6.06);
    ctx.stroke();

    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(arch.x + 16, arch.y - 10, arch.radius + arch.thickness * 0.2, 3.98, 6.0);
    ctx.stroke();
  });

  ctx.strokeStyle = "rgba(32, 46, 59, 0.28)";
  ctx.lineWidth = 5;
  for (let index = 0; index < 26; index += 1) {
    const x = 120 + index * 136;
    const height = 160 + (index % 5) * 40;
    ctx.beginPath();
    ctx.moveTo(x + Math.sin(run.time * 0.2 + index) * 6, 520 - height * 0.25);
    ctx.lineTo(x - 32, 960);
    ctx.stroke();
  }
}

function drawPlatformMass(ctx, platform, theme) {
  if (platform.kind === "water") {
    const gradient = ctx.createLinearGradient(platform.x, platform.y, platform.x, platform.y + platform.height);
    gradient.addColorStop(0, "rgba(112, 218, 255, 0.72)");
    gradient.addColorStop(0.46, "rgba(29, 143, 184, 0.76)");
    gradient.addColorStop(1, "rgba(6, 48, 74, 0.9)");
    ctx.fillStyle = gradient;
    ctx.fillRect(platform.x, platform.y, platform.width, platform.height);

    ctx.strokeStyle = "rgba(194, 244, 255, 0.58)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = platform.x - 16; x <= platform.x + platform.width + 18; x += 18) {
      const y = platform.y + 8 + Math.sin((x + platform.y) * 0.04) * 3;
      if (x <= platform.x - 16) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    ctx.fillStyle = "rgba(2, 14, 24, 0.2)";
    ctx.fillRect(platform.x, platform.y + platform.height - 8, platform.width, 8);
    return;
  }

  if (platform.kind === "slope") {
    const gradient = ctx.createLinearGradient(platform.x, platform.y, platform.x, platform.y + platform.height);
    gradient.addColorStop(0, "rgba(212, 230, 236, 0.28)");
    gradient.addColorStop(0.36, "rgba(112, 130, 139, 0.5)");
    gradient.addColorStop(1, "rgba(25, 38, 46, 0.86)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    if (platform.slopeDirection === "up-right") {
      ctx.moveTo(platform.x, platform.y + platform.height);
      ctx.lineTo(platform.x + platform.width, platform.y);
      ctx.lineTo(platform.x + platform.width, platform.y + platform.height);
    } else {
      ctx.moveTo(platform.x, platform.y);
      ctx.lineTo(platform.x + platform.width, platform.y + platform.height);
      ctx.lineTo(platform.x, platform.y + platform.height);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(241, 249, 252, 0.38)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (platform.slopeDirection === "up-right") {
      ctx.moveTo(platform.x, platform.y + platform.height);
      ctx.lineTo(platform.x + platform.width, platform.y);
    } else {
      ctx.moveTo(platform.x, platform.y);
      ctx.lineTo(platform.x + platform.width, platform.y + platform.height);
    }
    ctx.stroke();

    ctx.strokeStyle = "rgba(0, 0, 0, 0.16)";
    ctx.lineWidth = 1;
    for (let offset = 32; offset < platform.width; offset += 42) {
      const x = platform.x + offset;
      const t = offset / Math.max(1, platform.width);
      const y = platform.slopeDirection === "up-right"
        ? platform.y + platform.height * (1 - t)
        : platform.y + platform.height * t;
      ctx.beginPath();
      ctx.moveTo(x, y + 6);
      ctx.lineTo(x, platform.y + platform.height - 4);
      ctx.stroke();
    }
    return;
  }

  if (platform.kind === "damage" || platform.kind === "recallDamage") {
    const isRecallDamage = platform.kind === "recallDamage";
    const gradient = ctx.createLinearGradient(platform.x, platform.y, platform.x, platform.y + platform.height);
    gradient.addColorStop(0, isRecallDamage ? "rgba(94, 190, 255, 0.72)" : "rgba(255, 126, 102, 0.68)");
    gradient.addColorStop(0.38, platform.color || (isRecallDamage ? "#2367a8" : "#8b3446"));
    gradient.addColorStop(1, isRecallDamage ? "rgba(8, 24, 46, 0.92)" : "rgba(34, 12, 18, 0.92)");
    ctx.fillStyle = gradient;
    ctx.fillRect(platform.x, platform.y, platform.width, platform.height);

    ctx.fillStyle = "rgba(255, 226, 126, 0.25)";
    ctx.fillRect(platform.x, platform.y, platform.width, Math.max(3, platform.height * 0.16));

    ctx.strokeStyle = isRecallDamage ? "rgba(94, 190, 255, 0.78)" : "rgba(255, 190, 102, 0.7)";
    ctx.lineWidth = 2;
    ctx.strokeRect(platform.x, platform.y, platform.width, platform.height);

    ctx.strokeStyle = isRecallDamage ? "rgba(147, 234, 255, 0.44)" : "rgba(255, 226, 126, 0.42)";
    ctx.lineWidth = 1.5;
    ctx.save();
    ctx.beginPath();
    ctx.rect(platform.x, platform.y, platform.width, platform.height);
    ctx.clip();
    for (let x = platform.x - platform.height; x < platform.x + platform.width; x += 26) {
      ctx.beginPath();
      ctx.moveTo(x, platform.y + platform.height);
      ctx.lineTo(x + platform.height, platform.y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (platform.kind === "oneWay") {
    const gradient = ctx.createLinearGradient(platform.x, platform.y, platform.x, platform.y + platform.height);
    gradient.addColorStop(0, "rgba(180, 225, 232, 0.46)");
    gradient.addColorStop(0.32, "rgba(91, 126, 138, 0.58)");
    gradient.addColorStop(1, "rgba(24, 38, 45, 0.62)");
    ctx.fillStyle = gradient;
    ctx.fillRect(platform.x, platform.y, platform.width, platform.height);

    ctx.fillStyle = "rgba(225, 252, 255, 0.72)";
    ctx.fillRect(platform.x, platform.y, platform.width, 4);

    ctx.strokeStyle = "rgba(147, 234, 255, 0.38)";
    ctx.lineWidth = 2;
    for (let x = platform.x + 18; x < platform.x + platform.width; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x - 8, platform.y + 10);
      ctx.lineTo(x, platform.y + 17);
      ctx.lineTo(x + 8, platform.y + 10);
      ctx.stroke();
    }
    return;
  }

  const topGradient = ctx.createLinearGradient(platform.x, platform.y, platform.x, platform.y + platform.height);
  topGradient.addColorStop(0, "rgba(212, 230, 236, 0.24)");
  topGradient.addColorStop(0.18, "rgba(112, 130, 139, 0.46)");
  topGradient.addColorStop(1, "rgba(25, 38, 46, 0.86)");
  ctx.fillStyle = topGradient;
  ctx.fillRect(platform.x, platform.y, platform.width, platform.height);

  ctx.fillStyle = "rgba(0,0,0,0.08)";
  ctx.fillRect(platform.x, platform.y + platform.height - 8, platform.width, 8);

  ctx.fillStyle = "rgba(241, 249, 252, 0.34)";
  ctx.fillRect(platform.x, platform.y, platform.width, 3);

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(platform.x, platform.y + 10);
  ctx.lineTo(platform.x + platform.width, platform.y + 10);
  ctx.stroke();

  const patchWidth = Math.max(24, platform.width * 0.22);
  ctx.fillStyle = "rgba(189, 224, 151, 0.34)";
  ctx.beginPath();
  ctx.ellipse(platform.x + patchWidth, platform.y + 8, patchWidth, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  if (platform.width > 140) {
    ctx.beginPath();
    ctx.ellipse(platform.x + platform.width * 0.7, platform.y + 8, patchWidth * 0.7, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTerrain(ctx, data) {
  data.platforms.filter((platform) => platform.kind === "damage" || platform.kind === "recallDamage").forEach((platform) => {
    drawPlatformMass(ctx, platform, getUiTheme(data));
  });

  data.platforms.filter((platform) => platform.kind !== "damage" && platform.kind !== "recallDamage").forEach((platform) => {
    drawPlatformMass(ctx, platform, getUiTheme(data));
  });

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 2;
  for (let index = 0; index < 24; index += 1) {
    const x = 120 + index * 140;
    ctx.beginPath();
    ctx.moveTo(x, 958);
    ctx.lineTo(x + 26, 928 - (index % 4) * 12);
    ctx.stroke();
  }
}

function drawTemporaryBlocks(ctx, run, theme) {
  (run.temporaryBlocks || []).forEach((block) => {
    if (block.destroyed) {
      return;
    }
    const hiddenTimer = block.hiddenTimer ?? 0;
    if (hiddenTimer > 0) {
      return;
    }
    const flash = clamp(Math.max(block.hitFlash ?? 0, block.respawnFlash ?? 0) / 0.22, 0, 1);

    ctx.save();
    if (flash > 0) {
      ctx.shadowColor = theme.accentSecondary;
      ctx.shadowBlur = 18 + flash * 18;
    }

    const gradient = ctx.createLinearGradient(block.x, block.y, block.x, block.y + block.height);
    gradient.addColorStop(0, flash > 0 ? "rgba(147, 234, 255, 0.74)" : "rgba(171, 199, 214, 0.46)");
    gradient.addColorStop(0.42, block.color || "#5f7588");
    gradient.addColorStop(1, "rgba(20, 32, 42, 0.9)");
    ctx.fillStyle = gradient;
    ctx.fillRect(block.x, block.y, block.width, block.height);

    ctx.fillStyle = "rgba(147, 234, 255, 0.16)";
    const slitCount = Math.max(2, Math.floor(block.width / 38));
    for (let index = 0; index < slitCount; index += 1) {
      const x = block.x + 10 + index * (block.width - 20) / Math.max(1, slitCount - 1);
      ctx.fillRect(x - 2, block.y + 8, 4, Math.max(8, block.height - 16));
    }

    ctx.strokeStyle = "rgba(241, 249, 252, 0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(block.x, block.y, block.width, block.height);
    ctx.restore();
  });
}

function isEscapeBarrierActive(run, barrier) {
  const vault = run?.vaultEscape;
  if ((barrier?.trigger || "vaultEscape") === "lockdown") {
    return Boolean(vault?.lockdownActive);
  }
  return Boolean(vault?.active || vault?.lockdownActive);
}

function drawEscapeBarriers(ctx, run) {
  (run.escapeBarriers || []).forEach((barrier) => {
    const active = isEscapeBarrierActive(run, barrier);
    const pulse = 0.45 + Math.sin((run.time ?? 0) * 8 + barrier.x * 0.01) * 0.18;
    ctx.save();
    ctx.globalAlpha = active ? 1 : 0.34;
    if (active) {
      ctx.shadowColor = barrier.color || "#ff7a66";
      ctx.shadowBlur = 20 + pulse * 14;
    }
    const gradient = ctx.createLinearGradient(barrier.x, barrier.y, barrier.x, barrier.y + barrier.height);
    gradient.addColorStop(0, active ? "rgba(255, 190, 102, 0.62)" : "rgba(255, 190, 102, 0.12)");
    gradient.addColorStop(0.48, active ? "rgba(255, 122, 102, 0.72)" : "rgba(255, 122, 102, 0.16)");
    gradient.addColorStop(1, active ? "rgba(28, 12, 16, 0.9)" : "rgba(28, 12, 16, 0.18)");
    ctx.fillStyle = gradient;
    ctx.fillRect(barrier.x, barrier.y, barrier.width, barrier.height);
    ctx.strokeStyle = active
      ? `rgba(255, 226, 126, ${0.5 + pulse * 0.32})`
      : "rgba(255, 190, 102, 0.42)";
    ctx.lineWidth = active ? 2.4 : 1.4;
    ctx.strokeRect(barrier.x, barrier.y, barrier.width, barrier.height);
    ctx.strokeStyle = active ? "rgba(255,255,255,0.32)" : "rgba(255,255,255,0.12)";
    ctx.lineWidth = 1.2;
    const slits = Math.max(2, Math.floor(barrier.width / 28));
    for (let index = 0; index < slits; index += 1) {
      const x = barrier.x + 8 + index * Math.max(1, (barrier.width - 16) / Math.max(1, slits - 1));
      ctx.beginPath();
      ctx.moveTo(x, barrier.y + 8);
      ctx.lineTo(x, barrier.y + barrier.height - 8);
      ctx.stroke();
    }
    ctx.restore();
  });
}

function drawZipLines(ctx, data, theme) {
  (data.zipLines || []).forEach((zipLine) => {
    ctx.save();
    ctx.strokeStyle = "rgba(231, 244, 126, 0.72)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(zipLine.start.x, zipLine.start.y);
    ctx.lineTo(zipLine.end.x, zipLine.end.y);
    ctx.stroke();

    ctx.strokeStyle = "rgba(20, 32, 42, 0.5)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.moveTo(zipLine.start.x, zipLine.start.y + 5);
    ctx.lineTo(zipLine.end.x, zipLine.end.y + 5);
    ctx.stroke();
    ctx.setLineDash([]);

    [["start", zipLine.start], ["end", zipLine.end]].forEach(([node, point]) => {
      ctx.fillStyle = node === "start" ? theme.accentSecondary : theme.accent;
      ctx.strokeStyle = "rgba(241, 249, 252, 0.74)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
    ctx.restore();
  });
}

function drawGroundShine(ctx) {
  ctx.fillStyle = "rgba(219, 239, 176, 0.34)";
  ctx.beginPath();
  ctx.moveTo(180, 1010);
  ctx.quadraticCurveTo(620, 832, 1100, 910);
  ctx.quadraticCurveTo(1680, 864, 2260, 936);
  ctx.quadraticCurveTo(2740, 874, 3340, 934);
  ctx.lineTo(3340, 1080);
  ctx.lineTo(180, 1080);
  ctx.closePath();
  ctx.fill();
}

function drawGate(ctx, data, theme) {
  const gate = data.extractionGate;
  if (!gate) {
    return;
  }
  drawBeveledPanel(ctx, theme, gate.x - 14, gate.y - 18, gate.width + 28, gate.height + 24, {
    cut: 16,
    fill: "rgba(10, 20, 26, 0.22)",
    stroke: "rgba(147, 234, 255, 0.42)",
    glow: true,
  });
  ctx.fillStyle = "rgba(147, 234, 255, 0.16)";
  ctx.fillRect(gate.x, gate.y, gate.width, gate.height);
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillRect(gate.x + 10, gate.y, 6, gate.height);
  ctx.fillRect(gate.x + gate.width - 16, gate.y, 6, gate.height);
}

function drawShelterPortal(ctx, routeExit, theme, pulse = 0, open = true) {
  const centerX = routeExit.x + routeExit.width * 0.5;
  const centerY = routeExit.y + routeExit.height * 0.5;
  const radiusX = Math.max(42, routeExit.width * 0.48);
  const radiusY = Math.max(72, routeExit.height * 0.48);
  const shimmer = 0.5 + Math.sin(pulse * 2.2 + centerX * 0.01) * 0.5;
  const accent = open ? "231,244,126" : "132,145,151";
  const cyan = open ? "147,234,255" : "82,104,112";
  const panelFill = open ? "rgba(6, 16, 20, 0.28)" : "rgba(5, 10, 13, 0.34)";
  const panelStroke = open ? "rgba(147, 234, 255, 0.36)" : "rgba(132, 145, 151, 0.24)";

  ctx.save();
  drawBeveledPanel(ctx, theme, routeExit.x - 20, routeExit.y - 24, routeExit.width + 40, routeExit.height + 38, {
    cut: 22,
    fill: panelFill,
    stroke: panelStroke,
    glow: open,
  });
  const glow = ctx.createRadialGradient(centerX, centerY, 12, centerX, centerY, radiusY * 1.1);
  glow.addColorStop(0, `rgba(${accent},${open ? 0.28 + shimmer * 0.12 : 0.08})`);
  glow.addColorStop(0.44, `rgba(${cyan},${open ? 0.18 : 0.08})`);
  glow.addColorStop(1, "rgba(7,12,18,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, radiusX * 1.18, radiusY * 1.18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(${accent}, ${open ? 0.72 : 0.34})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(${cyan}, ${open ? 0.42 : 0.22})`;
  ctx.lineWidth = 1.5;
  for (let index = 0; index < 4; index += 1) {
    const inset = index * 9 + (open ? shimmer * 4 : 0);
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, Math.max(8, radiusX - inset), Math.max(14, radiusY - inset * 1.3), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = open ? "rgba(255,255,255,0.86)" : "rgba(193,204,209,0.72)";
  ctx.font = "800 13px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(routeExit.label || "피난처", centerX, routeExit.y - 30);
  ctx.restore();
}

function drawRouteExits(ctx, data, theme, pulse = 0, run = null) {
  (data.routeExits || []).forEach((routeExit) => {
    if (isShelterRouteExit(routeExit, data)) {
      drawShelterPortal(ctx, routeExit, theme, pulse, isShelterPortalOpen(run));
      return;
    }
    drawBeveledPanel(ctx, theme, routeExit.x - 14, routeExit.y - 18, routeExit.width + 28, routeExit.height + 24, {
      cut: 16,
      fill: "rgba(10, 20, 26, 0.2)",
      stroke: "rgba(231, 244, 126, 0.42)",
      glow: true,
    });
    ctx.fillStyle = "rgba(231, 244, 126, 0.12)";
    ctx.fillRect(routeExit.x, routeExit.y, routeExit.width, routeExit.height);
    ctx.strokeStyle = "rgba(231, 244, 126, 0.58)";
    ctx.lineWidth = 2;
    ctx.strokeRect(routeExit.x, routeExit.y, routeExit.width, routeExit.height);
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(routeExit.label || "Route", routeExit.x + routeExit.width / 2, routeExit.y - 24);
    ctx.textAlign = "left";
  });
}

function drawBraceWalls(ctx, data, theme) {
  (data.braceWalls || []).forEach((wall) => {
    const gradient = ctx.createLinearGradient(wall.x, wall.y, wall.x + wall.width, wall.y);
    gradient.addColorStop(0, "rgba(120, 218, 255, 0.06)");
    gradient.addColorStop(0.5, "rgba(147, 234, 255, 0.2)");
    gradient.addColorStop(1, "rgba(120, 218, 255, 0.06)");
    ctx.fillStyle = gradient;
    ctx.fillRect(wall.x, wall.y, wall.width, wall.height);

    ctx.strokeStyle = "rgba(147, 234, 255, 0.5)";
    ctx.lineWidth = 2;
    ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);

    ctx.strokeStyle = "rgba(231, 244, 126, 0.32)";
    ctx.lineWidth = 1.5;
    for (let y = wall.y + 12; y < wall.y + wall.height - 12; y += 18) {
      ctx.beginPath();
      ctx.moveTo(wall.x + 8, y);
      ctx.lineTo(wall.x + wall.width - 8, y - 6);
      ctx.stroke();
    }

    ctx.fillStyle = theme.accentSecondary;
    ctx.fillRect(wall.x + wall.width * 0.5 - 3, wall.y + 10, 6, 22);
  });
}

function drawProps(ctx, data, pulse, theme) {
  data.props.forEach((prop) => {
    if (isRectPropTileKind(prop.kind)) {
      return;
    }
    if (prop.kind === "lantern") {
      return;
    }

    if (prop.kind === "sign") {
      drawBeveledPanel(ctx, theme, prop.x - 38, prop.y - 38, 76, 28, {
        cut: 8,
        fill: "rgba(8, 14, 22, 0.58)",
        stroke: "rgba(255,255,255,0.16)",
        innerLines: false,
      });
      ctx.fillStyle = theme.textMain;
      ctx.font = "12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(prop.text, prop.x, prop.y - 18);
      ctx.textAlign = "left";
      ctx.strokeStyle = "rgba(255,255,255,0.2)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(prop.x, prop.y - 10);
      ctx.lineTo(prop.x, prop.y + 22);
      ctx.stroke();
    }
  });
}

function rectsIntersect(left, right) {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
}

function getBackgroundTileRect(prop) {
  return {
    x: prop.x,
    y: prop.y,
    width: Math.max(8, prop.width || 64),
    height: Math.max(8, prop.height || 64),
  };
}

function isShadowTileKind(kind) {
  return kind === "shadowTile";
}

function isBackgroundTileKind(kind) {
  return kind === "backgroundTile";
}

function isRectPropTileKind(kind) {
  return isBackgroundTileKind(kind) || isShadowTileKind(kind);
}

function getRectPropTileColor(prop) {
  const fallback = isShadowTileKind(prop?.kind) ? SHADOW_TILE_COLOR : BACKGROUND_TILE_COLOR;
  const color = prop?.color || fallback;
  return LEGACY_TILE_COLORS.has(String(color).toLowerCase()) ? fallback : color;
}

function getBackgroundTileAlpha(prop, run) {
  const rect = getBackgroundTileRect(prop);
  const player = run?.player;
  if (player && rectsIntersect(rect, player)) {
    return prop.occupiedAlpha ?? 0.42;
  }
  return prop.alpha ?? 0.86;
}

function getLanternProps(data) {
  return (data.props || []).filter((prop) => prop.kind === "lantern");
}

function getLanternLightRadius(prop) {
  return Math.max(24, Number(prop.lightRadius ?? 260) || 260);
}

function getLanternEnd(prop) {
  return {
    x: Number.isFinite(prop?.endX) ? prop.endX : prop.x,
    y: Number.isFinite(prop?.endY) ? prop.endY : prop.y,
  };
}

function getLanternLightSamples(prop) {
  const radius = getLanternLightRadius(prop);
  const end = getLanternEnd(prop);
  const dx = end.x - prop.x;
  const dy = end.y - prop.y;
  const distance = Math.hypot(dx, dy);
  if (distance <= 1) {
    return [{ x: prop.x, y: prop.y, lightRadius: radius }];
  }
  const spacing = Math.max(64, radius * 0.55);
  const steps = Math.min(48, Math.max(1, Math.ceil(distance / spacing)));
  const samples = [];
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    samples.push({
      x: prop.x + dx * t,
      y: prop.y + dy * t,
      lightRadius: radius,
    });
  }
  return samples;
}

function getLanternWorldLights(data) {
  return getLanternProps(data).flatMap((lantern) => getLanternLightSamples(lantern));
}

function createLayerCanvas(width, height) {
  const safeWidth = Math.max(1, Math.ceil(width));
  const safeHeight = Math.max(1, Math.ceil(height));
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(safeWidth, safeHeight);
    return { canvas, ctx: canvas.getContext("2d") };
  }
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = safeWidth;
    canvas.height = safeHeight;
    return { canvas, ctx: canvas.getContext("2d") };
  }
  return null;
}

function drawLanternCutouts(ctx, lanterns, offsetX = 0, offsetY = 0, scale = 1, blockers = null) {
  if (!lanterns.length) {
    return;
  }
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  lanterns.forEach((lantern) => {
    const radius = getLanternLightRadius(lantern) * scale;
    const x = (lantern.x - offsetX) * scale;
    const y = (lantern.y - offsetY) * scale;
    const core = Math.max(8, radius * 0.16);
    const light = ctx.createRadialGradient(x, y, core, x, y, radius);
    light.addColorStop(0, "rgba(0,0,0,0.96)");
    light.addColorStop(0.38, "rgba(0,0,0,0.64)");
    light.addColorStop(0.74, "rgba(0,0,0,0.22)");
    light.addColorStop(1, "rgba(0,0,0,0)");
    fillOccludedLight(ctx, x, y, radius, blockers, light);
  });
  ctx.restore();
}

function getLanternScreenLights(data, run, cameraZoom) {
  if (!run) {
    return [];
  }
  return getLanternProps(data)
    .flatMap((lantern) => getLanternLightSamples(lantern))
    .map((lantern) => ({
      x: (lantern.x - run.cameraX) * cameraZoom,
      y: (lantern.y - run.cameraY) * cameraZoom,
      lightRadius: getLanternLightRadius(lantern) * cameraZoom,
    }))
    .filter((lantern) => (
      lantern.x + lantern.lightRadius >= 0 &&
      lantern.x - lantern.lightRadius <= SCREEN_WIDTH &&
      lantern.y + lantern.lightRadius >= 0 &&
      lantern.y - lantern.lightRadius <= SCREEN_HEIGHT
    ));
}

function getScreenLightBlockers(data, run, cameraZoom) {
  if (!run) {
    return [];
  }
  return (data.platforms || [])
    .map((platform) => ({
      x: (platform.x - run.cameraX) * cameraZoom,
      y: (platform.y - run.cameraY) * cameraZoom,
      width: Math.max(1, platform.width * cameraZoom),
      height: Math.max(1, platform.height * cameraZoom),
    }))
    .filter((rect) => (
      rect.x + rect.width >= -SCREEN_WIDTH * 0.2 &&
      rect.x <= SCREEN_WIDTH * 1.2 &&
      rect.y + rect.height >= -SCREEN_HEIGHT * 0.2 &&
      rect.y <= SCREEN_HEIGHT * 1.2
    ));
}

function getWorldLightBlockers(data) {
  return (data.platforms || []).map((platform) => ({
    x: platform.x,
    y: platform.y,
    width: Math.max(1, platform.width),
    height: Math.max(1, platform.height),
  }));
}

function translateLightBlockers(blockers, offsetX, offsetY, scale = 1) {
  return (blockers || [])
    .map((rect) => ({
      x: (rect.x - offsetX) * scale,
      y: (rect.y - offsetY) * scale,
      width: rect.width * scale,
      height: rect.height * scale,
    }));
}

function raySegmentIntersection(originX, originY, dirX, dirY, x1, y1, x2, y2) {
  const segX = x2 - x1;
  const segY = y2 - y1;
  const cross = dirX * segY - dirY * segX;
  if (Math.abs(cross) < 0.000001) {
    return null;
  }
  const relX = x1 - originX;
  const relY = y1 - originY;
  const distance = (relX * segY - relY * segX) / cross;
  const segmentT = (relX * dirY - relY * dirX) / cross;
  if (distance < 0 || segmentT < 0 || segmentT > 1) {
    return null;
  }
  return {
    x: originX + dirX * distance,
    y: originY + dirY * distance,
    distance,
  };
}

function getLightVisibilityPolygon(originX, originY, radius, blockers) {
  const tau = Math.PI * 2;
  const left = originX - radius;
  const right = originX + radius;
  const top = originY - radius;
  const bottom = originY + radius;
  const segments = [
    [left, top, right, top],
    [right, top, right, bottom],
    [right, bottom, left, bottom],
    [left, bottom, left, top],
  ];
  const angles = [];
  const sampleCount = LOW_PERFORMANCE_MODE ? 48 : 96;
  for (let index = 0; index < sampleCount; index += 1) {
    angles.push((tau * index) / sampleCount);
  }

  blockers.forEach((rect) => {
    if (
      originX >= rect.x &&
      originX <= rect.x + rect.width &&
      originY >= rect.y &&
      originY <= rect.y + rect.height
    ) {
      return;
    }
    if (
      rect.x > right ||
      rect.x + rect.width < left ||
      rect.y > bottom ||
      rect.y + rect.height < top
    ) {
      return;
    }
    const x1 = rect.x;
    const y1 = rect.y;
    const x2 = rect.x + rect.width;
    const y2 = rect.y + rect.height;
    segments.push([x1, y1, x2, y1], [x2, y1, x2, y2], [x2, y2, x1, y2], [x1, y2, x1, y1]);
    [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].forEach(([cornerX, cornerY]) => {
      const angle = Math.atan2(cornerY - originY, cornerX - originX);
      angles.push(angle - 0.0008, angle, angle + 0.0008);
    });
  });

  return angles
    .map((angle) => {
      const castAngle = ((angle % tau) + tau) % tau;
      const dirX = Math.cos(castAngle);
      const dirY = Math.sin(castAngle);
      let nearest = {
        x: originX + dirX * radius,
        y: originY + dirY * radius,
        distance: radius,
      };
      segments.forEach(([x1, y1, x2, y2]) => {
        const hit = raySegmentIntersection(originX, originY, dirX, dirY, x1, y1, x2, y2);
        if (hit && hit.distance < nearest.distance) {
          nearest = hit;
        }
      });
      return { ...nearest, angle: castAngle };
    })
    .sort((a, b) => a.angle - b.angle);
}

function fillOccludedLight(ctx, x, y, radius, blockers, fillStyle) {
  if (!blockers?.length) {
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const polygon = getLightVisibilityPolygon(x, y, radius, blockers);
  if (polygon.length < 3) {
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(polygon[0].x, polygon[0].y);
  polygon.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBackgroundTiles(ctx, data) {
  data.props.forEach((prop) => {
    if (!isBackgroundTileKind(prop.kind)) {
      return;
    }
    const rect = getBackgroundTileRect(prop);
    ctx.save();
    ctx.fillStyle = getRectPropTileColor(prop);
    ctx.globalAlpha = 1;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  });
}

function drawShadowTiles(ctx, data, run = null) {
  const lanterns = getLanternWorldLights(data);
  const worldLightBlockers = getWorldLightBlockers(data);
  data.props.forEach((prop) => {
    if (!isShadowTileKind(prop.kind)) {
      return;
    }
    const rect = getBackgroundTileRect(prop);
    const alpha = getBackgroundTileAlpha(prop, run);
    const nearbyLanterns = lanterns.filter((lantern) => {
      const radius = getLanternLightRadius(lantern);
      return lantern.x + radius >= rect.x &&
        lantern.x - radius <= rect.x + rect.width &&
        lantern.y + radius >= rect.y &&
        lantern.y - radius <= rect.y + rect.height;
    });
    if (nearbyLanterns.length) {
      const layer = createLayerCanvas(rect.width, rect.height);
      if (layer?.ctx) {
        layer.ctx.fillStyle = getRectPropTileColor(prop);
        layer.ctx.globalAlpha = alpha;
        layer.ctx.fillRect(0, 0, rect.width, rect.height);
        layer.ctx.globalAlpha = 1;
        drawLanternCutouts(
          layer.ctx,
          nearbyLanterns,
          rect.x,
          rect.y,
          1,
          translateLightBlockers(worldLightBlockers, rect.x, rect.y, 1),
        );
        ctx.drawImage(layer.canvas, rect.x, rect.y, rect.width, rect.height);
        return;
      }
    }
    ctx.save();
    ctx.fillStyle = getRectPropTileColor(prop);
    ctx.globalAlpha = alpha;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  });
}

function getLootRarityMeta(rarity) {
  return LOOT_RARITY_META[rarity] || LOOT_RARITY_META.common;
}

function getActiveLootCrate(run) {
  if (!run.loot?.active || !run.loot.crateId) {
    return null;
  }
  return (run.lootCrates || []).find((crate) => crate.id === run.loot.crateId) || null;
}

function drawLootCrates(ctx, run, theme) {
  (run.lootCrates || []).forEach((crate) => {
    const x = crate.x;
    const y = crate.y;
    const width = crate.width;
    const height = crate.height;
    const rarePulse = clamp(crate.rareSignalTimer ?? 0, 0, 1);
    const active = run.loot?.crateId === crate.id;
    const alpha = crate.searched || crate.spilled ? 0.42 : 1;
    const hitFlash = clamp(crate.hitFlash ?? 0, 0, 1);

    ctx.save();
    ctx.globalAlpha = alpha;

    if (active || rarePulse > 0) {
      ctx.shadowColor = rarePulse > 0 ? "#f6e98a" : theme.accentSecondary;
      ctx.shadowBlur = 24 + rarePulse * 18;
    }

    drawBeveledPanel(ctx, theme, x, y, width, height, {
      cut: 8,
      fill: crate.broken ? "rgba(35, 19, 18, 0.78)" : crate.opened ? "rgba(18, 30, 39, 0.82)" : "rgba(10, 17, 24, 0.9)",
      stroke: hitFlash > 0 ? "rgba(255, 214, 186, 0.9)" : active ? "rgba(147, 234, 255, 0.86)" : "rgba(255, 255, 255, 0.2)",
      innerLines: false,
    });

    ctx.shadowBlur = 0;
    ctx.fillStyle = crate.broken ? "rgba(255, 214, 186, 0.18)" : crate.opened ? "rgba(135, 225, 255, 0.18)" : "rgba(231, 244, 126, 0.16)";
    ctx.fillRect(x + 8, y + 8, width - 16, 5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(x + width * 0.5 - 2, y + 8, 4, height - 14);
    ctx.strokeStyle = crate.searched ? "rgba(255,255,255,0.12)" : "rgba(147, 234, 255, 0.42)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + height * 0.56);
    ctx.lineTo(x + width - 12, y + height * 0.56);
    ctx.stroke();

    if (!crate.searched && !crate.spilled) {
      const blink = 0.35 + Math.sin((run.time ?? 0) * 4 + x * 0.03) * 0.18;
      ctx.fillStyle = `rgba(147, 234, 255, ${blink})`;
      ctx.fillRect(x + width - 18, y + 12, 8, 8);
    }

    if (!crate.spilled && Number.isFinite(crate.hp) && Number.isFinite(crate.maxHp)) {
      const hpRatio = clamp(crate.hp / Math.max(1, crate.maxHp), 0, 1);
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fillRect(x + 8, y - 8, width - 16, 3);
      ctx.fillStyle = hitFlash > 0 ? "#ffd6ba" : "#93eaff";
      ctx.fillRect(x + 8, y - 8, (width - 16) * hpRatio, 3);
    }

    ctx.restore();
  });
}

function getWorldLootColor(item) {
  const rarity = String(item?.rarity || "common");
  if (rarity === "epic" || rarity === "relic") {
    return "#f6e98a";
  }
  if (rarity === "rare") {
    return "#87e1ff";
  }
  if (rarity === "uncommon") {
    return "#a8f7cf";
  }
  return "#dce7ec";
}

function drawSpilledLoot(ctx, run) {
  (run.spilledLoot || []).forEach((drop) => {
    const item = drop.item || {};
    const color = getWorldLootColor(item);
    const pulse = 0.5 + Math.sin((run.time ?? 0) * 5 + (drop.pulse ?? 0)) * 0.5;
    const radius = drop.radius ?? 12;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.shadowColor = color;
    ctx.shadowBlur = 10 + pulse * 8;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(drop.x, drop.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(4, 8, 12, 0.78)";
    ctx.fillRect(drop.x - radius * 0.55, drop.y - 3, radius * 1.1, 6);
    ctx.fillStyle = `rgba(255,255,255,${0.42 + pulse * 0.24})`;
    ctx.fillRect(drop.x - radius * 0.28, drop.y - radius * 0.55, radius * 0.56, 3);
    ctx.restore();
  });
}

function drawVaultSecurityObjects(ctx, run, theme, pulse = 0) {
  const alarmActive = Boolean(run.vaultEscape?.active);
  (run.vaultDoors || []).forEach((door) => {
    const hacked = Boolean(door.hacked);
    const glow = alarmActive ? 0.38 + Math.sin(pulse * 9) * 0.16 : hacked ? 0.24 : 0.08;
    ctx.save();
    ctx.shadowColor = alarmActive ? "#ff7a66" : theme.accentSecondary;
    ctx.shadowBlur = alarmActive ? 24 : 10;
    drawBeveledPanel(ctx, theme, door.x, door.y, door.width, door.height, {
      cut: 10,
      fill: hacked ? "rgba(27, 39, 43, 0.72)" : "rgba(10, 16, 22, 0.92)",
      stroke: alarmActive ? `rgba(255, 122, 102, ${0.62 + glow})` : "rgba(147,234,255,0.36)",
      innerLines: false,
    });
    ctx.fillStyle = alarmActive ? `rgba(255, 122, 102, ${0.18 + glow})` : "rgba(147,234,255,0.11)";
    ctx.fillRect(door.x + 8, door.y + 10, door.width - 16, 8);
    ctx.fillStyle = hacked ? "rgba(231,244,126,0.78)" : "rgba(147,234,255,0.82)";
    ctx.font = "800 12px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(door.label || "Vault", door.x + door.width / 2, door.y - 14);
    ctx.restore();
  });

  (run.vaultLoot || []).forEach((loot) => {
    if (loot.collected) {
      return;
    }
    ctx.save();
    ctx.shadowColor = alarmActive ? "#e7f47e" : theme.accent;
    ctx.shadowBlur = alarmActive ? 18 : 8;
    drawBeveledPanel(ctx, theme, loot.x, loot.y, loot.width, loot.height, {
      cut: 7,
      fill: "rgba(37, 44, 30, 0.88)",
      stroke: "rgba(231,244,126,0.56)",
      innerLines: false,
    });
    ctx.fillStyle = "rgba(231,244,126,0.72)";
    ctx.fillRect(loot.x + 8, loot.y + 8, Math.max(4, loot.width - 16), 5);
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(loot.label || "Supply", loot.x + loot.width / 2, loot.y - 10);
    ctx.restore();
  });

  (run.escapeExits || []).forEach((exit) => {
    const alpha = alarmActive ? 1 : 0.34;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = "#ff7a66";
    ctx.shadowBlur = alarmActive ? 22 : 0;
    drawBeveledPanel(ctx, theme, exit.x - 10, exit.y - 14, exit.width + 20, exit.height + 20, {
      cut: 14,
      fill: "rgba(31, 13, 15, 0.38)",
      stroke: alarmActive ? "rgba(255,122,102,0.7)" : "rgba(255,255,255,0.18)",
      innerLines: false,
    });
    ctx.fillStyle = alarmActive ? "rgba(255,122,102,0.16)" : "rgba(255,255,255,0.06)";
    ctx.fillRect(exit.x, exit.y, exit.width, exit.height);
    ctx.fillStyle = "rgba(255,255,255,0.84)";
    ctx.font = "800 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(exit.label || "Escape", exit.x + exit.width / 2, exit.y - 24);
    ctx.restore();
  });
}

function createVaultRewindStalkerPlayer(stalker) {
  const renderState = stalker.renderState || {};
  return {
    x: stalker.x,
    y: stalker.y,
    width: stalker.width,
    height: stalker.height,
    facing: renderState.facing || stalker.facing || 1,
    vx: Number(renderState.vx) || 0,
    vy: Number(renderState.vy) || 0,
    movementState: renderState.movementState || stalker.movementState || MOVEMENT_STATES.GROUNDED,
    onGround: Boolean(renderState.onGround),
    sprintActive: Boolean(renderState.sprintActive),
    wallRunActive: Boolean(renderState.wallRunActive),
    wallRunBoostActive: Boolean(renderState.wallRunBoostActive),
    wallDirection: Number(renderState.wallDirection) || 0,
    braceHolding: Boolean(renderState.braceHolding),
    braceReleaseTimer: Math.max(0, Number(renderState.braceReleaseTimer) || 0),
    slideTimer: Math.max(0, Number(renderState.slideTimer) || 0),
    recoilShotActive: Boolean(renderState.recoilShotActive),
    recoilShotAirborne: Boolean(renderState.recoilShotAirborne),
    recoilShotPitch: Number(renderState.recoilShotPitch) || 0,
    recoilShotFacing: renderState.recoilShotFacing || renderState.facing || stalker.facing || 1,
    recoilAimFacing: renderState.recoilAimFacing || renderState.facing || stalker.facing || 1,
    recoilSpinTimer: Math.max(0, Number(renderState.recoilSpinTimer) || 0),
    recoilSpinDuration: Math.max(0.001, Number(renderState.recoilSpinDuration) || 0.22),
    recoilSpinFacing: renderState.recoilSpinFacing || renderState.facing || stalker.facing || 1,
    recoilFocusActive: Boolean(renderState.recoilFocusActive),
    recoilFocusBlend: Math.max(0, Number(renderState.recoilFocusBlend) || 0),
    recoilAimPitch: Number(renderState.recoilAimPitch) || 0,
    invulnTimer: 0,
    lightActive: false,
  };
}

function drawVaultRewindStalkerFallback(ctx, stalker, shimmer = 0.5) {
  ctx.save();
  ctx.globalAlpha = 0.56 + shimmer * 0.18;
  ctx.fillStyle = "rgba(210, 214, 218, 0.82)";
  ctx.fillRect(stalker.x, stalker.y, stalker.width, stalker.height);
  ctx.fillStyle = "rgba(18, 22, 26, 0.74)";
  const eyeY = stalker.y + Math.max(10, stalker.height * 0.25);
  const eyeX = stalker.x + ((stalker.facing || 1) === 1 ? stalker.width - 18 : 8);
  ctx.fillRect(eyeX, eyeY, 10, 10);
  ctx.restore();
}

function drawVaultRewindStalker(ctx, run, data, pulse = 0) {
  const stalker = run.vaultEscape?.rewindStalker;
  if (!stalker?.active) {
    return;
  }

  const cx = stalker.x + stalker.width * 0.5;
  const shimmer = 0.55 + Math.sin(pulse * 10 + (stalker.rewinds ?? 0)) * 0.18;

  ctx.save();
  ctx.globalAlpha = 0.34 + shimmer * 0.12;
  ctx.fillStyle = "rgba(10, 12, 14, 0.72)";
  ctx.beginPath();
  ctx.ellipse(cx, stalker.y + stalker.height + 4, stalker.width * 0.54, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const echoPlayer = createVaultRewindStalkerPlayer(stalker);
  const renderTime = Number(stalker.renderState?.time ?? run.time) || 0;
  const pose = getPlayerPose(echoPlayer);
  const frame = getPlayerSpriteFrame(echoPlayer, data, pose, renderTime);
  if (frame) {
    drawPlayerFrame(ctx, frame, echoPlayer, {
      alpha: 0.7 + shimmer * 0.16,
      filter: "grayscale(1) contrast(1.2) brightness(0.72)",
      glowColor: "rgba(225, 228, 232, 0.42)",
      glowBlur: 10 + shimmer * 8,
    });
  } else {
    drawVaultRewindStalkerFallback(ctx, stalker, shimmer);
  }

  ctx.save();
  ctx.fillStyle = `rgba(232, 234, 236, ${0.72 + shimmer * 0.16})`;
  ctx.font = "800 11px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ECHO", cx, stalker.y - 12);
  ctx.restore();
}

function drawLootLeftArt(ctx, state, data, theme, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 18,
    fill: "rgba(5, 11, 17, 0.72)",
    stroke: "rgba(255,255,255,0.14)",
    glow: true,
  });

  ctx.save();
  beveledPath(ctx, x, y, width, height, 18);
  ctx.clip();

  const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
  gradient.addColorStop(0, "rgba(38, 70, 86, 0.52)");
  gradient.addColorStop(0.55, "rgba(9, 17, 26, 0.16)");
  gradient.addColorStop(1, "rgba(135, 225, 255, 0.12)");
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);

  drawStandingArt(ctx, data, "operatorStanding", x + 30, y + 34, width * 0.86, height * 0.94, 0.92);

  const crateX = x + 56;
  const crateY = y + height - 138;
  drawBeveledPanel(ctx, theme, crateX, crateY, width - 112, 82, {
    cut: 12,
    fill: "rgba(6, 13, 19, 0.88)",
    stroke: "rgba(147, 234, 255, 0.4)",
    innerLines: false,
  });
  ctx.fillStyle = "rgba(147, 234, 255, 0.16)";
  ctx.fillRect(crateX + 16, crateY + 18, width - 144, 9);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(crateX + (width - 112) * 0.5 - 3, crateY + 12, 6, 62);

  const crate = getActiveLootCrate(state.run);
  if (crate?.rareSignalTimer > 0) {
    const glow = clamp(crate.rareSignalTimer, 0, 1);
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = `rgba(246, 233, 138, ${0.1 + glow * 0.2})`;
    ctx.fillRect(x, y, width, height);
  }

  ctx.restore();
}

function drawLootSlot(ctx, theme, item, index, selected, x, y, width, height) {
  const visible = Boolean(item?.revealed || item?.looted);
  const meta = getLootRarityMeta(item.rarity);
  const progress = item.looted
    ? 1
    : clamp((item.transferProgress ?? item.lootProgress ?? 0) / Math.max(0.1, item.lootTime ?? 0.6), 0, 1);
  const revealFlash = clamp(item.revealFlash ?? 0, 0, 1);
  const blocked = clamp(item.blockedTimer ?? 0, 0, 1);

  ctx.save();
  ctx.globalAlpha = item.looted ? 0.4 : 1;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: visible
      ? (selected ? "rgba(13, 26, 36, 0.9)" : "rgba(7, 13, 20, 0.72)")
      : "rgba(255,255,255,0.045)",
    stroke: selected ? meta.color : "rgba(255,255,255,0.12)",
    innerLines: false,
  });

  if (!visible) {
    ctx.strokeStyle = "rgba(147, 234, 255, 0.14)";
    ctx.lineWidth = 1;
    for (let offset = -height; offset < width; offset += 18) {
      ctx.beginPath();
      ctx.moveTo(x + offset, y + height);
      ctx.lineTo(x + offset + height, y);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("UNKNOWN", x + width / 2, y + height / 2 + 4);
    ctx.textAlign = "left";
    ctx.restore();
    return;
  }

  if ((selected && !item.looted) || revealFlash > 0) {
    ctx.fillStyle = revealFlash > 0 ? `rgba(147, 234, 255, ${0.16 + revealFlash * 0.22})` : meta.glow;
    ctx.fillRect(x + 2, y + 2, width - 4, height - 4);
  }

  const iconX = x + 16;
  const iconY = y + 20;
  drawBeveledPanel(ctx, theme, iconX, iconY, 58, 58, {
    cut: 10,
    fill: "rgba(255,255,255,0.08)",
    stroke: meta.color,
    innerLines: false,
  });
  ctx.fillStyle = meta.glow;
  ctx.fillRect(iconX + 7, iconY + 7, 44, 44);
  ctx.fillStyle = meta.color;
  ctx.beginPath();
  ctx.moveTo(iconX + 29, iconY + 12);
  ctx.lineTo(iconX + 46, iconY + 29);
  ctx.lineTo(iconX + 29, iconY + 46);
  ctx.lineTo(iconX + 12, iconY + 29);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = meta.color;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText(meta.label, x + 88, y + 24);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 16px 'Segoe UI', sans-serif";
  ctx.fillText(item.name, x + 88, y + 50);

  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  const typeLabel = item.type ? String(item.type).toUpperCase() : "ITEM";
  ctx.fillText(typeLabel, x + 88, y + 72);
  ctx.textAlign = "right";
  ctx.fillText(`x${item.quantity ?? 1}`, x + width - 18, y + 24);
  ctx.fillText(`${Number(item.weight ?? 1).toFixed(1)}kg`, x + width - 18, y + 48);
  ctx.fillText(`+${Math.round(item.value ?? 0)}`, x + width - 18, y + 72);
  ctx.textAlign = "left";

  ctx.fillStyle = "rgba(255,255,255,0.09)";
  ctx.fillRect(x + 16, y + height - 16, width - 32, 5);
  ctx.fillStyle = item.looted ? "rgba(255,255,255,0.42)" : meta.color;
  ctx.fillRect(x + 16, y + height - 16, (width - 32) * progress, 5);

  if (item.looted) {
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.fillText("PACKED", x + 88, y + height - 25);
  } else if (selected) {
    ctx.fillStyle = blocked > 0 ? "#ff9fb4" : theme.textDim;
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.fillText(blocked > 0 ? "PACK FULL" : "HOLD E TO TAKE", x + 88, y + height - 25);
  }

  ctx.restore();
}

function drawLootDetailPanel(ctx, theme, item, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(5, 12, 18, 0.72)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });

  if (!item || !item.revealed) {
    ctx.fillStyle = theme.textMute;
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    ctx.fillText("SIGNAL", x + 22, y + 30);
    ctx.fillStyle = theme.textDim;
    ctx.font = "15px 'Segoe UI', sans-serif";
    ctx.fillText("수색 중인 슬롯", x + 22, y + 60);
    return;
  }

  const meta = getLootRarityMeta(item.rarity);
  ctx.fillStyle = meta.color;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(meta.label, x + 22, y + 30);
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 22px 'Segoe UI', sans-serif";
  ctx.fillText(item.name, x + 22, y + 64);

  ctx.fillStyle = theme.textDim;
  ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText(`TYPE ${String(item.type || "item").toUpperCase()}`, x + 22, y + 102);
  ctx.fillText(`VALUE ${Math.round(item.value ?? 0)}`, x + 22, y + 126);
  ctx.fillText(`WEIGHT ${Number(item.weight ?? 1).toFixed(1)}kg`, x + 22, y + 150);
  ctx.fillText(`TRANSFER ${Number(item.lootTime ?? 0.6).toFixed(1)}s`, x + 22, y + 174);
}

function drawLootOverlay(ctx, state, data, theme) {
  const run = state.run;
  const crate = getActiveLootCrate(run);
  if (!crate) {
    return;
  }

  const rareSignal = clamp(run.loot?.rareSignalTimer ?? 0, 0, 1);
  const searchProgress = clamp((crate.searchProgress ?? 0) / Math.max(0.1, crate.searchTime ?? 1), 0, 1);
  const selectedItem = crate.items[run.loot.selectedIndex] || null;
  ctx.save();
  ctx.fillStyle = "rgba(2, 6, 10, 0.38)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  if (rareSignal > 0) {
    ctx.strokeStyle = `rgba(246, 233, 138, ${0.18 + rareSignal * 0.44})`;
    ctx.lineWidth = 3 + rareSignal * 5;
    ctx.strokeRect(24, 24, SCREEN_WIDTH - 48, SCREEN_HEIGHT - 48);
  }

  drawLootLeftArt(ctx, state, data, theme, 34, 126, 350, 548);

  const panelX = 428;
  const panelY = 72;
  const panelW = 808;
  const panelH = 602;
  drawBeveledPanel(ctx, theme, panelX, panelY, panelW, panelH, {
    cut: 20,
    fill: "rgba(4, 10, 16, 0.82)",
    stroke: rareSignal > 0 ? "rgba(246, 233, 138, 0.68)" : "rgba(147, 234, 255, 0.2)",
    glow: rareSignal > 0,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(crate.scanComplete ? "CONTAINER" : "SEARCHING", panelX + 34, panelY + 38);
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 30px 'Segoe UI', sans-serif";
  ctx.fillText(crate.label, panelX + 34, panelY + 75);

  const remaining = crate.items.filter((item) => !item.looted).length;
  ctx.textAlign = "right";
  ctx.fillStyle = theme.textDim;
  ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText(`${remaining}/${crate.items.length} ITEMS`, panelX + panelW - 34, panelY + 48);
  ctx.fillText("W/S SELECT  ·  ESC CLOSE", panelX + panelW - 34, panelY + 72);
  ctx.textAlign = "left";

  ctx.save();
  ctx.fillStyle = "rgba(4, 10, 16, 0.92)";
  ctx.fillRect(panelX + panelW - 390, panelY + 57, 358, 22);
  ctx.textAlign = "right";
  ctx.fillStyle = theme.textDim;
  ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText("WASD SELECT  ·  HOLD E TAKE  ·  ESC CLOSE", panelX + panelW - 34, panelY + 72);
  ctx.restore();

  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(panelX + 34, panelY + 94, panelW - 68, 6);
  ctx.fillStyle = crate.scanComplete ? theme.accentSecondary : theme.accent;
  ctx.fillRect(panelX + 34, panelY + 94, (panelW - 68) * searchProgress, 6);
  ctx.fillStyle = crate.scanComplete ? theme.textDim : theme.accent;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText(crate.scanComplete ? "CONTENTS IDENTIFIED" : "SCANNING CONTENTS", panelX + 34, panelY + 118);

  const listX = panelX + 34;
  const listY = panelY + 142;
  const cardW = 238;
  const cardH = 112;
  const gap = 14;
  const columns = 3;

  if (!crate.items.length) {
    ctx.fillStyle = theme.textDim;
    ctx.font = "18px 'Segoe UI', sans-serif";
    ctx.fillText("비어 있음", listX, listY + 36);
  }

  crate.items.forEach((item, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    drawLootSlot(
      ctx,
      theme,
      item,
      index,
      index === run.loot.selectedIndex,
      listX + column * (cardW + gap),
      listY + row * (cardH + gap),
      cardW,
      cardH
    );
  });

  const detailY = listY + Math.ceil(Math.max(1, crate.items.length) / columns) * (cardH + gap) + 10;
  drawLootDetailPanel(ctx, theme, selectedItem, listX, detailY, 344, 190);

  const packX = listX + 372;
  const packY = detailY;
  const packW = panelW - 68 - 372;
  const packH = 190;
  drawBeveledPanel(ctx, theme, packX, packY, packW, packH, {
    cut: 14,
    fill: "rgba(5, 12, 18, 0.68)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText("BACKPACK", packX + 22, packY + 30);
  const capacity = Math.max(1, run.lootCapacity ?? 16);
  const weight = clamp((run.lootWeight ?? 0) / capacity, 0, 1);
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(packX + 22, packY + 50, packW - 44, 8);
  ctx.fillStyle = weight > 0.82 ? "#ff9fb4" : theme.accentSecondary;
  ctx.fillRect(packX + 22, packY + 50, (packW - 44) * weight, 8);
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(`${Number(run.lootWeight ?? 0).toFixed(1)} / ${capacity.toFixed(1)}kg`, packX + 22, packY + 78);

  const recent = run.lootInventory.slice(-3);
  if (!recent.length) {
    ctx.fillStyle = theme.textMute;
    ctx.font = "13px 'Segoe UI', sans-serif";
    ctx.fillText("NO SECURED ITEMS", packX + 22, packY + 116);
  }
  recent.forEach((item, index) => {
    const meta = getLootRarityMeta(item.rarity);
    const chipY = packY + 104 + index * 24;
    ctx.fillStyle = meta.glow;
    ctx.fillRect(packX + 22, chipY - 12, packW - 44, 18);
    ctx.fillStyle = meta.color;
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.fillText(item.name, packX + 30, chipY + 1);
  });

  ctx.fillStyle = "rgba(147, 234, 255, 0.12)";
  ctx.fillRect(panelX + 34, panelY + panelH - 44, panelW - 68, 1);
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(`획득 재료 ${Math.round(run.materials)}  ·  보관 ${run.lootInventory.length}`, panelX + 34, panelY + panelH - 20);
  ctx.fillStyle = "rgba(4, 10, 16, 0.94)";
  ctx.fillRect(panelX + 34, panelY + panelH - 38, 320, 22);
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(`MATERIAL ${Math.round(run.materials)}  ·  SECURED ${run.lootInventory.length}`, panelX + 34, panelY + panelH - 20);
  ctx.restore();
}

function drawLootPanelTitle(ctx, theme, title, meta, x, y, width) {
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 20px 'Segoe UI', sans-serif";
  ctx.fillText(title, x, y);
  if (meta) {
    ctx.textAlign = "right";
    ctx.fillStyle = theme.textDim;
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    ctx.fillText(meta, x + width, y - 2);
    ctx.textAlign = "left";
  }
}

function drawLootRummageArt(ctx, state, data, theme, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 20,
    fill: "rgba(3, 8, 13, 0.7)",
    stroke: "rgba(147, 234, 255, 0.16)",
    glow: true,
    innerLines: false,
  });

  ctx.save();
  beveledPath(ctx, x, y, width, height, 20);
  ctx.clip();

  const background = ctx.createLinearGradient(x, y, x + width * 0.8, y + height);
  background.addColorStop(0, "rgba(22, 36, 48, 0.78)");
  background.addColorStop(0.55, "rgba(7, 14, 22, 0.54)");
  background.addColorStop(1, "rgba(18, 34, 42, 0.72)");
  ctx.fillStyle = background;
  ctx.fillRect(x, y, width, height);

  const customArt = getImageAsset(data.art?.lootRummage?.src);
  if (customArt && customArt.complete && customArt.naturalWidth) {
    const scale = Math.min(width / customArt.naturalWidth, height / customArt.naturalHeight);
    const drawWidth = customArt.naturalWidth * scale;
    const drawHeight = customArt.naturalHeight * scale;
    ctx.globalAlpha = 0.96;
    ctx.drawImage(
      customArt,
      x + (width - drawWidth) / 2,
      y + (height - drawHeight) / 2,
      drawWidth,
      drawHeight
    );
    ctx.globalAlpha = 1;
  } else {
    drawStandingArt(ctx, data, "operatorStanding", x - 8, y + 18, width * 0.98, height * 0.94, 0.9);

    const chestX = x + 34;
    const chestY = y + height - 190;
    const chestW = width - 68;
    const chestH = 124;

    ctx.save();
    ctx.translate(chestX + chestW / 2, chestY + 16);
    ctx.rotate(-0.08);
    drawBeveledPanel(ctx, theme, -chestW / 2, -24, chestW, 56, {
      cut: 14,
      fill: "rgba(83, 70, 50, 0.92)",
      stroke: "rgba(231, 244, 126, 0.32)",
      innerLines: false,
    });
    ctx.fillStyle = "rgba(190, 165, 100, 0.55)";
    ctx.fillRect(-chestW / 2 + 22, -10, chestW - 44, 8);
    ctx.restore();

    drawBeveledPanel(ctx, theme, chestX, chestY + 34, chestW, chestH, {
      cut: 16,
      fill: "rgba(48, 39, 30, 0.96)",
      stroke: "rgba(147, 234, 255, 0.28)",
      innerLines: false,
    });
    ctx.fillStyle = "rgba(147, 234, 255, 0.12)";
    ctx.fillRect(chestX + 18, chestY + 54, chestW - 36, 10);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(chestX + chestW / 2 - 4, chestY + 44, 8, chestH - 18);
  }

  const crate = getActiveLootCrate(state.run);
  const pulse = clamp(crate?.rareSignalTimer ?? 0, 0, 1);
  if (pulse > 0) {
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = `rgba(246, 233, 138, ${0.08 + pulse * 0.18})`;
    ctx.fillRect(x, y, width, height);
  }

  ctx.restore();
}

function drawLootCell(ctx, theme, item, selected, x, y, size) {
  const visible = Boolean(item?.revealed || item?.looted);
  const meta = visible ? getLootRarityMeta(item.rarity) : null;
  const progress = item?.looted
    ? 1
    : clamp((item?.transferProgress ?? item?.lootProgress ?? 0) / Math.max(0.1, item?.lootTime ?? 0.6), 0, 1);
  const revealFlash = clamp(item?.revealFlash ?? 0, 0, 1);
  const blocked = clamp(item?.blockedTimer ?? 0, 0, 1);

  drawBeveledPanel(ctx, theme, x, y, size, size, {
    cut: 10,
    fill: visible ? "rgba(8, 15, 24, 0.82)" : "rgba(255,255,255,0.035)",
    stroke: selected && visible ? meta.color : "rgba(255,255,255,0.13)",
    innerLines: false,
  });

  if (selected && visible) {
    ctx.fillStyle = meta.glow;
    ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
  }
  if (revealFlash > 0) {
    ctx.fillStyle = `rgba(147, 234, 255, ${0.12 + revealFlash * 0.28})`;
    ctx.fillRect(x + 2, y + 2, size - 4, size - 4);
  }

  if (!visible) {
    ctx.strokeStyle = "rgba(147, 234, 255, 0.12)";
    ctx.lineWidth = 1;
    for (let offset = -size; offset < size; offset += 15) {
      ctx.beginPath();
      ctx.moveTo(x + offset, y + size);
      ctx.lineTo(x + offset + size, y);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.26)";
    ctx.font = "700 20px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("?", x + size / 2, y + size / 2 + 8);
    ctx.textAlign = "left";
    return;
  }

  ctx.fillStyle = meta.glow;
  ctx.fillRect(x + 11, y + 12, size - 22, size - 24);
  ctx.fillStyle = meta.color;
  ctx.beginPath();
  ctx.moveTo(x + size / 2, y + 17);
  ctx.lineTo(x + size - 18, y + size / 2);
  ctx.lineTo(x + size / 2, y + size - 20);
  ctx.lineTo(x + 18, y + size / 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = item.looted ? "rgba(255,255,255,0.36)" : meta.color;
  ctx.fillRect(x + 8, y + size - 9, (size - 16) * progress, 4);

  ctx.fillStyle = blocked > 0 ? "#ff9fb4" : "rgba(255,255,255,0.72)";
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillText(item.looted ? "PACK" : `x${item.quantity ?? 1}`, x + 8, y + 14);

  ctx.textAlign = "right";
  ctx.fillStyle = meta.color;
  ctx.fillText(String(item.rarity || "").toUpperCase().slice(0, 1), x + size - 8, y + 14);
  ctx.textAlign = "left";
}

function drawBackpackCell(ctx, theme, item, x, y, size) {
  const hasItem = Boolean(item);
  const meta = hasItem ? getLootRarityMeta(item.rarity) : null;
  drawBeveledPanel(ctx, theme, x, y, size, size, {
    cut: 10,
    fill: hasItem ? "rgba(8, 15, 24, 0.78)" : "rgba(255,255,255,0.03)",
    stroke: hasItem ? meta.color : "rgba(255,255,255,0.1)",
    innerLines: false,
  });
  if (!hasItem) {
    return;
  }

  ctx.fillStyle = meta.glow;
  ctx.fillRect(x + 9, y + 9, size - 18, size - 24);
  ctx.fillStyle = meta.color;
  ctx.beginPath();
  ctx.roundRect?.(x + 22, y + 17, size - 44, size - 38, 6);
  if (ctx.roundRect) {
    ctx.fill();
  } else {
    ctx.fillRect(x + 22, y + 17, size - 44, size - 38);
  }
  ctx.fillStyle = "rgba(255,255,255,0.76)";
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillText(item.name.slice(0, 10), x + 8, y + size - 8);
}

function drawLootDetailCompact(ctx, theme, item, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 16,
    fill: "rgba(5, 12, 18, 0.74)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });

  if (!item || !item.revealed) {
    ctx.fillStyle = theme.textMute;
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    ctx.fillText("ITEM DETAIL", x + 22, y + 30);
    ctx.fillStyle = theme.textDim;
    ctx.font = "15px 'Segoe UI', sans-serif";
    ctx.fillText("Scanning container...", x + 22, y + 66);
    return;
  }

  const meta = getLootRarityMeta(item.rarity);
  const progress = item.looted
    ? 1
    : clamp((item.transferProgress ?? item.lootProgress ?? 0) / Math.max(0.1, item.lootTime ?? 0.6), 0, 1);

  ctx.fillStyle = meta.color;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(meta.label, x + 22, y + 30);
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 22px 'Segoe UI', sans-serif";
  ctx.fillText(item.name, x + 22, y + 64);

  ctx.fillStyle = theme.textDim;
  ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText(`TYPE  ${String(item.type || "item").toUpperCase()}`, x + 22, y + 102);
  ctx.fillText(`VALUE ${Math.round(item.value ?? 0)}`, x + 22, y + 126);
  ctx.fillText(`WEIGHT ${Number(item.weight ?? 1).toFixed(1)}kg`, x + 22, y + 150);

  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(x + 22, y + height - 36, width - 44, 7);
  ctx.fillStyle = item.looted ? "rgba(255,255,255,0.4)" : meta.color;
  ctx.fillRect(x + 22, y + height - 36, (width - 44) * progress, 7);
}

function drawLootOverlayV2(ctx, state, data, theme) {
  const run = state.run;
  const crate = getActiveLootCrate(run);
  if (!crate) {
    return;
  }

  const rareSignal = clamp(run.loot?.rareSignalTimer ?? 0, 0, 1);
  const searchProgress = clamp((crate.searchProgress ?? 0) / Math.max(0.1, crate.searchTime ?? 1), 0, 1);
  const selectedItem = crate.items[run.loot.selectedIndex] || null;
  const remaining = crate.items.filter((item) => !item.looted).length;

  ctx.save();
  ctx.fillStyle = "rgba(1, 5, 10, 0.58)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const haze = ctx.createRadialGradient(760, 280, 120, 760, 280, 720);
  haze.addColorStop(0, "rgba(76, 118, 150, 0.16)");
  haze.addColorStop(0.55, "rgba(6, 12, 20, 0.34)");
  haze.addColorStop(1, "rgba(0, 0, 0, 0.42)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  if (rareSignal > 0) {
    ctx.strokeStyle = `rgba(246, 233, 138, ${0.2 + rareSignal * 0.42})`;
    ctx.lineWidth = 3 + rareSignal * 5;
    ctx.strokeRect(28, 28, SCREEN_WIDTH - 56, SCREEN_HEIGHT - 56);
  }

  const artX = 30;
  const artY = 58;
  const artW = 330;
  const artH = 616;
  drawLootRummageArt(ctx, state, data, theme, artX, artY, artW, artH);

  const containerX = 386;
  const containerY = 82;
  const containerW = 298;
  const containerH = 276;
  drawBeveledPanel(ctx, theme, containerX, containerY, containerW, containerH, {
    cut: 18,
    fill: "rgba(5, 11, 18, 0.78)",
    stroke: "rgba(147, 234, 255, 0.16)",
    innerLines: false,
  });
  drawLootPanelTitle(ctx, theme, "CONTAINER", `${remaining}/${crate.items.length}`, containerX + 22, containerY + 36, containerW - 44);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(containerX + 22, containerY + 55, containerW - 44, 6);
  ctx.fillStyle = crate.scanComplete ? theme.accentSecondary : theme.accent;
  ctx.fillRect(containerX + 22, containerY + 55, (containerW - 44) * searchProgress, 6);

  const cellSize = 56;
  const cellGap = 10;
  const gridX = containerX + 22;
  const gridY = containerY + 82;
  const slots = Math.max(8, crate.items.length);
  for (let index = 0; index < slots; index += 1) {
    const item = crate.items[index];
    const column = index % 4;
    const row = Math.floor(index / 4);
    drawLootCell(
      ctx,
      theme,
      item || { revealed: false, looted: false },
      index === run.loot.selectedIndex,
      gridX + column * (cellSize + cellGap),
      gridY + row * (cellSize + cellGap),
      cellSize
    );
  }

  const detailX = 386;
  const detailY = 384;
  const detailW = 298;
  const detailH = 290;
  drawLootDetailCompact(ctx, theme, selectedItem, detailX, detailY, detailW, detailH);

  const packX = 710;
  const packY = 82;
  const packW = 538;
  const packH = 592;
  drawBeveledPanel(ctx, theme, packX, packY, packW, packH, {
    cut: 20,
    fill: "rgba(4, 10, 16, 0.82)",
    stroke: "rgba(147, 234, 255, 0.16)",
    glow: rareSignal > 0,
    innerLines: false,
  });

  const capacity = Math.max(1, run.lootCapacity ?? 16);
  const weightRatio = clamp((run.lootWeight ?? 0) / capacity, 0, 1);
  drawLootPanelTitle(ctx, theme, "BACKPACK", `${run.lootInventory.length}/16`, packX + 26, packY + 38, packW - 52);
  ctx.fillStyle = "rgba(255,255,255,0.09)";
  ctx.fillRect(packX + 26, packY + 58, packW - 52, 7);
  ctx.fillStyle = weightRatio > 0.82 ? "#ff9fb4" : theme.accentSecondary;
  ctx.fillRect(packX + 26, packY + 58, (packW - 52) * weightRatio, 7);
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(`${Number(run.lootWeight ?? 0).toFixed(1)} / ${capacity.toFixed(1)}kg`, packX + 26, packY + 84);

  const packGridX = packX + 26;
  const packGridY = packY + 112;
  const packCell = 72;
  const packGap = 12;
  for (let index = 0; index < 16; index += 1) {
    const column = index % 4;
    const row = Math.floor(index / 4);
    drawBackpackCell(
      ctx,
      theme,
      run.lootInventory[index],
      packGridX + column * (packCell + packGap),
      packGridY + row * (packCell + packGap),
      packCell
    );
  }

  const sideX = packX + 380;
  const sideY = packY + 112;
  drawLootPanelTitle(ctx, theme, "QUICK", "4/4", sideX, sideY - 10, 120);
  for (let index = 0; index < 4; index += 1) {
    drawBackpackCell(ctx, theme, run.lootInventory[index + 16], sideX, sideY + index * 78, 66);
  }
  drawLootPanelTitle(ctx, theme, "SAFE", "0/1", sideX, sideY + 348, 120);
  drawBackpackCell(ctx, theme, null, sideX, sideY + 374, 66);

  ctx.restore();
}

function drawEntity(ctx, entity, palette, label) {
  if (isEntityDisabled(entity) || entity.state === "released") {
    return;
  }
  const bodyColor = entity.hitFlash > 0 ? palette.flash : palette.body;
  ctx.fillStyle = bodyColor;
  ctx.fillRect(entity.x, entity.y, entity.width, entity.height);
  ctx.fillStyle = palette.eye;
  ctx.fillRect(entity.x + (entity.facing === 1 ? entity.width - 16 : 6), entity.y + 16, 10, 10);
  ctx.fillStyle = palette.trim;
  ctx.fillRect(entity.x + 10, entity.y + entity.height - 14, entity.width - 20, 6);
  if (label) {
    ctx.fillStyle = "#ede7d7";
    ctx.font = "13px 'Segoe UI', sans-serif";
    ctx.fillText(label, entity.x - 6, entity.y - 10);
  }
}

function isHumanoidDrawable(entity) {
  return Boolean(
    entity &&
    !entity.dead &&
    entity.state !== "dead" &&
    entity.state !== "escaped" &&
    entity.state !== "released"
  );
}

function isMeleeBruteEnemyRender(enemy) {
  return Boolean(
    enemy &&
    (
      enemy.attackPattern === "melee" ||
      enemy.meleeEnemy === true ||
      enemy.visualKind === "meleeBrute" ||
      enemy.enemyKind === "meleeBrute"
    )
  );
}

function isMeleeBruteVaultGatedRender(enemy) {
  return isMeleeBruteEnemyRender(enemy) && enemy.activateOnVault !== false;
}

function isMeleeBruteVaultActivatedRender(run, enemy) {
  if (!isMeleeBruteVaultGatedRender(enemy)) {
    return true;
  }
  const vault = run?.vaultEscape;
  return Boolean(
    vault?.active ||
    vault?.lockdownActive ||
    vault?.completed ||
    vault?.doorId
  );
}

function drawCompactHumanoidStatusBars(ctx, enemy, triggerLimit = 4.5) {
  const hpRatio = clamp((enemy.hp ?? enemy.maxHp ?? 100) / Math.max(1, enemy.maxHp ?? 100), 0, 1);
  const staggerRatio = clamp((enemy.stagger ?? 0) / Math.max(1, enemy.staggerMax ?? 100), 0, 1);
  const triggerRatio = clamp((enemy.trigger ?? 0) / Math.max(0.001, triggerLimit), 0, 1);
  const breakActive = (enemy.staggerBreakTimer ?? 0) > 0;
  const barX = enemy.x;
  const barW = enemy.width;

  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(barX, enemy.y - 18, barW, 4);
  ctx.fillStyle = "#dce7ec";
  ctx.fillRect(barX, enemy.y - 18, barW * hpRatio, 4);
  if (staggerRatio > 0.02 || breakActive) {
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(barX, enemy.y - 12, barW, 3);
    ctx.fillStyle = breakActive ? "#e7f47e" : "rgba(231, 244, 126, 0.86)";
    ctx.fillRect(barX, enemy.y - 12, barW * (breakActive ? 1 : staggerRatio), 3);
  }
  if (triggerRatio > 0.02) {
    ctx.fillStyle = "rgba(255, 190, 102, 0.84)";
    ctx.fillRect(barX, enemy.y - 7, barW * triggerRatio, 3);
  }
}

function drawMeleeBruteEnemy(ctx, enemy, data, run) {
  const assetKey = enemy.spriteAssetKey || enemy.artAssetKey || "meleeBruteEnemy";
  const image = getImageAsset(enemy.spriteSrc || data?.art?.[assetKey]?.src);
  const cx = enemy.x + enemy.width * 0.5;
  const footY = enemy.y + enemy.height;
  const hitFlash = enemy.hitFlash > 0;
  const dormant = !isMeleeBruteVaultActivatedRender(run, enemy);

  ctx.save();
  ctx.fillStyle = dormant ? "rgba(0,0,0,0.18)" : "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(cx, footY - 3, enemy.width * 0.58, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  if (image && image.complete && image.naturalWidth) {
    const facing = Math.sign(enemy.facing || -1) || -1;
    const sourceFacing = Math.sign(enemy.sourceFacing ?? -1) || -1;
    const smoothing = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.filter = dormant
      ? "grayscale(1) contrast(0.92) brightness(0.62)"
      : hitFlash
        ? "brightness(1.7)"
        : "none";
    ctx.translate(cx, footY);
    ctx.scale(facing === sourceFacing ? 1 : -1, 1);
    ctx.drawImage(image, -enemy.width * 0.5, -enemy.height, enemy.width, enemy.height);
    ctx.filter = "none";
    ctx.imageSmoothingEnabled = smoothing;
  } else {
    const body = dormant ? "#6f7376" : hitFlash ? "#f8fbfd" : "#b69125";
    ctx.fillStyle = body;
    ctx.strokeStyle = "rgba(45,35,16,0.75)";
    ctx.lineWidth = 2;
    ctx.fillRect(enemy.x + enemy.width * 0.1, enemy.y + enemy.height * 0.08, enemy.width * 0.8, enemy.height * 0.62);
    ctx.strokeRect(enemy.x + enemy.width * 0.1, enemy.y + enemy.height * 0.08, enemy.width * 0.8, enemy.height * 0.62);
    ctx.fillStyle = dormant ? "#4e5356" : "#6f5b20";
    ctx.fillRect(enemy.x + enemy.width * 0.08, enemy.y + enemy.height * 0.72, enemy.width * 0.34, enemy.height * 0.22);
    ctx.fillRect(enemy.x + enemy.width * 0.58, enemy.y + enemy.height * 0.72, enemy.width * 0.34, enemy.height * 0.22);
  }
  ctx.restore();

  if (!dormant) {
    drawCompactHumanoidStatusBars(ctx, enemy, 1);
  }
  return true;
}

function drawHumanoidEnemy(ctx, enemy, data, run) {
  if (!isHumanoidDrawable(enemy)) {
    return;
  }

  if (isMeleeBruteEnemyRender(enemy) && drawMeleeBruteEnemy(ctx, enemy, data, run)) {
    return;
  }

  const cx = enemy.x + enemy.width * 0.5;
  const hitFlash = enemy.hitFlash > 0;
  const resolved = enemy.state === "disabled" || enemy.state === "surrendered" || enemy.state === "dealt";
  const coat = hitFlash ? "#f3f6f7" : resolved ? "#5b6063" : enemy.active ? "#34383d" : "#4b5055";
  const line = enemy.active ? "rgba(255, 118, 132, 0.7)" : "rgba(255,255,255,0.28)";

  if (enemy.state === "knockedDown") {
    const baseY = enemy.y + enemy.height - 10;
    const exhaustion = enemy.exhaustionHits ?? 0;
    const exhaustionLimit = Math.max(1, enemy.exhaustionLimit ?? 2);
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 8, enemy.width * 0.92, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(cx, baseY - 18);
    ctx.scale(enemy.facing === -1 ? -1 : 1, 1);
    ctx.strokeStyle = hitFlash ? "#ffffff" : "rgba(220,224,226,0.82)";
    ctx.fillStyle = hitFlash ? "#ffffff" : "#3f444a";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-34, 6);
    ctx.lineTo(26, -1);
    ctx.lineTo(44, 8);
    ctx.stroke();

    ctx.fillStyle = hitFlash ? "#ffffff" : "#c8c9c6";
    ctx.beginPath();
    ctx.arc(46, -6, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = hitFlash ? "#ffffff" : "rgba(255,118,132,0.64)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(2, 4);
    ctx.lineTo(-28, 24);
    ctx.moveTo(-14, 4);
    ctx.lineTo(-45, 20);
    ctx.stroke();

    ctx.restore();

    drawBeveledPanel(ctx, { font: "700 12px 'Segoe UI', sans-serif" }, enemy.x - 9, enemy.y - 24, enemy.width + 18, 22, {
      fill: "rgba(8, 10, 14, 0.62)",
      stroke: "rgba(255,255,255,0.2)",
      cut: 5,
      innerLines: false,
    });
    ctx.fillStyle = "rgba(245,248,251,0.82)";
    ctx.font = "700 11px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(`탈진 ${exhaustion}/${exhaustionLimit}`, cx, enemy.y - 9);
    return;
  }

  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(cx, enemy.y + enemy.height + 5, enemy.width * 0.48, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(cx, resolved ? enemy.y + 24 : enemy.y);
  ctx.scale(enemy.facing === -1 ? -1 : 1, 1);
  if (enemy.state === "disabled") {
    ctx.rotate(-0.82);
  }

  ctx.fillStyle = hitFlash ? "#ffffff" : "#c8c9c6";
  ctx.beginPath();
  ctx.arc(0, 16, 15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = coat;
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-22, 34);
  ctx.lineTo(22, 34);
  ctx.lineTo(18, 78);
  ctx.lineTo(8, 104);
  ctx.lineTo(-8, 104);
  ctx.lineTo(-18, 78);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = resolved ? "rgba(220,220,220,0.56)" : line;
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(20, 48);
  ctx.lineTo(resolved ? 33 : 43, resolved ? 80 : 58);
  ctx.lineTo(resolved ? 42 : 52, resolved ? 88 : 55);
  ctx.stroke();

  ctx.strokeStyle = "rgba(230,230,230,0.84)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-8, 102);
  ctx.lineTo(-16, 132);
  ctx.moveTo(8, 102);
  ctx.lineTo(16, 132);
  ctx.stroke();
  ctx.restore();

  const hpRatio = clamp((enemy.hp ?? enemy.maxHp ?? 100) / Math.max(1, enemy.maxHp ?? 100), 0, 1);
  const staggerRatio = clamp((enemy.stagger ?? 0) / Math.max(1, enemy.staggerMax ?? 100), 0, 1);
  const triggerRatio = clamp((enemy.trigger ?? 0) / 4.5, 0, 1);
  const breakActive = (enemy.staggerBreakTimer ?? 0) > 0;
  const barX = enemy.x;
  const barW = enemy.width;

  if (breakActive) {
    ctx.save();
    ctx.fillStyle = "rgba(8, 10, 14, 0.72)";
    ctx.fillRect(enemy.x + enemy.width * 0.5 - 25, enemy.y - 34, 50, 14);
    ctx.fillStyle = "#e7f47e";
    ctx.font = "800 10px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("BREAK", enemy.x + enemy.width * 0.5, enemy.y - 23);
    ctx.restore();
  }

  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(barX, enemy.y - 18, barW, 4);
  ctx.fillStyle = "#dce7ec";
  ctx.fillRect(barX, enemy.y - 18, barW * hpRatio, 4);
  if (staggerRatio > 0.02 || breakActive) {
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(barX, enemy.y - 12, barW, 3);
    ctx.fillStyle = breakActive ? "#e7f47e" : "rgba(231, 244, 126, 0.86)";
    ctx.fillRect(barX, enemy.y - 12, barW * (breakActive ? 1 : staggerRatio), 3);
  }
  if (triggerRatio > 0.02) {
    ctx.fillStyle = "rgba(255, 88, 104, 0.78)";
    ctx.fillRect(barX, enemy.y - 7, barW * triggerRatio, 3);
  }
}

function drawHumanoidEnemies(ctx, run, data) {
  (run.humanoidEnemies || []).forEach((enemy) => drawHumanoidEnemy(ctx, enemy, data, run));
}

function drawHostileCrow(ctx, run, crow) {
  const cx = crow.x + crow.width * 0.5;
  const cy = crow.y + crow.height * 0.5;
  const time = run.time ?? 0;
  const flap = Math.sin(time * (crow.flapRate ?? 13) + crow.bobSeed);
  const diveActive = crow.diveTimer > 0;
  const hitFlash = crow.hitFlash > 0;
  const speedAngle = clamp((crow.vy ?? 0) / 900, -0.45, 0.45);
  const bodyColor = hitFlash ? "#f8fbfd" : diveActive ? "#05070b" : "#071018";
  const wingColor = hitFlash ? "#dff6ff" : "#03070d";
  const featherColor = hitFlash ? "#f6fbff" : "#101a25";
  const eyeColor = diveActive ? "#ff7892" : "#87e1ff";
  const wingReach = 34 + Math.max(0, -flap) * 14;
  const wingLift = -10 - flap * 22;
  const wingDrop = 11 + flap * 10;

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = `rgba(7, 12, 20, ${diveActive ? 0.2 : 0.14})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy + crow.height * 0.34, crow.width * 0.52, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(crow.facing === -1 ? -1 : 1, 1);
  ctx.rotate(speedAngle + (diveActive ? -0.08 : 0));

  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = featherColor;
  ctx.globalAlpha = 0.82;
  ctx.beginPath();
  ctx.moveTo(-24, 4);
  ctx.lineTo(-42, -2);
  ctx.lineTo(-36, 8);
  ctx.lineTo(-48, 12);
  ctx.lineTo(-24, 14);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = wingColor;
  ctx.beginPath();
  ctx.moveTo(-6, -4);
  ctx.bezierCurveTo(-24, wingLift - 6, -wingReach, wingLift, -wingReach - 12, wingDrop);
  ctx.bezierCurveTo(-wingReach * 0.62, wingDrop + 6, -20, 12, -2, 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.ellipse(2, 2, 26, 15, -0.08, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = wingColor;
  ctx.beginPath();
  ctx.moveTo(2, -4);
  ctx.bezierCurveTo(18, wingLift - 8, 34 + wingReach * 0.44, wingLift + 3, 38 + wingReach * 0.34, wingDrop + 4);
  ctx.bezierCurveTo(24, wingDrop + 10, 10, 13, 0, 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = bodyColor;
  ctx.beginPath();
  ctx.ellipse(24, -4, 12, 10, 0.18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = diveActive ? "#ff7892" : "#1f2e3a";
  ctx.beginPath();
  ctx.moveTo(35, -5);
  ctx.lineTo(47, -1);
  ctx.lineTo(35, 3);
  ctx.closePath();
  ctx.fill();

  ctx.shadowColor = diveActive ? "rgba(255, 120, 146, 0.9)" : "rgba(135, 225, 255, 0.9)";
  ctx.shadowBlur = diveActive ? 12 : 8;
  ctx.fillStyle = eyeColor;
  ctx.beginPath();
  ctx.arc(28, -7, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = diveActive ? "rgba(255, 120, 146, 0.58)" : "rgba(135, 225, 255, 0.42)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.quadraticCurveTo(10, -8, 24, -4);
  ctx.stroke();

  if (diveActive) {
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = "rgba(135, 225, 255, 0.36)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-28, 9);
    ctx.lineTo(-54, 16);
    ctx.stroke();
  }

  ctx.restore();

  if (crow.hp < crow.maxHp && crow.hp > 0) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(crow.x + 5, crow.y - 10, crow.width - 10, 4);
    ctx.fillStyle = "#87e1ff";
    ctx.fillRect(crow.x + 5, crow.y - 10, (crow.width - 10) * (crow.hp / crow.maxHp), 4);
  }
}

function drawHostileDrones(ctx, run) {
  (run.hostileDrones || []).forEach((drone) => {
    if (isEntityDisabled(drone) || drone.dead) {
      return;
    }
    if (drone.visualKind === "crow") {
      drawHostileCrow(ctx, run, drone);
      return;
    }

    const cx = drone.x + drone.width * 0.5;
    const cy = drone.y + drone.height * 0.5;
    const pulse = 0.5 + Math.sin((run.time ?? 0) * 8 + drone.bobSeed) * 0.5;
    const isFlyingRanged = drone.visualKind === "flyingRanged";
    const bodyColor = drone.hitFlash > 0
      ? "#f8fbfd"
      : isFlyingRanged
        ? (drone.active ? "#173748" : "#203747")
        : drone.active ? "#17283a" : "#243646";
    const glowColor = drone.active ? "rgba(135, 225, 255, 0.72)" : "rgba(147, 234, 255, 0.36)";

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = `rgba(135, 225, 255, ${0.12 + pulse * 0.06})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, drone.width * 0.72, drone.height * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(drone.facing === -1 ? -1 : 1, 1);

    ctx.fillStyle = "rgba(5, 12, 20, 0.5)";
    ctx.beginPath();
    ctx.ellipse(0, 10, drone.width * 0.44, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (isFlyingRanged) {
      ctx.moveTo(-drone.width * 0.45, 0);
      ctx.lineTo(-drone.width * 0.12, -drone.height * 0.4);
      ctx.lineTo(drone.width * 0.42, -drone.height * 0.16);
      ctx.lineTo(drone.width * 0.44, drone.height * 0.14);
      ctx.lineTo(-drone.width * 0.08, drone.height * 0.42);
    } else {
      ctx.moveTo(-drone.width * 0.38, -4);
      ctx.lineTo(-drone.width * 0.2, -drone.height * 0.42);
      ctx.lineTo(drone.width * 0.32, -drone.height * 0.34);
      ctx.lineTo(drone.width * 0.48, 0);
      ctx.lineTo(drone.width * 0.24, drone.height * 0.34);
      ctx.lineTo(-drone.width * 0.34, drone.height * 0.28);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#87e1ff";
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = drone.active ? 14 : 8;
    ctx.beginPath();
    ctx.ellipse(drone.width * 0.2, -1, 10, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(135, 225, 255, 0.86)";
    ctx.fillRect(-drone.width * 0.18, -drone.height * 0.2, 18, 4);
    if (isFlyingRanged) {
      ctx.strokeStyle = `rgba(147, 234, 255, ${0.42 + pulse * 0.28})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-drone.width * 0.16, drone.height * 0.05);
      ctx.lineTo(-drone.width * 0.7, -drone.height * 0.22);
      ctx.moveTo(drone.width * 0.12, drone.height * 0.05);
      ctx.lineTo(drone.width * 0.68, -drone.height * 0.22);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(135, 225, 255, ${0.35 + pulse * 0.3})`;
    ctx.beginPath();
    ctx.moveTo(-drone.width * 0.44, 0);
    ctx.lineTo(-drone.width * 0.64, -8);
    ctx.lineTo(-drone.width * 0.64, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    if (drone.hp < drone.maxHp && drone.hp > 0) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
      ctx.fillRect(drone.x, drone.y - 10, drone.width, 4);
      ctx.fillStyle = "#87e1ff";
      ctx.fillRect(drone.x, drone.y - 10, drone.width * (drone.hp / drone.maxHp), 4);
    }
  });
}

function drawDroneTelegraphs(ctx, run) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineCap = "round";
  (run.hostileDrones || []).forEach((drone) => {
    if (isEntityDisabled(drone) || drone.dead || !(drone.aimTimer > 0)) {
      return;
    }

    const duration = Math.max(0.001, drone.aimDuration || drone.telegraphDuration || 0.58);
    const charge = clamp(1 - drone.aimTimer / duration, 0, 1);
    const flicker = 0.7 + Math.sin((run.time ?? 0) * 48) * 0.18;
    const startX = drone.aimStartX;
    const startY = drone.aimStartY;
    const endX = drone.aimEndX;
    const endY = drone.aimEndY;

    ctx.setLineDash([14, 10]);
    ctx.lineDashOffset = -(run.time ?? 0) * 160;
    ctx.strokeStyle = `rgba(255, 105, 142, ${(0.18 + charge * 0.48) * flicker})`;
    ctx.lineWidth = 2 + charge * 4;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = `rgba(135, 225, 255, ${0.24 + charge * 0.48})`;
    ctx.lineWidth = 1.2 + charge * 1.8;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${0.12 + charge * 0.34})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(endX, endY, 10 + charge * 10, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.restore();
}

function drawEnemyShots(ctx, run) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  (run.enemyShots || []).forEach((shot) => {
    if (shot.type === "beam") {
      const duration = Math.max(0.001, shot.duration || shot.life || 0.12);
      const lifeRatio = clamp(shot.life / duration, 0, 1);
      const coreAlpha = 0.45 + lifeRatio * 0.5;

      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(135, 225, 255, 0.82)";
      ctx.shadowBlur = 22;
      ctx.strokeStyle = `rgba(38, 191, 255, ${0.18 + lifeRatio * 0.3})`;
      ctx.lineWidth = 16 * lifeRatio + 8;
      ctx.beginPath();
      ctx.moveTo(shot.startX, shot.startY);
      ctx.lineTo(shot.endX, shot.endY);
      ctx.stroke();

      ctx.shadowBlur = 8;
      ctx.strokeStyle = `rgba(255, 255, 255, ${coreAlpha})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(shot.startX, shot.startY);
      ctx.lineTo(shot.endX, shot.endY);
      ctx.stroke();

      ctx.shadowBlur = 0;
      return;
    }

    const speed = Math.max(1, Math.hypot(shot.vx, shot.vy));
    const dirX = shot.vx / speed;
    const dirY = shot.vy / speed;
    const shotColor = shot.color || "#ff9fb4";
    ctx.strokeStyle = shot.type === "humanoidArc"
      ? "rgba(246, 211, 111, 0.6)"
      : shot.type === "humanoidBullet"
        ? "rgba(255, 190, 102, 0.58)"
        : "rgba(135, 225, 255, 0.52)";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(shot.x - dirX * 24, shot.y - dirY * 24);
    ctx.lineTo(shot.x, shot.y);
    ctx.stroke();

    ctx.fillStyle = shotColor;
    ctx.shadowColor = shot.type === "humanoidArc"
      ? "rgba(246, 211, 111, 0.82)"
      : shot.type === "humanoidBullet"
        ? "rgba(255, 190, 102, 0.82)"
        : "rgba(135, 225, 255, 0.8)";
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(shot.x, shot.y, shot.radius, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

function getRecoilShotPose(player) {
  if (player.slideTimer > 0 && player.onGround) {
    return "slideShot";
  }
  if (!player.recoilShotAirborne) {
    return "recoilShot";
  }
  if (player.recoilShotPitch === -1) {
    return "recoilAirShotUp";
  }
  if (player.recoilShotPitch === 1) {
    return "recoilAirShotDown";
  }
  return "recoilAirShot";
}

function isRecoilDirectionalPose(pose) {
  return pose === "recoilShot"
    || pose === "recoilAirShot"
    || pose === "recoilAirShotUp"
    || pose === "recoilAirShotDown"
    || pose === "slideShot"
    || pose === "recoilFocus"
    || pose === "recoilFocusUp"
    || pose === "recoilFocusDown";
}

function getPlayerPose(player) {
  if (player.recoilShotActive) {
    return getRecoilShotPose(player);
  }
  if (player.recoilSpinTimer > 0 && !player.onGround) {
    return "recoilSpin";
  }
  if (player.recoilFocusActive || (player.recoilFocusBlend ?? 0) > 0.12) {
    if (player.recoilAimPitch === -1) {
      return "recoilFocusUp";
    }
    if (player.recoilAimPitch === 1) {
      return "recoilFocusDown";
    }
    return "recoilFocus";
  }
  if (player.wallRunActive) {
    return "wallRun";
  }
  if (player.braceHolding) {
    return "braceHold";
  }
  if (player.braceReleaseTimer > 0) {
    return "braceRelease";
  }
  if (player.movementState === MOVEMENT_STATES.WALL_JUMP_LOCK) {
    return "wallJump";
  }
  if (player.movementState === MOVEMENT_STATES.ZIPLINE) {
    return "zipLine";
  }
  if (player.movementState === MOVEMENT_STATES.DASH) {
    return "dash";
  }
  if (player.movementState === MOVEMENT_STATES.SLIDE) {
    return "slide";
  }
  if (
    player.movementState === MOVEMENT_STATES.CROUCH ||
    player.movementState === MOVEMENT_STATES.CROUCH_WALK
  ) {
    return "crouch";
  }
  if (player.movementState === MOVEMENT_STATES.WALL_SLIDE) {
    return "wallSlide";
  }
  if (player.movementState === MOVEMENT_STATES.HOVER) {
    return "hover";
  }
  if (player.movementState === MOVEMENT_STATES.FALL) {
    return "fall";
  }
  if (
    player.movementState === MOVEMENT_STATES.JUMP_RISE ||
    player.movementState === MOVEMENT_STATES.WALL_JUMP_LOCK
  ) {
    return "jump";
  }
  if (player.onGround && player.sprintActive && Math.abs(player.vx) > 36) {
    return "sprint";
  }
  if (player.onGround && Math.abs(player.vx) > 36) {
    return "run";
  }
  return "idle";
}

function getPlayerPoseConfig(data, pose) {
  const renderConfig = data.player?.render || {};
  const fallbackAssetKey = renderConfig.fallbackAssetKey || "playerSide";
  const poseMap = {
    idle: {
      assetKey: renderConfig.idleAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.idleWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.idleHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.idleAnchorX ?? 0.28,
    },
    run: {
      assetKey: renderConfig.runAssetKey || renderConfig.idleAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.runWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.runHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.runAnchorX ?? 0.16,
    },
    sprint: {
      assetKey: renderConfig.sprintAssetKey || renderConfig.runAssetKey || renderConfig.idleAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.sprintWidthRatio ?? renderConfig.runWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.sprintHeightRatio ?? renderConfig.runHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.sprintAnchorX ?? renderConfig.runAnchorX ?? 0.18,
    },
    zipLine: {
      assetKey: renderConfig.zipLineAssetKey || renderConfig.sprintAssetKey || renderConfig.runAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.zipLineWidthRatio ?? renderConfig.sprintWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.zipLineHeightRatio ?? renderConfig.sprintHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.zipLineAnchorX ?? renderConfig.sprintAnchorX ?? 0.42,
      footAnchorY: renderConfig.zipLineFootAnchorY ?? renderConfig.footAnchorY ?? 0.86,
    },
    jump: {
      assetKey: renderConfig.jumpAssetKey || renderConfig.idleAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.jumpWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.jumpHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.jumpAnchorX ?? 0.48,
    },
    fall: {
      assetKey: renderConfig.fallAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.fallWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.fallHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.fallAnchorX ?? 0.46,
    },
    hover: {
      assetKey: renderConfig.hoverAssetKey || renderConfig.fallAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.hoverWidthRatio ?? renderConfig.fallWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.hoverHeightRatio ?? renderConfig.fallHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.hoverAnchorX ?? renderConfig.fallAnchorX ?? 0.44,
      footAnchorY: renderConfig.hoverFootAnchorY ?? renderConfig.footAnchorY ?? 0.76,
      sourceFacing: renderConfig.hoverSourceFacing ?? 1,
    },
    dash: {
      assetKey: renderConfig.dashAssetKey || renderConfig.runAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.dashWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.dashHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.dashAnchorX ?? 0.34,
    },
    crouch: {
      assetKey: renderConfig.crouchAssetKey || renderConfig.idleAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.crouchWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.crouchHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.crouchAnchorX ?? 0.48,
    },
    slide: {
      assetKey: renderConfig.slideAssetKey || renderConfig.crouchAssetKey || renderConfig.dashAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.slideWidthRatio ?? renderConfig.crouchWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.slideHeightRatio ?? renderConfig.crouchHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.slideAnchorX ?? renderConfig.crouchAnchorX ?? 0.42,
    },
    slideShot: {
      assetKey: renderConfig.slideShotAssetKey || renderConfig.slideAssetKey || renderConfig.recoilShotAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.slideShotWidthRatio ?? renderConfig.slideWidthRatio ?? renderConfig.crouchWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.slideShotHeightRatio ?? renderConfig.slideHeightRatio ?? renderConfig.crouchHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.slideShotAnchorX ?? renderConfig.slideAnchorX ?? 0.36,
    },
    recoilShot: {
      assetKey: renderConfig.recoilShotAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilShotWidthRatio ?? renderConfig.jumpWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilShotHeightRatio ?? renderConfig.jumpHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilShotAnchorX ?? renderConfig.jumpAnchorX ?? 0.38,
    },
    recoilAirShot: {
      assetKey: renderConfig.recoilAirShotAssetKey || renderConfig.recoilShotAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilAirShotWidthRatio ?? renderConfig.recoilShotWidthRatio ?? renderConfig.jumpWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilAirShotHeightRatio ?? renderConfig.recoilShotHeightRatio ?? renderConfig.jumpHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilAirShotAnchorX ?? renderConfig.recoilShotAnchorX ?? renderConfig.jumpAnchorX ?? 0.38,
    },
    recoilAirShotUp: {
      assetKey: renderConfig.recoilAirShotUpAssetKey || renderConfig.recoilFocusUpAssetKey || renderConfig.recoilShotAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilAirShotUpWidthRatio ?? renderConfig.recoilFocusUpWidthRatio ?? renderConfig.recoilShotWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilAirShotUpHeightRatio ?? renderConfig.recoilFocusUpHeightRatio ?? renderConfig.recoilShotHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilAirShotUpAnchorX ?? renderConfig.recoilFocusUpAnchorX ?? renderConfig.recoilShotAnchorX ?? 0.34,
    },
    recoilAirShotDown: {
      assetKey: renderConfig.recoilAirShotDownAssetKey || renderConfig.recoilFocusDownAssetKey || renderConfig.recoilShotAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilAirShotDownWidthRatio ?? renderConfig.recoilFocusDownWidthRatio ?? renderConfig.recoilShotWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilAirShotDownHeightRatio ?? renderConfig.recoilFocusDownHeightRatio ?? renderConfig.recoilShotHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilAirShotDownAnchorX ?? renderConfig.recoilFocusDownAnchorX ?? renderConfig.recoilShotAnchorX ?? 0.34,
    },
    recoilSpin: {
      assetKey: renderConfig.recoilSpinAssetKey || renderConfig.recoilShotAssetKey || renderConfig.fallAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilSpinWidthRatio ?? renderConfig.recoilShotWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilSpinHeightRatio ?? renderConfig.recoilShotHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilSpinAnchorX ?? 0.5,
      footAnchorY: renderConfig.recoilSpinFootAnchorY ?? renderConfig.footAnchorY ?? 0.8,
      frameCount: renderConfig.recoilSpinFrameCount ?? 4,
      loopCount: renderConfig.recoilSpinLoopCount ?? 1,
      sourceFacing: renderConfig.recoilSpinSourceFacing ?? 1,
    },
    recoilFocus: {
      assetKey: renderConfig.recoilFocusAssetKey || renderConfig.recoilShotAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilFocusWidthRatio ?? renderConfig.recoilShotWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilFocusHeightRatio ?? renderConfig.recoilShotHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilFocusAnchorX ?? renderConfig.recoilShotAnchorX ?? 0.34,
    },
    recoilFocusUp: {
      assetKey: renderConfig.recoilFocusUpAssetKey || renderConfig.recoilFocusAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilFocusUpWidthRatio ?? renderConfig.recoilFocusWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilFocusUpHeightRatio ?? renderConfig.recoilFocusHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilFocusUpAnchorX ?? renderConfig.recoilFocusAnchorX ?? 0.34,
    },
    recoilFocusDown: {
      assetKey: renderConfig.recoilFocusDownAssetKey || renderConfig.recoilFocusAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.recoilFocusDownWidthRatio ?? renderConfig.recoilFocusWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.recoilFocusDownHeightRatio ?? renderConfig.recoilFocusHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.recoilFocusDownAnchorX ?? renderConfig.recoilFocusAnchorX ?? 0.34,
    },
    wallJump: {
      assetKey: renderConfig.wallJumpAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.wallJumpWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.wallJumpHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.wallJumpAnchorX ?? 0.34,
    },
    wallSlide: {
      assetKey: renderConfig.wallSlideAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.wallSlideWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.wallSlideHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.wallSlideAnchorX ?? 0.38,
    },
    wallRun: {
      assetKey: renderConfig.wallRunAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.wallRunWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.wallRunHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.wallRunAnchorX ?? 0.34,
    },
    braceHold: {
      assetKey: renderConfig.braceHoldAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.braceHoldWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.braceHoldHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.braceHoldAnchorX ?? 0.38,
    },
    braceRelease: {
      assetKey: renderConfig.braceReleaseAssetKey || renderConfig.jumpAssetKey || fallbackAssetKey,
      widthRatio: renderConfig.braceReleaseWidthRatio ?? renderConfig.widthRatio ?? 1,
      heightRatio: renderConfig.braceReleaseHeightRatio ?? renderConfig.heightRatio ?? 1,
      anchorX: renderConfig.braceReleaseAnchorX ?? 0.34,
    },
  };

  const config = poseMap[pose] || poseMap.idle;
  return {
    ...config,
    footAnchorY: config.footAnchorY ?? renderConfig[`${pose}FootAnchorY`] ?? renderConfig.footAnchorY ?? 0.978,
    sourceFacing: config.sourceFacing ?? renderConfig[`${pose}SourceFacing`] ?? renderConfig.sourceFacing ?? -1,
  };
}

function getPlayerSpriteFrame(player, data, pose, time = 0) {
  const poseConfig = getPlayerPoseConfig(data, pose);
  const src = data.art?.[poseConfig.assetKey]?.src;
  const image = getImageAsset(src);
  if (!image || !image.complete || !image.naturalWidth) {
    return null;
  }

  let scaleX = 1;
  let scaleY = 1;
  let rotation = 0;
  let yLift = 0;
  const frameCount = Math.max(1, Math.floor(poseConfig.frameCount ?? 1));
  const sourceWidth = image.naturalWidth / frameCount;
  const sourceHeight = image.naturalHeight;
  let sourceX = 0;
  let sourceY = 0;

  if (pose === "idle") {
    yLift = Math.sin(time * 2.2) * 2;
  } else if (pose === "run") {
    yLift = Math.sin(time * 18) * 4;
    rotation = -0.035;
  } else if (pose === "sprint") {
    yLift = Math.sin(time * 24) * 5;
    rotation = -0.055;
    scaleX = 1.03;
    scaleY = 0.98;
  } else if (pose === "jump") {
    rotation = player.movementState === MOVEMENT_STATES.FALL ? 0.05 : -0.06;
    yLift = player.movementState === MOVEMENT_STATES.WALL_JUMP_LOCK ? 4 : 2;
    if (player.movementState === MOVEMENT_STATES.WALL_SLIDE) {
      rotation = player.wallDirection === 1 ? 0.12 : -0.12;
      yLift = 2;
    }
  } else if (pose === "fall") {
    yLift = 1;
  } else if (pose === "hover") {
    yLift = Math.sin(time * 10) * 1.5;
    rotation = player.facing === -1 ? -0.015 : 0.015;
    scaleY = 0.99;
  } else if (pose === "wallJump") {
    yLift = 2;
  } else if (pose === "wallSlide") {
    yLift = 2;
  } else if (pose === "wallRun") {
    yLift = Math.sin(time * 15) * 2;
  } else if (pose === "braceHold") {
    yLift = Math.sin(time * 5) * 1.5;
  } else if (pose === "braceRelease") {
    yLift = 1;
  } else if (pose === "dash") {
    scaleX = 1.04;
    scaleY = 0.96;
    rotation = -0.025;
  } else if (pose === "slide") {
    yLift = -8;
    scaleX = 1.03;
    scaleY = 0.98;
    rotation = 0.015;
  } else if (pose === "slideShot") {
    yLift = -8;
    scaleX = 1.03;
    scaleY = 0.98;
    const aimFacing = player.recoilShotFacing || player.recoilAimFacing || player.facing || 1;
    rotation = aimFacing === -1 ? 0.012 : -0.012;
  } else if (pose === "recoilShot" || pose === "recoilAirShot") {
    yLift = 1;
    const aimFacing = player.recoilShotFacing || player.recoilAimFacing || player.facing || 1;
    rotation = aimFacing === -1 ? 0.035 : -0.035;
  } else if (pose === "recoilAirShotUp") {
    yLift = 1;
    const aimFacing = player.recoilShotFacing || player.recoilAimFacing || player.facing || 1;
    rotation = aimFacing === -1 ? -0.015 : 0.015;
  } else if (pose === "recoilAirShotDown") {
    yLift = 1;
    const aimFacing = player.recoilShotFacing || player.recoilAimFacing || player.facing || 1;
    rotation = aimFacing === -1 ? 0.015 : -0.015;
  } else if (pose === "recoilSpin") {
    yLift = 1;
    const duration = Math.max(0.001, player.recoilSpinDuration || 0.22);
    const progress = Math.max(0, Math.min(0.999, 1 - (player.recoilSpinTimer / duration)));
    const loopCount = Math.max(1, Math.floor(poseConfig.loopCount ?? 1));
    const frameIndex = Math.floor(progress * frameCount * loopCount) % frameCount;
    sourceX = frameIndex * sourceWidth;
  } else if (pose === "recoilFocus") {
    yLift = 1;
    const aimFacing = player.recoilAimFacing || player.facing || 1;
    rotation = aimFacing === -1 ? 0.025 : -0.025;
  } else if (pose === "recoilFocusUp") {
    yLift = 1;
    const aimFacing = player.recoilAimFacing || player.facing || 1;
    rotation = aimFacing === -1 ? -0.015 : 0.015;
  } else if (pose === "recoilFocusDown") {
    yLift = 1;
    const aimFacing = player.recoilAimFacing || player.facing || 1;
    rotation = aimFacing === -1 ? 0.015 : -0.015;
  } else if (pose === "crouch") {
    yLift = -6;
  }

  const imageAspect = sourceWidth / sourceHeight;
  const spriteScale = Math.max(0.1, Number(data.player?.render?.spriteScale ?? 1));
  const drawHeight = Math.max(1, player.height * poseConfig.heightRatio * spriteScale);
  const drawWidth = Math.max(1, drawHeight * imageAspect * poseConfig.widthRatio);

  const footX = player.x + player.width * 0.5;
  const footY = player.y + player.height + yLift;
  const facing = isRecoilDirectionalPose(pose)
    ? (
        pose === "recoilShot" || pose === "recoilAirShot" || pose === "recoilAirShotUp" || pose === "recoilAirShotDown" || pose === "slideShot"
          ? (player.recoilShotFacing || player.recoilAimFacing || player.facing || 1)
          : (player.recoilAimFacing || player.facing || 1)
      )
    : pose === "recoilSpin"
      ? (player.recoilSpinFacing || player.facing || 1)
    : player.facing;
  const anchorX = facing === -1 ? poseConfig.anchorX : 1 - poseConfig.anchorX;

  return {
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    drawWidth,
    drawHeight,
    footX,
    footY,
    anchorX,
    facing,
    footAnchorY: poseConfig.footAnchorY,
    rotation,
    scaleX,
    scaleY,
    sourceFacing: poseConfig.sourceFacing ?? -1,
  };
}

function drawPlayerFrame(ctx, frame, player, options = {}) {
  const {
    alpha = 1,
    fillTint = null,
    glowColor = null,
    glowBlur = 0,
    filter = "none",
  } = options;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.filter = filter;
  ctx.translate(frame.footX, frame.footY);
  const facing = frame.facing || player.facing || 1;
  ctx.rotate(frame.rotation * facing);
  const sourceFacing = frame.sourceFacing ?? -1;
  ctx.scale(facing === sourceFacing ? 1 : -1, 1);
  ctx.scale(frame.scaleX, frame.scaleY);

  if (glowColor && glowBlur > 0) {
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = glowBlur;
  }

  if (Number.isFinite(frame.sourceWidth) && Number.isFinite(frame.sourceHeight)) {
    ctx.drawImage(
      frame.image,
      frame.sourceX ?? 0,
      frame.sourceY ?? 0,
      frame.sourceWidth,
      frame.sourceHeight,
      -frame.drawWidth * frame.anchorX,
      -frame.drawHeight * frame.footAnchorY,
      frame.drawWidth,
      frame.drawHeight
    );
  } else {
    ctx.drawImage(
      frame.image,
      -frame.drawWidth * frame.anchorX,
      -frame.drawHeight * frame.footAnchorY,
      frame.drawWidth,
      frame.drawHeight
    );
  }

  if (fillTint) {
    drawSpriteTint(ctx, frame, fillTint);
  }

  ctx.restore();
}

function drawAfterimages(ctx, run, data) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  run.afterimages.forEach((image) => {
    const alpha = Math.max(0, image.life / 0.18);
    const centerX = image.x + image.width * 0.5 - image.facing * 12;
    const centerY = image.y + image.height * 0.56;
    const trailWidth = 26 + alpha * 24;
    const trailHeight = 40 + alpha * 18;

    ctx.globalAlpha = alpha * 0.22;
    ctx.shadowColor = "rgba(147, 234, 255, 0.5)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "rgba(168, 237, 255, 0.85)";
    ctx.beginPath();
    ctx.ellipse(
      centerX,
      centerY,
      trailWidth,
      trailHeight,
      image.facing === 1 ? -0.28 : 0.28,
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(220, 247, 255, ${alpha * 0.42})`;
    ctx.beginPath();
    ctx.moveTo(centerX - image.facing * (trailWidth + 18), centerY - trailHeight * 0.26);
    ctx.lineTo(centerX + image.facing * 12, centerY + 4);
    ctx.stroke();
  });
  ctx.restore();
  ctx.globalAlpha = 1;
}

function getRecoilFocusTrailPoint(image) {
  return {
    x: image.x + image.width * 0.5,
    y: image.y + image.height * 0.48,
  };
}

function drawRecoilFocusTrailPath(ctx, run) {
  const images = run.recoilFocusAfterimages || [];
  if (images.length < 2) {
    return;
  }

  const points = images.map((image) => getRecoilFocusTrailPoint(image));
  points.push({
    x: run.player.x + run.player.width * 0.5,
    y: run.player.y + run.player.height * 0.48,
  });

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const focusBlend = Math.max(0.25, run.player.recoilFocusBlend ?? 0);
  ctx.strokeStyle = `rgba(72, 132, 255, ${0.24 * focusBlend})`;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    const controlX = (previous.x + point.x) * 0.5;
    const controlY = (previous.y + point.y) * 0.5;
    ctx.quadraticCurveTo(previous.x, previous.y, controlX, controlY);
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();

  ctx.strokeStyle = `rgba(135, 225, 255, ${0.2 * focusBlend})`;
  ctx.lineWidth = 3;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.moveTo(points[0].x + 6, points[0].y - 4);
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const point = points[index];
    const controlX = (previous.x + point.x) * 0.5 + 6;
    const controlY = (previous.y + point.y) * 0.5 - 4;
    ctx.quadraticCurveTo(previous.x + 6, previous.y - 4, controlX, controlY);
  }
  ctx.lineTo(last.x + 6, last.y - 4);
  ctx.stroke();
  ctx.restore();
}

function drawRecoilFocusAfterimages(ctx, run, data) {
  const images = run.recoilFocusAfterimages || [];
  if (!images.length) {
    return;
  }

  if (!LOW_PERFORMANCE_MODE) {
    drawRecoilFocusTrailPath(ctx, run);
  }

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  images.forEach((image, index) => {
    if (LOW_PERFORMANCE_MODE && index < images.length - 1 && index % 2 === 0) {
      return;
    }
    const duration = Math.max(0.001, image.duration ?? 0.44);
    const lifeRatio = clamp(image.life / duration, 0, 1);
    if (lifeRatio <= 0) {
      return;
    }

    const ghostPlayer = {
      ...image,
      recoilFocusActive: image.recoilFocusActive || image.recoilFocusBlend > 0.12,
    };
    const pose = getPlayerPose(ghostPlayer);
    const frame = getPlayerSpriteFrame(ghostPlayer, data, pose, image.time ?? run.time ?? 0);
    if (!frame) {
      return;
    }

    const color = index % 2 === 0
      ? "rgba(72, 132, 255, 0.78)"
      : "rgba(135, 225, 255, 0.72)";
    const alpha = (0.08 + lifeRatio * 0.23) * Math.max(0.35, image.recoilFocusBlend ?? run.player.recoilFocusBlend ?? 0);
    const drift = (1 - lifeRatio) * 5;
    const shiftedFrame = {
      ...frame,
      footX: frame.footX + (index % 2 === 0 ? drift : -drift),
      footY: frame.footY - drift * 0.35,
    };

    drawPlayerFrame(ctx, shiftedFrame, ghostPlayer, {
      alpha,
      fillTint: LOW_PERFORMANCE_MODE ? "rgba(58, 128, 255, 0.42)" : "rgba(58, 128, 255, 0.56)",
      glowColor: color,
      glowBlur: (LOW_PERFORMANCE_MODE ? 7 : 14) * lifeRatio,
    });

    if (!LOW_PERFORMANCE_MODE && lifeRatio > 0.32 && index >= images.length - 5) {
      const chromaFrame = {
        ...shiftedFrame,
        footX: shiftedFrame.footX + (index % 2 === 0 ? 3 : -3),
      };
      drawPlayerFrame(ctx, chromaFrame, ghostPlayer, {
        alpha: alpha * 0.32,
        fillTint: "rgba(135, 225, 255, 0.42)",
        glowColor: "rgba(135, 225, 255, 0.58)",
        glowBlur: 8,
      });
    }
  });
  ctx.restore();
}

function drawRecoilFocusMapDim(ctx, run, data) {
  const blend = clamp(run.player.recoilFocusBlend ?? 0, 0, 1);
  if (blend <= 0.02) {
    return;
  }

  const cameraZoom = getRunCameraZoom(run, data);
  const viewportX = run.cameraX;
  const viewportY = run.cameraY;
  const viewportWidth = SCREEN_WIDTH / cameraZoom;
  const viewportHeight = SCREEN_HEIGHT / cameraZoom;
  const playerX = run.player.x + run.player.width * 0.5;
  const playerY = run.player.y + run.player.height * 0.48;

  ctx.save();
  ctx.fillStyle = `rgba(1, 6, 18, ${0.34 * blend})`;
  ctx.fillRect(viewportX, viewportY, viewportWidth, viewportHeight);

  ctx.globalCompositeOperation = "screen";
  const glow = ctx.createRadialGradient(playerX, playerY, 18, playerX, playerY, 210);
  glow.addColorStop(0, `rgba(72, 132, 255, ${0.14 * blend})`);
  glow.addColorStop(0.42, `rgba(135, 225, 255, ${0.055 * blend})`);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(viewportX, viewportY, viewportWidth, viewportHeight);
  ctx.restore();
}

function drawPlayerHalo(ctx, player) {
  const centerX = player.x + player.width * 0.5;
  const centerY = player.y + player.height * 0.52;
  const gradient = ctx.createRadialGradient(centerX, centerY, 12, centerX, centerY, 88);
  gradient.addColorStop(0, "rgba(248, 252, 255, 0.26)");
  gradient.addColorStop(0.38, "rgba(168, 237, 255, 0.14)");
  gradient.addColorStop(1, "rgba(168, 237, 255, 0)");
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(centerX, centerY, 88, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayerFallback(ctx, player) {
  const dashTint = player.movementState === MOVEMENT_STATES.DASH ? "#dcf4ff" : "#f8fbfd";
  const flash = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 12) % 2 === 0;
  ctx.fillStyle = flash ? "#ffd0b7" : dashTint;
  ctx.fillRect(player.x, player.y, player.width, player.height);
  ctx.fillStyle = "#1a2430";
  const eyeY = player.y + Math.max(10, player.height * 0.25);
  const eyeX = player.x + (player.facing === 1 ? player.width - 18 : 8);
  ctx.fillRect(eyeX, eyeY, 10, 10);
  ctx.fillStyle = player.lightActive ? "#e7f47e" : "#88a1b7";
  ctx.fillRect(player.x + 12, player.y + player.height - 20, 20, 8);
}

function drawPlayerSprite(ctx, player, data, time = 0) {
  const pose = getPlayerPose(player);
  const frame = getPlayerSpriteFrame(player, data, pose, time);
  if (!frame) {
    return false;
  }

  const flash = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 12) % 2 === 0;
  drawPlayerFrame(ctx, frame, player, {
    glowColor: player.movementState === MOVEMENT_STATES.DASH
      ? "rgba(211, 241, 255, 0.65)"
      : player.movementState === MOVEMENT_STATES.HOVER
        ? "rgba(147, 234, 255, 0.48)"
        : player.lightActive
          ? "rgba(231, 244, 126, 0.28)"
          : null,
    glowBlur: player.movementState === MOVEMENT_STATES.DASH
      ? 22
      : player.movementState === MOVEMENT_STATES.HOVER
        ? 18
        : player.lightActive
          ? 16
          : 0,
    fillTint: flash
      ? "rgba(255, 209, 183, 0.44)"
      : player.movementState === MOVEMENT_STATES.DASH
        ? "rgba(220, 244, 255, 0.18)"
        : null,
  });
  return true;
}

function drawPlayer(ctx, run, data) {
  const player = run.player;
  if (player.sprintActive) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = "rgba(147, 234, 255, 0.42)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    const trailX = player.facing === 1 ? player.x - 52 : player.x + player.width + 52;
    ctx.moveTo(player.x + player.width * 0.5, player.y + player.height * 0.72);
    ctx.lineTo(trailX, player.y + player.height * 0.68);
    ctx.stroke();
    ctx.restore();
  }
  if (player.wallRunActive) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = "rgba(184, 240, 255, 0.78)";
    ctx.lineWidth = 2.6;
    const edgeX = player.wallDirection === -1 ? player.x : player.x + player.width;
    for (let index = 0; index < 3; index += 1) {
      const offset = index * 10;
      ctx.beginPath();
      ctx.moveTo(edgeX, player.y + player.height - 4 - offset);
      ctx.lineTo(edgeX + player.wallDirection * 18, player.y + player.height - 30 - offset);
      ctx.stroke();
    }
    ctx.restore();
  } else if (player.wallRunBoostActive) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = "rgba(231, 244, 126, 0.58)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(player.x + player.width * 0.3, player.y + player.height * 0.82);
    ctx.quadraticCurveTo(
      player.x + player.width * 0.5 - player.facing * 26,
      player.y + player.height * 0.44,
      player.x + player.width * 0.5 - player.facing * 54,
      player.y + player.height * 0.96
    );
    ctx.stroke();
    ctx.restore();
  }
  drawPlayerHalo(ctx, player);
  const rendered = drawPlayerSprite(ctx, player, data, run.time);
  if (!rendered) {
    drawPlayerFallback(ctx, player);
  }

  if (player.movementState === MOVEMENT_STATES.WALL_SLIDE) {
    ctx.strokeStyle = "rgba(147, 234, 255, 0.8)";
    ctx.lineWidth = 2;
    ctx.strokeRect(player.x - 2, player.y - 2, player.width + 4, player.height + 4);
  }
}

function drawThreatSense(ctx, run, state) {
  if (!hasUnlocked(state.meta, "threatSense") || !run.player.lightActive) {
    return;
  }

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.strokeStyle = "rgba(163, 233, 255, 0.8)";
  ctx.lineWidth = 2;

  run.threats.forEach((threat) => {
    if (!threat.active || threat.dead) {
      return;
    }
    ctx.strokeRect(threat.x - 6, threat.y - 6, threat.width + 12, threat.height + 12);
  });

  ["guard", "ritualist"].forEach((id) => {
    const encounter = run.encounters[id];
    if (isEntityDisabled(encounter) || encounter.state === "released") {
      return;
    }
    ctx.strokeRect(encounter.x - 6, encounter.y - 6, encounter.width + 12, encounter.height + 12);
  });

  run.interactables.forEach((item) => {
    if (item.used) {
      return;
    }
    ctx.strokeStyle = "rgba(231, 244, 126, 0.7)";
    ctx.strokeRect(item.x - 4, item.y - 4, item.width + 8, item.height + 8);
  });

  ctx.restore();
}

function drawPartDrops(ctx, run) {
  (run.interactables || []).forEach((item) => {
    if (item.used || item.kind !== "partDrop") {
      return;
    }
    const cx = item.x + item.width * 0.5;
    const cy = item.y + item.height * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(223, 247, 238, 0.82)";
    ctx.strokeStyle = "rgba(147, 234, 255, 0.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(item.x, item.y, item.width, item.height, 8);
    } else {
      ctx.rect(item.x, item.y, item.width, item.height);
    }
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(23, 45, 44, 0.9)";
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function getVisibleRunParts(state, run) {
  const partsById = new Map();
  (Array.isArray(run?.partInventory) ? run.partInventory : []).forEach((part) => {
    if (part?.id) {
      partsById.set(part.id, part);
    }
  });
  (Array.isArray(state.meta?.partInventory) ? state.meta.partInventory : []).forEach((part) => {
    if (part?.id) {
      partsById.set(part.id, partsById.get(part.id) || part);
    }
  });
  return [...partsById.values()];
}

function getPartDreamTitle(data, part) {
  return part?.dreamId ? data.dreams?.[part.dreamId]?.title || null : null;
}

function drawRunInventoryHint(ctx, state, run, theme) {
  if (
    run?.faceOff?.active ||
    run?.loot?.active ||
    run?.mapOverlay?.active ||
    run?.inventoryOverlay?.active
  ) {
    return;
  }
  const parts = getVisibleRunParts(state, run);
  const lootCount = Array.isArray(run?.lootInventory) ? run.lootInventory.length : 0;
  const x = 34;
  const y = 112;
  const width = parts.length || lootCount ? 198 : 152;
  const height = 36;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 9,
    fill: "rgba(6, 13, 18, 0.48)",
    stroke: "rgba(147, 234, 255, 0.18)",
    innerLines: false,
  });

  ctx.textAlign = "left";
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText("Tab: 인벤토리", x + 16, y + 23);
  if (parts.length || lootCount) {
    ctx.fillStyle = theme.textMute;
    ctx.font = "800 10px 'Segoe UI', sans-serif";
    ctx.fillText(`파츠 ${parts.length} · 회수품 ${lootCount}`, x + 112, y + 23);
  }
}

function drawInventoryTopTabs(ctx, theme, x, y) {
  const tabs = [
    { label: "INVENTORY", active: true, width: 124 },
    { label: "MAP", active: false, width: 72 },
    { label: "LOGBOOK", active: false, width: 106 },
    { label: "SYSTEM", active: false, width: 96 },
  ];
  let cursorX = x;
  tabs.forEach((tab) => {
    drawBeveledPanel(ctx, theme, cursorX, y, tab.width, 34, {
      cut: 8,
      fill: tab.active ? "rgba(210, 222, 190, 0.16)" : "rgba(255,255,255,0.045)",
      stroke: tab.active ? "rgba(231, 244, 126, 0.56)" : "rgba(255,255,255,0.12)",
      innerLines: false,
    });
    ctx.fillStyle = tab.active ? "#f1f7dc" : theme.textMute;
    ctx.font = "900 11px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(tab.label, cursorX + tab.width / 2, y + 22);
    cursorX += tab.width + 10;
  });
  ctx.textAlign = "left";
}

function drawInventorySectionHeader(ctx, theme, title, meta, x, y, width) {
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 16px 'Segoe UI', sans-serif";
  ctx.fillText(title, x, y);
  ctx.fillStyle = theme.textMute;
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(meta, x + width, y);
  ctx.textAlign = "left";
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 12);
  ctx.lineTo(x + width, y + 12);
  ctx.stroke();
}

function drawInventoryLimbGlyph(ctx, x, y, size, color) {
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-size * 0.18, -size * 0.32);
  ctx.lineTo(size * 0.12, size * 0.08);
  ctx.lineTo(size * 0.28, size * 0.34);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-size * 0.22, -size * 0.36, size * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(size * 0.3, size * 0.38, size * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawInventoryItemGlyph(ctx, x, y, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect?.(x + size * 0.24, y + size * 0.18, size * 0.52, size * 0.62, 5);
  if (!ctx.roundRect) {
    ctx.rect(x + size * 0.24, y + size * 0.18, size * 0.52, size * 0.62);
  }
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + size * 0.36, y + size * 0.38);
  ctx.lineTo(x + size * 0.64, y + size * 0.38);
  ctx.moveTo(x + size * 0.36, y + size * 0.52);
  ctx.lineTo(x + size * 0.58, y + size * 0.52);
  ctx.stroke();
  ctx.restore();
}

function drawInventoryBodySilhouette(ctx, theme, x, y, width, height) {
  const cx = x + width * 0.5;
  ctx.save();
  ctx.strokeStyle = "rgba(216, 234, 230, 0.34)";
  ctx.fillStyle = "rgba(216, 234, 230, 0.08)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, y + 52, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, y + 72);
  ctx.lineTo(cx, y + 164);
  ctx.moveTo(cx - 48, y + 98);
  ctx.lineTo(cx + 48, y + 98);
  ctx.moveTo(cx - 24, y + 164);
  ctx.lineTo(cx - 44, y + height - 18);
  ctx.moveTo(cx + 24, y + 164);
  ctx.lineTo(cx + 44, y + height - 18);
  ctx.stroke();
  ctx.fillStyle = theme.accentSecondary;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.arc(cx + 50, y + 101, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function getInventoryBodyParts(run) {
  const defaults = {
    head: { label: "HEAD", hp: 100, maxHp: 100 },
    core: { label: "CORE", hp: 100, maxHp: 100 },
    leftArm: { label: "LEFT ARM", hp: 100, maxHp: 100 },
    rightArm: { label: "RIGHT ARM", hp: 100, maxHp: 100 },
    legs: { label: "LEGS", hp: 100, maxHp: 100 },
  };
  return Object.entries(defaults).map(([key, fallback]) => {
    const source = run?.playerBody?.[key] || {};
    const maxHp = Math.max(1, Number(source.maxHp ?? fallback.maxHp));
    const hp = clamp(Number(source.hp ?? fallback.hp), 0, maxHp);
    return {
      key,
      label: source.label || fallback.label,
      hp,
      maxHp,
      ratio: clamp(hp / maxHp, 0, 1),
      recentHit: Math.max(0, Number(source.recentHit ?? 0)),
    };
  });
}

function getInventoryBodyStatusLabel(ratio) {
  if (ratio <= 0.05) {
    return "BROKEN";
  }
  if (ratio <= 0.5) {
    return "DAMAGED";
  }
  if (ratio <= 0.78) {
    return "WORN";
  }
  return "STABLE";
}

function drawInventoryCharacterPortrait(ctx, theme, data, run, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(4, 9, 14, 0.74)",
    stroke: "rgba(147,234,255,0.18)",
    innerLines: false,
  });

  ctx.save();
  beveledPath(ctx, x + 3, y + 3, width - 6, height - 6, 14);
  ctx.clip();
  const gradient = ctx.createLinearGradient(x, y, x + width, y + height);
  gradient.addColorStop(0, "rgba(14, 23, 30, 0.96)");
  gradient.addColorStop(0.55, "rgba(3, 8, 13, 0.94)");
  gradient.addColorStop(1, "rgba(20, 37, 40, 0.92)");
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);

  ctx.strokeStyle = "rgba(147,234,255,0.08)";
  ctx.lineWidth = 1;
  for (let line = 0; line < 9; line += 1) {
    const lineY = y + 28 + line * 32;
    ctx.beginPath();
    ctx.moveTo(x + 12, lineY);
    ctx.lineTo(x + width - 12, lineY);
    ctx.stroke();
  }

  const src = data.art?.operatorStanding?.src || data.art?.[data.ui?.portraitAssetKey]?.src;
  const image = getImageAsset(src);
  if (image && image.complete && image.naturalWidth) {
    const drawH = height * 1.06;
    const drawW = drawH * (image.naturalWidth / image.naturalHeight);
    ctx.globalAlpha = 0.94;
    ctx.drawImage(image, x + width * 0.5 - drawW * 0.5, y + height - drawH + 12, drawW, drawH);
  } else {
    drawInventoryBodySilhouette(ctx, theme, x + width * 0.28, y + 26, width * 0.44, height - 50);
  }

  const pulse = 0.5 + Math.sin(performance.now() * 0.009) * 0.5;
  const cracks = [
    { x: 0.26, y: 0.5, w: 42, h: 32 },
    { x: 0.37, y: 0.68, w: 52, h: 38 },
    { x: 0.62, y: 0.58, w: 38, h: 30 },
  ];
  ctx.globalCompositeOperation = "screen";
  cracks.forEach((crack, index) => {
    const cx = x + width * crack.x;
    const cy = y + height * crack.y;
    ctx.strokeStyle = `rgba(255, 116, 154, ${0.3 + pulse * 0.18})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + crack.w * 0.28, cy - crack.h * 0.26);
    ctx.lineTo(cx + crack.w * 0.54, cy + crack.h * 0.06);
    ctx.lineTo(cx + crack.w, cy - crack.h * 0.18 + index * 3);
    ctx.stroke();
  });
  ctx.restore();

  ctx.fillStyle = "rgba(245,248,251,0.72)";
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.fillText("TYPE-07A", x + 16, y + 24);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(147,234,255,0.64)";
  ctx.fillText("TAB", x + width - 16, y + 24);
  ctx.textAlign = "left";
}

function drawInventoryBodyMeter(ctx, theme, part, x, y, width) {
  const ratio = part.ratio;
  const percent = Math.round(ratio * 100);
  const critical = ratio <= 0.5;
  const warn = ratio <= 0.78;
  const hitPulse = clamp(part.recentHit / 1.2, 0, 1);
  const color = critical ? "#ff749a" : warn ? "#ffbf7a" : theme.accentSecondary;

  drawBeveledPanel(ctx, theme, x, y, width, 42, {
    cut: 8,
    fill: critical ? "rgba(38, 11, 18, 0.62)" : "rgba(8, 16, 21, 0.58)",
    stroke: hitPulse > 0 ? "rgba(255, 191, 122, 0.82)" : critical ? "rgba(255,116,154,0.42)" : "rgba(147,234,255,0.18)",
    innerLines: false,
  });
  ctx.fillStyle = critical ? "#ffd6df" : theme.textMain;
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.fillText(part.label, x + 12, y + 16);
  ctx.textAlign = "right";
  ctx.fillStyle = color;
  ctx.fillText(`${percent}%`, x + width - 12, y + 16);
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(x + 12, y + 25, width - 24, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x + 12, y + 25, (width - 24) * ratio, 6);
  ctx.fillStyle = critical ? "#ff9fb4" : "rgba(245,248,251,0.46)";
  ctx.font = "800 8px 'Segoe UI', sans-serif";
  ctx.fillText(getInventoryBodyStatusLabel(ratio), x + 12, y + 39);
}

function drawInventoryBodyStatusPanel(ctx, theme, data, run, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 15,
    fill: "rgba(8, 16, 21, 0.54)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  drawInventoryCharacterPortrait(ctx, theme, data, run, x + 12, y + 16, width - 24, 222);
  const parts = getInventoryBodyParts(run);
  const meterW = width - 34;
  const startY = y + 256;
  parts.forEach((part, index) => {
    drawInventoryBodyMeter(ctx, theme, part, x + 17, startY + index * 46, meterW);
  });
}

function drawInventoryLoadoutSlot(ctx, theme, label, value, x, y, width, height, options = {}) {
  const active = Boolean(options.active);
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 8,
    fill: active ? "rgba(34, 55, 48, 0.64)" : "rgba(8, 15, 20, 0.56)",
    stroke: active ? "rgba(231, 244, 126, 0.5)" : "rgba(255,255,255,0.14)",
    innerLines: false,
  });
  ctx.fillStyle = active ? "#e7f47e" : theme.textMute;
  ctx.font = "900 9px 'Segoe UI', sans-serif";
  ctx.fillText(label, x + 12, y + 17);
  ctx.fillStyle = value ? theme.textMain : theme.textMute;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(value || "비어 있음", x + 12, y + height - 12);
}

function drawInventoryBackpackCell(ctx, theme, item, x, y, size, options = {}) {
  const selected = Boolean(options.selected);
  const equipped = Boolean(options.equipped);
  const hasItem = Boolean(item);
  drawBeveledPanel(ctx, theme, x, y, size, size, {
    cut: 8,
    fill: selected ? "rgba(204, 214, 165, 0.18)" : hasItem ? "rgba(9, 18, 22, 0.76)" : "rgba(255,255,255,0.035)",
    stroke: selected ? "rgba(231, 244, 126, 0.82)" : hasItem ? "rgba(147, 234, 255, 0.24)" : "rgba(255,255,255,0.1)",
    glow: selected,
    innerLines: false,
  });
  if (!hasItem) {
    ctx.strokeStyle = "rgba(255,255,255,0.055)";
    ctx.beginPath();
    ctx.moveTo(x + 12, y + size - 12);
    ctx.lineTo(x + size - 12, y + 12);
    ctx.stroke();
    return;
  }
  const iconColor = selected ? "#e7f47e" : theme.accentSecondary;
  if (item.slot) {
    drawInventoryLimbGlyph(ctx, x + 13, y + 10, size - 26, iconColor);
  } else {
    drawInventoryItemGlyph(ctx, x + 13, y + 10, size - 26, iconColor);
  }
  if (equipped) {
    ctx.fillStyle = "#e7f47e";
    ctx.font = "900 8px 'Segoe UI', sans-serif";
    ctx.fillText("ON", x + 8, y + 14);
  }
  ctx.fillStyle = theme.textMute;
  ctx.font = "800 8px 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(item.slot ? "PART" : "ITEM", x + size - 8, y + size - 8);
  ctx.textAlign = "left";
}

function drawInventoryQuickSlot(ctx, theme, item, x, y, width, height, index) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 8,
    fill: item ? "rgba(8, 16, 21, 0.72)" : "rgba(255,255,255,0.035)",
    stroke: item ? "rgba(147,234,255,0.22)" : "rgba(255,255,255,0.1)",
    innerLines: false,
  });
  ctx.fillStyle = item ? theme.accentSecondary : theme.textMute;
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.fillText(String(index + 1), x + 9, y + 16);
  if (item) {
    const label = item.name || item.label || item.id || "ITEM";
    ctx.fillStyle = theme.textMain;
    ctx.font = "800 11px 'Segoe UI', sans-serif";
    ctx.fillText(label.slice(0, 12), x + 30, y + 22);
  }
}

function drawInventoryDetailCard(ctx, theme, data, part, equipped, x, y, width, height) {
  const fill = part ? "rgba(215, 204, 166, 0.92)" : "rgba(12, 19, 22, 0.78)";
  const stroke = part ? "rgba(246, 235, 181, 0.68)" : "rgba(255,255,255,0.12)";
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 13,
    fill,
    stroke,
    innerLines: false,
  });
  if (!part) {
    ctx.fillStyle = theme.textDim;
    ctx.font = "900 15px 'Segoe UI', sans-serif";
    ctx.fillText("회수한 파츠 없음", x + 20, y + 34);
    ctx.fillStyle = theme.textMute;
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.fillText("탐험에서 팔 파츠를 회수하세요", x + 20, y + 60);
    return;
  }
  const residue = Math.max(0, Number(part.memoryResidue ?? part.corruption ?? 0));
  const dreamTitle = getPartDreamTitle(data, part) || "잔몽 미확인";
  ctx.fillStyle = "rgba(20, 30, 28, 0.9)";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(part.name || "이름 미확인", x + 20, y + 30);
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(`${equipped ? "장착 중" : "회수됨"} · 기억 잔류 ${residue}`, x + 20, y + 54);
  ctx.fillStyle = "rgba(20, 30, 28, 0.68)";
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(dreamTitle, x + 20, y + 76);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(20, 30, 28, 0.78)";
  ctx.font = "900 11px 'Segoe UI', sans-serif";
  ctx.fillText("피난처에서 접합 가능", x + width - 18, y + 30);
  ctx.textAlign = "left";
}

function drawInventoryMemoryPocket(ctx, theme, data, part, drift, stability, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: "rgba(8, 16, 20, 0.72)",
    stroke: "rgba(231, 244, 126, 0.28)",
    innerLines: false,
  });
  ctx.fillStyle = "#e7f47e";
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.fillText("MEMORY TRACE / SAFE POCKET", x + 16, y + 24);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 14px 'Segoe UI', sans-serif";
  ctx.fillText(part ? getPartDreamTitle(data, part) || "잔몽 미확인" : "잔몽 없음", x + 16, y + 52);
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(`기억 잔류 ${drift}`, x + 16, y + 80);
  ctx.fillText(`자아 안정도 ${stability}`, x + 16, y + 102);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(x + 16, y + height - 28, width - 32, 7);
  ctx.fillStyle = stability < 50 ? "#ff9fb4" : "#e7f47e";
  ctx.fillRect(x + 16, y + height - 28, (width - 32) * clamp(stability / 100, 0, 1), 7);
}

function drawInventoryConceptPips(ctx, x, y, width, ratio, color) {
  const count = 10;
  const gap = 4;
  const pipW = (width - gap * (count - 1)) / count;
  const active = Math.round(clamp(ratio, 0, 1) * count);
  for (let index = 0; index < count; index += 1) {
    ctx.fillStyle = index < active ? color : "rgba(255,255,255,0.12)";
    ctx.fillRect(x + index * (pipW + gap), y, pipW, 8);
  }
}

function getInventoryConceptPart(run, key) {
  return getInventoryBodyParts(run).find((part) => part.key === key) || getInventoryBodyParts(run)[0];
}

function drawInventoryConceptCallout(ctx, theme, run, key, label, x, y, width, height, anchorX, anchorY, options = {}) {
  const part = getInventoryConceptPart(run, key);
  const ratio = part.ratio;
  const percent = Math.round(ratio * 100);
  const damaged = ratio <= 0.5;
  const warn = ratio <= 0.78;
  const color = damaged ? "#ff625d" : warn ? "#ffbf7a" : theme.accentSecondary;
  const side = options.side || (x < anchorX ? "left" : "right");
  const edgeX = side === "left" ? x + width : x;
  const edgeY = y + height * (options.edgeRatioY ?? 0.5);

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.strokeStyle = damaged ? "rgba(255,98,93,0.92)" : "rgba(118,235,228,0.86)";
  ctx.lineWidth = damaged ? 2.4 : 2;
  ctx.beginPath();
  ctx.moveTo(edgeX, edgeY);
  const elbowX = side === "left" ? Math.min(anchorX - 22, edgeX + 64) : Math.max(anchorX + 22, edgeX - 64);
  ctx.lineTo(elbowX, edgeY);
  ctx.lineTo(anchorX, anchorY);
  ctx.stroke();
  ctx.fillStyle = "rgba(6,12,14,0.9)";
  ctx.beginPath();
  ctx.arc(anchorX, anchorY, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = damaged ? "#ff625d" : theme.accentSecondary;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(anchorX, anchorY, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: damaged ? "rgba(26, 8, 11, 0.88)" : "rgba(5, 18, 21, 0.84)",
    stroke: damaged ? "rgba(255,98,93,0.82)" : "rgba(118,235,228,0.54)",
    glow: damaged,
    innerLines: false,
  });
  ctx.fillStyle = damaged ? "#ffd7d2" : "rgba(213,242,242,0.86)";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(label, x + 18, y + 30);
  ctx.fillStyle = color;
  ctx.font = "900 42px 'Segoe UI', sans-serif";
  ctx.fillText(`${percent}`, x + 18, y + 72);
  ctx.font = "900 20px 'Segoe UI', sans-serif";
  ctx.fillText("%", x + 18 + ctx.measureText(`${percent}`).width + 5, y + 68);
  drawInventoryConceptPips(ctx, x + 20, y + height - 28, width - 42, ratio, color);
  if (damaged) {
    ctx.fillStyle = "#ff625d";
    ctx.font = "900 14px 'Segoe UI', sans-serif";
    ctx.fillText("DAMAGED", x + 48, y + height - 52);
    ctx.beginPath();
    ctx.moveTo(x + 23, y + height - 62);
    ctx.lineTo(x + 34, y + height - 42);
    ctx.lineTo(x + 12, y + height - 42);
    ctx.closePath();
    ctx.fill();
  }
}

function drawInventoryConceptBodyMap(ctx, theme, x, y) {
  const icons = ["HEAD", "CORE", "ARM", "LEGS", "VITAL"];
  ctx.save();
  icons.forEach((label, index) => {
    const cellY = y + index * 54;
    drawBeveledPanel(ctx, theme, x, cellY, 44, 44, {
      cut: 4,
      fill: "rgba(4,14,17,0.72)",
      stroke: "rgba(118,235,228,0.16)",
      innerLines: false,
    });
    ctx.fillStyle = "rgba(118,235,228,0.28)";
    ctx.font = "900 7px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, x + 22, cellY + 27);
  });
  ctx.textAlign = "left";
  ctx.strokeStyle = "rgba(118,235,228,0.36)";
  ctx.lineWidth = 1.4;
  const sx = x + 92;
  const sy = y + 20;
  ctx.beginPath();
  ctx.arc(sx + 28, sy + 26, 15, 0, Math.PI * 2);
  ctx.moveTo(sx + 28, sy + 44);
  ctx.lineTo(sx + 28, sy + 152);
  ctx.moveTo(sx - 6, sy + 78);
  ctx.lineTo(sx + 62, sy + 78);
  ctx.moveTo(sx + 11, sy + 152);
  ctx.lineTo(sx - 8, sy + 232);
  ctx.moveTo(sx + 45, sy + 152);
  ctx.lineTo(sx + 64, sy + 232);
  ctx.stroke();
  ctx.fillStyle = "rgba(118,235,228,0.16)";
  ctx.fillRect(sx + 20, sy + 58, 16, 78);
  ctx.restore();
}

function drawInventoryConceptDamageMarks(ctx, theme, run, x, y, width, height) {
  const marks = {
    head: [
      [[0.52, 0.12], [0.55, 0.15], [0.53, 0.18]],
      [[0.57, 0.11], [0.6, 0.14], [0.59, 0.17]],
    ],
    core: [
      [[0.52, 0.34], [0.56, 0.38], [0.54, 0.43]],
      [[0.58, 0.35], [0.61, 0.4], [0.59, 0.46]],
    ],
    leftArm: [
      [[0.34, 0.34], [0.31, 0.42], [0.35, 0.49]],
      [[0.38, 0.39], [0.35, 0.48], [0.39, 0.57]],
    ],
    rightArm: [
      [[0.67, 0.36], [0.7, 0.44], [0.67, 0.53]],
      [[0.72, 0.42], [0.75, 0.51], [0.71, 0.6]],
    ],
    legs: [
      [[0.49, 0.64], [0.52, 0.73], [0.49, 0.83]],
      [[0.57, 0.63], [0.6, 0.73], [0.58, 0.84]],
    ],
  };
  const parts = Object.fromEntries(getInventoryBodyParts(run).map((part) => [part.key, part]));

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  Object.entries(marks).forEach(([key, paths]) => {
    const part = parts[key];
    if (!part) {
      return;
    }
    const stress = clamp((1 - part.ratio) + part.recentHit * 0.65, 0, 1);
    if (stress <= 0.04) {
      return;
    }
    ctx.globalAlpha = 0.22 + stress * 0.64;
    ctx.strokeStyle = part.ratio <= 0.5 ? "#ff4e49" : theme.warning;
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 12 + stress * 12;
    ctx.lineWidth = 1.6 + stress * 2.2;
    paths.forEach((path) => {
      ctx.beginPath();
      path.forEach(([px, py], index) => {
        const cx = x + width * px;
        const cy = y + height * py;
        if (index === 0) {
          ctx.moveTo(cx, cy);
        } else {
          ctx.lineTo(cx, cy);
        }
      });
      ctx.stroke();
    });
  });
  ctx.restore();
}

function drawInventoryConceptPortrait(ctx, theme, data, run, x, y, width, height) {
  ctx.save();
  beveledPath(ctx, x, y, width, height, 12);
  ctx.clip();
  const bg = ctx.createLinearGradient(x, y, x + width, y + height);
  bg.addColorStop(0, "rgba(2, 8, 10, 0.95)");
  bg.addColorStop(0.5, "rgba(5, 13, 17, 0.9)");
  bg.addColorStop(1, "rgba(2, 6, 9, 0.96)");
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = "rgba(118,235,228,0.06)";
  ctx.lineWidth = 1;
  for (let index = 0; index < 12; index += 1) {
    const lineY = y + 24 + index * 42;
    ctx.beginPath();
    ctx.moveTo(x, lineY);
    ctx.lineTo(x + width, lineY);
    ctx.stroke();
  }
  const image = getImageAsset(INVENTORY_BODY_PORTRAIT_SRC);
  if (image && image.complete && image.naturalWidth) {
    const drawH = height + 520;
    const drawW = drawH * (image.naturalWidth / image.naturalHeight);
    ctx.globalAlpha = 0.96;
    ctx.drawImage(image, x + width * 0.5 - drawW * 0.5, y - 70, drawW, drawH);
  } else {
    drawStandingArt(ctx, data, "operatorStanding", x + 280, y + 4, 360, height + 80, 0.9);
  }
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(x, y, width, height);
  const vignette = ctx.createRadialGradient(x + width * 0.54, y + height * 0.42, 160, x + width * 0.54, y + height * 0.42, 520);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.58)");
  ctx.fillStyle = vignette;
  ctx.fillRect(x, y, width, height);
  drawInventoryConceptDamageMarks(ctx, theme, run, x, y, width, height);
  ctx.restore();
}

function getInventoryConceptItems(run, data, quickItems, materials) {
  const weapons = ensureWeaponLoadoutState(run, data);
  const selectedArm = weapons.arms?.[weapons.selectedSide] || weapons.arms?.right || {};
  const stats = computeArmWeaponStats(data, selectedArm);
  const reserve = Math.max(0, Math.floor(weapons.reserveAmmo?.[stats.ammoType] ?? 0));
  const base = [
    { kind: "weapon", category: "weapon", label: stats.equipped ? stats.label : "M-9 PISTOL", count: 1, description: "9mm 구경의 반자동 권총." },
    { kind: "ammo", category: "ammo", label: "9MM", count: reserve, description: "권총 탄약." },
    { kind: "med", category: "healing", label: "MED", count: 3, description: "응급 회복 키트." },
    { kind: "battery", category: "misc", label: "CELL", count: 2, description: "소형 에너지 셀." },
    { kind: "material", category: "material", label: "PARTS", count: Math.max(1, materials || 12), description: "수리와 제작에 쓰는 자재." },
    { kind: "vial", category: "healing", label: "VIAL", count: 2, description: "신경 안정 앰플." },
    { kind: "injector", category: "healing", label: "INJ", count: 1, description: "전투용 주입기." },
    { kind: "module", category: "material", label: "MOD", count: 1, description: "무기 모듈 부품." },
    { kind: "tape", category: "misc", label: "TAPE", count: 4, description: "임시 보수용 테이프." },
    { kind: "docs", category: "misc", label: "DOC", count: 9, description: "회수 문서." },
    ...quickItems.map((item) => ({
      kind: item.slot ? "part" : "loot",
      category: item.slot ? "material" : "misc",
      label: item.name || item.label || item.id || "ITEM",
      count: item.quantity ?? item.count ?? 1,
      description: item.description || item.detail || (item.slot ? "회수한 파츠." : "현장에서 회수한 물품."),
    })),
  ];
  const category = run?.inventoryOverlay?.category || "all";
  const unique = [];
  const seen = new Set();
  base.forEach((item) => {
    if (category !== "all" && item.category !== category) {
      return;
    }
    const key = `${item.category}:${item.kind}:${item.label}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item);
    }
  });
  return unique.slice(0, 20);
}

function drawInventoryConceptItemIcon(ctx, item, x, y, size, selected = false) {
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.strokeStyle = selected ? "#76ebe4" : "rgba(210,220,218,0.62)";
  ctx.fillStyle = selected ? "rgba(118,235,228,0.18)" : "rgba(255,255,255,0.06)";
  ctx.lineWidth = selected ? 2.2 : 1.6;
  const kind = item?.kind || "loot";
  if (kind === "weapon") {
    ctx.fillRect(-20, -8, 35, 13);
    ctx.strokeRect(-20, -8, 35, 13);
    ctx.fillRect(6, 3, 9, 22);
    ctx.strokeRect(6, 3, 9, 22);
    ctx.fillRect(16, -4, 12, 5);
  } else if (kind === "ammo") {
    ctx.rotate(-0.42);
    ctx.fillRect(-7, -24, 14, 48);
    ctx.strokeRect(-7, -24, 14, 48);
    ctx.fillStyle = "rgba(255,255,255,0.2)";
    ctx.fillRect(-4, -18, 8, 30);
  } else if (kind === "med") {
    ctx.fillStyle = "rgba(180,58,58,0.78)";
    ctx.fillRect(-22, -18, 44, 36);
    ctx.strokeRect(-22, -18, 44, 36);
    ctx.fillStyle = "rgba(255,245,238,0.88)";
    ctx.fillRect(-5, -13, 10, 26);
    ctx.fillRect(-13, -5, 26, 10);
  } else if (kind === "battery" || kind === "vial" || kind === "injector") {
    ctx.fillRect(-10, -22, 20, 44);
    ctx.strokeRect(-10, -22, 20, 44);
    ctx.fillStyle = "rgba(118,235,228,0.35)";
    ctx.fillRect(-7, -2, 14, 18);
  } else if (kind === "module" || kind === "material" || kind === "part") {
    ctx.rotate(0.12);
    ctx.fillRect(-21, -18, 42, 36);
    ctx.strokeRect(-21, -18, 42, 36);
    ctx.strokeRect(-10, -8, 20, 16);
    ctx.fillStyle = "rgba(118,235,228,0.45)";
    ctx.fillRect(-4, -4, 8, 8);
  } else {
    ctx.fillRect(-19, -15, 38, 30);
    ctx.strokeRect(-19, -15, 38, 30);
    ctx.beginPath();
    ctx.moveTo(-12, -4);
    ctx.lineTo(12, -4);
    ctx.moveTo(-12, 6);
    ctx.lineTo(8, 6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawInventoryConceptGrid(ctx, theme, items, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 8,
    fill: "rgba(5, 9, 10, 0.76)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
  });
  const tabs = ["전체", "무기", "탄약", "회복", "재료", "기타"];
  const tabW = (width - 34) / tabs.length;
  tabs.forEach((tab, index) => {
    const tabX = x + 17 + index * tabW;
    ctx.fillStyle = index === 0 ? "#e8fbf8" : "rgba(245,248,251,0.48)";
    ctx.font = "900 15px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(tab, tabX + tabW / 2, y + 32);
    if (index === 0) {
      ctx.fillStyle = theme.accentSecondary;
      ctx.fillRect(tabX + 8, y + 43, tabW - 16, 2);
    }
  });
  ctx.textAlign = "left";
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.moveTo(x + 18, y + 48);
  ctx.lineTo(x + width - 18, y + 48);
  ctx.stroke();

  const columns = 5;
  const rows = 4;
  const gap = 4;
  const cell = Math.floor((width - 34 - gap * (columns - 1)) / columns);
  const gridX = x + 17;
  const gridY = y + 68;
  for (let index = 0; index < columns * rows; index += 1) {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const cellX = gridX + col * (cell + gap);
    const cellY = gridY + row * (cell + gap);
    const item = items[index] || null;
    const selected = index === 0;
    drawBeveledPanel(ctx, theme, cellX, cellY, cell, cell, {
      cut: 2,
      fill: selected ? "rgba(118,235,228,0.12)" : item ? "rgba(255,255,255,0.055)" : "rgba(255,255,255,0.025)",
      stroke: selected ? "rgba(118,235,228,0.72)" : "rgba(255,255,255,0.1)",
      innerLines: false,
    });
    if (item) {
      drawInventoryConceptItemIcon(ctx, item, cellX + 8, cellY + 8, cell - 16, selected);
      if (Number(item.count) > 1) {
        ctx.textAlign = "right";
        ctx.fillStyle = "#f5f8fb";
        ctx.font = "900 16px 'Segoe UI', sans-serif";
        ctx.fillText(String(item.count), cellX + cell - 8, cellY + cell - 8);
        ctx.textAlign = "left";
      }
    } else {
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.moveTo(cellX + 14, cellY + cell - 14);
      ctx.lineTo(cellX + cell - 14, cellY + 14);
      ctx.stroke();
    }
  }
}

function drawInventoryConceptGridInteractive(ctx, theme, items, overlay, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 8,
    fill: "rgba(5, 9, 10, 0.76)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
  });
  const tabs = [
    { key: "all", label: "전체" },
    { key: "weapon", label: "무기" },
    { key: "ammo", label: "탄약" },
    { key: "healing", label: "회복" },
    { key: "material", label: "재료" },
    { key: "misc", label: "기타" },
  ];
  const activeCategory = overlay?.category || "all";
  const tabW = (width - 34) / tabs.length;
  tabs.forEach((tab, index) => {
    const tabX = x + 17 + index * tabW;
    const active = tab.key === activeCategory;
    ctx.fillStyle = active ? "#e8fbf8" : "rgba(245,248,251,0.48)";
    ctx.font = "900 15px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(tab.label, tabX + tabW / 2, y + 32);
    ctx.fillStyle = active ? theme.accentSecondary : "rgba(255,255,255,0.08)";
    ctx.fillRect(tabX + 8, y + 43, tabW - 16, active ? 2 : 1);
  });
  ctx.textAlign = "left";
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath();
  ctx.moveTo(x + 18, y + 48);
  ctx.lineTo(x + width - 18, y + 48);
  ctx.stroke();

  const columns = 5;
  const rows = 4;
  const gap = 4;
  const cell = Math.floor((width - 34 - gap * (columns - 1)) / columns);
  const gridX = x + 17;
  const gridY = y + 68;
  const selectedIndex = clamp(Math.floor(Number(overlay?.selectedIndex ?? 0)), 0, Math.max(0, items.length - 1));
  for (let index = 0; index < columns * rows; index += 1) {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const cellX = gridX + col * (cell + gap);
    const cellY = gridY + row * (cell + gap);
    const item = items[index] || null;
    const selected = index === selectedIndex;
    drawBeveledPanel(ctx, theme, cellX, cellY, cell, cell, {
      cut: 2,
      fill: selected ? "rgba(118,235,228,0.14)" : item ? "rgba(255,255,255,0.055)" : "rgba(255,255,255,0.025)",
      stroke: selected ? "rgba(118,235,228,0.84)" : "rgba(255,255,255,0.1)",
      glow: selected,
      innerLines: false,
    });
    if (item) {
      drawInventoryConceptItemIcon(ctx, item, cellX + 8, cellY + 8, cell - 16, selected);
      if (Number(item.count) > 1) {
        ctx.textAlign = "right";
        ctx.fillStyle = "#f5f8fb";
        ctx.font = "900 16px 'Segoe UI', sans-serif";
        ctx.fillText(String(item.count), cellX + cell - 8, cellY + cell - 8);
        ctx.textAlign = "left";
      }
    } else {
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.beginPath();
      ctx.moveTo(cellX + 14, cellY + cell - 14);
      ctx.lineTo(cellX + cell - 14, cellY + 14);
      ctx.stroke();
    }
  }
}

function drawInventoryConceptWeaponPanel(ctx, theme, run, data, x, y, width, height) {
  const weapons = ensureWeaponLoadoutState(run, data);
  const arm = weapons.arms?.[weapons.selectedSide] || weapons.arms?.right || {};
  const stats = computeArmWeaponStats(data, arm);
  const maxHp = Math.max(1, Number(data.player?.maxHp ?? 100));
  const durability = clamp((run.hp ?? maxHp) / maxHp, 0, 1);
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 8,
    fill: "rgba(4, 9, 10, 0.78)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
  });
  drawBeveledPanel(ctx, theme, x + 16, y + 20, 146, height - 40, {
    cut: 4,
    fill: "rgba(255,255,255,0.055)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  drawInventoryConceptItemIcon(ctx, { kind: "weapon" }, x + 42, y + 42, 92, true);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 20px 'Segoe UI', sans-serif";
  ctx.fillText(stats.type === "pistol" ? "M-9 PISTOL" : (stats.label || "ARM WEAPON").toUpperCase(), x + 184, y + 38);
  ctx.fillStyle = "rgba(245,248,251,0.58)";
  ctx.font = "800 14px 'Segoe UI', sans-serif";
  ctx.fillText("9mm 구경의 반자동 권총.", x + 184, y + 66);
  ctx.fillText("표준형 모델.", x + 184, y + 90);
  ctx.fillStyle = theme.accentSecondary;
  ctx.fillText("내구도", x + 184, y + 118);
  ctx.textAlign = "right";
  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(`${Math.round(durability * 100)}%`, x + width - 28, y + 118);
  ctx.textAlign = "left";
  drawInventoryConceptPips(ctx, x + 184, y + 130, width - 220, durability, theme.accentSecondary);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 14px 'Segoe UI', sans-serif";
  ctx.fillText("장탄수", x + 184, y + 164);
  ctx.textAlign = "right";
  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(`${arm.magazine ?? 0} / ${weapons.reserveAmmo?.[stats.ammoType] ?? 0}`, x + width - 28, y + 164);
  ctx.textAlign = "left";
}

function drawInventoryConceptSelectedPanel(ctx, theme, run, data, selectedItem, x, y, width, height) {
  const item = selectedItem || { kind: "loot", label: "EMPTY", count: 0, description: "선택된 아이템 없음." };
  const weapons = ensureWeaponLoadoutState(run, data);
  const arm = weapons.arms?.[weapons.selectedSide] || weapons.arms?.right || {};
  const stats = computeArmWeaponStats(data, arm);
  const isWeapon = item.kind === "weapon";
  const maxHp = Math.max(1, Number(data.player?.maxHp ?? 100));
  const durability = isWeapon ? clamp((run.hp ?? maxHp) / maxHp, 0, 1) : clamp(Number(item.durability ?? item.quality ?? 0.92), 0, 1);

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 8,
    fill: "rgba(4, 9, 10, 0.78)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
  });
  drawBeveledPanel(ctx, theme, x + 16, y + 20, 146, height - 40, {
    cut: 4,
    fill: "rgba(255,255,255,0.055)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  drawInventoryConceptItemIcon(ctx, item, x + 42, y + 42, 92, true);

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 20px 'Segoe UI', sans-serif";
  ctx.fillText((item.label || "ITEM").toUpperCase().slice(0, 18), x + 184, y + 38);
  ctx.fillStyle = "rgba(245,248,251,0.62)";
  ctx.font = "800 14px 'Segoe UI', sans-serif";
  ctx.fillText(item.description || "선택한 아이템.", x + 184, y + 66);
  ctx.fillText(isWeapon ? "표준형 모델." : `보유 수량 ${Math.max(0, Number(item.count ?? 1))}`, x + 184, y + 90);
  ctx.fillStyle = theme.accentSecondary;
  ctx.fillText(isWeapon ? "내구도" : "상태", x + 184, y + 118);
  ctx.textAlign = "right";
  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(`${Math.round(durability * 100)}%`, x + width - 28, y + 118);
  ctx.textAlign = "left";
  drawInventoryConceptPips(ctx, x + 184, y + 130, width - 220, durability, theme.accentSecondary);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 14px 'Segoe UI', sans-serif";
  ctx.fillText(isWeapon ? "장탄수" : "분류", x + 184, y + 164);
  ctx.textAlign = "right";
  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(
    isWeapon ? `${arm.magazine ?? 0} / ${weapons.reserveAmmo?.[stats.ammoType] ?? 0}` : (item.category || "misc").toUpperCase(),
    x + width - 28,
    y + 164,
  );
  ctx.textAlign = "left";
}

function drawInventoryConceptFooter(ctx, theme, run, data, x, y, width) {
  const hpMax = Math.max(1, Number(data.player?.maxHp ?? 100));
  const hpRatio = clamp((run.hp ?? hpMax) / hpMax, 0, 1);
  const focusRatio = clamp((run.focus ?? 100) / Math.max(1, run.focusMax ?? 100), 0, 1);
  const meter = (label, value, current, max, meterX) => {
    ctx.fillStyle = "rgba(245,248,251,0.62)";
    ctx.font = "900 15px 'Segoe UI', sans-serif";
    ctx.fillText(label, meterX, y + 22);
    ctx.fillStyle = theme.accentSecondary;
    ctx.font = "900 20px 'Segoe UI', sans-serif";
    ctx.fillText(String(Math.round(current)), meterX + 76, y + 23);
    ctx.fillStyle = "rgba(245,248,251,0.58)";
    ctx.font = "800 15px 'Segoe UI', sans-serif";
    ctx.fillText(`/ ${Math.round(max)}`, meterX + 118, y + 22);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(meterX, y + 36, 230, 5);
    ctx.fillStyle = value <= 0.35 ? "#ff625d" : theme.accentSecondary;
    ctx.fillRect(meterX, y + 36, 230 * value, 5);
  };
  meter("체력", hpRatio, run.hp ?? hpMax, hpMax, x);
  meter("스태미나", focusRatio, run.focus ?? 100, run.focusMax ?? 100, x + 300);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(245,248,251,0.62)";
  ctx.font = "900 15px 'Segoe UI', sans-serif";
  ctx.fillText("소지금", x + width - 150, y + 22);
  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 20px 'Segoe UI', sans-serif";
  ctx.fillText(String(Math.max(0, Math.round(run.materials ?? 0))).padStart(4, "0"), x + width, y + 23);
  ctx.textAlign = "left";
}

function drawRunInventoryOverlayConcept(ctx, state, data, theme, options) {
  const run = state.run;
  const { parts, selectedPart, quickItems, materials, drift, stability } = options;
  const inventoryItems = getInventoryConceptItems(run, data, quickItems, materials);
  const overlay = run.inventoryOverlay || {};
  overlay.selectedIndex = clamp(Math.floor(Number(overlay.selectedIndex ?? 0)), 0, Math.max(0, inventoryItems.length - 1));
  const selectedInventoryItem = inventoryItems[overlay.selectedIndex] || null;
  const panelX = 18;
  const panelY = 28;
  const panelW = 1244;
  const panelH = 640;
  const leftX = panelX + 16;
  const leftY = panelY + 58;
  const leftW = 760;
  const leftH = 542;
  const rightX = panelX + 794;
  const rightY = leftY;
  const rightW = panelW - 810;
  const gridH = 392;

  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.66)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  drawBeveledPanel(ctx, theme, panelX, panelY + 30, panelW, panelH - 28, {
    cut: 10,
    fill: "rgba(2, 7, 9, 0.88)",
    stroke: "rgba(255,255,255,0.22)",
    innerLines: false,
  });

  drawBeveledPanel(ctx, theme, SCREEN_WIDTH / 2 - 150, panelY - 4, 300, 48, {
    cut: 12,
    fill: "rgba(2, 10, 12, 0.92)",
    stroke: "rgba(118,235,228,0.42)",
    innerLines: false,
  });
  ctx.textAlign = "center";
  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 36px 'Segoe UI', sans-serif";
  ctx.fillText("INVENTORY", SCREEN_WIDTH / 2, panelY + 32);
  ctx.textAlign = "left";
  drawBeveledPanel(ctx, theme, panelX + 4, panelY, 52, 34, {
    cut: 4,
    fill: "rgba(255,255,255,0.055)",
    stroke: "rgba(255,255,255,0.32)",
    innerLines: false,
  });
  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText("TAB", panelX + 17, panelY + 23);
  ctx.fillStyle = "rgba(245,248,251,0.58)";
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.fillText("인벤토리 닫기", panelX + 74, panelY + 23);

  drawInventoryConceptPortrait(ctx, theme, data, run, leftX, leftY, leftW, leftH);
  drawBeveledPanel(ctx, theme, leftX + 8, leftY + 28, 230, 54, {
    cut: 8,
    fill: "rgba(3,16,18,0.72)",
    stroke: "rgba(118,235,228,0.32)",
    innerLines: false,
  });
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 22px 'Segoe UI', sans-serif";
  ctx.fillText("BODY STATUS", leftX + 48, leftY + 63);
  drawInventoryConceptBodyMap(ctx, theme, leftX + 20, leftY + 116);
  drawInventoryConceptCallout(ctx, theme, run, "head", "HEAD", leftX + 150, leftY + 116, 132, 94, leftX + 358, leftY + 164, { side: "left" });
  drawInventoryConceptCallout(ctx, theme, run, "leftArm", "LEFT ARM", leftX + 64, leftY + 318, 166, 130, leftX + 285, leftY + 372, { side: "left", edgeRatioY: 0.45 });
  drawInventoryConceptCallout(ctx, theme, run, "core", "CORE", leftX + 550, leftY + 142, 148, 100, leftX + 472, leftY + 288, { side: "right" });
  drawInventoryConceptCallout(ctx, theme, run, "rightArm", "RIGHT ARM", leftX + 598, leftY + 316, 150, 96, leftX + 602, leftY + 344, { side: "right" });
  drawInventoryConceptCallout(ctx, theme, run, "legs", "LEGS", leftX + 604, leftY + 474, 136, 94, leftX + 560, leftY + 492, { side: "right" });

  drawInventoryConceptGridInteractive(ctx, theme, inventoryItems, overlay, rightX, rightY, rightW, gridH);
  drawInventoryConceptSelectedPanel(ctx, theme, run, data, selectedInventoryItem, rightX, rightY + gridH + 14, rightW, 170);
  drawInventoryConceptFooter(ctx, theme, run, data, panelX + 10, panelY + panelH - 6, panelW - 20);
  ctx.restore();
}

function drawRunInventoryOverlay(ctx, state, data, theme) {
  const run = state.run;
  if (!run?.inventoryOverlay?.active) {
    return;
  }

  const parts = getVisibleRunParts(state, run);
  const attachedParts = Array.isArray(state.meta?.attachedParts) ? state.meta.attachedParts : [];
  const attachedIds = new Set(attachedParts.map((part) => part.id));
  const attachedRightArm = attachedParts.find((part) => part.slot === "rightArm") || null;
  const selectedPart = parts[0] || attachedRightArm || null;
  const lootItems = Array.isArray(run.lootInventory) ? run.lootInventory : [];
  const inventoryItems = Array.isArray(run.inventory?.items) ? run.inventory.items : [];
  const quickItems = [];
  const quickItemKeys = new Set();
  [...inventoryItems, ...lootItems].forEach((item) => {
    if (!item) {
      return;
    }
    const key = `${item.crateId || "field"}:${item.id || item.name || quickItems.length}`;
    if (quickItemKeys.has(key)) {
      return;
    }
    quickItemKeys.add(key);
    quickItems.push(item);
  });
  quickItems.length = Math.min(quickItems.length, 6);
  const materials = Math.max(0, Math.round(run.materials ?? 0));
  const drift = attachedParts.reduce((total, part) => total + Math.max(0, Number(part.memoryResidue ?? part.corruption ?? 0)), 0);
  const stability = Math.max(0, 100 - drift);

  drawRunInventoryOverlayConcept(ctx, state, data, theme, {
    parts,
    attachedParts,
    attachedIds,
    selectedPart,
    lootItems,
    quickItems,
    materials,
    drift,
    stability,
  });
  return;

  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.52)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  const haze = ctx.createRadialGradient(670, 240, 120, 670, 280, 720);
  haze.addColorStop(0, "rgba(147,234,255,0.08)");
  haze.addColorStop(0.58, "rgba(6,12,18,0.28)");
  haze.addColorStop(1, "rgba(0,0,0,0.34)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const panelX = 56;
  const panelY = 48;
  const panelW = 1168;
  const panelH = 624;
  drawBeveledPanel(ctx, theme, panelX, panelY, panelW, panelH, {
    cut: 24,
    fill: "rgba(5, 10, 15, 0.9)",
    stroke: "rgba(210, 222, 190, 0.22)",
    glow: true,
    innerLines: true,
  });

  ctx.textAlign = "left";
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.fillText("OVERWORLD INVENTORY", panelX + 34, panelY + 30);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 28px 'Segoe UI', sans-serif";
  ctx.fillText("인벤토리", panelX + 34, panelY + 66);
  drawInventoryTopTabs(ctx, theme, panelX + 332, panelY + 28);
  ctx.fillStyle = theme.textMute;
  ctx.font = "800 11px 'Segoe UI', sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("ESC 뒤로   TAB 닫기", panelX + panelW - 34, panelY + 50);
  ctx.textAlign = "left";

  const topY = panelY + 108;
  const leftX = panelX + 34;
  const leftW = 340;
  const packX = leftX + leftW + 34;
  const packW = 474;
  const rightX = packX + packW + 34;
  const rightW = panelX + panelW - rightX - 34;

  drawInventorySectionHeader(ctx, theme, "BODY LOADOUT", "장착 파츠", leftX, topY, leftW);
  drawBeveledPanel(ctx, theme, leftX, topY + 28, leftW, 392, {
    cut: 15,
    fill: "rgba(8, 16, 21, 0.54)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  drawInventoryBodySilhouette(ctx, theme, leftX + 82, topY + 54, 116, 236);
  drawInventoryLoadoutSlot(ctx, theme, "HEAD", "TYPE-07A", leftX + 20, topY + 52, 102, 52);
  drawInventoryLoadoutSlot(ctx, theme, "CORE", "기본 프레임", leftX + 20, topY + 122, 102, 52);
  drawInventoryLoadoutSlot(ctx, theme, "R ARM", attachedRightArm?.name || "비어 있음", leftX + 142, topY + 122, 118, 62, { active: Boolean(attachedRightArm) });
  drawInventoryLoadoutSlot(ctx, theme, "L ARM", "기본 팔", leftX + 20, topY + 260, 102, 52);
  drawInventoryLoadoutSlot(ctx, theme, "LEGS", "기본 다리", leftX + 142, topY + 260, 118, 52);
  ctx.fillStyle = theme.textMute;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(`자아 안정도 ${stability}`, leftX + 20, topY + 374);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(leftX + 116, topY + 366, 138, 7);
  ctx.fillStyle = stability < 50 ? "#ff9fb4" : "#e7f47e";
  ctx.fillRect(leftX + 116, topY + 366, 138 * clamp(stability / 100, 0, 1), 7);
  drawBeveledPanel(ctx, theme, leftX - 4, topY - 22, leftW + 8, 24, {
    cut: 6,
    fill: "rgba(5, 10, 15, 0.94)",
    stroke: "rgba(255,255,255,0)",
    innerLines: false,
  });
  drawInventorySectionHeader(ctx, theme, "BODY STATUS", "파손 수치", leftX, topY, leftW);
  drawInventoryBodyStatusPanel(ctx, theme, data, run, leftX, topY + 28, leftW, 500);

  drawInventorySectionHeader(ctx, theme, "RECOVERED PARTS / BACKPACK", `파츠 ${parts.length} · 보관 ${lootItems.length}`, packX, topY, packW);
  drawBeveledPanel(ctx, theme, packX, topY + 28, packW, 366, {
    cut: 15,
    fill: "rgba(8, 16, 21, 0.58)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  const cell = 64;
  const gap = 10;
  const gridX = packX + 24;
  const gridY = topY + 56;
  for (let index = 0; index < 24; index += 1) {
    const column = index % 6;
    const row = Math.floor(index / 6);
    const item = parts[index] || null;
    drawInventoryBackpackCell(
      ctx,
      theme,
      item,
      gridX + column * (cell + gap),
      gridY + row * (cell + gap),
      cell,
      {
        selected: Boolean(selectedPart && item?.id === selectedPart.id),
        equipped: Boolean(item && attachedIds.has(item.id)),
      }
    );
  }

  drawInventoryDetailCard(ctx, theme, data, selectedPart, Boolean(selectedPart && attachedIds.has(selectedPart.id)), packX, topY + 416, packW, 100);

  drawInventorySectionHeader(ctx, theme, "FIELD ITEMS / QUICK USE", `자재 ${materials}`, rightX, topY, rightW);
  drawBeveledPanel(ctx, theme, rightX, topY + 28, rightW, 210, {
    cut: 15,
    fill: "rgba(8, 16, 21, 0.56)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  for (let index = 0; index < 6; index += 1) {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const quickSlotW = Math.max(76, Math.min(98, (rightW - 48) / 2));
    drawInventoryQuickSlot(
      ctx,
      theme,
      quickItems[index],
      rightX + 18 + column * (quickSlotW + 12),
      topY + 56 + row * 54,
      quickSlotW,
      42,
      index
    );
  }

  drawInventoryMemoryPocket(ctx, theme, data, selectedPart, drift, stability, rightX, topY + 274, rightW, 156);

  drawBeveledPanel(ctx, theme, rightX, topY + 456, rightW, 60, {
    cut: 10,
    fill: "rgba(255,255,255,0.04)",
    stroke: "rgba(255,255,255,0.1)",
    innerLines: false,
  });
  ctx.fillStyle = theme.textMute;
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText("피난처 조작", rightX + 16, topY + 478);
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText("장착과 잔몽은 피난처에서 확인", rightX + 16, topY + 502);

  ctx.fillStyle = theme.textMute;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText("장착과 잔몽은 피난처에서 확인", panelX + 34, panelY + panelH - 26);
  ctx.textAlign = "right";
  ctx.fillText("TAB 닫기", panelX + panelW - 34, panelY + panelH - 26);
  ctx.textAlign = "left";
  ctx.restore();
}

function drawAttackFx(ctx, run) {
  run.attackFx.forEach((effect) => {
    if (effect.type === "downDashShockwave") {
      const duration = Math.max(0.001, effect.duration ?? 0.28);
      const alpha = clamp((effect.life ?? 0) / duration, 0, 1);
      const progress = 1 - alpha;
      const width = Math.max(64, effect.width ?? 140);
      const height = Math.max(32, effect.height ?? 64);
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.globalAlpha = Math.min(1, alpha * 1.45);

      const glow = ctx.createRadialGradient(effect.x, effect.y, 0, effect.x, effect.y, width * 0.62);
      glow.addColorStop(0, `rgba(255, 248, 198, ${0.75 * alpha})`);
      glow.addColorStop(0.34, `rgba(246, 211, 111, ${0.42 * alpha})`);
      glow.addColorStop(1, "rgba(147, 234, 255, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(effect.x, effect.y, width * (0.22 + progress * 0.5), height * (0.14 + progress * 0.2), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(245, 248, 251, ${0.86 * alpha})`;
      ctx.lineWidth = 3 + progress * 4;
      ctx.beginPath();
      ctx.ellipse(effect.x, effect.y + height * 0.08, width * (0.28 + progress * 0.44), height * (0.1 + progress * 0.16), 0, Math.PI * 0.04, Math.PI * 0.96);
      ctx.stroke();

      ctx.strokeStyle = effect.hit
        ? `rgba(255, 214, 128, ${0.72 * alpha})`
        : `rgba(147, 234, 255, ${0.52 * alpha})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(effect.x, effect.y - height * (0.5 + progress * 0.1));
      ctx.lineTo(effect.x, effect.y + height * (0.62 + progress * 0.32));
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.strokeStyle = `rgba(244, 239, 226, ${effect.life / 0.12})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, 44, effect.facing === 1 ? -0.8 : 1.9, effect.facing === 1 ? 0.8 : 3.7);
    ctx.stroke();
  });
}

function drawRecoilFx(ctx, run) {
  run.recoilFx.forEach((effect) => {
    const alpha = Math.max(0, effect.life / effect.duration);
    if (effect.type === "weapon-blast") {
      const progress = 1 - alpha;
      const chargeLevel = clamp(effect.chargeLevel ?? ((effect.charge ?? 1) - 1) / 2.4, 0, 1);
      const blastScale = 1 + chargeLevel * 1.15;
      const radius = (effect.radius ?? 92) * (0.68 + progress * 0.28) * blastScale;
      const coreRadius = Math.max(10, radius * 0.22);
      const dirX = effect.dirX ?? 1;
      const dirY = effect.dirY ?? 0;
      const normalX = -dirY;
      const normalY = dirX;
      const originX = Number.isFinite(effect.originX) ? effect.originX : effect.x - dirX * radius * 0.7;
      const originY = Number.isFinite(effect.originY) ? effect.originY : effect.y - dirY * radius * 0.7;
      const flashLength = radius * (1.62 + progress * 0.52 + chargeLevel * 0.72);
      const flashWidth = radius * (0.3 + progress * 0.14 + chargeLevel * 0.18);
      const noseX = effect.x + dirX * flashLength;
      const noseY = effect.y + dirY * flashLength;
      const tailX = effect.x - dirX * radius * 0.35;
      const tailY = effect.y - dirY * radius * 0.35;

      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      const glow = ctx.createRadialGradient(effect.x, effect.y, 0, effect.x, effect.y, radius * 0.82);
      glow.addColorStop(0, `rgba(255, 255, 255, ${0.88 * alpha})`);
      glow.addColorStop(0.22, `rgba(255, 214, 128, ${0.72 * alpha})`);
      glow.addColorStop(0.54, `rgba(255, 118, 74, ${0.34 * alpha})`);
      glow.addColorStop(1, "rgba(98, 214, 255, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(effect.x, effect.y, radius * 0.82, radius * 0.48, Math.atan2(dirY, dirX), 0, Math.PI * 2);
      ctx.fill();

      const cone = ctx.createLinearGradient(originX, originY, noseX, noseY);
      cone.addColorStop(0, `rgba(147, 234, 255, ${0.06 * alpha})`);
      cone.addColorStop(0.18, `rgba(255, 255, 255, ${0.9 * alpha})`);
      cone.addColorStop(0.48, `rgba(255, 214, 128, ${0.72 * alpha})`);
      cone.addColorStop(1, "rgba(255, 118, 74, 0)");
      ctx.shadowColor = "rgba(255, 238, 189, 0.95)";
      ctx.shadowBlur = 20;
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(tailX + normalX * flashWidth * 0.52, tailY + normalY * flashWidth * 0.52);
      ctx.lineTo(effect.x + normalX * flashWidth, effect.y + normalY * flashWidth);
      ctx.lineTo(noseX, noseY);
      ctx.lineTo(effect.x - normalX * flashWidth, effect.y - normalY * flashWidth);
      ctx.lineTo(tailX - normalX * flashWidth * 0.52, tailY - normalY * flashWidth * 0.52);
      ctx.closePath();
      ctx.fill();

      ctx.shadowColor = "rgba(255, 255, 255, 0.92)";
      ctx.shadowBlur = 12;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.88 * alpha})`;
      ctx.lineWidth = 6 + progress * 4;
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.lineTo(effect.x + dirX * flashLength * 0.86, effect.y + dirY * flashLength * 0.86);
      ctx.stroke();

      ctx.shadowColor = "rgba(147, 234, 255, 0.9)";
      ctx.shadowBlur = 10;
      ctx.strokeStyle = `rgba(147, 234, 255, ${0.5 * alpha})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(effect.x - normalX * radius * 0.62, effect.y - normalY * radius * 0.62);
      ctx.quadraticCurveTo(
        effect.x + dirX * radius * 0.25,
        effect.y + dirY * radius * 0.25,
        effect.x + normalX * radius * 0.62,
        effect.y + normalY * radius * 0.62,
      );
      ctx.stroke();

      ctx.shadowBlur = 10;
      const sparkCount = 5 + Math.round(chargeLevel * 7);
      for (let index = -sparkCount; index <= sparkCount; index += 1) {
        const spread = index * (0.12 + chargeLevel * 0.018);
        const sparkDirX = dirX + normalX * spread;
        const sparkDirY = dirY + normalY * spread;
        const centerBias = Math.max(0, sparkCount - Math.abs(index));
        const sparkLength = radius * (0.8 + centerBias * 0.08 + chargeLevel * 0.46);
        const startBack = radius * (0.12 + Math.abs(index) * 0.025);
        ctx.strokeStyle = index === 0
          ? `rgba(255, 255, 255, ${0.78 * alpha})`
          : `rgba(255, 220, 152, ${0.5 * alpha})`;
        ctx.lineWidth = index === 0 ? 4 : 1.8;
        ctx.beginPath();
        ctx.moveTo(effect.x - sparkDirX * startBack, effect.y - sparkDirY * startBack);
        ctx.lineTo(effect.x + sparkDirX * sparkLength, effect.y + sparkDirY * sparkLength);
        ctx.stroke();
      }

      ctx.shadowBlur = 0;
      ctx.fillStyle = `rgba(255, 255, 255, ${0.78 * alpha})`;
      ctx.beginPath();
      ctx.ellipse(effect.x, effect.y, coreRadius * 1.35 * alpha, coreRadius * 0.75 * alpha, Math.atan2(dirY, dirX), 0, Math.PI * 2);
      ctx.fill();

      if (chargeLevel > 0.18) {
        ctx.strokeStyle = `rgba(255, 246, 214, ${0.44 * alpha * chargeLevel})`;
        ctx.lineWidth = 2.5 + chargeLevel * 3.5;
        ctx.beginPath();
        ctx.moveTo(effect.x - normalX * radius * (0.72 + chargeLevel * 0.25), effect.y - normalY * radius * (0.72 + chargeLevel * 0.25));
        ctx.quadraticCurveTo(
          effect.x + dirX * radius * (0.7 + chargeLevel * 0.35),
          effect.y + dirY * radius * (0.7 + chargeLevel * 0.35),
          effect.x + normalX * radius * (0.72 + chargeLevel * 0.25),
          effect.y + normalY * radius * (0.72 + chargeLevel * 0.25),
        );
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    if (effect.weaponType === "recoil-charge") {
      const progress = clamp(effect.progress ?? 0, 0, 1);
      const pulse = 1 - alpha;
      const radius = (effect.radius ?? 52) * (effect.scale ?? 1) * (1 + pulse * 0.2);
      const color = effect.color || "#93eaff";

      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.lineCap = "round";
      ctx.shadowColor = color;
      ctx.shadowBlur = 14 + progress * 16;
      ctx.strokeStyle = `rgba(245, 251, 255, ${0.68 * alpha})`;
      ctx.lineWidth = 3.5 + progress * 2.5;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.shadowBlur = 22 + progress * 20;
      ctx.strokeStyle = `rgba(98, 214, 255, ${0.42 * alpha})`;
      ctx.lineWidth = 9 + progress * 7;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius * 0.94, 0, Math.PI * 2);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = `rgba(245, 251, 255, ${0.3 * alpha})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius * 1.16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const normalX = -effect.dirY;
    const normalY = effect.dirX;

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineCap = "round";
    for (let index = -1; index <= 1; index += 1) {
      const spread = index * 0.16;
      const dirX = effect.dirX + normalX * spread;
      const dirY = effect.dirY + normalY * spread;
      const length = 130 + Math.abs(index) * 34;
      ctx.strokeStyle = `rgba(233, 247, 255, ${0.72 * alpha})`;
      ctx.lineWidth = index === 0 ? 5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(effect.x, effect.y);
      ctx.lineTo(effect.x + dirX * length, effect.y + dirY * length);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(147, 234, 255, ${0.4 * alpha})`;
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, 34 * alpha, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function drawWeaponModulesWorld(ctx, run) {
  (run.playerBullets || []).forEach((bullet) => {
    const alpha = clamp((bullet.life ?? 0) / Math.max(0.001, bullet.duration ?? 0.2), 0, 1);
    const dirX = bullet.dirX ?? 1;
    const dirY = bullet.dirY ?? 0;
    const trail = bullet.trailLength ?? 62;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.lineCap = "round";
    ctx.shadowColor = "rgba(233, 247, 255, 0.86)";
    ctx.shadowBlur = 14;
    ctx.strokeStyle = `rgba(233, 247, 255, ${0.9 * alpha})`;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(bullet.x - dirX * trail, bullet.y - dirY * trail);
    ctx.lineTo(bullet.x, bullet.y);
    ctx.stroke();

    ctx.shadowBlur = 8;
    ctx.strokeStyle = `rgba(231, 244, 126, ${0.62 * alpha})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(bullet.x - dirX * trail * 0.52, bullet.y - dirY * trail * 0.52);
    ctx.lineTo(bullet.x + dirX * 7, bullet.y + dirY * 7);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.95 * alpha})`;
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, bullet.radius ?? 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  (run.weaponBarriers || []).forEach((barrier) => {
    const alpha = clamp((barrier.life ?? 0) / Math.max(0.001, barrier.duration ?? 0.2), 0, 1);
    const angle = Math.atan2(barrier.dirY ?? 0, barrier.dirX ?? 1);
    ctx.save();
    ctx.translate(barrier.x, barrier.y);
    ctx.rotate(angle);
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = `rgba(231, 244, 126, ${0.12 * alpha})`;
    ctx.fillRect(-barrier.width * 0.5, -barrier.height * 0.5, barrier.width, barrier.height);
    ctx.strokeStyle = `rgba(231, 244, 126, ${0.72 * alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-barrier.width * 0.42, -barrier.height * 0.34);
    ctx.lineTo(barrier.width * 0.42, -barrier.height * 0.12);
    ctx.lineTo(barrier.width * 0.42, barrier.height * 0.12);
    ctx.lineTo(-barrier.width * 0.42, barrier.height * 0.34);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  });

  (run.weaponMissiles || []).forEach((missile) => {
    const alpha = clamp((missile.life ?? 0) / Math.max(0.001, missile.duration ?? 0.9), 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(135, 225, 255, ${0.58 * alpha})`;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(missile.x - (missile.dirX ?? 1) * 24, missile.y - (missile.dirY ?? 0) * 24);
    ctx.lineTo(missile.x, missile.y);
    ctx.stroke();
    ctx.fillStyle = `rgba(245, 248, 251, ${0.86 * alpha})`;
    ctx.beginPath();
    ctx.arc(missile.x, missile.y, missile.radius ?? 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function drawDamageNumbers(ctx, run) {
  (run.damageNumbers || []).forEach((number) => {
    const ratio = clamp((number.life ?? 0) / Math.max(0.001, number.duration ?? 0.7), 0, 1);
    const hasAmount = Math.abs(number.amount ?? 0) > 0;
    const text = number.label && hasAmount ? `${number.label} ${number.amount}` : number.label || `-${number.amount ?? 0}`;
    const critical = Boolean(number.critical);
    const scale = number.scale ?? 1;
    ctx.save();
    ctx.globalAlpha = Math.min(1, ratio * 1.45);
    ctx.font = critical
      ? `900 ${Math.round(22 * scale)}px 'Segoe UI', sans-serif`
      : number.label
        ? `800 ${Math.round(15 * scale)}px 'Segoe UI', sans-serif`
        : `800 ${Math.round(18 * scale)}px 'Segoe UI', sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = critical ? 6 : 4;
    ctx.strokeStyle = critical ? "rgba(32, 0, 7, 0.92)" : "rgba(3, 6, 10, 0.8)";
    ctx.strokeText(text, number.x, number.y);
    ctx.fillStyle = number.color || "#f5f8fb";
    ctx.shadowColor = number.color || "rgba(245, 248, 251, 0.78)";
    ctx.shadowBlur = critical ? 18 : 8;
    ctx.fillText(text, number.x, number.y);
    ctx.restore();
  });
}

function drawDodgeFx(ctx, run) {
  (run.dodgeFx || []).forEach((effect) => {
    const ratio = clamp((effect.life ?? 0) / Math.max(0.001, effect.duration ?? 0.4), 0, 1);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = Math.min(1, ratio * 1.4);
    ctx.font = "900 18px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "rgba(2, 5, 10, 0.9)";
    ctx.strokeText(effect.label || "DODGE", effect.x, effect.y);
    ctx.fillStyle = "#e9f7ff";
    ctx.shadowColor = "rgba(135, 225, 255, 0.95)";
    ctx.shadowBlur = 18;
    ctx.fillText(effect.label || "DODGE", effect.x, effect.y);
    ctx.restore();
  });
}

function drawProjectileDodgeOverlay(ctx, run, data) {
  const duration = Math.max(0.001, run.dodgeSlowDuration ?? 0.32);
  const ratio = clamp((run.dodgeSlowTimer ?? 0) / duration, 0, 1);
  if (ratio <= 0.01) {
    return;
  }

  const eased = 1 - Math.pow(1 - ratio, 2);
  ctx.save();
  ctx.fillStyle = `rgba(1, 5, 13, ${0.32 * eased})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  ctx.globalCompositeOperation = "screen";
  const pulse = 0.55 + Math.sin((run.time ?? 0) * 28) * 0.45;
  const leftEdge = ctx.createLinearGradient(0, 0, SCREEN_WIDTH * 0.42, 0);
  leftEdge.addColorStop(0, `rgba(72, 132, 255, ${0.16 * eased})`);
  leftEdge.addColorStop(0.48, `rgba(135, 225, 255, ${0.08 * eased})`);
  leftEdge.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const rightEdge = ctx.createLinearGradient(SCREEN_WIDTH, 0, SCREEN_WIDTH * 0.58, 0);
  rightEdge.addColorStop(0, `rgba(135, 225, 255, ${0.14 * eased})`);
  rightEdge.addColorStop(0.54, `rgba(72, 132, 255, ${0.065 * eased})`);
  rightEdge.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rightEdge;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const cameraZoom = getRunCameraZoom(run, data);
  const playerX = (run.player.x - run.cameraX + run.player.width * 0.5) * cameraZoom;
  const playerY = (run.player.y - run.cameraY + run.player.height * 0.48) * cameraZoom;
  const aura = ctx.createRadialGradient(playerX, playerY, 12, playerX, playerY, 210);
  aura.addColorStop(0, `rgba(175, 234, 255, ${0.24 * eased})`);
  aura.addColorStop(0.36, `rgba(72, 132, 255, ${0.14 * eased})`);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.strokeStyle = `rgba(135, 225, 255, ${0.28 * eased})`;
  ctx.lineWidth = 2 + pulse * 1.2;
  ctx.beginPath();
  ctx.moveTo(SCREEN_WIDTH * 0.5 - 72, SCREEN_HEIGHT * 0.5);
  ctx.lineTo(SCREEN_WIDTH * 0.5 - 18, SCREEN_HEIGHT * 0.5);
  ctx.moveTo(SCREEN_WIDTH * 0.5 + 18, SCREEN_HEIGHT * 0.5);
  ctx.lineTo(SCREEN_WIDTH * 0.5 + 72, SCREEN_HEIGHT * 0.5);
  ctx.stroke();

  ctx.strokeStyle = `rgba(231, 244, 126, ${0.16 * eased})`;
  ctx.lineWidth = 1.4;
  for (let index = 0; index < 3; index += 1) {
    const y = SCREEN_HEIGHT * (0.36 + index * 0.12) + Math.sin((run.time ?? 0) * 20 + index) * 7;
    ctx.beginPath();
    ctx.moveTo(SCREEN_WIDTH * 0.24, y);
    ctx.lineTo(SCREEN_WIDTH * 0.76, y - 18);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRecoilAimWorld(ctx, run) {
  const aim = run.recoilAim;
  const blend = aim?.aiming
    ? Math.max(run.player.recoilFocusBlend ?? 0, aim.active ? 0.75 : 0.34)
    : (run.player.recoilFocusBlend ?? 0);
  if (!aim || blend <= 0.02) {
    return;
  }

  const alpha = Math.min(1, blend);
  const shotLength = 180;
  const recoilLength = 116;
  const shotEndX = aim.originX + aim.shotDirX * shotLength;
  const shotEndY = aim.originY + aim.shotDirY * shotLength;
  const recoilEndX = aim.originX + aim.recoilDirX * recoilLength;
  const recoilEndY = aim.originY + aim.recoilDirY * recoilLength;

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineCap = "round";
  ctx.strokeStyle = `rgba(233, 247, 255, ${0.58 * alpha})`;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(aim.originX, aim.originY);
  ctx.lineTo(shotEndX, shotEndY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = `rgba(231, 244, 126, ${0.82 * alpha})`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(aim.originX, aim.originY);
  ctx.lineTo(recoilEndX, recoilEndY);
  ctx.stroke();

  const arrowAngle = Math.atan2(aim.recoilDirY, aim.recoilDirX);
  ctx.fillStyle = `rgba(231, 244, 126, ${0.9 * alpha})`;
  ctx.beginPath();
  ctx.moveTo(recoilEndX, recoilEndY);
  ctx.lineTo(
    recoilEndX - Math.cos(arrowAngle - 0.55) * 18,
    recoilEndY - Math.sin(arrowAngle - 0.55) * 18,
  );
  ctx.lineTo(
    recoilEndX - Math.cos(arrowAngle + 0.55) * 18,
    recoilEndY - Math.sin(arrowAngle + 0.55) * 18,
  );
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = `rgba(147, 234, 255, ${0.5 * alpha})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(shotEndX, shotEndY, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, run) {
  run.particles.forEach((particle) => {
    const alpha = Math.max(0, particle.maxLife ? particle.life / particle.maxLife : particle.life);
    ctx.globalAlpha = alpha;
    if (particle.shape === "concreteShard") {
      const width = Math.max(2, particle.width ?? particle.radius * 2);
      const height = Math.max(2, particle.height ?? particle.radius);
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.rotation ?? 0);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.moveTo(-width * 0.5, -height * 0.35);
      ctx.lineTo(width * 0.2, -height * 0.55);
      ctx.lineTo(width * 0.55, height * 0.04);
      ctx.lineTo(width * 0.08, height * 0.5);
      ctx.lineTo(-width * 0.48, height * 0.28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = `rgba(32, 35, 34, ${0.28 * alpha})`;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = `rgba(210, 210, 198, ${0.22 * alpha})`;
      ctx.fillRect(-width * 0.25, -height * 0.18, width * 0.34, Math.max(1, height * 0.12));
      ctx.restore();
      return;
    }
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

function drawRecoilFocusOverlay(ctx, run, data) {
  const blend = run.player.recoilFocusBlend ?? 0;
  if (blend <= 0.02) {
    return;
  }

  const cameraZoom = getRunCameraZoom(run, data);
  const playerX = (run.player.x - run.cameraX + run.player.width / 2) * cameraZoom;
  const playerY = (run.player.y - run.cameraY + run.player.height * 0.48) * cameraZoom;
  const aim = run.recoilAim;
  const effectTime = Number.isFinite(run.time) ? run.time : 0;

  ctx.save();

  ctx.fillStyle = `rgba(3, 8, 18, ${0.025 * blend})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.globalCompositeOperation = "screen";
  const pulse = 0.5 + Math.sin(effectTime * 18) * 0.5;
  const edgeAlpha = (0.1 + pulse * 0.05) * blend;
  const leftEdge = ctx.createLinearGradient(0, 0, SCREEN_WIDTH * 0.38, 0);
  leftEdge.addColorStop(0, `rgba(72, 132, 255, ${edgeAlpha})`);
  leftEdge.addColorStop(0.48, `rgba(135, 225, 255, ${edgeAlpha * 0.42})`);
  leftEdge.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = leftEdge;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const rightEdge = ctx.createLinearGradient(SCREEN_WIDTH, 0, SCREEN_WIDTH * 0.62, 0);
  rightEdge.addColorStop(0, `rgba(135, 225, 255, ${edgeAlpha * 0.88})`);
  rightEdge.addColorStop(0.54, `rgba(72, 132, 255, ${edgeAlpha * 0.36})`);
  rightEdge.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = rightEdge;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const auraRadius = 175 * cameraZoom;
  const aura = ctx.createRadialGradient(
    playerX,
    playerY,
    18 * cameraZoom,
    playerX,
    playerY,
    auraRadius,
  );
  aura.addColorStop(0, `rgba(175, 234, 255, ${0.22 * blend})`);
  aura.addColorStop(0.35, `rgba(72, 132, 255, ${0.12 * blend})`);
  aura.addColorStop(0.74, `rgba(135, 225, 255, ${0.055 * blend})`);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const facingFallback = Number.isFinite(run.player.facing) ? -run.player.facing : -1;
  const ghostDirX = aim?.recoilDirX ?? run.player.recoilDirX ?? facingFallback;
  const ghostDirY = aim?.recoilDirY ?? run.player.recoilDirY ?? 0;
  const ghostColors = ["175, 234, 255", "72, 132, 255", "135, 225, 255"];
  ctx.lineCap = "round";
  for (let index = 0; index < 3; index += 1) {
    const offset = (index + 1) * 18 * cameraZoom;
    const ghostX = playerX + ghostDirX * offset;
    const ghostY = playerY + ghostDirY * offset * 0.5;
    ctx.strokeStyle = `rgba(${ghostColors[index]}, ${(0.26 * blend) / (index + 1)})`;
    ctx.lineWidth = Math.max(1, (3 - index) * cameraZoom);
    ctx.beginPath();
    ctx.ellipse(
      ghostX,
      ghostY,
      (38 + index * 10) * cameraZoom,
      (60 + index * 9) * cameraZoom,
      ghostDirX * -0.18,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }

  const scanOffset = (effectTime * 520) % 22;
  if (!LOW_PERFORMANCE_MODE) {
    ctx.fillStyle = `rgba(135, 225, 255, ${0.028 * blend})`;
    for (let y = -scanOffset; y < SCREEN_HEIGHT; y += 22) {
      ctx.fillRect(0, y, SCREEN_WIDTH, 1);
    }
  }

  ctx.strokeStyle = `rgba(72, 132, 255, ${0.12 * blend})`;
  ctx.lineWidth = 2;
  for (let index = 0; index < (LOW_PERFORMANCE_MODE ? 2 : 4); index += 1) {
    const y = ((effectTime * 180 + index * 173) % (SCREEN_HEIGHT + 80)) - 40;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      SCREEN_WIDTH * 0.28,
      y - 18 * cameraZoom,
      SCREEN_WIDTH * 0.62,
      y + 24 * cameraZoom,
      SCREEN_WIDTH,
      y - 8 * cameraZoom,
    );
    ctx.stroke();
  }

  ctx.globalCompositeOperation = "screen";

  if (aim) {
    const targetX = (aim.targetX - run.cameraX) * cameraZoom;
    const targetY = (aim.targetY - run.cameraY) * cameraZoom;
    ctx.strokeStyle = `rgba(147, 234, 255, ${0.72 * blend})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(targetX, targetY, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(targetX - 22, targetY);
    ctx.lineTo(targetX - 8, targetY);
    ctx.moveTo(targetX + 8, targetY);
    ctx.lineTo(targetX + 22, targetY);
    ctx.moveTo(targetX, targetY - 22);
    ctx.lineTo(targetX, targetY - 8);
    ctx.moveTo(targetX, targetY + 8);
    ctx.lineTo(targetX, targetY + 22);
    ctx.stroke();
  }
  ctx.restore();
}

function drawNightPostProcess(ctx, run, data, pulse = 0) {
  const strength = getNightPostProcessStrength(run, data);
  if (strength <= 0) {
    return;
  }
  const overlay = ensureNightOverlayCanvas();
  if (!overlay) {
    return;
  }

  const cameraZoom = getRunCameraZoom(run, data);
  const playerX = (run.player.x - run.cameraX + run.player.width / 2) * cameraZoom;
  const playerY = (run.player.y - run.cameraY + run.player.height / 2) * cameraZoom;
  const lightBoost = run.player.lightActive ? 1 : 0;
  const duskProgress = getDuskProgress(run, data);
  const headPenalty = getHeadVisionPenalty(run);
  const sightPenaltyScale = clamp(1 - headPenalty * 0.72, 0.58, 1);
  const lightPenaltyScale = clamp(1 - headPenalty * 0.42, 0.7, 1);
  const baseSightFactor = run.timePhase === "night"
    ? 0.32
    : lerp(0.58, 0.34, duskProgress);
  const litSightFactor = run.timePhase === "night"
    ? 0.54
    : lerp(0.64, 0.52, duskProgress);
  const sightRadius = lightBoost
    ? SCREEN_HEIGHT * litSightFactor * lightPenaltyScale
    : SCREEN_HEIGHT * baseSightFactor * sightPenaltyScale;
  const clearCoreRadius = lightBoost
    ? Math.min(164, sightRadius * 0.38)
    : Math.min(108, sightRadius * 0.34);
  const transition = clamp(Number(run.nightTransitionTimer || 0) / NIGHT_TRANSITION_SECONDS, 0, 1);
  const transitionPulse = Math.sin((1 - transition) * Math.PI) * transition;
  const sanityPenalty = run.sanity < 40 ? 0.12 : run.sanity < 70 ? 0.05 : 0;
  const overlayCtx = overlay.ctx;
  const lightBlockers = getScreenLightBlockers(data, run, cameraZoom);

  overlayCtx.save();
  overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
  overlayCtx.clearRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  overlayCtx.globalCompositeOperation = "source-over";

  overlayCtx.fillStyle = `rgba(1, 4, 9, ${Math.min(0.94, 0.46 + 0.4 * strength + sanityPenalty)})`;
  overlayCtx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const colorWash = overlayCtx.createLinearGradient(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  colorWash.addColorStop(0, `rgba(18, 64, 92, ${0.08 * strength})`);
  colorWash.addColorStop(0.44, `rgba(7, 28, 48, ${0.08 * strength})`);
  colorWash.addColorStop(1, `rgba(0, 3, 12, ${0.22 * strength})`);
  overlayCtx.fillStyle = colorWash;
  overlayCtx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const edgeShade = overlayCtx.createRadialGradient(
    SCREEN_WIDTH * 0.5,
    SCREEN_HEIGHT * 0.5,
    SCREEN_HEIGHT * 0.22,
    SCREEN_WIDTH * 0.5,
    SCREEN_HEIGHT * 0.5,
    SCREEN_WIDTH * 0.68,
  );
  edgeShade.addColorStop(0, "rgba(0,0,0,0)");
  edgeShade.addColorStop(0.5, `rgba(0,10,20,${0.18 * strength})`);
  edgeShade.addColorStop(1, `rgba(0,0,0,${0.62 * strength})`);
  overlayCtx.fillStyle = edgeShade;
  overlayCtx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const verticalShade = overlayCtx.createLinearGradient(0, 0, 0, SCREEN_HEIGHT);
  verticalShade.addColorStop(0, `rgba(0, 4, 12, ${0.34 * strength})`);
  verticalShade.addColorStop(0.26, "rgba(0, 4, 12, 0)");
  verticalShade.addColorStop(0.74, "rgba(0, 4, 12, 0)");
  verticalShade.addColorStop(1, `rgba(0, 4, 12, ${0.42 * strength})`);
  overlayCtx.fillStyle = verticalShade;
  overlayCtx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  overlayCtx.globalCompositeOperation = "destination-out";
  fillOccludedLight(overlayCtx, playerX, playerY, clearCoreRadius, lightBlockers, "rgba(0,0,0,1)");

  const sight = overlayCtx.createRadialGradient(playerX, playerY, clearCoreRadius * 0.55, playerX, playerY, sightRadius);
  sight.addColorStop(0, `rgba(0,0,0,${0.9 + lightBoost * 0.08})`);
  sight.addColorStop(0.36, `rgba(0,0,0,${0.58 + lightBoost * 0.18})`);
  sight.addColorStop(0.72, `rgba(0,0,0,${0.18 + lightBoost * 0.08})`);
  sight.addColorStop(1, "rgba(0,0,0,0)");
  fillOccludedLight(overlayCtx, playerX, playerY, sightRadius, lightBlockers, sight);

  const lanternLights = getLanternScreenLights(data, run, cameraZoom);
  drawLanternCutouts(overlayCtx, lanternLights, 0, 0, 1, lightBlockers);

  if (run.player.lightActive) {
    const direction = getFlashlightDirection(run);
    const coneLength = SCREEN_HEIGHT * (run.timePhase === "night" ? 0.92 : 0.82) * lightPenaltyScale;
    const coneAngle = Math.PI * 0.21;
    const heading = Math.atan2(direction.y, direction.x);
    const gradient = overlayCtx.createRadialGradient(playerX, playerY, 18, playerX, playerY, coneLength);
    gradient.addColorStop(0, "rgba(0,0,0,0.98)");
    gradient.addColorStop(0.36, "rgba(0,0,0,0.84)");
    gradient.addColorStop(0.72, "rgba(0,0,0,0.36)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    overlayCtx.save();
    overlayCtx.beginPath();
    overlayCtx.moveTo(playerX, playerY);
    overlayCtx.arc(playerX, playerY, coneLength, heading - coneAngle, heading + coneAngle);
    overlayCtx.closePath();
    overlayCtx.clip();
    overlayCtx.fillStyle = gradient;
    overlayCtx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    overlayCtx.restore();
  }

  overlayCtx.globalCompositeOperation = "screen";
  const halo = overlayCtx.createRadialGradient(playerX, playerY, 10, playerX, playerY, sightRadius * 0.72);
  halo.addColorStop(0, `rgba(154, 231, 255, ${0.16 * strength + lightBoost * 0.12})`);
  halo.addColorStop(0.62, `rgba(42, 148, 188, ${0.06 * strength})`);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  fillOccludedLight(overlayCtx, playerX, playerY, sightRadius * 0.72, lightBlockers, halo);

  lanternLights.forEach((lantern) => {
    const radius = getLanternLightRadius(lantern);
    const lanternHalo = overlayCtx.createRadialGradient(lantern.x, lantern.y, 8, lantern.x, lantern.y, radius);
    lanternHalo.addColorStop(0, `rgba(237, 248, 152, ${0.16 * strength})`);
    lanternHalo.addColorStop(0.48, `rgba(137, 214, 176, ${0.06 * strength})`);
    lanternHalo.addColorStop(1, "rgba(0,0,0,0)");
    fillOccludedLight(overlayCtx, lantern.x, lantern.y, radius, lightBlockers, lanternHalo);
  });

  if (run.player.lightActive) {
    const direction = getFlashlightDirection(run);
    const coneLength = SCREEN_HEIGHT * (run.timePhase === "night" ? 0.86 : 0.74) * lightPenaltyScale;
    const coneAngle = Math.PI * 0.18;
    const heading = Math.atan2(direction.y, direction.x);
    const beam = overlayCtx.createRadialGradient(playerX, playerY, 12, playerX, playerY, coneLength);
    beam.addColorStop(0, "rgba(231, 244, 126, 0.18)");
    beam.addColorStop(0.4, "rgba(147, 234, 255, 0.08)");
    beam.addColorStop(1, "rgba(0,0,0,0)");
    overlayCtx.save();
    overlayCtx.beginPath();
    overlayCtx.moveTo(playerX, playerY);
    overlayCtx.arc(playerX, playerY, coneLength, heading - coneAngle, heading + coneAngle);
    overlayCtx.closePath();
    overlayCtx.clip();
    overlayCtx.fillStyle = beam;
    overlayCtx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    overlayCtx.restore();
  }

  if (!LOW_PERFORMANCE_MODE) {
    overlayCtx.globalCompositeOperation = "screen";
    overlayCtx.strokeStyle = `rgba(92, 196, 232, ${0.03 * strength})`;
    overlayCtx.lineWidth = 1;
    const drift = (pulse * 18) % 44;
    for (let y = -drift; y < SCREEN_HEIGHT + 44; y += 44) {
      overlayCtx.beginPath();
      overlayCtx.moveTo(0, y);
      overlayCtx.bezierCurveTo(SCREEN_WIDTH * 0.32, y - 16, SCREEN_WIDTH * 0.64, y + 18, SCREEN_WIDTH, y - 8);
      overlayCtx.stroke();
    }
  }

  if (transitionPulse > 0.001) {
    overlayCtx.globalCompositeOperation = "screen";
    overlayCtx.fillStyle = `rgba(134, 218, 255, ${0.1 * transitionPulse})`;
    overlayCtx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    overlayCtx.globalCompositeOperation = "source-over";
    overlayCtx.strokeStyle = `rgba(188, 246, 255, ${0.34 * transitionPulse})`;
    overlayCtx.lineWidth = 2 + transitionPulse * 5;
    overlayCtx.beginPath();
    overlayCtx.arc(playerX, playerY, 70 + transitionPulse * 320, 0, Math.PI * 2);
    overlayCtx.stroke();
  }

  overlayCtx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.drawImage(overlay.canvas, 0, 0);
  ctx.restore();
}

function drawWorldPrompt(ctx, run, theme) {
  if (!run.prompt || !run.promptWorld) {
    return;
  }
  const x = run.promptWorld.x;
  const y = run.promptWorld.y;
  const width = Math.max(210, ctx.measureText(run.prompt).width + 34);
  drawBeveledPanel(ctx, theme, x - width / 2, y - 34, width, 34, {
    cut: 10,
    fill: "rgba(6, 12, 18, 0.74)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
  });
  ctx.fillStyle = theme.accent;
  ctx.font = "14px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(run.prompt, x, y - 12);
  ctx.textAlign = "left";
}

function drawNpcPlacements(ctx, state, data, theme) {
  getActiveNpcPlacementsForRender(state, data).forEach((placement) => {
    const profile = getNpcProfileForRender(data, placement);
    const visual = profile.visual || {};
    const pulse = Math.sin((state.pulse || 0) * 2.4 + placement.x * 0.01) * 0.5 + 0.5;
    const x = placement.x;
    const y = placement.y;
    const w = placement.width;
    const h = placement.height;
    const cx = x + w * 0.5;

    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    const glow = ctx.createRadialGradient(cx, y + h * 0.55, 8, cx, y + h * 0.55, Math.max(w, h) * 0.85);
    glow.addColorStop(0, "rgba(147,234,255,0.14)");
    glow.addColorStop(1, "rgba(147,234,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x - w, y - h * 0.4, w * 3, h * 1.8);

    ctx.fillStyle = "rgba(4, 8, 12, 0.82)";
    ctx.strokeStyle = visual.accentColor || "rgba(147,234,255,0.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, y + h * 0.28, w * 0.32, h * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, y + h * 0.38);
    ctx.quadraticCurveTo(x + w * 0.1, y + h * 0.54, x + w * 0.16, y + h);
    ctx.lineTo(x + w * 0.84, y + h);
    ctx.quadraticCurveTo(x + w * 0.9, y + h * 0.54, cx, y + h * 0.38);
    ctx.closePath();
    ctx.fillStyle = visual.color || "#d7e7dc";
    ctx.globalAlpha = 0.78;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();

    ctx.fillStyle = `rgba(147,234,255,${0.42 + pulse * 0.22})`;
    ctx.beginPath();
    ctx.arc(cx - w * 0.12, y + h * 0.24, 3, 0, Math.PI * 2);
    ctx.arc(cx + w * 0.12, y + h * 0.24, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = theme.textMain;
    ctx.fillText(profile.name || "NPC", cx, y - 10);
    ctx.textAlign = "left";
    ctx.restore();
  });
}

function measureWrappedLineCount(ctx, text, maxWidth, font = ctx.font) {
  ctx.save();
  ctx.font = font;
  let lineCount = 0;
  String(text || "").split("\n").forEach((paragraph) => {
    const words = paragraph.split(" ");
    let line = "";
    if (!words.length) {
      lineCount += 1;
      return;
    }
    words.forEach((word) => {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxWidth && line) {
        lineCount += 1;
        line = word;
      } else {
        line = testLine;
      }
    });
    lineCount += 1;
  });
  ctx.restore();
  return Math.max(1, lineCount);
}

function drawNpcDialogueBubble(ctx, state, data, theme) {
  const run = state.run;
  const dialogue = run?.npcDialogue;
  if (!dialogue?.active) {
    return;
  }
  const placement = (data.npcPlacements || []).find((candidate) => candidate.id === dialogue.placementId);
  if (!placement) {
    return;
  }
  const profile = getNpcProfileForRender(data, placement);
  const choices = Array.isArray(dialogue.choices) ? dialogue.choices : [];
  const selectedIndex = clamp(Math.floor(dialogue.choiceIndex || 0), 0, Math.max(0, choices.length - 1));
  const cameraZoom = getRunCameraZoom(run, data);
  const anchorX = (placement.x + placement.width * 0.5 - run.cameraX) * cameraZoom;
  const anchorY = (placement.y + placement.height * 0.12 - run.cameraY) * cameraZoom;
  const width = 536;
  const textFont = "900 18px 'Segoe UI', sans-serif";
  const lineHeight = 24;
  const textWidth = width - 52;
  const lineCount = measureWrappedLineCount(ctx, dialogue.line || "", textWidth, textFont);
  const choiceRowHeight = 30;
  const choiceHeight = choices.length ? 30 + choices.length * choiceRowHeight : 34;
  const height = clamp(72 + lineCount * lineHeight + choiceHeight, 132, 292);
  const x = clamp(anchorX - width * 0.5, 24, SCREEN_WIDTH - width - 24);
  const y = clamp(anchorY - height - 34, 26, SCREEN_HEIGHT - height - 28);
  const tailX = clamp(anchorX, x + 56, x + width - 56);
  const tailBottom = y + height - 2;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 16,
    fill: "rgba(2, 7, 10, 0.94)",
    stroke: "rgba(223, 247, 238, 0.52)",
    glow: true,
    innerLines: true,
  });
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.fillStyle = "rgba(2, 7, 10, 0.94)";
  ctx.strokeStyle = "rgba(223, 247, 238, 0.48)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(tailX - 13, tailBottom);
  ctx.lineTo(tailX + 13, tailBottom);
  ctx.lineTo(clamp(anchorX, 18, SCREEN_WIDTH - 18), clamp(anchorY - 2, 18, SCREEN_HEIGHT - 18));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(147, 234, 255, 0.12)";
  ctx.fillRect(x + 18, y + 18, 88, 24);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 13px 'Segoe UI', sans-serif";
  ctx.fillText(profile.name || "NPC", x + 28, y + 35);
  wrapText(ctx, dialogue.line || "", x + 26, y + 66, textWidth, lineHeight, theme.textMain, textFont);

  if (choices.length) {
    const progress = clamp(Number(dialogue.timerElapsed || 0) / Math.max(0.1, Number(dialogue.timerSeconds || 6)), 0, 1);
    const barX = x + 26;
    const barY = y + height - choices.length * choiceRowHeight - 30;
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(barX, barY, width - 52, 6);
    ctx.fillStyle = progress > 0.72 ? "#ffba8c" : theme.accent;
    ctx.fillRect(barX, barY, (width - 52) * (1 - progress), 6);

    choices.forEach((choice, index) => {
      const rowY = y + height - choices.length * choiceRowHeight + index * choiceRowHeight - 20;
      const selected = index === selectedIndex;
      if (selected) {
        ctx.fillStyle = "rgba(231, 244, 126, 0.14)";
        ctx.fillRect(x + 22, rowY - 17, width - 44, 25);
      }
      ctx.fillStyle = selected ? theme.accent : "rgba(223, 247, 238, 0.78)";
      ctx.font = selected ? "900 17px 'Segoe UI', sans-serif" : "800 16px 'Segoe UI', sans-serif";
      ctx.fillText(`${selected ? "> " : "  "}${choice.label || ""}`, x + 30, rowY);
    });
  } else {
    ctx.fillStyle = theme.textDim;
    ctx.font = "800 14px 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("Z 계속", x + width - 24, y + height - 20);
    ctx.textAlign = "left";
  }
  ctx.restore();
}

function drawLiveEditWorldOverlay(ctx, state, data) {
  const liveEdit = state.liveEdit;
  if (!liveEdit?.active) {
    return;
  }

  const hovered = liveEdit.hoverPlatformIndex !== null
    ? data.platforms[liveEdit.hoverPlatformIndex]
    : null;
  const selected = liveEdit.selectedPlatformIndex !== null
    ? data.platforms[liveEdit.selectedPlatformIndex]
    : null;

  if (hovered) {
    ctx.fillStyle = "rgba(147, 234, 255, 0.08)";
    ctx.fillRect(hovered.x, hovered.y, hovered.width, hovered.height);
    ctx.strokeStyle = "rgba(147, 234, 255, 0.72)";
    ctx.lineWidth = 2;
    ctx.strokeRect(hovered.x, hovered.y, hovered.width, hovered.height);
  }

  if (selected) {
    ctx.fillStyle = "rgba(231, 244, 126, 0.1)";
    ctx.fillRect(selected.x, selected.y, selected.width, selected.height);
    ctx.strokeStyle = "rgba(231, 244, 126, 0.92)";
    ctx.lineWidth = 3;
    ctx.strokeRect(selected.x, selected.y, selected.width, selected.height);
    ctx.fillStyle = "rgba(231, 244, 126, 0.96)";
    ctx.font = "16px 'Segoe UI', sans-serif";
    ctx.fillText(
      `블록 ${liveEdit.selectedPlatformIndex + 1} · ${Math.round(selected.x)}, ${Math.round(selected.y)}`,
      selected.x,
      selected.y - 12,
    );
  }
}

function drawDebugWorldOverlay(ctx, state, data) {
  if (!state.debug?.active || state.scene !== SCENES.EXPEDITION || !state.run) {
    return;
  }

  const { run } = state;
  const { player } = run;

  ctx.save();

  data.platforms.forEach((platform, index) => {
    ctx.fillStyle = "rgba(82, 214, 255, 0.12)";
    ctx.fillRect(platform.x, platform.y, platform.width, platform.height);
    ctx.strokeStyle = "rgba(126, 232, 255, 0.85)";
    ctx.lineWidth = 2;
    ctx.strokeRect(platform.x, platform.y, platform.width, platform.height);
    ctx.fillStyle = "rgba(210, 248, 255, 0.92)";
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.fillText(`#${index + 1}`, platform.x + 6, platform.y + 16);
  });

  (data.braceWalls || []).forEach((wall, index) => {
    ctx.fillStyle = "rgba(147, 234, 255, 0.08)";
    ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
    ctx.strokeStyle = "rgba(147, 234, 255, 0.92)";
    ctx.lineWidth = 2;
    ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
    ctx.fillStyle = "rgba(210, 248, 255, 0.94)";
    ctx.fillText(`B${index + 1}`, wall.x + 6, wall.y + 16);
  });

  ctx.fillStyle = "rgba(255, 236, 126, 0.16)";
  ctx.fillRect(player.x, player.y, player.width, player.height);
  ctx.strokeStyle = "rgba(255, 236, 126, 0.95)";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(player.x, player.y, player.width, player.height);

  if (player.height !== player.standHeight) {
    ctx.strokeStyle = "rgba(255, 199, 126, 0.9)";
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(player.x, player.y - (player.standHeight - player.height), player.width, player.standHeight);
    ctx.setLineDash([]);
  }

  const cameraZoom = getRunCameraZoom(run, data);
  const viewportWidth = SCREEN_WIDTH / cameraZoom;
  const viewportHeight = SCREEN_HEIGHT / cameraZoom;
  const focusX = run.cameraX + viewportWidth * (run.cameraFocusX ?? 0.5);
  const focusY = run.cameraY + viewportHeight * (run.cameraFocusY ?? 0.5);
  ctx.strokeStyle = "rgba(231, 244, 126, 0.78)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(focusX - 18, focusY);
  ctx.lineTo(focusX + 18, focusY);
  ctx.moveTo(focusX, focusY - 18);
  ctx.lineTo(focusX, focusY + 18);
  ctx.stroke();
  ctx.strokeStyle = "rgba(231, 244, 126, 0.32)";
  ctx.beginPath();
  ctx.moveTo(player.x + player.width * 0.5, player.y + player.height * 0.5);
  ctx.lineTo(focusX, focusY);
  ctx.stroke();

  ctx.strokeStyle = "rgba(126, 255, 170, 0.92)";
  ctx.lineWidth = 2;
  if (data.extractionGate) {
    ctx.strokeRect(data.extractionGate.x, data.extractionGate.y, data.extractionGate.width, data.extractionGate.height);
  }
  (data.routeExits || []).forEach((routeExit) => {
    ctx.strokeRect(routeExit.x, routeExit.y, routeExit.width, routeExit.height);
  });

  ctx.fillStyle = "rgba(8, 14, 22, 0.84)";
  ctx.fillRect(player.x - 4, player.y - 64, 448, 58);
  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(
    `P ${Math.round(player.x)},${Math.round(player.y)} · ${Math.round(player.width)}x${Math.round(player.height)}`,
    player.x + 4,
    player.y - 36
  );
  const debugFlags = [
    player.apexGravityActive ? "Apex" : null,
    player.jumpCornerCorrected ? "JumpFix" : null,
    player.dashCornerCorrected ? "DashFix" : null,
    player.wallGraceTimer > 0 ? "WallGrace" : null,
    player.bufferedLandingJumpActive ? "LandJump" : null,
    player.wallSlideGraceActive ? "SlideGrace" : null,
    player.dashCarryActive ? "DashCarry" : null,
    player.sprintActive ? "Sprint" : null,
    player.sprintJumpBoostActive ? "SprintJump" : null,
    player.slideTimer > 0 ? "Slide" : null,
    player.slideJumpBoostActive ? "SlideJump" : null,
    player.dashJumpBoostActive ? "DashJump" : null,
    player.speedRetentionActive ? "SpeedRet" : null,
    player.wallRunActive ? "WallRun" : null,
    player.wallRunBoostActive ? "RunBoost" : null,
    player.dashResetActive ? "DashReset" : null,
    player.braceHoldActive ? "BraceHold" : null,
    player.braceActive ? "Brace" : null,
    player.verticalMomentumStage > 0 ? `M${player.verticalMomentumStage}` : null,
  ].filter(Boolean).join(" · ");
  ctx.fillStyle = "rgba(210, 248, 255, 0.92)";
  ctx.fillText(
    `Coy ${player.coyoteTimer.toFixed(2)}  Buf ${player.jumpBufferTimer.toFixed(2)}  Wall ${player.wallGraceTimer.toFixed(2)}  Slide ${player.wallSlideGraceTimer.toFixed(2)}  Dash ${player.dashCarryTimer.toFixed(2)}  Sprint ${player.sprintCharge.toFixed(2)}  MOM ${(player.verticalMomentum ?? 0).toFixed(2)}  Brace ${player.braceCooldownTimer.toFixed(2)}  Ret ${player.speedRetentionTimer.toFixed(2)}${debugFlags ? `  ${debugFlags}` : ""}`,
    player.x + 4,
    player.y - 18
  );

  ctx.restore();
}

function drawDebugCameraOverlay(ctx, state, data) {
  if (!state.debug?.active || state.scene !== SCENES.EXPEDITION || !state.run) {
    return;
  }

  const { run } = state;
  const cameraZoom = getRunCameraZoom(run, data);
  const baseZoom = getCameraZoom(data);
  ctx.save();
  ctx.fillStyle = "rgba(6, 10, 16, 0.76)";
  ctx.fillRect(18, SCREEN_HEIGHT - 104, 440, 80);
  ctx.strokeStyle = "rgba(231, 244, 126, 0.42)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(18, SCREEN_HEIGHT - 104, 440, 80);
  ctx.fillStyle = "rgba(236, 249, 255, 0.94)";
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(
    `CAM base ${baseZoom.toFixed(2)}  z ${cameraZoom.toFixed(2)} -> ${Number(run.cameraTargetZoom ?? cameraZoom).toFixed(2)}`,
    34,
    SCREEN_HEIGHT - 56,
  );
  ctx.fillText(
    `focus ${Number(run.cameraFocusX ?? 0.5).toFixed(2)}, ${Number(run.cameraFocusY ?? 0.5).toFixed(2)}   look ${Number(run.cameraLookDirection ?? 0).toFixed(2)}   ahead ${Number(run.cameraLookAhead ?? 0).toFixed(2)}/${Number(run.cameraDownLookAhead ?? 0).toFixed(2)}   speed ${Number(run.cameraSpeedRatio ?? 0).toFixed(2)}`,
    34,
    SCREEN_HEIGHT - 34,
  );
  ctx.fillText(
    `zone ${run.activeCameraZoneLabel || run.activeCameraZoneId || "-"}`,
    34,
    SCREEN_HEIGHT - 78,
  );
  ctx.restore();
}

function drawSceneToast(ctx, state, data, theme) {
  const label = sceneLabel(state.scene).toUpperCase();
  const message = state.statusText;
  const width = state.scene === SCENES.EXPEDITION ? 326 : 306;
  drawBeveledPanel(ctx, theme, 28, 24, width, 72, {
    cut: 16,
    fill: "rgba(5, 10, 16, 0.66)",
    stroke: "rgba(255,255,255,0.14)",
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(label, 52, 48);

  wrapText(ctx, message, 52, 72, width - 48, 20, theme.textMain, "14px 'Segoe UI', sans-serif");
}

function drawObjectiveCard(ctx, state, data, theme) {
  const lines = objectiveLines(state).slice(0, 5);
  const panelHeight = 74 + lines.length * 34;
  const x = 1000;
  const y = state.scene === SCENES.EXPEDITION ? 184 : 196;
  drawBeveledPanel(ctx, theme, x, y, 242, panelHeight, {
    cut: 16,
    fill: "rgba(6, 12, 18, 0.44)",
    stroke: "rgba(255,255,255,0.14)",
  });

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText(data.ui?.objectiveTitle || "목표", x + 26, y + 30);

  lines.forEach((line, index) => {
    const lineY = y + 60 + index * 34;
    ctx.strokeStyle = index === 0 ? theme.accent : "rgba(255,255,255,0.26)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 18, lineY - 5);
    ctx.lineTo(x + 30, lineY - 5);
    ctx.stroke();

    wrapText(ctx, line, x + 38, lineY, 178, 20, index === 0 ? theme.textMain : theme.textDim, "14px 'Segoe UI', sans-serif");
  });
}

function drawMiniMap(ctx, state, data, theme) {
  if (state.scene !== SCENES.EXPEDITION || !state.run || !data.ui?.minimap?.enabled) {
    return;
  }

  const run = state.run;
  const centerX = 1156;
  const centerY = 102;
  const radius = 76;

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.clip();

  const fill = ctx.createRadialGradient(centerX, centerY, 16, centerX, centerY, radius);
  fill.addColorStop(0, "rgba(224, 240, 212, 0.94)");
  fill.addColorStop(0.55, "rgba(73, 117, 128, 0.92)");
  fill.addColorStop(1, "rgba(10, 22, 28, 0.96)");
  ctx.fillStyle = fill;
  ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);

  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX - radius, centerY);
  ctx.lineTo(centerX + radius, centerY);
  ctx.moveTo(centerX, centerY - radius);
  ctx.lineTo(centerX, centerY + radius);
  ctx.stroke();

  data.platforms.forEach((platform) => {
    const x = centerX - radius * 0.82 + (platform.x / data.world.width) * radius * 1.64;
    const width = Math.max(3, (platform.width / data.world.width) * radius * 1.64);
    const y = centerY - radius * 0.52 + (platform.y / data.world.height) * radius * 0.92;
    ctx.strokeStyle = platform.height >= 100 ? "rgba(22, 38, 44, 0.8)" : "rgba(244, 249, 252, 0.44)";
    ctx.lineWidth = platform.height >= 100 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.stroke();
  });

  const destination = data.extractionGate || (data.routeExits || [])[0];
  if (destination) {
    const gateX = centerX - radius * 0.82 + (destination.x / data.world.width) * radius * 1.64;
    const gateY = centerY - radius * 0.52 + (destination.y / data.world.height) * radius * 0.92;
    ctx.fillStyle = data.extractionGate ? theme.accent : theme.accentSecondary;
    ctx.beginPath();
    ctx.moveTo(gateX, gateY - 5);
    ctx.lineTo(gateX + 5, gateY);
    ctx.lineTo(gateX, gateY + 5);
    ctx.lineTo(gateX - 5, gateY);
    ctx.closePath();
    ctx.fill();
  }

  const playerX = centerX - radius * 0.82 + (run.player.x / data.world.width) * radius * 1.64;
  const playerY = centerY - radius * 0.52 + (run.player.y / data.world.height) * radius * 0.92;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(playerX + run.player.facing * 6, playerY);
  ctx.lineTo(playerX - run.player.facing * 4, playerY - 4);
  ctx.lineTo(playerX - run.player.facing * 2, playerY);
  ctx.lineTo(playerX - run.player.facing * 4, playerY + 4);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(147, 234, 255, 0.74)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius + 5, -1.18, 0.9);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 18px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("북", centerX, 24);
  ctx.textAlign = "left";
}

function drawHudGlyph(ctx, type, x, y, activeColor) {
  ctx.save();
  ctx.strokeStyle = activeColor;
  ctx.fillStyle = activeColor;
  ctx.lineWidth = 2;
  ctx.translate(x, y);

  if (type === "move") {
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(0, 10);
    ctx.moveTo(-10, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(-4, -8);
    ctx.lineTo(4, -8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 14);
    ctx.lineTo(-4, 8);
    ctx.lineTo(4, 8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(-8, -4);
    ctx.lineTo(-8, 4);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(8, -4);
    ctx.lineTo(8, 4);
    ctx.closePath();
    ctx.fill();
  } else if (type === "jump") {
    ctx.beginPath();
    ctx.moveTo(-10, 10);
    ctx.quadraticCurveTo(0, -10, 10, 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, 2);
    ctx.lineTo(4, 0);
    ctx.lineTo(7, 7);
    ctx.closePath();
    ctx.fill();
  } else if (type === "dash") {
    ctx.beginPath();
    ctx.moveTo(-10, 2);
    ctx.lineTo(-2, -4);
    ctx.lineTo(-2, 0);
    ctx.lineTo(10, -8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, 10);
    ctx.lineTo(4, 4);
    ctx.lineTo(4, 8);
    ctx.lineTo(14, 0);
    ctx.stroke();
  } else if (type === "crouch") {
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-2, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(10, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-3, -5, 4, 0, Math.PI * 2);
    ctx.stroke();
  } else if (type === "use") {
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(12, 0);
    ctx.lineTo(0, 12);
    ctx.lineTo(-12, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(2, 6);
    ctx.lineTo(8, -6);
    ctx.stroke();
  }

  ctx.restore();
}

function drawActionNode(ctx, theme, x, y, type, label, keyLabel, prominent = false) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, prominent ? 30 : 24, 0, Math.PI * 2);
  ctx.fillStyle = prominent ? "rgba(8, 12, 18, 0.72)" : "rgba(8, 12, 18, 0.52)";
  ctx.fill();
  ctx.strokeStyle = prominent ? "rgba(255,255,255,0.24)" : "rgba(255,255,255,0.16)";
  ctx.lineWidth = 2;
  ctx.stroke();

  drawHudGlyph(ctx, type, x, y, prominent ? theme.accent : "#edf6fb");

  ctx.fillStyle = theme.textDim;
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, x, y + (prominent ? 42 : 34));
  ctx.fillStyle = theme.accent;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText(keyLabel, x, y + (prominent ? 54 : 46));
  ctx.textAlign = "left";
  ctx.restore();
}

function drawActionCluster(ctx, theme) {
  drawActionNode(ctx, theme, 118, 610, "move", "이동", "A D", true);
  drawActionNode(ctx, theme, 54, 550, "jump", "점프", "Space / W");
  drawActionNode(ctx, theme, 186, 570, "dash", "대시", "Shift");
  drawActionNode(ctx, theme, 56, 676, "crouch", "숙이기", "S");
  drawActionNode(ctx, theme, 184, 684, "use", "사용", "↑ / E");
}

function getDashUiState(run, data) {
  const maxCharges = Math.max(1, Math.floor(data.player.movement.maxDashCount ?? 1));
  const currentCharges = Math.max(
    0,
    Math.min(
      maxCharges,
      Number.isFinite(run.player.dashCharges)
        ? run.player.dashCharges
        : (run.player.dashAvailable ? maxCharges : 0)
    )
  );
  const cooldownMax = Math.max(0.001, (data.player.movement.dashCooldownMs ?? 0) / 1000);
  const cooldownProgress = run.player.dashCooldownTimer > 0
    ? 1 - run.player.dashCooldownTimer / cooldownMax
    : 0;
  const value = run.player.dashCooldownTimer > 0 && currentCharges < maxCharges
    ? (currentCharges + cooldownProgress) / maxCharges
    : currentCharges / maxCharges;
  const countText = `${currentCharges}/${maxCharges}`;

  return {
    value: Math.max(0.08, Math.min(1, value)),
    statusText: run.player.dashCooldownTimer > 0
      ? `대시 충전 ${countText}`
      : currentCharges > 0
        ? `대시 준비 ${countText}`
        : `대시 소모 ${countText}`,
  };
}

function getRecoilShotUiState(run, data) {
  const maxCharges = Math.max(1, Math.floor(data.player.movement.recoilShotCharges ?? 1));
  const currentCharges = Math.max(0, Math.min(maxCharges, run.player.recoilShotCharges ?? maxCharges));
  const cooldownMax = Math.max(0.001, (data.player.movement.recoilShotCooldownMs ?? 0) / 1000);
  const cooldownProgress = run.player.recoilShotCooldownTimer > 0
    ? 1 - run.player.recoilShotCooldownTimer / cooldownMax
    : 1;
  return currentCharges > 0
    ? currentCharges / maxCharges
    : Math.max(0, Math.min(1, cooldownProgress));
}

function drawStatusBars(ctx, run, data, theme) {
  const panelX = 842;
  const panelY = 560;
  const panelW = 392;
  const panelH = 132;
  drawBeveledPanel(ctx, theme, panelX, panelY, panelW, panelH, {
    cut: 18,
    fill: "rgba(6, 11, 17, 0.72)",
    stroke: "rgba(255,255,255,0.14)",
  });

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText("STATUS", panelX + 26, panelY + 28);

  const dashState = getDashUiState(run, data);
  const bars = [
    { label: "HP", value: run.hp / data.player.maxHp, color: "#fbfefe" },
    { label: "BAT", value: run.battery / data.player.maxBattery, color: theme.accentSecondary },
    { label: "DASH", value: dashState.value, color: theme.accent },
  ];

  bars.forEach((bar, index) => {
    const x = panelX + 24;
    const y = panelY + 46 + index * 24;
    const width = 238;
    ctx.fillStyle = theme.textDim;
    ctx.font = "11px 'Segoe UI', sans-serif";
    ctx.fillText(bar.label, x, y);
    ctx.fillStyle = "rgba(255,255,255,0.1)";
    ctx.fillRect(x + 62, y - 8, width, 8);
    ctx.fillStyle = bar.color;
    ctx.fillRect(x + 62, y - 8, width * Math.max(0, Math.min(1, bar.value)), 8);
  });

  drawPortraitAsset(ctx, data, panelX + panelW - 52, panelY + 68, 42);

  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(dashState.statusText, panelX + 26, panelY + 118);
}


function drawHud(ctx, state, data) {
  const theme = getUiTheme(data);

  drawSceneToast(ctx, state, data, theme);
  drawObjectiveCard(ctx, state, data, theme);

  if (state.scene === SCENES.EXPEDITION && state.run) {
    drawMiniMap(ctx, state, data, theme);
    drawActionCluster(ctx, theme);
    drawStatusBars(ctx, state.run, data, theme);
  }
}

function getFaceOffTarget(run) {
  if (!run?.faceOff?.active || !run.faceOff.targetId) {
    return null;
  }
  return (run.humanoidEnemies || []).find((enemy) => enemy.id === run.faceOff.targetId) || null;
}

function getFaceOffDialogueChance(enemy, option) {
  const social = enemy?.social || {};
  const resolve = Number(social.resolve ?? 0.5);
  const fear = Number(social.fear ?? 0.5);
  const trust = Number(social.trust ?? 0.5);
  const aggression = Number(social.aggression ?? 0.5);
  const reason = Number(social.reason ?? 0.5);
  let chance = Number(option.baseChance ?? 0.45);
  if (option.type === "threaten") {
    chance += fear * 0.24 - resolve * 0.16 - aggression * 0.08;
  } else if (option.type === "deescalate") {
    chance += reason * 0.18 + trust * 0.12 - aggression * 0.18;
  } else if (option.type === "persuade") {
    chance += trust * 0.2 + reason * 0.16 - resolve * 0.08;
  } else if (option.type === "stall") {
    chance += reason * 0.12 + fear * 0.08 - aggression * 0.1;
  }
  chance -= Math.max(0, enemy?.dialogueFailures ?? 0) * 0.08;
  if ((enemy?.dialogueStage ?? 0) > 0 && option.successEffect === "dealProgress") {
    chance -= 0.1;
  }
  return clamp(chance, 0.05, 0.92);
}

function drawFaceOffTimeline(ctx, theme, faceOff, enemy) {
  const x = 214;
  const y = 34;
  const exhaustion = `${enemy?.exhaustionHits ?? 0}/${Math.max(1, enemy?.exhaustionLimit ?? 2)}`;
  const chips = [
    { label: "TARGET DOWN", width: 142, danger: true },
    { label: "도주 중지", width: 126 },
    { label: `탈진 ${exhaustion}`, width: 116 },
    { label: "R: 놓아주기", width: 142 },
    { label: "ESC / 우클릭 취소", width: 176 },
  ];
  const displayChips = [
    { label: "TARGET DOWN", width: 142, danger: true },
    { label: "CRAWL PAUSED", width: 142 },
    { label: `EXHAUST ${exhaustion}`, width: 132 },
    { label: "Q: RELEASE", width: 126 },
    { label: "ESC / RMB: CANCEL", width: 174 },
  ];
  const gap = 12;
  const totalWidth = displayChips.reduce((sum, chip) => sum + chip.width, 0) + gap * (displayChips.length - 1);
  let cursorX = x + (SCREEN_WIDTH - x * 2 - totalWidth) / 2;

  ctx.save();
  displayChips.forEach((chip) => {
    drawBeveledPanel(ctx, theme, cursorX, y, chip.width, 38, {
      fill: chip.danger ? "rgba(42, 12, 16, 0.66)" : "rgba(8, 10, 14, 0.58)",
      stroke: chip.danger ? "rgba(255, 96, 112, 0.48)" : "rgba(255,255,255,0.2)",
      cut: 9,
      innerLines: false,
    });
    ctx.fillStyle = chip.danger ? "rgba(255, 172, 180, 0.92)" : "rgba(245,248,251,0.82)";
    ctx.font = "700 14px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(chip.label, cursorX + chip.width / 2, y + 24);
    cursorX += chip.width + gap;
  });
  ctx.restore();
}

function addFaceOffRoundRectPath(ctx, x, y, width, height, radius) {
  if (ctx.roundRect) {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.rect(x, y, width, height);
  }
}

function getFaceOffTargetFrame() {
  const width = 650;
  const height = 612;
  return {
    x: SCREEN_WIDTH / 2 - width / 2,
    y: 74,
    width,
    height,
  };
}

function getFaceOffAimPan(data, mouseY, screenHeight = SCREEN_HEIGHT) {
  const config = data.faceOff || {};
  const pivotY = config.targetAimPivotY ?? 362;
  const lowerTravel = Math.max(1, screenHeight - pivotY);
  return clamp((mouseY - pivotY) / lowerTravel, 0, 1) * (config.targetAimPanMax ?? 330);
}

function getFaceOffTargetZones(data, mouseY, screenWidth = SCREEN_WIDTH, screenHeight = SCREEN_HEIGHT) {
  const config = data.faceOff || {};
  const scale = config.targetAimScale ?? 1.62;
  const cx = screenWidth / 2;
  const top = (config.targetAimTop ?? 128) - getFaceOffAimPan(data, mouseY, screenHeight);
  const zone = (id, label, x, y, width, height, shape = "rect") => ({
    id,
    label,
    x: cx + x * scale,
    y: top + y * scale,
    width: width * scale,
    height: height * scale,
    shape,
  });
  return [
    zone("head", "HEAD", -45, 0, 90, 86, "ellipse"),
    zone("torso", "TORSO", -74, 98, 148, 190),
    zone("leftArm", "L ARM", -158, 116, 68, 170),
    zone("rightArm", "R ARM", 90, 116, 68, 170),
    zone("leftLeg", "L LEG", -78, 287, 64, 205),
    zone("rightLeg", "R LEG", 14, 287, 64, 205),
  ];
}

function drawFaceOffTargetBackdrop(ctx, data) {
  const { x, y, width, height } = getFaceOffTargetFrame();
  const hasBackdropOverride = Object.prototype.hasOwnProperty.call(data.faceOff || {}, "targetBackdropAssetKey");
  const assetKey = hasBackdropOverride ? data.faceOff?.targetBackdropAssetKey : data.faceOff?.targetArtAssetKey;
  const src = assetKey ? data.art?.[assetKey]?.src : null;
  const image = getImageAsset(src);

  ctx.save();
  ctx.beginPath();
  addFaceOffRoundRectPath(ctx, x, y, width, height, 8);
  ctx.clip();

  if (image && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
    const sx = image.naturalWidth * 0.22;
    const sy = image.naturalHeight * 0.02;
    const sw = image.naturalWidth * 0.56;
    const sh = image.naturalHeight * 0.94;
    ctx.filter = "grayscale(1) contrast(1.08) brightness(0.62) blur(0.7px)";
    ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
    ctx.filter = "none";
  } else {
    const fallback = ctx.createLinearGradient(0, y, 0, y + height);
    fallback.addColorStop(0, "rgba(3, 5, 8, 0.94)");
    fallback.addColorStop(0.54, "rgba(8, 11, 16, 0.9)");
    fallback.addColorStop(1, "rgba(0, 0, 0, 0.96)");
    ctx.fillStyle = fallback;
    ctx.fillRect(x, y, width, height);
  }

  const haze = ctx.createRadialGradient(
    x + width * 0.52,
    y + height * 0.33,
    20,
    x + width * 0.52,
    y + height * 0.4,
    width * 0.62
  );
  haze.addColorStop(0, "rgba(255,255,255,0.08)");
  haze.addColorStop(0.48, "rgba(255,255,255,0.02)");
  haze.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = haze;
  ctx.fillRect(x, y, width, height);

  const vignette = ctx.createRadialGradient(
    x + width * 0.5,
    y + height * 0.48,
    width * 0.2,
    x + width * 0.5,
    y + height * 0.5,
    width * 0.76
  );
  vignette.addColorStop(0, "rgba(0,0,0,0.02)");
  vignette.addColorStop(0.58, "rgba(0,0,0,0.22)");
  vignette.addColorStop(1, "rgba(0,0,0,0.78)");
  ctx.fillStyle = vignette;
  ctx.fillRect(x, y, width, height);

  const floorShade = ctx.createLinearGradient(0, y + height * 0.52, 0, y + height);
  floorShade.addColorStop(0, "rgba(0,0,0,0)");
  floorShade.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = floorShade;
  ctx.fillRect(x, y, width, height);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  ctx.restore();
}

function drawFaceOffTargetArt(ctx, data, faceOff) {
  const assetKey = data.faceOff?.targetArtAssetKey;
  const src = assetKey ? data.art?.[assetKey]?.src : null;
  const image = getImageAsset(src);
  if (!image || !image.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
    return false;
  }

  const crop = data.faceOff?.targetArtCrop || {};
  const sx = clamp(crop.sx ?? 0.33, 0, 0.95) * image.naturalWidth;
  const sy = clamp(crop.sy ?? 0.02, 0, 0.95) * image.naturalHeight;
  const sw = clamp(crop.sw ?? 0.36, 0.05, 1) * image.naturalWidth;
  const sh = clamp(crop.sh ?? 0.94, 0.05, 1) * image.naturalHeight;
  const mouseY = faceOff?.aimY ?? SCREEN_HEIGHT * 0.5;
  const drawH = data.faceOff?.targetArtAimHeight ?? 1160;
  const drawW = drawH * (sw / Math.max(1, sh));
  const x = SCREEN_WIDTH / 2 - drawW / 2;
  const y = (data.faceOff?.targetArtAimY ?? -28) - getFaceOffAimPan(data, mouseY) * (data.faceOff?.targetArtPanMultiplier ?? 0.82);
  const frame = getFaceOffTargetFrame();

  ctx.save();
  ctx.beginPath();
  addFaceOffRoundRectPath(ctx, frame.x, frame.y, frame.width, frame.height, 8);
  ctx.clip();
  ctx.globalAlpha = 0.95;
  ctx.shadowColor = "rgba(0,0,0,0.48)";
  ctx.shadowBlur = 16;
  ctx.drawImage(image, sx, sy, sw, sh, x, y, drawW, drawH);
  ctx.shadowBlur = 0;

  const fade = ctx.createLinearGradient(0, y, 0, y + drawH);
  fade.addColorStop(0, "rgba(0,0,0,0.34)");
  fade.addColorStop(0.18, "rgba(0,0,0,0)");
  fade.addColorStop(0.76, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(0,0,0,0.56)");
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = fade;
  ctx.fillRect(x, y, drawW, drawH);
  ctx.restore();
  return true;
}

function drawFaceOffSilhouette(ctx, theme, data, faceOff) {
  const selected = faceOff.selectedPart;
  const hover = faceOff.hoverPart;
  const aimY = faceOff.aimY ?? SCREEN_HEIGHT * 0.5;
  drawFaceOffTargetBackdrop(ctx, data);
  const hasTargetArt = drawFaceOffTargetArt(ctx, data, faceOff);
  const zones = getFaceOffTargetZones(data, aimY);

  ctx.save();
  ctx.shadowColor = hasTargetArt ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.12)";
  ctx.shadowBlur = hasTargetArt ? 8 : 18;
  zones.forEach((zone) => {
    const active = zone.id === selected || zone.id === hover;
    ctx.fillStyle = hasTargetArt
      ? active ? "rgba(255,255,255,0.13)" : "rgba(255,255,255,0.015)"
      : active ? "rgba(235,238,240,0.34)" : "rgba(218,222,225,0.16)";
    ctx.strokeStyle = active ? "rgba(255,255,255,0.72)" : "rgba(255,255,255,0.24)";
    ctx.lineWidth = active ? 2 : 1.2;
    ctx.beginPath();
    if (zone.shape === "ellipse") {
      ctx.ellipse(zone.x + zone.width / 2, zone.y + zone.height / 2, zone.width / 2, zone.height / 2, 0, 0, Math.PI * 2);
    } else {
      ctx.roundRect?.(zone.x, zone.y, zone.width, zone.height, 12);
      if (!ctx.roundRect) {
        ctx.rect(zone.x, zone.y, zone.width, zone.height);
      }
    }
    ctx.fill();
    ctx.stroke();

    const labelX = zone.id.includes("right") ? zone.x + zone.width + 18 : zone.x - 18;
    const align = zone.id.includes("right") ? "left" : "right";
    const labelY = zone.y + zone.height * 0.5;
    drawBeveledPanel(ctx, theme, align === "left" ? labelX : labelX - 78, labelY - 15, 78, 30, {
      fill: active ? "rgba(32, 36, 42, 0.78)" : "rgba(8, 10, 14, 0.48)",
      stroke: active ? "rgba(255,255,255,0.46)" : "rgba(255,255,255,0.16)",
      cut: 7,
      innerLines: false,
    });
    ctx.fillStyle = active ? "#ffffff" : "rgba(245,248,251,0.68)";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(zone.label, align === "left" ? labelX + 39 : labelX - 39, labelY + 5);
  });
  ctx.restore();

}

function mapFaceOffPartToHumanoidPart(partId) {
  if (partId === "leftArm" || partId === "rightArm" || partId === "arm") {
    return "arm";
  }
  if (partId === "leftLeg" || partId === "rightLeg" || partId === "leg") {
    return "leg";
  }
  return "core";
}

function getFaceOffPartLabel(partId) {
  const labels = {
    head: "머리",
    core: "중심부",
    leftArm: "왼팔",
    rightArm: "오른팔",
    leftLeg: "왼다리",
    rightLeg: "오른다리",
    arm: "팔",
    leg: "다리",
  };
  return labels[partId] || "중심부";
}

function getHumanoidPartMaxHp(partKey, part) {
  const fallback = partKey === "arm" ? 40 : partKey === "leg" ? 45 : 80;
  return Math.max(1, Number(part?.maxHp ?? fallback));
}

function drawFaceOffPartStatus(ctx, theme, faceOff, enemy) {
  const selectedPart = faceOff?.selectedPart || "core";
  const partKey = mapFaceOffPartToHumanoidPart(selectedPart);
  const part = enemy?.parts?.[partKey] || null;
  const maxHp = getHumanoidPartMaxHp(partKey, part);
  const hp = clamp(Number(part?.hp ?? maxHp), 0, maxHp);
  const ratio = part?.broken ? 0 : clamp(hp / maxHp, 0, 1);
  const x = SCREEN_WIDTH - 382;
  const y = 92;
  const width = 318;
  const height = 118;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(4, 8, 12, 0.66)",
    stroke: part?.broken ? "rgba(147, 234, 255, 0.48)" : "rgba(255,255,255,0.2)",
    innerLines: false,
  });

  ctx.fillStyle = "rgba(245,248,251,0.62)";
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("선택 부위", x + 18, y + 22);

  ctx.fillStyle = theme.textMain;
  ctx.font = "800 19px 'Segoe UI', sans-serif";
  ctx.fillText(getFaceOffPartLabel(selectedPart), x + 18, y + 50);

  const gaugeX = x + 18;
  const gaugeY = y + 66;
  const gaugeW = width - 36;
  const gaugeH = 9;
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(gaugeX, gaugeY, gaugeW, gaugeH);
  ctx.fillStyle = part?.broken ? theme.accentSecondary : theme.accent;
  ctx.fillRect(gaugeX, gaugeY, gaugeW * ratio, gaugeH);

  ctx.fillStyle = theme.textDim;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  const statusLine = partKey === "arm"
    ? `팔 흔적 내구 ${Math.ceil(hp)} / ${maxHp}`
    : `${getFaceOffPartLabel(partKey)} 흔적 내구 ${Math.ceil(hp)} / ${maxHp}`;
  ctx.fillText(statusLine, x + 18, y + 94);

  ctx.textAlign = "right";
  ctx.fillStyle = part?.broken ? theme.accentSecondary : "rgba(245,248,251,0.58)";
  ctx.fillText(part?.broken ? "파츠 회수 신호 감지" : "손상 누적 중", x + width - 18, y + 94);
}

function drawFaceOffCrosshair(ctx, state) {
  const mouse = state.mouse || {};
  const x = mouse.screenX ?? SCREEN_WIDTH / 2;
  const y = mouse.screenY ?? SCREEN_HEIGHT / 2;
  ctx.save();
  ctx.strokeStyle = "rgba(255, 72, 86, 0.86)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, 15, 0, Math.PI * 2);
  ctx.moveTo(x - 28, y);
  ctx.lineTo(x - 10, y);
  ctx.moveTo(x + 10, y);
  ctx.lineTo(x + 28, y);
  ctx.moveTo(x, y - 28);
  ctx.lineTo(x, y - 10);
  ctx.moveTo(x, y + 10);
  ctx.lineTo(x, y + 28);
  ctx.stroke();
  ctx.restore();
}

function drawFaceOffFingerGun(ctx, state, data) {
  const assetKey = data.faceOff?.fingerGunAssetKey;
  const src = assetKey ? data.art?.[assetKey]?.src : null;
  const image = getImageAsset(src);
  if (!image || !image.complete || image.naturalWidth <= 0 || image.naturalHeight <= 0) {
    return;
  }

  const mouse = state.mouse || {};
  const aimX = mouse.screenX ?? SCREEN_WIDTH / 2;
  const aimY = mouse.screenY ?? SCREEN_HEIGHT / 2;
  const crop = data.faceOff?.fingerGunCrop || {};
  const sx = clamp(crop.sx ?? 0.39, 0, 0.95) * image.naturalWidth;
  const sy = clamp(crop.sy ?? 0.08, 0, 0.95) * image.naturalHeight;
  const sw = clamp(crop.sw ?? 0.61, 0.05, 1) * image.naturalWidth;
  const sh = clamp(crop.sh ?? 0.92, 0.05, 1) * image.naturalHeight;
  const drawW = data.faceOff?.fingerGunWidth ?? 640;
  const drawH = drawW * (sh / Math.max(1, sw));
  const anchor = data.faceOff?.fingerGunAnchor || {};
  const anchorX = clamp(anchor.x ?? 0.035, 0, 1);
  const anchorY = clamp(anchor.y ?? 0.2, 0, 1);
  const x = aimX - drawW * anchorX;
  const y = aimY - drawH * anchorY;

  ctx.save();
  ctx.globalAlpha = 0.98;
  ctx.shadowColor = "rgba(0,0,0,0.52)";
  ctx.shadowBlur = 18;
  ctx.drawImage(image, sx, sy, sw, sh, x, y, drawW, drawH);
  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawFaceOffAcquireGauge(ctx, state) {
  const faceOff = state.run?.faceOff;
  if (!faceOff || faceOff.active || !faceOff.acquireTargetId || !(faceOff.acquireProgress > 0)) {
    return;
  }

  const mouse = state.mouse || {};
  const x = mouse.screenX ?? SCREEN_WIDTH / 2;
  const y = mouse.screenY ?? SCREEN_HEIGHT / 2;
  const progress = clamp(faceOff.acquireProgress ?? 0, 0, 1);
  const radius = 24;
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + Math.PI * 2 * progress;

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = progress >= 1 ? "rgba(255,255,255,0.94)" : "rgba(255, 72, 86, 0.86)";
  ctx.shadowColor = "rgba(255, 72, 86, 0.52)";
  ctx.shadowBlur = 10;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(x, y, radius, startAngle, endAngle);
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = "rgba(255, 72, 86, 0.72)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - 34, y);
  ctx.lineTo(x - 14, y);
  ctx.moveTo(x + 14, y);
  ctx.lineTo(x + 34, y);
  ctx.moveTo(x, y - 34);
  ctx.lineTo(x, y - 14);
  ctx.moveTo(x, y + 14);
  ctx.lineTo(x, y + 34);
  ctx.stroke();
  ctx.restore();
}

function drawAimCursorBulletPip(ctx, x, y, filled, warning, angle = 0, scale = 1) {
  const length = 10 * scale;
  const width = 4.2 * scale;
  const radius = width * 0.5;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-length * 0.5 + radius, -width * 0.5);
  ctx.lineTo(length * 0.5 - radius, -width * 0.5);
  ctx.quadraticCurveTo(length * 0.5, -width * 0.5, length * 0.5, 0);
  ctx.quadraticCurveTo(length * 0.5, width * 0.5, length * 0.5 - radius, width * 0.5);
  ctx.lineTo(-length * 0.5 + radius, width * 0.5);
  ctx.quadraticCurveTo(-length * 0.5, width * 0.5, -length * 0.5, 0);
  ctx.quadraticCurveTo(-length * 0.5, -width * 0.5, -length * 0.5 + radius, -width * 0.5);
  ctx.closePath();

  if (filled) {
    ctx.fillStyle = warning ? "rgba(255, 170, 102, 0.92)" : "rgba(245, 248, 251, 0.94)";
    ctx.shadowColor = warning ? "rgba(255, 130, 84, 0.52)" : "rgba(135, 225, 255, 0.45)";
    ctx.shadowBlur = 6 * scale;
    ctx.fill();
  } else {
    ctx.strokeStyle = warning ? "rgba(255, 126, 146, 0.58)" : "rgba(135, 225, 255, 0.28)";
    ctx.lineWidth = 1.15 * scale;
    ctx.stroke();
  }
  ctx.restore();
}

function getAimCursorProfile(stats) {
  const ui = stats.aimUi || stats.type || "pistol";
  if (ui === "empty") {
    return { kind: "empty", accent: "255, 126, 146", cool: "245, 248, 251", radius: 17, pipLimit: 0, pipSpacing: 12 };
  }
  if (ui === "scope" || ui === "sniper") {
    return { kind: "scope", accent: "255, 71, 92", cool: "245, 248, 251", radius: 26, pipLimit: 5, pipSpacing: 15 };
  }
  if (ui === "rifle" || ui === "ar") {
    return { kind: "rifle", accent: "135, 225, 255", cool: "139, 255, 207", radius: 20, pipLimit: 12, pipSpacing: 10 };
  }
  if (ui === "heavy" || ui === "machinegun") {
    return { kind: "heavy", accent: "255, 190, 102", cool: "245, 248, 251", radius: 24, pipLimit: 14, pipSpacing: 8 };
  }
  if (ui === "scatter" || ui === "shotgun") {
    return { kind: "scatter", accent: "255, 170, 102", cool: "135, 225, 255", radius: 23, pipLimit: 8, pipSpacing: 13 };
  }
  return { kind: "pistol", accent: "135, 225, 255", cool: "245, 248, 251", radius: 18, pipLimit: 10, pipSpacing: 12 };
}

function drawAimCursorWeaponFrame(ctx, x, y, profile, radius, aiming, accent, cool, white, empty, pulse) {
  const bracketAlpha = aiming ? 0.84 : 0.58;
  ctx.strokeStyle = `rgba(${accent}, ${bracketAlpha})`;
  ctx.lineWidth = profile.kind === "heavy" ? 2.4 : 1.8;

  if (profile.kind === "scope") {
    ctx.strokeStyle = `rgba(${accent}, ${empty ? 0.72 : 0.82})`;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.arc(x, y, radius + 2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${white}, 0.66)`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x - 46, y);
    ctx.lineTo(x - 8, y);
    ctx.moveTo(x + 8, y);
    ctx.lineTo(x + 46, y);
    ctx.moveTo(x, y - 46);
    ctx.lineTo(x, y - 8);
    ctx.moveTo(x, y + 8);
    ctx.lineTo(x, y + 46);
    ctx.stroke();
    ctx.fillStyle = `rgba(${accent}, ${0.72 + pulse * 0.2})`;
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (profile.kind === "rifle") {
    ctx.strokeStyle = `rgba(${accent}, ${bracketAlpha})`;
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(x - 35, y - 9);
    ctx.lineTo(x - 12, y - 9);
    ctx.moveTo(x + 12, y - 9);
    ctx.lineTo(x + 35, y - 9);
    ctx.moveTo(x - 35, y + 9);
    ctx.lineTo(x - 12, y + 9);
    ctx.moveTo(x + 12, y + 9);
    ctx.lineTo(x + 35, y + 9);
    ctx.moveTo(x, y - 30);
    ctx.lineTo(x, y - 12);
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x, y + 30);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${cool}, 0.5)`;
    ctx.beginPath();
    ctx.arc(x, y, radius, -0.7, 0.7);
    ctx.arc(x, y, radius, Math.PI - 0.7, Math.PI + 0.7);
    ctx.stroke();
    return;
  }

  if (profile.kind === "heavy") {
    const outer = aiming ? 38 : 34;
    const inner = empty ? 10 : 8;
    ctx.strokeStyle = `rgba(${accent}, ${bracketAlpha})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x - outer, y - 14);
    ctx.lineTo(x - inner, y - 14);
    ctx.moveTo(x + inner, y - 14);
    ctx.lineTo(x + outer, y - 14);
    ctx.moveTo(x - outer, y + 14);
    ctx.lineTo(x - inner, y + 14);
    ctx.moveTo(x + inner, y + 14);
    ctx.lineTo(x + outer, y + 14);
    ctx.moveTo(x - outer, y - 14);
    ctx.lineTo(x - outer, y + 14);
    ctx.moveTo(x + outer, y - 14);
    ctx.lineTo(x + outer, y + 14);
    ctx.stroke();
    ctx.strokeStyle = `rgba(${white}, 0.52)`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(x, y, radius - 5, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }

  if (profile.kind === "scatter") {
    ctx.strokeStyle = `rgba(${cool}, ${aiming ? 0.52 : 0.34})`;
    ctx.lineWidth = 1.25;
    for (let index = 0; index < 4; index += 1) {
      const start = index * Math.PI * 0.5 + 0.22;
      ctx.beginPath();
      ctx.arc(x, y, radius, start, start + Math.PI * 0.5 - 0.44);
      ctx.stroke();
    }
  }

  const armInner = empty ? 8 : 7;
  const armOuter = aiming ? 34 : 29;
  ctx.strokeStyle = `rgba(${accent}, ${bracketAlpha})`;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x - armOuter, y);
  ctx.lineTo(x - armInner, y);
  ctx.moveTo(x + armInner, y);
  ctx.lineTo(x + armOuter, y);
  ctx.moveTo(x, y - armOuter);
  ctx.lineTo(x, y - armInner);
  ctx.moveTo(x, y + armInner);
  ctx.lineTo(x, y + armOuter);
  ctx.stroke();
}

function drawAimCursorHud(ctx, state, data) {
  const run = state.run;
  const mouse = state.mouse || {};
  if (
    state.scene !== SCENES.EXPEDITION ||
    !state.capsLockActive ||
    state.forceModernControls ||
    !run ||
    mouse.onCanvas === false ||
    state.liveEdit?.active ||
    run.mapOverlay?.active ||
    run.loot?.active ||
    run.faceOff?.active
  ) {
    return;
  }

  const hud = getSelectedArmHud(run, data);
  if (!hud.stats.equipped) {
    return;
  }
  const x = clamp(mouse.screenX ?? SCREEN_WIDTH / 2, 8, SCREEN_WIDTH - 8);
  const y = clamp(mouse.screenY ?? SCREEN_HEIGHT / 2, 8, SCREEN_HEIGHT - 8);
  const magazineSize = Math.max(1, Math.floor(hud.stats.magazineSize ?? 1));
  const magazine = clamp(Math.floor(hud.magazine ?? 0), 0, magazineSize);
  const reloading = (hud.arm.reloadTimer ?? 0) > 0;
  const reloadProgress = reloading
    ? 1 - clamp((hud.arm.reloadTimer ?? 0) / Math.max(0.001, hud.arm.reloadDuration || hud.stats.reloadDuration), 0, 1)
    : 1;
  const empty = magazine <= 0;
  const aiming = Boolean(run.recoilAim?.aiming || run.focusActive);
  const profile = getAimCursorProfile(hud.stats);
  const pulse = 0.5 + Math.sin((state.pulse ?? 0) * (reloading ? 15 : 8)) * 0.5;
  const radius = profile.radius + (aiming ? 3 : 0);
  const accent = empty ? "255, 126, 146" : reloading ? "255, 190, 102" : profile.accent;
  const cool = profile.cool;
  const white = "245, 248, 251";

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const glow = ctx.createRadialGradient(x, y, 2, x, y, radius + 28);
  glow.addColorStop(0, `rgba(${accent}, ${0.16 + pulse * 0.08})`);
  glow.addColorStop(0.42, `rgba(${accent}, ${0.07 + pulse * 0.04})`);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, radius + 28, 0, Math.PI * 2);
  ctx.fill();

  drawAimCursorWeaponFrame(ctx, x, y, profile, radius, aiming, accent, cool, white, empty, pulse);

  if (reloading) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.13)";
    ctx.lineWidth = 4.8;
    ctx.beginPath();
    ctx.arc(x, y, radius + 7, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = `rgba(${accent}, ${0.78 + pulse * 0.18})`;
    ctx.shadowColor = `rgba(${accent}, 0.52)`;
    ctx.shadowBlur = 10;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * reloadProgress);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  ctx.strokeStyle = `rgba(${white}, ${empty ? 0.42 : 0.76})`;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y, empty ? 3.8 : 2.6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `rgba(${white}, ${empty ? 0.26 : 0.88})`;
  ctx.beginPath();
  ctx.arc(x, y, 1.6, 0, Math.PI * 2);
  ctx.fill();

  const pipCount = Math.min(magazineSize, profile.pipLimit);
  const pipSpacing = profile.pipSpacing;
  const startX = x - (pipCount - 1) * pipSpacing * 0.5;
  const pipY = y + radius + 19;
  for (let index = 0; index < pipCount; index += 1) {
    const sourceIndex = magazineSize <= pipCount
      ? index
      : Math.floor(index * magazineSize / pipCount);
    const filled = sourceIndex < magazine;
    const pipX = startX + index * pipSpacing;
    const pipAngle = -0.18 + (index / Math.max(1, pipCount - 1)) * 0.36;
    drawAimCursorBulletPip(ctx, pipX, pipY + Math.abs(index - (pipCount - 1) / 2) * 0.55, filled, empty || reloading, pipAngle, filled ? 1 : 0.92);
  }

  if (magazineSize > pipCount) {
    ctx.fillStyle = `rgba(${cool}, 0.34)`;
    const dotX = startX + pipCount * pipSpacing + 4;
    ctx.beginPath();
    ctx.arc(dotX, pipY, 1.8, 0, Math.PI * 2);
    ctx.arc(dotX + 6, pipY, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  if (empty) {
    ctx.strokeStyle = `rgba(${accent}, ${0.72 + pulse * 0.2})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 7, y - 7);
    ctx.lineTo(x + 7, y + 7);
    ctx.moveTo(x + 7, y - 7);
    ctx.lineTo(x - 7, y + 7);
    ctx.stroke();
  }

  ctx.restore();
}

function drawFaceOffDialogue(ctx, theme, data, enemy, faceOff) {
  const reveal = clamp(faceOff.choiceRevealProgress ?? 0, 0, 1);
  if (reveal <= 0) {
    return;
  }
  const options = Array.isArray(faceOff?.dialogueOptions) && faceOff.dialogueOptions.length
    ? faceOff.dialogueOptions
    : data.faceOff?.dialogueOptions || [];
  const cardW = 286;
  const cardH = 58;
  const lowerGap = 30;
  const lowerStartX = SCREEN_WIDTH / 2 - (cardW * 2 + lowerGap) / 2;
  const eased = 1 - Math.pow(1 - reveal, 3);
  const baseY = lerp(744, 632, eased);
  const layout = {
    KeyW: {
      x: SCREEN_WIDTH / 2 - cardW / 2,
      y: baseY - 66,
      direction: "up",
    },
    KeyA: {
      x: lowerStartX,
      y: baseY,
      direction: "left",
    },
    KeyD: {
      x: lowerStartX + cardW + lowerGap,
      y: baseY,
      direction: "right",
    },
  };
  ctx.save();
  ctx.globalAlpha = reveal;
  options.forEach((option) => {
    const slot = layout[option.key];
    if (!slot) {
      return;
    }
    const { x, y } = slot;
    const selected = faceOff.selectedDialogueKey === option.key;
    const chance = Math.round(getFaceOffDialogueChance(enemy, option) * 100);
    drawBeveledPanel(ctx, theme, x, y, cardW, cardH, {
      fill: selected ? "rgba(34, 38, 44, 0.76)" : "rgba(8, 10, 14, 0.56)",
      stroke: selected ? "rgba(255,255,255,0.44)" : "rgba(255,255,255,0.18)",
      cut: 11,
      innerLines: false,
    });
    ctx.fillStyle = "rgba(245,248,251,0.72)";
    ctx.font = "700 14px 'Segoe UI', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(option.key.replace("Key", ""), x + 16, y + 24);
    drawFaceOffDialogueArrow(ctx, x + 34, y + 39, slot.direction, selected);
    ctx.fillStyle = "#f5f8fb";
    ctx.font = "700 17px 'Segoe UI', sans-serif";
    ctx.fillText(option.label, x + 68, y + 24);
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(245,248,251,0.78)";
    ctx.font = "700 15px 'Segoe UI', sans-serif";
    ctx.fillText(`${chance}%`, x + cardW - 18, y + 43);
  });
  ctx.restore();
}

function drawFaceOffDialogueArrow(ctx, x, y, direction, selected) {
  const size = 9;
  ctx.save();
  ctx.strokeStyle = selected ? "rgba(255,255,255,0.94)" : "rgba(245,248,251,0.58)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (direction === "up") {
    ctx.moveTo(x, y + size);
    ctx.lineTo(x, y - size);
    ctx.moveTo(x - size * 0.65, y - size * 0.25);
    ctx.lineTo(x, y - size);
    ctx.lineTo(x + size * 0.65, y - size * 0.25);
  } else if (direction === "left") {
    ctx.moveTo(x + size, y);
    ctx.lineTo(x - size, y);
    ctx.moveTo(x - size * 0.25, y - size * 0.65);
    ctx.lineTo(x - size, y);
    ctx.lineTo(x - size * 0.25, y + size * 0.65);
  } else {
    ctx.moveTo(x - size, y);
    ctx.lineTo(x + size, y);
    ctx.moveTo(x + size * 0.25, y - size * 0.65);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x + size * 0.25, y + size * 0.65);
  }
  ctx.stroke();
  ctx.restore();
}

function drawFaceOffWeaponPanel(ctx, theme, run, data) {
  const hud = getSelectedArmHud(run, data);
  const x = 64;
  const y = 92;
  const width = 320;
  const height = 152;
  const reloadRatio = (hud.arm.reloadTimer ?? 0) > 0
    ? 1 - clamp((hud.arm.reloadTimer ?? 0) / Math.max(0.001, hud.arm.reloadDuration || hud.stats.reloadDuration), 0, 1)
    : 1;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(4, 8, 12, 0.68)",
    stroke: "rgba(255,255,255,0.22)",
    innerLines: false,
  });

  ctx.fillStyle = "rgba(245,248,251,0.64)";
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("CURRENT ARM", x + 18, y + 20);

  drawArmSlotChip(ctx, theme, "1 LEFT", hud.side === "left", x + 16, y + 32);
  drawArmSlotChip(ctx, theme, "2 RIGHT", hud.side === "right", x + 88, y + 32);

  ctx.fillStyle = theme.textMain;
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.fillText(hud.stats.label, x + 166, y + 52);

  ctx.fillStyle = hud.magazine > 0 ? "#f5f8fb" : "#ff9fb4";
  ctx.font = "900 28px 'Segoe UI', sans-serif";
  ctx.fillText(`${hud.magazine}/${hud.stats.magazineSize}`, x + 20, y + 88);

  ctx.fillStyle = theme.textDim;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(`${hud.stats.ammoType.toUpperCase()} ${hud.reserve}`, x + 104, y + 84);
  ctx.fillText((hud.arm.reloadTimer ?? 0) > 0 ? "RELOADING" : "READY", x + 104, y + 100);

  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(x + 166, y + 68, 110, 6);
  ctx.fillStyle = (hud.arm.reloadTimer ?? 0) > 0 ? theme.accent : theme.accentSecondary;
  ctx.fillRect(x + 166, y + 68, 110 * reloadRatio, 6);

  const moduleLabels = (hud.arm.modules || []).slice(0, 3).map((moduleId) => data.weaponModules?.[moduleId]?.shortLabel || moduleId.slice(0, 3).toUpperCase());
  moduleLabels.forEach((label, index) => {
    const chipX = x + 166 + index * 32;
    drawBeveledPanel(ctx, theme, chipX, y + 82, 28, 18, {
      cut: 5,
      fill: "rgba(255,255,255,0.06)",
      stroke: "rgba(255,255,255,0.12)",
      innerLines: false,
    });
    ctx.fillStyle = theme.textDim;
    ctx.font = "800 8px 'Segoe UI', sans-serif";
    ctx.fillText(label, chipX + 4, y + 95);
  });

  const commands = ["1/2 ARM", "LMB FIRE", "R RELOAD", "Q RELEASE"];
  commands.forEach((label, index) => {
    const chipX = x + 16 + index * 74;
    drawBeveledPanel(ctx, theme, chipX, y + 116, 66, 22, {
      cut: 6,
      fill: label === "Q RELEASE" ? "rgba(42, 12, 16, 0.42)" : "rgba(255,255,255,0.06)",
      stroke: label === "Q RELEASE" ? "rgba(255, 96, 112, 0.34)" : "rgba(255,255,255,0.14)",
      innerLines: false,
    });
    ctx.fillStyle = label === "Q RELEASE" ? "rgba(255, 188, 194, 0.92)" : "rgba(245,248,251,0.72)";
    ctx.font = "800 8px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(label, chipX + 33, y + 131);
  });
}

function getFaceOffShotShake(faceOff) {
  const duration = Math.max(0.001, faceOff.shotShakeDuration ?? 0.22);
  const ratio = clamp((faceOff.shotShakeTimer ?? 0) / duration, 0, 1);
  if (ratio <= 0) {
    return { x: 0, y: 0, ratio: 0 };
  }
  const intensity = (faceOff.shotShakeIntensity ?? 18) * ratio * ratio;
  const time = performance.now() * 0.045;
  return {
    x: Math.sin(time * 2.17) * intensity + Math.sin(time * 5.3) * intensity * 0.35,
    y: Math.cos(time * 2.9) * intensity * 0.62,
    ratio,
  };
}

function drawFaceOffShotFlash(ctx, state, faceOff) {
  const duration = Math.max(0.001, faceOff.shotFlashDuration ?? 0.16);
  const ratio = clamp((faceOff.shotFlashTimer ?? 0) / duration, 0, 1);
  if (ratio <= 0) {
    return;
  }

  const mouse = state.mouse || {};
  const x = mouse.screenX ?? SCREEN_WIDTH / 2;
  const y = mouse.screenY ?? SCREEN_HEIGHT / 2;
  const coreAlpha = 0.36 * ratio;
  const ringAlpha = 0.72 * ratio;

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const blast = ctx.createRadialGradient(x, y, 8, x, y, 190);
  blast.addColorStop(0, `rgba(255,255,255,${coreAlpha})`);
  blast.addColorStop(0.18, `rgba(255,80,94,${0.24 * ratio})`);
  blast.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = blast;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.strokeStyle = `rgba(255,255,255,${ringAlpha})`;
  ctx.lineWidth = 3 + ratio * 5;
  ctx.beginPath();
  ctx.arc(x, y, 26 + (1 - ratio) * 68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(255,72,86,${0.7 * ratio})`;
  ctx.lineWidth = 2;
  for (let index = 0; index < 10; index += 1) {
    const angle = (Math.PI * 2 * index) / 10 + ratio * 0.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(angle) * 24, y + Math.sin(angle) * 24);
    ctx.lineTo(x + Math.cos(angle) * (88 + (1 - ratio) * 38), y + Math.sin(angle) * (88 + (1 - ratio) * 38));
    ctx.stroke();
  }

  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = `rgba(255,255,255,${0.16 * ratio})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  ctx.restore();
}

function drawFaceOffEnemySpeech(ctx, theme, faceOff) {
  const text = faceOff.enemyLineVisible || "";
  if (!text && !faceOff.enemyLine) {
    return;
  }
  const reveal = clamp(faceOff.choiceRevealProgress ?? 0, 0, 1);
  if (reveal >= 1) {
    return;
  }

  const stateLabel = faceOff.encounterState === "ambushed"
    ? "기습 당함"
    : faceOff.encounterState === "dialogue"
      ? "대화"
      : faceOff.encounterState === "knockdown"
        ? "넉다운"
      : "교전";
  const x = SCREEN_WIDTH / 2 - 310;
  const y = lerp(606, 728, 1 - Math.pow(1 - reveal, 3));
  const width = 620;
  const height = 78;

  ctx.save();
  ctx.globalAlpha = 1 - reveal * 0.88;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    fill: "rgba(6, 8, 12, 0.82)",
    stroke: "rgba(255,255,255,0.28)",
    cut: 12,
    innerLines: false,
  });

  ctx.fillStyle = faceOff.encounterState === "ambushed"
    ? "rgba(255,255,255,0.78)"
    : faceOff.encounterState === "dialogue"
      ? "rgba(210,230,255,0.82)"
      : faceOff.encounterState === "knockdown"
        ? "rgba(255,172,180,0.82)"
      : "rgba(255,118,132,0.82)";
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(stateLabel, x + 22, y + 24);

  ctx.fillStyle = "#f5f8fb";
  ctx.font = "700 20px 'Segoe UI', sans-serif";
  ctx.fillText(text, x + 22, y + 54);

  if (faceOff.enemyLineIndex < (faceOff.enemyLine?.length ?? 0)) {
    const blink = Math.sin(performance.now() * 0.012) > 0 ? 1 : 0.25;
    ctx.fillStyle = `rgba(245,248,251,${blink})`;
    ctx.fillRect(x + 24 + ctx.measureText(text).width + 6, y + 38, 8, 20);
  }
  ctx.restore();
}

function getFaceOffSceneFocus(data) {
  const focus = data.faceOff?.sceneArmFocus || {};
  const width = Number(focus.width ?? 166);
  const height = Number(focus.height ?? 118);
  return {
    x: Number(focus.x ?? SCREEN_WIDTH * 0.55),
    y: Number(focus.y ?? SCREEN_HEIGHT * 0.64),
    width,
    height,
  };
}

function getFaceOffSceneVisualState(faceOff) {
  if (!faceOff) {
    return "idle";
  }
  if (faceOff.result) {
    return faceOff.result;
  }
  if ((faceOff.visualStateTimer ?? 0) > 0 && faceOff.visualState) {
    return faceOff.visualState;
  }
  return faceOff.visualState || "plead";
}

function getFaceOffSceneAssetKey(data, faceOff) {
  const states = data.faceOff?.sceneArtStates || {};
  const visualState = getFaceOffSceneVisualState(faceOff);
  return states[visualState] || data.faceOff?.sceneArtAssetKey || "faceOffKnockdownScene";
}

function applyFaceOffSceneVisualGrade(ctx, faceOff) {
  const visualState = getFaceOffSceneVisualState(faceOff);
  const pulse = clamp((faceOff?.visualStateTimer ?? 0) / 1.2, 0, 1);
  const shotPulse = visualState === "shot" ? clamp((faceOff?.visualStateTimer ?? 0) / 0.75, 0, 1) : 0;

  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  if (visualState === "shot" || visualState.startsWith("hit-")) {
    ctx.fillStyle = `rgba(255, 72, 86, ${0.18 + shotPulse * 0.18})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    ctx.fillStyle = `rgba(255, 255, 255, ${shotPulse * 0.16})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (visualState === "break-arm") {
    ctx.fillStyle = `rgba(147, 234, 255, ${0.18 + pulse * 0.12})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (visualState === "break-leg") {
    ctx.fillStyle = `rgba(231, 244, 126, ${0.16 + pulse * 0.12})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (visualState === "break-head" || visualState === "break-torso") {
    ctx.fillStyle = `rgba(255, 72, 86, ${0.2 + pulse * 0.16})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (visualState === "kill") {
    ctx.fillStyle = `rgba(120, 8, 20, ${0.22 + pulse * 0.16})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (visualState === "disable") {
    ctx.fillStyle = `rgba(126, 221, 255, ${0.14 + pulse * 0.1})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (visualState === "release") {
    ctx.fillStyle = `rgba(231, 244, 126, ${0.12 + pulse * 0.1})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (visualState === "deal") {
    ctx.fillStyle = `rgba(147, 234, 255, ${0.13 + pulse * 0.12})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else {
    ctx.fillStyle = "rgba(28, 44, 54, 0.1)";
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  }
  ctx.restore();
}

function drawFaceOffSceneBackdrop(ctx, data, faceOff) {
  const assetKey = getFaceOffSceneAssetKey(data, faceOff);
  const src = assetKey ? data.art?.[assetKey]?.src : null;
  const image = getImageAsset(src);
  const visualState = getFaceOffSceneVisualState(faceOff);
  const pulse = clamp((faceOff?.visualStateTimer ?? 0) / 1.2, 0, 1);
  const shotPulse = (visualState === "shot" || visualState.startsWith("hit-"))
    ? clamp((faceOff?.visualStateTimer ?? 0) / 0.75, 0, 1)
    : 0;
  const zoom = 1
    + ((visualState === "shot" || visualState.startsWith("hit-")) ? shotPulse * 0.055 : 0)
    + (visualState.startsWith("break-") ? pulse * 0.035 : 0)
    + (faceOff?.result ? pulse * 0.025 : 0);
  const panX = visualState === "release" ? -0.08
    : visualState === "deal" ? 0.06
      : visualState.endsWith("arm") ? 0.05
        : 0;
  const panY = visualState === "kill" ? 0.05
    : visualState === "disable" ? -0.03
      : visualState.endsWith("head") ? -0.05
        : visualState.endsWith("leg") ? 0.05
          : 0;

  ctx.save();
  const loaded = drawImageCoverPan(ctx, image, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, panX, panY, zoom, 1);
  if (!loaded) {
    const fallback = ctx.createLinearGradient(0, 0, 0, SCREEN_HEIGHT);
    fallback.addColorStop(0, "#101923");
    fallback.addColorStop(0.52, "#18222a");
    fallback.addColorStop(1, "#06080b");
    ctx.fillStyle = fallback;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  }
  applyFaceOffSceneVisualGrade(ctx, faceOff);

  const leftShade = ctx.createLinearGradient(0, 0, SCREEN_WIDTH * 0.42, 0);
  leftShade.addColorStop(0, "rgba(0,0,0,0.64)");
  leftShade.addColorStop(0.68, "rgba(0,0,0,0.24)");
  leftShade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = leftShade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const bottomShade = ctx.createLinearGradient(0, SCREEN_HEIGHT * 0.58, 0, SCREEN_HEIGHT);
  bottomShade.addColorStop(0, "rgba(0,0,0,0)");
  bottomShade.addColorStop(1, "rgba(0,0,0,0.62)");
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const vignette = ctx.createRadialGradient(
    SCREEN_WIDTH * 0.58,
    SCREEN_HEIGHT * 0.52,
    SCREEN_WIDTH * 0.18,
    SCREEN_WIDTH * 0.58,
    SCREEN_HEIGHT * 0.52,
    SCREEN_WIDTH * 0.82
  );
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(0.64, "rgba(0,0,0,0.2)");
  vignette.addColorStop(1, "rgba(0,0,0,0.68)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.globalAlpha = 0.22;
  ctx.fillStyle = "rgba(255,255,255,0.055)";
  for (let y = 0; y < SCREEN_HEIGHT; y += 4) {
    ctx.fillRect(0, y, SCREEN_WIDTH, 1);
  }
  ctx.restore();
}

function drawFaceOffSceneInfoPanel(ctx, theme) {
  const x = 30;
  const y = 64;
  const width = 292;
  const height = 170;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: "rgba(4, 8, 12, 0.54)",
    stroke: "rgba(255,255,255,0.22)",
    innerLines: false,
  });

  const rows = [
    "대상: 순찰자 \"무명자\"",
    "상태: 전투 불능",
    "이름: 미확인",
    "기억 잔류: 감지됨",
  ];
  ctx.save();
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(245,248,251,0.9)";
  ctx.font = "700 18px 'Segoe UI', sans-serif";
  rows.forEach((row, index) => {
    ctx.fillText(row, x + 24, y + 44 + index * 34);
  });
  ctx.restore();
}

function drawFaceOffScenePartPanel(ctx, theme, data, faceOff, enemy) {
  const x = 30;
  const y = 276;
  const width = 292;
  const height = 206;
  const selectedPart = faceOff?.selectedPart || "torso";
  const partKey = mapFaceOffPartToHumanoidPart(selectedPart);
  const enemyPart = enemy?.parts?.[partKey] || null;
  const bodyPart = (data.faceOff?.bodyParts || []).find((entry) => entry.id === selectedPart) || null;
  const selectedMaxHp = getHumanoidPartMaxHp(partKey, enemyPart);
  const selectedHp = clamp(Number(enemyPart?.hp ?? selectedMaxHp), 0, selectedMaxHp);
  const selectedRatio = enemyPart?.broken ? 0 : clamp(selectedHp / selectedMaxHp, 0, 1);
  const partActive = Boolean(faceOff?.hoverPart);

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: partActive ? "rgba(8, 18, 22, 0.68)" : "rgba(4, 8, 12, 0.54)",
    stroke: partActive ? "rgba(147,234,255,0.52)" : "rgba(255,255,255,0.2)",
    glow: partActive,
    innerLines: false,
  });

  ctx.save();
  ctx.textAlign = "left";
  ctx.fillStyle = partActive ? "#f5f8fb" : "rgba(245,248,251,0.88)";
  ctx.font = "800 21px 'Segoe UI', sans-serif";
  ctx.fillText(bodyPart?.label || getFaceOffPartLabel(selectedPart), x + 24, y + 44);

  ctx.fillStyle = "rgba(245,248,251,0.66)";
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText(`피해 ${Math.round(bodyPart?.damage ?? 0)} / 제압 ${Math.round(bodyPart?.disable ?? 0)}`, x + 24, y + 86);
  ctx.fillText(`내구 ${Math.ceil(selectedHp)} / ${selectedMaxHp}`, x + 24, y + 116);

  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(x + 24, y + 136, width - 48, 8);
  ctx.fillStyle = enemyPart?.broken ? theme.accentSecondary : partActive ? theme.accentSecondary : "rgba(147,234,255,0.72)";
  ctx.fillRect(x + 24, y + 136, (width - 48) * selectedRatio, 8);

  ctx.fillStyle = enemyPart?.broken ? theme.accentSecondary : "rgba(245,248,251,0.72)";
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.fillText(enemyPart?.broken ? "파괴됨" : "LMB 사격 / 마우스로 부위 선택", x + 24, y + 176);
  ctx.restore();
  return;

  const arm = enemy?.parts?.arm || null;
  const partId = arm?.dropPartId || data.faceOff?.recoverablePartId || "watchman-right-arm";
  const part = data.parts?.[partId] || null;
  const maxHp = getHumanoidPartMaxHp("arm", arm);
  const hp = clamp(Number(arm?.hp ?? maxHp), 0, maxHp);
  const ratio = arm?.broken ? 0 : clamp(hp / maxHp, 0, 1);
  const active = faceOff?.selectedPart === "rightArm" || faceOff?.hoverPart === "rightArm";

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: active ? "rgba(8, 18, 22, 0.68)" : "rgba(4, 8, 12, 0.54)",
    stroke: active ? "rgba(147,234,255,0.52)" : "rgba(255,255,255,0.2)",
    glow: active,
    innerLines: false,
  });

  ctx.save();
  ctx.textAlign = "left";
  ctx.fillStyle = active ? "#f5f8fb" : "rgba(245,248,251,0.88)";
  ctx.font = "800 21px 'Segoe UI', sans-serif";
  ctx.fillText("오른팔 파츠", x + 24, y + 44);

  ctx.fillStyle = "rgba(245,248,251,0.66)";
  ctx.font = "700 15px 'Segoe UI', sans-serif";
  ctx.fillText("기능: 조준 안정 / 반동 감소", x + 24, y + 86);
  ctx.fillText(part ? `기억 잔류 ${part.memoryResidue ?? 0}` : "기억 잔류 감지", x + 24, y + 116);

  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(x + 24, y + 136, width - 48, 8);
  ctx.fillStyle = active ? theme.accentSecondary : "rgba(147,234,255,0.72)";
  ctx.fillRect(x + 24, y + 136, (width - 48) * ratio, 8);

  ctx.fillStyle = active ? theme.accentSecondary : "rgba(245,248,251,0.72)";
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.fillText(arm?.broken ? "회수 가능 · A" : "LMB 사격 · R 재장전", x + 24, y + 176);
  ctx.restore();
}

function drawFaceOffSceneWeaponPanel(ctx, theme, run, data) {
  const hud = getSelectedArmHud(run, data);
  const x = SCREEN_WIDTH - 342;
  const y = 66;
  const width = 296;
  const height = 128;
  const reloadTimer = hud.arm.reloadTimer ?? 0;
  const reloadRatio = reloadTimer > 0
    ? 1 - clamp(reloadTimer / Math.max(0.001, hud.arm.reloadDuration || hud.stats.reloadDuration), 0, 1)
    : 1;
  const reloading = reloadTimer > 0;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: "rgba(4, 8, 12, 0.5)",
    stroke: reloading ? "rgba(231,244,126,0.42)" : "rgba(255,255,255,0.18)",
    glow: reloading,
    innerLines: false,
  });

  ctx.save();
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(245,248,251,0.62)";
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText("ARM STATUS", x + 18, y + 22);

  drawArmSlotChip(ctx, theme, "1 LEFT", hud.side === "left", x + 18, y + 34);
  drawArmSlotChip(ctx, theme, "2 RIGHT", hud.side === "right", x + 90, y + 34);

  ctx.fillStyle = theme.textMain;
  ctx.font = "800 15px 'Segoe UI', sans-serif";
  ctx.fillText(hud.stats.label, x + 170, y + 54);

  ctx.fillStyle = hud.magazine > 0 ? "#f5f8fb" : "#ff9fb4";
  ctx.font = "900 28px 'Segoe UI', sans-serif";
  ctx.fillText(`${hud.magazine}/${hud.stats.magazineSize}`, x + 20, y + 94);

  ctx.fillStyle = theme.textDim;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(`${hud.stats.ammoType.toUpperCase()} ${hud.reserve}`, x + 108, y + 88);
  ctx.fillText(reloading ? "재장전 중" : "R 재장전", x + 108, y + 106);

  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(x + 170, y + 76, 104, 7);
  ctx.fillStyle = reloading ? theme.accent : theme.accentSecondary;
  ctx.fillRect(x + 170, y + 76, 104 * reloadRatio, 7);
  ctx.restore();
}

function drawFaceOffSceneAim(ctx, theme, data, faceOff, run = null) {
  const aimY = faceOff?.aimY ?? SCREEN_HEIGHT * 0.5;
  const zones = getFaceOffTargetZones(data, aimY);
  const pulse = 0.5 + Math.sin(performance.now() * 0.006) * 0.5;
  const meleeMode = run?.weapons?.selectedSlot === "melee";

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  zones.forEach((zone) => {
    const active = zone.id === faceOff?.selectedPart || zone.id === faceOff?.hoverPart;
    ctx.fillStyle = active
      ? (meleeMode ? "rgba(243,255,154,0.13)" : "rgba(147,234,255,0.13)")
      : "rgba(245,248,251,0.025)";
    ctx.strokeStyle = active
      ? (meleeMode ? `rgba(243,255,154,${0.68 + pulse * 0.22})` : `rgba(147,234,255,${0.7 + pulse * 0.22})`)
      : "rgba(245,248,251,0.28)";
    ctx.lineWidth = active ? 2.1 : 1.1;
    ctx.shadowColor = meleeMode ? "rgba(243,255,154,0.38)" : "rgba(147,234,255,0.42)";
    ctx.shadowBlur = active ? 14 : 4;
    ctx.beginPath();
    if (zone.shape === "ellipse") {
      ctx.ellipse(zone.x + zone.width / 2, zone.y + zone.height / 2, zone.width / 2, zone.height / 2, 0, 0, Math.PI * 2);
    } else if (ctx.roundRect) {
      ctx.roundRect(zone.x, zone.y, zone.width, zone.height, 10);
    } else {
      ctx.rect(zone.x, zone.y, zone.width, zone.height);
    }
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = active ? (meleeMode ? "#f3ff9a" : theme.accentSecondary) : "rgba(245,248,251,0.54)";
    ctx.font = "800 10px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(zone.label, zone.x + zone.width / 2, zone.y - 6);
  });

  const x = clamp(faceOff?.aimX ?? SCREEN_WIDTH / 2, 8, SCREEN_WIDTH - 8);
  const y = clamp(faceOff?.aimY ?? SCREEN_HEIGHT / 2, 8, SCREEN_HEIGHT - 8);
  ctx.shadowBlur = 8;
  ctx.strokeStyle = meleeMode ? "rgba(243,255,154,0.88)" : "rgba(245,248,251,0.82)";
  ctx.lineWidth = meleeMode ? 1.8 : 1.2;
  ctx.beginPath();
  if (meleeMode) {
    ctx.arc(x, y, 22, -0.75 * Math.PI, 0.12 * Math.PI);
    ctx.moveTo(x - 24, y + 18);
    ctx.lineTo(x + 24, y - 18);
    ctx.moveTo(x - 10, y + 28);
    ctx.lineTo(x + 30, y - 12);
  } else {
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.moveTo(x - 34, y);
    ctx.lineTo(x - 10, y);
    ctx.moveTo(x + 10, y);
    ctx.lineTo(x + 34, y);
    ctx.moveTo(x, y - 34);
    ctx.lineTo(x, y - 10);
    ctx.moveTo(x, y + 10);
    ctx.lineTo(x, y + 34);
  }
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = meleeMode ? "rgba(243,255,154,0.82)" : "rgba(245,248,251,0.74)";
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  if (meleeMode) {
    ctx.fillText("ARM BLADE TARGET", SCREEN_WIDTH / 2, 92);
  }
  ctx.fillText("부위 조준", SCREEN_WIDTH / 2, 108);
  ctx.restore();
  return;
  /*
  const focus = getFaceOffSceneFocus(data);
  const left = focus.x - focus.width / 2;
  const top = focus.y - focus.height / 2;
  const right = focus.x + focus.width / 2;
  const bottom = focus.y + focus.height / 2;
  const active = faceOff?.selectedPart === "rightArm" || faceOff?.hoverPart === "rightArm";
  const pulse = 0.5 + Math.sin(performance.now() * 0.006) * 0.5;
  const bracket = 28;

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.strokeStyle = active ? `rgba(147,234,255,${0.78 + pulse * 0.18})` : "rgba(245,248,251,0.62)";
  ctx.lineWidth = active ? 2.1 : 1.6;
  ctx.shadowColor = "rgba(147,234,255,0.4)";
  ctx.shadowBlur = active ? 14 : 7;
  ctx.beginPath();
  ctx.moveTo(left, top + bracket);
  ctx.lineTo(left, top);
  ctx.lineTo(left + bracket, top);
  ctx.moveTo(right - bracket, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + bracket);
  ctx.moveTo(left, bottom - bracket);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left + bracket, bottom);
  ctx.moveTo(right - bracket, bottom);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right, bottom - bracket);
  ctx.stroke();

  const x = clamp(faceOff?.aimX ?? focus.x, 8, SCREEN_WIDTH - 8);
  const y = clamp(faceOff?.aimY ?? focus.y, 8, SCREEN_HEIGHT - 8);
  ctx.shadowBlur = 8;
  ctx.strokeStyle = "rgba(245,248,251,0.82)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(x, y, 15, 0, Math.PI * 2);
  ctx.moveTo(x - 34, y);
  ctx.lineTo(x - 10, y);
  ctx.moveTo(x + 10, y);
  ctx.lineTo(x + 34, y);
  ctx.moveTo(x, y - 34);
  ctx.lineTo(x, y - 10);
  ctx.moveTo(x, y + 10);
  ctx.lineTo(x, y + 34);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = active ? theme.accentSecondary : "rgba(245,248,251,0.74)";
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("오른팔 파츠", focus.x, top - 14);
  ctx.restore();
  */
}

function drawFaceOffSceneSpeech(ctx, theme, faceOff) {
  const text = faceOff.enemyLineVisible || faceOff.enemyLine || "";
  if (!text) {
    return;
  }
  const width = 690;
  const height = 58;
  const x = SCREEN_WIDTH / 2 - width / 2;
  const y = 38;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: "rgba(4, 8, 12, 0.5)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
  });
  ctx.save();
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(245,248,251,0.86)";
  ctx.font = "700 17px 'Segoe UI', sans-serif";
  if (ctx.measureText(text).width > width - 60) {
    ctx.font = "700 14px 'Segoe UI', sans-serif";
  }
  ctx.fillText(text, x + width / 2, y + 36);
  if (faceOff.enemyLineIndex < (faceOff.enemyLine?.length ?? 0)) {
    const blink = Math.sin(performance.now() * 0.012) > 0 ? 1 : 0.25;
    ctx.fillStyle = `rgba(245,248,251,${blink})`;
    ctx.fillRect(x + width / 2 + ctx.measureText(text).width / 2 + 7, y + 22, 7, 18);
  }
  ctx.restore();
}

function drawFaceOffSceneChoice(ctx, theme, option, slot, selected, dimmed = false) {
  const { x, y, width, height } = slot;
  const alpha = dimmed ? 0.48 : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: selected ? "rgba(28, 38, 44, 0.78)" : "rgba(4, 8, 12, 0.54)",
    stroke: selected ? "rgba(147,234,255,0.56)" : "rgba(255,255,255,0.18)",
    glow: selected,
    innerLines: false,
  });

  const keyLabel = selected ? ">" : "";
  ctx.fillStyle = selected ? theme.accentSecondary : "rgba(245,248,251,0.76)";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(keyLabel, x + 30, y + 34);

  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.moveTo(x + 54, y + 13);
  ctx.lineTo(x + 54, y + height - 13);
  ctx.stroke();

  ctx.fillStyle = selected ? "#f5f8fb" : "rgba(245,248,251,0.84)";
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(option.label, x + 70, y + 34);
  ctx.restore();
}

function drawFaceOffSceneChoices(ctx, theme, data, faceOff) {
  if (faceOff?.result) {
    return;
  }
  const options = Array.isArray(faceOff?.dialogueOptions) && faceOff.dialogueOptions.length
    ? faceOff.dialogueOptions
    : data.faceOff?.dialogueOptions || [];
  const centerX = SCREEN_WIDTH / 2;
  const cardW = 360;
  const cardH = 56;
  const gap = 12;
  const totalH = options.length * cardH + Math.max(0, options.length - 1) * gap;
  const startY = 566 - totalH / 2;
  const reveal = clamp(faceOff.choiceRevealProgress ?? 0, 0, 1);
  const dimmed = reveal < 1;
  const baseY = startY + 108;
  const layout = Object.fromEntries(options.map((option, index) => [
    option.key,
    {
      x: centerX - cardW / 2,
      y: startY + index * (cardH + gap),
      width: cardW,
      height: cardH,
    },
  ]));
  ctx.save();
  ctx.globalAlpha = 0.35 + reveal * 0.65;
  ctx.fillStyle = "rgba(245,248,251,0.62)";
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("W/S: 선택  Space: 확정", centerX, baseY - 126);
  options.forEach((option) => {
    const slot = layout[option.key];
    if (!slot) {
      return;
    }
    const selected = faceOff.selectedDialogueKey === option.key;
    drawFaceOffSceneChoice(ctx, theme, option, slot, selected, dimmed);
  });
  ctx.restore();
}

function drawFaceOffResultExitButton(ctx, theme, faceOff) {
  if (!faceOff?.result) {
    return;
  }
  const x = SCREEN_WIDTH / 2 - 180;
  const y = 586;
  const width = 360;
  const height = 58;
  const hover = (
    (faceOff.aimX ?? 0) >= x &&
    (faceOff.aimX ?? 0) <= x + width &&
    (faceOff.aimY ?? 0) >= y &&
    (faceOff.aimY ?? 0) <= y + height
  );

  ctx.save();
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: hover ? "rgba(28, 42, 48, 0.86)" : "rgba(4, 8, 12, 0.66)",
    stroke: hover ? "rgba(147,234,255,0.72)" : "rgba(255,255,255,0.22)",
    glow: hover,
    innerLines: false,
  });
  ctx.fillStyle = hover ? theme.accentSecondary : "rgba(245,248,251,0.9)";
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("나가기", x + width / 2, y + 31);
  ctx.fillStyle = "rgba(245,248,251,0.56)";
  ctx.font = "800 11px 'Segoe UI', sans-serif";
  ctx.fillText("Z / Enter / Esc", x + width / 2, y + 47);
  ctx.restore();
}

function drawFaceOffOverlay(ctx, state, data, theme) {
  const run = state.run;
  const faceOff = run?.faceOff;
  if (!faceOff?.active) {
    return;
  }

  const enemy = getFaceOffTarget(run);
  ctx.save();
  const entryDuration = Math.max(0.001, faceOff.entryTransitionDuration ?? 1);
  const entryProgress = clamp(1 - (faceOff.entryTransitionTimer ?? 0) / entryDuration, 0, 1);
  ctx.globalAlpha = clamp(entryProgress * 1.35, 0.2, 1);
  const shake = getFaceOffShotShake(faceOff);
  if (shake.ratio > 0) {
    ctx.translate(shake.x, shake.y);
  }
  drawFaceOffSceneBackdrop(ctx, data, faceOff);
  drawFaceOffSceneInfoPanel(ctx, theme);
  drawFaceOffScenePartPanel(ctx, theme, data, faceOff, enemy);
  drawFaceOffSceneWeaponPanel(ctx, theme, run, data);
  drawFaceOffSceneAim(ctx, theme, data, faceOff, run);
  drawFaceOffSceneSpeech(ctx, theme, faceOff);
  drawFaceOffSceneChoices(ctx, theme, data, faceOff);
  drawFaceOffResultExitButton(ctx, theme, faceOff);

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(245,248,251,0.82)";
  ctx.font = "700 15px 'Segoe UI', sans-serif";
  if (faceOff.message) {
    ctx.fillStyle = faceOff.result ? "rgba(255,255,255,0.92)" : "rgba(245,248,251,0.58)";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.fillText(faceOff.message, SCREEN_WIDTH / 2, 124);
  }
  ctx.restore();

  drawFaceOffShotFlash(ctx, state, faceOff);
}

function getFaceOffEntryProgress(run) {
  const faceOff = run?.faceOff;
  if (!faceOff?.active) {
    return 0;
  }
  const duration = Math.max(0.001, faceOff.entryTransitionDuration ?? 1);
  if ((faceOff.entryTransitionStartedAt ?? 0) > 0 && typeof performance !== "undefined") {
    const elapsed = Math.max(0, (performance.now() - faceOff.entryTransitionStartedAt) / 1000);
    return clamp(1 - elapsed / duration, 0, 1);
  }
  return clamp((faceOff.entryTransitionTimer ?? 0) / duration, 0, 1);
}

function getFaceOffEntryElapsedProgress(run) {
  const remaining = getFaceOffEntryProgress(run);
  return remaining > 0 ? 1 - remaining : 0;
}

function getFaceOffTargetScreenPoint(run, data, cameraZoom) {
  const target = getFaceOffTarget(run);
  if (!target) {
    return {
      x: SCREEN_WIDTH / 2,
      y: SCREEN_HEIGHT * 0.48,
    };
  }

  return {
    x: (target.x + target.width * 0.5 - run.cameraX) * cameraZoom,
    y: (target.y + target.height * 0.42 - run.cameraY) * cameraZoom,
  };
}

function applyFaceOffEntryCameraTransform(ctx, run, data, cameraZoom) {
  const remaining = getFaceOffEntryProgress(run);
  if (remaining <= 0) {
    return;
  }

  const progress = getFaceOffEntryElapsedProgress(run);
  const zoomProgress = clamp(progress / 0.5, 0, 1);
  const eased = 1 - Math.pow(1 - zoomProgress, 3);
  const entryScale = 1 + (data.faceOff?.entryZoomScale ?? 1.62) * eased;
  const focus = getFaceOffTargetScreenPoint(run, data, cameraZoom);

  ctx.translate(SCREEN_WIDTH * 0.5, SCREEN_HEIGHT * 0.48);
  ctx.scale(entryScale, entryScale);
  ctx.translate(-focus.x, -focus.y);
}

function drawFaceOffEntryTransition(ctx, run, data) {
  const remaining = getFaceOffEntryProgress(run);
  if (remaining <= 0) {
    return;
  }

  const progress = getFaceOffEntryElapsedProgress(run);
  const zoomProgress = clamp(progress / 0.5, 0, 1);
  const eased = 1 - Math.pow(1 - zoomProgress, 3);
  const streakAlpha = progress < 0.5
    ? clamp(1 - progress / 0.5, 0, 1)
    : 0;
  const whiteAlpha = progress < 0.5
    ? clamp(progress / 0.5, 0, 1) * 0.24
    : clamp(1 - (progress - 0.5) / 0.5, 0, 1);
  const focus = getFaceOffTargetScreenPoint(run, data, getRunCameraZoom(run, data));

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.strokeStyle = `rgba(255,255,255,${0.22 * streakAlpha})`;
  ctx.lineWidth = 2;
  for (let index = 0; index < 18; index += 1) {
    const angle = (Math.PI * 2 * index) / 18 + eased * 0.22;
    const inner = 70 + eased * 120;
    const outer = 320 + eased * 220;
    ctx.beginPath();
    ctx.moveTo(focus.x + Math.cos(angle) * inner, focus.y + Math.sin(angle) * inner);
    ctx.lineTo(focus.x + Math.cos(angle) * outer, focus.y + Math.sin(angle) * outer);
    ctx.stroke();
  }

  ctx.globalCompositeOperation = "source-over";
  const vignette = ctx.createRadialGradient(focus.x, focus.y, 80, focus.x, focus.y, 640);
  vignette.addColorStop(0, `rgba(0,0,0,${0.04 * streakAlpha})`);
  vignette.addColorStop(0.55, `rgba(0,0,0,${0.18 * streakAlpha})`);
  vignette.addColorStop(1, `rgba(0,0,0,${0.78 * streakAlpha})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.strokeStyle = `rgba(255, 72, 86, ${0.55 * streakAlpha})`;
  ctx.lineWidth = 1.5 + eased * 2;
  ctx.beginPath();
  ctx.arc(focus.x, focus.y, 26 + eased * 42, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = `rgba(255,255,255,${whiteAlpha})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  ctx.restore();
}

function getScreenShakeOffset(run) {
  const duration = Math.max(0.001, run.screenShakeDuration ?? 0);
  const ratio = clamp((run.screenShakeTimer ?? 0) / duration, 0, 1);
  if (ratio <= 0) {
    return { x: 0, y: 0 };
  }
  const intensity = Math.max(0, Number(run.screenShakeIntensity ?? 0)) * ratio * ratio;
  const time = typeof performance !== "undefined" ? performance.now() * 0.001 : 0;
  const dirX = Number.isFinite(run.screenShakeDirX) ? run.screenShakeDirX : 0;
  const dirY = Number.isFinite(run.screenShakeDirY) ? run.screenShakeDirY : 0;
  const sidewaysX = -dirY;
  const sidewaysY = dirX;
  return {
    x: Math.sin(time * 72) * intensity + sidewaysX * Math.sin(time * 113) * intensity * 0.42,
    y: Math.cos(time * 87) * intensity * 0.62 + sidewaysY * Math.cos(time * 101) * intensity * 0.36,
  };
}

function renderExpedition(ctx, state, data) {
  const run = state.run;
  const theme = getUiTheme(data);
  const cameraZoom = getRunCameraZoom(run, data);
  const screenShake = getScreenShakeOffset(run);

  drawScenicBackdrop(ctx, theme, state.pulse, run.cameraX);

  ctx.save();
  ctx.translate(screenShake.x, screenShake.y);
  applyFaceOffEntryCameraTransform(ctx, run, data, cameraZoom);
  const weaponKickOffset = getWeaponKickCameraOffset(run);
  ctx.translate(weaponKickOffset.x, weaponKickOffset.y);
  ctx.translate(-run.cameraX * cameraZoom, -run.cameraY * cameraZoom);
  ctx.scale(cameraZoom, cameraZoom);
  drawWorldMegastructures(ctx, run);
  drawGroundShine(ctx);
  drawBackgroundTiles(ctx, data);
  drawTerrain(ctx, data);
  drawTemporaryBlocks(ctx, run, theme);
  drawEscapeBarriers(ctx, run);
  drawZipLines(ctx, data, theme);
  drawGate(ctx, data, theme);
  drawBraceWalls(ctx, data, theme);
  drawShadowTiles(ctx, data, run);
  drawProps(ctx, data, state.pulse, theme);
  drawLootCrates(ctx, run, theme);
  drawSpilledLoot(ctx, run);
  drawVaultSecurityObjects(ctx, run, theme, state.pulse);
  drawRouteExits(ctx, data, theme, state.pulse, run);
  drawNpcPlacements(ctx, state, data, theme);
  drawEntity(ctx, run.encounters.guard, {
    body: "#86a9c7",
    flash: "#eef5ff",
    eye: "#182434",
    trim: "#d5d9de",
  }, "감시자");

  drawEntity(ctx, run.encounters.ritualist, {
    body: "#9e8798",
    flash: "#fff2d0",
    eye: "#2b1f29",
    trim: "#f0d082",
  }, "의식자");

  run.threats.forEach((threat) => {
    if (!run.nightActive || threat.dead) {
      return;
    }
    drawEntity(ctx, threat, {
      body: "#334656",
      flash: "#a6d8ff",
      eye: "#d9f2ff",
      trim: "#6d8eaa",
    });
  });

  drawDroneTelegraphs(ctx, run);
  drawHumanoidEnemies(ctx, run, data);
  drawVaultRewindStalker(ctx, run, data, state.pulse);
  drawHostileDrones(ctx, run);
  drawEnemyShots(ctx, run);
  drawRecoilFocusMapDim(ctx, run, data);
  drawAfterimages(ctx, run, data);
  drawRecoilFocusAfterimages(ctx, run, data);
  drawPlayer(ctx, run, data);
  drawPartDrops(ctx, run);
  drawRecoilAimWorld(ctx, run);
  drawAttackFx(ctx, run);
  drawRecoilFx(ctx, run);
  drawWeaponModulesWorld(ctx, run);
  drawParticles(ctx, run);
  drawDamageNumbers(ctx, run);
  drawDodgeFx(ctx, run);
  drawDebugWorldOverlay(ctx, state, data);
  drawLiveEditWorldOverlay(ctx, state, data);
  ctx.restore();

  drawRecoilFocusOverlay(ctx, run, data);
  drawNightPostProcess(ctx, run, data, state.pulse);
  drawProjectileDodgeOverlay(ctx, run, data);
  drawVaultLockdownOverlay(ctx, run, state.pulse);
  drawFaceOffEntryTransition(ctx, run, data);
  ctx.save();
  ctx.translate(screenShake.x, screenShake.y);
  ctx.translate(-run.cameraX * cameraZoom, -run.cameraY * cameraZoom);
  ctx.scale(cameraZoom, cameraZoom);
  drawThreatSense(ctx, run, state);
  drawWorldPrompt(ctx, run, theme);
  ctx.restore();
  drawNpcDialogueBubble(ctx, state, data, theme);

  if (drawShelterRestOverlay(ctx, state, data, theme)) {
    return;
  }

  drawHudV5(ctx, state, data);
  drawRunInventoryHint(ctx, state, run, theme);
  drawLootOverlayV2(ctx, state, data, theme);
  drawRunInventoryOverlay(ctx, state, data, theme);
  drawAimCursorHud(ctx, state, data);
  drawFaceOffAcquireGauge(ctx, state);
  drawFaceOffOverlay(ctx, state, data, theme);
  drawDebugCameraOverlay(ctx, state, data);
}

function drawTitleSceneV2(ctx, state, data) {
  const theme = getUiTheme(data);
  drawScenicBackdrop(ctx, theme, state.pulse, 0);

  ctx.fillStyle = "rgba(5, 10, 16, 0.22)";
  ctx.fillRect(0, 0, 540, 720);

  drawBeveledPanel(ctx, theme, 56, 62, 420, 214, {
    fill: "rgba(7, 13, 20, 0.54)",
    stroke: "rgba(255,255,255,0.16)",
    glow: true,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText("프로토타입", 84, 96);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 62px 'Trebuchet MS', sans-serif";
  ctx.fillText("TYPE-07A", 82, 160);

  ctx.fillStyle = theme.textDim;
  ctx.font = "18px 'Segoe UI', sans-serif";
  ctx.fillText("규칙 해석 익스트랙션", 86, 194);
  ctx.fillText("생체기계 조작 · 저텍스트 UI", 86, 224);

  ctx.fillStyle = theme.accent;
  ctx.font = "700 16px 'Segoe UI', sans-serif";
  ctx.fillText(state.save?.hasRun ? "C: 이어하기  ·  N: 새 런" : "C: 시작", 84, 254);

  drawArtPanel(ctx, theme, data, "titlePanel", 540, 74, 664, 574, {
    cut: 24,
    fill: "rgba(8, 14, 22, 0.2)",
    stroke: "rgba(255,255,255,0.16)",
    glow: true,
    alpha: 0.98,
    overlay: "rgba(6, 10, 16, 0.04)",
  });

  drawBeveledPanel(ctx, theme, 56, 584, 238, 74, {
    fill: "rgba(8, 12, 18, 0.36)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText("이동 실험실", 82, 612);
  ctx.fillStyle = theme.textDim;
  ctx.font = "15px 'Segoe UI', sans-serif";
  ctx.fillText("SD 캐릭터와 UI 시안 적용", 82, 640);
}

function drawShelterSceneV2(ctx, state, data) {
  const theme = getUiTheme(data);
  drawScenicBackdrop(ctx, theme, state.pulse * 0.9, 40);

  drawBeveledPanel(ctx, theme, 58, 70, 366, 228, {
    fill: "rgba(7, 12, 18, 0.6)",
    stroke: "rgba(255,255,255,0.18)",
    glow: true,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText("피난처", 84, 102);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 48px 'Trebuchet MS', sans-serif";
  ctx.fillText("Type-07A", 82, 160);

  ctx.fillStyle = theme.textDim;
  ctx.font = "17px 'Segoe UI', sans-serif";
  ctx.fillText("오퍼레이터 · 동기화 관측", 86, 192);
  ctx.fillText("필요한 정보만 남긴다.", 86, 224);

  const chipY = 246;
  const chips = [
    { x: 82, label: "신뢰", value: String(state.meta.trust) },
    { x: 176, label: "자재", value: String(state.meta.bankedMaterials) },
    { x: 270, label: "해금", value: String(state.meta.unlockedAbilities.length) },
  ];

  chips.forEach((chip) => {
    drawBeveledPanel(ctx, theme, chip.x, chipY, 74, 42, {
      cut: 12,
      fill: "rgba(8, 12, 18, 0.34)",
      stroke: "rgba(255,255,255,0.12)",
      innerLines: false,
    });
    ctx.fillStyle = theme.textMute;
    ctx.font = "11px 'Segoe UI', sans-serif";
    ctx.fillText(chip.label, chip.x + 14, chipY + 18);
    ctx.fillStyle = theme.textMain;
    ctx.font = "700 15px 'Segoe UI', sans-serif";
    ctx.fillText(chip.value, chip.x + 14, chipY + 35);
  });

  ctx.fillStyle = theme.accent;
  ctx.font = "700 16px 'Segoe UI', sans-serif";
  ctx.fillText("C: 출격", 84, 320);

  const partInventory = Array.isArray(state.meta?.partInventory) ? state.meta.partInventory : [];
  const attachedParts = Array.isArray(state.meta?.attachedParts) ? state.meta.attachedParts : [];
  const attachedRightArm = attachedParts.find((part) => part.slot === "rightArm") || null;
  const drift = attachedParts.reduce((total, part) => total + Math.max(0, Number(part.memoryResidue ?? part.corruption ?? 0)), 0);
  const stability = Math.max(0, 100 - drift);
  const panelX = 58;
  const panelY = 342;
  const panelW = 366;
  const panelH = 236;

  drawBeveledPanel(ctx, theme, panelX, panelY, panelW, panelH, {
    cut: 16,
    fill: "rgba(7, 12, 18, 0.58)",
    stroke: "rgba(255,255,255,0.17)",
    innerLines: false,
  });

  ctx.textAlign = "left";
  ctx.fillStyle = theme.textMain;
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.fillText("파츠 접합", panelX + 24, panelY + 34);

  ctx.fillStyle = theme.textDim;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText("파츠 목록", panelX + 24, panelY + 62);

  ctx.font = "13px 'Segoe UI', sans-serif";
  if (partInventory.length) {
    partInventory.slice(0, 3).forEach((part, index) => {
      const rowY = panelY + 88 + index * 28;
      ctx.fillStyle = index === 0 ? theme.textMain : theme.textDim;
      ctx.fillText(part.name || "이름 미확인", panelX + 24, rowY);
      ctx.fillStyle = theme.textMute;
      ctx.fillText(`기억 잔류 ${Math.max(0, Number(part.memoryResidue ?? part.corruption ?? 0))}`, panelX + 228, rowY);
    });
  } else {
    wrapText(ctx, "탐험에서 팔 파츠를 회수하세요", panelX + 24, panelY + 86, panelW - 48, 19, theme.textDim, "13px 'Segoe UI', sans-serif");
  }

  ctx.fillStyle = theme.textDim;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText("오른팔 슬롯", panelX + 24, panelY + 164);

  ctx.fillStyle = attachedRightArm ? theme.textMain : theme.textDim;
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText(attachedRightArm ? attachedRightArm.name || "이름 미확인" : "기본 프레임", panelX + 24, panelY + 190);

  ctx.fillStyle = theme.textDim;
  ctx.font = "13px 'Segoe UI', sans-serif";
  ctx.fillText(`기억 잔류 ${drift} · 자아 안정도 ${stability}`, panelX + 24, panelY + 214);

  ctx.fillStyle = theme.accent;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText("Q: 선택 파츠 장착   R: 휴식/잔몽 보기", panelX + 24, panelY + 232);

  drawArtPanel(ctx, theme, data, "shelterPanel", 458, 88, 732, 520, {
    cut: 24,
    fill: "rgba(7, 12, 18, 0.24)",
    stroke: "rgba(255,255,255,0.16)",
    glow: true,
    alpha: 0.96,
    overlay: "rgba(6, 10, 16, 0.08)",
  });
}

function drawSceneToastV2(ctx, state, theme) {
  const label = state.scene === SCENES.EXPEDITION ? "탐사" : sceneLabel(state.scene);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(label, 52, 42);

  ctx.fillStyle = theme.textMain;
  ctx.font = "14px 'Segoe UI', sans-serif";
  wrapText(ctx, state.statusText, 52, 66, 238, 18, theme.textMain, "14px 'Segoe UI', sans-serif");
}

function drawObjectiveCardV2(ctx, state, data, theme) {
  let lines = [];
  if (state.scene === SCENES.EXPEDITION && state.run) {
    if (isMovementLab(data)) {
      lines = [
        "달리기",
        "점프",
        "벽 슬라이드",
        "출구 도달",
      ];
    } else {
      if (!state.run.inventory.badge) {
        lines.push("배지 확보");
      }
      if (!state.run.encounters.guard.outcome) {
        lines.push("경비형 처리");
      }
      if (!state.run.encounters.ritualist.outcome) {
        lines.push("의식형 처리");
      }
      lines.push("출구 귀환");
    }
  }

  lines.slice(0, 4).forEach((line, index) => {
    const y = 256 + index * 42;
    ctx.strokeStyle = index === 0 ? theme.accent : "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1038, y - 6);
    ctx.lineTo(1050, y - 6);
    ctx.stroke();
    ctx.fillStyle = index === 0 ? theme.textMain : theme.textDim;
    ctx.font = "14px 'Segoe UI', sans-serif";
    ctx.fillText(line, 1062, y);
  });
}

function drawMiniMapV2(ctx, state, data, theme) {
  if (state.scene !== SCENES.EXPEDITION || !state.run || !data.ui?.minimap?.enabled) {
    return;
  }

  const run = state.run;
  const centerX = 1148;
  const centerY = 122;
  const radius = 56;

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.clip();

  const fill = ctx.createRadialGradient(centerX, centerY, 14, centerX, centerY, radius);
  fill.addColorStop(0, "rgba(224, 240, 212, 0.88)");
  fill.addColorStop(0.55, "rgba(73, 117, 128, 0.82)");
  fill.addColorStop(1, "rgba(10, 22, 28, 0.92)");
  ctx.fillStyle = fill;
  ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);

  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX - radius, centerY);
  ctx.lineTo(centerX + radius, centerY);
  ctx.moveTo(centerX, centerY - radius);
  ctx.lineTo(centerX, centerY + radius);
  ctx.stroke();

  data.platforms.forEach((platform) => {
    const x = centerX - radius * 0.82 + (platform.x / data.world.width) * radius * 1.64;
    const width = Math.max(3, (platform.width / data.world.width) * radius * 1.64);
    const y = centerY - radius * 0.52 + (platform.y / data.world.height) * radius * 0.92;
    ctx.strokeStyle = platform.height >= 100 ? "rgba(22, 38, 44, 0.76)" : "rgba(244, 249, 252, 0.32)";
    ctx.lineWidth = platform.height >= 100 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.stroke();
  });

  const destination = data.extractionGate || (data.routeExits || [])[0];
  if (destination) {
    const gateX = centerX - radius * 0.82 + (destination.x / data.world.width) * radius * 1.64;
    const gateY = centerY - radius * 0.52 + (destination.y / data.world.height) * radius * 0.92;
    ctx.fillStyle = data.extractionGate ? theme.accent : theme.accentSecondary;
    ctx.beginPath();
    ctx.moveTo(gateX, gateY - 4);
    ctx.lineTo(gateX + 4, gateY);
    ctx.lineTo(gateX, gateY + 4);
    ctx.lineTo(gateX - 4, gateY);
    ctx.closePath();
    ctx.fill();
  }

  const playerX = centerX - radius * 0.82 + (run.player.x / data.world.width) * radius * 1.64;
  const playerY = centerY - radius * 0.52 + (run.player.y / data.world.height) * radius * 0.92;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(playerX + run.player.facing * 5, playerY);
  ctx.lineTo(playerX - run.player.facing * 3, playerY - 3);
  ctx.lineTo(playerX - run.player.facing * 1, playerY);
  ctx.lineTo(playerX - run.player.facing * 3, playerY + 3);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawActionClusterV2(ctx, theme) {
  const labels = [
    { x: 46, y: 648, text: "A D" },
    { x: 168, y: 649, text: "RMB/LMB" },
    { x: 44, y: 699, text: "W" },
    { x: 126, y: 706, text: "↓" },
    { x: 210, y: 690, text: "Z" },
  ];

  labels.forEach((label) => {
    ctx.fillStyle = theme.textDim;
    ctx.font = "11px 'Segoe UI', sans-serif";
    ctx.fillText(label.text, label.x, label.y);
  });
}

function drawStatusBarsV2(ctx, run, data, theme) {
  const dashState = getDashUiState(run, data);
  const bars = [
    { value: run.hp / data.player.maxHp, color: "#fbfefe" },
    { value: run.battery / data.player.maxBattery, color: theme.accentSecondary },
    { value: dashState.value, color: theme.accent },
  ];

  bars.forEach((bar, index) => {
    const x = 870;
    const y = 596 + index * 29;
    const width = 236;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(x, y, width, 8);
    ctx.fillStyle = bar.color;
    ctx.fillRect(x, y, width * Math.max(0, Math.min(1, bar.value)), 8);
  });
}


function drawStatusPortraitV2(ctx, data) {
  drawPortraitAsset(ctx, data, 1149, 628, 46);
}

function drawHudV2(ctx, state, data) {
  const theme = getUiTheme(data);
  if (state.scene !== SCENES.EXPEDITION || !state.run) {
    return;
  }

  drawMiniMapV2(ctx, state, data, theme);
  drawObjectiveCardV2(ctx, state, data, theme);
  drawStatusBarsV2(ctx, state.run, data, theme);
  drawFullscreenOverlayArt(ctx, data, "expeditionHudOverlay", 0.98);
  drawSceneToastV2(ctx, state, theme);
  drawActionClusterV2(ctx, theme);
  drawStatusPortraitV2(ctx, data);
}

function getUiLayoutV3(data) {
  const layout = data.ui?.layout || {};
  return {
    toast: {
      x: layout.toast?.x ?? 52,
      y: layout.toast?.y ?? 42,
      width: layout.toast?.width ?? 238,
    },
    minimap: {
      x: layout.minimap?.x ?? 1148,
      y: layout.minimap?.y ?? 122,
      radius: layout.minimap?.radius ?? 56,
    },
    objective: {
      x: layout.objective?.x ?? 1062,
      y: layout.objective?.y ?? 256,
      gap: layout.objective?.gap ?? 42,
    },
    status: {
      x: layout.status?.x ?? 870,
      y: layout.status?.y ?? 596,
      width: layout.status?.width ?? 236,
      gap: layout.status?.gap ?? 29,
    },
    portrait: {
      x: layout.portrait?.x ?? 1149,
      y: layout.portrait?.y ?? 628,
      radius: layout.portrait?.radius ?? 46,
    },
    actions: {
      moveX: layout.actions?.moveX ?? 46,
      moveY: layout.actions?.moveY ?? 648,
      dashX: layout.actions?.dashX ?? 168,
      dashY: layout.actions?.dashY ?? 649,
      jumpX: layout.actions?.jumpX ?? 44,
      jumpY: layout.actions?.jumpY ?? 699,
      crouchX: layout.actions?.crouchX ?? 126,
      crouchY: layout.actions?.crouchY ?? 706,
      useX: layout.actions?.useX ?? 210,
      useY: layout.actions?.useY ?? 690,
    },
    results: {
      cardX: layout.results?.cardX ?? 150,
      cardY: layout.results?.cardY ?? 104,
      cardW: layout.results?.cardW ?? 980,
      cardH: layout.results?.cardH ?? 512,
      artX: layout.results?.artX ?? 560,
      artY: layout.results?.artY ?? 144,
      artW: layout.results?.artW ?? 514,
      artH: layout.results?.artH ?? 244,
    },
  };
}

function getObjectiveLinesV3(state, data) {
  if (state.scene !== SCENES.EXPEDITION || !state.run) {
    return [];
  }

  if (isMovementLab(data)) {
    return data.world.labObjectives.slice(0, 4);
  }

  const run = state.run;
  const lootItems = Array.isArray(run.lootInventory) ? run.lootInventory : [];
  const lootValue = lootItems.reduce((total, item) => total + Math.max(0, Number(item?.value ?? 0)), 0);
  const rareCount = lootItems.filter((item) => {
    const rarity = String(item?.rarity || "common");
    return rarity === "rare" || rarity === "epic" || rarity === "relic";
  }).length;
  const objectiveLines = (Array.isArray(run.objectives) ? run.objectives : []).map((objective) => {
    let current = lootItems.length;
    if (objective.type === "lootValue") {
      current = Math.round(lootValue);
    } else if (objective.type === "rareLoot") {
      current = rareCount;
    }
    const target = Math.max(1, Number(objective.target ?? 1));
    const prefix = current >= target ? "완료" : "목표";
    return `${prefix}: ${objective.label || objective.id} ${Math.min(current, target)}/${target}`;
  });
  if (objectiveLines.length) {
    objectiveLines.push(data.extractionGate ? "탈출 지점으로 복귀" : "다음 구역으로 이동");
    return objectiveLines.slice(0, 4);
  }

  const lines = [];
  if (!state.run.inventory.badge) {
    lines.push("배지 확보");
  }
  if (!state.run.encounters.guard.outcome) {
    lines.push("경비형 처리");
  }
  if (!state.run.encounters.ritualist.outcome) {
    lines.push("의식형 처리");
  }
  lines.push("출구 귀환");
  return lines.slice(0, 4);
}

function drawTitleMenuOption(ctx, theme, option, x, y, width, height, selected, enabled) {
  const fill = selected
    ? "rgba(29, 52, 60, 0.82)"
    : "rgba(7, 15, 20, 0.44)";
  const stroke = selected
    ? "rgba(147,234,255,0.45)"
    : "rgba(255,255,255,0.12)";

  ctx.save();
  ctx.globalAlpha = enabled ? 1 : 0.46;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill,
    stroke,
    innerLines: false,
  });
  ctx.fillStyle = selected && enabled ? theme.accent : "rgba(255,255,255,0.22)";
  ctx.fillRect(x + 14, y + 14, 4, height - 28);
  ctx.fillStyle = enabled ? (selected ? theme.textMain : theme.textDim) : "rgba(196,205,207,0.58)";
  ctx.font = "900 21px 'Segoe UI', sans-serif";
  ctx.fillText(option.label, x + 34, y + 29);
  ctx.fillStyle = enabled ? theme.textMute : "rgba(196,205,207,0.42)";
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(enabled ? option.detail : "저장 없음", x + 34, y + 48);
  ctx.restore();
}

function drawTitleConfirmBox(ctx, theme, x, y, width, height) {
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: "rgba(38, 24, 18, 0.82)",
    stroke: "rgba(231, 244, 126, 0.34)",
    glow: true,
    innerLines: false,
  });
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 15px 'Segoe UI', sans-serif";
  ctx.fillText("기존 저장을 지우고 처음부터 시작?", x + 22, y + 32);
  ctx.fillStyle = theme.accent;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText("C/Z 확인    Esc 취소    W/S 메뉴 복귀", x + 22, y + 62);
}

function drawTitleSceneV3(ctx, state, data) {
  const theme = getUiTheme(data);
  drawScenicBackdrop(ctx, theme, state.pulse, 0);

  ctx.fillStyle = "rgba(5, 10, 16, 0.22)";
  ctx.fillRect(0, 0, 540, 720);

  drawBeveledPanel(ctx, theme, 56, 62, 420, 420, {
    fill: "rgba(7, 13, 20, 0.54)",
    stroke: "rgba(255,255,255,0.16)",
    glow: true,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText("SHELTER LINK / FLOOD CITY", 84, 96);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 52px 'Trebuchet MS', sans-serif";
  ctx.fillText("SILENT", 82, 150);
  ctx.fillText("PASSAGE", 82, 206);

  ctx.fillStyle = theme.textDim;
  ctx.font = "18px 'Segoe UI', sans-serif";
  ctx.fillText("TYPE-07A / Shelter Opening Prototype", 86, 238);
  ctx.fillText("비가 멈추지 않는 도시에서 시작한다.", 86, 266);

  const hasRun = Boolean(state.save?.hasRun);
  const selectedIndex = hasRun
    ? clamp(Math.floor(state.titleMenu?.menuIndex ?? 1), 0, TITLE_MENU_OPTIONS.length - 1)
    : 0;
  const confirmingNewRun = Boolean(state.titleMenu?.confirmingNewRun && hasRun);

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText("MAIN MENU", 84, 300);
  TITLE_MENU_OPTIONS.forEach((option, index) => {
    drawTitleMenuOption(
      ctx,
      theme,
      option,
      82,
      316 + index * 68,
      344,
      56,
      index === selectedIndex && !confirmingNewRun,
      option.id !== "continue" || hasRun,
    );
  });

  if (confirmingNewRun) {
    drawTitleConfirmBox(ctx, theme, 82, 404, 344, 64);
  } else {
    ctx.fillStyle = theme.accent;
    ctx.font = "800 13px 'Segoe UI', sans-serif";
    ctx.fillText(hasRun ? "W/S 선택    C/Z 실행" : "C/Z 시작", 84, 492);
  }

  drawArtPanel(ctx, theme, data, "titlePanel", 540, 74, 664, 574, {
    cut: 24,
    fill: "rgba(8, 14, 22, 0.2)",
    stroke: "rgba(255,255,255,0.16)",
    glow: true,
    alpha: 0.98,
    overlay: "rgba(6, 10, 16, 0.04)",
  });

  drawBeveledPanel(ctx, theme, 56, 584, 252, 74, {
    fill: "rgba(8, 12, 18, 0.36)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText("Opening Test", 82, 612);
  ctx.fillStyle = theme.textDim;
  ctx.font = "15px 'Segoe UI', sans-serif";
  ctx.fillText("시작 → 인트로 → 첫 대화", 82, 640);
}

function getOpeningIntroCuts(data) {
  return Array.isArray(data?.opening?.cuts)
    ? data.opening.cuts.filter((cut) => cut && typeof cut === "object")
    : [];
}

function getOpeningIntroCutDuration(cut) {
  const configured = Number(cut?.duration);
  const lineDuration = getShelterLineTypeDuration(String(cut?.line || "")) + 0.45;
  return Number.isFinite(configured)
    ? Math.max(clamp(configured, 0.8, 6), lineDuration)
    : clamp(lineDuration, 1.2, 6);
}

function drawOpeningIntroProgress(ctx, theme, cuts, cutIndex, progress) {
  const width = 178;
  const gap = 10;
  const total = cuts.length * width + Math.max(0, cuts.length - 1) * gap;
  const startX = (SCREEN_WIDTH - total) / 2;
  const y = 668;

  cuts.forEach((cut, index) => {
    const x = startX + index * (width + gap);
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(x, y, width, 3);
    if (index < cutIndex) {
      ctx.fillStyle = theme.accentSecondary;
      ctx.fillRect(x, y, width, 3);
    } else if (index === cutIndex) {
      ctx.fillStyle = theme.accent;
      ctx.fillRect(x, y, width * progress, 3);
    }
  });
}

function drawOpeningIntroOverlay(ctx, state, data) {
  const theme = getUiTheme(data);
  const cuts = getOpeningIntroCuts(data);
  if (cuts.length <= 0) {
    drawShelterSceneV3(ctx, state, data);
    return;
  }

  const intro = state.openingIntro && typeof state.openingIntro === "object"
    ? state.openingIntro
    : {};
  const cutIndex = clamp(Math.floor(intro.cutIndex || 0), 0, cuts.length - 1);
  const cut = cuts[cutIndex];
  const duration = getOpeningIntroCutDuration(cut);
  const progress = clamp(Number(intro.timer || 0) / Math.max(0.01, duration), 0, 1);
  const line = String(cut.line || "").trim();
  const typeDuration = Math.max(0.01, getShelterLineTypeDuration(line));
  const typedLine = getVisibleShelterTypedText(line, clamp(Number(intro.timer || 0) / typeDuration, 0, 1));
  const assetKey = typeof cut.assetKey === "string" ? cut.assetKey.trim() : "";
  const image = getImageAsset(data.art?.[assetKey]?.src);

  if (image && image.complete && image.naturalWidth) {
    const panX = (cutIndex - (cuts.length - 1) / 2) * 0.018 + Math.sin((state.pulse || 0) * 0.12) * 0.006;
    const panY = Math.cos((state.pulse || 0) * 0.1 + cutIndex) * 0.006;
    const zoom = 1.035 + cutIndex * 0.004 + progress * 0.018;
    drawImageCoverPan(ctx, image, -8, -8, SCREEN_WIDTH + 16, SCREEN_HEIGHT + 16, panX, panY, zoom, 1);
  } else {
    drawShelterHubBackdrop(ctx, theme, state, data);
  }

  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.26)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  const topShade = ctx.createLinearGradient(0, 0, 0, 210);
  topShade.addColorStop(0, "rgba(0,0,0,0.68)");
  topShade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topShade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, 220);
  const bottomShade = ctx.createLinearGradient(0, SCREEN_HEIGHT * 0.48, 0, SCREEN_HEIGHT);
  bottomShade.addColorStop(0, "rgba(0,0,0,0)");
  bottomShade.addColorStop(1, "rgba(0,0,0,0.78)");
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.textAlign = "left";
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = `800 12px ${SHELTER_CINEMATIC_SERIF_FONT}`;
  ctx.fillText(String(cut.label || "OPENING"), 56, 54);
  ctx.fillStyle = "rgba(245,248,251,0.82)";
  ctx.font = `700 15px ${SHELTER_CINEMATIC_SERIF_FONT}`;
  ctx.fillText("SILENT PASSAGE", 56, 82);

  if (cut.speaker) {
    ctx.fillStyle = theme.accent;
    ctx.font = `800 13px ${SHELTER_CINEMATIC_SERIF_FONT}`;
    ctx.fillText(String(cut.speaker), 92, 566);
  }

  drawCinematicSingleLine(ctx, typedLine, SCREEN_WIDTH / 2, 616, 960, {
    measureText: line,
    color: "#fffaf1",
    stroke: "rgba(0,0,0,0.86)",
    weight: 700,
    size: 25,
    minSize: 16,
    lineWidth: 4,
    shadowBlur: 14,
    shadowOffsetY: 3,
  });

  drawOpeningIntroProgress(ctx, theme, cuts, cutIndex, progress);

  ctx.textAlign = "left";
  ctx.font = `600 12px ${SHELTER_CINEMATIC_SERIF_FONT}`;
  ctx.fillStyle = "rgba(245,248,251,0.66)";
  ctx.strokeStyle = "rgba(0,0,0,0.72)";
  ctx.lineWidth = 3;
  ctx.strokeText("Z / Enter  넘기기     Esc  생략", 42, 696);
  ctx.fillText("Z / Enter  넘기기     Esc  생략", 42, 696);
  ctx.restore();
}

function drawShelterDreamEventV3(ctx, theme, state) {
  const dream = state.shelterDreamEvent;
  if (!dream) {
    return;
  }

  const x = 430;
  const y = 500;
  const width = 520;
  const height = 164;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 16,
    fill: "rgba(7, 12, 18, 0.68)",
    stroke: "rgba(231, 244, 126, 0.24)",
    innerLines: false,
  });

  ctx.textAlign = "left";
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 11px 'Segoe UI', sans-serif";
  ctx.fillText("잔몽", x + 22, y + 28);

  ctx.fillStyle = theme.textMain;
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.fillText(dream.title || "잔몽", x + 22, y + 54);

  const lines = Array.isArray(dream.lines) ? dream.lines : [];
  let cursorY = y + 78;
  lines.slice(0, 3).forEach((line) => {
    wrapText(
      ctx,
      line,
      x + 22,
      cursorY,
      width - 44,
      18,
      theme.textDim,
      "13px 'Segoe UI', sans-serif",
    );
    cursorY += 20;
  });

  if (dream.clue) {
    ctx.fillStyle = theme.accent;
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    wrapText(ctx, `단서: ${dream.clue}`, x + 22, y + height - 28, width - 44, 16, theme.accent, "12px 'Segoe UI', sans-serif");
  }
}

function drawShelterHubBackdrop(ctx, theme, state, data) {
  const image = getImageAsset(data.art?.shelterHubConcept?.src);
  if (image && image.complete && image.naturalWidth) {
    drawImageCover(ctx, image, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 1);
  } else {
    drawScenicBackdrop(ctx, theme, state.pulse * 0.9, 40);
  }

  const shade = ctx.createLinearGradient(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  shade.addColorStop(0, "rgba(4, 9, 14, 0.22)");
  shade.addColorStop(0.34, "rgba(8, 14, 18, 0.04)");
  shade.addColorStop(1, "rgba(4, 8, 12, 0.42)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const floor = ctx.createLinearGradient(0, 470, 0, SCREEN_HEIGHT);
  floor.addColorStop(0, "rgba(225, 244, 226, 0)");
  floor.addColorStop(0.52, "rgba(8, 20, 19, 0.18)");
  floor.addColorStop(1, "rgba(3, 8, 11, 0.62)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, 470, SCREEN_WIDTH, 250);

  ctx.strokeStyle = "rgba(231, 244, 126, 0.14)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(315, 526);
  ctx.lineTo(778, 494);
  ctx.lineTo(1072, 540);
  ctx.stroke();
}

function drawShelterMenuIcon(ctx, type, x, y, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (type === "parts") {
    ctx.beginPath();
    ctx.moveTo(x - 6, y + 6);
    ctx.lineTo(x + 6, y - 6);
    ctx.moveTo(x - 7, y - 4);
    ctx.lineTo(x - 3, y - 8);
    ctx.lineTo(x + 8, y + 3);
    ctx.lineTo(x + 4, y + 7);
    ctx.stroke();
  } else if (type === "drone") {
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.moveTo(x - 12, y);
    ctx.lineTo(x - 5, y);
    ctx.moveTo(x + 5, y);
    ctx.lineTo(x + 12, y);
    ctx.moveTo(x, y - 12);
    ctx.lineTo(x, y - 5);
    ctx.moveTo(x, y + 5);
    ctx.lineTo(x, y + 12);
    ctx.stroke();
  } else if (type === "photo") {
    ctx.strokeRect(x - 9, y - 6, 18, 13);
    ctx.beginPath();
    ctx.moveTo(x - 4, y - 8);
    ctx.lineTo(x + 4, y - 8);
    ctx.lineTo(x + 6, y - 6);
    ctx.moveTo(x - 5, y);
    ctx.arc(x, y, 4, Math.PI, Math.PI * 3);
    ctx.stroke();
  } else if (type === "log") {
    ctx.strokeRect(x - 7, y - 9, 14, 18);
    ctx.beginPath();
    ctx.moveTo(x - 3, y - 3);
    ctx.lineTo(x + 4, y - 3);
    ctx.moveTo(x - 3, y + 3);
    ctx.lineTo(x + 4, y + 3);
    ctx.stroke();
  } else if (type === "background") {
    ctx.strokeRect(x - 9, y - 8, 18, 16);
    ctx.beginPath();
    ctx.moveTo(x - 7, y + 5);
    ctx.lineTo(x - 2, y);
    ctx.lineTo(x + 2, y + 3);
    ctx.lineTo(x + 7, y - 3);
    ctx.stroke();
  } else if (type === "rest") {
    ctx.beginPath();
    ctx.moveTo(x - 9, y + 6);
    ctx.lineTo(x + 9, y + 6);
    ctx.moveTo(x - 8, y + 2);
    ctx.quadraticCurveTo(x - 2, y - 8, x + 6, y - 3);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(x - 8, y - 7);
    ctx.lineTo(x + 4, y - 7);
    ctx.lineTo(x + 4, y + 7);
    ctx.lineTo(x - 8, y + 7);
    ctx.moveTo(x + 2, y);
    ctx.lineTo(x + 12, y);
    ctx.moveTo(x + 8, y - 4);
    ctx.lineTo(x + 12, y);
    ctx.lineTo(x + 8, y + 4);
    ctx.stroke();
  }
  ctx.restore();
}

function drawShelterMenuV3(ctx, theme, options = {}) {
  const x = 30;
  const y = 40;
  const width = 238;
  const height = 318;
  const items = Array.isArray(options.items) && options.items.length
    ? options.items
    : SHELTER_HUB_MENU;
  const selectedIndex = clamp(Math.floor(options.selectedIndex ?? 0), 0, Math.max(0, items.length - 1));
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: "rgba(9, 18, 24, 0.58)",
    stroke: "rgba(222, 240, 239, 0.2)",
    innerLines: false,
    glow: true,
  });

  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(245,248,251,0.92)";
  ctx.font = "800 18px 'Segoe UI', sans-serif";
  ctx.fillText(options.title || "피난처", x + 20, y + 32);

  items.forEach((item, index) => {
    const rowY = y + 56 + index * 47;
    const active = typeof item.active === "boolean" ? item.active : index === selectedIndex;
    drawBeveledPanel(ctx, theme, x + 14, rowY, width - 28, 38, {
      cut: 4,
      fill: active ? "rgba(29, 52, 60, 0.76)" : "rgba(10, 20, 26, 0.44)",
      stroke: active ? "rgba(147, 234, 255, 0.38)" : "rgba(255,255,255,0.12)",
      innerLines: false,
      glow: false,
    });
    const color = active ? theme.accentSecondary : "rgba(228, 239, 235, 0.7)";
    drawShelterMenuIcon(ctx, item.icon, x + 36, rowY + 19, color);
    ctx.fillStyle = active ? theme.textMain : theme.textDim;
    ctx.font = "700 14px 'Segoe UI', sans-serif";
    ctx.fillText(item.label, x + 58, rowY + 24);
  });
}

function drawShelterSmallGauge(ctx, theme, label, value, x, y, width) {
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(x, y + 18, width, 7);
  ctx.fillStyle = theme.accentSecondary;
  ctx.fillRect(x, y + 18, width * clamp(value, 0, 1), 7);
  ctx.fillStyle = theme.textDim;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText(label, x, y + 10);
}

function drawShelterPartPanelV3(ctx, theme, state, options = {}) {
  const partInventory = Array.isArray(state.meta?.partInventory) ? state.meta.partInventory : [];
  const attachedParts = Array.isArray(state.meta?.attachedParts) ? state.meta.attachedParts : [];
  const attachedRightArm = attachedParts.find((part) => part.slot === "rightArm") || null;
  const drift = attachedParts.reduce((total, part) => total + Math.max(0, Number(part.memoryResidue ?? part.corruption ?? 0)), 0);
  const stability = Math.max(0, 100 - drift);
  const x = 30;
  const y = 378;
  const width = 382;
  const height = 244;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: "rgba(7, 13, 18, 0.66)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
    glow: true,
  });

  const rest = options.rest || null;
  if (rest?.active) {
    const restMenuItems = getShelterRestMenuItems();
    const selectedIndex = clamp(Math.floor(rest.menuIndex || 0), 0, restMenuItems.length - 1);
    const selectedItem = restMenuItems[selectedIndex] || restMenuItems[0];
    const run = state.run || {};
    ctx.textAlign = "left";
    ctx.fillStyle = theme.accentSecondary;
    ctx.font = "800 11px 'Segoe UI', sans-serif";
    ctx.fillText("REFUGE HUB", x + 22, y + 28);
    ctx.fillStyle = theme.textMain;
    ctx.font = "900 20px 'Segoe UI', sans-serif";
    ctx.fillText("피난처 휴식", x + 22, y + 56);

    ctx.fillStyle = theme.textDim;
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    ctx.fillText(`DAY ${Math.max(1, Math.floor(run.day || 1))}`, x + 22, y + 88);
    ctx.fillText("회복 완료", x + 204, y + 88);
    drawShelterSmallGauge(ctx, theme, "체력/정신력 회복", 1, x + 22, y + 106, 154);
    drawShelterSmallGauge(ctx, theme, "배터리/탄약 보충", 1, x + 204, y + 106, 136);

    ctx.fillStyle = theme.textMain;
    ctx.font = "900 15px 'Segoe UI', sans-serif";
    ctx.fillText(selectedItem.label, x + 22, y + 168);
    wrapText(ctx, selectedItem.detail || "", x + 22, y + 194, width - 44, 18, theme.textDim, "13px 'Segoe UI', sans-serif");

    ctx.fillStyle = theme.accent;
    ctx.font = "800 12px 'Segoe UI', sans-serif";
    ctx.fillText("W/S 메뉴   Z 선택   C: 밖으로", x + 22, y + 232);
    return;
  }

  ctx.textAlign = "left";
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 11px 'Segoe UI', sans-serif";
  ctx.fillText("REPAIR BAY", x + 22, y + 28);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 20px 'Segoe UI', sans-serif";
  ctx.fillText("파츠 접합", x + 22, y + 56);

  ctx.fillStyle = theme.textDim;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText("회수 파츠", x + 22, y + 88);
  if (partInventory.length) {
    partInventory.slice(0, 3).forEach((part, index) => {
      const rowY = y + 114 + index * 28;
      ctx.fillStyle = index === 0 ? theme.textMain : theme.textDim;
      ctx.font = "700 13px 'Segoe UI', sans-serif";
      ctx.fillText(part.name || "이름 미확인", x + 22, rowY);
      ctx.fillStyle = theme.textMute;
      ctx.font = "12px 'Segoe UI', sans-serif";
      ctx.fillText(`기억 잔류 ${Math.max(0, Number(part.memoryResidue ?? part.corruption ?? 0))}`, x + 244, rowY);
    });
  } else {
    wrapText(ctx, "탐험에서 팔 파츠를 회수하세요", x + 22, y + 112, width - 44, 18, theme.textDim, "13px 'Segoe UI', sans-serif");
  }

  ctx.fillStyle = theme.textDim;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText("오른팔 슬롯", x + 22, y + 180);
  ctx.fillStyle = attachedRightArm ? theme.textMain : theme.textDim;
  ctx.font = "800 14px 'Segoe UI', sans-serif";
  ctx.fillText(attachedRightArm ? attachedRightArm.name || "이름 미확인" : "기본 프레임", x + 114, y + 180);

  drawShelterSmallGauge(ctx, theme, `자아 안정도 ${stability}`, stability / 100, x + 22, y + 198, 154);
  drawShelterSmallGauge(ctx, theme, `기억 잔류 ${drift}`, drift / 40, x + 204, y + 198, 136);

  ctx.fillStyle = theme.accent;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(options.actionText || "Q: 장착   R: 휴식/잔몽   C: 출격", x + 22, y + 232);
}

function drawShelterWorkbenchHudV3(ctx, theme, options = {}) {
  drawBeveledPanel(ctx, theme, 430, 390, 334, 82, {
    cut: 10,
    fill: "rgba(7, 14, 18, 0.42)",
    stroke: "rgba(147, 234, 255, 0.18)",
    innerLines: false,
    glow: false,
  });
  ctx.textAlign = "left";
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText("피난처 허브", 452, 418);
  ctx.fillStyle = theme.textMain;
  ctx.font = "800 15px 'Segoe UI', sans-serif";
  ctx.fillText(options.rest?.active ? "탐사 중간 휴식 지점" : "무너진 고층 중간층 수리대", 452, 442);
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText("하얀 안개와 식생이 들어오는 임시 거점", 452, 462);
}

function summarizeMetaSecuredLoot(meta) {
  const items = Array.isArray(meta?.securedLoot) ? meta.securedLoot : [];
  return items.reduce((summary, item) => {
    const value = Math.max(0, Number(item?.value ?? 0));
    const rarity = item?.rarity || "common";
    summary.count += 1;
    summary.value += value;
    summary.rarityCounts[rarity] = (summary.rarityCounts[rarity] || 0) + 1;
    if (item?.name) {
      summary.notable.push(item);
    }
    return summary;
  }, { count: 0, value: 0, rarityCounts: {}, notable: [] });
}

function drawShelterSecuredLootPanel(ctx, theme, state) {
  const summary = summarizeMetaSecuredLoot(state.meta);
  const x = 430;
  const y = 486;
  const width = 334;
  const height = 118;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: "rgba(7, 14, 18, 0.5)",
    stroke: "rgba(231, 244, 126, 0.18)",
    innerLines: false,
  });

  ctx.textAlign = "left";
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText("SECURED LOOT", x + 22, y + 26);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(`회수품 ${summary.count}개`, x + 22, y + 54);
  ctx.fillStyle = theme.textDim;
  ctx.font = "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(`총 가치 ${Math.round(summary.value)}`, x + 22, y + 78);
  const latest = summary.notable.slice(-1)[0];
  ctx.fillStyle = latest ? theme.textMain : theme.textMute;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(latest ? `최근 확보: ${latest.name}` : "탈출에 성공하면 회수품이 이곳에 보관됩니다.", x + 22, y + 100);
}

function drawShelterUpgradePanel(ctx, theme, state) {
  const x = 790;
  const y = 390;
  const width = 386;
  const height = 214;
  const selectedIndex = clamp(Math.floor(state.shelterMenu?.upgradeIndex || 0), 0, Math.max(0, SHELTER_UPGRADES.length - 1));
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: "rgba(7, 14, 18, 0.54)",
    stroke: "rgba(147, 234, 255, 0.2)",
    innerLines: false,
    glow: false,
  });

  ctx.textAlign = "left";
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText("REFUGE UPGRADES", x + 22, y + 28);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 17px 'Segoe UI', sans-serif";
  ctx.fillText(`보유 자재 ${Math.max(0, Math.round(state.meta?.bankedMaterials || 0))}`, x + 22, y + 54);

  SHELTER_UPGRADES.forEach((upgrade, index) => {
    const rowY = y + 76 + index * 42;
    const level = getShelterUpgradeLevel(state.meta, upgrade.id);
    const cost = getShelterUpgradeCost(upgrade, level);
    const active = index === selectedIndex;
    drawBeveledPanel(ctx, theme, x + 18, rowY, width - 36, 34, {
      cut: 4,
      fill: active ? "rgba(29, 52, 60, 0.74)" : "rgba(9, 18, 24, 0.38)",
      stroke: active ? "rgba(147, 234, 255, 0.38)" : "rgba(255,255,255,0.1)",
      innerLines: false,
    });
    ctx.fillStyle = active ? theme.textMain : theme.textDim;
    ctx.font = "800 13px 'Segoe UI', sans-serif";
    ctx.fillText(`${upgrade.label} Lv.${level}/${upgrade.maxLevel}`, x + 32, rowY + 22);
    ctx.fillStyle = cost === null ? theme.textMute : theme.accent;
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    ctx.fillText(cost === null ? "MAX" : `자재 ${cost}`, x + width - 96, rowY + 22);
  });

  const selected = SHELTER_UPGRADES[selectedIndex] || SHELTER_UPGRADES[0];
  ctx.fillStyle = theme.textDim;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText(selected?.description || "", x + 22, y + height - 34);
  ctx.fillStyle = theme.accent;
  ctx.font = "800 11px 'Segoe UI', sans-serif";
  ctx.fillText("A/D 선택 · C/F 구매 · W/S 메뉴", x + 22, y + height - 14);
}

function drawShelterSceneV3(ctx, state, data, options = {}) {
  const theme = getUiTheme(data);
  preloadShelterEmotionPortraits(data);
  const rest = options.rest || null;
  const inRunRest = Boolean(rest?.active);
  drawShelterHubBackdrop(ctx, theme, state, data);
  drawShelterMenuV3(ctx, theme, {
    items: inRunRest ? getShelterRestMenuItems() : getShelterHomeMenuItems(),
    selectedIndex: inRunRest ? rest.menuIndex : (state.shelter?.menuIndex ?? 0),
  });
  drawShelterWorkbenchHudV3(ctx, theme, { rest });
  if (!inRunRest) {
    drawShelterSecuredLootPanel(ctx, theme, state);
    drawShelterUpgradePanel(ctx, theme, state);
  }
  drawShelterPartPanelV3(ctx, theme, state, {
    rest,
    actionText: inRunRest ? "W/S 메뉴   Z 선택   C: 밖으로" : undefined,
  });
  drawShelterDreamEventV3(ctx, theme, state);
}

function getShelterBackgroundSrc(data, backgroundId = "shelter-hub") {
  if (backgroundId === "shelter-hub") {
    return data.art?.shelterHubConcept?.src;
  }
  return data.art?.shelterHubConcept?.src;
}

function getShelterPhotoScenes(data) {
  return Array.isArray(data.shelter?.photoScenes)
    ? data.shelter.photoScenes.filter((scene) => scene && typeof scene === "object")
    : [];
}

function normalizeShelterPhotoDay(day) {
  return Math.max(1, Math.floor(Number(day) || 1));
}

function getShelterPhotoSceneForDay(data, day) {
  const scenes = getShelterPhotoScenes(data);
  if (!scenes.length) {
    return null;
  }
  const normalizedDay = normalizeShelterPhotoDay(day);
  const exact = scenes.find((scene) => normalizeShelterPhotoDay(scene.day) === normalizedDay);
  return exact || scenes[(normalizedDay - 1) % scenes.length] || null;
}

function getShelterPhotoSceneSrc(data, scene) {
  if (!scene) {
    return "";
  }
  const assetSrc = scene.assetKey ? data.art?.[scene.assetKey]?.src : "";
  return assetSrc || scene.src || "";
}

function getShelterPhotoCaptureSrc(data, day) {
  return getShelterPhotoSceneSrc(data, getShelterPhotoSceneForDay(data, day))
    || getShelterBackgroundSrc(data, data.shelter?.backgroundId || "shelter-hub");
}

function preloadShelterPhotoSceneAssets(data) {
  getShelterPhotoScenes(data).forEach((scene) => {
    const src = getShelterPhotoSceneSrc(data, scene);
    if (src) {
      getImageAsset(src);
    }
  });
}

function drawShelterRestBackground(ctx, state, data, theme, alpha = 1) {
  const image = getImageAsset(getShelterBackgroundSrc(data));
  if (image && image.complete && image.naturalWidth) {
    drawImageCover(ctx, image, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, alpha);
  } else {
    drawScenicBackdrop(ctx, theme, state.pulse * 0.75, 80);
  }
  const shade = ctx.createLinearGradient(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  shade.addColorStop(0, "rgba(2, 7, 10, 0.16)");
  shade.addColorStop(0.52, "rgba(4, 12, 16, 0.05)");
  shade.addColorStop(1, "rgba(2, 6, 10, 0.56)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
}

function drawShelterArrivalOverlay(ctx, state, data, theme, rest) {
  drawShelterRestBackground(ctx, state, data, theme, 1);
  const progress = clamp((rest.timer || 0) / Math.max(0.1, data.shelter?.arrivalCutsceneSeconds || 2.4), 0, 1);
  const door = progress * SCREEN_WIDTH * 0.5;
  ctx.fillStyle = "rgba(3, 8, 12, 0.88)";
  ctx.fillRect(0, 0, door, SCREEN_HEIGHT);
  ctx.fillRect(SCREEN_WIDTH - door, 0, door, SCREEN_HEIGHT);
  ctx.strokeStyle = "rgba(231,244,126,0.4)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(door, 0);
  ctx.lineTo(door, SCREEN_HEIGHT);
  ctx.moveTo(SCREEN_WIDTH - door, 0);
  ctx.lineTo(SCREEN_WIDTH - door, SCREEN_HEIGHT);
  ctx.stroke();

  const fade = progress < 0.18 ? 1 - progress / 0.18 : progress > 0.82 ? (progress - 0.82) / 0.18 : 0;
  ctx.fillStyle = `rgba(245,248,251,${0.28 * clamp(fade, 0, 1)})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(245,248,251,0.96)";
  ctx.font = "900 54px 'Segoe UI', sans-serif";
  ctx.fillText(`DAY ${Math.max(1, Math.floor(state.run?.day || 1))}`, SCREEN_WIDTH * 0.5, 330);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 14px 'Segoe UI', sans-serif";
  ctx.fillText("피난처 폐쇄", SCREEN_WIDTH * 0.5, 368);
  ctx.textAlign = "left";
}

function drawShelterRestHeader(ctx, theme, state, title) {
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(3, 8, 12, 0.42)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, 82);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 12px 'Segoe UI', sans-serif";
  ctx.fillText(`DAY ${Math.max(1, Math.floor(state.run?.day || 1))}`, 42, 32);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 24px 'Segoe UI', sans-serif";
  ctx.fillText(title, 42, 62);
}

function drawShelterRestMenuOverlay(ctx, state, data, theme, rest) {
  drawShelterRestBackground(ctx, state, data, theme, 1);
  drawShelterRestHeader(ctx, theme, state, "피난처 휴식");

  const panelX = 58;
  const panelY = 132;
  const panelW = 332;
  const panelH = 364;
  drawBeveledPanel(ctx, theme, panelX, panelY, panelW, panelH, {
    cut: 12,
    fill: "rgba(5, 12, 16, 0.66)",
    stroke: "rgba(255,255,255,0.18)",
    glow: true,
    innerLines: false,
  });
  ctx.fillStyle = theme.textDim;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText("REST OPTIONS", panelX + 24, panelY + 34);
  [
    { id: "talk", label: "대화", icon: "log", detail: "쉘터의 상대와 짧게 이야기를 나눈다." },
    ...SHELTER_REST_MENU,
  ].forEach((item, index) => {
    const y = panelY + 62 + index * 48;
    const selected = index === Math.floor(rest.menuIndex || 0);
    drawBeveledPanel(ctx, theme, panelX + 20, y, panelW - 40, 40, {
      cut: 8,
      fill: selected ? "rgba(29, 52, 60, 0.82)" : "rgba(7, 15, 20, 0.44)",
      stroke: selected ? "rgba(147,234,255,0.45)" : "rgba(255,255,255,0.12)",
      innerLines: false,
    });
    ctx.fillStyle = selected ? theme.textMain : theme.textDim;
    ctx.font = "900 16px 'Segoe UI', sans-serif";
    ctx.fillText(item.label, panelX + 44, y + 26);
  });
  ctx.fillStyle = theme.accent;
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText("Z 선택    C 밖으로", panelX + 24, panelY + panelH - 26);
}

function drawShelterMemorialTopButton(ctx, theme, label, x, y, width, active = false) {
  ctx.save();
  drawBeveledPanel(ctx, theme, x, y, width, 38, {
    cut: 10,
    fill: active ? "rgba(224, 232, 165, 0.18)" : "rgba(5, 12, 17, 0.42)",
    stroke: active ? "rgba(231,244,126,0.46)" : "rgba(245,248,251,0.16)",
    innerLines: false,
    glow: false,
  });
  ctx.textAlign = "center";
  ctx.fillStyle = active ? theme.textMain : "rgba(245,248,251,0.78)";
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText(label, x + width / 2, y + 24);
  ctx.restore();
}

function drawShelterMemorialChoice(ctx, theme, choice, x, y, width, selected) {
  const height = 34;
  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 10,
    fill: selected ? "rgba(18, 44, 54, 0.66)" : "rgba(5, 12, 17, 0.32)",
    stroke: selected ? "rgba(147,234,255,0.68)" : "rgba(245,248,251,0.13)",
    innerLines: false,
    glow: selected,
  });
  ctx.fillStyle = selected ? theme.textMain : "rgba(235,242,244,0.76)";
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.textAlign = "left";
  const maxTextWidth = Math.max(24, width - 30);
  let label = choice?.label || "";
  if (ctx.measureText(label).width > maxTextWidth) {
    while (label.length > 1 && ctx.measureText(`${label}...`).width > maxTextWidth) {
      label = label.slice(0, -1);
    }
    label = `${label}...`;
  }
  ctx.fillText(label, x + 15, y + 22);
}

const SHELTER_EMOTION_ASSETS = {
  neutral: "shelterEmotionNeutral",
  anxious: "shelterEmotionAnxious",
  warm: "shelterEmotionWarm",
  tired: "shelterEmotionTired",
  hurt: "shelterEmotionHurt",
  angry: "shelterEmotionAngry",
};

const SHELTER_MEMORIAL_ASSETS = {
  neutral: "shelterMemorialNeutral",
  anxious: "shelterMemorialAnxious",
  warm: "shelterMemorialWarm",
  tired: "shelterMemorialTired",
  hurt: "shelterMemorialHurt",
  angry: "shelterMemorialAngry",
};

const SHELTER_HOME_EMOTION_ART_ASSETS = {
  neutral: "shelterHomeNeutralCg",
  anxious: "shelterHomeAnxiousCg",
  warm: "shelterHomeWarmCg",
  tired: "shelterHomeTiredCg",
  hurt: "shelterHomeHurtCg",
  angry: "shelterHomeAngryCg",
};

function getShelterCinematicVisualState(state, assetKey) {
  const pulse = Number.isFinite(state?.pulse) ? state.pulse : 0;
  let visual = shelterCinematicVisualStates.get(state);
  if (!visual) {
    visual = {
      assetKey,
      previousAssetKey: "",
      changedAt: pulse,
    };
    shelterCinematicVisualStates.set(state, visual);
    return visual;
  }
  if (visual.assetKey !== assetKey) {
    visual.previousAssetKey = visual.assetKey || "";
    visual.assetKey = assetKey;
    visual.changedAt = pulse;
  }
  return visual;
}

function getShelterArtImage(data, assetKey) {
  const key = typeof assetKey === "string" ? assetKey.trim() : "";
  return key ? getImageAsset(data.art?.[key]?.src) : null;
}

function drawShelterCinematicReadability(ctx) {
  const leftReadability = ctx.createLinearGradient(0, 0, SCREEN_WIDTH * 0.52, 0);
  leftReadability.addColorStop(0, "rgba(2,7,10,0.5)");
  leftReadability.addColorStop(0.7, "rgba(2,7,10,0.14)");
  leftReadability.addColorStop(1, "rgba(2,7,10,0)");
  ctx.fillStyle = leftReadability;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  const bottomReadability = ctx.createLinearGradient(0, SCREEN_HEIGHT * 0.56, 0, SCREEN_HEIGHT);
  bottomReadability.addColorStop(0, "rgba(2,7,10,0)");
  bottomReadability.addColorStop(0.58, "rgba(2,7,10,0.42)");
  bottomReadability.addColorStop(1, "rgba(2,7,10,0.76)");
  ctx.fillStyle = bottomReadability;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
}

function drawShelterCinematicCg(ctx, state, data, theme, talk, assetKey, image, emotion) {
  const reaction = getShelterMemorialReaction(talk, state, emotion);
  const motion = getShelterMemorialMotion(state, reaction);
  const visual = getShelterCinematicVisualState(state, assetKey);
  const age = Math.max(0, (Number.isFinite(state?.pulse) ? state.pulse : 0) - visual.changedAt);
  const fade = clamp(age / SHELTER_CG_CROSSFADE_SECONDS, 0, 1);
  const previousImage = fade < 1 ? getShelterArtImage(data, visual.previousAssetKey) : null;
  const hasCurrent = Boolean(image && image.complete && image.naturalWidth);
  const hasPrevious = Boolean(previousImage && previousImage.complete && previousImage.naturalWidth);

  if (!hasCurrent && !hasPrevious) {
    drawShelterRestBackground(ctx, state, data, theme, 1);
    return false;
  }

  ctx.save();
  if (motion.filter && motion.filter !== "none") {
    ctx.filter = motion.filter;
  }
  if (hasPrevious && fade < 1) {
    drawImageCoverPan(
      ctx,
      previousImage,
      -4 + motion.shakeX,
      -4 + motion.shakeY,
      SCREEN_WIDTH + 8,
      SCREEN_HEIGHT + 8,
      motion.panX,
      motion.panY,
      motion.zoom,
      1 - fade,
    );
  }
  if (hasCurrent) {
    drawImageCoverPan(
      ctx,
      image,
      -4 + motion.shakeX,
      -4 + motion.shakeY,
      SCREEN_WIDTH + 8,
      SCREEN_HEIGHT + 8,
      motion.panX,
      motion.panY,
      motion.zoom,
      hasPrevious ? fade : 1,
    );
  }
  ctx.filter = "none";
  drawShelterCinematicReadability(ctx);
  drawShelterCinematicReactionEffects(ctx, state, talk, reaction);
  ctx.restore();
  return true;
}

const SHELTER_MEMORIAL_REACTION_PRESETS = {
  neutral: {
    panX: 0,
    panY: 0,
    zoom: 1.014,
    shake: 0,
    color: [147, 234, 255],
    filter: "saturate(1.02) brightness(1.01)",
  },
  anxious: {
    panX: 0.06,
    panY: -0.03,
    zoom: 1.035,
    shake: 3.2,
    color: [132, 218, 255],
    filter: "saturate(0.92) contrast(1.06) brightness(0.96)",
  },
  warm: {
    panX: 0.035,
    panY: -0.015,
    zoom: 1.028,
    shake: 0,
    color: [255, 221, 156],
    filter: "saturate(1.08) brightness(1.05)",
  },
  tired: {
    panX: 0.018,
    panY: 0.045,
    zoom: 1.018,
    shake: 0.4,
    color: [170, 190, 220],
    filter: "saturate(0.78) contrast(0.98) brightness(0.92)",
  },
  hurt: {
    panX: 0.048,
    panY: 0.018,
    zoom: 1.034,
    shake: 1.8,
    color: [255, 124, 134],
    filter: "saturate(0.92) contrast(1.08) brightness(0.96)",
  },
  angry: {
    panX: 0.08,
    panY: -0.015,
    zoom: 1.04,
    shake: 2.2,
    color: [255, 86, 96],
    filter: "saturate(1.12) contrast(1.12) brightness(0.98)",
  },
};

function getShelterMemorialReaction(talk, state, emotion) {
  const pulse = state.pulse || 0;
  const reaction = talk?.reaction && typeof talk.reaction === "object" ? talk.reaction : null;
  const startedAt = Number.isFinite(reaction?.startedAt) ? reaction.startedAt : -999;
  const age = Math.max(0, pulse - startedAt);
  const fresh = reaction?.emotion === emotion && age < 3.2;
  const burst = fresh ? clamp(1 - age / 3.2, 0, 1) : 0;
  const held = talk?.lastChoice ? 0.34 : 0;
  const intensity = Math.max(held, burst);
  return {
    emotion,
    age,
    burst,
    fresh,
    intensity,
    preset: SHELTER_MEMORIAL_REACTION_PRESETS[emotion] || SHELTER_MEMORIAL_REACTION_PRESETS.neutral,
  };
}

function getShelterMemorialMotion(state, reaction) {
  const pulse = state.pulse || 0;
  const preset = reaction.preset;
  const idlePanX = Math.sin(pulse * 0.18) * 0.018;
  const idlePanY = Math.cos(pulse * 0.22) * 0.012;
  const breathe = Math.sin(pulse * 0.85) * 0.003;
  const hit = reaction.burst * (0.45 + Math.sin(reaction.age * 8) * 0.18);
  const shake = preset.shake * reaction.burst;
  return {
    panX: idlePanX + preset.panX * reaction.intensity + Math.sin(pulse * 39) * shake * 0.0018,
    panY: idlePanY + preset.panY * reaction.intensity + Math.cos(pulse * 43) * shake * 0.0014,
    zoom: preset.zoom + breathe + hit * 0.01,
    shakeX: Math.sin(pulse * 48 + reaction.age * 11) * shake,
    shakeY: Math.cos(pulse * 51 + reaction.age * 9) * shake * 0.55,
    filter: reaction.intensity > 0.05 ? preset.filter : "none",
  };
}

function rgbaFromArray(rgb, alpha) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
}

function drawShelterMemorialDronePulse(ctx, reaction, state, x = 1025, y = 286) {
  const pulse = state.pulse || 0;
  const [r, g, b] = reaction.preset.color;
  const active = reaction.intensity;
  const ring = 18 + Math.sin(pulse * 4.8) * 2 + reaction.burst * 13;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.3 + active * 0.42;
  const glow = ctx.createRadialGradient(x, y, 6, x, y, 104 + reaction.burst * 46);
  glow.addColorStop(0, `rgba(${r},${g},${b},0.34)`);
  glow.addColorStop(0.42, `rgba(${r},${g},${b},0.12)`);
  glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(x - 150, y - 150, 300, 300);
  ctx.lineWidth = 2;
  ctx.strokeStyle = `rgba(${r},${g},${b},${0.46 + reaction.burst * 0.28})`;
  ctx.beginPath();
  ctx.arc(x, y, ring, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.strokeStyle = `rgba(${r},${g},${b},${0.18 + reaction.burst * 0.18})`;
  ctx.beginPath();
  ctx.arc(x, y, ring + 17 + reaction.burst * 8, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawShelterMemorialReactionEffects(ctx, state, theme, talk, reaction) {
  const intensity = reaction.intensity;
  if (intensity <= 0.03) {
    drawShelterMemorialDronePulse(ctx, reaction, state);
    return;
  }

  const [r, g, b] = reaction.preset.color;
  const pulse = state.pulse || 0;
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.2 + intensity * 0.42;
  const faceGlow = ctx.createRadialGradient(804, 254, 20, 804, 254, 218);
  faceGlow.addColorStop(0, `rgba(${r},${g},${b},0.22)`);
  faceGlow.addColorStop(0.52, `rgba(${r},${g},${b},0.08)`);
  faceGlow.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = faceGlow;
  ctx.fillRect(560, 76, 500, 390);
  ctx.restore();

  drawShelterMemorialDronePulse(ctx, reaction, state);

  ctx.save();
  if (reaction.emotion === "warm") {
    ctx.globalCompositeOperation = "screen";
    const warmGlow = ctx.createLinearGradient(520, 120, 930, 490);
    warmGlow.addColorStop(0, `rgba(255,225,156,${0.06 + intensity * 0.12})`);
    warmGlow.addColorStop(1, "rgba(255,225,156,0)");
    ctx.fillStyle = warmGlow;
    ctx.fillRect(420, 70, 620, 520);
    for (let i = 0; i < 5; i += 1) {
      const dotX = 642 + i * 44 + Math.sin(pulse * 0.9 + i) * 7;
      const dotY = 430 + Math.cos(pulse * 0.7 + i) * 9;
      ctx.fillStyle = `rgba(255,226,170,${0.12 + intensity * 0.16})`;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 2.5 + intensity * 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (reaction.emotion === "anxious") {
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(132,218,255,${0.12 + intensity * 0.18})`;
    ctx.lineWidth = 1;
    for (let i = 0; i < 7; i += 1) {
      const y = 150 + i * 34 + Math.sin(pulse * 5 + i) * 4;
      ctx.beginPath();
      ctx.moveTo(690, y);
      ctx.lineTo(1115, y + 26);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgba(6, 20, 34,${0.1 + intensity * 0.2})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (reaction.emotion === "hurt") {
    ctx.globalCompositeOperation = "screen";
    const damageGlow = ctx.createRadialGradient(742, 420, 24, 742, 420, 170);
    damageGlow.addColorStop(0, `rgba(255,96,108,${0.2 + intensity * 0.18})`);
    damageGlow.addColorStop(0.58, `rgba(255,96,108,${0.08 + intensity * 0.08})`);
    damageGlow.addColorStop(1, "rgba(255,96,108,0)");
    ctx.fillStyle = damageGlow;
    ctx.fillRect(560, 250, 420, 300);
    ctx.strokeStyle = `rgba(255,136,146,${0.22 + intensity * 0.2})`;
    for (let i = 0; i < 4; i += 1) {
      const y = 346 + i * 28 + Math.sin(pulse * 7 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(628, y);
      ctx.lineTo(874, y - 16);
      ctx.stroke();
    }
  } else if (reaction.emotion === "angry") {
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(255,84,92,${0.16 + intensity * 0.22})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(944, 122);
    ctx.lineTo(1136, 122);
    ctx.lineTo(1192, 178);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(664, 520);
    ctx.lineTo(536, 520);
    ctx.lineTo(502, 486);
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgba(46, 4, 8,${0.08 + intensity * 0.14})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (reaction.emotion === "tired") {
    ctx.globalCompositeOperation = "source-over";
    const tiredShade = ctx.createLinearGradient(0, 0, 0, SCREEN_HEIGHT);
    tiredShade.addColorStop(0, `rgba(10, 18, 31,${0.08 + intensity * 0.12})`);
    tiredShade.addColorStop(1, `rgba(2, 7, 10,${0.1 + intensity * 0.18})`);
    ctx.fillStyle = tiredShade;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  }
  ctx.restore();
}

function drawShelterCinematicReactionEffects(ctx, state, talk, reaction) {
  const intensity = reaction.intensity;
  if (intensity <= 0.03) {
    return;
  }
  const [r, g, b] = reaction.preset.color;
  const pulse = state.pulse || 0;
  ctx.save();
  if (reaction.emotion === "warm") {
    ctx.globalCompositeOperation = "screen";
    const faceGlow = ctx.createRadialGradient(874, 182, 16, 874, 182, 240);
    faceGlow.addColorStop(0, `rgba(255,226,170,${0.05 + intensity * 0.08})`);
    faceGlow.addColorStop(0.45, `rgba(255,226,170,${0.025 + intensity * 0.035})`);
    faceGlow.addColorStop(1, "rgba(255,226,170,0)");
    ctx.fillStyle = faceGlow;
    ctx.fillRect(610, 0, 470, 380);
    for (let i = 0; i < 4; i += 1) {
      const dotX = 612 + i * 58 + Math.sin(pulse * 0.8 + i) * 6;
      const dotY = 436 + Math.cos(pulse * 0.65 + i) * 7;
      ctx.fillStyle = `rgba(255,226,170,${0.045 + intensity * 0.06})`;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 1.8 + intensity, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (reaction.emotion === "anxious") {
    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(132,218,255,${0.045 + intensity * 0.065})`;
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) {
      const y = 178 + i * 44 + Math.sin(pulse * 4.2 + i) * 3;
      ctx.beginPath();
      ctx.moveTo(742, y);
      ctx.lineTo(1054, y + 20);
      ctx.stroke();
    }
  } else if (reaction.emotion === "tired") {
    ctx.globalCompositeOperation = "source-over";
    const tiredShade = ctx.createLinearGradient(0, 0, 0, SCREEN_HEIGHT);
    tiredShade.addColorStop(0, `rgba(10,18,31,${0.025 + intensity * 0.045})`);
    tiredShade.addColorStop(1, `rgba(2,7,10,${0.04 + intensity * 0.06})`);
    ctx.fillStyle = tiredShade;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  } else if (reaction.emotion === "hurt" || reaction.emotion === "angry") {
    ctx.globalCompositeOperation = "screen";
    const alertGlow = ctx.createRadialGradient(906, 380, 30, 906, 380, 250);
    alertGlow.addColorStop(0, `rgba(${r},${g},${b},${0.045 + intensity * 0.08})`);
    alertGlow.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = alertGlow;
    ctx.fillRect(630, 110, 560, 500);
  }
  ctx.restore();
}

function preloadShelterEmotionPortraits(data, talk = null) {
  const eventArtAssetKey = typeof talk?.eventArtAssetKey === "string" ? talk.eventArtAssetKey.trim() : "";
  const eventArtAssetKeys = new Set();
  if (Array.isArray(data?.shelter?.events)) {
    data.shelter.events.forEach((event) => {
      if (!event || typeof event !== "object") {
        return;
      }
      const transition = event.transition && typeof event.transition === "object" ? event.transition : {};
      [
        event.backgroundAssetKey,
        event.artAssetKey,
        event.transitionAssetKey,
        transition.backgroundAssetKey,
        transition.artAssetKey,
      ].forEach((assetKey) => {
        if (typeof assetKey === "string" && assetKey.trim()) {
          eventArtAssetKeys.add(assetKey.trim());
        }
      });
      if (!Array.isArray(event.nodes)) {
        return;
      }
      event.nodes.forEach((node) => {
        if (!node || typeof node !== "object") {
          return;
        }
        [node.backgroundAssetKey, node.artAssetKey].forEach((assetKey) => {
          if (typeof assetKey === "string" && assetKey.trim()) {
            eventArtAssetKeys.add(assetKey.trim());
          }
        });
        if (!Array.isArray(node.choices)) {
          return;
        }
        node.choices.forEach((choice) => {
          if (!choice || typeof choice !== "object") {
            return;
          }
          [choice.backgroundAssetKey, choice.artAssetKey].forEach((assetKey) => {
            if (typeof assetKey === "string" && assetKey.trim()) {
              eventArtAssetKeys.add(assetKey.trim());
            }
          });
        });
      });
    });
  }
  [
    ...Object.values(SHELTER_EMOTION_ASSETS),
    ...Object.values(SHELTER_MEMORIAL_ASSETS),
    ...Object.values(SHELTER_HOME_EMOTION_ART_ASSETS),
    ...eventArtAssetKeys,
    eventArtAssetKey,
  ].filter(Boolean).forEach((assetKey) => {
    getImageAsset(data.art?.[assetKey]?.src);
  });
}

function getShelterTalkEmotion(talk) {
  const emotion = typeof talk?.emotion === "string" ? talk.emotion : "";
  if (SHELTER_EMOTION_ASSETS[emotion]) {
    return emotion;
  }
  const line = `${talk?.lastChoice?.label || ""} ${talk?.line || ""}`;
  if (/무서|두려|불안|가지 마|곁에|버려|혼자|신호가 흐려|이어지지/.test(line)) {
    return "anxious";
  }
  if (/아버지|기억|이름|병기|사람이었|왜 계속|모르겠/.test(line)) {
    return "tired";
  }
  if (/괜찮|고마|믿|옆에|따뜻|쉬|좋아/.test(line)) {
    return "warm";
  }
  if (/망가|아파|상처|피|파손|고장|죽|닳/.test(line)) {
    return "hurt";
  }
  if (/도망치지|선택|지킬|명령|위험|전투|원인|가야/.test(line)) {
    return "angry";
  }
  return "neutral";
}

function drawShelterEmotionPortrait(ctx, state, data, theme, talk) {
  const emotion = getShelterTalkEmotion(talk);
  const eventArtAssetKey = typeof talk?.eventArtAssetKey === "string" ? talk.eventArtAssetKey.trim() : "";
  const eventImage = getShelterArtImage(data, eventArtAssetKey);
  if (eventArtAssetKey) {
    drawShelterCinematicCg(ctx, state, data, theme, talk, eventArtAssetKey, eventImage, emotion);
    return;
  }
  const memorialKey = SHELTER_MEMORIAL_ASSETS[emotion] || SHELTER_MEMORIAL_ASSETS.neutral;
  const memorialImage = getImageAsset(data.art?.[memorialKey]?.src);
  if (memorialImage && memorialImage.complete && memorialImage.naturalWidth) {
    ctx.save();
    const pulse = state.pulse || 0;
    const panX = Math.sin(pulse * 0.18) * 0.018;
    const panY = Math.cos(pulse * 0.22) * 0.012;
    const zoom = 1.012 + Math.sin(pulse * 0.85) * 0.003;
    drawImageCoverPan(
      ctx,
      memorialImage,
      -4,
      -4,
      SCREEN_WIDTH + 8,
      SCREEN_HEIGHT + 8,
      panX,
      panY,
      zoom,
      1,
    );
    const leftReadability = ctx.createLinearGradient(0, 0, SCREEN_WIDTH * 0.5, 0);
    leftReadability.addColorStop(0, "rgba(2,7,10,0.48)");
    leftReadability.addColorStop(0.68, "rgba(2,7,10,0.12)");
    leftReadability.addColorStop(1, "rgba(2,7,10,0)");
    ctx.fillStyle = leftReadability;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    const bottomReadability = ctx.createLinearGradient(0, SCREEN_HEIGHT * 0.56, 0, SCREEN_HEIGHT);
    bottomReadability.addColorStop(0, "rgba(2,7,10,0)");
    bottomReadability.addColorStop(0.58, "rgba(2,7,10,0.42)");
    bottomReadability.addColorStop(1, "rgba(2,7,10,0.76)");
    ctx.fillStyle = bottomReadability;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
    const topReadability = ctx.createLinearGradient(0, 0, 0, 128);
    topReadability.addColorStop(0, "rgba(2,7,10,0.32)");
    topReadability.addColorStop(1, "rgba(2,7,10,0)");
    ctx.fillStyle = topReadability;
    ctx.fillRect(0, 0, SCREEN_WIDTH, 128);
    ctx.restore();
    return;
  }
  const assetKey = SHELTER_EMOTION_ASSETS[emotion] || SHELTER_EMOTION_ASSETS.neutral;
  const image = getImageAsset(data.art?.[assetKey]?.src);
  const x = 500;
  const y = -22;
  const size = 768;
  ctx.save();
  const backGlow = ctx.createRadialGradient(x + size * 0.56, y + size * 0.34, 40, x + size * 0.56, y + size * 0.34, size * 0.64);
  backGlow.addColorStop(0, "rgba(147,234,255,0.18)");
  backGlow.addColorStop(0.48, "rgba(147,234,255,0.08)");
  backGlow.addColorStop(1, "rgba(147,234,255,0)");
  ctx.fillStyle = backGlow;
  ctx.fillRect(x - 140, y - 100, size + 240, size + 180);
  if (image && image.complete && image.naturalWidth) {
    ctx.save();
    ctx.globalAlpha = 0.98;
    ctx.globalCompositeOperation = "source-over";
    ctx.filter = "none";
    ctx.shadowColor = "rgba(0,0,0,0.48)";
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 24;
    ctx.drawImage(image, x, y, size, size);
    ctx.restore();
  } else {
    ctx.fillStyle = "rgba(147,234,255,0.08)";
    ctx.fillRect(x, y, size, size);
  }
  const leftFade = ctx.createLinearGradient(x - 80, 0, x + size * 0.42, 0);
  leftFade.addColorStop(0, "rgba(2,7,10,0.96)");
  leftFade.addColorStop(0.28, "rgba(2,7,10,0.82)");
  leftFade.addColorStop(1, "rgba(2,7,10,0)");
  ctx.fillStyle = leftFade;
  ctx.fillRect(x - 80, 0, size * 0.5, SCREEN_HEIGHT);
  const rightFade = ctx.createLinearGradient(x + size * 0.68, 0, x + size, 0);
  rightFade.addColorStop(0, "rgba(2,7,10,0)");
  rightFade.addColorStop(1, "rgba(2,7,10,0.38)");
  ctx.fillStyle = rightFade;
  ctx.fillRect(x + size * 0.68, 0, size * 0.32, SCREEN_HEIGHT);
  const fade = ctx.createLinearGradient(0, y + size * 0.55, 0, y + size);
  fade.addColorStop(0, "rgba(2,7,10,0)");
  fade.addColorStop(1, "rgba(2,7,10,0.92)");
  ctx.fillStyle = fade;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = "rgba(147,234,255,0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 36, y + 18);
  ctx.lineTo(x + size - 96, y + 18);
  ctx.lineTo(x + size - 48, y + 66);
  ctx.stroke();
  ctx.restore();
}

function getShelterDialogueSegments(text = "") {
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function isShelterCinematicTalk(talk) {
  return Boolean(talk?.event?.eventId || talk?.lastChoice?.eventId || talk?.eventArtAssetKey);
}

function getShelterCurrentSubtitleLine(talk) {
  const segments = getShelterDialogueSegments(talk?.line || "");
  if (!segments.length) {
    return talk?.pending ? "......" : "……";
  }
  const lineIndex = clamp(Math.floor(talk?.lineIndex || 0), 0, Math.max(0, segments.length - 1));
  return segments[lineIndex] || segments[0] || "……";
}

function isShelterSubtitleComplete(talk) {
  const segments = getShelterDialogueSegments(talk?.line || "");
  const lineIndex = clamp(Math.floor(talk?.lineIndex || 0), 0, Math.max(0, segments.length - 1));
  return lineIndex >= segments.length - 1;
}

const SHELTER_CINEMATIC_SERIF_FONT = "'Noto Serif KR', 'KoPubBatang', 'KoPub Batang', 'NanumMyeongjo', 'Nanum Myeongjo', 'HCR Batang', Batang, serif";
const SHELTER_CHOICE_REVEAL_DELAY_SECONDS = 0.42;
const SHELTER_CHOICE_REVEAL_SECONDS = 0.22;
const SHELTER_CHOICE_REACTION_SECONDS = 0.48;
const SHELTER_SUBTITLE_TYPE_MIN_SECONDS = 0.18;
const SHELTER_SUBTITLE_TYPE_MAX_SECONDS = 2.6;

function getShelterTalkPulseAge(state, startedAt = 0) {
  return Math.max(0, (state?.pulse || 0) - (Number.isFinite(startedAt) ? startedAt : 0));
}

function getShelterLineTypeDuration(line) {
  const length = Array.from(String(line || "").trim()).length;
  if (!length) {
    return 0;
  }
  return clamp(
    length / getShelterSubtitleCharsPerSecond(),
    SHELTER_SUBTITLE_TYPE_MIN_SECONDS,
    SHELTER_SUBTITLE_TYPE_MAX_SECONDS,
  );
}

function getShelterSubtitleTypeProgress(talk, state) {
  const line = getShelterCurrentSubtitleLine(talk);
  const duration = getShelterLineTypeDuration(line);
  if (!isShelterCinematicTalk(talk) || talk?.pending || duration <= 0) {
    return 1;
  }
  const lineShownAt = Number.isFinite(talk?.lineShownAt) ? talk.lineShownAt : -999;
  return clamp(getShelterTalkPulseAge(state, lineShownAt) / duration, 0, 1);
}

function isShelterSubtitleTypingComplete(talk, state) {
  return getShelterSubtitleTypeProgress(talk, state) >= 1;
}

function getVisibleShelterTypedText(line, progress) {
  const letters = Array.from(String(line || ""));
  if (!letters.length) {
    return "";
  }
  const visibleCount = clamp(Math.ceil(letters.length * progress), 1, letters.length);
  return letters.slice(0, visibleCount).join("");
}

function getShelterVisibleSubtitleLine(talk, state) {
  const line = getShelterCurrentSubtitleLine(talk);
  if (!line) {
    return "";
  }
  return getVisibleShelterTypedText(line, getShelterSubtitleTypeProgress(talk, state));
}

function isShelterChoiceReactionActive(talk, state) {
  const reaction = talk?.choiceReaction && typeof talk.choiceReaction === "object" ? talk.choiceReaction : null;
  if (!reaction) {
    return false;
  }
  const duration = Number.isFinite(reaction.duration) ? reaction.duration : SHELTER_CHOICE_REACTION_SECONDS;
  return getShelterTalkPulseAge(state, reaction.startedAt) < duration;
}

function getShelterChoiceRevealProgress(talk, state) {
  if (
    talk?.pending
    || isShelterChoiceReactionActive(talk, state)
    || !talk?.event?.eventId
    || !isShelterSubtitleComplete(talk)
    || !isShelterSubtitleTypingComplete(talk, state)
  ) {
    return 0;
  }
  const lineShownAt = Number.isFinite(talk?.lineShownAt) ? talk.lineShownAt : -999;
  const age = getShelterTalkPulseAge(state, lineShownAt)
    - getShelterLineTypeDuration(getShelterCurrentSubtitleLine(talk))
    - SHELTER_CHOICE_REVEAL_DELAY_SECONDS;
  return clamp(age / SHELTER_CHOICE_REVEAL_SECONDS, 0, 1);
}

function drawCinematicSingleLine(ctx, text, x, y, maxWidth, options = {}) {
  const color = options.color || "#f8f6ed";
  const stroke = options.stroke || "rgba(0,0,0,0.86)";
  const weight = options.weight || 700;
  const baseSize = options.size || 27;
  const minSize = options.minSize || 18;
  const family = options.family || SHELTER_CINEMATIC_SERIF_FONT;
  const style = options.style || "normal";
  const measureText = options.measureText || text;
  let size = baseSize;
  ctx.font = `${style} ${weight} ${size}px ${family}`;
  while (size > minSize && ctx.measureText(measureText).width > maxWidth) {
    size -= 1;
    ctx.font = `${style} ${weight} ${size}px ${family}`;
  }
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.shadowColor = options.shadowColor || "rgba(0,0,0,0.62)";
  ctx.shadowBlur = options.shadowBlur ?? 10;
  ctx.shadowOffsetY = options.shadowOffsetY ?? 2;
  ctx.lineWidth = options.lineWidth || Math.max(4, Math.round(size * 0.18));
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  return size;
}

function drawShelterCinematicChoices(ctx, theme, talk, state) {
  const revealProgress = getShelterChoiceRevealProgress(talk, state);
  if (revealProgress <= 0) {
    return;
  }
  const choices = Array.isArray(talk?.choices) ? talk.choices.slice(0, 3) : [];
  if (!choices.length) {
    return;
  }
  const selectedChoice = clamp(Math.floor(talk.choiceIndex || 0), 0, Math.max(0, choices.length - 1));
  const x = 74;
  const y = 506;
  const lineHeight = 31;
  const maxWidth = 420;
  ctx.save();
  ctx.globalAlpha = revealProgress;
  const revealOffset = (1 - revealProgress) * 10;
  const choiceShade = ctx.createRadialGradient(188, y + 26, 22, 188, y + 26, 260);
  choiceShade.addColorStop(0, "rgba(0,0,0,0.46)");
  choiceShade.addColorStop(0.42, "rgba(0,0,0,0.25)");
  choiceShade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = choiceShade;
  ctx.fillRect(0, y - 76, 496, 196);
  const leftShade = ctx.createLinearGradient(0, y - 72, 430, y - 72);
  leftShade.addColorStop(0, "rgba(1,5,8,0.36)");
  leftShade.addColorStop(0.55, "rgba(1,5,8,0.13)");
  leftShade.addColorStop(1, "rgba(1,5,8,0)");
  ctx.fillStyle = leftShade;
  ctx.fillRect(0, y - 74, 462, 184);
  choices.forEach((choice, index) => {
    const selected = index === selectedChoice;
    ctx.globalAlpha = revealProgress * (selected ? 1 : 0.5);
    const label = selected ? `> ${choice?.label || ""}` : `  ${choice?.label || ""}`;
    ctx.textAlign = "left";
    ctx.font = `${selected ? 700 : 500} ${selected ? 18 : 16}px ${SHELTER_CINEMATIC_SERIF_FONT}`;
    if (selected) {
      const markerGlow = ctx.createLinearGradient(x - 19, 0, x + 2, 0);
      markerGlow.addColorStop(0, "rgba(147,234,255,0)");
      markerGlow.addColorStop(1, "rgba(147,234,255,0.82)");
      ctx.strokeStyle = markerGlow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x - 17, y + revealOffset + index * lineHeight - 18);
      ctx.lineTo(x - 17, y + revealOffset + index * lineHeight + 5);
      ctx.stroke();
    }
    drawCinematicSingleLine(ctx, label, x + ctx.measureText(label).width / 2, y + revealOffset + index * lineHeight, maxWidth, {
      color: selected ? theme.textMain : "rgba(245,248,251,0.68)",
      stroke: "rgba(0,0,0,0.72)",
      weight: selected ? 700 : 500,
      size: selected ? 18 : 16,
      minSize: 12,
      lineWidth: selected ? 4 : 3,
      shadowBlur: selected ? 8 : 5,
    });
  });
  ctx.restore();
}

function getShelterEventResultRevealProgress(talk, state) {
  if (
    !talk?.eventResult
    || !isShelterSubtitleComplete(talk)
    || !isShelterSubtitleTypingComplete(talk, state)
    || isShelterChoiceReactionActive(talk, state)
  ) {
    return 0;
  }
  const lineShownAt = Number.isFinite(talk?.lineShownAt) ? talk.lineShownAt : -999;
  const age = getShelterTalkPulseAge(state, lineShownAt)
    - getShelterLineTypeDuration(getShelterCurrentSubtitleLine(talk))
    - 0.28;
  return clamp(age / 0.24, 0, 1);
}

function drawShelterCinematicResult(ctx, theme, talk, state) {
  const revealProgress = getShelterEventResultRevealProgress(talk, state);
  if (revealProgress <= 0) {
    return;
  }
  const result = talk?.eventResult && typeof talk.eventResult === "object" ? talk.eventResult : {};
  const lines = Array.isArray(result.lines) ? result.lines.filter(Boolean).slice(0, 3) : [];
  const x = 74;
  const y = 488;
  const revealOffset = (1 - revealProgress) * 8;
  ctx.save();
  ctx.globalAlpha = revealProgress;
  const resultShade = ctx.createRadialGradient(172, y + 28, 18, 172, y + 28, 250);
  resultShade.addColorStop(0, "rgba(0,0,0,0.5)");
  resultShade.addColorStop(0.48, "rgba(0,0,0,0.28)");
  resultShade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = resultShade;
  ctx.fillRect(0, y - 58, 456, 152);

  ctx.textAlign = "left";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(0,0,0,0.62)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.strokeStyle = "rgba(0,0,0,0.78)";
  ctx.lineWidth = 4;
  ctx.font = `700 18px ${SHELTER_CINEMATIC_SERIF_FONT}`;
  ctx.fillStyle = theme.textMain || "#fffaf1";
  ctx.strokeText(result.title || "대화 종료", x, y + revealOffset);
  ctx.fillText(result.title || "대화 종료", x, y + revealOffset);

  ctx.font = `500 15px ${SHELTER_CINEMATIC_SERIF_FONT}`;
  ctx.fillStyle = "rgba(245,248,251,0.72)";
  lines.forEach((line, index) => {
    const text = `- ${line}`;
    const lineY = y + 30 + index * 24 + revealOffset;
    ctx.strokeText(text, x, lineY);
    ctx.fillText(text, x, lineY);
  });
  ctx.restore();
}

function drawShelterCinematicKeyHint(ctx, theme, talk, state) {
  if (isShelterChoiceReactionActive(talk, state)) {
    return;
  }
  if (getShelterEventResultRevealProgress(talk, state) >= 1) {
    const label = "Z / Enter    닫기";
    ctx.save();
    ctx.textAlign = "left";
    ctx.font = `600 13px ${SHELTER_CINEMATIC_SERIF_FONT}`;
    ctx.fillStyle = "rgba(245,248,251,0.66)";
    ctx.strokeStyle = "rgba(0,0,0,0.72)";
    ctx.lineWidth = 3;
    ctx.shadowColor = "rgba(0,0,0,0.56)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.strokeText(label, 42, 676);
    ctx.fillText(label, 42, 676);
    ctx.restore();
    return;
  }
  const choicesReady = getShelterChoiceRevealProgress(talk, state) >= 1;
  const hasChoices = Boolean(talk?.event?.eventId && isShelterSubtitleComplete(talk) && choicesReady);
  const lineComplete = isShelterSubtitleComplete(talk);
  const typingComplete = isShelterSubtitleTypingComplete(talk, state);
  if (lineComplete && typingComplete && talk?.event?.eventId && !choicesReady) {
    return;
  }
  const label = !typingComplete
    ? "Z / Enter    문장 채우기"
    : !lineComplete
      ? "Z / Enter    다음"
      : hasChoices
        ? "W / S    선택    Z / Enter    결정"
        : "Esc    돌아가기";
  ctx.save();
  ctx.textAlign = "left";
  ctx.font = `600 13px ${SHELTER_CINEMATIC_SERIF_FONT}`;
  ctx.fillStyle = "rgba(245,248,251,0.66)";
  ctx.strokeStyle = "rgba(0,0,0,0.72)";
  ctx.lineWidth = 3;
  ctx.shadowColor = "rgba(0,0,0,0.56)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.strokeText(label, 42, 676);
  ctx.fillText(label, 42, 676);
  ctx.restore();
}

function getShelterTalkDoorTransition(talk, state) {
  const transition = talk?.transition && typeof talk.transition === "object" ? talk.transition : null;
  if (!transition) {
    return null;
  }
  const duration = Number.isFinite(transition.duration) ? Math.max(0.2, Number(transition.duration)) : 0.62;
  const startedAt = Number.isFinite(transition.startedAt) ? Number(transition.startedAt) : (state.pulse || 0);
  const progress = clamp(((state.pulse || 0) - startedAt) / duration, 0, 1);
  return {
    direction: transition.direction === "out" ? "out" : "in",
    progress,
  };
}

function easeShelterDoorTransition(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function drawShelterDoorPanel(ctx, x, y, width, height, side, cover) {
  if (width <= 0.5) {
    return;
  }
  const edgeX = side === "left" ? x + width : x;
  const gradient = ctx.createLinearGradient(x, y, x + width, y);
  if (side === "left") {
    gradient.addColorStop(0, "rgba(0,4,7,0.98)");
    gradient.addColorStop(0.76, "rgba(7,15,20,0.98)");
    gradient.addColorStop(1, "rgba(20,34,42,0.98)");
  } else {
    gradient.addColorStop(0, "rgba(20,34,42,0.98)");
    gradient.addColorStop(0.24, "rgba(7,15,20,0.98)");
    gradient.addColorStop(1, "rgba(0,4,7,0.98)");
  }

  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);

  ctx.save();
  ctx.globalAlpha = clamp(cover * 0.72, 0, 0.72);
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 1;
  const lineStep = 74;
  const offset = side === "left" ? x + width - lineStep : x + lineStep;
  for (let i = 0; i < 6; i += 1) {
    const lineX = side === "left" ? offset - i * lineStep : offset + i * lineStep;
    if (lineX > x + 8 && lineX < x + width - 8) {
      ctx.beginPath();
      ctx.moveTo(lineX, y + 36);
      ctx.lineTo(lineX, y + height - 36);
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const edgeGradient = ctx.createLinearGradient(edgeX - 12, 0, edgeX + 12, 0);
  edgeGradient.addColorStop(0, "rgba(96,214,255,0)");
  edgeGradient.addColorStop(0.5, `rgba(116,224,255,${0.1 + cover * 0.18})`);
  edgeGradient.addColorStop(1, "rgba(96,214,255,0)");
  ctx.fillStyle = edgeGradient;
  ctx.fillRect(edgeX - 12, y, 24, height);
  ctx.restore();
}

function drawShelterTalkDoorTransition(ctx, state, talk) {
  const transition = getShelterTalkDoorTransition(talk, state);
  if (!transition) {
    return;
  }
  const eased = easeShelterDoorTransition(transition.progress);
  const cover = transition.direction === "out" ? eased : 1 - eased;
  const fadeAlpha = transition.direction === "out" ? eased * 0.66 : (1 - eased) * 0.72;
  if (cover <= 0.01 && fadeAlpha <= 0.01) {
    return;
  }

  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${fadeAlpha})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const panelWidth = Math.ceil((SCREEN_WIDTH / 2) * cover);
  drawShelterDoorPanel(ctx, 0, 0, panelWidth, SCREEN_HEIGHT, "left", cover);
  drawShelterDoorPanel(ctx, SCREEN_WIDTH - panelWidth, 0, panelWidth, SCREEN_HEIGHT, "right", cover);

  const frameAlpha = clamp(cover * 0.48, 0, 0.48);
  ctx.fillStyle = `rgba(0,0,0,${frameAlpha})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, 44);
  ctx.fillRect(0, SCREEN_HEIGHT - 44, SCREEN_WIDTH, 44);

  if (cover > 0.86) {
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = clamp((cover - 0.86) / 0.14, 0, 1) * 0.2;
    ctx.fillStyle = "rgba(126,225,255,0.62)";
    ctx.fillRect(SCREEN_WIDTH / 2 - 1, 0, 2, SCREEN_HEIGHT);
    ctx.restore();
  }
  ctx.restore();
}

function drawShelterCinematicTalkOverlay(ctx, state, data, theme, talk) {
  drawShelterEmotionPortrait(ctx, state, data, theme, talk);
  ctx.save();
  const bottomShade = ctx.createLinearGradient(0, SCREEN_HEIGHT * 0.52, 0, SCREEN_HEIGHT);
  bottomShade.addColorStop(0, "rgba(0,0,0,0)");
  bottomShade.addColorStop(0.55, "rgba(0,0,0,0.34)");
  bottomShade.addColorStop(1, "rgba(0,0,0,0.72)");
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  const fullLine = getShelterCurrentSubtitleLine(talk);
  const line = getShelterVisibleSubtitleLine(talk, state);
  const reactionPause = isShelterChoiceReactionActive(talk, state);
  drawShelterCinematicChoices(ctx, theme, talk, state);
  drawShelterCinematicResult(ctx, theme, talk, state);
  if (!reactionPause && line) {
    drawCinematicSingleLine(ctx, line, SCREEN_WIDTH / 2, 640, 1000, {
      measureText: fullLine,
      color: "#fffaf1",
      stroke: "rgba(0,0,0,0.82)",
      weight: 700,
      size: 25,
      minSize: 17,
      lineWidth: 4,
      shadowBlur: 12,
      shadowOffsetY: 3,
    });
  }
  drawShelterCinematicKeyHint(ctx, theme, talk, state);
  ctx.restore();
}

function drawShelterAutoEventBridgeOverlay(ctx, state, data, theme, bridge) {
  const line = String(bridge?.line || "").trim();
  if (!line) {
    drawShelterSceneV3(ctx, state, data);
    return;
  }
  const baseDuration = Number.isFinite(bridge?.duration) ? Math.max(0.45, Number(bridge.duration)) : 1.15;
  const duration = Math.max(baseDuration, getShelterLineTypeDuration(line) + 0.2);
  const startedAt = Number.isFinite(bridge?.startedAt) ? Number(bridge.startedAt) : (state.pulse || 0);
  const progress = clamp(((state.pulse || 0) - startedAt) / duration, 0, 1);
  const fadeIn = clamp(progress / 0.28, 0, 1);
  const fadeOut = clamp((1 - progress) / 0.22, 0, 1);
  const alpha = Math.min(fadeIn, fadeOut);
  const typeProgress = clamp(((state.pulse || 0) - startedAt) / Math.max(0.01, getShelterLineTypeDuration(line)), 0, 1);
  const visibleLine = getVisibleShelterTypedText(line, typeProgress);
  const talk = {
    line,
    lineIndex: 0,
    emotion: typeof bridge?.emotion === "string" ? bridge.emotion : "neutral",
    eventArtAssetKey: typeof bridge?.artAssetKey === "string" ? bridge.artAssetKey.trim() : "",
    lastChoice: bridge?.eventId ? { eventId: bridge.eventId } : null,
  };
  preloadShelterEmotionPortraits(data, talk);
  drawShelterEmotionPortrait(ctx, state, data, theme, talk);

  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${0.18 + alpha * 0.22})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  ctx.fillStyle = `rgba(0,0,0,${0.28 + alpha * 0.34})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, 86);
  ctx.fillRect(0, SCREEN_HEIGHT - 96, SCREEN_WIDTH, 96);
  const bottomShade = ctx.createLinearGradient(0, SCREEN_HEIGHT * 0.48, 0, SCREEN_HEIGHT);
  bottomShade.addColorStop(0, "rgba(0,0,0,0)");
  bottomShade.addColorStop(1, `rgba(0,0,0,${0.48 + alpha * 0.18})`);
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.globalAlpha = alpha;
  drawCinematicSingleLine(ctx, visibleLine, SCREEN_WIDTH / 2, 640, 980, {
    measureText: line,
    color: "#fffaf1",
    stroke: "rgba(0,0,0,0.84)",
    weight: 600,
    size: 21,
    minSize: 15,
    style: "italic",
    lineWidth: 4,
    shadowBlur: 12,
    shadowOffsetY: 3,
  });

  ctx.globalAlpha = alpha * 0.72;
  ctx.textAlign = "left";
  ctx.font = `600 12px ${SHELTER_CINEMATIC_SERIF_FONT}`;
  ctx.fillStyle = "rgba(245,248,251,0.68)";
  ctx.strokeStyle = "rgba(0,0,0,0.72)";
  ctx.lineWidth = 3;
  ctx.strokeText("Z / Enter    넘기기", 42, 676);
  ctx.fillText("Z / Enter    넘기기", 42, 676);
  ctx.restore();
}

function drawShelterMemorialTalkOverlay(ctx, state, data, theme, rest) {
  drawShelterRestBackground(ctx, state, data, theme, 1);
  const talk = rest?.talk || state.shelter?.talk || {};
  preloadShelterEmotionPortraits(data, talk);
  const day = Math.max(1, Math.floor(state.run?.day || state.meta?.completedRuns || 1));

  if (isShelterCinematicTalk(talk)) {
    drawShelterCinematicTalkOverlay(ctx, state, data, theme, talk);
    return;
  }

  drawShelterEmotionPortrait(ctx, state, data, theme, talk);

  ctx.save();
  ctx.textAlign = "left";
  ctx.shadowColor = "rgba(0,0,0,0.58)";
  ctx.shadowBlur = 14;
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 12px 'Segoe UI', sans-serif";
  ctx.fillText(`DAY ${day}`, 42, 36);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 25px 'Segoe UI', sans-serif";
  ctx.fillText("메모리얼 로비", 42, 66);
  ctx.fillStyle = "rgba(245,248,251,0.54)";
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText("TYPE-07A / 침수된 해운대 임시 거점", 42, 88);
  ctx.restore();

  drawShelterMemorialTopButton(ctx, theme, "기록", 1018, 28, 94, false);
  drawShelterMemorialTopButton(ctx, theme, "출격", 1126, 28, 102, true);

  const dialogueX = 64;
  const dialogueW = 784;
  const rawDialogueLine = talk.line || "";
  const explicitLineCount = rawDialogueLine ? rawDialogueLine.split("\n").length : 1;
  const longDialogue = rawDialogueLine.length > 130 || explicitLineCount > 2;
  const dialogueY = longDialogue ? 420 : 568;
  const dialogueH = longDialogue ? 270 : 116;
  const dialogueTextY = dialogueY + (longDialogue ? 58 : 62);
  const dialogueLineHeight = longDialogue ? 21 : 26;
  const dialogueFont = longDialogue ? "900 17px 'Segoe UI', sans-serif" : "900 21px 'Segoe UI', sans-serif";

  if (!talk.pending) {
    const choices = Array.isArray(talk.choices) ? talk.choices.slice(0, 3) : [];
    const selectedChoice = clamp(Math.floor(talk.choiceIndex || 0), 0, Math.max(0, choices.length - 1));
    const choiceGap = 12;
    const choiceW = (dialogueW - choiceGap * 2) / 3;
    const choiceY = dialogueY - 44;
    choices.forEach((choice, index) => {
      drawShelterMemorialChoice(
        ctx,
        theme,
        choice,
        dialogueX + index * (choiceW + choiceGap),
        choiceY,
        choiceW,
        index === selectedChoice
      );
    });
  }

  drawBeveledPanel(ctx, theme, dialogueX, dialogueY, dialogueW, dialogueH, {
    cut: 18,
    fill: "rgba(5, 12, 17, 0.68)",
    stroke: "rgba(245,248,251,0.18)",
    innerLines: false,
    glow: true,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 12px 'Segoe UI', sans-serif";
  ctx.fillText("TYPE-07A", dialogueX + 26, dialogueY + 27);
  const line = talk.line || (talk.pending ? "......" : "괜찮아. 네가 여기 있으면 조금은 버틸 수 있어.");
  wrapText(ctx, line, dialogueX + 26, dialogueTextY, dialogueW - 52, dialogueLineHeight, theme.textMain, dialogueFont);

  ctx.textAlign = "right";
  ctx.fillStyle = talk.pending ? theme.accentSecondary : theme.accent;
  ctx.font = "900 12px 'Segoe UI', sans-serif";
  ctx.fillText(talk.pending ? "응답 대기 중..." : "W/S 선택   Z/Enter 듣기   Esc 돌아가기", dialogueX + dialogueW - 24, dialogueY + dialogueH - 18);
  ctx.textAlign = "left";
}

function drawShelterTalkOverlay(ctx, state, data, theme, rest) {
  drawShelterMemorialTalkOverlay(ctx, state, data, theme, rest);
  drawShelterTalkDoorTransition(ctx, state, rest?.talk || state.shelter?.talk || {});
  return;
  drawShelterRestBackground(ctx, state, data, theme, 1);
  drawShelterRestHeader(ctx, theme, state, "쉘터 대화");
  const talk = rest?.talk || state.shelter?.talk || {};
  const panelX = 158;
  const panelY = 170;
  const panelW = 964;
  const panelH = 318;
  drawBeveledPanel(ctx, theme, panelX, panelY, panelW, panelH, {
    cut: 16,
    fill: "rgba(5, 12, 16, 0.72)",
    stroke: "rgba(147,234,255,0.28)",
    glow: true,
    innerLines: false,
  });
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText("LOCAL AI", panelX + 32, panelY + 44);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 23px 'Segoe UI', sans-serif";
  ctx.fillText("피난처의 목소리", panelX + 32, panelY + 78);

  const line = talk.line || (talk.pending ? "......" : "Z를 눌러 말을 건다.");
  wrapText(ctx, line, panelX + 42, panelY + 142, panelW - 84, 30, theme.textMain, "800 24px 'Segoe UI', sans-serif");

  const history = Array.isArray(talk.history) ? talk.history.slice(-3) : [];
  history.forEach((entry, index) => {
    ctx.fillStyle = "rgba(245,248,251,0.48)";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    const speaker = entry.speaker === "drone" ? "당신: " : "";
    ctx.fillText(`${speaker}${entry.text || ""}`, panelX + 42, panelY + 218 + index * 22);
  });

  if (!talk.pending) {
    const choices = Array.isArray(talk.choices) ? talk.choices.slice(0, 3) : [];
    const selectedChoice = clamp(Math.floor(talk.choiceIndex || 0), 0, Math.max(0, choices.length - 1));
    choices.forEach((choice, index) => {
      const choiceX = panelX + 42 + index * 292;
      const choiceY = panelY + panelH - 76;
      const selected = index === selectedChoice;
      drawBeveledPanel(ctx, theme, choiceX, choiceY, 268, 36, {
        cut: 8,
        fill: selected ? "rgba(29, 52, 60, 0.82)" : "rgba(7, 15, 20, 0.52)",
        stroke: selected ? "rgba(147,234,255,0.58)" : "rgba(255,255,255,0.12)",
        innerLines: false,
      });
      ctx.fillStyle = selected ? theme.textMain : theme.textDim;
      ctx.font = "900 14px 'Segoe UI', sans-serif";
      ctx.fillText(choice.label || "", choiceX + 18, choiceY + 23);
    });
  }

  ctx.fillStyle = talk.pending ? theme.accentSecondary : theme.accent;
  ctx.font = "900 14px 'Segoe UI', sans-serif";
  ctx.fillText(talk.pending ? "응답 대기 중..." : "W/S 선택    Z/Enter 말하기    Esc 돌아가기", panelX + 32, panelY + panelH - 28);
}

function drawShelterPhotoOverlay(ctx, state, data, theme, rest) {
  drawShelterRestBackground(ctx, state, data, theme, 1);
  drawShelterRestHeader(ctx, theme, state, rest.phase === "photoPreview" ? "CG 확인" : "CG 일러스트 촬영");
  const photo = rest.photo || {};
  const panX = clamp(Number(photo.frameX || 0), -1, 1);
  const panY = clamp(Number(photo.frameY || 0), -1, 1);
  const zoom = clamp(Number(photo.zoom || 1), 0.8, 1.35);

  const frameX = 300;
  const frameY = 126;
  const frameW = 680;
  const frameH = 430;
  const day = Math.max(1, Math.floor(state.run?.day || 1));
  const photoScene = getShelterPhotoSceneForDay(data, day);
  const cgImage = getImageAsset(getShelterPhotoCaptureSrc(data, day));
  if (!drawImageCoverPan(ctx, cgImage, frameX, frameY, frameW, frameH, panX, panY, zoom, 1)) {
    ctx.fillStyle = "rgba(7, 14, 18, 0.92)";
    ctx.fillRect(frameX, frameY, frameW, frameH);
    ctx.fillStyle = theme.textDim;
    ctx.font = "900 15px 'Segoe UI', sans-serif";
    ctx.fillText("CG 로딩 중", frameX + 28, frameY + 42);
  }
  ctx.strokeStyle = "rgba(245,248,251,0.86)";
  ctx.lineWidth = 3;
  ctx.strokeRect(frameX, frameY, frameW, frameH);
  ctx.strokeStyle = "rgba(231,244,126,0.72)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(frameX + frameW * 0.5, frameY);
  ctx.lineTo(frameX + frameW * 0.5, frameY + frameH);
  ctx.moveTo(frameX, frameY + frameH * 0.5);
  ctx.lineTo(frameX + frameW, frameY + frameH * 0.5);
  ctx.stroke();

  const sceneIndex = Math.max(0, getShelterPhotoScenes(data).indexOf(photoScene));
  const sceneCount = getShelterPhotoScenes(data).length;
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText(
    `DAY ${day} · ${photoScene?.label || "피난처 CG"}${sceneCount ? ` · ${sceneIndex + 1}/${sceneCount}` : ""}`,
    frameX,
    frameY - 14
  );

  if (rest.phase === "photoPreview" && photo.capturedImage) {
    const image = getImageAsset(photo.capturedImage);
    drawBeveledPanel(ctx, theme, 976, 136, 236, 158, {
      cut: 8,
      fill: "rgba(4,10,14,0.72)",
      stroke: "rgba(255,255,255,0.2)",
      innerLines: false,
    });
    if (image && image.complete && image.naturalWidth) {
      drawImageCover(ctx, image, 990, 150, 208, 117, 1);
    }
    ctx.fillStyle = theme.accent;
    ctx.font = "900 12px 'Segoe UI', sans-serif";
    ctx.fillText("C 저장   R 재촬영", 1000, 282);
  } else {
    ctx.fillStyle = theme.accent;
    ctx.font = "900 13px 'Segoe UI', sans-serif";
    ctx.fillText("방향키/WASD 프레임    Z CG 촬영    Esc 취소", 358, 588);
  }

  if ((photo.flashTimer || 0) > 0) {
    ctx.fillStyle = `rgba(245,248,251,${clamp(photo.flashTimer / 0.22, 0, 1) * 0.48})`;
    ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  }
}

function drawShelterRecordsOverlay(ctx, state, data, theme, rest) {
  drawShelterRestBackground(ctx, state, data, theme, 0.42);
  drawShelterRestHeader(ctx, theme, state, "CG 기록");
  const archive = state.meta?.cgArchive || {};
  const photos = Array.isArray(archive.photos) ? archive.photos : [];
  const index = photos.length ? clamp(Math.floor(rest.recordsIndex || 0), 0, photos.length - 1) : 0;
  const photo = photos[index] || null;
  drawBeveledPanel(ctx, theme, 104, 118, 784, 486, {
    cut: 14,
    fill: "rgba(4,10,14,0.68)",
    stroke: "rgba(255,255,255,0.18)",
    glow: true,
    innerLines: false,
  });
  if (photo) {
    const image = getImageAsset(photo.image);
    if (image && image.complete && image.naturalWidth) {
      drawImageCover(ctx, image, 132, 150, 728, 410, 1);
    }
    ctx.fillStyle = theme.textMain;
    ctx.font = "900 17px 'Segoe UI', sans-serif";
    const sceneLabel = photo.sceneLabel ? ` · ${photo.sceneLabel}` : "";
    ctx.fillText(`DAY ${photo.day}${sceneLabel} · ${index + 1}/${photos.length}`, 132, 584);
  } else {
    ctx.fillStyle = theme.textDim;
    ctx.font = "900 22px 'Segoe UI', sans-serif";
    ctx.fillText("저장된 CG 없음", 146, 310);
  }

  const dreams = Object.values(data.dreams || {});
  drawBeveledPanel(ctx, theme, 928, 118, 250, 486, {
    cut: 12,
    fill: "rgba(4,10,14,0.58)",
    stroke: "rgba(255,255,255,0.14)",
    innerLines: false,
  });
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 12px 'Segoe UI', sans-serif";
  ctx.fillText("DREAM LOG", 952, 150);
  dreams.slice(0, 5).forEach((dream, dreamIndex) => {
    ctx.fillStyle = dreamIndex === 0 ? theme.textMain : theme.textDim;
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    wrapText(ctx, dream.title || dream.id, 952, 184 + dreamIndex * 52, 204, 16, ctx.fillStyle, "700 13px 'Segoe UI', sans-serif");
  });
  ctx.fillStyle = theme.accent;
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText("A/D 넘기기    Esc 뒤로", 104, 644);
}

function drawShelterBackgroundOverlay(ctx, state, data, theme, rest) {
  const archive = state.meta?.cgArchive || {};
  const backgrounds = Array.isArray(archive.unlockedBackgroundIds) && archive.unlockedBackgroundIds.length
    ? archive.unlockedBackgroundIds
    : ["shelter-hub"];
  const index = clamp(Math.floor(rest.backgroundIndex || 0), 0, backgrounds.length - 1);
  const backgroundId = backgrounds[index] || "shelter-hub";
  const image = getImageAsset(getShelterBackgroundSrc(data, backgroundId));
  if (image && image.complete && image.naturalWidth) {
    drawImageCover(ctx, image, 0, 0, SCREEN_WIDTH, SCREEN_HEIGHT, 1);
  } else {
    drawShelterRestBackground(ctx, state, data, theme, 1);
  }
  ctx.fillStyle = "rgba(3,8,12,0.32)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, 92);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 26px 'Segoe UI', sans-serif";
  ctx.fillText("배경보기", 42, 56);
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText(`${backgroundId} · ${index + 1}/${backgrounds.length}`, 188, 56);
  ctx.fillStyle = theme.accent;
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText("A/D 넘기기    Esc 뒤로", 42, 668);
}

function drawShelterRestOverlay(ctx, state, data, theme) {
  const rest = state.run?.shelterRest;
  if (!rest?.active) {
    return false;
  }
  preloadShelterPhotoSceneAssets(data);
  if (rest.autoEventBridge) {
    drawShelterAutoEventBridgeOverlay(ctx, state, data, theme, rest.autoEventBridge);
  } else if (rest.phase === "arrival") {
    drawShelterArrivalOverlay(ctx, state, data, theme, rest);
  } else if (rest.phase === "talk") {
    drawShelterTalkOverlay(ctx, state, data, theme, rest);
  } else if (rest.phase === "photo" || rest.phase === "photoPreview") {
    drawShelterPhotoOverlay(ctx, state, data, theme, rest);
  } else if (rest.phase === "records") {
    drawShelterRecordsOverlay(ctx, state, data, theme, rest);
  } else if (rest.phase === "background") {
    drawShelterBackgroundOverlay(ctx, state, data, theme, rest);
  } else {
    drawShelterSceneV3(ctx, state, data, { rest });
  }
  return true;
}

function drawMiniMapV3(ctx, state, data, theme, layout) {
  if (state.scene !== SCENES.EXPEDITION || !state.run || !data.ui?.minimap?.enabled) {
    return;
  }

  const run = state.run;
  const centerX = layout.minimap.x;
  const centerY = layout.minimap.y;
  const radius = layout.minimap.radius;

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
  ctx.clip();

  const fill = ctx.createRadialGradient(centerX, centerY, 14, centerX, centerY, radius);
  fill.addColorStop(0, "rgba(224, 240, 212, 0.88)");
  fill.addColorStop(0.55, "rgba(73, 117, 128, 0.82)");
  fill.addColorStop(1, "rgba(10, 22, 28, 0.92)");
  ctx.fillStyle = fill;
  ctx.fillRect(centerX - radius, centerY - radius, radius * 2, radius * 2);

  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX - radius, centerY);
  ctx.lineTo(centerX + radius, centerY);
  ctx.moveTo(centerX, centerY - radius);
  ctx.lineTo(centerX, centerY + radius);
  ctx.stroke();

  data.platforms.forEach((platform) => {
    const x = centerX - radius * 0.82 + (platform.x / data.world.width) * radius * 1.64;
    const width = Math.max(3, (platform.width / data.world.width) * radius * 1.64);
    const y = centerY - radius * 0.52 + (platform.y / data.world.height) * radius * 0.92;
    ctx.strokeStyle = platform.height >= 100 ? "rgba(22, 38, 44, 0.76)" : "rgba(244, 249, 252, 0.32)";
    ctx.lineWidth = platform.height >= 100 ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y);
    ctx.stroke();
  });

  const destination = data.extractionGate || (data.routeExits || [])[0];
  if (destination) {
    const gateX = centerX - radius * 0.82 + (destination.x / data.world.width) * radius * 1.64;
    const gateY = centerY - radius * 0.52 + (destination.y / data.world.height) * radius * 0.92;
    ctx.fillStyle = data.extractionGate ? theme.accent : theme.accentSecondary;
    ctx.beginPath();
    ctx.moveTo(gateX, gateY - 4);
    ctx.lineTo(gateX + 4, gateY);
    ctx.lineTo(gateX, gateY + 4);
    ctx.lineTo(gateX - 4, gateY);
    ctx.closePath();
    ctx.fill();
  }

  const playerX = centerX - radius * 0.82 + (run.player.x / data.world.width) * radius * 1.64;
  const playerY = centerY - radius * 0.52 + (run.player.y / data.world.height) * radius * 0.92;
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(playerX + run.player.facing * 5, playerY);
  ctx.lineTo(playerX - run.player.facing * 3, playerY - 3);
  ctx.lineTo(playerX - run.player.facing * 1, playerY);
  ctx.lineTo(playerX - run.player.facing * 3, playerY + 3);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawObjectiveCardV3(ctx, state, data, theme, layout) {
  const lines = getObjectiveLinesV3(state, data);
  lines.forEach((line, index) => {
    const y = layout.objective.y + index * layout.objective.gap;
    ctx.strokeStyle = index === 0 ? theme.accent : "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(layout.objective.x - 24, y - 6);
    ctx.lineTo(layout.objective.x - 12, y - 6);
    ctx.stroke();
    ctx.fillStyle = index === 0 ? theme.textMain : theme.textDim;
    ctx.font = "14px 'Segoe UI', sans-serif";
    ctx.fillText(line, layout.objective.x, y);
  });
}

function getHeatHudColor(run, activeColor = "#87e1ff", idleColor = "#729cff") {
  return run?.focusDepleted ? "#ff5d78" : (run?.focusActive ? activeColor : idleColor);
}

function drawStatusBarsV3(ctx, run, data, theme, layout) {
  const shotValue = getRecoilShotUiState(run, data);
  const focusValue = clamp((run.focus ?? run.focusMax ?? 100) / Math.max(1, run.focusMax ?? 100), 0, 1);
  const heatColor = getHeatHudColor(run, "#87e1ff", "#729cff");
  const bars = [
    { label: "HP", value: run.hp / data.player.maxHp, color: "#fbfefe" },
    { label: "BAT", value: run.battery / data.player.maxBattery, color: theme.accentSecondary },
    { label: "HEAT", value: focusValue, color: heatColor },
    { label: "SHOT", value: shotValue, color: run.player.recoilFocusActive ? "#e7f47e" : theme.accent },
  ];

  drawBeveledPanel(ctx, theme, layout.status.x - 18, layout.status.y - 20, layout.status.width + 118, 96, {
    cut: 14,
    fill: "rgba(8, 12, 18, 0.34)",
    stroke: "rgba(255,255,255,0.1)",
    innerLines: false,
  });

  bars.forEach((bar, index) => {
    const x = layout.status.x;
    const y = layout.status.y + index * layout.status.gap;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(x, y, layout.status.width, 8);
    ctx.fillStyle = bar.color;
    ctx.fillRect(x, y, layout.status.width * Math.max(0, Math.min(1, bar.value)), 8);
    ctx.fillStyle = theme.textDim;
    ctx.font = "800 9px 'Segoe UI', sans-serif";
    ctx.fillText(bar.label, x + layout.status.width + 12, y + 8);
  });
}

function getEmotionPortraitIndex(run, data) {
  const player = run.player;
  const hpRatio = clamp(run.hp / (data.player.maxHp || 100), 0, 1);

  if (player.invulnTimer > 0) {
    return 6;
  }
  if (hpRatio <= 0.24) {
    return 6;
  }
  if (hpRatio <= 0.5) {
    return 4;
  }
  if (hpRatio <= 0.75) {
    return 1;
  }
  return 0;
}

function getCharacterHudStatus(run) {
  const player = run.player;
  const hpRatio = run.hp / 100;

  if (player.invulnTimer > 0 || hpRatio <= 0.22) {
    return { label: "LOW HP", color: "#ff9fb4" };
  }
  if (player.recoilShotActive || player.recoilSpinTimer > 0) {
    return { label: "RECOIL", color: "#87e1ff" };
  }
  if (player.recoilFocusActive || (player.recoilFocusBlend ?? 0) > 0.18) {
    return { label: "HEAT", color: "#87e1ff" };
  }
  if (player.hoverActive && !player.onGround) {
    return { label: "HOVER", color: "#93eaff" };
  }
  if (player.movementState === MOVEMENT_STATES.SLIDE) {
    return { label: "SLIDE", color: "#e7f47e" };
  }
  if (player.movementState === MOVEMENT_STATES.DASH || player.sprintActive) {
    return { label: "SPEED", color: "#e7f47e" };
  }
  if (player.recoilShotCooldownTimer > 0) {
    return { label: "RELOAD", color: "#d5e7ef" };
  }
  return { label: "READY", color: "#f5f8fb" };
}

function drawMeterBar(ctx, theme, x, y, width, height, value, color, label) {
  const safeValue = Math.max(0, Math.min(1, value));
  ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * safeValue, height);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);

  ctx.fillStyle = theme.textDim;
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillText(label, x, y - 6);
}

function drawEmotionSheetPortrait(ctx, data, emotionIndex, x, y, size) {
  const assetKey = data.ui?.emotionPortraitSheetAssetKey;
  const src = data.art?.[assetKey]?.src;
  const image = getImageAsset(src);
  const sheet = data.ui?.emotionPortraitSheet || {};
  const columns = Math.max(1, Math.floor(sheet.columns ?? 3));
  const rows = Math.max(1, Math.floor(sheet.rows ?? 3));

  ctx.save();
  beveledPath(ctx, x, y, size, size, 16);
  ctx.clip();

  const gradient = ctx.createLinearGradient(x, y, x, y + size);
  gradient.addColorStop(0, "rgba(192, 229, 250, 0.96)");
  gradient.addColorStop(1, "rgba(27, 48, 66, 0.96)");
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, size, size);

  if (image && image.complete && image.naturalWidth) {
    const index = Math.max(0, Math.min(columns * rows - 1, emotionIndex));
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cellWidth = image.naturalWidth / columns;
    const cellHeight = image.naturalHeight / rows;
    const inset = Math.max(2, Math.min(cellWidth, cellHeight) * 0.012);
    ctx.drawImage(
      image,
      column * cellWidth + inset,
      row * cellHeight + inset,
      cellWidth - inset * 2,
      cellHeight - inset * 2,
      x,
      y,
      size,
      size
    );
  }

  ctx.restore();

  ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
  ctx.lineWidth = 3;
  beveledPath(ctx, x, y, size, size, 16);
  ctx.stroke();

  ctx.strokeStyle = "rgba(135, 225, 255, 0.72)";
  ctx.lineWidth = 2;
  beveledPath(ctx, x - 5, y - 5, size + 10, size + 10, 18);
  ctx.stroke();
}

function drawPortraitHpVeil(ctx, hpRatio, x, y, size, hitFlash) {
  const safeHp = clamp(hpRatio, 0, 1);
  const missingHeight = size * (1 - safeHp);
  const energyHeight = size * safeHp;
  const danger = safeHp <= 0.3;
  const energyColor = danger ? "255, 116, 154" : "135, 225, 255";

  ctx.save();
  beveledPath(ctx, x, y, size, size, 16);
  ctx.clip();

  if (missingHeight > 0.5) {
    const damageGradient = ctx.createLinearGradient(x, y, x, y + missingHeight);
    damageGradient.addColorStop(0, "rgba(2, 8, 14, 0.68)");
    damageGradient.addColorStop(1, "rgba(2, 8, 14, 0.18)");
    ctx.fillStyle = damageGradient;
    ctx.fillRect(x, y, size, missingHeight);
  }

  if (energyHeight > 0.5) {
    const energyTop = y + size - energyHeight;
    const energyGradient = ctx.createLinearGradient(x, energyTop, x, y + size);
    energyGradient.addColorStop(0, `rgba(${energyColor}, 0.02)`);
    energyGradient.addColorStop(1, `rgba(${energyColor}, ${danger ? 0.28 : 0.22})`);
    ctx.fillStyle = energyGradient;
    ctx.fillRect(x, energyTop, size, energyHeight);

    ctx.globalCompositeOperation = "screen";
    ctx.strokeStyle = `rgba(${energyColor}, ${danger ? 0.72 : 0.54})`;
    ctx.lineWidth = danger ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 8, energyTop);
    ctx.lineTo(x + size - 8, energyTop);
    ctx.stroke();
  }

  if (hitFlash > 0) {
    const flash = clamp(hitFlash / 0.85, 0, 1);
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = `rgba(255, 116, 154, ${0.08 + flash * 0.18})`;
    ctx.fillRect(x, y, size, size);
  }

  ctx.restore();

  ctx.strokeStyle = danger
    ? `rgba(255, 116, 154, ${0.62 + Math.sin(performance.now() * 0.012) * 0.14})`
    : "rgba(135, 225, 255, 0.72)";
  ctx.lineWidth = danger ? 3 : 2;
  beveledPath(ctx, x - 5, y - 5, size + 10, size + 10, 18);
  ctx.stroke();
}

function drawShotCores(ctx, run, data, x, y) {
  const maxCharges = Math.max(1, Math.floor(data.player.movement.recoilShotCharges ?? 1));
  const currentCharges = Math.max(0, Math.min(maxCharges, run.player.recoilShotCharges ?? maxCharges));
  const cooldownMax = Math.max(0.001, (data.player.movement.recoilShotCooldownMs ?? 180) / 1000);
  const cooldownProgress = run.player.recoilShotCooldownTimer > 0
    ? 1 - run.player.recoilShotCooldownTimer / cooldownMax
    : 1;

  for (let index = 0; index < maxCharges; index += 1) {
    const cx = x + index * 22;
    ctx.fillStyle = index < currentCharges ? "rgba(135, 225, 255, 0.95)" : "rgba(255, 255, 255, 0.1)";
    ctx.beginPath();
    ctx.arc(cx, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (index >= currentCharges && index === 0 && cooldownProgress < 1) {
      ctx.strokeStyle = "rgba(135, 225, 255, 0.82)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, y, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, cooldownProgress));
      ctx.stroke();
    }
  }
}

function getSelectedArmHud(run, data) {
  const weapons = ensureWeaponLoadoutState(run, data);
  const selectedSlot = weapons.selectedSlot === "melee" ? "melee" : weapons.selectedSide === "right" ? "right" : "left";
  if (selectedSlot === "melee") {
    return {
      weapons,
      side: "melee",
      arm: { modules: [], reloadTimer: 0, reloadDuration: 0 },
      stats: {
        label: "BREACH TOOL",
        type: "melee",
        melee: true,
        equipped: false,
        ammoType: "melee",
        magazineSize: 0,
        reloadDuration: 0,
      },
      magazine: 0,
      reserve: 0,
    };
  }
  const side = selectedSlot;
  const arm = weapons.arms[side];
  const stats = computeArmWeaponStats(data, arm);
  return {
    weapons,
    side,
    arm,
    stats,
    magazine: Math.max(0, Math.floor(arm.magazine ?? 0)),
    reserve: Math.max(0, Math.floor(weapons.reserveAmmo?.[stats.ammoType] ?? 0)),
  };
}

function drawArmSlotChip(ctx, theme, label, active, x, y) {
  drawBeveledPanel(ctx, theme, x, y, 64, 28, {
    cut: 7,
    fill: active ? "rgba(135, 225, 255, 0.24)" : "rgba(8, 12, 18, 0.46)",
    stroke: active ? "rgba(135,225,255,0.62)" : "rgba(255,255,255,0.14)",
    innerLines: false,
  });
  ctx.fillStyle = active ? "#f5f8fb" : theme.textDim;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(label, x + 16, y + 18);
}

function drawWeaponHudV3(ctx, run, data, theme) {
  const hud = getSelectedArmHud(run, data);
  const x = 24;
  const y = 132;
  const width = 314;
  const height = 108;
  const reloadRatio = (hud.arm.reloadTimer ?? 0) > 0
    ? 1 - clamp((hud.arm.reloadTimer ?? 0) / Math.max(0.001, hud.arm.reloadDuration || hud.stats.reloadDuration), 0, 1)
    : 1;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(4, 10, 16, 0.58)",
    stroke: "rgba(255,255,255,0.2)",
    innerLines: false,
  });

  ctx.fillStyle = "rgba(245,248,251,0.66)";
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText("WEAPON SLOTS", x + 18, y + 18);

  drawArmSlotChip(ctx, theme, "1 LEFT", hud.side === "left", x + 16, y + 28);
  drawArmSlotChip(ctx, theme, "2 RIGHT", hud.side === "right", x + 88, y + 28);
  drawArmSlotChip(ctx, theme, "3 TOOL", hud.side === "melee", x + 160, y + 28);

  ctx.fillStyle = theme.textMain;
  ctx.font = "800 16px 'Segoe UI', sans-serif";
  ctx.fillText(hud.stats.melee ? hud.stats.label : hud.stats.equipped ? hud.stats.label : "NO WEAPON", x + 236, y + 48);

  ctx.fillStyle = hud.stats.melee ? theme.accent : hud.magazine > 0 ? "#f5f8fb" : "#ff9fb4";
  ctx.font = "900 28px 'Segoe UI', sans-serif";
  ctx.fillText(hud.stats.melee ? "HIT" : hud.stats.equipped ? `${hud.magazine}/${hud.stats.magazineSize}` : "--", x + 20, y + 82);

  ctx.fillStyle = theme.textDim;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(hud.stats.melee ? "ONE-HIT CRATE" : hud.stats.equipped ? `${hud.stats.ammoType.toUpperCase()} ${hud.reserve}` : "CRAFT / EQUIP", x + 104, y + 78);
  ctx.fillText(hud.stats.melee ? "LMB / V" : hud.stats.equipped ? ((hud.arm.reloadTimer ?? 0) > 0 ? "RELOAD" : "R RELOAD") : "EMPTY SLOT", x + 104, y + 94);

  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(x + 236, y + 64, 76, 7);
  ctx.fillStyle = hud.stats.melee ? theme.accent : !hud.stats.equipped ? "rgba(255,255,255,0.16)" : (hud.arm.reloadTimer ?? 0) > 0 ? theme.accent : theme.accentSecondary;
  ctx.fillRect(x + 236, y + 64, 76 * reloadRatio, 7);

  const moduleLabels = hud.stats.equipped
    ? (hud.arm.modules || []).slice(0, 3).map((moduleId) => data.weaponModules?.[moduleId]?.shortLabel || moduleId.slice(0, 3).toUpperCase())
    : [];
  moduleLabels.forEach((label, index) => {
    const chipX = x + 236 + index * 26;
    drawBeveledPanel(ctx, theme, chipX, y + 78, 34, 20, {
      cut: 5,
      fill: "rgba(255,255,255,0.06)",
      stroke: "rgba(255,255,255,0.12)",
      innerLines: false,
    });
    ctx.fillStyle = theme.textDim;
    ctx.font = "800 9px 'Segoe UI', sans-serif";
    ctx.fillText(label, chipX + 5, y + 92);
  });
}

function drawCharacterStatusHudV3(ctx, state, data) {
  const run = state.run;
  const x = 24;
  const y = 22;
  const portraitSize = 94;
  const hpRatio = clamp(run.hp / (data.player.maxHp || 100), 0, 1);

  ctx.save();
  ctx.fillStyle = "rgba(4, 10, 16, 0.3)";
  beveledPath(ctx, x - 9, y - 9, portraitSize + 18, portraitSize + 18, 20);
  ctx.fill();
  ctx.restore();

  drawEmotionSheetPortrait(ctx, data, getEmotionPortraitIndex(run, data), x, y, portraitSize);
  drawPortraitHpVeil(ctx, hpRatio, x, y, portraitSize, run.player.invulnTimer ?? 0);
}


function drawActionClusterV3(ctx, theme, layout) {
  const labels = [
    { x: layout.actions.moveX, y: layout.actions.moveY, text: "A D" },
    { x: layout.actions.dashX, y: layout.actions.dashY, text: "Shift" },
    { x: layout.actions.jumpX, y: layout.actions.jumpY, text: "Space" },
    { x: layout.actions.crouchX, y: layout.actions.crouchY, text: "S / ↓" },
    { x: layout.actions.useX, y: layout.actions.useY, text: "↑ / E" },
  ];

  labels.forEach((label) => {
    ctx.fillStyle = theme.textDim;
    ctx.font = "11px 'Segoe UI', sans-serif";
    ctx.fillText(label.text, label.x, label.y);
  });
}

function drawSceneToastV3(ctx, state, theme, layout) {
  drawBeveledPanel(ctx, theme, layout.toast.x - 18, layout.toast.y - 22, layout.toast.width + 32, 52, {
    cut: 12,
    fill: "rgba(8, 12, 18, 0.3)",
    stroke: "rgba(255,255,255,0.1)",
    innerLines: false,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText("탐사", layout.toast.x, layout.toast.y - 2);

  ctx.fillStyle = theme.textMain;
  ctx.font = "12px 'Segoe UI', sans-serif";
  wrapText(
    ctx,
    state.statusText,
    layout.toast.x,
    layout.toast.y + 16,
    layout.toast.width,
    16,
    theme.textMain,
    "12px 'Segoe UI', sans-serif",
  );
}

function drawStatusPortraitV3(ctx, data, layout) {
  drawPortraitAsset(ctx, data, layout.portrait.x, layout.portrait.y, layout.portrait.radius);
}

function getMapLevelSummary(data, run, levelId) {
  const summaries = data.levelSummaries || [];
  const summary = summaries.find((entry) => entry.id === levelId) || null;
  const currentLevelId = run?.currentLevelId || data.currentLevelId || data.defaultLevelId;
  if (levelId === currentLevelId) {
    return {
      ...summary,
      id: levelId,
      label: data.levelLabel || data.label || summary?.label || levelId,
      map: data.map || summary?.map,
      world: {
        width: data.world?.width ?? summary?.world?.width ?? 1280,
        height: data.world?.height ?? summary?.world?.height ?? 720,
        groundY: data.world?.groundY ?? summary?.world?.groundY ?? 0,
      },
      platforms: data.platforms || summary?.platforms || [],
      braceWalls: data.braceWalls || summary?.braceWalls || [],
      lootCrates: run?.lootCrates || summary?.lootCrates || [],
      humanoidEnemies: run?.humanoidEnemies || summary?.humanoidEnemies || [],
      routeExits: data.routeExits || summary?.routeExits || [],
      extractionGate: data.extractionGate ?? summary?.extractionGate ?? null,
    };
  }
  return summary || {
    id: levelId,
    label: levelId,
    map: null,
    routeExits: [],
    extractionGate: null,
  };
}

function getMapRooms(summary) {
  if (Array.isArray(summary?.map?.rooms) && summary.map.rooms.length) {
    return summary.map.rooms;
  }
  return [{
    id: "main",
    label: summary?.label || summary?.id || "Room",
    x: 0,
    y: 0,
    width: 180,
    height: 82,
  }];
}

function getLevelMapCenter(summary) {
  const rooms = getMapRooms(summary);
  const bounds = rooms.reduce((acc, room) => ({
    minX: Math.min(acc.minX, room.x),
    minY: Math.min(acc.minY, room.y),
    maxX: Math.max(acc.maxX, room.x + room.width),
    maxY: Math.max(acc.maxY, room.y + room.height),
  }), {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  });
  return {
    x: (bounds.minX + bounds.maxX) * 0.5,
    y: (bounds.minY + bounds.maxY) * 0.5,
  };
}

function getRunMapSummaries(data, run) {
  const discoveredIds = new Set(run.map?.discoveredLevelIds || [run.currentLevelId || data.currentLevelId]);
  discoveredIds.add(run.currentLevelId || data.currentLevelId || data.defaultLevelId);
  return [...discoveredIds].map((levelId) => getMapLevelSummary(data, run, levelId));
}

function getRunMapBounds(summaries) {
  return summaries.flatMap((summary) => getMapRooms(summary)).reduce((acc, room) => ({
    minX: Math.min(acc.minX, room.x),
    minY: Math.min(acc.minY, room.y),
    maxX: Math.max(acc.maxX, room.x + room.width),
    maxY: Math.max(acc.maxY, room.y + room.height),
  }), {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  });
}

function drawCurrentMapChip(ctx, state, data, theme) {
  const run = state.run;
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const summary = getMapLevelSummary(data, run, currentLevelId);
  const x = 140;
  const y = 26;
  const width = 258;
  const height = 48;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: "rgba(4, 10, 16, 0.48)",
    stroke: "rgba(255,255,255,0.16)",
    innerLines: false,
  });

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillText("MAP", x + 20, y + 18);
  ctx.fillStyle = theme.textMain;
  ctx.font = "700 15px 'Segoe UI', sans-serif";
  ctx.fillText(summary.label || currentLevelId, x + 20, y + 36);
  ctx.fillStyle = theme.textMute;
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.fillText("M", x + width - 38, y + 29);
}

function drawHudPanelLabel(ctx, theme, label, x, y) {
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText(label, x, y);
}

function drawMeterBarV4(ctx, theme, x, y, width, label, value, color, options = {}) {
  const safeValue = clamp(value, 0, 1);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(x, y, width, 9);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * safeValue, 9);
  ctx.strokeStyle = options.active ? "rgba(255,255,255,0.38)" : "rgba(255,255,255,0.14)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, 9);
  ctx.fillStyle = options.active ? "#f5f8fb" : theme.textDim;
  ctx.font = "800 10px 'Segoe UI', sans-serif";
  ctx.fillText(label, x, y - 6);
}

function drawOperatorHudV4(ctx, state, data, theme) {
  const run = state.run;
  const x = 24;
  const y = 22;
  const width = 386;
  const height = 142;
  const portraitSize = 84;
  const status = getCharacterHudStatus(run);
  const focusValue = clamp((run.focus ?? run.focusMax ?? 100) / Math.max(1, run.focusMax ?? 100), 0, 1);
  const heatColor = getHeatHudColor(run, "#87e1ff", "#729cff");

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(4, 10, 16, 0.56)",
    stroke: "rgba(255,255,255,0.16)",
    innerLines: false,
  });

  drawEmotionSheetPortrait(ctx, data, getEmotionPortraitIndex(run, data), x + 18, y + 22, portraitSize);
  const maxHp = Math.max(1, run.maxHp || data.player.maxHp || 100);
  const maxBattery = Math.max(1, run.maxBattery || data.player.maxBattery || 100);
  drawPortraitHpVeil(ctx, clamp(run.hp / maxHp, 0, 1), x + 18, y + 22, portraitSize, run.player.invulnTimer ?? 0);

  drawHudPanelLabel(ctx, theme, "TYPE-07A", x + 124, y + 28);
  ctx.fillStyle = status.color;
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(status.label, x + 124, y + 52);

  drawMeterBarV4(ctx, theme, x + 124, y + 76, 224, "HP", run.hp / maxHp, "#fbfefe", {
    active: run.hp / maxHp <= 0.3,
  });
  drawMeterBarV4(ctx, theme, x + 124, y + 104, 224, "HEAT", focusValue, heatColor, {
    active: run.focusActive || run.focusDepleted,
  });
  drawMeterBarV4(ctx, theme, x + 124, y + 132, 152, "BAT", run.battery / maxBattery, theme.accentSecondary);
}

function drawWeaponHudV4(ctx, run, data, theme) {
  const hud = getSelectedArmHud(run, data);
  const x = 926;
  const y = 556;
  const width = 330;
  const height = 138;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(4, 10, 16, 0.62)",
    stroke: "rgba(255,255,255,0.18)",
    innerLines: false,
  });

  drawHudPanelLabel(ctx, theme, "WEAPON", x + 20, y + 24);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 18px 'Segoe UI', sans-serif";
  ctx.fillText(hud.stats.label, x + 20, y + 50);

  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 34px 'Segoe UI', sans-serif";
  ctx.fillText("∞", x + 20, y + 92);

  ctx.fillStyle = theme.textDim;
  ctx.font = "800 12px 'Segoe UI', sans-serif";
  ctx.fillText(`${hud.stats.ammoType.toUpperCase()} HEAT`, x + 122, y + 78);
  ctx.fillText("NO MAG", x + 122, y + 96);

  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(x + 122, y + 104, 176, 8);
  ctx.fillStyle = theme.accentSecondary;
  ctx.fillRect(x + 122, y + 104, 176, 8);

  drawArmSlotChip(ctx, theme, "1 LEFT", hud.side === "left", x + 194, y + 20);
  drawArmSlotChip(ctx, theme, "2 RIGHT", hud.side === "right", x + 262, y + 20);

  const moduleLabels = (hud.arm.modules || []).slice(0, 3).map((moduleId) => data.weaponModules?.[moduleId]?.shortLabel || moduleId.slice(0, 3).toUpperCase());
  moduleLabels.forEach((label, index) => {
    const chipX = x + 20 + index * 42;
    drawBeveledPanel(ctx, theme, chipX, y + 110, 34, 18, {
      cut: 5,
      fill: "rgba(255,255,255,0.06)",
      stroke: "rgba(255,255,255,0.12)",
      innerLines: false,
    });
    ctx.fillStyle = theme.textDim;
    ctx.font = "800 9px 'Segoe UI', sans-serif";
    ctx.fillText(label, chipX + 5, y + 123);
  });
}

function drawNavigationHudV4(ctx, state, data, theme) {
  const run = state.run;
  const x = 934;
  const y = 216;
  const width = 298;
  const height = 204;
  const layout = {
    minimap: { x: x + width - 66, y: y + 72, radius: 46 },
    objective: { x: x + 22, y: y + 122, gap: 22 },
  };
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const summary = getMapLevelSummary(data, run, currentLevelId);

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 14,
    fill: "rgba(4, 10, 16, 0.52)",
    stroke: "rgba(255,255,255,0.16)",
    innerLines: false,
  });

  drawHudPanelLabel(ctx, theme, "ROUTE", x + 22, y + 24);
  ctx.fillStyle = theme.textMain;
  ctx.font = "900 16px 'Segoe UI', sans-serif";
  ctx.fillText(summary.label || currentLevelId, x + 22, y + 50);
  ctx.fillStyle = theme.textMute;
  ctx.font = "800 11px 'Segoe UI', sans-serif";
  ctx.fillText("M MAP", x + 22, y + 72);

  drawMiniMapV3(ctx, state, data, theme, layout);
  drawObjectiveCardV3(ctx, state, data, theme, layout);
}

function drawPromptHudV4(ctx, state, theme) {
  const run = state.run;
  const text = run.prompt || (run.noticeTimer > 0 ? run.message : "");
  if (!text) {
    return;
  }

  const x = 24;
  const y = 646;
  drawBeveledPanel(ctx, theme, x, y, 360, 42, {
    cut: 12,
    fill: "rgba(4, 10, 16, 0.46)",
    stroke: "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  ctx.fillStyle = run.prompt ? theme.accent : theme.textMain;
  ctx.font = "800 13px 'Segoe UI', sans-serif";
  ctx.fillText(text, x + 18, y + 26);
}

function drawMeterBarV5(ctx, theme, x, y, width, label, value, color, options = {}) {
  const safeValue = clamp(value, 0, 1);
  const height = options.height ?? 5;
  ctx.fillStyle = options.active ? "rgba(255,255,255,0.13)" : "rgba(255,255,255,0.06)";
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * safeValue, height);
  ctx.strokeStyle = options.active ? "rgba(255,255,255,0.32)" : "rgba(255,255,255,0.1)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);

  ctx.fillStyle = options.active ? "#f5f8fb" : theme.textDim;
  ctx.font = "800 8px 'Segoe UI', sans-serif";
  ctx.fillText(label, x, y - 4);
  if (options.valueText) {
    ctx.fillStyle = theme.textMute;
    ctx.font = "800 8px 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(options.valueText, x + width, y - 4);
    ctx.textAlign = "left";
  }
}

function drawQuickSlotIconV5(ctx, icon, x, y, color, scale = 1) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (icon === "med") {
    ctx.fillRect(-3, -11, 6, 22);
    ctx.fillRect(-11, -3, 22, 6);
  } else if (icon === "cell") {
    ctx.strokeRect(-7, -12, 14, 24);
    ctx.fillRect(-3, -16, 6, 3);
    ctx.fillRect(-4, -6, 8, 13);
  } else {
    ctx.beginPath();
    ctx.moveTo(-7, 11);
    ctx.lineTo(7, -11);
    ctx.lineTo(10, -7);
    ctx.lineTo(-4, 13);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-9, 13);
    ctx.lineTo(-2, 8);
    ctx.stroke();
  }
  ctx.restore();
}

function getQuickSlotItemsV5(run) {
  const inventoryItems = Array.isArray(run.inventory?.items) ? run.inventory.items : [];
  const slots = inventoryItems.slice(0, 3).map((item, index) => ({
    key: String(index + 3),
    label: (item.name || item.id || "ITEM").slice(0, 3).toUpperCase(),
    count: Math.max(1, Math.floor(item.quantity ?? 1)),
    icon: item.type === "medicine" || /med|kit|heal/i.test(item.name || item.id || "") ? "med" : "cell",
    active: true,
  }));
  const fallback = [
    { key: "3", label: "MED", count: 0, icon: "med", active: false },
    { key: "4", label: "BAT", count: 0, icon: "cell", active: false },
    { key: "5", label: "TOOL", count: 0, icon: "tool", active: false },
  ];
  while (slots.length < 3) {
    slots.push(fallback[slots.length]);
  }
  return slots;
}

function drawQuickSlotsHudV5(ctx, run, theme, x, y) {
  drawHudPanelLabel(ctx, theme, "ITEM", x, y - 8);
  getQuickSlotItemsV5(run).forEach((slot, index) => {
    const slotX = x + index * 38;
    const slotY = y;
    drawBeveledPanel(ctx, theme, slotX, slotY, 32, 36, {
      cut: 7,
      fill: slot.active ? "rgba(5, 12, 18, 0.34)" : "rgba(5, 12, 18, 0.18)",
      stroke: slot.active ? "rgba(147,234,255,0.28)" : "rgba(255,255,255,0.1)",
      innerLines: false,
    });
    ctx.fillStyle = slot.active ? "#f5f8fb" : theme.textMute;
    ctx.font = "900 9px 'Segoe UI', sans-serif";
    ctx.fillText(slot.key, slotX + 5, slotY + 11);
    drawQuickSlotIconV5(ctx, slot.icon, slotX + 16, slotY + 21, slot.active ? theme.textMain : "rgba(245,248,251,0.42)", 0.72);
    ctx.fillStyle = slot.active ? theme.accentSecondary : theme.textMute;
    ctx.font = "900 9px 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(String(slot.count), slotX + 28, slotY + 31);
    ctx.textAlign = "left";
  });
}

function drawOperatorHudV5(ctx, state, data, theme) {
  const run = state.run;
  const x = 22;
  const y = 618;
  const portraitSize = 48;
  const maxHp = Math.max(1, run.maxHp || data.player.maxHp || 100);
  const maxBattery = Math.max(1, run.maxBattery || data.player.maxBattery || 100);
  const hpRatio = clamp(run.hp / maxHp, 0, 1);
  const focusMax = Math.max(1, run.focusMax ?? 100);
  const focusValue = clamp((run.focus ?? focusMax) / focusMax, 0, 1);
  const heatColor = getHeatHudColor(run, "#87e1ff", "#68d8ec");
  const batteryRatio = clamp(run.battery / data.player.maxBattery, 0, 1);
  const momentum = clamp(run.player?.verticalMomentum ?? 0, 0, 1);
  const momentumStage = Math.max(0, Math.floor(run.player?.verticalMomentumStage ?? 0));

  drawBeveledPanel(ctx, theme, x, y, 376, 78, {
    cut: 14,
    fill: "rgba(3, 8, 13, 0.26)",
    stroke: "rgba(255,255,255,0.1)",
    innerLines: false,
  });

  drawEmotionSheetPortrait(ctx, data, getEmotionPortraitIndex(run, data), x + 14, y + 15, portraitSize);
  drawPortraitHpVeil(ctx, hpRatio, x + 14, y + 15, portraitSize, run.player.invulnTimer ?? 0);

  ctx.fillStyle = theme.textMute;
  ctx.font = "800 8px 'Segoe UI', sans-serif";
  ctx.fillText("ID: 00231", x + 76, y + 16);

  drawMeterBarV5(ctx, theme, x + 76, y + 32, 118, "HP", hpRatio, hpRatio <= 0.3 ? "#ff9fb4" : "#fbfefe", {
    active: hpRatio <= 0.3,
    valueText: `${Math.max(0, Math.round(run.hp))}/${maxHp}`,
  });
  drawMeterBarV5(ctx, theme, x + 76, y + 52, 118, "HEAT", focusValue, heatColor, {
    active: run.focusActive || run.focusDepleted,
    valueText: `${Math.round(run.focus ?? focusMax)}/${focusMax}`,
  });
  drawMeterBarV5(ctx, theme, x + 76, y + 72, 92, "LIGHT", batteryRatio, run.player.lightActive ? theme.accent : theme.accentSecondary, {
    active: run.player.lightActive,
    valueText: "INF",
  });
  if (momentum > 0.01) {
    const momentumColor = momentumStage >= 3
      ? "#f6e98a"
      : momentumStage >= 2
        ? "#93eaff"
        : "#8fe1ff";
    drawMeterBarV5(ctx, theme, x + 184, y + 72, 58, "MOM", momentum, momentumColor, {
      active: (run.player?.verticalMomentumFlashTimer ?? 0) > 0,
      valueText: `M${momentumStage}`,
    });
  }

  drawQuickSlotsHudV5(ctx, run, theme, x + 258, y + 34);
}

function drawWeaponSilhouetteV5(ctx, x, y, scale, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-36, -6);
  ctx.lineTo(20, -10);
  ctx.lineTo(42, -5);
  ctx.lineTo(22, 2);
  ctx.lineTo(-18, 4);
  ctx.lineTo(-24, 18);
  ctx.lineTo(-34, 18);
  ctx.lineTo(-30, 2);
  ctx.lineTo(-42, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(6, 2, 18, 5);
  ctx.restore();
}

function drawArmSlotChipV5(ctx, theme, label, active, x, y) {
  drawBeveledPanel(ctx, theme, x, y, 34, 18, {
    cut: 6,
    fill: active ? "rgba(135, 225, 255, 0.18)" : "rgba(8, 12, 18, 0.28)",
    stroke: active ? "rgba(135,225,255,0.48)" : "rgba(255,255,255,0.1)",
    innerLines: false,
  });
  ctx.fillStyle = active ? "#f5f8fb" : theme.textDim;
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, x + 17, y + 13);
  ctx.textAlign = "left";
}

function drawWeaponHudV5(ctx, run, data, theme) {
  const hud = getSelectedArmHud(run, data);
  const x = 1042;
  const y = 626;
  const width = 216;
  const height = 70;
  const heatMax = Math.max(1, run.focusMax ?? 100);
  const heatRatio = clamp((run.focus ?? heatMax) / heatMax, 0, 1);
  const heatColor = getHeatHudColor(run, theme.accentSecondary, theme.accentSecondary);

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 12,
    fill: "rgba(3, 8, 13, 0.34)",
    stroke: "rgba(255,255,255,0.11)",
    innerLines: false,
  });

  drawArmSlotChipV5(ctx, theme, "1", hud.side === "left", x + 12, y + 10);
  drawArmSlotChipV5(ctx, theme, "2", hud.side === "right", x + 52, y + 10);

  ctx.fillStyle = theme.textDim;
  ctx.font = "800 8px 'Segoe UI', sans-serif";
  ctx.fillText(hud.side === "left" ? "LEFT" : "RIGHT", x + 14, y + 40);

  ctx.fillStyle = theme.textMain;
  ctx.font = "900 12px 'Segoe UI', sans-serif";
  const weaponLabel = String(hud.stats.label || "WEAPON").toUpperCase();
  ctx.fillText(weaponLabel.length > 13 ? `${weaponLabel.slice(0, 12)}.` : weaponLabel, x + 88, y + 32);

  drawWeaponSilhouetteV5(ctx, x + 156, y + 22, 0.5, heatRatio > 0.08 ? "rgba(245,248,251,0.8)" : "rgba(255,159,180,0.82)");

  ctx.fillStyle = "#f5f8fb";
  ctx.font = "900 22px 'Segoe UI', sans-serif";
  ctx.fillText("∞", x + 14, y + 62);
  ctx.fillStyle = theme.textMute;
  ctx.font = "900 11px 'Segoe UI', sans-serif";
  ctx.fillText("HEAT", x + 42, y + 61);

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "800 8px 'Segoe UI', sans-serif";
  ctx.fillText(`${hud.stats.ammoType.toUpperCase()} NO MAG`, x + 88, y + 50);
  ctx.fillStyle = run.focusDepleted ? heatColor : theme.textDim;
  ctx.fillText(`HEAT ${Math.round(run.focus ?? heatMax)}/${heatMax}`, x + 88, y + 63);

  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(x + 154, y + 58, 42, 4);
  ctx.fillStyle = run.focusDepleted ? heatColor : (heatRatio > 0.08 ? theme.accentSecondary : "#ff9fb4");
  ctx.fillRect(x + 154, y + 58, 42 * heatRatio, 4);
}

function drawCompassHudV5(ctx, state, data, theme) {
  const run = state.run;
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const summary = getMapLevelSummary(data, run, currentLevelId);
  const x = 482;
  const y = 18;
  const width = 316;
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + 24);
  ctx.lineTo(x + width, y + 24);
  ctx.stroke();
  for (let index = 0; index <= 16; index += 1) {
    const tickX = x + (width / 16) * index;
    const tall = index % 4 === 0;
    ctx.beginPath();
    ctx.moveTo(tickX, y + (tall ? 16 : 20));
    ctx.lineTo(tickX, y + 24);
    ctx.stroke();
  }
  ctx.fillStyle = theme.textDim;
  ctx.font = "900 11px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("W", x + 52, y + 10);
  ctx.fillText("N", x + width * 0.5, y + 10);
  ctx.fillText("E", x + width - 52, y + 10);
  ctx.fillStyle = theme.accentSecondary;
  ctx.fillText(String(summary.label || currentLevelId).toUpperCase().slice(0, 16), x + width * 0.5, y + 46);
  ctx.fillStyle = theme.textMute;
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.fillText(`DAY ${Math.max(1, Math.floor(run.day || 1))} · ${getRunTimePhaseLabel(run)}`, x + width * 0.5, y + 62);
  const visionPressure = getVisionPressure(run, data);
  if (visionPressure > 0) {
    const barX = x + width * 0.5 - 58;
    const barY = y + 70;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(barX, barY, 116, 4);
    ctx.fillStyle = run.player.lightActive ? theme.accent : theme.accentSecondary;
    ctx.fillRect(barX, barY, 116 * clamp(1 - visionPressure * 0.72, 0.18, 1), 4);
    ctx.fillStyle = run.player.lightActive ? theme.accent : theme.textMute;
    ctx.font = "900 8px 'Segoe UI', sans-serif";
    ctx.fillText(run.player.lightActive ? "LIGHT ASSIST" : "VISION CLOSING", x + width * 0.5, y + 84);
  }
  const timeInfo = getRunTimePressureInfo(run, data);
  ctx.fillStyle = "rgba(3, 8, 13, 0.58)";
  ctx.fillRect(x + 78, y + 52, width - 156, 60);
  ctx.fillStyle = theme.textMute;
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.fillText(`DAY ${Math.max(1, Math.floor(run.day || 1))} · ${getRunTimePhaseLabel(run)} · ${formatRunClock(run.time)}`, x + width * 0.5, y + 64);
  ctx.fillStyle = timeInfo.urgent ? theme.accent : theme.textMute;
  ctx.font = "900 9px 'Segoe UI', sans-serif";
  ctx.fillText(timeInfo.label, x + width * 0.5, y + 78);
  const timeBarX = x + width * 0.5 - 58;
  const timeBarY = y + 84;
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(timeBarX, timeBarY, 116, 4);
  ctx.fillStyle = timeInfo.urgent ? theme.accent : theme.accentSecondary;
  ctx.fillRect(timeBarX, timeBarY, 116 * clamp(timeInfo.progress, 0, 1), 4);
  if (visionPressure > 0) {
    const visionBarX = x + width * 0.5 - 58;
    const visionBarY = y + 96;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(visionBarX, visionBarY, 116, 4);
    ctx.fillStyle = run.player.lightActive ? theme.accent : theme.accentSecondary;
    ctx.fillRect(visionBarX, visionBarY, 116 * clamp(1 - visionPressure * 0.72, 0.18, 1), 4);
    ctx.fillStyle = run.player.lightActive ? theme.accent : theme.textMute;
    ctx.font = "900 8px 'Segoe UI', sans-serif";
    ctx.fillText(run.player.lightActive ? "LIGHT ASSIST" : "VISION CLOSING", x + width * 0.5, y + 110);
  }
  ctx.restore();
}

function drawPromptHudV5(ctx, state, theme) {
  const run = state.run;
  const text = run.prompt || (run.noticeTimer > 0 ? run.message : "");
  if (!text && !run.focusActive && !run.focusDepleted) {
    return;
  }
  const label = text || (run.focusDepleted ? "HEAT FAILURE" : "RMB HEAT");
  const x = 544;
  const y = 662;
  drawBeveledPanel(ctx, theme, x, y, 192, 28, {
    cut: 9,
    fill: "rgba(3, 8, 13, 0.28)",
    stroke: run.focusActive ? "rgba(135,225,255,0.36)" : "rgba(255,255,255,0.12)",
    innerLines: false,
  });
  ctx.fillStyle = text ? theme.accent : (run.focusDepleted ? "#ff9fb4" : theme.accentSecondary);
  ctx.font = "900 10px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label, x + 96, y + 18);
  ctx.textAlign = "left";
}

function drawMapRoom(ctx, theme, room, transform, stateStyle, label) {
  const x = transform.x(room.x);
  const y = transform.y(room.y);
  const width = room.width * transform.scale;
  const height = room.height * transform.scale;

  ctx.save();
  beveledPath(ctx, x, y, width, height, 10);
  ctx.fillStyle = stateStyle.fill;
  ctx.fill();
  ctx.strokeStyle = stateStyle.stroke;
  ctx.lineWidth = stateStyle.lineWidth;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = stateStyle.text;
  ctx.font = stateStyle.font;
  ctx.textAlign = "center";
  ctx.fillText(label || room.label || room.id, x + width * 0.5, y + height * 0.5 + 5);
  ctx.textAlign = "left";
}

function drawMapExtractionIcon(ctx, theme, room, transform, dimmed = false) {
  const x = transform.x(room.x + room.width) - 18;
  const y = transform.y(room.y) + 18;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = dimmed ? "rgba(231,244,126,0.34)" : "rgba(231,244,126,0.82)";
  ctx.fillRect(-5, -5, 10, 10);
  ctx.strokeStyle = "rgba(255,255,255,0.42)";
  ctx.lineWidth = 1;
  ctx.strokeRect(-7, -7, 14, 14);
  ctx.restore();
}

function createLevelLayoutTransform(data, x, y, width, height) {
  const worldWidth = Math.max(1, Number(data.world?.width ?? 1280));
  const worldHeight = Math.max(1, Number(data.world?.height ?? 720));
  const padding = 18;
  const scale = Math.min((width - padding * 2) / worldWidth, (height - padding * 2) / worldHeight);
  const drawWidth = worldWidth * scale;
  const drawHeight = worldHeight * scale;
  const offsetX = x + (width - drawWidth) * 0.5;
  const offsetY = y + (height - drawHeight) * 0.5;
  return {
    scale,
    offsetX,
    offsetY,
    drawWidth,
    drawHeight,
    worldWidth,
    worldHeight,
    x: (value) => offsetX + value * scale,
    y: (value) => offsetY + value * scale,
    w: (value) => value * scale,
    h: (value) => value * scale,
  };
}

function drawLevelLayoutRect(ctx, transform, rect, fill, stroke = null, lineWidth = 1) {
  const x = transform.x(rect.x);
  const y = transform.y(rect.y);
  const width = Math.max(1, transform.w(rect.width));
  const height = Math.max(1, transform.h(rect.height));
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, width, height);
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(x, y, width, height);
  }
}

function getExploredMapCells(run, levelId) {
  const entries = run.map?.exploredCellsByLevel?.[levelId] || [];
  return new Set(entries);
}

function isRectExplored(rect, exploredCells) {
  if (!exploredCells.size) {
    return false;
  }
  const left = Math.floor(rect.x / MAP_EXPLORE_CELL_SIZE);
  const right = Math.floor((rect.x + rect.width) / MAP_EXPLORE_CELL_SIZE);
  const top = Math.floor(rect.y / MAP_EXPLORE_CELL_SIZE);
  const bottom = Math.floor((rect.y + rect.height) / MAP_EXPLORE_CELL_SIZE);
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      if (exploredCells.has(`${x},${y}`)) {
        return true;
      }
    }
  }
  return false;
}

function drawExploredMapCells(ctx, transform, exploredCells) {
  if (!exploredCells.size) {
    return;
  }
  ctx.save();
  exploredCells.forEach((key) => {
    const [cellX, cellY] = key.split(",").map(Number);
    if (!Number.isFinite(cellX) || !Number.isFinite(cellY)) {
      return;
    }
    const x = transform.x(cellX * MAP_EXPLORE_CELL_SIZE);
    const y = transform.y(cellY * MAP_EXPLORE_CELL_SIZE);
    const size = MAP_EXPLORE_CELL_SIZE * transform.scale;
    ctx.fillStyle = "rgba(226, 235, 232, 0.075)";
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, size, size);
  });
  ctx.restore();
}

function getCurrentMapDestination(run, data, discoveredRouteIds, exploredCells) {
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const playerCenter = {
    x: run.player.x + run.player.width * 0.5,
    y: run.player.y + run.player.height * 0.5,
  };
  const candidates = (data.routeExits || [])
    .filter((routeExit) => discoveredRouteIds.has(`${currentLevelId}:${routeExit.id}`))
    .map((routeExit) => ({
      kind: "route",
      label: routeExit.label || "ROUTE",
      targetLabel: routeExit.toLevelId || routeExit.label || "NEXT",
      x: routeExit.x + routeExit.width * 0.5,
      y: routeExit.y + routeExit.height * 0.5,
      rect: routeExit,
    }));
  if (data.extractionGate) {
    const gate = data.extractionGate;
    if (isRectExplored(gate, exploredCells)) {
      candidates.push({
        kind: "extract",
        label: "EXTRACT",
        targetLabel: "EXTRACT",
        x: gate.x + gate.width * 0.5,
        y: gate.y + gate.height * 0.5,
        rect: gate,
      });
    }
  }
  candidates.sort((left, right) => (
    Math.hypot(left.x - playerCenter.x, left.y - playerCenter.y)
    - Math.hypot(right.x - playerCenter.x, right.y - playerCenter.y)
  ));
  return candidates[0] || null;
}

function drawMapDirectionLine(ctx, theme, transform, run, destination) {
  if (!destination) {
    return;
  }
  const playerX = run.player.x + run.player.width * 0.5;
  const playerY = run.player.y + run.player.height * 0.5;
  const startX = transform.x(playerX);
  const startY = transform.y(playerY);
  const endX = transform.x(destination.x);
  const endY = transform.y(destination.y);
  const angle = Math.atan2(endY - startY, endX - startX);

  ctx.save();
  ctx.strokeStyle = destination.kind === "extract" ? "rgba(231,244,126,0.55)" : "rgba(147,234,255,0.5)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 7]);
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.translate(endX, endY);
  ctx.rotate(angle);
  ctx.fillStyle = destination.kind === "extract" ? theme.accent : theme.accentSecondary;
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-7, -6);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-7, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function getLevelRuntimeForMap(data, run, levelId) {
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const summary = getMapLevelSummary(data, run, levelId);
  const savedState = run.levelStates?.[levelId] || null;
  if (levelId === currentLevelId) {
    return {
      ...summary,
      lootCrates: run.lootCrates || summary.lootCrates || [],
      humanoidEnemies: run.humanoidEnemies || summary.humanoidEnemies || [],
    };
  }
  return {
    ...summary,
    lootCrates: savedState?.lootCrates || summary.lootCrates || [],
    humanoidEnemies: savedState?.humanoidEnemies || summary.humanoidEnemies || [],
  };
}

function createRoomLevelTransform(levelData, roomScreen) {
  const worldWidth = Math.max(1, Number(levelData.world?.width ?? 1280));
  const worldHeight = Math.max(1, Number(levelData.world?.height ?? 720));
  const padding = Math.max(5, Math.min(roomScreen.width, roomScreen.height) * 0.06);
  const scale = Math.min((roomScreen.width - padding * 2) / worldWidth, (roomScreen.height - padding * 2) / worldHeight);
  const drawWidth = worldWidth * scale;
  const drawHeight = worldHeight * scale;
  const offsetX = roomScreen.x + (roomScreen.width - drawWidth) * 0.5;
  const offsetY = roomScreen.y + (roomScreen.height - drawHeight) * 0.5;
  return {
    scale,
    offsetX,
    offsetY,
    drawWidth,
    drawHeight,
    worldWidth,
    worldHeight,
    x: (value) => offsetX + value * scale,
    y: (value) => offsetY + value * scale,
    w: (value) => value * scale,
    h: (value) => value * scale,
  };
}

function getRoomBounds(rooms) {
  return rooms.reduce((acc, room) => ({
    minX: Math.min(acc.minX, room.x),
    minY: Math.min(acc.minY, room.y),
    maxX: Math.max(acc.maxX, room.x + room.width),
    maxY: Math.max(acc.maxY, room.y + room.height),
  }), {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  });
}

function createWorldMapNodeFromSummary(summary) {
  const rooms = getMapRooms(summary);
  const bounds = getRoomBounds(rooms);
  return {
    id: summary?.id || "level",
    levelId: summary?.id || "level",
    x: Number.isFinite(bounds.minX) ? bounds.minX : 0,
    y: Number.isFinite(bounds.minY) ? bounds.minY : 0,
    width: Number.isFinite(bounds.maxX - bounds.minX) ? Math.max(72, bounds.maxX - bounds.minX) : 180,
    height: Number.isFinite(bounds.maxY - bounds.minY) ? Math.max(52, bounds.maxY - bounds.minY) : 82,
  };
}

function normalizeWorldMapNode(node, summary) {
  const fallback = createWorldMapNodeFromSummary(summary || { id: node?.levelId || node?.id || "level" });
  const levelId = node?.levelId || node?.id || fallback.levelId;
  return {
    id: node?.id || levelId,
    levelId,
    x: Number.isFinite(node?.x) ? node.x : fallback.x,
    y: Number.isFinite(node?.y) ? node.y : fallback.y,
    width: Number.isFinite(node?.width) ? Math.max(48, node.width) : fallback.width,
    height: Number.isFinite(node?.height) ? Math.max(42, node.height) : fallback.height,
  };
}

function getWorldMapNodes(data) {
  const summaries = data.levelSummaries || [];
  const summaryById = new Map(summaries.map((summary) => [summary.id, summary]));
  const nodes = [];
  const seen = new Set();
  (Array.isArray(data.worldMap?.nodes) ? data.worldMap.nodes : []).forEach((node) => {
    const normalized = normalizeWorldMapNode(node, summaryById.get(node?.levelId || node?.id));
    nodes.push(normalized);
    seen.add(normalized.levelId);
  });
  summaries.forEach((summary) => {
    if (seen.has(summary.id)) {
      return;
    }
    nodes.push(createWorldMapNodeFromSummary(summary));
    seen.add(summary.id);
  });
  return nodes;
}

function getWorldMapEdges(data) {
  const summaries = data.levelSummaries || [];
  const edges = [];
  const seen = new Set();
  const pushEdge = (edge) => {
    if (!edge?.fromLevelId || !edge?.toLevelId) {
      return;
    }
    const routeId = edge.routeId || edge.routeExitId || "";
    const id = edge.id || `${edge.fromLevelId}:${routeId || edge.toLevelId}`;
    const key = `${edge.fromLevelId}:${edge.toLevelId}:${routeId}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    edges.push({
      id,
      fromLevelId: edge.fromLevelId,
      toLevelId: edge.toLevelId,
      routeId,
    });
  };
  (Array.isArray(data.worldMap?.edges) ? data.worldMap.edges : []).forEach(pushEdge);
  summaries.forEach((summary) => {
    (summary.routeExits || []).forEach((routeExit) => {
      pushEdge({
        fromLevelId: summary.id,
        toLevelId: routeExit.toLevelId,
        routeId: routeExit.id,
      });
    });
  });
  return edges;
}

function getFullMapNodeBounds(nodes) {
  return nodes.reduce((acc, node) => ({
    minX: Math.min(acc.minX, node.x),
    minY: Math.min(acc.minY, node.y),
    maxX: Math.max(acc.maxX, node.x + node.width),
    maxY: Math.max(acc.maxY, node.y + node.height),
  }), {
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
  });
}

function createFullMapTransform(bounds, x, y, width, height, overlay = {}) {
  const safeWidth = Math.max(1, bounds.maxX - bounds.minX);
  const safeHeight = Math.max(1, bounds.maxY - bounds.minY);
  const zoom = clamp(Number(overlay.zoom ?? 1), 0.55, 3.25);
  const baseScale = Math.min(width / (safeWidth + 96), height / (safeHeight + 96));
  const scale = baseScale * zoom;
  const panX = Number.isFinite(overlay.panX) ? overlay.panX : 0;
  const panY = Number.isFinite(overlay.panY) ? overlay.panY : 0;
  const offsetX = x + width * 0.5 + panX - (bounds.minX + safeWidth * 0.5) * scale;
  const offsetY = y + height * 0.5 + panY - (bounds.minY + safeHeight * 0.5) * scale;
  return {
    scale,
    zoom,
    x: (value) => offsetX + value * scale,
    y: (value) => offsetY + value * scale,
    w: (value) => value * scale,
    h: (value) => value * scale,
  };
}

function getWorldMapNodeScreenRect(node, fullTransform) {
  return {
    x: fullTransform.x(node.x),
    y: fullTransform.y(node.y),
    width: fullTransform.w(node.width),
    height: fullTransform.h(node.height),
  };
}

function getPrimaryRoomScreenRect(summary, fullTransform) {
  const node = createWorldMapNodeFromSummary(summary);
  return {
    room: getMapRooms(summary)[0],
    ...getWorldMapNodeScreenRect(node, fullTransform),
  };
}

function drawLevelContentInsideRoom(ctx, theme, levelData, run, levelId, roomScreen, options = {}) {
  const currentLevelId = run.currentLevelId || levelData.id;
  const current = levelId === currentLevelId;
  const exploredCells = getExploredMapCells(run, levelId);
  const transform = createRoomLevelTransform(levelData, roomScreen);

  drawBeveledPanel(ctx, theme, roomScreen.x, roomScreen.y, roomScreen.width, roomScreen.height, {
    cut: Math.max(8, Math.min(roomScreen.width, roomScreen.height) * 0.07),
    fill: current ? "rgba(7, 16, 22, 0.9)" : "rgba(7, 12, 17, 0.72)",
    stroke: current ? "rgba(147,234,255,0.84)" : "rgba(255,255,255,0.18)",
    innerLines: false,
  });

  ctx.save();
  ctx.beginPath();
  ctx.rect(roomScreen.x + 5, roomScreen.y + 5, roomScreen.width - 10, roomScreen.height - 10);
  ctx.clip();
  ctx.fillStyle = "rgba(5, 9, 13, 0.92)";
  ctx.fillRect(transform.offsetX, transform.offsetY, transform.drawWidth, transform.drawHeight);
  drawExploredMapCells(ctx, transform, exploredCells);

  if (Number.isFinite(levelData.world?.groundY) && isRectExplored({
    x: 0,
    y: levelData.world.groundY - MAP_EXPLORE_CELL_SIZE * 0.5,
    width: levelData.world.width,
    height: MAP_EXPLORE_CELL_SIZE,
  }, exploredCells)) {
    ctx.strokeStyle = "rgba(231,244,126,0.22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(transform.offsetX, transform.y(levelData.world.groundY));
    ctx.lineTo(transform.offsetX + transform.drawWidth, transform.y(levelData.world.groundY));
    ctx.stroke();
  }

  (levelData.platforms || []).forEach((platform) => {
    if (!isRectExplored(platform, exploredCells)) {
      return;
    }
    const solid = platform.height >= 100;
    drawLevelLayoutRect(
      ctx,
      transform,
      platform,
      solid ? "rgba(92, 115, 124, 0.78)" : "rgba(220, 231, 236, 0.56)",
      solid ? "rgba(255,255,255,0.22)" : "rgba(255,255,255,0.36)",
      1,
    );
  });

  (levelData.braceWalls || []).forEach((wall) => {
    if (!isRectExplored(wall, exploredCells)) {
      return;
    }
    drawLevelLayoutRect(ctx, transform, wall, "rgba(147,234,255,0.18)", "rgba(147,234,255,0.5)", 1);
  });

  (levelData.routeExits || []).forEach((routeExit) => {
    const routeKey = `${levelId}:${routeExit.id}`;
    const known = options.discoveredRouteIds?.has(routeKey);
    const explored = isRectExplored(routeExit, exploredCells);
    if (!known && !explored) {
      return;
    }
    const targetKnown = known && run.map?.visitedLevelIds?.includes(routeExit.toLevelId);
    drawLevelLayoutMarker(
      ctx,
      theme,
      transform,
      routeExit.x + routeExit.width * 0.5,
      routeExit.y + routeExit.height * 0.5,
      targetKnown ? routeExit.toLevelId : "ROUTE",
      known ? "rgba(147,234,255,0.86)" : "rgba(231,244,126,0.6)",
      {
        fill: "rgba(5, 10, 15, 0.82)",
        textColor: known ? theme.accentSecondary : theme.accent,
      },
    );
  });

  if (levelData.extractionGate && isRectExplored(levelData.extractionGate, exploredCells)) {
    const gate = levelData.extractionGate;
    drawLevelLayoutMarker(ctx, theme, transform, gate.x + gate.width * 0.5, gate.y + gate.height * 0.5, "EXTRACT", "rgba(231,244,126,0.9)", {
      fill: "rgba(28, 31, 12, 0.82)",
      textColor: theme.accent,
    });
  }

  if (current) {
    const destination = getCurrentMapDestination(run, levelData, options.discoveredRouteIds || new Set(), exploredCells);
    drawMapDirectionLine(ctx, theme, transform, run, destination);
    const player = run.player;
    const markerX = transform.x(player.x + player.width * 0.5);
    const markerY = transform.y(player.y + player.height * 0.5);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(markerX + (player.facing || 1) * 8, markerY);
    ctx.lineTo(markerX - (player.facing || 1) * 5, markerY - 5);
    ctx.lineTo(markerX - (player.facing || 1) * 2, markerY);
    ctx.lineTo(markerX - (player.facing || 1) * 5, markerY + 5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(147,234,255,0.95)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(transform.offsetX, transform.offsetY, transform.drawWidth, transform.drawHeight);
  ctx.restore();

  ctx.fillStyle = current ? theme.textMain : theme.textDim;
  ctx.font = current ? "700 13px 'Segoe UI', sans-serif" : "700 12px 'Segoe UI', sans-serif";
  ctx.fillText(levelData.label || levelId, roomScreen.x + 14, roomScreen.y + 22);
}

function isWorldMapEdgeKnown(edge, run, discoveredRouteIds, visitedIds) {
  if (visitedIds.has(edge.fromLevelId) && visitedIds.has(edge.toLevelId)) {
    return true;
  }
  return Boolean(edge.routeId && discoveredRouteIds.has(`${edge.fromLevelId}:${edge.routeId}`));
}

function isWorldMapNodeAdjacentToKnownRoute(node, edges, run, discoveredRouteIds, visitedIds) {
  return edges.some((edge) => (
    edge.toLevelId === node.levelId
    && visitedIds.has(edge.fromLevelId)
    && isWorldMapEdgeKnown(edge, run, discoveredRouteIds, visitedIds)
  ));
}

function drawWorldMapEdge(ctx, theme, edge, nodeByLevelId, transform, known) {
  const from = nodeByLevelId.get(edge.fromLevelId);
  const to = nodeByLevelId.get(edge.toLevelId);
  if (!from || !to) {
    return;
  }
  const fromRect = getWorldMapNodeScreenRect(from, transform);
  const toRect = getWorldMapNodeScreenRect(to, transform);
  ctx.save();
  ctx.strokeStyle = known ? "rgba(147,234,255,0.52)" : "rgba(255,255,255,0.12)";
  ctx.lineWidth = known ? 2.5 : 1.5;
  if (!known) {
    ctx.setLineDash([6, 9]);
  }
  ctx.beginPath();
  ctx.moveTo(fromRect.x + fromRect.width * 0.5, fromRect.y + fromRect.height * 0.5);
  ctx.lineTo(toRect.x + toRect.width * 0.5, toRect.y + toRect.height * 0.5);
  ctx.stroke();
  ctx.restore();
}

function drawUnknownWorldMapNode(ctx, theme, node, transform, adjacentKnown = false) {
  const rect = getWorldMapNodeScreenRect(node, transform);
  ctx.save();
  beveledPath(ctx, rect.x, rect.y, rect.width, rect.height, Math.max(8, Math.min(rect.width, rect.height) * 0.08));
  ctx.fillStyle = adjacentKnown ? "rgba(12, 20, 25, 0.62)" : "rgba(9, 12, 16, 0.36)";
  ctx.fill();
  ctx.strokeStyle = adjacentKnown ? "rgba(147,234,255,0.34)" : "rgba(255,255,255,0.12)";
  ctx.lineWidth = adjacentKnown ? 1.5 : 1;
  ctx.setLineDash(adjacentKnown ? [7, 6] : [4, 8]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.rect(rect.x + 6, rect.y + 6, rect.width - 12, rect.height - 12);
  ctx.clip();
  ctx.strokeStyle = adjacentKnown ? "rgba(147,234,255,0.08)" : "rgba(255,255,255,0.045)";
  ctx.lineWidth = 1;
  for (let lineX = rect.x - rect.height; lineX < rect.x + rect.width + rect.height; lineX += 18) {
    ctx.beginPath();
    ctx.moveTo(lineX, rect.y + rect.height);
    ctx.lineTo(lineX + rect.height, rect.y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = adjacentKnown ? "rgba(239,245,251,0.42)" : "rgba(239,245,251,0.24)";
  ctx.font = "700 11px 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(adjacentKnown ? "UNMAPPED ROUTE" : "UNMAPPED", rect.x + rect.width * 0.5, rect.y + rect.height * 0.5 + 4);
  ctx.textAlign = "left";
}

function drawFullRunLayoutMap(ctx, state, data, theme, x, y, width, height, discoveredRouteIds) {
  const run = state.run;
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const visitedIds = new Set(run.map?.visitedLevelIds || [currentLevelId]);
  visitedIds.add(currentLevelId);
  const nodes = getWorldMapNodes(data);
  const edges = getWorldMapEdges(data);
  const nodeByLevelId = new Map(nodes.map((node) => [node.levelId, node]));
  const summaryById = new Map(nodes.map((node) => [node.levelId, getMapLevelSummary(data, run, node.levelId)]));
  const bounds = getFullMapNodeBounds(nodes);
  const transform = createFullMapTransform(bounds, x, y, width, height, run.mapOverlay || {});
  const showUnknownNodes = data.worldMap?.showUnknownNodes !== false;

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 16,
    fill: "rgba(5, 10, 15, 0.64)",
    stroke: "rgba(255,255,255,0.14)",
    innerLines: false,
  });

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 10, y + 10, width - 20, height - 20);
  ctx.clip();

  ctx.strokeStyle = "rgba(255,255,255,0.055)";
  ctx.lineWidth = 1;
  for (let gx = x + 28; gx < x + width - 28; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, y + 16);
    ctx.lineTo(gx, y + height - 16);
    ctx.stroke();
  }
  for (let gy = y + 28; gy < y + height - 28; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(x + 16, gy);
    ctx.lineTo(x + width - 16, gy);
    ctx.stroke();
  }

  edges.forEach((edge) => {
    drawWorldMapEdge(ctx, theme, edge, nodeByLevelId, transform, isWorldMapEdgeKnown(edge, run, discoveredRouteIds, visitedIds));
  });

  nodes.forEach((node) => {
    const visited = visitedIds.has(node.levelId);
    const adjacentKnown = isWorldMapNodeAdjacentToKnownRoute(node, edges, run, discoveredRouteIds, visitedIds);
    if (!visited) {
      if (showUnknownNodes || adjacentKnown) {
        drawUnknownWorldMapNode(ctx, theme, node, transform, adjacentKnown);
      }
      return;
    }
    const levelData = getLevelRuntimeForMap(data, run, node.levelId);
    const roomScreen = getWorldMapNodeScreenRect(node, transform);
    drawLevelContentInsideRoom(ctx, theme, levelData, run, node.levelId, roomScreen, { discoveredRouteIds });
  });

  ctx.restore();

  const exploredCount = Object.values(run.map?.exploredCellsByLevel || {}).reduce((total, cells) => (
    total + (Array.isArray(cells) ? cells.length : 0)
  ), 0);
  ctx.fillStyle = theme.textMute;
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.fillText(`world map / visited ${visitedIds.size}/${nodes.length} / zoom ${Math.round(transform.zoom * 100)}% / inked cells ${exploredCount}`, x + 22, y + 44);
}

function drawLevelLayoutMarker(ctx, theme, transform, x, y, label, color, options = {}) {
  const cx = transform.x(x);
  const cy = transform.y(y);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = color;
  ctx.fillRect(-6, -6, 12, 12);
  ctx.strokeStyle = "rgba(255,255,255,0.68)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-8, -8, 16, 16);
  ctx.restore();

  const labelX = cx + 14;
  const labelY = cy - 12;
  const text = String(label || "");
  if (!text) {
    return;
  }
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  const chipW = Math.max(52, ctx.measureText(text).width + 22);
  drawBeveledPanel(ctx, theme, labelX, labelY - 13, chipW, 26, {
    cut: 8,
    fill: options.fill || "rgba(5, 10, 15, 0.76)",
    stroke: options.stroke || "rgba(255,255,255,0.18)",
    innerLines: false,
  });
  ctx.fillStyle = options.textColor || theme.textMain;
  ctx.fillText(text, labelX + 11, labelY + 4);
}

function drawCurrentLevelLayoutMap(ctx, state, data, theme, x, y, width, height, discoveredRouteIds) {
  const run = state.run;
  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const transform = createLevelLayoutTransform(data, x, y, width, height);
  const exploredCells = getExploredMapCells(run, currentLevelId);
  const totalCells = Math.max(
    1,
    Math.ceil(transform.worldWidth / MAP_EXPLORE_CELL_SIZE)
      * Math.ceil(transform.worldHeight / MAP_EXPLORE_CELL_SIZE),
  );
  const chartedPercent = Math.round(clamp(exploredCells.size / totalCells, 0, 1) * 100);
  const destination = getCurrentMapDestination(run, data, discoveredRouteIds, exploredCells);

  drawBeveledPanel(ctx, theme, x, y, width, height, {
    cut: 16,
    fill: "rgba(5, 10, 15, 0.64)",
    stroke: "rgba(255,255,255,0.14)",
    innerLines: false,
  });

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 10, y + 10, width - 20, height - 20);
  ctx.clip();

  const skyGradient = ctx.createLinearGradient(0, transform.offsetY, 0, transform.offsetY + transform.drawHeight);
  skyGradient.addColorStop(0, "rgba(30, 49, 62, 0.72)");
  skyGradient.addColorStop(1, "rgba(8, 13, 18, 0.94)");
  ctx.fillStyle = skyGradient;
  ctx.fillRect(transform.offsetX, transform.offsetY, transform.drawWidth, transform.drawHeight);
  drawExploredMapCells(ctx, transform, exploredCells);

  ctx.strokeStyle = "rgba(255,255,255,0.055)";
  ctx.lineWidth = 1;
  const majorGrid = 640;
  for (let gx = 0; gx <= transform.worldWidth; gx += majorGrid) {
    ctx.beginPath();
    ctx.moveTo(transform.x(gx), transform.offsetY);
    ctx.lineTo(transform.x(gx), transform.offsetY + transform.drawHeight);
    ctx.stroke();
  }
  for (let gy = 0; gy <= transform.worldHeight; gy += 320) {
    ctx.beginPath();
    ctx.moveTo(transform.offsetX, transform.y(gy));
    ctx.lineTo(transform.offsetX + transform.drawWidth, transform.y(gy));
    ctx.stroke();
  }

  if (Number.isFinite(data.world?.groundY)) {
    ctx.strokeStyle = "rgba(231,244,126,0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(transform.offsetX, transform.y(data.world.groundY));
    ctx.lineTo(transform.offsetX + transform.drawWidth, transform.y(data.world.groundY));
    ctx.stroke();
  }

  (data.platforms || []).forEach((platform) => {
    const solid = platform.height >= 100;
    const explored = isRectExplored(platform, exploredCells);
    drawLevelLayoutRect(
      ctx,
      transform,
      platform,
      solid
        ? (explored ? "rgba(94, 119, 128, 0.76)" : "rgba(72, 85, 92, 0.24)")
        : (explored ? "rgba(220, 231, 236, 0.54)" : "rgba(202, 220, 226, 0.14)"),
      solid
        ? (explored ? "rgba(255,255,255,0.2)" : "rgba(255,255,255,0.06)")
        : (explored ? "rgba(255,255,255,0.34)" : "rgba(255,255,255,0.1)"),
      solid ? 1 : 1.5,
    );
  });

  (data.braceWalls || []).forEach((wall) => {
    const explored = isRectExplored(wall, exploredCells);
    drawLevelLayoutRect(
      ctx,
      transform,
      wall,
      explored ? "rgba(147,234,255,0.18)" : "rgba(147,234,255,0.05)",
      explored ? "rgba(147,234,255,0.5)" : "rgba(147,234,255,0.16)",
      1.5,
    );
  });

  const cameraZoom = getRunCameraZoom(run, data);
  const cameraRect = {
    x: run.cameraX ?? 0,
    y: run.cameraY ?? 0,
    width: SCREEN_WIDTH / cameraZoom,
    height: SCREEN_HEIGHT / cameraZoom,
  };
  drawLevelLayoutRect(ctx, transform, cameraRect, "rgba(147,234,255,0.035)", "rgba(147,234,255,0.42)", 1.5);

  (run.lootCrates || []).forEach((crate) => {
    if (crate.searched) {
      return;
    }
    const cx = crate.x + crate.width * 0.5;
    const cy = crate.y + crate.height * 0.5;
    ctx.fillStyle = "rgba(246,233,138,0.64)";
    ctx.fillRect(transform.x(cx) - 2, transform.y(cy) - 2, 4, 4);
  });

  (run.humanoidEnemies || []).forEach((enemy) => {
    if (enemy.dead || enemy.state === "escaped" || enemy.state === "released") {
      return;
    }
    const cx = enemy.x + enemy.width * 0.5;
    const cy = enemy.y + enemy.height * 0.5;
    ctx.strokeStyle = enemy.state === "knockedDown" ? "rgba(231,244,126,0.72)" : "rgba(255,116,154,0.62)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(transform.x(cx), transform.y(cy), enemy.state === "knockedDown" ? 5 : 4, 0, Math.PI * 2);
    ctx.stroke();
  });

  (data.routeExits || []).forEach((routeExit) => {
    const routeKey = `${currentLevelId}:${routeExit.id}`;
    const known = discoveredRouteIds.has(routeKey);
    const explored = isRectExplored(routeExit, exploredCells);
    if (!known && !explored) {
      return;
    }
    const label = known
      ? `TO ${routeExit.toLevelId || "LEVEL"}`
      : "UNKNOWN ROUTE";
    drawLevelLayoutMarker(
      ctx,
      theme,
      transform,
      routeExit.x + routeExit.width * 0.5,
      routeExit.y + routeExit.height * 0.5,
      label,
      known ? "rgba(147,234,255,0.92)" : "rgba(231,244,126,0.62)",
      {
        fill: known ? "rgba(8, 24, 31, 0.82)" : "rgba(28, 31, 12, 0.76)",
        textColor: known ? theme.accentSecondary : theme.accent,
      },
    );
  });

  if (data.extractionGate) {
    const gate = data.extractionGate;
    drawLevelLayoutMarker(
      ctx,
      theme,
      transform,
      gate.x + gate.width * 0.5,
      gate.y + gate.height * 0.5,
      "EXTRACT",
      "rgba(231,244,126,0.92)",
      {
        fill: "rgba(28, 31, 12, 0.82)",
        textColor: theme.accent,
      },
    );
  }

  drawMapDirectionLine(ctx, theme, transform, run, destination);

  const player = run.player;
  const playerX = player.x + player.width * 0.5;
  const playerY = player.y + player.height * 0.5;
  const markerX = transform.x(playerX);
  const markerY = transform.y(playerY);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(markerX + (player.facing || 1) * 9, markerY);
  ctx.lineTo(markerX - (player.facing || 1) * 6, markerY - 6);
  ctx.lineTo(markerX - (player.facing || 1) * 3, markerY);
  ctx.lineTo(markerX - (player.facing || 1) * 6, markerY + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(147,234,255,0.95)";
  ctx.lineWidth = 2;
  ctx.stroke();

  drawBeveledPanel(ctx, theme, markerX + 14, markerY - 15, 46, 28, {
    cut: 8,
    fill: "rgba(5,10,15,0.78)",
    stroke: "rgba(147,234,255,0.42)",
    innerLines: false,
  });
  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 10px 'Segoe UI', sans-serif";
  ctx.fillText("YOU", markerX + 26, markerY + 3);

  ctx.strokeStyle = "rgba(255,255,255,0.26)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(transform.offsetX, transform.offsetY, transform.drawWidth, transform.drawHeight);
  ctx.restore();

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 13px 'Segoe UI', sans-serif";
  ctx.fillText(data.levelLabel || data.label || currentLevelId, x + 22, y + 26);
  ctx.fillStyle = theme.textMute;
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.fillText(`survey map / inked ${chartedPercent}% / objective ${destination?.targetLabel || "-"}`, x + 22, y + 44);
}

function drawRunMapOverlay(ctx, state, data, theme) {
  const run = state.run;
  if (!run?.mapOverlay?.active) {
    return;
  }

  const currentLevelId = run.currentLevelId || data.currentLevelId || data.defaultLevelId;
  const discoveredRouteIds = new Set(run.map?.discoveredRouteIds || []);
  const panelX = 174;
  const panelY = 76;
  const panelW = 932;
  const panelH = 568;
  const layoutX = panelX + 44;
  const layoutY = panelY + 88;
  const layoutW = panelW - 88;

  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.68)";
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  drawBeveledPanel(ctx, theme, panelX, panelY, panelW, panelH, {
    cut: 22,
    fill: "rgba(5, 9, 14, 0.86)",
    stroke: "rgba(255,255,255,0.2)",
    glow: true,
    innerLines: true,
  });

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 28px 'Segoe UI', sans-serif";
  ctx.fillText("RUN MAP", panelX + 44, panelY + 58);
  ctx.fillStyle = theme.textMute;
  ctx.font = "12px 'Segoe UI', sans-serif";
  ctx.fillText("Drag pan / Wheel zoom / M Esc close", panelX + panelW - 268, panelY + 56);

  drawFullRunLayoutMap(ctx, state, data, theme, layoutX, layoutY, layoutW, panelH - 166, discoveredRouteIds);

  const fullLegendY = panelY + panelH - 58;
  const fullLegend = [
    { color: "#ffffff", label: "you" },
    { color: "rgba(147,234,255,0.82)", label: "known route" },
    { color: "rgba(230,239,244,0.36)", label: "inked" },
    { color: "rgba(231,244,126,0.82)", label: "extract" },
  ];
  fullLegend.forEach((item, index) => {
    const legendX = panelX + 52 + index * 132;
    ctx.fillStyle = item.color;
    ctx.fillRect(legendX, fullLegendY - 10, 18, 10);
    ctx.fillStyle = theme.textMute;
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.fillText(item.label, legendX + 28, fullLegendY);
  });

  ctx.restore();
  return;

  ctx.strokeStyle = "rgba(255,255,255,0.07)";
  ctx.lineWidth = 1;
  for (let x = mapX; x <= mapX + mapW; x += 42) {
    ctx.beginPath();
    ctx.moveTo(x, mapY);
    ctx.lineTo(x, mapY + mapH);
    ctx.stroke();
  }
  for (let y = mapY; y <= mapY + mapH; y += 42) {
    ctx.beginPath();
    ctx.moveTo(mapX, y);
    ctx.lineTo(mapX + mapW, y);
    ctx.stroke();
  }

  for (const routeId of discoveredRouteIds) {
    const separator = routeId.indexOf(":");
    const sourceLevelId = separator >= 0 ? routeId.slice(0, separator) : currentLevelId;
    const sourceRouteId = separator >= 0 ? routeId.slice(separator + 1) : routeId;
    const sourceSummary = getMapLevelSummary(data, run, sourceLevelId);
    const routeExit = (sourceSummary.routeExits || []).find((exit) => exit.id === sourceRouteId);
    const targetSummary = routeExit?.toLevelId ? summaryById.get(routeExit.toLevelId) : null;
    if (!routeExit || !targetSummary) {
      continue;
    }
    const from = getLevelMapCenter(sourceSummary);
    const to = getLevelMapCenter(targetSummary);
    ctx.strokeStyle = "rgba(147, 234, 255, 0.42)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(transform.x(from.x), transform.y(from.y));
    ctx.lineTo(transform.x(to.x), transform.y(to.y));
    ctx.stroke();
  }

  summaries.forEach((summary) => {
    const visited = visitedIds.has(summary.id);
    const current = summary.id === currentLevelId;
    const style = {
      fill: visited ? "rgba(230, 239, 244, 0.18)" : "rgba(230, 239, 244, 0.055)",
      stroke: current
        ? "rgba(147, 234, 255, 0.92)"
        : visited
          ? "rgba(255,255,255,0.54)"
          : "rgba(255,255,255,0.2)",
      lineWidth: current ? 3 : 1.5,
      text: visited ? theme.textMain : "rgba(239,245,251,0.44)",
      font: visited ? "700 13px 'Segoe UI', sans-serif" : "700 13px 'Segoe UI', sans-serif",
    };
    const rooms = getMapRooms(summary);
    rooms.forEach((room, index) => {
      drawMapRoom(ctx, theme, room, transform, style, index === 0 ? summary.label : room.label);
    });
    if (summary.extractionGate) {
      drawMapExtractionIcon(ctx, theme, rooms[0], transform, !visited);
    }
    if (current) {
      const center = getLevelMapCenter(summary);
      const markerX = transform.x(center.x);
      const markerY = transform.y(center.y);
      ctx.fillStyle = theme.accentSecondary;
      ctx.beginPath();
      ctx.arc(markerX, markerY, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.82)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });

  const legendY = panelY + panelH - 58;
  const legend = [
    { color: "#ffffff", label: "you" },
    { color: "rgba(147,234,255,0.82)", label: "route" },
    { color: "rgba(230,239,244,0.36)", label: "visited" },
    { color: "rgba(231,244,126,0.82)", label: "extract" },
  ];
  legend.forEach((item, index) => {
    const x = panelX + 52 + index * 118;
    ctx.fillStyle = item.color;
    ctx.fillRect(x, legendY - 10, 18, 10);
    ctx.fillStyle = theme.textMute;
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.fillText(item.label, x + 28, legendY);
  });

  ctx.restore();
}

function drawHudV3(ctx, state, data) {
  if (state.scene !== SCENES.EXPEDITION || !state.run) {
    return;
  }
  const layout = getUiLayoutV3(data);
  drawCharacterStatusHudV3(ctx, state, data);
  const theme = getUiTheme(data);
  drawStatusBarsV3(ctx, state.run, data, theme, layout);
  drawWeaponHudV3(ctx, state.run, data, theme);
  drawCurrentMapChip(ctx, state, data, theme);
  drawRunMapOverlay(ctx, state, data, theme);
}

function drawHudV4(ctx, state, data) {
  if (state.scene !== SCENES.EXPEDITION || !state.run) {
    return;
  }

  const theme = getUiTheme(data);
  drawOperatorHudV4(ctx, state, data, theme);
  drawNavigationHudV4(ctx, state, data, theme);
  drawWeaponHudV4(ctx, state.run, data, theme);
  drawPromptHudV4(ctx, state, theme);
  drawRunMapOverlay(ctx, state, data, theme);
}

function drawVaultEscapeHud(ctx, state, theme) {
  const vault = state.run?.vaultEscape;
  if (!vault?.active && !vault?.lockdownActive) {
    return;
  }
  const timeLeft = vault.lockdownActive
    ? Math.max(0, vault.lockdownTimer ?? 0)
    : Math.max(0, vault.timeLeft ?? 0);
  const ratio = vault.duration > 0 ? clamp(timeLeft / vault.duration, 0, 1) : 0;
  const lootText = `${vault.collected ?? 0}/${vault.totalLoot ?? 0}`;
  const x = 462;
  const y = 28;
  const width = 356;
  drawBeveledPanel(ctx, theme, x, y, width, 70, {
    cut: 12,
    fill: "rgba(36, 12, 16, 0.72)",
    stroke: "rgba(255,122,102,0.54)",
    innerLines: false,
  });
  ctx.fillStyle = "rgba(255,122,102,0.92)";
  ctx.font = "900 13px 'Segoe UI', sans-serif";
  ctx.fillText(vault.lockdownActive ? "LOCKDOWN SEALING" : "VAULT LOCKDOWN", x + 18, y + 24);
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.font = "900 24px 'Segoe UI', sans-serif";
  ctx.fillText(`${Math.ceil(timeLeft)}s`, x + 18, y + 54);
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = "800 13px 'Segoe UI', sans-serif";
  ctx.fillText(`SUPPLIES ${lootText}`, x + 112, y + 53);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(x + 224, y + 43, 108, 7);
  ctx.fillStyle = ratio < 0.25 ? "rgba(255,122,102,0.95)" : "rgba(231,244,126,0.9)";
  ctx.fillRect(x + 224, y + 43, 108 * (vault.lockdownActive ? 1 - clamp(timeLeft / Math.max(0.1, vault.lockdownDuration ?? 1.6), 0, 1) : ratio), 7);
}

function drawVaultLockdownOverlay(ctx, run, pulse = 0) {
  const vault = run?.vaultEscape;
  if (!vault?.lockdownActive) {
    return;
  }
  const duration = Math.max(0.1, vault.lockdownDuration ?? 1.6);
  const progress = 1 - clamp((vault.lockdownTimer ?? 0) / duration, 0, 1);
  const flash = 0.45 + Math.sin(pulse * 18) * 0.18;

  ctx.save();
  ctx.fillStyle = `rgba(120, 12, 18, ${0.22 + progress * 0.28})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  const vignette = ctx.createRadialGradient(
    SCREEN_WIDTH * 0.5,
    SCREEN_HEIGHT * 0.5,
    80,
    SCREEN_WIDTH * 0.5,
    SCREEN_HEIGHT * 0.5,
    SCREEN_WIDTH * 0.7,
  );
  vignette.addColorStop(0, "rgba(255, 122, 102, 0.04)");
  vignette.addColorStop(1, `rgba(20, 0, 4, ${0.42 + progress * 0.2})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  ctx.fillStyle = `rgba(255, 122, 102, ${flash})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, 8);
  ctx.fillRect(0, SCREEN_HEIGHT - 8, SCREEN_WIDTH, 8);

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255, 245, 235, 0.96)";
  ctx.font = "900 54px 'Segoe UI', sans-serif";
  ctx.fillText("LOCKDOWN", SCREEN_WIDTH / 2, 292);
  ctx.fillStyle = "rgba(255, 190, 180, 0.84)";
  ctx.font = "800 17px 'Segoe UI', sans-serif";
  ctx.fillText("All exits sealed. Containment sequence engaged.", SCREEN_WIDTH / 2, 328);

  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(SCREEN_WIDTH / 2 - 160, 352, 320, 8);
  ctx.fillStyle = "rgba(255,122,102,0.92)";
  ctx.fillRect(SCREEN_WIDTH / 2 - 160, 352, 320 * progress, 8);
  ctx.restore();
}

function drawHudV5(ctx, state, data) {
  if (state.scene !== SCENES.EXPEDITION || !state.run) {
    return;
  }

  const theme = getUiTheme(data);
  drawCompassHudV5(ctx, state, data, theme);
  drawOperatorHudV5(ctx, state, data, theme);
  drawWeaponHudV5(ctx, state.run, data, theme);
  drawVaultEscapeHud(ctx, state, theme);
  drawPromptHudV5(ctx, state, theme);
  drawRunMapOverlay(ctx, state, data, theme);
}

function formatLootRarityCounts(counts = {}) {
  const order = ["relic", "epic", "rare", "uncommon", "common"];
  const labels = {
    relic: "RELIC",
    epic: "EPIC",
    rare: "RARE",
    uncommon: "UNCOMMON",
    common: "COMMON",
  };
  const parts = order
    .filter((rarity) => counts[rarity] > 0)
    .map((rarity) => `${labels[rarity]} ${counts[rarity]}`);
  return parts.length ? parts.join(" · ") : "회수품 없음";
}

function getResultLootLines(summary, isFailure = false) {
  const loot = isFailure ? summary?.lostLoot : summary?.securedLoot;
  if (!loot || !loot.itemCount) {
    return [isFailure ? "분실 회수품 없음" : "확보 회수품 없음"];
  }
  const lines = [
    `${isFailure ? "분실" : "확보"} 회수품 ${loot.itemCount}개 · 가치 ${loot.totalValue}`,
    formatLootRarityCounts(loot.rarityCounts),
  ];
  (loot.notableItems || []).slice(0, 3).forEach((item) => {
    lines.push(`${String(item.rarity || "common").toUpperCase()} · ${item.name} x${item.quantity ?? 1}`);
  });
  return lines;
}

function getResultObjectiveLines(summary) {
  const objectives = summary?.objectives;
  if (!objectives?.entries?.length) {
    return ["런 목표 없음"];
  }
  const lines = [
    `목표 완료 ${objectives.completedCount}/${objectives.totalCount} · 보너스 자재 ${objectives.rewardMaterials}`,
  ];
  objectives.entries.slice(0, 3).forEach((objective) => {
    const current = Math.min(Math.round(objective.current), objective.target);
    lines.push(`${objective.complete ? "완료" : "미완"} · ${objective.label} ${current}/${objective.target}`);
  });
  return lines;
}

function formatVaultRate(value) {
  return `${Math.round(clamp(value ?? 0, 0, 1) * 100)}%`;
}

function getVaultResultLines(vault, isFailure = false) {
  if (!vault?.attempted) {
    return [];
  }
  const supplies = `${vault.collected ?? 0}/${vault.totalLoot ?? 0}`;
  const value = `${Math.round(vault.valueCollected ?? 0)}/${Math.round(vault.totalValue ?? 0)}`;
  const rate = formatVaultRate(vault.recoveryRate);
  const status = vault.lockedDown || isFailure
    ? "LOCKDOWN"
    : vault.perfect
      ? "FULL CLEAR"
      : "ESCAPED";
  const timeLeft = vault.completed && Number.isFinite(vault.timeLeft)
    ? ` · ${Math.ceil(vault.timeLeft)}s left`
    : "";
  return [
    `Vault ${status}: supplies ${supplies} · value ${value} · ${rate}${timeLeft}`,
    vault.perfect
      ? "Vault bonus: all supplies secured."
      : "Vault bonus: partial haul secured.",
  ];
}

function getFailureReasonLabel(reason) {
  if (reason === "sanity") {
    return "정신 붕괴";
  }
  if (reason === "vaultLockdown") {
    return "Vault lockdown";
  }
  return "체력 소진";
}

function drawResultsSceneV3(ctx, state, data, isFailure = false) {
  const theme = getUiTheme(data);
  const layout = getUiLayoutV3(data);
  drawScenicBackdrop(ctx, theme, state.pulse * 0.6, 90);

  ctx.fillStyle = "rgba(7, 10, 16, 0.56)";
  ctx.fillRect(0, 0, 1280, 720);

  drawBeveledPanel(ctx, theme, layout.results.cardX, layout.results.cardY, layout.results.cardW, layout.results.cardH, {
    fill: isFailure ? "rgba(33, 16, 18, 0.8)" : "rgba(8, 14, 22, 0.8)",
    stroke: "rgba(255,255,255,0.14)",
    glow: true,
  });

  drawArtPanel(
    ctx,
    theme,
    data,
    "resultsPanel",
    layout.results.artX,
    layout.results.artY,
    layout.results.artW,
    layout.results.artH,
    {
      cut: 18,
      fill: "rgba(8, 14, 22, 0.2)",
      stroke: "rgba(255,255,255,0.16)",
      glow: false,
      alpha: 0.98,
      overlay: "rgba(8, 12, 18, 0.08)",
    },
  );

  const label = isFailure ? "실패" : "결과";
  const title = isMovementLab(data)
    ? (isFailure ? "실험 리셋" : "실험 종료")
    : (isFailure ? "런 실패" : "귀환 완료");

  ctx.fillStyle = theme.accentSecondary;
  ctx.font = "700 14px 'Segoe UI', sans-serif";
  ctx.fillText(label, 192, 154);

  ctx.fillStyle = theme.textMain;
  ctx.font = "700 48px 'Trebuchet MS', sans-serif";
  ctx.fillText(title, 190, 212);

  const chips = [];
  if (isMovementLab(data)) {
    chips.push({ label: "자재", value: String(state.resultSummary?.materials || 0) });
    chips.push({ label: "확보품", value: String(state.resultSummary?.securedLoot?.itemCount || 0) });
    chips.push({ label: "시간대", value: state.resultSummary?.timePhase === "night" ? "야간" : state.resultSummary?.timePhase === "dusk" ? "황혼" : "주간" });
    chips.push({ label: "상태", value: isFailure ? "다시 시작" : "검증 완료" });
  } else if (isFailure) {
    chips.push({ label: "손실", value: String(state.resultSummary?.lostMaterials || 0) });
    chips.push({ label: "분실품", value: String(state.resultSummary?.lostLoot?.itemCount || 0) });
    chips.push({ label: "원인", value: state.resultSummary?.reason === "sanity" ? "정신 붕괴" : "체력 소진" });
    chips.push({ label: "분실품", value: String(state.resultSummary?.lostLoot?.itemCount || 0) });
    chips.push({ label: "원인", value: getFailureReasonLabel(state.resultSummary?.reason) });
  } else {
    chips.push({ label: "자재", value: String(state.resultSummary?.materials || 0) });
    chips.push({ label: "확보품", value: String(state.resultSummary?.securedLoot?.itemCount || 0) });
    chips.push({ label: "신뢰", value: String(state.resultSummary?.trustDelta || 0) });
    chips.push({ label: "야간", value: state.resultSummary?.nightReached ? "도달" : "미도달" });
  }

  if (state.resultSummary?.objectives) {
    chips.splice(2, 0, {
      label: "목표",
      value: `${state.resultSummary.objectives.completedCount || 0}/${state.resultSummary.objectives.totalCount || 0}`,
    });
  }

  chips.forEach((chip, index) => {
    const x = 192 + index * 126;
    drawBeveledPanel(ctx, theme, x, 280, 110, 60, {
      cut: 12,
      fill: "rgba(8, 12, 18, 0.34)",
      stroke: "rgba(255,255,255,0.12)",
      innerLines: false,
    });
    ctx.fillStyle = theme.textMute;
    ctx.font = "11px 'Segoe UI', sans-serif";
    ctx.fillText(chip.label, x + 14, 302);
    ctx.fillStyle = theme.textMain;
    ctx.font = "700 18px 'Segoe UI', sans-serif";
    ctx.fillText(chip.value, x + 14, 326);
  });

  const vaultLines = getVaultResultLines(state.resultSummary?.vault, isFailure);
  const detailLines = isMovementLab(data)
    ? [
      isFailure ? "이동 실험이 초기화되었다." : "이번 세션의 이동 감각을 정리한다.",
      "필요하면 에디터에서 HUD와 스프라이트 비율을 다시 맞춘다.",
    ]
    : isFailure
      ? ["이번 런의 획득물은 모두 사라졌다.", "피난처로 돌아가 다시 준비한다."]
      : [
        `경비형 ${formatOutcome(state.resultSummary?.outcomes?.guard)}`,
        `의식형 ${formatOutcome(state.resultSummary?.outcomes?.ritualist)}`,
      ];

  if (isMovementLab(data)) {
    detailLines.splice(1, detailLines.length - 1, ...getResultLootLines(state.resultSummary, isFailure));
  } else if (isFailure) {
    detailLines.splice(0, detailLines.length, "이번 런의 획득물은 확보되지 않았습니다.", ...getResultLootLines(state.resultSummary, true), ...getResultObjectiveLines(state.resultSummary));
  } else {
    detailLines.unshift(...getResultLootLines(state.resultSummary, false), ...getResultObjectiveLines(state.resultSummary));
  }

  if (vaultLines.length > 0) {
    detailLines.unshift(...vaultLines);
  }

  detailLines.slice(0, 5).forEach((line, index) => {
    ctx.fillStyle = index === 0 ? theme.textMain : theme.textDim;
    ctx.font = index < vaultLines.length ? "700 15px 'Segoe UI', sans-serif" : "17px 'Segoe UI', sans-serif";
    ctx.fillText(line, 192, 392 + index * 34);
  });

  ctx.fillStyle = theme.accent;
  ctx.font = "700 16px 'Segoe UI', sans-serif";
  ctx.fillText("C/Z: 계속", 192, 560);
}

function drawRouteFadeTransition(ctx, state) {
  const transition = state.run?.routeTransition;
  if (!transition?.active) {
    return;
  }
  const duration = Math.max(0.05, Number(transition.duration ?? 0.42));
  const progress = clamp(Number(transition.timer || 0) / duration, 0, 1);
  const alpha = transition.phase === "fadeIn" ? 1 - progress : progress;
  if (alpha <= 0) {
    return;
  }
  ctx.save();
  ctx.fillStyle = `rgba(2, 7, 12, ${clamp(alpha, 0, 1)})`;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
  ctx.restore();
}

export function renderGame(dom, state, data) {
  const { ctx, canvas } = dom;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (state.scene === SCENES.TITLE) {
    drawTitleSceneV3(ctx, state, data);
  } else if (state.scene === SCENES.SHELTER) {
    const restTalk = state.run?.shelterRest?.active && state.run.shelterRest.phase === "talk"
      ? state.run.shelterRest.talk
      : null;
    if (state.openingIntro?.active) {
      drawOpeningIntroOverlay(ctx, state, data);
    } else if (state.shelter?.talk?.active || restTalk) {
      drawShelterTalkOverlay(ctx, state, data, getUiTheme(data), { talk: restTalk || state.shelter.talk });
    } else if (state.shelter?.autoEventBridge) {
      drawShelterAutoEventBridgeOverlay(ctx, state, data, getUiTheme(data), state.shelter.autoEventBridge);
    } else {
      drawShelterSceneV3(ctx, state, data);
    }
  } else if (state.scene === SCENES.EXPEDITION && state.run) {
    renderExpedition(ctx, state, data);
  } else if (state.scene === SCENES.RESULTS) {
    drawResultsSceneV3(ctx, state, data, false);
  } else if (state.scene === SCENES.GAME_OVER) {
    drawResultsSceneV3(ctx, state, data, true);
  }
  drawRouteFadeTransition(ctx, state);
}

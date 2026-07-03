import { deepClone } from "./utils.js";

export const SCENES = {
  TITLE: "title",
  SHELTER: "shelter",
  EXPEDITION: "expedition",
  RESULTS: "results",
  GAME_OVER: "gameOver",
};

export const MOVEMENT_STATES = {
  GROUNDED: "grounded",
  JUMP_RISE: "jump_rise",
  FALL: "fall",
  HOVER: "hover",
  DASH: "dash",
  CROUCH: "crouch",
  CROUCH_WALK: "crouch_walk",
  SLIDE: "slide",
  WALL_SLIDE: "wall_slide",
  WALL_JUMP_LOCK: "wall_jump_lock",
  ZIPLINE: "zipline",
};

const SAVE_KEY = "rulebound-extraction-meta-v1";
const CAMERA_SCREEN_WIDTH = 1280;
const CAMERA_SCREEN_HEIGHT = 720;
const CAMERA_FOCUS_X = 420 / CAMERA_SCREEN_WIDTH;
const CAMERA_FOCUS_Y = 360 / CAMERA_SCREEN_HEIGHT;

const DEFAULT_META = {
  trust: 0,
  bankedMaterials: 0,
  securedLoot: [],
  upgrades: {},
  unlockedAbilities: [],
  storyFlags: [],
  partInventory: [],
  attachedParts: [],
  seenDreamIds: [],
  cgArchive: {
    photos: [],
    unlockedBackgroundIds: ["shelter-hub"],
  },
  lastOutcome: null,
  completedRuns: 0,
};

export const SHELTER_UPGRADES = [
  {
    id: "reinforcedVest",
    name: "Reinforced Vest",
    label: "방호 조끼",
    description: "다음 런부터 최대 HP가 증가합니다.",
    maxLevel: 3,
    baseCost: 60,
    costStep: 45,
    stat: "maxHp",
    valuePerLevel: 15,
  },
  {
    id: "batteryCell",
    name: "Battery Cell",
    label: "배터리 셀",
    description: "다음 런부터 최대 배터리가 증가합니다.",
    maxLevel: 3,
    baseCost: 50,
    costStep: 40,
    stat: "maxBattery",
    valuePerLevel: 18,
  },
  {
    id: "fieldPack",
    name: "Field Pack",
    label: "필드 팩",
    description: "회수품 적재 한도가 증가합니다.",
    maxLevel: 3,
    baseCost: 45,
    costStep: 35,
    stat: "lootCapacity",
    valuePerLevel: 4,
  },
];

const RUN_OBJECTIVE_POOL = [
  {
    id: "secure-items",
    label: "회수품 확보",
    type: "lootCount",
    target: 2,
    rewardMaterials: 30,
  },
  {
    id: "secure-value",
    label: "가치 확보",
    type: "lootValue",
    target: 100,
    rewardMaterials: 40,
  },
  {
    id: "secure-rare",
    label: "희귀품 확보",
    type: "rareLoot",
    target: 1,
    rewardMaterials: 45,
  },
];

const MAX_CG_PHOTOS = 12;

function normalizeCgArchive(archive = {}) {
  const source = archive && typeof archive === "object" ? archive : {};
  const photos = Array.isArray(source.photos)
    ? source.photos
      .map((photo) => {
        if (!photo || typeof photo !== "object") {
          return null;
        }
        return {
          id: String(photo.id || `photo-${Date.now()}`),
          day: Number.isFinite(photo.day) ? Math.max(1, Math.floor(photo.day)) : 1,
          createdAt: Number.isFinite(photo.createdAt) ? photo.createdAt : Date.now(),
          backgroundId: String(photo.backgroundId || "shelter-hub"),
          sceneId: typeof photo.sceneId === "string" ? photo.sceneId : "",
          sceneLabel: typeof photo.sceneLabel === "string" ? photo.sceneLabel : "",
          image: typeof photo.image === "string" ? photo.image : "",
        };
      })
      .filter((photo) => photo && photo.image)
      .slice(-MAX_CG_PHOTOS)
    : [];
  const unlockedBackgroundIds = Array.isArray(source.unlockedBackgroundIds)
    ? source.unlockedBackgroundIds.map(String).filter(Boolean)
    : [];
  if (!unlockedBackgroundIds.includes("shelter-hub")) {
    unlockedBackgroundIds.unshift("shelter-hub");
  }
  return {
    photos,
    unlockedBackgroundIds: [...new Set(unlockedBackgroundIds)],
  };
}

function createShelterRestState() {
  return {
    active: false,
    phase: "inactive",
    timer: 0,
    menuIndex: 0,
    returnLevelId: null,
    returnEntranceId: "start",
    dayAdvanced: false,
    photo: {
      frameX: 0,
      frameY: 0,
      zoom: 1,
      capturedImage: null,
      flashTimer: 0,
    },
    talk: {
      requestId: 0,
      pending: false,
      topicIndex: 0,
      line: "",
      history: [],
      error: "",
    },
    recordsIndex: 0,
    backgroundIndex: 0,
  };
}

function clampValue(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function createPlayerBodyStatus(data) {
  const defaults = {
    head: { label: "HEAD", hp: 100, maxHp: 100 },
    core: { label: "CORE", hp: 100, maxHp: 100 },
    leftArm: { label: "LEFT ARM", hp: 100, maxHp: 100 },
    rightArm: { label: "RIGHT ARM", hp: 100, maxHp: 100 },
    legs: { label: "LEGS", hp: 100, maxHp: 100 },
  };
  const configured = data.player?.bodyStatus || {};
  return Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => {
      const source = configured[key] || {};
      const maxHp = Math.max(1, Number(source.maxHp ?? fallback.maxHp));
      const hp = clampValue(Number(source.hp ?? fallback.hp), 0, maxHp);
      return [key, {
        label: source.label || fallback.label,
        hp,
        maxHp,
        damaged: hp < maxHp,
        broken: hp <= 0,
        recentHit: 0,
      }];
    }),
  );
}

function getCameraConfig(data) {
  return data.world.camera || {};
}

function getCameraBounds(data, viewportWidth, viewportHeight, config = getCameraConfig(data)) {
  const verticalSlackRatio = clampValue(config.boundarySlackY ?? 0.5, 0, 1);
  const horizontalSlackRatio = clampValue(config.boundarySlackX ?? 0, 0, 1);
  const slackX = viewportWidth * horizontalSlackRatio;
  const slackY = viewportHeight * verticalSlackRatio;
  const worldWidth = Math.max(1, data.world?.width ?? viewportWidth);
  const worldHeight = Math.max(1, data.world?.height ?? viewportHeight);
  return {
    minX: -slackX,
    maxX: Math.max(-slackX, worldWidth - viewportWidth + slackX),
    minY: -slackY,
    maxY: Math.max(-slackY, worldHeight - viewportHeight + slackY),
  };
}

function createGuardState(definition) {
  return {
    ...deepClone(definition),
    hp: definition.maxHp,
    state: definition.disabled ? "disabled" : "patrol",
    facing: 1,
    patrolDirection: 1,
    warningTimer: 0,
    searchTimer: 0,
    attackCooldown: 0,
    inspectProgress: 0,
    calmTimer: 0,
    outcome: null,
    wasProvoked: false,
    cluesSeen: [],
    hitFlash: 0,
  };
}

function createRitualistState(definition) {
  return {
    ...deepClone(definition),
    hp: definition.maxHp,
    state: definition.disabled ? "disabled" : "ritual",
    facing: -1,
    patrolIndex: 0,
    attackCooldown: 0,
    calmTimer: 0,
    sequenceProgress: 0,
    pedestals: definition.pedestals.map((pedestal) => ({
      ...deepClone(pedestal),
      active: false,
    })),
    outcome: null,
    wasProvoked: false,
    cluesSeen: [],
    hitFlash: 0,
  };
}

function createThreatState(definition) {
  return {
    ...deepClone(definition),
    hp: definition.maxHp,
    active: false,
    dead: Boolean(definition.disabled),
    patrolDirection: 1,
    facing: -1,
    attackCooldown: 0,
    hitFlash: 0,
  };
}

function createHostileDroneState(definition) {
  return {
    ...deepClone(definition),
    hp: definition.maxHp,
    vx: 0,
    vy: 0,
    active: false,
    dead: Boolean(definition.disabled),
    facing: -1,
    patrolDirection: 1,
    attackCooldown: definition.initialCooldown ?? 0.8,
    recoverTimer: 0,
    diveTimer: 0,
    diveDuration: 0,
    diveElapsed: 0,
    diveStartX: definition.x,
    diveStartY: definition.y,
    diveEndX: definition.x,
    diveEndY: definition.y,
    diveHasHit: false,
    spawnX: Number.isFinite(definition.spawnX) ? definition.spawnX : definition.x,
    spawnY: Number.isFinite(definition.spawnY) ? definition.spawnY : definition.y,
    returningHome: false,
    aimTimer: 0,
    aimDuration: 0,
    aimDirX: -1,
    aimDirY: 0,
    aimStartX: definition.x + definition.width * 0.5,
    aimStartY: definition.y + definition.height * 0.5,
    aimEndX: definition.x,
    aimEndY: definition.y,
    aimLength: definition.beamLength ?? definition.fireRange ?? 620,
    hitFlash: 0,
    bobSeed: definition.bobSeed ?? Math.random() * Math.PI * 2,
  };
}

function createHumanoidEnemyState(definition) {
  const defaultParts = {
    arm: { hp: 40, broken: false, dropPartId: null },
    leg: { hp: 45, broken: false, dropPartId: null },
    core: { hp: 80, broken: false, dropPartId: null },
  };
  const parts = Object.fromEntries(
    Object.entries(defaultParts).map(([slot, fallback]) => {
      const source = definition.parts?.[slot] || {};
      const hp = Math.max(0, Number(source.hp ?? fallback.hp));
      return [slot, {
        hp,
        maxHp: Math.max(1, Number(source.maxHp ?? source.hp ?? fallback.hp)),
        broken: Boolean(source.broken ?? fallback.broken),
        dropPartId: source.dropPartId ?? fallback.dropPartId,
        dropped: Boolean(source.dropped),
      }];
    }),
  );
  return {
    ...deepClone(definition),
    hp: definition.maxHp ?? 100,
    parts,
    disableMeter: 0,
    state: definition.disabled ? "disabled" : "patrol",
    active: false,
    dead: Boolean(definition.disabled),
    surrendered: false,
    dealt: false,
    released: false,
    facing: definition.facing ?? -1,
    stagger: definition.stagger ?? 0,
    staggerMax: definition.staggerMax ?? 100,
    staggerDecayDelay: definition.staggerDecayDelay ?? 1,
    staggerDecayRate: definition.staggerDecayRate ?? 35,
    staggerDecayTimer: 0,
    staggerBreakTimer: 0,
    staggerKnockbackVx: 0,
    escapeTargetX: definition.escapeTargetX ?? null,
    crawlSpeed: definition.crawlSpeed ?? 34,
    exhaustionHits: 0,
    staggerTimer: 0,
    knockdownFacing: definition.facing ?? -1,
    trigger: 0,
    meleeContactTimer: 0,
    grabbedByPlayer: false,
    grabCollisionGraceTimer: 0,
    dialogueFailures: 0,
    dialogueStage: 0,
    hitFlash: 0,
    outcome: null,
  };
}

function createLootItemState(definition, index) {
  const quantity = Math.max(1, Math.floor(Number(definition.quantity ?? 1)));
  const value = Math.max(0, Number(definition.value ?? definition.materials ?? 0));
  const lootTime = Math.max(0.1, Number(definition.lootTime ?? 0.6));
  const weight = Math.max(0.1, Number(definition.weight ?? 1));
  const slotSize = Math.max(1, Math.floor(Number(definition.slotSize ?? 1)));
  const revealDelay = Number(definition.revealDelay);

  return {
    ...deepClone(definition),
    id: definition.id || `loot-item-${index + 1}`,
    name: definition.name || "Unknown item",
    rarity: definition.rarity || "common",
    quantity,
    value,
    lootTime,
    weight,
    slotSize,
    revealDelay: Number.isFinite(revealDelay) ? Math.max(0, revealDelay) : null,
    lootProgress: 0,
    transferProgress: 0,
    revealed: Boolean(definition.revealed),
    revealFlash: 0,
    blockedTimer: 0,
    looted: false,
  };
}

function createLootCrateState(definition, data, index) {
  const tableItems = Array.isArray(definition.items)
    ? definition.items
    : data.lootTables?.[definition.lootTable] || [];
  const items = tableItems.map((item, itemIndex) => createLootItemState(item, itemIndex));
  const searchTime = Math.max(0.2, Number(definition.searchTime ?? 0.75 + items.length * 0.18));
  const maxHp = Math.max(1, Number(definition.maxHp ?? definition.hp ?? 48));
  items.forEach((item, itemIndex) => {
    if (item.revealDelay === null) {
      item.revealDelay = Math.min(searchTime * 0.92, (itemIndex + 1) * (searchTime / (items.length + 1)));
    }
  });

  return {
    ...deepClone(definition),
    id: definition.id || `loot-crate-${index + 1}`,
    width: Math.max(24, Number(definition.width ?? 72)),
    height: Math.max(24, Number(definition.height ?? 48)),
    label: definition.label || "Supply cache",
    prompt: definition.prompt || "F: Open cache",
    maxHp,
    hp: Math.max(0, Math.min(maxHp, Number(definition.hp ?? maxHp))),
    opened: false,
    broken: false,
    spilled: false,
    hitFlash: 0,
    searchTime,
    searchProgress: 0,
    scanComplete: items.length === 0,
    searched: items.length === 0,
    rareSignalTimer: 0,
    items,
  };
}

function createTemporaryBlockState(definition, index) {
  return {
    ...deepClone(definition),
    id: definition.id || `temporary-block-${index + 1}`,
    x: Number(definition.x ?? 0),
    y: Number(definition.y ?? 0),
    width: Math.max(12, Number(definition.width ?? 96)),
    height: Math.max(12, Number(definition.height ?? 96)),
    color: definition.color || "#5f7588",
    maxHp: Math.max(1, Number(definition.maxHp ?? 1)),
    hp: Math.max(1, Number(definition.hp ?? definition.maxHp ?? 1)),
    hideDuration: Math.max(0.1, Number(definition.hideDuration ?? 1.6)),
    breakRule: definition.breakRule === "recoilJumpStage5" || definition.requiresRecoilJumpStage5 === true
      ? "recoilJumpStage5"
      : "normal",
    hiddenTimer: 0,
    hitFlash: 0,
    respawnFlash: 0,
  };
}

function createVaultDoorState(definition, index) {
  return {
    ...deepClone(definition),
    id: definition.id || `vault-door-${index + 1}`,
    label: definition.label || `Vault ${index + 1}`,
    x: Number(definition.x ?? 0),
    y: Number(definition.y ?? 0),
    width: Math.max(24, Number(definition.width ?? 96)),
    height: Math.max(24, Number(definition.height ?? 144)),
    prompt: definition.prompt || "Up: Hack vault",
    duration: Math.max(1, Number(definition.duration ?? 60)),
    hacked: false,
  };
}

function createVaultLootState(definition, index) {
  return {
    ...deepClone(definition),
    id: definition.id || `vault-loot-${index + 1}`,
    label: definition.label || `Supply ${index + 1}`,
    x: Number(definition.x ?? 0),
    y: Number(definition.y ?? 0),
    width: Math.max(16, Number(definition.width ?? 48)),
    height: Math.max(16, Number(definition.height ?? 48)),
    value: Math.max(0, Number(definition.value ?? 25)),
    prompt: definition.prompt || "Up: Take supplies",
    collected: false,
  };
}

function createEscapeExitState(definition, index) {
  return {
    ...deepClone(definition),
    id: definition.id || `escape-exit-${index + 1}`,
    label: definition.label || `Escape ${index + 1}`,
    x: Number(definition.x ?? 0),
    y: Number(definition.y ?? 0),
    width: Math.max(24, Number(definition.width ?? 96)),
    height: Math.max(24, Number(definition.height ?? 192)),
    prompt: definition.prompt || "Up: Escape",
  };
}

function createEscapeBarrierState(definition, index) {
  return {
    ...deepClone(definition),
    id: definition.id || `escape-barrier-${index + 1}`,
    label: definition.label || `Barrier ${index + 1}`,
    x: Number(definition.x ?? 0),
    y: Number(definition.y ?? 0),
    width: Math.max(12, Number(definition.width ?? 96)),
    height: Math.max(12, Number(definition.height ?? 128)),
    trigger: definition.trigger || "vaultEscape",
    color: definition.color || "#ff7a66",
  };
}

function createVaultEscapeState(data) {
  const totalLoot = (data.vaultLoot || []).length;
  const totalValue = (data.vaultLoot || []).reduce((sum, item) => sum + Math.max(0, Number(item.value ?? 25)), 0);
  return {
    active: false,
    completed: false,
    failed: false,
    lockdownActive: false,
    lockdownTimer: 0,
    lockdownDuration: 1.6,
    doorId: null,
    duration: 0,
    timeLeft: 0,
    collected: 0,
    totalLoot,
    valueCollected: 0,
    totalValue,
    rewindStalker: {
      active: false,
      elapsed: 0,
      delaySeconds: 5,
      path: [],
      snapshot: null,
      x: 0,
      y: 0,
      width: 48,
      height: 80,
      facing: 1,
      renderState: null,
      collisionCooldown: 0,
      rewinds: 0,
    },
  };
}

export function createLevelRuntimeState(data) {
  return {
    interactables: (data.interactables || []).map((item) => ({
      ...deepClone(item),
      used: false,
    })),
    lootCrates: (data.lootCrates || []).map((crate, index) => createLootCrateState(crate, data, index)),
    temporaryBlocks: (data.temporaryBlocks || []).map((block, index) => createTemporaryBlockState(block, index)),
    vaultDoors: (data.vaultDoors || []).map((door, index) => createVaultDoorState(door, index)),
    vaultLoot: (data.vaultLoot || []).map((loot, index) => createVaultLootState(loot, index)),
    escapeExits: (data.escapeExits || []).map((exit, index) => createEscapeExitState(exit, index)),
    escapeBarriers: (data.escapeBarriers || []).map((barrier, index) => createEscapeBarrierState(barrier, index)),
    vaultEscape: createVaultEscapeState(data),
    loot: {
      active: false,
      crateId: null,
      selectedIndex: 0,
      holdItemId: null,
      holdProgress: 0,
      rareSignalTimer: 0,
      lastRarity: null,
    },
    encounters: {
      guard: createGuardState(data.encounters.find((entry) => entry.id === "guard")),
      ritualist: createRitualistState(data.encounters.find((entry) => entry.id === "ritualist")),
    },
    threats: data.nightThreats.map((threat) => createThreatState(threat)),
    hostileDrones: (data.hostileDrones || []).map((drone) => createHostileDroneState(drone)),
    humanoidEnemies: (data.humanoidEnemies || []).map((enemy) => createHumanoidEnemyState(enemy)),
    enemyShots: [],
    dodgeSlowTimer: 0,
    dodgeSlowDuration: 0,
    dodgeFx: [],
    playerBullets: [],
    damageNumbers: [],
    spilledLoot: [],
    faceOff: {
      active: false,
      targetId: null,
      hoverPart: null,
      selectedPart: "torso",
      selectedDialogueKey: "KeyW",
      acquireTargetId: null,
      acquireTimer: 0,
      acquireProgress: 0,
      acquireDuration: data.faceOff?.acquireDuration ?? 1,
      entryTransitionTimer: 0,
      entryTransitionStartedAt: 0,
      entryTransitionDuration: data.faceOff?.entryZoomDuration ?? 1,
      cursorAssistTimer: 0,
      cursorAssistDuration: data.faceOff?.cursorAssistDuration ?? 0.34,
      cursorAssistStartX: CAMERA_SCREEN_WIDTH / 2,
      cursorAssistStartY: CAMERA_SCREEN_HEIGHT / 2,
      cursorAssistTargetX: CAMERA_SCREEN_WIDTH / 2,
      cursorAssistTargetY: 327,
      encounterState: "ambushed",
      enemyLine: "",
      enemyLineVisible: "",
      enemyLineIndex: 0,
      enemyLineTimer: 0,
      enemyLineCharDelay: data.faceOff?.enemyLineCharDelay ?? 0.035,
      choiceRevealTimer: 0,
      choiceRevealHold: data.faceOff?.enemyLineHoldDuration ?? 0.35,
      choiceRevealDuration: data.faceOff?.choiceSlideDuration ?? 0.26,
      choiceRevealProgress: 0,
      choicesReady: false,
      shotShakeTimer: 0,
      shotShakeDuration: data.faceOff?.shotShakeDuration ?? 0.22,
      shotShakeIntensity: data.faceOff?.shotShakeIntensity ?? 18,
      shotFlashTimer: 0,
      shotFlashDuration: data.faceOff?.shotFlashDuration ?? 0.16,
      visualState: "idle",
      visualStateTimer: 0,
      timeline: 0,
      triggerLimit: data.faceOff?.triggerLimit ?? 4.5,
      result: null,
      resultTimer: 0,
      aiRequestId: 0,
      aiPending: false,
      spokenLine: "",
      message: "",
    },
    prompt: "",
    promptWorld: null,
  };
}

export function loadMetaState() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) {
      return deepClone(DEFAULT_META);
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return deepClone(DEFAULT_META);
    }
    return {
      trust: Number.isFinite(parsed.trust) ? parsed.trust : DEFAULT_META.trust,
      bankedMaterials: Number.isFinite(parsed.bankedMaterials) ? parsed.bankedMaterials : DEFAULT_META.bankedMaterials,
      securedLoot: Array.isArray(parsed.securedLoot)
        ? parsed.securedLoot
          .map((item) => (item && typeof item === "object" ? { ...item } : null))
          .filter(Boolean)
          .slice(-120)
        : [],
      upgrades: normalizeMetaUpgrades(parsed.upgrades),
      unlockedAbilities: Array.isArray(parsed.unlockedAbilities) ? parsed.unlockedAbilities.map(String) : [],
      storyFlags: Array.isArray(parsed.storyFlags) ? parsed.storyFlags.map(String) : [],
      partInventory: Array.isArray(parsed.partInventory) ? parsed.partInventory.map((part) => ({ ...part })) : [],
      attachedParts: Array.isArray(parsed.attachedParts) ? parsed.attachedParts.map((part) => ({ ...part })) : [],
      seenDreamIds: Array.isArray(parsed.seenDreamIds) ? parsed.seenDreamIds.map(String) : [],
      cgArchive: normalizeCgArchive(parsed.cgArchive),
      lastOutcome: parsed.lastOutcome || null,
      completedRuns: Number.isFinite(parsed.completedRuns) ? parsed.completedRuns : 0,
    };
  } catch {
    return deepClone(DEFAULT_META);
  }
}

export function saveMetaState(meta) {
  window.localStorage.setItem(SAVE_KEY, JSON.stringify(meta));
}

export function normalizeMetaUpgrades(upgrades = {}) {
  const source = upgrades && typeof upgrades === "object" ? upgrades : {};
  return SHELTER_UPGRADES.reduce((normalized, upgrade) => {
    normalized[upgrade.id] = Math.max(0, Math.min(
      upgrade.maxLevel,
      Math.floor(Number(source[upgrade.id] ?? 0)),
    ));
    return normalized;
  }, {});
}

export function getShelterUpgradeLevel(meta, upgradeId) {
  const upgrades = normalizeMetaUpgrades(meta?.upgrades);
  return upgrades[upgradeId] || 0;
}

export function getShelterUpgradeCost(upgrade, level) {
  if (!upgrade || level >= upgrade.maxLevel) {
    return null;
  }
  return Math.max(0, Math.round(upgrade.baseCost + upgrade.costStep * level));
}

function createRunObjectives(meta = {}) {
  const runIndex = Math.max(0, Math.floor(Number(meta.completedRuns ?? 0)));
  const objectives = [
    RUN_OBJECTIVE_POOL[runIndex % RUN_OBJECTIVE_POOL.length],
    RUN_OBJECTIVE_POOL[(runIndex + 1) % RUN_OBJECTIVE_POOL.length],
  ];
  return objectives.map((objective) => ({ ...objective }));
}

export function hasUnlocked(meta, abilityId) {
  return meta.unlockedAbilities.includes(abilityId);
}

const ARM_SIDES = ["left", "right"];
const LEGACY_DEFAULT_LEFT_ARM_ID = "shotgun-arm-a";
const LEGACY_DEFAULT_RIGHT_ARM_ID = "pistol-arm-a";
const LEGACY_DEFAULT_LEFT_MODULES = ["recoil-amplifier", "impact-barrier", "spread-reducer"];
const LEGACY_DEFAULT_RIGHT_MODULES = ["magazine-extender", "knockdown-booster"];

function hasSameModules(modules, expected) {
  const source = Array.isArray(modules) ? modules : [];
  return source.length === expected.length && expected.every((moduleId, index) => source[index] === moduleId);
}

function migrateLegacyDefaultArmState(side, armState, fallbackArm) {
  if (side === "left"
    && fallbackArm.armId === LEGACY_DEFAULT_LEFT_ARM_ID
    && !armState?.armId
    && hasSameModules(armState?.modules, [])) {
    return { ...fallbackArm };
  }
  if (side === "left"
    && !fallbackArm.armId
    && armState?.armId === LEGACY_DEFAULT_LEFT_ARM_ID
    && hasSameModules(armState.modules, LEGACY_DEFAULT_LEFT_MODULES)) {
    return { ...fallbackArm };
  }
  if (side === "right"
    && fallbackArm.armId === LEGACY_DEFAULT_RIGHT_ARM_ID
    && armState?.armId === LEGACY_DEFAULT_RIGHT_ARM_ID
    && hasSameModules(armState.modules, LEGACY_DEFAULT_RIGHT_MODULES)) {
    return {
      ...armState,
      modules: [],
    };
  }
  return armState;
}

function getDefaultArmState(data, side) {
  const defaultLoadout = data.defaultLoadout || {};
  const defaultArm = defaultLoadout.arms?.[side] || {};
  return {
    side,
    armId: defaultArm.armId ?? (side === "right" ? "pistol-arm-a" : null),
    magazine: defaultArm.magazine ?? null,
    modules: Array.isArray(defaultArm.modules) ? [...defaultArm.modules].slice(0, 3) : [],
    reloadTimer: 0,
    reloadDuration: 0,
    fireCooldownTimer: 0,
  };
}

export function getArmWeapon(data, armId) {
  return data.armWeapons?.[armId] || null;
}

export function getWeaponModule(data, moduleId) {
  return data.weaponModules?.[moduleId] || null;
}

export function getPartDefinition(data, partId) {
  return data.parts?.[partId] || null;
}

export function getDreamDefinition(data, dreamId) {
  return data.dreams?.[dreamId] || null;
}

export function normalizePartInstance(data, partLike) {
  const definition = typeof partLike === "string" ? getPartDefinition(data, partLike) : getPartDefinition(data, partLike?.id);
  if (!definition) {
    return null;
  }
  return {
    ...deepClone(definition),
    ...(typeof partLike === "object" ? deepClone(partLike) : {}),
    id: definition.id,
    name: definition.name,
    slot: definition.slot,
    statModifiers: { ...(definition.statModifiers || {}), ...(partLike?.statModifiers || {}) },
    memoryResidue: Number(partLike?.memoryResidue ?? definition.memoryResidue ?? definition.corruption ?? 0),
    corruption: Number(partLike?.corruption ?? definition.corruption ?? definition.memoryResidue ?? 0),
    purified: Boolean(partLike?.purified ?? definition.purified),
  };
}

export function ensurePartInventory(meta, data) {
  meta.partInventory = Array.isArray(meta.partInventory)
    ? meta.partInventory.map((part) => normalizePartInstance(data, part)).filter(Boolean)
    : [];
  meta.attachedParts = Array.isArray(meta.attachedParts)
    ? meta.attachedParts.map((part) => normalizePartInstance(data, part)).filter(Boolean)
    : [];
  meta.seenDreamIds = Array.isArray(meta.seenDreamIds) ? meta.seenDreamIds.map(String) : [];
  return meta.partInventory;
}

export function getAttachedPartForSlot(meta, data, slot) {
  ensurePartInventory(meta, data);
  return meta.attachedParts.find((part) => part.slot === slot) || null;
}

export function getAttachedParts(meta, data) {
  ensurePartInventory(meta, data);
  return meta.attachedParts;
}

export function attachPartToSlot(meta, data, partId) {
  const part = normalizePartInstance(data, partId);
  if (!part) {
    return null;
  }
  ensurePartInventory(meta, data);
  if (!meta.partInventory.some((entry) => entry.id === part.id)) {
    meta.partInventory.push(part);
  }
  meta.attachedParts = meta.attachedParts.filter((entry) => entry.slot !== part.slot);
  meta.attachedParts.push(part);
  return part;
}

export function computeMemoryDrift(meta, data) {
  return getAttachedParts(meta, data).reduce((total, part) => total + Math.max(0, Number(part.memoryResidue ?? part.corruption ?? 0)), 0);
}

export function createIdentityState(meta, data) {
  const memoryDrift = computeMemoryDrift(meta, data);
  return {
    stability: Math.max(0, 100 - memoryDrift),
    memoryDrift,
    attachedParts: getAttachedParts(meta, data).map((part) => part.id),
    seenDreamIds: Array.isArray(meta.seenDreamIds) ? [...meta.seenDreamIds] : [],
  };
}

export function computeArmWeaponStats(data, armState = {}) {
  const weapon = getArmWeapon(data, armState.armId) || {};
  if (!armState?.armId || !weapon.id) {
    return {
      id: armState?.armId || `empty-${armState?.side || "arm"}`,
      label: "EMPTY",
      type: "empty",
      equipped: false,
      fireMode: "semi",
      aimUi: "empty",
      ammoType: "none",
      magazineSize: 0,
      reloadDuration: 0,
      damage: 0,
      humanoidDamage: 0,
      droneDamage: 0,
      spread: 0,
      recoil: 0,
      fireCooldown: 0,
      range: 0,
      hitRadius: 0,
      headshotMultiplier: 1,
      knockdownPower: 0,
      staggerDamage: 0,
      airActionCost: 0,
      missileCount: 0,
      barrierDuration: 0,
      barrierStrength: 0,
      modules: [],
    };
  }
  const modules = Array.isArray(armState.modules) ? armState.modules.slice(0, 3) : [];
  const attachedPart = getPartDefinition(data, armState.attachedPartId);
  const attachedEffects = attachedPart?.statModifiers || {};
  let spreadMultiplier = 1;
  let recoilMultiplier = 1;
  let knockdownMultiplier = 1;
  let magazineBonus = 0;
  let missileCount = 0;
  let barrierDuration = 0;
  let barrierStrength = 0;
  let humanoidDamageBonus = 0;

  modules.forEach((moduleId) => {
    const effects = getWeaponModule(data, moduleId)?.effects || {};
    if (Number.isFinite(effects.spreadMultiplier)) {
      spreadMultiplier *= effects.spreadMultiplier;
    }
    if (Number.isFinite(effects.recoilMultiplier)) {
      recoilMultiplier *= effects.recoilMultiplier;
    }
    if (Number.isFinite(effects.knockdownMultiplier)) {
      knockdownMultiplier *= effects.knockdownMultiplier;
    }
    magazineBonus += Number.isFinite(effects.magazineBonus) ? effects.magazineBonus : 0;
    missileCount += Number.isFinite(effects.missileCount) ? effects.missileCount : 0;
    barrierDuration = Math.max(barrierDuration, Number.isFinite(effects.barrierDuration) ? effects.barrierDuration : 0);
    barrierStrength += Number.isFinite(effects.barrierStrength) ? effects.barrierStrength : 0;
    humanoidDamageBonus += Number.isFinite(effects.humanoidDamageBonus) ? effects.humanoidDamageBonus : 0;
  });
  if (Number.isFinite(attachedEffects.spreadMultiplier)) {
    spreadMultiplier *= attachedEffects.spreadMultiplier;
  }
  if (Number.isFinite(attachedEffects.recoilMultiplier)) {
    recoilMultiplier *= attachedEffects.recoilMultiplier;
  }
  if (Number.isFinite(attachedEffects.knockdownMultiplier)) {
    knockdownMultiplier *= attachedEffects.knockdownMultiplier;
  }
  magazineBonus += Number.isFinite(attachedEffects.magazineBonus) ? attachedEffects.magazineBonus : 0;
  humanoidDamageBonus += Number.isFinite(attachedEffects.humanoidDamageBonus) ? attachedEffects.humanoidDamageBonus : 0;

  const magazineSize = Math.max(1, Math.floor((weapon.magazineSize ?? 1) + magazineBonus));
  const damage = Math.max(0, Number(weapon.damage ?? 1));
  const humanoidDamage = Math.max(0, Number(weapon.humanoidDamage ?? damage) + humanoidDamageBonus);

  return {
    id: weapon.id || armState.armId || "unknown-arm",
    label: weapon.label || armState.armId || "Arm",
    type: weapon.type || "shotgun",
    equipped: true,
    fireMode: weapon.fireMode === "auto" ? "auto" : "semi",
    aimUi: weapon.aimUi || weapon.type || "shotgun",
    ammoType: weapon.ammoType || "shell",
    magazineSize,
    reloadDuration: Math.max(0.05, Number(weapon.reloadDuration ?? 0.8)),
    damage,
    humanoidDamage,
    droneDamage: Math.max(0, Number(weapon.droneDamage ?? damage)),
    spread: Math.max(0, Number(weapon.spread ?? 0) * spreadMultiplier),
    recoil: Math.max(0, Number(weapon.recoil ?? 0) * recoilMultiplier),
    fireCooldown: Math.max(0.03, Number(weapon.fireCooldown ?? 0.2)),
    range: Math.max(32, Number(weapon.range ?? 520)),
    closeRange: Math.max(0, Number(weapon.closeRange ?? 0)),
    closeRangeAngle: Math.max(0.1, Number(weapon.closeRangeAngle ?? 1.35)),
    closeRangeDamageMultiplier: Math.max(1, Number(weapon.closeRangeDamageMultiplier ?? 1)),
    hitRadius: Math.max(1, Number(weapon.hitRadius ?? 32)),
    headshotMultiplier: Math.max(1, Number(weapon.headshotMultiplier ?? 2)),
    knockdownPower: Math.max(0, Number(weapon.knockdownPower ?? 1) * knockdownMultiplier),
    staggerDamage: Math.max(0, Number(weapon.staggerDamage ?? 0) * knockdownMultiplier),
    airActionCost: Math.max(0, Math.floor(Number(weapon.airActionCost ?? 0))),
    missileCount: Math.max(0, Math.floor(missileCount)),
    barrierDuration,
    barrierStrength,
    modules,
  };
}

export function createWeaponLoadoutState(data) {
  const defaultLoadout = data.defaultLoadout || {};
  const reserveAmmo = {
    ...(defaultLoadout.reserveAmmo || {}),
  };
  const arms = {};

  ARM_SIDES.forEach((side) => {
    const armState = getDefaultArmState(data, side);
    const attachedPart = getAttachedPartForSlot(data.__meta || {}, data, side === "right" ? "rightArm" : "leftArm");
    if (attachedPart) {
      armState.attachedPartId = attachedPart.id;
    }
    const stats = computeArmWeaponStats(data, armState);
    armState.magazine = stats.equipped
      ? Number.isFinite(armState.magazine)
        ? clampValue(Math.floor(armState.magazine), 0, stats.magazineSize)
        : stats.magazineSize
      : 0;
    arms[side] = armState;
    if (!Number.isFinite(reserveAmmo[stats.ammoType])) {
      reserveAmmo[stats.ammoType] = 0;
    }
  });

  return {
    selectedSide: defaultLoadout.selectedSide === "left" ? "left" : "right",
    selectedSlot: defaultLoadout.selectedSide === "left" ? "left" : "right",
    reserveAmmo,
    arms,
  };
}

export function ensureWeaponLoadoutState(run, data) {
  const fallback = createWeaponLoadoutState(data);
  if (!run.weapons || typeof run.weapons !== "object") {
    run.weapons = fallback;
    run.weapons.selectedSlot = run.weapons.selectedSide;
    return run.weapons;
  }

  run.weapons.selectedSide = run.weapons.selectedSide === "right" ? "right" : "left";
  run.weapons.selectedSlot = ["left", "right", "melee"].includes(run.weapons.selectedSlot)
    ? run.weapons.selectedSlot
    : run.weapons.selectedSide;
  run.weapons.reserveAmmo = {
    ...fallback.reserveAmmo,
    ...(run.weapons.reserveAmmo || {}),
  };
  run.weapons.arms = run.weapons.arms && typeof run.weapons.arms === "object"
    ? run.weapons.arms
    : {};

  ARM_SIDES.forEach((side) => {
    const fallbackArm = fallback.arms[side];
    const savedArm = migrateLegacyDefaultArmState(side, run.weapons.arms[side], fallbackArm);
    const armState = {
      ...fallbackArm,
      ...(savedArm || {}),
    };
    armState.side = side;
    armState.modules = Array.isArray(armState.modules) ? armState.modules.slice(0, 3) : [...fallbackArm.modules];
    armState.reloadTimer = Math.max(0, Number(armState.reloadTimer ?? 0));
    armState.reloadDuration = Math.max(0, Number(armState.reloadDuration ?? 0));
    armState.fireCooldownTimer = Math.max(0, Number(armState.fireCooldownTimer ?? 0));

    const stats = computeArmWeaponStats(data, armState);
    armState.magazine = stats.equipped
      ? Number.isFinite(armState.magazine)
        ? clampValue(Math.floor(armState.magazine), 0, stats.magazineSize)
        : stats.magazineSize
      : 0;
    if (!Number.isFinite(run.weapons.reserveAmmo[stats.ammoType])) {
      run.weapons.reserveAmmo[stats.ammoType] = fallback.reserveAmmo[stats.ammoType] ?? 0;
    }
    run.weapons.arms[side] = armState;
  });

  const selectedArm = run.weapons.arms[run.weapons.selectedSide];
  if (!computeArmWeaponStats(data, selectedArm).equipped) {
    const equippedSide = ARM_SIDES.find((side) => computeArmWeaponStats(data, run.weapons.arms[side]).equipped);
    if (equippedSide) {
      run.weapons.selectedSide = equippedSide;
      if (run.weapons.selectedSlot !== "melee") {
        run.weapons.selectedSlot = equippedSide;
      }
    }
  }

  return run.weapons;
}

export function createRunState(data, meta) {
  data.__meta = meta || {};
  const upgrades = normalizeMetaUpgrades(meta?.upgrades);
  const getUpgradeBonus = (stat) => SHELTER_UPGRADES
    .filter((upgrade) => upgrade.stat === stat)
    .reduce((total, upgrade) => total + (upgrades[upgrade.id] || 0) * upgrade.valuePerLevel, 0);
  const movement = data.player.movement;
  const maxDashCount = Math.max(1, Math.floor(movement.maxDashCount ?? 1));
  const startEntrance = (data.entrances || []).find((entry) => entry.id === "start")
    || (data.entrances || [])[0]
    || data.player.spawn;
  const player = {
    x: startEntrance.x,
    y: startEntrance.y,
    lastSafeGroundX: startEntrance.x,
    lastSafeGroundY: startEntrance.y,
    width: data.player.size.width,
    height: data.player.size.height,
    standHeight: data.player.size.height,
    crouchHeight: movement.crouchHeight,
    vx: 0,
    vy: 0,
    facing: Math.sign(startEntrance.facing ?? 1) || 1,
    onGround: true,
    wasOnGround: true,
    movementState: MOVEMENT_STATES.GROUNDED,
    attackCooldown: 0,
    attackWindow: 0,
    attackToolActive: false,
    attackAirHoldTimer: 0,
    attackHits: new Set(),
    attackDamage: data.player.attackDamage,
    lightActive: false,
    invulnTimer: 0,
    meleeKnockbackTimer: 0,
    meleeKnockbackDirection: 0,
    meleeKnockbackSpeed: 0,
    meleeKnockbackRemaining: 0,
    coyoteTimer: movement.coyoteTimeMs / 1000,
    jumpBufferTimer: 0,
    jumpHeldLastFrame: false,
    dashAvailable: true,
    dashMaxCount: maxDashCount,
    dashCharges: maxDashCount,
    dashInvulnerable: movement.dashInvulnerable,
    slideInvulnerable: movement.slideInvulnerable ?? true,
    dashTimer: 0,
    dashWindupTimer: 0,
    dashCooldownTimer: 0,
    dashDirection: 0,
    dashVectorX: 1,
    dashVectorY: 0,
    dashDistanceScale: 1,
    dashStartedAirborne: false,
    enemyGrabDashTargetId: null,
    grabbedEnemyId: null,
    grabbedEnemyHangSide: 0,
    downDashActive: false,
    downDashStartY: null,
    downDashStartFootY: null,
    dashCarryTimer: 0,
    dashCarrySpeed: 0,
    sprintCharge: 0,
    sprintDirection: 0,
    sprintPrimed: false,
    capsDashLastTapDirection: 0,
    capsDashTapTimer: 0,
    capsDashHoldDirection: 0,
    noMoveInputTimer: 0,
    sprintJumpCarryTimer: 0,
    sprintJumpCarrySpeed: 0,
    verticalMomentum: 0,
    verticalMomentumTimer: 0,
    verticalMomentumStage: 0,
    verticalMomentumFlashTimer: 0,
    verticalMomentumLastAction: null,
    verticalMomentumBoostActive: false,
    slideTimer: 0,
    slideDirection: 0,
    slideSpeed: 0,
    slideExitPending: false,
    slideExitDirection: 0,
    slideExitSpeed: 0,
    slideFrictionFxTimer: 0,
    groundSlopeDirection: 0,
    hoverActive: false,
    hoverBoostActive: false,
    hoverParticleTimer: 0,
    airDashHoverTimer: 0,
    airDashDirectionGraceTimer: 0,
    airDashDirectionPending: false,
    airDashPendingDirX: 0,
    airDashPendingDirY: 0,
    airDashHoverConsumed: false,
    wallDirection: 0,
    wallContactId: null,
    wallSliding: false,
    wallGraceTimer: 0,
    wallGraceDirection: 0,
    wallGraceWallId: null,
    wallSlideGraceTimer: 0,
    wallSlideGraceDirection: 0,
    wallSlideSlowTimer: 0,
    wallSlideSlowDirection: 0,
    wallSlideSlowWallKey: null,
    speedRetentionTimer: 0,
    retainedSpeed: 0,
    braceCooldownTimer: 0,
    braceConsumedWallId: null,
    braceHolding: false,
    braceHoldWallId: null,
    braceHoldDirection: 0,
    braceHoldLaunchDirection: 0,
    braceHoldSpeed: 0,
    braceHoldTimer: 0,
    braceTimedOutWallId: null,
    braceReleaseTimer: 0,
    wallRunActive: false,
    wallRunDirection: 0,
    wallRunSpeed: 0,
    wallRunTimer: 0,
    wallRunStartY: null,
    wallRunClimbLimit: 0,
    wallRunWallId: null,
    wallRunTimedOutDirection: 0,
    wallRunTimedOutWallId: null,
    wallRunLockedTargets: [],
    standingOnDynamicId: null,
    wallJumpLockTimer: 0,
    wallJumpLockDirection: 0,
    crouchRequested: false,
    crouchBlocked: false,
    wallSlideDustTimer: 0,
    dashTrailTimer: 0,
    canInteract: true,
    apexGravityActive: false,
    jumpCornerCorrected: false,
    dashCornerCorrected: false,
    dashCarryActive: false,
    sprintActive: false,
    sprintJumpBoostActive: false,
    zipLineActive: false,
    zipLineId: null,
    zipLineProgress: 0,
    zipLineDirection: 1,
    zipLineSpeed: 0,
    slideJumpBoostActive: false,
    dashJumpBoostActive: false,
    speedRetentionActive: false,
    bufferedLandingJumpActive: false,
    wallSlideGraceActive: false,
    braceActive: false,
    braceHoldActive: false,
    wallRunBoostActive: false,
    dashResetActive: false,
    recoilShotMaxCharges: Math.max(1, Math.floor(movement.recoilShotCharges ?? 1)),
    recoilShotCharges: Math.max(1, Math.floor(movement.recoilShotCharges ?? 1)),
    recoilShotCooldownTimer: 0,
    recoilShotTimer: 0,
    recoilShotActive: false,
    recoilSpinTimer: 0,
    recoilSpinDuration: 0,
    recoilSpinFacing: 1,
    recoilShotAirborne: false,
    recoilShotFacing: 1,
    recoilShotPitch: 0,
    recoilFocusActive: false,
    recoilFocusBlend: 0,
    recoilAimFacing: 1,
    recoilAimPitch: 0,
    weaponReloadHoldConsumed: false,
    armSwitchReloadHoldConsumed: false,
    recoilJumpChargeActive: false,
    recoilJumpChargeFocusSpent: 0,
    recoilJumpChargeMultiplier: 1,
    recoilJumpChargePendingMultiplier: 1,
    recoilJumpChargePendingShot: false,
    recoilJumpLastDirX: 1,
    recoilJumpLastDirY: 0,
    recoilJumpChargeEffectStep: 0,
    recoilAimX: 0,
    recoilAimY: 1,
    recoilDirX: 0,
    recoilDirY: -1,
    recoilCameraTimer: 0,
    recoilCameraHoldUntilLanding: false,
    recoilCameraReturning: false,
    recoilCameraDirX: 0,
    recoilCameraDirY: -1,
  };

  const cameraConfig = getCameraConfig(data);
  const cameraZoom = clampValue(cameraConfig.zoom ?? 1, 0.5, 2.5);
  const viewportWidth = CAMERA_SCREEN_WIDTH / cameraZoom;
  const viewportHeight = CAMERA_SCREEN_HEIGHT / cameraZoom;
  const cameraBounds = getCameraBounds(data, viewportWidth, viewportHeight, cameraConfig);
  const focusX = cameraConfig.lookAheadEnabled ? (cameraConfig.neutralFocusX ?? 0.5) : CAMERA_FOCUS_X;
  const focusY = cameraConfig.lookAheadEnabled ? (cameraConfig.neutralFocusY ?? 0.5) : CAMERA_FOCUS_Y;
  const initialCameraX = clampValue(player.x - viewportWidth * focusX, cameraBounds.minX, cameraBounds.maxX);
  const initialCameraY = clampValue(player.y - viewportHeight * focusY, cameraBounds.minY, cameraBounds.maxY);
  const levelRuntime = createLevelRuntimeState(data);
  const currentLevelId = data.currentLevelId || data.defaultLevelId || "movement-lab-01";

  return {
    maxHp: Math.max(1, Number(data.player.maxHp ?? 100) + getUpgradeBonus("maxHp")),
    maxSanity: Math.max(1, Number(data.player.maxSanity ?? 100)),
    maxBattery: Math.max(1, Number(data.player.maxBattery ?? 100) + getUpgradeBonus("maxBattery")),
    hp: Math.max(1, Number(data.player.maxHp ?? 100) + getUpgradeBonus("maxHp")),
    sanity: Math.min(
      Math.max(1, Number(data.player.maxSanity ?? 100)),
      Math.max(1, Number(data.player.startingSanity ?? data.player.maxSanity ?? 100)),
    ),
    battery: Math.max(1, Number(data.player.maxBattery ?? 100) + getUpgradeBonus("maxBattery")),
    materials: 0,
    lootWeight: 0,
    lootCapacity: Math.max(1, Number(data.player.lootCapacity ?? 16) + getUpgradeBonus("lootCapacity")),
    objectives: createRunObjectives(meta || {}),
    focus: 100,
    focusMax: 100,
    focusDepleted: false,
    heatFailureNotified: false,
    focusActive: false,
    playerBody: createPlayerBodyStatus(data),
    playerBodyVersion: 2,
    day: 1,
    time: 0,
    timePhase: "day",
    nightActive: false,
    nightTransitionTimer: 0,
    shelterExitCooldown: 0,
    routeTransition: {
      active: false,
      phase: "idle",
      timer: 0,
      duration: 0.42,
      routeExit: null,
      fromLevelId: currentLevelId,
    },
    waterRespawnPoint: {
      levelId: currentLevelId,
      x: player.x,
      y: player.y,
      facing: player.facing || 1,
    },
    currentLevelId,
    levelStates: {},
    map: {
      visitedLevelIds: [currentLevelId],
      discoveredLevelIds: [currentLevelId],
      discoveredRouteIds: [],
      exploredCellsByLevel: {
        [currentLevelId]: [],
      },
    },
    mapOverlay: {
      active: false,
      zoom: 1,
      panX: 0,
      panY: 0,
      dragging: false,
      dragPointerId: null,
      dragStartX: 0,
      dragStartY: 0,
      dragStartPanX: 0,
      dragStartPanY: 0,
    },
    inventoryOverlay: {
      active: false,
      category: "all",
      selectedIndex: 0,
    },
    npcDialogue: {
      active: false,
      placementId: "",
      npcId: "",
      nodeId: "",
      line: "",
      choices: [],
      choiceIndex: 0,
      timerSeconds: 6,
      timerElapsed: 0,
      timeoutChoiceId: "",
      timeoutChoice: null,
      completed: false,
      completedAt: 0,
      postAction: null,
      pendingRouteExit: null,
    },
    shelterRest: createShelterRestState(),
    weapons: createWeaponLoadoutState(data),
    player,
    interactables: data.interactables.map((item) => ({
      ...deepClone(item),
      used: false,
    })),
    lootCrates: (data.lootCrates || []).map((crate, index) => createLootCrateState(crate, data, index)),
    vaultDoors: (data.vaultDoors || []).map((door, index) => createVaultDoorState(door, index)),
    vaultLoot: (data.vaultLoot || []).map((loot, index) => createVaultLootState(loot, index)),
    escapeExits: (data.escapeExits || []).map((exit, index) => createEscapeExitState(exit, index)),
    escapeBarriers: (data.escapeBarriers || []).map((barrier, index) => createEscapeBarrierState(barrier, index)),
    vaultEscape: createVaultEscapeState(data),
    loot: {
      active: false,
      crateId: null,
      selectedIndex: 0,
      holdItemId: null,
      holdProgress: 0,
      rareSignalTimer: 0,
      lastRarity: null,
    },
    lootInventory: [],
    inventory: {
      badge: false,
      items: [],
    },
    partInventory: ensurePartInventory(meta || {}, data).map((part) => deepClone(part)),
    identity: createIdentityState(meta || {}, data),
    encounters: {
      guard: createGuardState(data.encounters.find((entry) => entry.id === "guard")),
      ritualist: createRitualistState(data.encounters.find((entry) => entry.id === "ritualist")),
    },
    threats: data.nightThreats.map((threat) => createThreatState(threat)),
    hostileDrones: (data.hostileDrones || []).map((drone) => createHostileDroneState(drone)),
    humanoidEnemies: (data.humanoidEnemies || []).map((enemy) => createHumanoidEnemyState(enemy)),
    enemyShots: [],
    dodgeSlowTimer: 0,
    dodgeSlowDuration: 0,
    dodgeFx: [],
    playerBullets: [],
    damageNumbers: [],
    faceOff: {
      active: false,
      targetId: null,
      hoverPart: null,
      selectedPart: "torso",
      selectedDialogueKey: "KeyW",
      acquireTargetId: null,
      acquireTimer: 0,
      acquireProgress: 0,
      acquireDuration: data.faceOff?.acquireDuration ?? 1,
      entryTransitionTimer: 0,
      entryTransitionStartedAt: 0,
      entryTransitionDuration: data.faceOff?.entryZoomDuration ?? 1,
      cursorAssistTimer: 0,
      cursorAssistDuration: data.faceOff?.cursorAssistDuration ?? 0.34,
      cursorAssistStartX: CAMERA_SCREEN_WIDTH / 2,
      cursorAssistStartY: CAMERA_SCREEN_HEIGHT / 2,
      cursorAssistTargetX: CAMERA_SCREEN_WIDTH / 2,
      cursorAssistTargetY: 327,
      encounterState: "ambushed",
      enemyLine: "",
      enemyLineVisible: "",
      enemyLineIndex: 0,
      enemyLineTimer: 0,
      enemyLineCharDelay: data.faceOff?.enemyLineCharDelay ?? 0.035,
      choiceRevealTimer: 0,
      choiceRevealHold: data.faceOff?.enemyLineHoldDuration ?? 0.35,
      choiceRevealDuration: data.faceOff?.choiceSlideDuration ?? 0.26,
      choiceRevealProgress: 0,
      choicesReady: false,
      shotShakeTimer: 0,
      shotShakeDuration: data.faceOff?.shotShakeDuration ?? 0.22,
      shotShakeIntensity: data.faceOff?.shotShakeIntensity ?? 18,
      shotFlashTimer: 0,
      shotFlashDuration: data.faceOff?.shotFlashDuration ?? 0.16,
      visualState: "idle",
      visualStateTimer: 0,
      timeline: 0,
      triggerLimit: data.faceOff?.triggerLimit ?? 4.5,
      result: null,
      resultTimer: 0,
      aiRequestId: 0,
      aiPending: false,
      spokenLine: "",
      message: "",
    },
    ...levelRuntime,
    clueLog: data.world.startClueLog?.length
      ? [...data.world.startClueLog]
      : [
        "피드를 먼저 읽어라.",
      ],
    clueSeen: [],
    prompt: "",
    promptWorld: null,
    message: data.world.startMessage || "투입 완료.",
    noticeTimer: 3.6,
    attackFx: [],
    recoilFx: [],
    weaponMissiles: [],
    weaponBarriers: [],
    weaponKick: null,
    particles: [],
    spilledLoot: [],
    afterimages: [],
    recoilFocusAfterimages: [],
    recoilFocusAfterimageTimer: 0,
    recoilFocusAfterimageSerial: 0,
    cameraX: initialCameraX,
    cameraY: initialCameraY,
    cameraUserZoom: 1,
    cameraZoom,
    cameraFocusX: focusX,
    cameraFocusY: focusY,
    cameraLookDirection: player.facing,
    cameraTargetX: initialCameraX,
    cameraTargetY: initialCameraY,
    screenShakeTimer: 0,
    screenShakeDuration: 0,
    screenShakeIntensity: 0,
    screenShakeDirX: 0,
    screenShakeDirY: 0,
    cameraTargetZoom: cameraZoom,
    cameraLookAhead: 0,
    cameraDownLookAhead: 0,
    cameraSpeedRatio: 0,
    cameraSpeedRawRatio: 0,
    cameraSpeedHoldRatio: 0,
    cameraSpeedHoldReturning: false,
    cameraDashSuppressTimer: 0,
    cameraIntent: "",
    cameraIntentPriority: 0,
    cameraFollowOnlyMode: true,
    activeCameraZoneId: null,
    activeCameraZoneLabel: null,
    cameraFallActive: false,
    cameraFallHeld: false,
    cameraFallHoldTimer: 0,
    cameraFallRatio: 0,
    cameraFallTargetYOffset: 0,
    pendingUnlocks: [],
    pendingStoryFlags: [],
    successfulReleaseIds: [],
    successfulHarvestIds: [],
    metaSnapshot: {
      trust: meta.trust,
      bankedMaterials: meta.bankedMaterials,
      securedLootCount: Array.isArray(meta.securedLoot) ? meta.securedLoot.length : 0,
      upgrades,
      unlockedAbilities: [...meta.unlockedAbilities],
    },
  };
}

export function createInitialState(data) {
  return {
    scene: SCENES.TITLE,
    pulse: 0,
    pressed: new Set(),
    justPressed: new Set(),
    justReleased: new Set(),
    keyHoldSeconds: new Map(),
    releasedKeyHoldSeconds: new Map(),
    capsLockActive: false,
    forceModernControls: false,
    mouse: {
      screenX: CAMERA_SCREEN_WIDTH / 2,
      screenY: CAMERA_SCREEN_HEIGHT / 2,
      primaryDown: false,
      secondaryDown: false,
      primaryJustPressed: false,
      secondaryJustPressed: false,
      clientX: null,
      clientY: null,
      onCanvas: false,
    },
    meta: loadMetaState(),
    run: null,
    save: {
      hasRun: false,
      lastSavedAt: null,
    },
    devControlsOpen: false,
    titleMenu: {
      menuIndex: 0,
      confirmingNewRun: false,
      lastHasRun: null,
    },
    openingIntro: {
      active: false,
      cutIndex: 0,
      timer: 0,
      completed: false,
    },
    shelterMenu: {
      menuIndex: 0,
      upgradeIndex: 0,
    },
    shelter: {
      menuIndex: 0,
      upgradeIndex: 0,
      talk: {
        active: false,
        requestId: 0,
        pending: false,
        topicIndex: 0,
        line: "",
        history: [],
        choices: [],
        choiceIndex: 0,
        lastChoice: null,
        reaction: null,
        error: "",
        eventResult: null,
      },
    },
    sceneTimer: 0,
    debugFrame: 0,
    debugLastNow: 0,
    debugLastDt: 0,
    statusText: "C: 입장",
    shelterDreamEvent: null,
    resultSummary: null,
    currentControls: [],
    liveEdit: {
      active: false,
      hoverPlatformIndex: null,
      selectedPlatformIndex: null,
      drag: null,
      saveFlashTimer: 0,
    },
    debug: {
      active: false,
    },
    testDebug: {
      active: false,
    },
    data,
  };
}

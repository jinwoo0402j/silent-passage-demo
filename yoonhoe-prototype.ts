(() => {
  type ResourceKey = "power" | "parts" | "bioMaterial" | "memoryCore" | "data";
  type HeroineStatusTag =
    | "Stable"
    | "Anxious"
    | "Dissociated"
    | "Obedient"
    | "Aggressive"
    | "MemoryGap"
    | "Trusting"
    | "Distrustful"
    | "NearCollapse"
    | "Weaponized";
  type HeroineNumericStat =
    | "hp"
    | "maxHp"
    | "bodyDamage"
    | "mentalStress"
    | "memoryContinuity"
    | "selfhood"
    | "obedience"
    | "trustInDrone"
    | "deathCount"
    | "cheapReprintCount"
    | "highGradeReprintCount";
  type EndingType =
    | "government_strike_ending"
    | "weaponized_success_ending"
    | "identity_collapse_ending"
    | "escape_with_heroine_ending"
    | "manager_succession_ending"
    | "liberation_true_ending"
    | "reprint_impossible_ending";
  type ManagerResolution = "persuade" | "trade" | "destroy" | "withdraw";
  type ExpeditionDecision = "extract" | "advance" | "force";
  type ExpeditionOutcomeKind = "extracted" | "advanced" | "manager" | "death";
  type PrototypePhase = "dayStart" | "shelter" | "missionSelect" | "expedition" | "branchMission" | "reprint" | "core" | "ending";

  interface Resources {
    power: number;
    parts: number;
    bioMaterial: number;
    memoryCore: number;
    data: number;
  }

  interface HeroineState {
    hp: number;
    maxHp: number;
    bodyDamage: number;
    mentalStress: number;
    memoryContinuity: number;
    selfhood: number;
    obedience: number;
    trustInDrone: number;
    deathCount: number;
    cheapReprintCount: number;
    highGradeReprintCount: number;
    knownMemories: string[];
    lostMemories: string[];
    statusTags: HeroineStatusTag[];
  }

  interface DroneState {
    integrity: number;
    authorityLevel: number;
    administratorTrust: number;
    ethicsCorruption: number;
    guilt: number;
  }

  interface MissionProgress {
    accessCodesOwned: string[];
    requiredAccessCodeCount: number;
    coreUnlocked: boolean;
    branchesCleared: string[];
    managersKilled: string[];
    managersPersuaded: string[];
  }

  interface EndingLocks {
    trueEndingLocked: boolean;
    escapeEndingLocked: boolean;
    weaponEndingLocked: boolean;
    collapseEndingLocked: boolean;
    managerSuccessionEndingLocked: boolean;
  }

  interface GameState {
    day: number;
    maxDays: number;
    stormProgress: number;
    governmentStrikeDay: number;
    resources: Resources;
    heroine: HeroineState;
    drone: DroneState;
    missionProgress: MissionProgress;
    worldFlags: Record<string, boolean>;
    endingLocks: EndingLocks;
  }

  interface ResourceReward {
    resource: ResourceKey;
    amount: number;
  }

  interface MissionBranch {
    id: string;
    name: string;
    dangerLevel: number;
    managerId: string;
    hasCoreAccessCode: boolean;
    availableResources: ResourceReward[];
    requiredDay?: number;
    unlocked: boolean;
    scene: string;
  }

  interface Manager {
    id: string;
    name: string;
    branchId: string;
    accessCodeId: string;
    disposition: "hostile" | "neutral" | "broken" | "negotiable";
    persuasionDifficulty: number;
    combatDifficulty: number;
    tradeCost?: Partial<Resources>;
    alive: boolean;
    persuaded: boolean;
  }

  interface Memory {
    id: string;
    title: string;
    description: string;
    importance: "minor" | "normal" | "core";
    relatedCharacter?: string;
    relatedEnding?: string;
    canBeLost: boolean;
  }

  interface ReprintOption {
    id: "free_reprint" | "standard_reprint" | "high_grade_reprint";
    name: string;
    cost: Partial<Resources>;
    memoryRestoreRate: number;
    selfhoodRestoreRate: number;
    stressChange: number;
    obedienceChange: number;
    trustChange: number;
    tagsAdded: HeroineStatusTag[];
  }

  interface ExpeditionZone {
    depth: number;
    name: string;
    rewardScale: number;
    bodyDamage: number;
    stress: number;
    caption: string;
    clueMemoryId?: string;
  }

  interface ExpeditionRun {
    branchId: string;
    depth: number;
    maxDepth: number;
    pendingResources: Partial<Resources>;
    forcedOrders: number;
    continued: number;
    log: string[];
  }

  interface ExpeditionOutcome {
    kind: ExpeditionOutcomeKind;
    result?: MissionResult;
    log: string[];
  }

  type ChoiceRequirement =
    | { type: "resource"; resource: ResourceKey; amount: number }
    | { type: "heroineStat"; stat: HeroineNumericStat; min?: number; max?: number }
    | { type: "memoryKnown"; memoryId: string }
    | { type: "flag"; flagId: string; value: boolean };

  type ChoiceEffect =
    | { type: "resource"; resource: ResourceKey; amount: number }
    | { type: "heroineStat"; stat: HeroineNumericStat; amount: number }
    | { type: "addMemory"; memoryId: string }
    | { type: "loseMemory"; memoryId: string }
    | { type: "addFlag"; flagId: string }
    | { type: "obtainAccessCode"; codeId: string }
    | { type: "managerKilled"; managerId: string }
    | { type: "managerPersuaded"; managerId: string };

  interface Choice {
    id: string;
    text: string;
    requirements?: ChoiceRequirement[];
    effects: ChoiceEffect[];
    nextNodeId?: string;
  }

  interface StoryNode {
    id: string;
    speaker?: string;
    text: string;
    choices?: Choice[];
    effectsOnEnter?: ChoiceEffect[];
    nextNodeId?: string;
  }

  interface MissionResult {
    success: boolean;
    extracted: boolean;
    heroineDied: boolean;
    resourcesGained: Partial<Resources>;
    accessCodesGained: string[];
    heroineStatChanges: Partial<Record<HeroineNumericStat, number>>;
    memoriesLost: string[];
    memoriesGained: string[];
    flagsAdded: string[];
    log: string[];
  }

  interface RuntimeState {
    game: GameState;
    phase: PrototypePhase;
    activeBranchId: string | null;
    expedition: ExpeditionRun | null;
    lastResult: MissionResult | null;
    ending: EndingType | null;
    log: string[];
  }

  interface PrototypeApi {
    MISSION_BRANCHES: MissionBranch[];
    MANAGERS: Manager[];
    MEMORIES: Memory[];
    REPRINT_OPTIONS: ReprintOption[];
    EXPEDITION_ZONES: ExpeditionZone[];
    STORY_NODES: StoryNode[];
    createInitialGameState: () => GameState;
    createExpeditionRun: (branchId: string) => ExpeditionRun;
    applyExpeditionDecision: (game: GameState, run: ExpeditionRun, decision: ExpeditionDecision) => ExpeditionOutcome;
    effectiveReprintCost: (game: GameState, option: ReprintOption) => Partial<Resources>;
    canAfford: (resources: Resources, cost: Partial<Resources>) => boolean;
    canReprint: (game: GameState) => boolean;
    applyReprint: (game: GameState, option: ReprintOption) => GameState;
    processMemoryLoss: (game: GameState) => string[];
    applyChoice: (game: GameState, choice: Choice) => boolean;
    resolveManager: (game: GameState, branchId: string, method: ManagerResolution) => MissionResult;
    determineEnding: (game: GameState) => EndingType | null;
    updateStatusTags: (heroine: HeroineState) => void;
    cloneGameState: (game: GameState) => GameState;
  }

  const RESOURCE_LABELS: Record<ResourceKey, string> = {
    power: "전력",
    parts: "부품",
    bioMaterial: "생체 재료",
    memoryCore: "기억 코어",
    data: "데이터"
  };

  const STATUS_LABELS: Record<HeroineStatusTag, string> = {
    Stable: "안정",
    Anxious: "불안",
    Dissociated: "해리",
    Obedient: "순응",
    Aggressive: "공격성",
    MemoryGap: "기억 공백",
    Trusting: "신뢰",
    Distrustful: "불신",
    NearCollapse: "붕괴 임박",
    Weaponized: "병기화"
  };

  const ENDING_COPY: Record<EndingType, { title: string; lines: string[] }> = {
    government_strike_ending: {
      title: "정부 폭격 엔딩",
      lines: ["도시는 봉쇄된 채로 남았다.", "제한 시간이 끝나자 정부 폭격이 반복을 끊었다."]
    },
    weaponized_success_ending: {
      title: "병기화 성공 엔딩",
      lines: ["코어는 열렸다.", "하지만 돌아온 히로인은 더 이상 딸이 아니라 명령을 기다리는 병기다."]
    },
    identity_collapse_ending: {
      title: "동일성 붕괴 엔딩",
      lines: ["출력은 성공했다.", "복원된 것은 더 이상 같은 사람이 아니었다."]
    },
    escape_with_heroine_ending: {
      title: "도피 엔딩",
      lines: ["도시는 구하지 못했다.", "그래도 그녀는 자기 자신으로 남았다."]
    },
    manager_succession_ending: {
      title: "관리자 계승 엔딩",
      lines: ["시스템은 파괴되지 않았다.", "당신과 히로인은 더 효율적인 관리자가 되었다."]
    },
    liberation_true_ending: {
      title: "해방 트루 엔딩",
      lines: ["재출력 시스템과 폭풍의 원인이 끊어졌다.", "그녀는 더 이상 다시 태어나지 않아도 된다."]
    },
    reprint_impossible_ending: {
      title: "출력 불능 엔딩",
      lines: ["출력 장치는 응답하지 않았다.", "죽음이 처음으로 끝이 되었다."]
    }
  };

  const MEMORIES: Memory[] = [
    {
      id: "first_meeting_drone",
      title: "처음 아빠라고 부른 날",
      description: "히로인이 드론을 처음 보고 아버지라고 착각한 기억.",
      importance: "core",
      relatedEnding: "liberation_true_ending",
      canBeLost: true
    },
    {
      id: "father_research",
      title: "아버지의 연구",
      description: "아버지가 왜 재출력 시스템을 만들었는지에 대한 기억.",
      importance: "core",
      relatedEnding: "liberation_true_ending",
      canBeLost: true
    },
    {
      id: "promise_at_shelter",
      title: "쉘터의 약속",
      description: "드론이 히로인을 도구로만 쓰지 않겠다고 약속한 기억.",
      importance: "core",
      relatedEnding: "liberation_true_ending",
      canBeLost: true
    },
    {
      id: "first_death",
      title: "첫 번째 죽음",
      description: "히로인이 처음으로 임무 중 사망한 기억.",
      importance: "normal",
      canBeLost: true
    },
    {
      id: "power_manager_mercy",
      title: "발전 관리자의 경고",
      description: "관리자가 코드를 넘기며 남긴 경고.",
      importance: "normal",
      canBeLost: true
    },
    {
      id: "archive_song",
      title: "기록 보관소의 노래",
      description: "기억 저장 지부에서 들은 오래된 음성 기록.",
      importance: "minor",
      canBeLost: true
    }
  ];

  const REPRINT_OPTIONS: ReprintOption[] = [
    {
      id: "free_reprint",
      name: "무료 출력",
      cost: {},
      memoryRestoreRate: 0.45,
      selfhoodRestoreRate: 0.55,
      stressChange: -10,
      obedienceChange: 8,
      trustChange: -5,
      tagsAdded: ["MemoryGap", "Obedient"]
    },
    {
      id: "standard_reprint",
      name: "표준 출력",
      cost: { power: 10, parts: 5, bioMaterial: 5 },
      memoryRestoreRate: 0.75,
      selfhoodRestoreRate: 0.8,
      stressChange: 5,
      obedienceChange: 0,
      trustChange: 0,
      tagsAdded: []
    },
    {
      id: "high_grade_reprint",
      name: "고급 출력",
      cost: { power: 25, parts: 15, bioMaterial: 10, memoryCore: 1 },
      memoryRestoreRate: 0.95,
      selfhoodRestoreRate: 0.95,
      stressChange: 15,
      obedienceChange: -5,
      trustChange: 5,
      tagsAdded: ["Anxious"]
    }
  ];

  const EXPEDITION_ZONES: ExpeditionZone[] = [
    {
      depth: 1,
      name: "1구역 · 안전 자원",
      rewardScale: 0.22,
      bodyDamage: 4,
      stress: 4,
      caption: "낮은 층의 침수 창고. 돌아가려면 지금이 가장 안전하다."
    },
    {
      depth: 2,
      name: "2구역 · 수리 부품",
      rewardScale: 0.34,
      bodyDamage: 7,
      stress: 7,
      caption: "부품 상자가 보인다. 통로 안쪽에서는 금속 긁히는 소리가 난다."
    },
    {
      depth: 3,
      name: "3구역 · 희귀 부품",
      rewardScale: 0.48,
      bodyDamage: 11,
      stress: 10,
      caption: "희귀 부품이 있는 잠금실. 히로인의 호흡이 조금 짧아졌다."
    },
    {
      depth: 4,
      name: "4구역 · 기억 단서",
      rewardScale: 0.62,
      bodyDamage: 13,
      stress: 15,
      caption: "기록 단말이 켜져 있다. 읽으면 도움이 되지만, 그녀가 흔들릴 수 있다.",
      clueMemoryId: "archive_song"
    },
    {
      depth: 5,
      name: "5구역 · 관리자 핵심 데이터",
      rewardScale: 0.78,
      bodyDamage: 16,
      stress: 18,
      caption: "관리자실 직전. 돌아갈 수 있다. 문은 아직 닫혀 있다."
    }
  ];

  const MISSION_BRANCHES: MissionBranch[] = [
    {
      id: "power_plant",
      name: "발전 지부",
      dangerLevel: 52,
      managerId: "manager_power_plant",
      hasCoreAccessCode: true,
      availableResources: [
        { resource: "power", amount: 24 },
        { resource: "parts", amount: 4 },
        { resource: "data", amount: 4 }
      ],
      unlocked: true,
      scene: "물에 잠긴 발전 지부. 아직 살아 있는 전력 코어가 붉게 깜빡인다."
    },
    {
      id: "memory_archive",
      name: "기억 저장 지부",
      dangerLevel: 60,
      managerId: "manager_memory_archive",
      hasCoreAccessCode: true,
      availableResources: [
        { resource: "memoryCore", amount: 1 },
        { resource: "data", amount: 24 },
        { resource: "power", amount: 4 }
      ],
      unlocked: true,
      scene: "침수된 기록 보관소. 깨진 서버랙마다 사람의 목소리가 남아 있다."
    },
    {
      id: "body_print_factory",
      name: "출력 공장 지부",
      dangerLevel: 68,
      managerId: "manager_body_factory",
      hasCoreAccessCode: true,
      availableResources: [
        { resource: "bioMaterial", amount: 18 },
        { resource: "parts", amount: 14 },
        { resource: "power", amount: 3 }
      ],
      unlocked: true,
      scene: "공업용 출력 공장. 빈 배양조들이 줄지어 서 있다."
    }
  ];

  const MANAGERS: Manager[] = [
    {
      id: "manager_power_plant",
      name: "발전 관리자",
      branchId: "power_plant",
      accessCodeId: "core_code_alpha",
      disposition: "negotiable",
      persuasionDifficulty: 60,
      combatDifficulty: 70,
      tradeCost: { data: 12, parts: 4 },
      alive: true,
      persuaded: false
    },
    {
      id: "manager_memory_archive",
      name: "기록 관리자",
      branchId: "memory_archive",
      accessCodeId: "core_code_beta",
      disposition: "neutral",
      persuasionDifficulty: 68,
      combatDifficulty: 74,
      tradeCost: { power: 10, data: 8 },
      alive: true,
      persuaded: false
    },
    {
      id: "manager_body_factory",
      name: "생산 관리자",
      branchId: "body_print_factory",
      accessCodeId: "core_code_gamma",
      disposition: "hostile",
      persuasionDifficulty: 75,
      combatDifficulty: 82,
      tradeCost: { memoryCore: 1, data: 10 },
      alive: true,
      persuaded: false
    }
  ];

  const STORY_NODES: StoryNode[] = [
    {
      id: "first_meeting",
      speaker: "Heroine",
      text: "아빠...?",
      choices: [
        {
          id: "answer_as_father",
          text: "그래. 내가 함께 갈게.",
          effects: [
            { type: "heroineStat", stat: "trustInDrone", amount: 10 },
            { type: "addMemory", memoryId: "first_meeting_drone" }
          ],
          nextNodeId: "mission_briefing"
        },
        {
          id: "deny_father",
          text: "나는 네 아버지가 아니다.",
          effects: [
            { type: "heroineStat", stat: "trustInDrone", amount: -10 },
            { type: "heroineStat", stat: "selfhood", amount: 3 }
          ],
          nextNodeId: "mission_briefing"
        }
      ]
    }
  ];

  const runtime: RuntimeState = {
    game: createInitialGameState(),
    phase: "dayStart",
    activeBranchId: null,
    expedition: null,
    lastResult: null,
    ending: null,
    log: ["관리자 시스템이 드론을 기동했다."]
  };

  const ASSETS = {
    city: "assets/backgrounds/title-flooded-city-dawn.png",
    shelter: "assets/backgrounds/shelter_bg.png",
    heroine: "assets/cg/shelter-home-charm-01.png",
    result: "assets/ui/type07a-results-panel.png"
  };

  function createInitialGameState(): GameState {
    const game: GameState = {
      day: 1,
      maxDays: 10,
      stormProgress: 8,
      governmentStrikeDay: 9,
      resources: {
        power: 43,
        parts: 18,
        bioMaterial: 12,
        memoryCore: 1,
        data: 18
      },
      heroine: {
        hp: 100,
        maxHp: 100,
        bodyDamage: 8,
        mentalStress: 14,
        memoryContinuity: 86,
        selfhood: 82,
        obedience: 34,
        trustInDrone: 66,
        deathCount: 0,
        cheapReprintCount: 0,
        highGradeReprintCount: 0,
        knownMemories: ["first_meeting_drone", "father_research", "promise_at_shelter"],
        lostMemories: [],
        statusTags: ["Stable", "Trusting"]
      },
      drone: {
        integrity: 100,
        authorityLevel: 45,
        administratorTrust: 48,
        ethicsCorruption: 0,
        guilt: 0
      },
      missionProgress: {
        accessCodesOwned: [],
        requiredAccessCodeCount: 3,
        coreUnlocked: false,
        branchesCleared: [],
        managersKilled: [],
        managersPersuaded: []
      },
      worldFlags: {},
      endingLocks: {
        trueEndingLocked: false,
        escapeEndingLocked: false,
        weaponEndingLocked: true,
        collapseEndingLocked: false,
        managerSuccessionEndingLocked: true
      }
    };
    updateEndingLocks(game);
    updateStatusTags(game.heroine);
    return game;
  }

  function cloneGameState(game: GameState): GameState {
    return JSON.parse(JSON.stringify(game)) as GameState;
  }

  function clamp(value: number, min = 0, max = 100): number {
    return Math.max(min, Math.min(max, Math.round(value)));
  }

  function canAfford(resources: Resources, cost: Partial<Resources>): boolean {
    return (Object.keys(cost) as ResourceKey[]).every((key) => resources[key] >= (cost[key] ?? 0));
  }

  function spendResources(resources: Resources, cost: Partial<Resources>): void {
    if (!canAfford(resources, cost)) {
      throw new Error("Not enough resources");
    }
    (Object.keys(cost) as ResourceKey[]).forEach((key) => {
      resources[key] -= cost[key] ?? 0;
    });
  }

  function addResources(game: GameState, rewards: ResourceReward[], scale: number, result?: MissionResult): void {
    rewards.forEach((reward) => {
      const amount = Math.max(0, Math.round(reward.amount * scale));
      game.resources[reward.resource] += amount;
      if (result && amount > 0) {
        result.resourcesGained[reward.resource] = (result.resourcesGained[reward.resource] ?? 0) + amount;
      }
    });
  }

  function addUnique(list: string[], value: string): void {
    if (!list.includes(value)) {
      list.push(value);
    }
  }

  function removeValue(list: string[], value: string): void {
    const index = list.indexOf(value);
    if (index >= 0) {
      list.splice(index, 1);
    }
  }

  function getMemory(memoryId: string): Memory | null {
    return MEMORIES.find((memory) => memory.id === memoryId) ?? null;
  }

  function hasCoreMemories(game: GameState): boolean {
    const known = game.heroine.knownMemories;
    return ["first_meeting_drone", "father_research", "promise_at_shelter"].every((id) => known.includes(id));
  }

  function updateStatusTags(heroine: HeroineState): void {
    const tags = new Set<HeroineStatusTag>();
    if (heroine.mentalStress >= 55) tags.add("Anxious");
    if (heroine.mentalStress >= 82 || heroine.bodyDamage >= 78) tags.add("NearCollapse");
    if (heroine.memoryContinuity < 58) tags.add("MemoryGap");
    if (heroine.selfhood < 48) tags.add("Dissociated");
    if (heroine.obedience >= 68) tags.add("Obedient");
    if (heroine.obedience >= 86 && heroine.selfhood <= 42) tags.add("Weaponized");
    if (heroine.trustInDrone >= 68) tags.add("Trusting");
    if (heroine.trustInDrone <= 35) tags.add("Distrustful");
    if (tags.size === 0) tags.add("Stable");
    heroine.statusTags = [...tags];
  }

  function updateEndingLocks(game: GameState): void {
    const h = game.heroine;
    game.endingLocks.trueEndingLocked = !(
      h.memoryContinuity >= 75 &&
      h.selfhood >= 75 &&
      h.trustInDrone >= 70 &&
      h.obedience <= 60 &&
      h.cheapReprintCount <= 2 &&
      game.drone.ethicsCorruption <= 35 &&
      hasCoreMemories(game)
    );
    game.endingLocks.weaponEndingLocked = !(h.obedience >= 80 && h.selfhood <= 40 && game.drone.ethicsCorruption >= 60);
    game.endingLocks.escapeEndingLocked = !(h.trustInDrone >= 70 && h.selfhood >= 60);
    game.endingLocks.collapseEndingLocked = !(h.selfhood <= 0 || h.memoryContinuity <= 0);
    game.endingLocks.managerSuccessionEndingLocked = game.worldFlags.accepted_manager_system !== true;
  }

  function effectiveReprintCost(game: GameState, option: ReprintOption): Partial<Resources> {
    const death = game.heroine.deathCount;
    const cost: Partial<Resources> = { ...option.cost };
    if (option.id === "standard_reprint") {
      cost.power = (cost.power ?? 0) + death * 5;
      cost.parts = (cost.parts ?? 0) + death * 3;
      if (death >= 2) cost.bioMaterial = (cost.bioMaterial ?? 0) + (death - 1) * 3;
    }
    if (option.id === "high_grade_reprint") {
      cost.power = (cost.power ?? 0) + death * 8;
      cost.parts = (cost.parts ?? 0) + death * 4;
      cost.bioMaterial = (cost.bioMaterial ?? 0) + death * 3;
    }
    return cost;
  }

  function canReprint(game: GameState): boolean {
    if (game.worldFlags.output_device_destroyed) {
      return false;
    }
    return REPRINT_OPTIONS.some((option) => canAfford(game.resources, effectiveReprintCost(game, option))) || canUseMemoryCollateral(game);
  }

  function applyReprint(game: GameState, option: ReprintOption): GameState {
    spendResources(game.resources, effectiveReprintCost(game, option));

    const h = game.heroine;
    h.deathCount += 1;
    const repeatedDeathPenalty = option.id === "free_reprint" ? h.deathCount * 3 : Math.floor(h.deathCount * 1.5);
    h.memoryContinuity = clamp(h.memoryContinuity * option.memoryRestoreRate - repeatedDeathPenalty);
    h.selfhood = clamp(h.selfhood * option.selfhoodRestoreRate - Math.floor(repeatedDeathPenalty / 2));
    h.mentalStress = clamp(h.mentalStress + option.stressChange);
    h.obedience = clamp(h.obedience + option.obedienceChange);
    h.trustInDrone = clamp(h.trustInDrone + option.trustChange);
    h.hp = h.maxHp;
    h.bodyDamage = 0;

    option.tagsAdded.forEach((tag) => {
      if (!h.statusTags.includes(tag)) h.statusTags.push(tag);
    });

    if (option.id === "free_reprint") {
      h.cheapReprintCount += 1;
    }
    if (option.id === "high_grade_reprint") {
      h.highGradeReprintCount += 1;
    }

    processMemoryLoss(game);
    updateStatusTags(h);
    updateEndingLocks(game);
    return game;
  }

  function processMemoryLoss(game: GameState): string[] {
    const h = game.heroine;
    const lost: string[] = [];
    const lossChance = 100 - h.memoryContinuity;
    const knownBefore = [...h.knownMemories];

    knownBefore.forEach((memoryId) => {
      const memory = getMemory(memoryId);
      if (!memory || !memory.canBeLost) return;

      const modifier = memory.importance === "core" ? 0.3 : memory.importance === "normal" ? 0.7 : 1;
      const roll = deterministicPercent(`${memoryId}:${h.deathCount}:${h.cheapReprintCount}`);
      if (roll < lossChance * modifier) {
        removeValue(h.knownMemories, memoryId);
        addUnique(h.lostMemories, memoryId);
        lost.push(memoryId);
      }
    });

    return lost;
  }

  function deterministicPercent(seed: string): number {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash) % 100;
  }

  function requirementMet(game: GameState, requirement: ChoiceRequirement): boolean {
    switch (requirement.type) {
      case "resource":
        return game.resources[requirement.resource] >= requirement.amount;
      case "heroineStat": {
        const value = game.heroine[requirement.stat];
        if (typeof requirement.min === "number" && value < requirement.min) return false;
        if (typeof requirement.max === "number" && value > requirement.max) return false;
        return true;
      }
      case "memoryKnown":
        return game.heroine.knownMemories.includes(requirement.memoryId);
      case "flag":
        return Boolean(game.worldFlags[requirement.flagId]) === requirement.value;
      default:
        return false;
    }
  }

  function applyChoice(game: GameState, choice: Choice): boolean {
    if (choice.requirements?.some((requirement) => !requirementMet(game, requirement))) {
      return false;
    }
    choice.effects.forEach((effect) => applyChoiceEffect(game, effect));
    normalizeGame(game);
    return true;
  }

  function applyChoiceEffect(game: GameState, effect: ChoiceEffect): void {
    switch (effect.type) {
      case "resource":
        game.resources[effect.resource] = Math.max(0, game.resources[effect.resource] + effect.amount);
        break;
      case "heroineStat":
        game.heroine[effect.stat] = clamp(game.heroine[effect.stat] + effect.amount);
        break;
      case "addMemory":
        addUnique(game.heroine.knownMemories, effect.memoryId);
        removeValue(game.heroine.lostMemories, effect.memoryId);
        break;
      case "loseMemory":
        removeValue(game.heroine.knownMemories, effect.memoryId);
        addUnique(game.heroine.lostMemories, effect.memoryId);
        break;
      case "addFlag":
        game.worldFlags[effect.flagId] = true;
        break;
      case "obtainAccessCode":
        obtainAccessCode(game, effect.codeId);
        break;
      case "managerKilled":
        addUnique(game.missionProgress.managersKilled, effect.managerId);
        break;
      case "managerPersuaded":
        addUnique(game.missionProgress.managersPersuaded, effect.managerId);
        break;
    }
  }

  function obtainAccessCode(game: GameState, codeId: string): void {
    addUnique(game.missionProgress.accessCodesOwned, codeId);
    if (game.missionProgress.accessCodesOwned.length >= game.missionProgress.requiredAccessCodeCount) {
      game.missionProgress.coreUnlocked = true;
    }
  }

  function resolveManager(game: GameState, branchId: string, method: ManagerResolution): MissionResult {
    const branch = MISSION_BRANCHES.find((entry) => entry.id === branchId);
    if (!branch) throw new Error(`Unknown branch: ${branchId}`);
    const manager = MANAGERS.find((entry) => entry.id === branch.managerId);
    if (!manager) throw new Error(`Unknown manager: ${branch.managerId}`);

    const result: MissionResult = {
      success: false,
      extracted: true,
      heroineDied: false,
      resourcesGained: {},
      accessCodesGained: [],
      heroineStatChanges: {},
      memoriesLost: [],
      memoriesGained: [],
      flagsAdded: [],
      log: []
    };

    if (game.missionProgress.branchesCleared.includes(branch.id)) {
      result.log.push(`${branch.name}는 이미 정리되어 있다.`);
      return result;
    }

    if (method === "withdraw") {
      changeHeroine(game, "mentalStress", -3, result);
      changeHeroine(game, "trustInDrone", 1, result);
      changeDrone(game, "administratorTrust", -6);
      changeDrone(game, "ethicsCorruption", -2);
      addFlag(game, `withdrew:${branch.id}`, result);
      result.log.push("철수했다. 코드는 얻지 못했지만 오늘은 살아 돌아왔다.");
      normalizeGame(game);
      return result;
    }

    if (method === "persuade") {
      const score = persuasionScore(game);
      if (score < manager.persuasionDifficulty) {
        changeHeroine(game, "mentalStress", 10, result);
        changeHeroine(game, "trustInDrone", -4, result);
        result.log.push(`${manager.name} 설득 실패. 지부의 방어 장치가 깨어났다.`);
        normalizeGame(game);
        return result;
      }
      addResources(game, branch.availableResources, 0.5, result);
      obtainCodeFromManager(game, manager, branch, result);
      addUnique(game.missionProgress.managersPersuaded, manager.id);
      changeDrone(game, "administratorTrust", 3);
      changeDrone(game, "ethicsCorruption", -1);
      changeHeroine(game, "trustInDrone", 4, result);
      changeHeroine(game, "selfhood", 3, result);
      changeHeroine(game, "mentalStress", 4, result);
      addMemoryFromBranch(game, branch, result);
      result.log.push(`${manager.name}가 코드를 넘겼다. 손상은 적지만 시간이 길었다.`);
    }

    if (method === "trade") {
      if (!manager.tradeCost || !canAfford(game.resources, manager.tradeCost)) {
        result.log.push("거래 자원이 부족하다.");
        return result;
      }
      spendResources(game.resources, manager.tradeCost);
      addResources(game, branch.availableResources, 0.35, result);
      obtainCodeFromManager(game, manager, branch, result);
      changeDrone(game, "administratorTrust", 5);
      changeDrone(game, "ethicsCorruption", 2);
      changeHeroine(game, "trustInDrone", -2, result);
      changeHeroine(game, "mentalStress", 5, result);
      result.log.push(`${manager.name}와 거래했다. 안전했지만 쉘터 자원을 잃었다.`);
    }

    if (method === "destroy") {
      addResources(game, branch.availableResources, 1.2, result);
      obtainCodeFromManager(game, manager, branch, result);
      addUnique(game.missionProgress.managersKilled, manager.id);
      changeHeroine(game, "bodyDamage", manager.combatDifficulty * 0.55, result);
      changeHeroine(game, "hp", -manager.combatDifficulty * 0.42, result);
      changeHeroine(game, "mentalStress", 14, result);
      changeHeroine(game, "obedience", 8, result);
      changeHeroine(game, "trustInDrone", -7, result);
      changeHeroine(game, "selfhood", -4, result);
      changeDrone(game, "administratorTrust", 9);
      changeDrone(game, "ethicsCorruption", 12);
      game.drone.guilt = clamp(game.drone.guilt + 10);
      addFlag(game, `manager_destroyed:${manager.id}`, result);
      result.log.push(`${manager.name}를 파괴했다. 가장 빠른 길이었다.`);
    }

    result.success = result.accessCodesGained.length > 0;
    if (result.success) {
      addUnique(game.missionProgress.branchesCleared, branch.id);
    }

    result.heroineDied = game.heroine.hp <= 0 || game.heroine.bodyDamage >= 100;
    if (result.heroineDied) {
      game.heroine.hp = 0;
      result.extracted = false;
      result.log.push("히로인이 귀환로에서 정지했다.");
    }

    normalizeGame(game);
    return result;
  }

  function persuasionScore(game: GameState): number {
    return Math.round(
      game.heroine.trustInDrone * 0.42 +
      game.heroine.selfhood * 0.24 +
      game.resources.data * 0.55 +
      game.drone.authorityLevel * 0.18 -
      game.drone.ethicsCorruption * 0.18 -
      game.drone.guilt * 0.35
    );
  }

  function obtainCodeFromManager(game: GameState, manager: Manager, branch: MissionBranch, result: MissionResult): void {
    if (branch.hasCoreAccessCode && !game.missionProgress.accessCodesOwned.includes(manager.accessCodeId)) {
      obtainAccessCode(game, manager.accessCodeId);
      result.accessCodesGained.push(manager.accessCodeId);
    }
  }

  function addMemoryFromBranch(game: GameState, branch: MissionBranch, result: MissionResult): void {
    const memoryId =
      branch.id === "power_plant" ? "power_manager_mercy" :
      branch.id === "memory_archive" ? "archive_song" :
      null;
    if (memoryId) {
      addUnique(game.heroine.knownMemories, memoryId);
      result.memoriesGained.push(memoryId);
    }
  }

  function addFlag(game: GameState, flag: string, result?: MissionResult): void {
    game.worldFlags[flag] = true;
    result?.flagsAdded.push(flag);
  }

  function changeHeroine(game: GameState, stat: HeroineNumericStat, amount: number, result?: MissionResult): void {
    game.heroine[stat] = clamp(game.heroine[stat] + amount);
    if (result) {
      result.heroineStatChanges[stat] = (result.heroineStatChanges[stat] ?? 0) + Math.round(amount);
    }
  }

  function changeDrone(game: GameState, stat: "integrity" | "authorityLevel" | "administratorTrust" | "ethicsCorruption" | "guilt", amount: number): void {
    game.drone[stat] = clamp(game.drone[stat] + amount);
  }

  function normalizeGame(game: GameState): void {
    const h = game.heroine;
    h.hp = clamp(h.hp, 0, h.maxHp);
    h.bodyDamage = clamp(h.bodyDamage);
    h.mentalStress = clamp(h.mentalStress);
    h.memoryContinuity = clamp(h.memoryContinuity);
    h.selfhood = clamp(h.selfhood);
    h.obedience = clamp(h.obedience);
    h.trustInDrone = clamp(h.trustInDrone);
    game.stormProgress = clamp(game.stormProgress);
    game.drone.integrity = clamp(game.drone.integrity);
    game.drone.authorityLevel = clamp(game.drone.authorityLevel);
    game.drone.administratorTrust = clamp(game.drone.administratorTrust);
    game.drone.ethicsCorruption = clamp(game.drone.ethicsCorruption);
    game.drone.guilt = clamp(game.drone.guilt);
    updateStatusTags(h);
    updateEndingLocks(game);
  }

  function finishDay(reason: string): void {
    applyBackupPhase(runtime.game);
    runtime.game.day += 1;
    runtime.game.stormProgress = clamp(runtime.game.stormProgress + 9 + runtime.game.heroine.mentalStress * 0.03);
    runtime.log.unshift(`${reason} 백업을 마치고 다음 날로 넘어갔다.`);
    normalizeGame(runtime.game);
    const ending = determineEnding(runtime.game);
    if (ending === "government_strike_ending" || ending === "identity_collapse_ending") {
      runtime.ending = ending;
      runtime.phase = "ending";
      render();
      return;
    }
    runtime.phase = runtime.game.missionProgress.coreUnlocked ? "core" : "dayStart";
    render();
  }

  function applyBackupPhase(game: GameState): void {
    const h = game.heroine;
    if (game.resources.power > 0) {
      const powerSpent = Math.min(2, game.resources.power);
      game.resources.power -= powerSpent;
      const quality = game.resources.memoryCore > 0 ? 4 : 2;
      h.memoryContinuity = clamp(h.memoryContinuity + quality - (h.mentalStress >= 70 ? 3 : 0));
      h.selfhood = clamp(h.selfhood + Math.floor(quality / 2));
    } else {
      h.memoryContinuity = clamp(h.memoryContinuity - 4);
    }
  }

  function createExpeditionRun(branchId: string): ExpeditionRun {
    const branch = MISSION_BRANCHES.find((entry) => entry.id === branchId);
    if (!branch) throw new Error(`Unknown branch: ${branchId}`);
    return {
      branchId,
      depth: 1,
      maxDepth: EXPEDITION_ZONES.length,
      pendingResources: {},
      forcedOrders: 0,
      continued: 0,
      log: [`${branch.name} 원정을 시작했다.`]
    };
  }

  function applyExpeditionDecision(game: GameState, run: ExpeditionRun, decision: ExpeditionDecision): ExpeditionOutcome {
    const branch = MISSION_BRANCHES.find((entry) => entry.id === run.branchId);
    if (!branch) throw new Error(`Unknown branch: ${run.branchId}`);
    const zone = expeditionZone(run);
    const log: string[] = [];

    if (decision === "extract") {
      const result = emptyMissionResult();
      securePendingResources(game, run, 0.72, result);
      changeHeroine(game, "mentalStress", -3, result);
      changeHeroine(game, "trustInDrone", 3, result);
      changeDrone(game, "administratorTrust", -6);
      changeDrone(game, "ethicsCorruption", -2);
      result.extracted = true;
      result.success = false;
      result.log.push("즉시 회수했다. 일부 자원은 보존했지만 임무는 부분 성공으로 처리됐다.");
      normalizeGame(game);
      return { kind: "extracted", result, log: result.log };
    }

    const forced = decision === "force";
    const rewardScale = zone.rewardScale * (forced ? 1.35 : 1);
    branch.availableResources.forEach((reward) => {
      const amount = Math.max(0, Math.round(reward.amount * rewardScale));
      run.pendingResources[reward.resource] = (run.pendingResources[reward.resource] ?? 0) + amount;
    });

    const dangerBonus = Math.round((branch.dangerLevel - 45) / 10);
    if (forced) {
      run.forcedOrders += 1;
      changeHeroine(game, "bodyDamage", Math.max(3, zone.bodyDamage - 3), undefined);
      changeHeroine(game, "hp", -(zone.bodyDamage + dangerBonus), undefined);
      changeHeroine(game, "mentalStress", zone.stress + 13, undefined);
      changeHeroine(game, "trustInDrone", -7, undefined);
      changeHeroine(game, "obedience", 8, undefined);
      changeHeroine(game, "selfhood", -3, undefined);
      changeDrone(game, "administratorTrust", 7);
      changeDrone(game, "ethicsCorruption", 11);
      changeDrone(game, "guilt", 4);
      addFlag(game, "forced_order_used");
      log.push("강제 명령을 사용했다. 돌파는 빨랐지만, 히로인이 잠깐 대답하지 않았다.");
    } else {
      run.continued += 1;
      changeHeroine(game, "bodyDamage", zone.bodyDamage + dangerBonus, undefined);
      changeHeroine(game, "hp", -Math.round((zone.bodyDamage + dangerBonus) * 0.72), undefined);
      changeHeroine(game, "mentalStress", zone.stress, undefined);
      changeDrone(game, "administratorTrust", 2);
      if (game.heroine.mentalStress >= 70) changeDrone(game, "ethicsCorruption", 3);
      log.push("더 깊이 들어갔다. 자원은 늘었고, 귀환 거리는 멀어졌다.");
    }

    if (zone.clueMemoryId) {
      addUnique(game.heroine.knownMemories, zone.clueMemoryId);
      log.push(`기억 단서 획득: ${memoryTitle(zone.clueMemoryId)}`);
    }

    normalizeGame(game);
    if (game.heroine.hp <= 0 || game.heroine.bodyDamage >= 100) {
      game.heroine.hp = 0;
      log.push("히로인이 원정 중 기능 정지했다. 적재한 자원은 회수되지 못했다.");
      return { kind: "death", log };
    }

    if (run.depth >= run.maxDepth) {
      log.push("관리자실 앞까지 도달했다.");
      return { kind: "manager", log };
    }

    run.depth += 1;
    return { kind: "advanced", log };
  }

  function expeditionZone(run: ExpeditionRun): ExpeditionZone {
    return EXPEDITION_ZONES[Math.max(0, Math.min(EXPEDITION_ZONES.length - 1, run.depth - 1))];
  }

  function emptyMissionResult(): MissionResult {
    return {
      success: false,
      extracted: true,
      heroineDied: false,
      resourcesGained: {},
      accessCodesGained: [],
      heroineStatChanges: {},
      memoriesLost: [],
      memoriesGained: [],
      flagsAdded: [],
      log: []
    };
  }

  function securePendingResources(game: GameState, run: ExpeditionRun, scale: number, result?: MissionResult): void {
    typedResourceKeys().forEach((key) => {
      const amount = Math.floor((run.pendingResources[key] ?? 0) * scale);
      if (amount <= 0) return;
      game.resources[key] += amount;
      if (result) {
        result.resourcesGained[key] = (result.resourcesGained[key] ?? 0) + amount;
      }
    });
    run.pendingResources = {};
  }

  function canUseMemoryCollateral(game: GameState): boolean {
    return Boolean(collateralMemoryId(game));
  }

  function collateralMemoryId(game: GameState): string | null {
    const priority = ["archive_song", "power_manager_mercy", "promise_at_shelter", "first_meeting_drone", "father_research", "first_death"];
    return priority.find((id) => game.heroine.knownMemories.includes(id) && getMemory(id)?.canBeLost) ?? null;
  }

  function applyMemoryCollateralReprint(game: GameState): string | null {
    const memoryId = collateralMemoryId(game);
    if (!memoryId) return null;
    removeValue(game.heroine.knownMemories, memoryId);
    addUnique(game.heroine.lostMemories, memoryId);
    game.heroine.deathCount += 1;
    game.heroine.hp = game.heroine.maxHp;
    game.heroine.bodyDamage = 0;
    game.heroine.memoryContinuity = clamp(game.heroine.memoryContinuity - 22);
    game.heroine.selfhood = clamp(game.heroine.selfhood - 18);
    game.heroine.mentalStress = clamp(game.heroine.mentalStress - 8);
    game.heroine.obedience = clamp(game.heroine.obedience + 10);
    game.heroine.trustInDrone = clamp(game.heroine.trustInDrone - 8);
    changeDrone(game, "administratorTrust", 4);
    changeDrone(game, "ethicsCorruption", 14);
    changeDrone(game, "guilt", 8);
    updateStatusTags(game.heroine);
    updateEndingLocks(game);
    return memoryId;
  }

  function determineEnding(game: GameState): EndingType | null {
    const h = game.heroine;
    const p = game.missionProgress;

    if (game.day > game.governmentStrikeDay && !p.coreUnlocked) {
      return "government_strike_ending";
    }

    if (h.selfhood <= 0 || h.memoryContinuity <= 0) {
      return "identity_collapse_ending";
    }

    if (
      p.coreUnlocked &&
      h.memoryContinuity >= 75 &&
      h.selfhood >= 75 &&
      h.trustInDrone >= 70 &&
      h.obedience <= 60 &&
      h.cheapReprintCount <= 2 &&
      game.drone.ethicsCorruption <= 35 &&
      hasCoreMemories(game)
    ) {
      return "liberation_true_ending";
    }

    if (p.coreUnlocked && (h.obedience >= 80 || game.drone.administratorTrust >= 82) && (h.selfhood <= 45 || game.drone.ethicsCorruption >= 72)) {
      return "weaponized_success_ending";
    }

    if (p.coreUnlocked && game.worldFlags.accepted_manager_system === true) {
      return "manager_succession_ending";
    }

    if (!p.coreUnlocked && h.trustInDrone >= 70 && h.selfhood >= 60 && game.day > game.maxDays) {
      return "escape_with_heroine_ending";
    }

    return null;
  }

  function doShelterAction(actionId: string): void {
    const game = runtime.game;
    if (actionId === "sortie") {
      runtime.phase = "missionSelect";
      runtime.log.unshift("오늘의 임무 지부를 선택한다.");
      render();
      return;
    }

    if (actionId === "repair") {
      if (!canAfford(game.resources, { power: 6, parts: 4 })) return;
      spendResources(game.resources, { power: 6, parts: 4 });
      game.heroine.hp = clamp(game.heroine.hp + 24, 0, game.heroine.maxHp);
      game.heroine.bodyDamage = clamp(game.heroine.bodyDamage - 22);
      changeDrone(game, "administratorTrust", -1);
      runtime.log.unshift("쉘터에서 히로인의 몸을 수리했다.");
      finishDay("수리 완료.");
      return;
    }

    if (actionId === "backup") {
      if (!canAfford(game.resources, { power: 8, data: 6 })) return;
      spendResources(game.resources, { power: 8, data: 6 });
      game.heroine.memoryContinuity = clamp(game.heroine.memoryContinuity + 10);
      game.heroine.selfhood = clamp(game.heroine.selfhood + 4);
      game.heroine.mentalStress = clamp(game.heroine.mentalStress + 3);
      changeDrone(game, "administratorTrust", -2);
      runtime.log.unshift("기억 백업을 강화했다. 선명해진 만큼 피로도 남았다.");
      finishDay("백업 강화.");
      return;
    }

    if (actionId === "talk") {
      game.heroine.trustInDrone = clamp(game.heroine.trustInDrone + 8);
      game.heroine.selfhood = clamp(game.heroine.selfhood + 3);
      game.heroine.mentalStress = clamp(game.heroine.mentalStress - 5);
      changeDrone(game, "administratorTrust", -4);
      changeDrone(game, "ethicsCorruption", -4);
      addUnique(game.heroine.knownMemories, "promise_at_shelter");
      runtime.log.unshift("히로인과 오래 이야기했다.");
      finishDay("대화 종료.");
      return;
    }

    if (actionId === "craft") {
      if (!canAfford(game.resources, { parts: 5, data: 4 })) return;
      spendResources(game.resources, { parts: 5, data: 4 });
      game.drone.authorityLevel = clamp(game.drone.authorityLevel + 7);
      game.drone.integrity = clamp(game.drone.integrity + 5);
      changeDrone(game, "administratorTrust", 2);
      runtime.log.unshift("드론 보조 장비를 조정했다.");
      finishDay("장비 제작.");
      return;
    }

    if (actionId === "rest") {
      game.heroine.mentalStress = clamp(game.heroine.mentalStress - 13);
      game.heroine.bodyDamage = clamp(game.heroine.bodyDamage - 4);
      game.drone.guilt = clamp(game.drone.guilt - 3);
      changeDrone(game, "administratorTrust", -6);
      changeDrone(game, "ethicsCorruption", -3);
      runtime.log.unshift("아무것도 하지 않는 하루를 보냈다.");
      finishDay("휴식.");
    }
  }

  function enterBranch(branchId: string): void {
    runtime.activeBranchId = branchId;
    runtime.expedition = createExpeditionRun(branchId);
    runtime.phase = "expedition";
    runtime.log.unshift(`${branchName(branchId)}로 출격했다. 언제든 회수할 수 있다.`);
    render();
  }

  function handleExpeditionDecision(decision: ExpeditionDecision): void {
    if (!runtime.expedition) return;
    const outcome = applyExpeditionDecision(runtime.game, runtime.expedition, decision);
    runtime.log.unshift(...outcome.log);

    if (outcome.kind === "extracted") {
      runtime.lastResult = outcome.result ?? null;
      runtime.activeBranchId = null;
      runtime.expedition = null;
      finishDay("조기 회수.");
      return;
    }

    if (outcome.kind === "death") {
      runtime.activeBranchId = null;
      runtime.expedition = null;
      if (!canReprint(runtime.game)) {
        runtime.ending = "reprint_impossible_ending";
        runtime.phase = "ending";
      } else {
        runtime.phase = "reprint";
      }
      render();
      return;
    }

    if (outcome.kind === "manager") {
      runtime.phase = "branchMission";
      render();
      return;
    }

    render();
  }

  function resolveActiveBranch(method: ManagerResolution): void {
    if (!runtime.activeBranchId) return;
    const result = resolveManager(runtime.game, runtime.activeBranchId, method);
    if (runtime.expedition) {
      const secureScale = result.success ? 1 : method === "withdraw" ? 0.72 : 0.5;
      securePendingResources(runtime.game, runtime.expedition, secureScale, result);
      runtime.expedition = null;
    }
    runtime.lastResult = result;
    runtime.log.unshift(...result.log);
    runtime.activeBranchId = null;

    if (result.heroineDied) {
      if (!canReprint(runtime.game)) {
        runtime.ending = "reprint_impossible_ending";
        runtime.phase = "ending";
      } else {
        runtime.phase = "reprint";
      }
      render();
      return;
    }

    finishDay(result.success ? "임무 귀환." : "임무 종료.");
  }

  function applyReprintChoice(optionId: ReprintOption["id"]): void {
    const option = REPRINT_OPTIONS.find((entry) => entry.id === optionId);
    if (!option || !canAfford(runtime.game.resources, effectiveReprintCost(runtime.game, option))) return;
    const before = [...runtime.game.heroine.knownMemories];
    applyReprint(runtime.game, option);
    const lost = before.filter((memoryId) => runtime.game.heroine.lostMemories.includes(memoryId));
    if (lost.length) {
      runtime.log.unshift(`상실 기억: ${lost.map(memoryTitle).join(", ")}`);
    }
    runtime.log.unshift(`${option.name}을 선택했다.`);
    const ending = determineEnding(runtime.game);
    if (ending === "identity_collapse_ending") {
      runtime.ending = ending;
      runtime.phase = "ending";
      render();
      return;
    }
    finishDay("재출력 완료.");
  }

  function applyCollateralReprintChoice(): void {
    const memoryId = applyMemoryCollateralReprint(runtime.game);
    if (!memoryId) return;
    runtime.log.unshift(`기억 담보 재출력: ${memoryTitle(memoryId)} 삭제.`);
    const ending = determineEnding(runtime.game);
    if (ending === "identity_collapse_ending") {
      runtime.ending = ending;
      runtime.phase = "ending";
      render();
      return;
    }
    finishDay("기억 담보 재출력 완료.");
  }

  function enterCore(): void {
    runtime.ending = determineEnding(runtime.game) ?? "weaponized_success_ending";
    runtime.phase = "ending";
    render();
  }

  function restart(): void {
    runtime.game = createInitialGameState();
    runtime.phase = "dayStart";
    runtime.activeBranchId = null;
    runtime.expedition = null;
    runtime.lastResult = null;
    runtime.ending = null;
    runtime.log = ["관리자 시스템이 드론을 기동했다."];
    render();
  }

  function branchName(branchId: string): string {
    return MISSION_BRANCHES.find((branch) => branch.id === branchId)?.name ?? branchId;
  }

  function memoryTitle(memoryId: string): string {
    return getMemory(memoryId)?.title ?? memoryId;
  }

  function formatCost(cost: Partial<Resources>): string {
    const entries = (Object.keys(cost) as ResourceKey[])
      .filter((key) => (cost[key] ?? 0) > 0)
      .map((key) => `${RESOURCE_LABELS[key]} ${cost[key]}`);
    return entries.length ? entries.join(", ") : "비용 없음";
  }

  function pendingResourceText(resources: Partial<Resources>): string {
    const entries = typedResourceKeys()
      .filter((key) => (resources[key] ?? 0) > 0)
      .map((key) => `${RESOURCE_LABELS[key]} +${resources[key]}`);
    return entries.length ? entries.join(", ") : "없음";
  }

  function expeditionHeroineLine(stability: number, forcedOrders: number): string {
    if (forcedOrders >= 2) return "“명령이면... 갈게요. 아빠가 그렇게 말하면요.”";
    if (stability <= 22) return "“잠깐만요. 손이 잘 안 움직여요. 그래도 더 가야 해요?”";
    if (stability <= 45) return "“무섭긴 한데, 아직 돌아갈 수 있죠?”";
    return "“괜찮아요. 지금 돌아가도 되고, 조금 더 봐도 돼요.”";
  }

  function mount(): void {
    const restartButton = document.getElementById("restartButton");
    restartButton?.addEventListener("click", restart);
    render();
  }

  function render(): void {
    const game = runtime.game;
    normalizeGame(game);
    setText("phaseLabel", phaseLabel(runtime.phase));
    setText("dayLabel", `DAY ${String(game.day).padStart(2, "0")}`);
    renderWorldMeters();
    renderResourceGrid();
    renderHeroineGrid();
    renderCodes();
    renderBranches();
    renderMemories();
    renderLog();
    renderPhase();
  }

  function renderWorldMeters(): void {
    const game = runtime.game;
    const worldMeters = byId("worldMeters");
    worldMeters.replaceChildren(
      meter("폭풍 진행", game.stormProgress, "amber"),
      meter("폭격까지", Math.max(0, 100 - ((game.day - 1) / game.governmentStrikeDay) * 100), "red"),
      meter("관리자 신뢰", game.drone.administratorTrust, "cyan"),
      meter("윤리 오염", game.drone.ethicsCorruption, "red"),
      meter("드론 무결성", game.drone.integrity, "green")
    );
  }

  function renderResourceGrid(): void {
    const grid = byId("resourceGrid");
    grid.replaceChildren(
      ...typedResourceKeys().map((key) => stat(RESOURCE_LABELS[key], String(runtime.game.resources[key])))
    );
  }

  function renderHeroineGrid(): void {
    const h = runtime.game.heroine;
    byId("heroineGrid").replaceChildren(
      stat("HP", `${h.hp} / ${h.maxHp}`),
      stat("신체 손상", String(h.bodyDamage)),
      stat("정신 안정도", String(100 - h.mentalStress)),
      stat("기억 연속성", String(h.memoryContinuity)),
      stat("자아", String(h.selfhood)),
      stat("순응도", String(h.obedience)),
      stat("신뢰", String(h.trustInDrone)),
      stat("사망", String(h.deathCount))
    );
    byId("statusTags").replaceChildren(
      ...h.statusTags.map((tagName) => {
        const el = div("tag");
        if (tagName === "NearCollapse" || tagName === "Weaponized" || tagName === "Distrustful") {
          el.classList.add("danger");
        }
        el.textContent = STATUS_LABELS[tagName];
        return el;
      })
    );
  }

  function renderCodes(): void {
    const codeIds = MANAGERS.map((manager) => manager.accessCodeId);
    byId("codeList").replaceChildren(
      ...codeIds.map((codeId) => {
        const chip = div("code-chip");
        if (runtime.game.missionProgress.accessCodesOwned.includes(codeId)) chip.classList.add("owned");
        chip.textContent = codeId.replace("core_code_", "").toUpperCase();
        return chip;
      })
    );
  }

  function renderBranches(): void {
    byId("branchList").replaceChildren(
      ...MISSION_BRANCHES.map((branch) => {
        const card = div("branch-card");
        const cleared = runtime.game.missionProgress.branchesCleared.includes(branch.id);
        if (cleared) card.classList.add("is-cleared");
        const title = document.createElement("strong");
        title.textContent = branch.name;
        const manager = MANAGERS.find((entry) => entry.id === branch.managerId);
        const meta = div("meta");
        meta.textContent = `위험 ${branch.dangerLevel} / ${manager?.name ?? "관리자 없음"}`;
        card.append(title, meta);
        return card;
      })
    );
  }

  function renderMemories(): void {
    const h = runtime.game.heroine;
    const known = h.knownMemories.map((id) => {
      const item = div("memory-chip");
      item.textContent = memoryTitle(id);
      return item;
    });
    const lost = h.lostMemories.map((id) => {
      const item = div("memory-chip");
      item.textContent = `상실: ${memoryTitle(id)}`;
      return item;
    });
    byId("memoryList").replaceChildren(...known, ...lost);
  }

  function renderLog(): void {
    byId("logList").replaceChildren(
      ...runtime.log.slice(0, 14).map((line) => {
        const item = div("log-entry");
        item.textContent = line;
        return item;
      })
    );
  }

  function renderPhase(): void {
    if (runtime.phase === "dayStart") return renderDayStart();
    if (runtime.phase === "shelter") return renderShelter();
    if (runtime.phase === "missionSelect") return renderMissionSelect();
    if (runtime.phase === "expedition") return renderExpedition();
    if (runtime.phase === "branchMission") return renderBranchMission();
    if (runtime.phase === "reprint") return renderReprint();
    if (runtime.phase === "core") return renderCore();
    renderEnding();
  }

  function renderDayStart(): void {
    setScene(ASSETS.city, "봉쇄 도시의 물 위로 새벽빛이 번진다.");
    setText("nodeLabel", "DAY START");
    setText("sceneTitle", "하루 시작");
    setLines([
      ["system", `폭풍 접근 ${runtime.game.stormProgress}%. 정부 폭격까지 ${Math.max(0, runtime.game.governmentStrikeDay - runtime.game.day + 1)}일.`],
      ["heroine", "“아빠. 오늘은 어디로 가요?”"]
    ]);
    const choices = [
      actionButton("쉘터로 이동", "수리, 백업, 대화, 출격을 선택한다.", () => {
        runtime.phase = "shelter";
        render();
      })
    ];
    if (runtime.game.missionProgress.coreUnlocked) {
      choices.push(actionButton("핵심 코어 진입", "세 개의 입장 코드를 사용한다.", () => {
        runtime.phase = "core";
        render();
      }));
    }
    setChoices(choices);
  }

  function renderShelter(): void {
    setScene(ASSETS.shelter, "임시 쉘터. 케이블, 배터리, 출력 장치가 낮게 울린다.");
    setText("nodeLabel", "SHELTER");
    setText("sceneTitle", "쉘터 행동");
    setLines([
      ["system", "오늘의 행동을 정한다."],
      ["heroine", "“괜찮아요. 아직 움직일 수 있어요.”"]
    ]);
    setChoices([
      actionButton("임무 출격", "오늘 갈 지부를 고른다.", () => doShelterAction("sortie")),
      actionButton("히로인 수리", "전력 6, 부품 4 / 신체 손상 감소", () => doShelterAction("repair"), !canAfford(runtime.game.resources, { power: 6, parts: 4 })),
      actionButton("기억 백업 강화", "전력 8, 데이터 6 / 기억과 자아 보존", () => doShelterAction("backup"), !canAfford(runtime.game.resources, { power: 8, data: 6 })),
      actionButton("대화 / 교감", "신뢰와 자아 상승, 스트레스 감소", () => doShelterAction("talk")),
      actionButton("장비 제작", "부품 5, 데이터 4 / 드론 권한 상승", () => doShelterAction("craft"), !canAfford(runtime.game.resources, { parts: 5, data: 4 })),
      actionButton("하루 휴식", "스트레스와 죄책감 감소", () => doShelterAction("rest"))
    ]);
  }

  function renderMissionSelect(): void {
    setScene(ASSETS.city, "오늘 회수할 코드와 자원을 고른다.");
    setText("nodeLabel", "MISSION SELECT");
    setText("sceneTitle", "지부 선택");
    setLines([["system", "각 지부는 5개 구역으로 나뉜다. 언제든 회수할 수 있지만, 깊이 들어갈수록 보상과 위험이 커진다."]]);
    setChoices(MISSION_BRANCHES.map((branch) => {
      const cleared = runtime.game.missionProgress.branchesCleared.includes(branch.id);
      const rewards = branch.availableResources.map((reward) => `${RESOURCE_LABELS[reward.resource]} +${reward.amount}`).join(", ");
      return actionButton(branch.name, `${branch.scene} / ${rewards}`, () => enterBranch(branch.id), cleared);
    }));
  }

  function renderExpedition(): void {
    const run = runtime.expedition;
    const branch = run ? MISSION_BRANCHES.find((entry) => entry.id === run.branchId) : null;
    if (!run || !branch) {
      setChoices([]);
      return;
    }
    const zone = expeditionZone(run);
    const stability = 100 - runtime.game.heroine.mentalStress;
    setScene(ASSETS.heroine, zone.caption);
    setText("nodeLabel", "EXPEDITION");
    setText("sceneTitle", `${branch.name} / ${zone.name}`);
    setLines([
      ["system", `미확정 전리품: ${pendingResourceText(run.pendingResources)}`],
      ["system", `기체 손상 ${runtime.game.heroine.bodyDamage}, 정신 안정도 ${stability}, 강제 명령 ${run.forcedOrders}회.`],
      ["heroine", expeditionHeroineLine(stability, run.forcedOrders)]
    ]);
    setChoices([
      actionButton("즉시 회수", "전리품 일부만 보존한다. 아이는 덜 망가지지만 관리자 평가는 떨어진다.", () => handleExpeditionDecision("extract")),
      actionButton("계속 진행", "다음 구역으로 들어간다. 보상과 임무 성공률이 오른다.", () => handleExpeditionDecision("advance")),
      actionButton("강제 명령", "거부 반응을 무시하고 돌파한다. 성과는 크지만 신뢰와 인간성이 깎인다.", () => handleExpeditionDecision("force"), false, true)
    ]);
  }

  function renderBranchMission(): void {
    const branch = MISSION_BRANCHES.find((entry) => entry.id === runtime.activeBranchId);
    const manager = branch ? MANAGERS.find((entry) => entry.id === branch.managerId) : null;
    setScene(ASSETS.heroine, branch?.scene ?? "지부 진입.");
    setText("nodeLabel", "BRANCH MISSION");
    setText("sceneTitle", manager ? manager.name : "관리자 조우");
    setLines([
      ["system", `${manager?.name ?? "관리자"}가 입장 코드를 가지고 있다. 원정 전리품: ${runtime.expedition ? pendingResourceText(runtime.expedition.pendingResources) : "없음"}`],
      ["heroine", "“말로 끝낼 수 있으면 좋겠어요. 그래도 아빠가 정하면 따를게요.”"]
    ]);
    if (!branch || !manager) {
      setChoices([]);
      return;
    }
    const score = persuasionScore(runtime.game);
    setChoices([
      actionButton("설득한다", `설득 점수 ${score} / 필요 ${manager.persuasionDifficulty}`, () => resolveActiveBranch("persuade"), score < manager.persuasionDifficulty),
      actionButton("거래한다", formatCost(manager.tradeCost ?? {}), () => resolveActiveBranch("trade"), !manager.tradeCost || !canAfford(runtime.game.resources, manager.tradeCost)),
      actionButton("파괴한다", "빠르다. 히로인의 몸과 관계가 대가를 치른다.", () => resolveActiveBranch("destroy"), false, true),
      actionButton("철수한다", "코드 없이 살아 돌아간다.", () => resolveActiveBranch("withdraw"))
    ]);
  }

  function renderReprint(): void {
    setScene(ASSETS.result, "귀환로에서 히로인이 정지했다. 출력 장치가 선택을 기다린다.");
    setText("nodeLabel", "REPRINT");
    setText("sceneTitle", "재출력");
    setLines([
      ["system", "히로인의 죽음은 게임오버가 아니다."],
      ["heroine", "“아빠... 저, 조금만 쉬면...”"]
    ]);
    const choices = REPRINT_OPTIONS.map((option) => {
      const cost = effectiveReprintCost(runtime.game, option);
      const detail = `${formatCost(cost)} / 기억 ${(option.memoryRestoreRate * 100).toFixed(0)}%, 자아 ${(option.selfhoodRestoreRate * 100).toFixed(0)}%`;
      return actionButton(option.name, detail, () => applyReprintChoice(option.id), !canAfford(runtime.game.resources, cost), option.id === "free_reprint");
    });
    const memoryId = collateralMemoryId(runtime.game);
    if (memoryId) {
      choices.push(actionButton("기억 담보 재출력", `${memoryTitle(memoryId)} 삭제 / 자원 부족을 기억으로 메운다.`, applyCollateralReprintChoice, false, true));
    }
    setChoices(choices);
  }

  function renderCore(): void {
    setScene(ASSETS.city, "세 개의 코드가 같은 문을 가리킨다.");
    setText("nodeLabel", "CORE");
    setText("sceneTitle", "핵심 코어 진입");
    setLines([
      ["system", "ALPHA, BETA, GAMMA 코드가 확인되었다."],
      ["heroine", "“문이 열리면, 저는 다시 태어나지 않아도 돼요?”"]
    ]);
    setChoices([
      actionButton("코어 문을 연다", "보존된 것과 잃어버린 것으로 엔딩이 결정된다.", enterCore)
    ]);
  }

  function renderEnding(): void {
    const ending = runtime.ending ?? determineEnding(runtime.game) ?? "identity_collapse_ending";
    const copy = ENDING_COPY[ending];
    setScene(ASSETS.city, copy.title);
    setText("nodeLabel", "ENDING");
    setText("sceneTitle", copy.title);
    setLines(copy.lines.map((line) => ["system", line]));
    setChoices([actionButton("처음부터 다시", "다른 선택으로 루프를 검증한다.", restart)]);
  }

  function setScene(src: string, caption: string): void {
    const img = byId("sceneImage") as HTMLImageElement;
    if (img.getAttribute("src") !== src) img.src = src;
    setText("sceneCaption", caption);
  }

  function setLines(lines: string[][]): void {
    byId("lineList").replaceChildren(
      ...lines.map(([kind, text]) => {
        const item = div(`line ${kind}`);
        item.textContent = text;
        return item;
      })
    );
  }

  function setChoices(choices: HTMLButtonElement[]): void {
    byId("choiceList").replaceChildren(...choices);
  }

  function actionButton(label: string, detail: string, onClick: () => void, disabled = false, danger = false): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice-button";
    if (danger) button.classList.add("danger");
    button.disabled = disabled;
    const strong = document.createElement("strong");
    strong.textContent = label;
    const span = document.createElement("span");
    span.textContent = detail;
    button.append(strong, span);
    button.addEventListener("click", onClick);
    return button;
  }

  function meter(label: string, value: number, tone: "red" | "amber" | "green" | "cyan" = "cyan"): HTMLElement {
    const root = div("meter");
    const row = div("meter-label");
    const name = document.createElement("span");
    name.textContent = label;
    const number = document.createElement("span");
    number.textContent = `${Math.round(value)}%`;
    const track = div("meter-track");
    const fill = div(`meter-fill ${tone === "cyan" ? "" : tone}`);
    fill.style.width = `${clamp(value)}%`;
    row.append(name, number);
    track.append(fill);
    root.append(row, track);
    return root;
  }

  function stat(key: string, value: string): HTMLElement {
    const item = div("stat");
    const k = div("k");
    k.textContent = key;
    const v = div("v");
    v.textContent = value;
    item.append(k, v);
    return item;
  }

  function div(className: string): HTMLDivElement {
    const el = document.createElement("div");
    el.className = className;
    return el;
  }

  function byId(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing element: ${id}`);
    return el;
  }

  function setText(id: string, text: string): void {
    byId(id).textContent = text;
  }

  function typedResourceKeys(): ResourceKey[] {
    return ["power", "parts", "bioMaterial", "memoryCore", "data"];
  }

  function phaseLabel(phase: PrototypePhase): string {
    const labels: Record<PrototypePhase, string> = {
      dayStart: "DAY START",
      shelter: "SHELTER",
      missionSelect: "MISSION SELECT",
      expedition: "EXPEDITION",
      branchMission: "BRANCH MISSION",
      reprint: "REPRINT",
      core: "CORE",
      ending: "ENDING"
    };
    return labels[phase];
  }

  const api: PrototypeApi = {
    MISSION_BRANCHES,
    MANAGERS,
    MEMORIES,
    REPRINT_OPTIONS,
    EXPEDITION_ZONES,
    STORY_NODES,
    createInitialGameState,
    createExpeditionRun,
    applyExpeditionDecision,
    effectiveReprintCost,
    canAfford,
    canReprint,
    applyReprint,
    processMemoryLoss,
    applyChoice,
    resolveManager,
    determineEnding,
    updateStatusTags,
    cloneGameState
  };

  (globalThis as unknown as { YoonhoePrototype: PrototypeApi }).YoonhoePrototype = api;

  if (typeof document !== "undefined") {
    document.addEventListener("DOMContentLoaded", mount);
  }
})();

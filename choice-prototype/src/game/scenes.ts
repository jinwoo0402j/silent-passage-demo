import type { GameState } from "./state";
import {
  MEMORY_CLEAR_THRESHOLD,
  MEMORY_FADED_THRESHOLD,
  MORAL_BURDEN_LOG_THRESHOLD,
  DEATH_DAMAGE_THRESHOLD,
  PERSUADE_TRUST_GATE,
  PERSUADE_MORAL_GATE,
} from "./balance";

export type SceneId = string;

export type Block =
  | { t: "narr" | "sys" | "log"; text: string }
  | { t: "hero"; who: string; text: string };

export interface Choice {
  label: string;
  preview?: string; // 짧은 예고. 수치표 금지 (§7-4).
  grave?: boolean; // 살상 계열 시각 강조
  flag?: boolean; // "이 선택은 기억되었다" 토스트
  show?: (s: GameState) => boolean; // 표시 여부
  enabled?: (s: GameState) => boolean; // 활성 여부 (자원 조건 등)
  apply?: (s: GameState) => GameState; // 순수: 새 state 반환
  next: SceneId | ((s: GameState) => SceneId);
}

export interface Scene {
  id: SceneId;
  branch?: string;
  zone?: string;
  image?: string; // 플레이스홀더 텍스트
  onEnter?: (s: GameState) => GameState; // ★ 씬 진입 시 1회만 적용되는 부수효과 (순수)
  body?: (s: GameState) => Block[]; // ★ 순수. state를 변이하지 않는다.
  choices?: (s: GameState) => Choice[];
  auto?: (s: GameState) => SceneId; // 화면 없는 분기 전용
  terminal?: boolean; // summary
}

/**
 * SCENES — 원본 SCENES 데이터의 직역 (§4).
 *
 * 이관 규칙:
 *   - 원본 bodyFn 안의 **수치 변이 → onEnter** (씬 진입 시 1회 순수 적용)
 *   - 원본 bodyFn 의 **블록 반환 → body** (순수, state 변이 금지)
 *   - 원본 apply 의 mutate → 새 state 반환으로 변경
 *
 * 문구·수치·조건값은 전부 원본 그대로. 순서·id 보존.
 */
export const SCENES: Record<SceneId, Scene> = {
  intro: {
    id: "intro",
    branch: "—",
    zone: "기동",
    image: "어두운 브리핑룸. 소형 드론 AI가 처음 기동된다.",
    body: () => [
      { t: "sys", text: "관리자 시스템이 말한다." },
      { t: "narr", text: "“너는 아버지 역할을 맡게 된다.”" },
      { t: "narr", text: "“저 아이는 너를 아빠라고 믿을 것이다.”" },
      { t: "narr", text: "“거절하면?”" },
      { t: "narr", text: "“폐기하고 다음 AI를 만들면 된다.”" },
    ],
    choices: () => [
      { label: "임무를 수락한다", preview: "돌이킬 수 없는 역할을 받아든다", next: "meet" },
      { label: "침묵한다", preview: "대답하지 않는다", next: "intro_silence" },
    ],
  },

  intro_silence: {
    id: "intro_silence",
    branch: "—",
    zone: "기동",
    image: "침묵. 시스템의 응답 표시등만 규칙적으로 깜빡인다.",
    body: () => [{ t: "narr", text: "“좋아. 침묵도 동의로 처리하지.”" }],
    choices: () => [{ label: "계속", preview: "", next: "meet" }],
  },

  meet: {
    id: "meet",
    branch: "—",
    zone: "출력실",
    image: "출력 장치 앞에 앉은 소녀. 한쪽은 기계팔, 한쪽은 인간의 팔. 기계 꼬리와 작은 용뿔.",
    body: () => [
      { t: "sys", text: "히로인이 드론을 바라본다." },
      { t: "hero", who: "소녀", text: "“아빠…?”" },
    ],
    choices: () => [
      {
        label: "“그래. 내가 같이 갈게.”",
        preview: "신뢰를 받아들인다",
        apply: (s) => ({ ...s, trust: s.trust + 10 }),
        next: "shelter",
      },
      {
        label: "“나는 네 아버지가 아니다.”",
        preview: "거리를 둔다 — 그녀가 흔들린다",
        apply: (s) => ({ ...s, trust: s.trust - 5, memory: s.memory + 5 }),
        next: "meet_deny",
      },
    ],
  },

  meet_deny: {
    id: "meet_deny",
    branch: "—",
    zone: "출력실",
    image: "소녀가 기계팔을 무릎 위에 조용히 내려놓는다.",
    body: () => [{ t: "hero", who: "소녀", text: "“그럼… 저는 뭘 믿어야 해요?”" }],
    choices: () => [{ label: "계속", preview: "", next: "shelter" }],
  },

  shelter: {
    id: "shelter",
    branch: "—",
    zone: "쉘터",
    image: "침수 도시 고층 건물 안의 임시 쉘터. 배터리와 부품이 부족하다.",
    body: (s) => [
      { t: "narr", text: "오늘 가져와야 할 것은 코드와 자원이다." },
      { t: "sys", text: `폭풍 한계까지 ${s.maxDay - s.day + 1}일.` },
      { t: "narr", text: "발전 지부의 관리자가 첫 번째 입장 코드를 가지고 있다." },
    ],
    choices: () => [
      { label: "발전 지부로 출격한다", preview: "코드를 노린다", next: "zone1" },
      {
        label: "하루를 정비에 쓴다",
        preview: "손상을 줄이지만 하루를 잃는다",
        enabled: (st) => st.resource >= 1,
        apply: (st) => ({ ...st, day: st.day + 1, damage: st.damage - 15, resource: st.resource - 1 }),
        next: "shelter",
      },
    ],
  },

  zone1: {
    id: "zone1",
    branch: "발전 지부",
    zone: "1구역 · 진입",
    image: "물에 잠긴 발전 지부 외곽. 자동 포탑이 복도를 감시한다.",
    body: () => [
      { t: "narr", text: "사람의 흔적은 있지만 사람은 없다." },
      { t: "sys", text: "자동 방어 시스템만 아직 작동 중이다." },
    ],
    choices: () => [
      {
        label: "우회한다",
        preview: "안전하지만 시간이 걸린다",
        apply: (s) => ({ ...s, damage: s.damage + 5 }),
        next: "zone1_beat_a",
      },
      {
        label: "정면 돌파한다",
        preview: "빠르지만 크게 다친다",
        apply: (s) => ({ ...s, damage: s.damage + 20, trust: s.trust - 3 }),
        next: "zone1_beat_b",
      },
      {
        label: "폭발 반동으로 강행한다",
        preview: "가장 빠르다 — 그녀의 몸이 대가를 치른다",
        flag: true,
        apply: (s) => ({ ...s, damage: s.damage + 30, memory: s.memory - 5, moralBurden: s.moralBurden + 1 }),
        next: "zone1_beat_c",
      },
    ],
  },
  zone1_beat_a: {
    id: "zone1_beat_a",
    branch: "발전 지부",
    zone: "1구역",
    image: "좁은 배관 통로. 물이 발목까지 차 있다.",
    body: () => [{ t: "narr", text: "조심스러웠지만, 시간이 걸렸다." }],
    choices: () => [{ label: "계속", preview: "", next: "zone2" }],
  },
  zone1_beat_b: {
    id: "zone1_beat_b",
    branch: "발전 지부",
    zone: "1구역",
    image: "부서진 포탑의 잔해. 불꽃이 물 위로 떨어진다.",
    body: () => [
      { t: "hero", who: "소녀", text: "“먼저 갈게요, 아빠.”" },
      { t: "sys", text: "히로인이 앞장서서 포탑을 부쉈다." },
    ],
    choices: () => [{ label: "계속", preview: "", next: "zone2" }],
  },
  zone1_beat_c: {
    id: "zone1_beat_c",
    branch: "발전 지부",
    zone: "1구역",
    image: "복도가 순식간에 뒤로 밀려난다. 잔상이 남는다.",
    body: () => [
      { t: "narr", text: "빠르다. 너무 빠르다." },
      { t: "sys", text: "몸이 버티는지는 별개의 문제다." },
    ],
    choices: () => [{ label: "계속", preview: "", next: "zone2" }],
  },

  zone2: {
    id: "zone2",
    branch: "발전 지부",
    zone: "2구역 · 자원 탈취",
    image: "보조 전력실. 아직 살아 있는 전력 코어가 희미하게 빛난다.",
    body: () => [
      { t: "narr", text: "보조 전력 코어를 발견했다." },
      { t: "sys", text: "가져가면 쉘터의 출력 비용을 줄일 수 있다. 하지만 이 구역은 완전히 정지한다." },
    ],
    choices: () => [
      {
        label: "전력 코어를 뜯어간다",
        preview: "자원은 늘지만 시설은 멈춘다",
        flag: true,
        apply: (s) => ({ ...s, resource: s.resource + 4, moralBurden: s.moralBurden + 2, trust: s.trust - 5 }),
        next: "zone2_beat_a",
      },
      {
        label: "일부만 가져간다",
        preview: "덜 얻는 대신 시설은 겨우 숨을 붙인다",
        flag: true,
        apply: (s) => ({ ...s, resource: s.resource + 2, moralBurden: s.moralBurden + 1 }),
        next: "zone2_beat_b",
      },
      {
        label: "그냥 지나간다",
        preview: "아무것도 얻지 않는다",
        apply: (s) => ({ ...s, trust: s.trust + 5 }),
        next: "zone2_beat_c",
      },
    ],
  },
  zone2_beat_a: {
    id: "zone2_beat_a",
    branch: "발전 지부",
    zone: "2구역",
    image: "어둠. 멀리서 무언가가 멈추는 저음이 길게 이어진다.",
    body: () => [
      { t: "narr", text: "불이 꺼졌다." },
      { t: "sys", text: "멀리서 무언가 멈추는 소리가 났다." },
    ],
    choices: () => [{ label: "계속", preview: "", next: "zone3" }],
  },
  zone2_beat_b: {
    id: "zone2_beat_b",
    branch: "발전 지부",
    zone: "2구역",
    image: "반쯤 어두워진 전력실. 코어가 마지막 빛을 붙들고 있다.",
    body: () => [{ t: "narr", text: "아직 시설은 죽지 않았다. 완전히는." }],
    choices: () => [{ label: "계속", preview: "", next: "zone3" }],
  },
  zone2_beat_c: {
    id: "zone2_beat_c",
    branch: "발전 지부",
    zone: "2구역",
    image: "코어를 뒤로하고 통로를 빠져나간다.",
    body: () => [
      { t: "hero", who: "소녀", text: "…" },
      { t: "sys", text: "히로인이 조용히 안도했다." },
    ],
    choices: () => [{ label: "계속", preview: "", next: "zone3" }],
  },

  zone3: {
    id: "zone3",
    branch: "발전 지부",
    zone: "3구역 · 관리자실 접근",
    image: "관리자실 앞 보안 구역. 거대한 잠금문과 붉은 경고등.",
    body: () => [
      { t: "narr", text: "관리자실 앞이다." },
      { t: "sys", text: "히로인의 손상이 누적되고 있다. 지금 돌아가면 코드는 얻지 못한다." },
    ],
    choices: () => [
      {
        label: "강행한다",
        preview: "문을 연다 — 그녀에게 더 무리가 간다",
        apply: (s) => ({ ...s, damage: s.damage + 15 }),
        next: "manager",
      },
      {
        label: "귀환한다",
        preview: "오늘은 코드 없이 돌아간다",
        apply: (s) => ({ ...s, day: s.day + 1 }),
        next: "return_safe_nocode",
      },
      {
        label: "히로인에게 묻는다",
        preview: "그녀의 목소리를 듣는다",
        apply: (s) => ({ ...s, trust: s.trust + 5 }),
        next: "zone3_ask",
      },
    ],
  },
  zone3_ask: {
    id: "zone3_ask",
    branch: "발전 지부",
    zone: "3구역",
    image: "소녀가 잠금문을 올려다본다. 경고등이 그녀의 얼굴을 붉게 물들인다.",
    body: () => [
      { t: "hero", who: "소녀", text: "“아빠가 가자고 하면 갈게요. 하지만… 조금 무서워요.”" },
    ],
    choices: () => [
      {
        label: "강행한다",
        preview: "그래도 문을 연다",
        apply: (s) => ({ ...s, damage: s.damage + 15 }),
        next: "manager",
      },
      {
        label: "귀환한다",
        preview: "오늘은 물러난다",
        apply: (s) => ({ ...s, day: s.day + 1 }),
        next: "return_safe_nocode",
      },
    ],
  },

  return_safe_nocode: {
    id: "return_safe_nocode",
    branch: "발전 지부",
    zone: "귀환",
    image: "돌아오는 길. 코드는 없다. 히로인은 살아 있다.",
    body: () => [{ t: "narr", text: "오늘은 살아 돌아왔다. 하지만 문은 열리지 않았다." }],
    choices: () => [{ label: "쉘터로 돌아간다", preview: "", next: "next_day" }],
  },

  manager: {
    id: "manager",
    branch: "발전 지부",
    zone: "관리자실",
    image: "거대한 발전 관리자. 인간의 뇌와 기계 장치가 뒤섞인 시스템. 가슴부에 입장 코드가 박혀 있다.",
    body: () => [
      { t: "sys", text: "발전 관리자가 말한다." },
      { t: "narr", text: "“이 코드를 가져가면 이 지부는 죽는다.”" },
      { t: "narr", text: "“하지만 너희는 그걸 알면서도 왔겠지.”" },
    ],
    choices: () => [
      {
        label: "설득한다",
        preview: "그녀가 아직 믿고 있다면, 통할지도 모른다",
        // ★ 하드 계약 게이트 (§7-2): 값·연산 수정 금지.
        next: (st) =>
          st.trust >= PERSUADE_TRUST_GATE && st.moralBurden <= PERSUADE_MORAL_GATE
            ? "manager_persuade_ok"
            : "manager_persuade_fail",
      },
      {
        label: "거래한다",
        preview: "자원을 내주고 코드를 산다",
        enabled: (st) => st.resource >= 3,
        flag: true,
        apply: (st) => ({ ...st, resource: st.resource - 3, code: st.code + 1, moralBurden: st.moralBurden + 1 }),
        next: "manager_deal",
      },
      {
        label: "죽인다",
        preview: "가장 빠른 방법",
        grave: true,
        flag: true,
        apply: (st) => ({
          ...st,
          code: st.code + 1,
          damage: st.damage + 35,
          memory: st.memory - 10,
          trust: st.trust - 10,
          moralBurden: st.moralBurden + 3,
        }),
        next: "manager_kill",
      },
      {
        label: "후퇴한다",
        preview: "코드를 포기하고 물러난다",
        apply: (st) => ({ ...st, day: st.day + 1 }),
        next: "return_safe_nocode",
      },
    ],
  },
  manager_persuade_ok: {
    id: "manager_persuade_ok",
    branch: "발전 지부",
    zone: "관리자실",
    image: "관리자의 기계 눈이 소녀에게로 향한다. 잠금이 풀리는 소리.",
    // 원본: bodyFn:s=>{ s.code+=1; s.trust+=5; return [...] }
    onEnter: (s) => ({ ...s, code: s.code + 1, trust: s.trust + 5 }),
    body: () => [
      { t: "narr", text: "관리자는 코드를 넘겼다." },
      { t: "narr", text: "“그 아이가 아직 아이로 남아 있다면, 가져가라.”" },
    ],
    choices: () => [{ label: "귀환한다", preview: "", next: "return_check" }],
  },
  manager_persuade_fail: {
    id: "manager_persuade_fail",
    branch: "발전 지부",
    zone: "관리자실",
    image: "관리자가 움직이지 않는다. 붉은 경고등이 다시 켜진다.",
    // 원본: bodyFn:s=>{ s.damage+=20; return [...] }
    onEnter: (s) => ({ ...s, damage: s.damage + 20 }),
    body: () => [
      { t: "sys", text: "관리자는 히로인을 바라보았다." },
      { t: "narr", text: "“그 아이는 아직 너를 믿고 있나?”" },
      { t: "narr", text: "“너희의 행적은 이미 이 지부에 기록되어 있다.”" },
    ],
    choices: () => [
      {
        label: "죽여서 코드를 얻는다",
        preview: "가장 빠른 방법",
        grave: true,
        flag: true,
        apply: (s) => ({
          ...s,
          code: s.code + 1,
          damage: s.damage + 35,
          memory: s.memory - 10,
          trust: s.trust - 10,
          moralBurden: s.moralBurden + 3,
        }),
        next: "manager_kill",
      },
      {
        label: "후퇴한다",
        preview: "코드를 포기하고 물러난다",
        apply: (s) => ({ ...s, day: s.day + 1 }),
        next: "return_safe_nocode",
      },
    ],
  },
  manager_deal: {
    id: "manager_deal",
    branch: "발전 지부",
    zone: "관리자실",
    image: "관리자가 코드를 내민다. 대신 쉘터로 가져갈 것들이 줄었다.",
    body: () => [{ t: "narr", text: "코드는 얻었다. 그러나 필요한 자원 대부분을 잃었다." }],
    choices: () => [{ label: "귀환한다", preview: "", next: "return_check" }],
  },
  manager_kill: {
    id: "manager_kill",
    branch: "발전 지부",
    zone: "관리자실",
    image: "관리자가 무너진다. 코드가 바닥에 떨어진다. 소녀는 그것을 보지 않는다.",
    body: () => [
      { t: "narr", text: "가장 빠른 방법이었다." },
      { t: "hero", who: "소녀", text: "…" },
      { t: "sys", text: "히로인은 한동안 아무 말도 하지 않았다." },
    ],
    choices: () => [{ label: "귀환한다", preview: "", next: "return_check" }],
  },

  /* 귀환 판정 (auto): damage>=70 이면 사망→재출력, 아니면 생존 귀환 */
  return_check: {
    id: "return_check",
    auto: (s) => (s.damage >= DEATH_DAMAGE_THRESHOLD ? "death" : "return_safe"),
  },

  death: {
    id: "death",
    branch: "발전 지부",
    zone: "귀환",
    image: "귀환로. 히로인이 무너진다. 드론의 빛이 흔들린다.",
    // 원본: bodyFn:s=>{ s.heroineDeaths+=1; return [...] }
    onEnter: (s) => ({ ...s, heroineDeaths: s.heroineDeaths + 1 }),
    body: () => [
      { t: "sys", text: "히로인이 버티지 못했다." },
      { t: "hero", who: "소녀", text: "“아빠… 저, 조금만 쉬면…”" },
    ],
    choices: () => [{ label: "…출력 장치로 옮긴다", preview: "", next: "reprint" }],
  },

  return_safe: {
    id: "return_safe",
    branch: "발전 지부",
    zone: "귀환",
    image: "귀환로. 히로인이 벽에 기대 숨을 고른다. 오늘은 돌아왔다.",
    // 원본: bodyFn:s=>{ s.day+=1; s.damage-=10; return [...] }
    onEnter: (s) => ({ ...s, day: s.day + 1, damage: s.damage - 10 }),
    body: () => [
      { t: "narr", text: "오늘은 둘 다 살아 돌아왔다." },
      { t: "sys", text: "쉘터에서 손상을 응급 수리하고, 기억을 백업했다." },
    ],
    choices: () => [{ label: "쉘터로 돌아간다", preview: "", next: "next_day" }],
  },

  reprint: {
    id: "reprint",
    branch: "—",
    zone: "재출력",
    image:
      "공업용 출력 장치 안에서 다시 만들어지는 히로인. 케이블과 배양액. 신성한 부활이 아니라 차가운 생산 공정.",
    body: () => [
      { t: "narr", text: "죽음은 끝이 아니다." },
      { t: "sys", text: "돌아오는 것이 조금씩 달라질 뿐이다." },
    ],
    choices: () => [
      {
        label: "무료 출력",
        preview: "비용은 없다 — 그녀의 많은 것이 사라진다",
        flag: true,
        apply: (st) => ({
          ...st,
          memory: st.memory - 25,
          damage: 10,
          trust: st.trust - 10,
          cheapPrints: st.cheapPrints + 1,
          moralBurden: st.moralBurden + 2,
          painFlag: false,
        }),
        next: "reprint_free",
      },
      {
        label: "표준 출력",
        preview: "자원을 쓰고, 대부분을 지킨다",
        enabled: (st) => st.resource >= 2,
        apply: (st) => ({ ...st, resource: st.resource - 2, memory: st.memory - 8, damage: 5, trust: st.trust - 3, painFlag: false }),
        next: "reprint_std",
      },
      {
        label: "고급 출력",
        preview: "자원을 크게 쓴다 — 그녀는 죽음까지 기억한다",
        enabled: (st) => st.resource >= 5,
        apply: (st) => ({ ...st, resource: st.resource - 5, damage: 0, trust: st.trust + 5, painFlag: true }),
        next: "reprint_high",
      },
    ],
  },
  reprint_free: {
    id: "reprint_free",
    branch: "—",
    zone: "재출력",
    image: "눈을 뜬 소녀. 초점이 조금 늦게 맞는다.",
    onEnter: (s) => ({ ...s, day: s.day + 1 }),
    body: () => [{ t: "hero", who: "소녀", text: "“아빠… 우리 오늘 어디 가는 거였죠?”" }],
    choices: () => [{ label: "계속", preview: "", next: "next_day" }],
  },
  reprint_std: {
    id: "reprint_std",
    branch: "—",
    zone: "재출력",
    image: "눈을 뜬 소녀. 잠시 천장을 본다.",
    onEnter: (s) => ({ ...s, day: s.day + 1 }),
    body: () => [{ t: "hero", who: "소녀", text: "“조금 흐릿하지만… 코드는 얻었죠?”" }],
    choices: () => [{ label: "계속", preview: "", next: "next_day" }],
  },
  reprint_high: {
    id: "reprint_high",
    branch: "—",
    zone: "재출력",
    image: "눈을 뜬 소녀. 손끝이 미세하게 떨린다.",
    onEnter: (s) => ({ ...s, day: s.day + 1 }),
    body: () => [{ t: "hero", who: "소녀", text: "“아파요. 죽을 때 느낌이 아직 남아 있어요.”" }],
    choices: () => [{ label: "계속", preview: "", next: "next_day" }],
  },

  next_day: {
    id: "next_day",
    branch: "쉘터",
    zone: "다음 날",
    image: "쉘터. 회수한 코드와 자원이 정리되어 있다. 히로인은 조용히 앉아 있고, 드론은 옆에서 기록한다.",
    body: (s) => {
      const blocks: Block[] = [];
      if (s.memory >= MEMORY_CLEAR_THRESHOLD)
        blocks.push({ t: "hero", who: "소녀", text: "“아빠. 어제 일, 기억나요. 제가 선택한 거였죠?”" });
      else if (s.memory >= MEMORY_FADED_THRESHOLD)
        blocks.push({ t: "hero", who: "소녀", text: "“기억이 조금 비어 있어요. 그래도… 아빠가 있었던 건 알아요.”" });
      else blocks.push({ t: "hero", who: "소녀", text: "“죄송해요. 제가 왜 여기 있는지 잘 모르겠어요.”" });
      if (s.code >= 1) blocks.push({ t: "narr", text: "첫 번째 입장 코드를 획득했다." });
      else blocks.push({ t: "narr", text: "코드는 아직 얻지 못했다." });
      if (s.moralBurden >= MORAL_BURDEN_LOG_THRESHOLD) {
        blocks.push({
          t: "log",
          text: "기록: 임무 효율은 상승했다.\n기록: 히로인의 자아 연속성은 저하되고 있다.",
        });
      }
      return blocks;
    },
    choices: () => [{ label: "오늘의 기록을 마감한다", preview: "", next: "summary" }],
  },

  summary: { id: "summary", terminal: true },
};

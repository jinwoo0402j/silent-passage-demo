import { START } from "./balance";

/**
 * GameState — 원본 `initialState`를 타입으로 고정한 것 (§3).
 *
 * 세이브 대상은 이 객체뿐이다. 현재 씬 id 는 여기 넣지 않는다(§5 권장).
 */
export interface GameState {
  day: number;
  maxDay: number;
  resource: number;
  code: number;
  maxCode: number;
  memory: number; // 0..100
  damage: number; // 0..100
  trust: number; // 0..100
  currentBranch: string;
  currentZone: string;
  heroineDeaths: number;
  cheapPrints: number;
  moralBurden: number; // ★ UI 노출 금지 (§7-1)
  painFlag: boolean;
  playerGoal: string | null;
}

export const initialState: GameState = {
  day: START.day,
  maxDay: START.maxDay,
  resource: START.resource,
  code: START.code,
  maxCode: START.maxCode,
  memory: START.memory,
  damage: START.damage,
  trust: START.trust,
  currentBranch: "—",
  currentZone: "쉘터",
  heroineDeaths: 0,
  cheapPrints: 0,
  moralBurden: 0,
  painFlag: false,
  playerGoal: null,
};

/** 0..100 clamp */
export const clampStat = (v: number): number => Math.max(0, Math.min(100, v));

/**
 * commit — 상태 정규화(§3 불변식).
 *
 * memory/damage/trust 는 0..100 으로 clamp, resource 는 0 미만 금지.
 * 원본은 in-place 였지만 React 에선 **불변 갱신**으로 새 객체를 반환한다.
 *
 * 이 함수는 상태를 바꾸는 모든 지점 직후 호출된다:
 *   - 선택지 apply 이후
 *   - 씬 진입 부수효과(onEnter) 이후
 */
export function commit(s: GameState): GameState {
  return {
    ...s,
    memory: clampStat(s.memory),
    damage: clampStat(s.damage),
    trust: clampStat(s.trust),
    resource: Math.max(0, s.resource),
  };
}

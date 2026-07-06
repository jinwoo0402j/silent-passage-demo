/**
 * §8 튜너블 상수.
 *
 * 밸런싱 대상(문구 아님)만 여기로 뺀다. 개별 선택지의 +5/-25 같은 델타는
 * 원본과 1:1 대조 검증을 쉽게 하기 위해 `scenes.ts`에 인라인으로 남겨두었다.
 *
 * ★ 하드 계약(§7) 값은 이름만 부여하고 **값은 절대 바꾸지 않는다**.
 */

/** 시작 상태 수치 (§8: maxDay, 초기 resource 등 시작값) */
export const START = {
  day: 1,
  maxDay: 5,
  resource: 3,
  code: 0,
  maxCode: 1,
  memory: 75,
  damage: 10,
  trust: 60,
} as const;

/** next_day 대사 분기 임계값 (§8 튜너블) */
export const MEMORY_CLEAR_THRESHOLD = 70; // 이상이면 "기억나요"
export const MEMORY_FADED_THRESHOLD = 40; // 이상이면 "조금 비어 있어요", 미만이면 "죄송해요"

/** moralBurden 로그 노출 임계값 (§8 튜너블) */
export const MORAL_BURDEN_LOG_THRESHOLD = 5;

/* ------------------------------------------------------------------ */
/* ★ 하드 계약 (§7) — 튜너블 아님. 값 변경 금지.                         */
/* ------------------------------------------------------------------ */

/** 사망 판정: damage 가 이 값 이상이면 재출력(death) (§7-3) */
export const DEATH_DAMAGE_THRESHOLD = 70;

/** 설득 게이트: trust >= 65 && moralBurden <= 2 (§7-2) */
export const PERSUADE_TRUST_GATE = 65;
export const PERSUADE_MORAL_GATE = 2;

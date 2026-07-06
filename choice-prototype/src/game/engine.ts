import type { GameState } from "./state";
import { commit } from "./state";
import type { Choice, SceneId } from "./scenes";
import { SCENES } from "./scenes";

export interface EnterResult {
  state: GameState;
  sceneId: SceneId;
}

export interface ChoiceResult extends EnterResult {
  flagged: boolean;
}

/**
 * enterScene — 씬 진입 (§5).
 *
 * 원본 go(id)의 진입 부분을 순수 함수로 옮긴 것:
 *   1. auto 씬이면 목적지까지 루프로 해소 (branch/zone/onEnter/commit 없이, 원본과 동일)
 *   2. terminal 씬이면 상태 변경 없이 그대로 반환 (Summary 로 라우팅)
 *   3. 일반 씬: branch/zone 세팅 → onEnter → commit
 *
 * onEnter 는 순수(입력을 변이하지 않음)여야 StrictMode 이중 호출에도 수치가 한 번만 적용된다.
 */
export function enterScene(s: GameState, id: SceneId): EnterResult {
  let state = s;
  let sceneId = id;

  // auto-routing 해소 (화면 없는 판정 씬)
  // 무한 루프 방지용 상한(설계상 auto 체인은 1단계지만 안전장치).
  for (let guard = 0; guard < 64; guard++) {
    const scene = SCENES[sceneId];

    if (scene.auto) {
      sceneId = scene.auto(state);
      continue;
    }

    if (scene.terminal) {
      // terminal: 상태 변이 없음. renderStatus 는 현재 state 기준 (원본과 동일).
      return { state, sceneId };
    }

    if (scene.branch !== undefined) state = { ...state, currentBranch: scene.branch };
    if (scene.zone !== undefined) state = { ...state, currentZone: scene.zone };
    if (scene.onEnter) state = scene.onEnter(state);
    state = commit(state);
    return { state, sceneId };
  }

  throw new Error(`enterScene: auto-routing did not resolve from "${id}" (possible cycle)`);
}

/**
 * applyChoice — 선택 처리 (§5).
 *
 * 원본 클릭 핸들러(flag → apply → commit → next 해소 → go)를 순수 함수로 옮긴 것:
 *   1. flagged 여부 기록 (토스트는 뷰가 담당)
 *   2. apply (있으면) → commit
 *   3. next 해소 (함수면 commit 된 state 로 평가) → 목적 씬 enterScene
 *
 * next(state) 는 apply+commit **이후** state 로 평가된다 (원본과 동일).
 * 예: manager "설득한다" 게이트는 apply 없이 현재 committed state 로 판정.
 */
export function applyChoice(s: GameState, choice: Choice): ChoiceResult {
  const flagged = !!choice.flag;

  let state = s;
  if (choice.apply) state = choice.apply(state);
  state = commit(state);

  const nextId = typeof choice.next === "function" ? choice.next(state) : choice.next;
  const entered = enterScene(state, nextId);

  return { state: entered.state, sceneId: entered.sceneId, flagged };
}

import { useReducer } from "react";
import type { GameState } from "../game/state";
import { initialState } from "../game/state";
import type { SceneId } from "../game/scenes";
import { SCENES } from "../game/scenes";
import { applyChoice, enterScene } from "../game/engine";

export interface GameStore {
  game: GameState;
  sceneId: SceneId;
  /** flagged 선택이 눌릴 때마다 증가. 뷰의 토스트 트리거용. */
  flagNonce: number;
}

export type GameAction =
  | { type: "CHOOSE"; index: number } // index = 현재 씬 choices 배열의 원본 인덱스 (원본 data-i 와 동일)
  | { type: "RESTART" };

function init(): GameStore {
  const { state, sceneId } = enterScene(initialState, "intro");
  return { game: state, sceneId, flagNonce: 0 };
}

/**
 * 순수 reducer. 입력을 변이하지 않고 새 store 를 반환한다.
 * → StrictMode 이중 호출에도 수치가 두 번 적용되지 않는다 (§0 마지막 지시).
 */
function reducer(store: GameStore, action: GameAction): GameStore {
  switch (action.type) {
    case "CHOOSE": {
      const scene = SCENES[store.sceneId];
      const choices = scene.choices ? scene.choices(store.game) : [];
      const choice = choices[action.index];
      if (!choice) return store;

      // disabled 선택은 무시 (뷰가 막지만, 방어적으로 한 번 더).
      const enabled = choice.enabled ? choice.enabled(store.game) : true;
      if (!enabled) return store;

      const { state, sceneId, flagged } = applyChoice(store.game, choice);
      return {
        game: state,
        sceneId,
        flagNonce: store.flagNonce + (flagged ? 1 : 0),
      };
    }
    case "RESTART":
      return init();
    default:
      return store;
  }
}

export function useGame() {
  const [store, dispatch] = useReducer(reducer, undefined, init);
  return { store, dispatch };
}

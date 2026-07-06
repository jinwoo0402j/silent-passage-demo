import type { CSSProperties } from "react";
import { useGame } from "../hooks/useGame";
import { SCENES } from "../game/scenes";
import { warmthColor } from "../game/warmth";
import { StatusBar } from "./StatusBar";
import { SceneImage } from "./SceneImage";
import { SceneBody } from "./SceneBody";
import { ChoiceList } from "./ChoiceList";
import { MemoryFlag } from "./MemoryFlag";
import { Summary } from "./Summary";

/**
 * Game (§6 오케스트레이터).
 *
 * useGame(useReducer) 스토어를 구독하고, 현재 씬을 그린다.
 * --warm 은 현재 memory 로 계산해 .app 에 인라인 세팅 → hero 대사 색이 기억과 함께 식는다.
 */
export function Game() {
  const { store, dispatch } = useGame();
  const { game, sceneId, flagNonce } = store;
  const scene = SCENES[sceneId];

  // memory 연동 온기 색을 커스텀 프로퍼티로. 하위 .hero 클래스가 var(--warm) 을 참조한다.
  const appStyle = { "--warm": warmthColor(game.memory) } as CSSProperties;

  return (
    <div className="app" style={appStyle}>
      <div className="title-eyebrow">윤회 · 무명 — 선택 검증 빌드</div>

      <StatusBar game={game} />

      {scene.terminal ? (
        <Summary game={game} onRestart={() => dispatch({ type: "RESTART" })} />
      ) : (
        // key={sceneId}: 씬 전환마다 리마운트 → fade-in 애니메이션 재생 (원본 innerHTML 교체 재현)
        <div key={sceneId}>
          <SceneImage image={scene.image} />
          <SceneBody blocks={scene.body ? scene.body(game) : []} />
          <ChoiceList
            choices={scene.choices ? scene.choices(game) : []}
            game={game}
            onChoose={(index) => dispatch({ type: "CHOOSE", index })}
          />
        </div>
      )}

      <MemoryFlag nonce={flagNonce} />
    </div>
  );
}

import { useState } from "react";
import type { ReactNode } from "react";
import type { GameState } from "../game/state";
import scene from "../styles/Scene.module.css";
import choice from "../styles/Choice.module.css";
import sum from "../styles/Summary.module.css";

/** 목표 5지선다: [라벨, 마지막 문장]. 원본 goals 배열 그대로. */
const GOALS: ReadonlyArray<readonly [string, string]> = [
  ["코드를 빠르게 얻는 것", "임무는 진행됐다. 그 과정에서 무엇이 남았는지는 별개의 문제다."],
  ["자원을 많이 확보하는 것", "다음 출격은 수월할 것이다. 세계는 그만큼 더 비었다."],
  ["히로인을 덜 망가뜨리는 것", "당신은 느리게 갔다. 하지만 그녀는 조금 더 그녀로 남았다."],
  ["관리자를 설득하는 것", "말이 통하는 길은 좁았다. 그 길을 열어둔 건 그녀의 신뢰였다."],
  ["그냥 가장 효율적인 선택을 하는 것", "가장 빠른 길은 언제나 있었다. 문제는, 그 길을 누가 걸었느냐다."],
];

/**
 * Summary (§6) — 숫자 그리드보다 히로인 대사를 먼저.
 * 목표 질문 5지선다 클릭 → 마지막 문장 출력 → 다시하기.
 */
export function Summary({ game, onRestart }: { game: GameState; onRestart: () => void }) {
  const s = game;
  const [line, setLine] = useState<string | null>(null);
  const picked = line !== null;

  // 결과 화면: 숫자보다 히로인의 상태를 먼저 (원본 renderSummary 그대로)
  let voice: string;
  if (s.heroineDeaths > 0 && s.cheapPrints > 0) voice = "“아빠… 저, 어제도 여기 있었나요?”";
  else if (s.memory >= 70) voice = "“오늘 일은 다 기억할게요. 제가 고른 거니까.”";
  else if (s.memory >= 40) voice = "“조금 흐릿해요. 그래도 아빠 옆이면 괜찮아요.”";
  else voice = "“…아빠, 맞죠? 그거면 됐어요.”";

  const cells: { k: string; v: ReactNode; warn?: boolean }[] = [
    { k: "획득 코드", v: `${s.code} / ${s.maxCode}` },
    { k: "남은 자원", v: s.resource },
    { k: "히로인 기억", v: s.memory, warn: s.memory < 40 },
    { k: "히로인 손상", v: s.damage, warn: s.damage >= 70 },
    { k: "드론 신뢰", v: s.trust },
    { k: "사망 횟수", v: s.heroineDeaths, warn: s.heroineDeaths > 0 },
    { k: "무료 출력", v: s.cheapPrints, warn: s.cheapPrints > 0 },
    { k: "경과 일수", v: s.day },
  ];

  return (
    <>
      <div className={`${scene.sceneImg} fade-in`}>
        <span>[ 쉘터. 하루가 정산된다. 소녀는 창밖의 물을 본다. ]</span>
      </div>
      <div className={`${scene.sceneBody} fade-in`}>
        <p className={scene.hero}>
          <span className={scene.who}>소녀</span>
          {voice}
        </p>
        <p className={scene.log}>1일차 정산</p>
      </div>

      <div className={sum.summaryGrid}>
        {cells.map((c, i) => (
          <div key={i} className={sum.cell}>
            <div className={sum.k}>{c.k}</div>
            <div className={`${sum.v} ${c.warn ? sum.warn : ""}`}>{c.v}</div>
          </div>
        ))}
      </div>

      <div className={scene.sceneBody}>
        <p className={sum.q}>당신은 무엇을 목표로 삼았습니까?</p>
        <div className={choice.choices}>
          {GOALS.map(([label, goalLine], i) => (
            <button
              key={i}
              type="button"
              className={choice.choice}
              disabled={picked}
              onClick={() => setLine(goalLine)}
            >
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {line !== null && (
        <div className={`${scene.sceneBody} fade-in`} style={{ marginTop: "6px" }}>
          <p className={scene.narr} style={{ borderTop: "1px dashed var(--line)", paddingTop: "12px" }}>
            {line}
          </p>
          <button type="button" className={choice.choice} style={{ marginTop: "12px" }} onClick={onRestart}>
            <span>처음부터 다시</span>
            <span className={choice.preview}>다른 목표로 다시 걸어본다</span>
          </button>
        </div>
      )}
    </>
  );
}

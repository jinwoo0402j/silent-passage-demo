import type { GameState } from "../game/state";
import type { Choice } from "../game/scenes";
import s from "../styles/Choice.module.css";

/**
 * ChoiceList (§6) — 버튼 = label + 짧은 preview.
 *   - show=false 면 미출력, enabled=false 면 disabled
 *   - grave 면 hover 시 붉은 강조
 *   - ★ 수치표 금지 (§7-4): preview 는 자연어 한 줄
 *
 * onChoose 로 넘기는 인덱스는 **원본 choices 배열의 인덱스**다(원본 data-i 와 동일).
 * show 로 걸러지더라도 인덱스는 보존되어 reducer 와 일치한다.
 */
export function ChoiceList({
  choices,
  game,
  onChoose,
}: {
  choices: Choice[];
  game: GameState;
  onChoose: (index: number) => void;
}) {
  return (
    <div className={s.choices}>
      {choices.map((c, i) => {
        const shown = c.show ? c.show(game) : true;
        if (!shown) return null;
        const enabled = c.enabled ? c.enabled(game) : true;
        return (
          <button
            key={i}
            type="button"
            className={`${s.choice} ${c.grave ? s.grave : ""}`}
            disabled={!enabled}
            onClick={() => onChoose(i)}
          >
            <span>{c.label}</span>
            {c.preview ? <span className={s.preview}>{c.preview}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

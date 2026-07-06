import type { GameState } from "../game/state";
import s from "../styles/StatusBar.module.css";

/**
 * StatusBar (§6) — DAY/폭풍 한계, 브랜치·구역, 미터 3종(기억·손상·신뢰) + 칩 2종(자원·코드).
 *
 * ★ moralBurden·painFlag·heroineDeaths·cheapPrints 는 여기 절대 노출 금지 (§7-1).
 */
export function StatusBar({ game }: { game: GameState }) {
  const remain = game.maxDay - game.day + 1;

  return (
    <div className={s.status}>
      <div className={s.statusTop}>
        <span className={s.day}>
          DAY <b>{game.day}</b> / 폭풍 한계까지 <b>{Math.max(0, remain)}</b>일
        </span>
        <span className={s.loc}>
          {game.currentBranch}
          <span className={s.zone}>{game.currentZone}</span>
        </span>
      </div>
      <div className={s.meters}>
        <Meter label="기억" value={game.memory} kind="mem" />
        <Meter label="손상" value={game.damage} kind="dmg" />
        <Meter label="신뢰" value={game.trust} kind="trust" />
      </div>
      <div className={s.chips}>
        <span className={s.chip}>
          자원 <b>{game.resource}</b>
        </span>
        <span className={s.chip}>
          코드{" "}
          <b>
            {game.code} / {game.maxCode}
          </b>
        </span>
      </div>
    </div>
  );
}

function Meter({ label, value, kind }: { label: string; value: number; kind: "mem" | "dmg" | "trust" }) {
  return (
    <div className={s.meter}>
      <div className={s.lab}>
        <span>{label}</span>
        <span className={s.val}>{value}</span>
      </div>
      <div className={`${s.bar} ${s[kind]}`}>
        <i style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

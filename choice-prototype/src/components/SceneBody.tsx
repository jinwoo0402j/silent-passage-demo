import { Fragment } from "react";
import type { Block } from "../game/scenes";
import s from "../styles/Scene.module.css";

/**
 * SceneBody (§6) — 블록 타입별 렌더.
 *   - hero: memory 연동 온기 색(.hero 가 var(--warm) 사용) + who 라벨
 *   - sys : ◦ 프리픽스(::before)
 *   - log : 개행 \n → <br>
 *   - narr: 본문
 */
export function SceneBody({ blocks }: { blocks: Block[] }) {
  return (
    <div className={`${s.sceneBody} fade-in`}>
      {blocks.map((b, i) => {
        if (b.t === "hero") {
          return (
            <p key={i} className={s.hero}>
              <span className={s.who}>{b.who}</span>
              {b.text}
            </p>
          );
        }
        if (b.t === "log") {
          return (
            <p key={i} className={s.log}>
              {renderMultiline(b.text)}
            </p>
          );
        }
        return (
          <p key={i} className={b.t === "sys" ? s.sys : s.narr}>
            {b.text}
          </p>
        );
      })}
    </div>
  );
}

/** "a\nb" → a<br/>b */
function renderMultiline(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line}
    </Fragment>
  ));
}

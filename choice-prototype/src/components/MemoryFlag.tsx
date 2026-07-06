import { useEffect, useState } from "react";
import s from "../styles/Flag.module.css";

/**
 * MemoryFlag (§6) — flag:true 선택 시 "이 선택은 기억되었다" 토스트 1.5초.
 *
 * nonce 가 증가할 때마다(= flagged 선택이 눌릴 때마다) 토스트를 띄운다.
 * PROJECT NAMELESS 의 기억 플래그 훅 포인트 — 지금은 시각 연출만.
 */
export function MemoryFlag({ nonce }: { nonce: number }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (nonce <= 0) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 1500);
    return () => clearTimeout(t);
  }, [nonce]);

  return <div className={`${s.flag} ${show ? s.show : ""}`}>이 선택은 기억되었다</div>;
}

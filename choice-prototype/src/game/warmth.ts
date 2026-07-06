import { clampStat } from "./state";

/**
 * warmthColor — memory 연동 히로인 대사 색 (§6, warmth.ts).
 *
 * memory 0   → 차가운 회색  rgb(122,132,138)
 * memory 100 → 따뜻한 살색  rgb(214,182,160)
 * 사이는 선형 보간.
 *
 * 기억이 흐려질수록 히로인 목소리 톤이 식는 의도적 장치.
 * ★ 삭제·단순화 금지. 원본 로직 그대로 유지.
 */
export function warmthColor(mem: number): string {
  const t = clampStat(mem) / 100;
  const cold = [122, 132, 138];
  const warm = [214, 182, 160];
  const mix = (i: number) => Math.round(cold[i] + (warm[i] - cold[i]) * t);
  return `rgb(${mix(0)},${mix(1)},${mix(2)})`;
}

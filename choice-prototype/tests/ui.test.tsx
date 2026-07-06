import { describe, it, expect } from "vitest";
import { StrictMode } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { Game } from "../src/components/Game";

/* ------------------------------------------------------------------ */
/* DOM 레벨 인수 조건 (§9.1 렌더 / §9.5 비노출 / §9.7 요약).            */
/* 모든 렌더를 StrictMode 로 감싸 이중 발화 안전성도 함께 검증한다.      */
/* ------------------------------------------------------------------ */

function renderGame() {
  return render(
    <StrictMode>
      <Game />
    </StrictMode>,
  );
}

/** 현재 화면에서 label 을 포함하는 버튼을 클릭 (label 은 원본 그대로). */
function clickChoice(label: string) {
  const buttons = screen.getAllByRole("button");
  const target = buttons.find((b) => (b.textContent ?? "").includes(label));
  if (!target) throw new Error(`"${label}" 를 포함하는 버튼을 찾지 못함`);
  fireEvent.click(target);
}

const FORBIDDEN = ["moralBurden", "도덕", "부담"];
function expectNoHiddenStat() {
  const text = document.body.textContent ?? "";
  for (const token of FORBIDDEN) {
    expect(text.includes(token)).toBe(false);
  }
}

describe("§9.1 초기 렌더", () => {
  it("intro 이미지 · 버튼 2개(수락/침묵) · 미터 75/10/60 · 코드 0/1", () => {
    renderGame();
    expect(screen.getByText(/어두운 브리핑룸/)).toBeInTheDocument();

    const buttons = screen.getAllByRole("button");
    expect(buttons.some((b) => b.textContent?.includes("임무를 수락한다"))).toBe(true);
    expect(buttons.some((b) => b.textContent?.includes("침묵한다"))).toBe(true);

    expect(screen.getByText("75")).toBeInTheDocument(); // 기억
    expect(screen.getByText("10")).toBeInTheDocument(); // 손상
    expect(screen.getByText("60")).toBeInTheDocument(); // 신뢰
    expect(screen.getByText("0 / 1")).toBeInTheDocument(); // 코드 칩
  });
});

describe("StrictMode 단일 적용 (뷰)", () => {
  it("수락→그래 후 신뢰는 70 (두 번 적용되면 80)", () => {
    renderGame();
    clickChoice("임무를 수락한다");
    clickChoice("그래. 내가 같이 갈게.");
    expect(screen.getByText("70")).toBeInTheDocument();
    expect(screen.queryByText("80")).toBeNull();
  });
});

describe("§9.5 moralBurden 비노출", () => {
  it("강행+죽이기+무료출력 루트를 돌아도 금지 문자열이 DOM 에 없다", () => {
    renderGame();
    const route = [
      "임무를 수락한다",
      "그래. 내가 같이 갈게.",
      "발전 지부로 출격한다",
      "폭발 반동으로 강행한다",
      "계속",
      "전력 코어를 뜯어간다",
      "계속",
      "강행한다",
      "죽인다",
      "귀환한다",
      "…출력 장치로 옮긴다",
      "무료 출력",
      "계속",
      "오늘의 기록을 마감한다",
    ];
    expectNoHiddenStat();
    for (const label of route) {
      clickChoice(label);
      expectNoHiddenStat();
    }
    // summary 까지 도달, moral 로그가 보이는 next_day 도 통과했으므로 검증 완료
    expect(screen.getByText(/무엇을 목표로 삼았습니까/)).toBeInTheDocument();
  });
});

describe("§9.7 요약 → 목표 선택 → 다시하기", () => {
  it("목표 클릭 시 마지막 문장 출력, 다시하기로 intro 복귀", () => {
    renderGame();
    // 생존 귀환(코드 없음) 최단 경로로 summary 진입
    const toSummary = [
      "임무를 수락한다",
      "그래. 내가 같이 갈게.",
      "발전 지부로 출격한다",
      "우회한다",
      "계속",
      "그냥 지나간다",
      "계속",
      "귀환한다", // zone3 → return_safe_nocode
      "쉘터로 돌아간다", // next_day
      "오늘의 기록을 마감한다", // summary
    ];
    for (const label of toSummary) clickChoice(label);

    expect(screen.getByText(/무엇을 목표로 삼았습니까/)).toBeInTheDocument();

    // 목표 5지선다 클릭 → 마지막 문장
    clickChoice("코드를 빠르게 얻는 것");
    expect(screen.getByText(/임무는 진행됐다/)).toBeInTheDocument();

    // 다시하기 → intro
    clickChoice("처음부터 다시");
    expect(screen.getByText(/어두운 브리핑룸/)).toBeInTheDocument();
    const buttons = screen.getAllByRole("button");
    expect(buttons.some((b) => b.textContent?.includes("임무를 수락한다"))).toBe(true);
  });
});

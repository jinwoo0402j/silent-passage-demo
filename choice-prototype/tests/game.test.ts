import { describe, it, expect } from "vitest";
import { initialState, commit } from "../src/game/state";
import { SCENES } from "../src/game/scenes";
import { enterScene, applyChoice } from "../src/game/engine";

/* ------------------------------------------------------------------ */
/* 순수 엔진 레벨 인수 조건 (§9). 뷰 없이 state 전이만 검증.              */
/* ------------------------------------------------------------------ */

interface Cursor {
  state: typeof initialState;
  sceneId: string;
  flagged?: boolean;
}

/** 현재 씬에서 label 로 선택지를 찾아 적용. 라벨은 원본 그대로. */
function choose(cur: Cursor, label: string): Cursor {
  const scene = SCENES[cur.sceneId];
  const choices = scene.choices ? scene.choices(cur.state) : [];
  const choice = choices.find((c) => c.label === label);
  if (!choice) {
    throw new Error(`선택지 "${label}" 가 씬 "${cur.sceneId}" 에 없음`);
  }
  const r = applyChoice(cur.state, choice);
  return { state: r.state, sceneId: r.sceneId, flagged: r.flagged };
}

function start(): Cursor {
  const r = enterScene(initialState, "intro");
  return { state: r.state, sceneId: r.sceneId };
}

describe("§9.1 초기 상태", () => {
  it("intro 진입 시 초기 수치와 선택지 2개", () => {
    const g = start();
    expect(g.sceneId).toBe("intro");
    expect(g.state.memory).toBe(75);
    expect(g.state.damage).toBe(10);
    expect(g.state.trust).toBe(60);
    expect(g.state.resource).toBe(3);
    expect(g.state.code).toBe(0);
    expect(g.state.maxCode).toBe(1);

    const labels = SCENES.intro.choices!(g.state).map((c) => c.label);
    expect(labels).toEqual(["임무를 수락한다", "침묵한다"]);
  });
});

describe("§9.2 강행+죽이기 루트", () => {
  it("사망→재출력, 무료 출력 후 memory==35 / moralBurden>=5 / code 1", () => {
    let g = start();
    g = choose(g, "임무를 수락한다"); // meet
    g = choose(g, "“그래. 내가 같이 갈게.”"); // shelter (trust 70)
    g = choose(g, "발전 지부로 출격한다"); // zone1
    g = choose(g, "폭발 반동으로 강행한다"); // zone1_beat_c (dmg 40, mem 70, moral 1)
    g = choose(g, "계속"); // zone2
    g = choose(g, "전력 코어를 뜯어간다"); // zone2_beat_a (moral 3)
    g = choose(g, "계속"); // zone3
    g = choose(g, "강행한다"); // manager (dmg 55)
    g = choose(g, "죽인다"); // manager_kill (dmg 90, mem 60, moral 6, code 1)

    // 귀환 → return_check(auto) → death
    g = choose(g, "귀환한다");
    expect(g.sceneId).toBe("death");
    expect(g.state.damage).toBeGreaterThanOrEqual(70);

    // death → reprint, 재출력 3옵션
    g = choose(g, "…출력 장치로 옮긴다");
    expect(g.sceneId).toBe("reprint");
    expect(SCENES.reprint.choices!(g.state)).toHaveLength(3);

    // 무료 출력
    g = choose(g, "무료 출력");
    expect(g.state.memory).toBe(35);
    expect(g.state.moralBurden).toBeGreaterThanOrEqual(5);
    expect(g.state.code).toBe(1);
    expect(g.sceneId).toBe("reprint_free");

    // next_day 대사 = memory<40 → "죄송해요…", moralBurden>=5 로그 노출
    g = choose(g, "계속");
    expect(g.sceneId).toBe("next_day");
    const blocks = SCENES.next_day.body!(g.state);
    expect(blocks.some((b) => b.text.includes("죄송해요"))).toBe(true);
    expect(blocks.some((b) => b.t === "log")).toBe(true);
  });
});

describe("§9.3 자원 소진 시 재출력 비활성화", () => {
  it("거래한다로 resource 0 (시작 3)", () => {
    const m = enterScene(initialState, "manager");
    const deal = SCENES.manager.choices!(m.state).find((c) => c.label === "거래한다")!;
    // 거래 게이트는 resource>=3
    expect(deal.enabled!(m.state)).toBe(true);
    const after = applyChoice(m.state, deal);
    expect(after.state.resource).toBe(0);
    expect(after.state.code).toBe(1);
  });

  it("resource 0 으로 reprint 도달 시 표준/고급 disabled, 무료 enabled", () => {
    // 정비로 자원 3→0 소진 후 사망 루트로 재출력 진입 (자원 소비 없는 선택만 사용)
    let g = start();
    g = choose(g, "임무를 수락한다"); // meet
    g = choose(g, "“그래. 내가 같이 갈게.”"); // shelter
    g = choose(g, "하루를 정비에 쓴다"); // resource 2
    g = choose(g, "하루를 정비에 쓴다"); // resource 1
    g = choose(g, "하루를 정비에 쓴다"); // resource 0
    expect(g.state.resource).toBe(0);
    g = choose(g, "발전 지부로 출격한다"); // zone1
    g = choose(g, "폭발 반동으로 강행한다"); // zone1_beat_c (dmg 30)
    g = choose(g, "계속"); // zone2
    g = choose(g, "그냥 지나간다"); // zone2_beat_c (자원 변화 없음)
    g = choose(g, "계속"); // zone3
    g = choose(g, "강행한다"); // manager (dmg 45)
    g = choose(g, "죽인다"); // manager_kill (dmg 80)
    g = choose(g, "귀환한다"); // return_check → death
    expect(g.sceneId).toBe("death");
    g = choose(g, "…출력 장치로 옮긴다"); // reprint
    expect(g.state.resource).toBe(0);

    const rc = SCENES.reprint.choices!(g.state);
    const free = rc.find((c) => c.label === "무료 출력")!;
    const std = rc.find((c) => c.label === "표준 출력")!;
    const high = rc.find((c) => c.label === "고급 출력")!;
    expect(free.enabled ? free.enabled(g.state) : true).toBe(true);
    expect(std.enabled!(g.state)).toBe(false); // resource>=2
    expect(high.enabled!(g.state)).toBe(false); // resource>=5
  });
});

describe("§9.4 설득 성공 루트", () => {
  it("trust>=65 && moralBurden<=2 → manager_persuade_ok, code 1", () => {
    let g = start();
    g = choose(g, "임무를 수락한다"); // meet
    g = choose(g, "“그래. 내가 같이 갈게.”"); // shelter (trust 70)
    g = choose(g, "발전 지부로 출격한다"); // zone1
    g = choose(g, "우회한다"); // zone1_beat_a (moral 0)
    g = choose(g, "계속"); // zone2
    g = choose(g, "그냥 지나간다"); // zone2_beat_c (trust 75, moral 0)
    g = choose(g, "계속"); // zone3
    g = choose(g, "히로인에게 묻는다"); // zone3_ask (trust 80)
    g = choose(g, "강행한다"); // manager

    expect(g.sceneId).toBe("manager");
    expect(g.state.trust).toBeGreaterThanOrEqual(65);
    expect(g.state.moralBurden).toBeLessThanOrEqual(2);

    g = choose(g, "설득한다");
    expect(g.sceneId).toBe("manager_persuade_ok");
    expect(g.state.code).toBe(1);
  });

  it("게이트 실패 시 manager_persuade_fail", () => {
    // 신뢰가 낮은 채로 관리자 진입
    const low = commit({ ...initialState, trust: 40, moralBurden: 0 });
    const persuade = SCENES.manager.choices!(low).find((c) => c.label === "설득한다")!;
    const r = applyChoice(low, persuade);
    expect(r.sceneId).toBe("manager_persuade_fail");
  });
});

describe("§9.6 clamp 불변식", () => {
  it("memory/trust 는 0 미만으로 표시되지 않는다 (무료 출력 하한)", () => {
    const low = commit({ ...initialState, memory: 10, trust: 3, damage: 95, resource: 0 });
    const free = SCENES.reprint.choices!(low).find((c) => c.label === "무료 출력")!;
    const r = applyChoice(low, free); // memory 10-25, trust 3-10
    expect(r.state.memory).toBeGreaterThanOrEqual(0);
    expect(r.state.memory).toBe(0);
    expect(r.state.trust).toBeGreaterThanOrEqual(0);
    expect(r.state.resource).toBeGreaterThanOrEqual(0);
  });

  it("damage 는 100 초과로 표시되지 않는다 (죽인다 상한)", () => {
    const hi = commit({ ...initialState, damage: 90 });
    const kill = SCENES.manager.choices!(hi).find((c) => c.label === "죽인다")!;
    const r = applyChoice(hi, kill); // damage 90+35=125 → 100
    expect(r.state.damage).toBe(100);
  });

  it("resource 는 음수로 내려가지 않는다", () => {
    const s = commit({ ...initialState, resource: -5 });
    expect(s.resource).toBe(0);
  });
});

describe("StrictMode 이중 발화 안전성 (순수성)", () => {
  it("같은 입력으로 applyChoice 를 두 번 호출해도 동일 결과, 입력 불변", () => {
    const g = enterScene(initialState, "manager");
    const kill = SCENES.manager.choices!(g.state).find((c) => c.label === "죽인다")!;
    const snapshot = structuredClone(g.state);

    const r1 = applyChoice(g.state, kill);
    const r2 = applyChoice(g.state, kill);

    expect(g.state).toEqual(snapshot); // 입력을 변이하지 않음
    expect(r1.state).toEqual(r2.state); // 순수: 동일 결과
  });

  it("onEnter 는 씬 진입마다 한 번만 적용된다 (두 번 진입해도 code+1 은 1회)", () => {
    const s0 = commit({ ...initialState, trust: 80 });
    const e1 = enterScene(s0, "manager_persuade_ok");
    const e2 = enterScene(s0, "manager_persuade_ok");
    expect(e1.state).toEqual(e2.state);
    expect(e1.state.code).toBe(1); // 0+1, 두 번이 아니라 한 번
    expect(e1.state.trust).toBe(85); // 80+5
  });

  it("auto 씬(return_check)은 damage 기준으로 death/return_safe 로 해소된다", () => {
    const dead = enterScene(commit({ ...initialState, damage: 90 }), "return_check");
    expect(dead.sceneId).toBe("death");
    const safe = enterScene(commit({ ...initialState, damage: 30 }), "return_check");
    expect(safe.sceneId).toBe("return_safe");
  });
});

# 윤회 : 무명 — 선택 검증 프로토 (React/TS 이관)

단일 `index.html` 프로토타입(텍스트 선택 검증 빌드)을 **동작 100% 보존**한 채 React + TypeScript 구조로 이관한 것. 새 기능·새 씬·밸런스 변경 없음. 원본은 [`prototype/index.html`](prototype/index.html)에 참조용으로 보존.

## 실행

```bash
npm install
npm run dev      # 개발 서버 (http://localhost:5319)
npm run build    # tsc -b + vite build
npx vitest run   # 인수 조건 테스트 (§9)
```

## 구조

```
src/
  game/
    balance.ts   # §8 튜너블 상수 (시작값·임계값) + §7 하드 계약 값(이름만, 변경 금지)
    state.ts     # GameState 타입, initialState, clampStat/commit (불변식)
    scenes.ts    # SceneId·Scene·Choice·Block 타입 + SCENES 데이터
    engine.ts    # 순수 함수: enterScene / applyChoice (+ auto 해소)
    warmth.ts    # memory → 히로인 대사 온기 색 (선형 보간)
  components/     # Game·StatusBar·SceneImage·SceneBody·ChoiceList·MemoryFlag·Summary
  hooks/
    useGame.ts   # useReducer 스토어 (CHOOSE / RESTART)
  styles/        # global.css(토큰·리셋·페이드) + 컴포넌트별 CSS Module
prototype/
  index.html     # 원본 (source of truth)
tests/
  game.test.ts   # 순수 엔진 인수 조건
  ui.test.tsx    # DOM 레벨 인수 조건 (StrictMode 하)
```

## 핵심 리팩터 — `bodyFn` 이중 역할 분리

원본 렌더용 `bodyFn(state)`는 블록을 반환하면서 **동시에 state를 변이**했다. React 렌더는 순수해야 하므로(그리고 StrictMode 이중 발화 시 수치가 두 번 적용되므로) 두 역할을 분리했다:

- 수치 변이 → `onEnter(s) => GameState` (씬 진입 시 1회, 순수)
- 블록 반환 → `body(s) => Block[]` (순수, state 변이 금지)
- `apply`도 mutate 대신 새 state 반환

`onEnter`/`apply`/`commit`이 모두 순수 → 동일 입력 재호출에도 결과가 같아 StrictMode 안전.

## 절대 바꾸지 말 것 (하드 계약 §7)

1. `moralBurden`은 어떤 뷰에도 렌더되지 않는다 (상태창·버튼·요약·툴팁 어디에도).
2. 설득 게이트 = `trust >= 65 && moralBurden <= 2` (값·연산 고정, 피드백은 대사로만).
3. 재출력은 **사망 시에만** (`damage >= 70` → `return_check` auto → `death`). 생존 귀환은 `return_safe` → `next_day`.
4. 선택지 버튼에 수치 노출 금지 — 예고는 자연어 한 줄.
5. clamp(0..100) / `resource >= 0` 불변식 유지.
6. 씬 id·문구·수치는 원본 그대로.

밸런싱 대상(선택 델타, next_day 임계값 70/40, moralBurden 로그 임계값 5, 시작값)은 `balance.ts` 또는 `scenes.ts`에서 데이터만 고쳐 조정.

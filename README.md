# 윤회 : 무명 — 관제 잔상 (SIGNAL RESIDUE)

CCTV 관제 렌즈로 재해석한 윤회 프로토타입. 관리자는 원격 피드로 딸(TYPE-07A)을
지켜보며, 시간대(아침/낮/저녁/밤)에 따라 움직이는 NPC 와 장소를 오간다.
장소에 들어가면 그 시간대에 거기 있는 NPC 와 장소 자체의 행동이 뜨고,
행동은 장면(대사 + 선택지 → 효과) 또는 사이드스크롤 전투로 이어진다.
이동과 상호작용은 각각 시간 1슬롯을 소모하고, HP·정신력이 0 이 되면 게임 오버(R 재시작).

순수 시뮬 코어(`signal-residue.js`) + 관제 UI(`index.html`/`signal-residue.css`) +
데이터(`world/locations.json`) + 월드 에디터(`world-editor.html`)로 구성된 정적 웹 프로토타입.

## 실행

빌드 과정 없음. 정적 서버로 `index.html`을 열면 된다.

```powershell
python -m http.server 8734 --bind 127.0.0.1
```

```text
http://localhost:8734/index.html          # 게임
http://localhost:8734/world-editor.html     # 월드 에디터
```

## 월드 데이터 — `world/locations.json`

게임의 장소/NPC/스케줄/행동은 전부 `world/locations.json`에서 읽는다.
로드 순서: **① localStorage 미리보기 오버라이드 → ② world/locations.json fetch → ③ JS 내장 폴백**.
오버라이드가 활성일 때는 상단 피드에 `WORLD: OVERRIDE` 태그가 뜬다.
`index.html?world=default`로 열면 오버라이드/파일을 무시하고 내장 기본 월드로 시작한다(탈출구).

- 방: `{ id, x, y, name, code, desc, actions[] }` — 그리드 좌표, 인접(상하좌우)으로만 이동
- NPC: `{ id, name, desc, schedule, actions[] }` — `schedule["0".."3"]` = 시간대별 위치(roomId 또는 null=부재)
- 행동: `type: "scene"` (lines + choices → effects `{hp,mind,parts,power,clue}`) 또는
  `type: "combat"` (`win: { effects, result }` — 제압 시 지급). NPC 행동은 `sceneBySlot`으로
  시간대별 전용 장면을 가질 수 있다.

## 월드 에디터

`world-editor.html`을 열어 장소 배치(그리드 클릭/드래그), NPC 스케줄, 장면/선택지/효과를
편집한다. 흐름:

1. 에디터가 `world/locations.json`을 자동 로드 (편집 중 초안은 localStorage 에 자동 저장)
2. **검증** 패널에서 오류/경고 확인 (끊긴 스케줄 참조, 고립 방, 빈 장면 등)
3. **미리보기 저장** → 게임 탭이 오버라이드를 즉시 반영 (`WORLD: OVERRIDE` 표시)
4. **JSON Export** → 받은 `locations.json`을 `world/`에 덮어쓰고 커밋하면 배포에 반영

## 테스트

```powershell
npm test
# = node scripts/validate-signal-residue.mjs && node scripts/validate-world-editor.mjs
```

- `validate-signal-residue.mjs`: 월드 정규화, 시간/스케줄/장면/전투 트리거/게임오버, 전투 물리,
  내장 월드 ↔ `world/locations.json` 동일성
- `validate-world-editor.mjs`: 에디터 순수 코어(정규화/검증 규칙/삭제 영향 분석/직렬화)

## 배포

`.github/workflows/deploy-pages.yml`이 `main` 푸시 시 저장소 루트(`.`)를 GitHub Pages 로
그대로 배포한다(`world/`·에디터 포함). 진입점은 `index.html`. (`vercel.json`으로 Vercel 정적 배포도 가능.)

## 핵심 파일

- [index.html](index.html): 관제 화면 셸 (딸 상태판 · 장소 그리드 · 장면 패널 · 전투 오버레이)
- [signal-residue.css](signal-residue.css): 관제 렌즈 스타일
- [signal-residue.js](signal-residue.js): 순수 시뮬 코어 — `globalThis.SignalResidue`로 API 노출
- [world/locations.json](world/locations.json): 월드 데이터 (방/NPC/스케줄/장면)
- [world-editor.html](world-editor.html) / [world-editor.js](world-editor.js) / [world-editor.css](world-editor.css): 월드 에디터
- [assets/ui/signal-residue/](assets/ui/signal-residue/): 딸 상태 초상화 4종 + 도시 배경
- [scripts/](scripts/): 검증 스크립트 2종

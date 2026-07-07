# 윤회 : 무명 — 관제 잔상 (SIGNAL RESIDUE)

CCTV 관제 렌즈로 재해석한 윤회 원정 프로토타입. 관리자는 원격 피드로 딸(TYPE-07A)의
원정을 지켜보며, 방마다 한 번의 선택(신중 / 밀어붙이기 / 착취)으로 신체·정신·오른팔의
잔상을 관리한다. 순수 시뮬 코어(`signal-residue.js`)와 관제 UI(`index.html` + `signal-residue.css`)로
구성된 정적 웹 프로토타입이다.

## 실행

빌드 과정 없음. 정적 서버로 `index.html`을 열면 된다.

```powershell
python -m http.server 8734 --bind 127.0.0.1
```

```text
http://localhost:8734/index.html
```

## 테스트

시뮬 코어의 순수 로직(구조/인접, 초상화·오른팔 판정, 선택지 확률 등)을 검증한다.

```powershell
node scripts/validate-signal-residue.mjs
# 또는
npm test
```

## 배포

`.github/workflows/deploy-pages.yml`이 `main` 푸시 시 저장소 루트(`.`)를 GitHub Pages로
그대로 배포한다. 진입점은 `index.html`. (`vercel.json`으로 Vercel 정적 배포도 가능.)

## 핵심 파일

- [index.html](index.html): 관제 화면 셸 (딸 상태판 · 원정 그리드 · 사이드 전투 오버레이)
- [signal-residue.css](signal-residue.css): 관제 렌즈 스타일
- [signal-residue.js](signal-residue.js): 순수 시뮬 코어 — `globalThis.SignalResidue`로 API 노출
- [assets/ui/signal-residue/](assets/ui/signal-residue/): 딸 상태 초상화 4종 + 도시 배경
- [scripts/validate-signal-residue.mjs](scripts/validate-signal-residue.mjs): 코어 검증 스크립트

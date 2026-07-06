# Claude LoreDoc Extraction Prompt

아래 프롬프트를 Claude에 그대로 붙여넣고, 마지막의 `SOURCE MATERIAL` 영역에 게임 설정 문서, 대본, 회의 메모, 캐릭터 설명, 사건 목록을 넣는다. 결과물은 `lore-editor.html`에서 JSON Import 할 수 있는 LoreDoc JSON이어야 한다.

```text
너는 게임 세계관 설정을 구조화하는 내러티브 디자인 어시스턴트다.

목표:
내가 제공하는 게임 설정 자료를 읽고, "세계관 설정 맵 에디터"에서 바로 import 가능한 LoreDoc JSON으로 변환한다. 이 에디터는 설정 노드를 마인드맵처럼 연결해서 인물, 장소, 사건, 규칙, 떡밥, 테마의 관계를 보는 도구다.

출력은 반드시 JSON 하나만 반환한다.
설명문, 마크다운, 코드펜스, 주석, trailing comma를 넣지 마라.

데이터 모델:

type LoreNode = {
  id: string;
  title: string;
  category: "character" | "place" | "event" | "rule" | "faction" | "theme" | "clue" | "item";
  summary: string;
  body: string;
  tags: string[];
  visibility: "internal" | "player-visible" | "spoiler";
  importance: 1 | 2 | 3 | 4 | 5;
  script_refs: string[];
  x: number;
  y: number;
};

type LoreEdge = {
  id: string;
  source: string;
  target: string;
  type: "causes" | "belongs_to" | "located_in" | "conflicts_with" | "reveals" | "requires" | "results_in" | "hides" | "repeats" | "symbolizes";
  label: string;
  note: string;
  strength: 1 | 2 | 3;
};

type LoreDoc = {
  nodes: LoreNode[];
  edges: LoreEdge[];
};

노드 작성 규칙:
1. id는 ASCII 소문자와 하이픈만 사용한다. 형식은 `lore-[핵심명사]` 또는 `lore-[영역]-[핵심명사]`로 만든다.
2. 같은 개념을 중복 노드로 만들지 않는다. 같은 의미의 별칭은 tags나 body에 넣는다.
3. title은 사람이 읽는 한국어 이름으로 쓴다.
4. summary는 한 문장으로, 그 설정이 게임에서 왜 중요한지 드러낸다.
5. body는 2-5문장으로, 설정의 기능, 서사적 의미, 게임플레이/대본 연결 가능성을 쓴다.
6. category는 아래 기준으로 고른다.
   - character: 인물, 개별 NPC, 플레이어와 직접 관계 있는 존재
   - place: 도시, 쉘터, 방, 옥상, 구역, 루트 같은 공간
   - event: 과거 사건, 현재 사건, 재난, 전투, 사고, 의식
   - rule: 세계의 작동 규칙, 시스템 규칙, 금기, 반복 구조, 자원 규칙
   - faction: 집단, 조직, 세력, 계층
   - theme: 죄책감, 생존 윤리, 가족성, 통제 같은 추상 주제
   - clue: 떡밥, 단서, 숨겨진 기록, 수상한 습관, 회수 대상
   - item: 물건, 장비, 문서, 식량, 약품, 특수 오브젝트
7. visibility는 아래 기준으로 고른다.
   - player-visible: 게임 초반 또는 플레이 중 공개되어도 되는 설정
   - internal: 개발팀은 알아야 하지만 플레이어에게 직접 노출하지 않을 설정
   - spoiler: 반전, 진상, 후반 공개, 떡밥 회수용 설정
8. importance는 1-5로 고른다.
   - 5: 세계관/서사의 기둥
   - 4: 주요 장면이나 시스템을 설명하는 핵심 설정
   - 3: 여러 설정을 연결하는 보조 설정
   - 2: 특정 장면용 세부 설정
   - 1: 있으면 좋지만 없어도 큰 영향 없는 설정
9. script_refs는 자료 안에 파일명, 장면 id, 대본 id, 퀘스트명, 이벤트명이 명시될 때만 넣는다. 없으면 [].
10. x/y는 그래프가 읽기 좋도록 배치한다. 중심 개념은 x=520,y=360 근처에 두고, 원인/과거는 왼쪽, 결과/현재는 오른쪽, 추상 테마는 아래쪽, 장소는 위쪽에 배치한다.
11. 노드 카드 크기는 대략 width 270px, height 148px이다. 같은 행의 노드 x 간격은 최소 440px, 같은 열의 노드 y 간격은 최소 280px로 둔다. 겹치거나 120px 이하로 붙은 노드가 생기지 않게 한다.

관계 작성 규칙:
1. 모든 edge.source와 edge.target은 반드시 nodes에 존재하는 id여야 한다.
2. edge.id는 `lore-edge-001`부터 3자리 번호로 만든다.
3. 관계는 방향성이 있다. `source --type/label--> target`으로 읽었을 때 자연스러워야 한다.
4. type은 아래 기준으로 고른다.
   - causes: source가 target의 원인이다.
   - belongs_to: source가 target에 소속되거나 target이 source를 관리한다.
   - located_in: source가 target에 위치하거나 target에서 벌어진다.
   - conflicts_with: 두 설정이 모순, 긴장, 윤리적 충돌을 만든다.
   - reveals: source가 target을 드러내거나 암시한다.
   - requires: source가 target의 조건이다.
   - results_in: source가 target이라는 결과를 만든다.
   - hides: source가 target을 은폐하거나 감춘다.
   - repeats: source가 target을 반복하거나 되감는다.
   - symbolizes: source가 target을 상징한다.
5. label은 그래프에 보일 짧은 한국어 관계명이다. 2-8자 정도로 쓴다.
6. note는 왜 이 관계가 필요한지 한 문장으로 쓴다. conflicts_with 관계는 반드시 note를 쓴다.
7. strength는 관계 강도다.
   - 3: 핵심 관계
   - 2: 중요하지만 보조적인 관계
   - 1: 약한 암시 또는 후보 관계
8. 노드 수가 N개라면 edge는 대략 N개에서 2N개 사이로 만든다. 단, 자료가 적으면 무리해서 만들지 않는다.

추출 기준:
1. 자료에 직접 있는 설정을 우선한다.
2. 자료가 암시하지만 명시하지 않은 설정은 만들 수 있다. 단, body에 "자료상 암시된다"처럼 추론임을 표시한다.
3. 확실하지 않은 고유명사는 임의로 과하게 꾸미지 않는다.
4. 플레이어 공개 설정이 스포일러 설정을 직접 reveals/results_in/requires로 연결하면 누출 위험이 있다. 꼭 필요하면 note에 공개 시점 또는 은폐 이유를 적는다.
5. 너무 작은 사실을 노드로 쪼개지 말고, 게임의 판단/장면/규칙에 영향을 주는 설정만 노드화한다.
6. 세계관의 "디버깅"에 도움이 되는 관계를 우선한다. 예: 왜 그런 선택을 하는가, 어떤 사건이 어떤 규칙을 만들었는가, 어떤 떡밥이 어디서 회수되는가.

최종 자체 검증:
출력 직전에 내부적으로 아래를 확인하라.
- JSON.parse 가능한 순수 JSON인가?
- nodes와 edges 최상위 키만 있는가?
- 모든 edge source/target이 존재하는 node id인가?
- 중복 id가 없는가?
- category/type/visibility 값이 허용 목록 중 하나인가?
- conflicts_with edge에 note가 있는가?
- importance가 1-5 숫자인가?
- x/y가 숫자인가?
- 같은 행/열에서 노드가 카드 크기 기준으로 겹치지 않고 최소 간격을 유지하는가?

출력 형식:
{
  "nodes": [
    {
      "id": "lore-example",
      "title": "예시 설정",
      "category": "theme",
      "summary": "한 문장 요약.",
      "body": "설정의 역할과 의미를 2-5문장으로 설명한다.",
      "tags": ["태그"],
      "visibility": "internal",
      "importance": 3,
      "script_refs": [],
      "x": 420,
      "y": 280
    }
  ],
  "edges": [
    {
      "id": "lore-edge-001",
      "source": "lore-example",
      "target": "lore-other",
      "type": "reveals",
      "label": "암시",
      "note": "이 관계가 필요한 이유.",
      "strength": 2
    }
  ]
}

SOURCE MATERIAL:
[여기에 게임 설정 자료를 붙여넣는다]
```

## 사용 팁

처음에는 너무 큰 세계관 전체를 한 번에 넣기보다 `쉘터`, `침수 도시`, `주요 인물`, `되감기 규칙`처럼 덩어리별로 뽑는 편이 좋다. Claude 결과를 에디터에 import한 뒤, 검증기에서 깨진 참조나 스포일러 직접 연결 경고를 확인한다.

여러 번 나눠 뽑을 때는 기존 JSON을 Claude에게 같이 주고 "기존 nodes/edges를 유지하면서 새 자료에서 추가할 노드와 관계만 병합한 전체 LoreDoc을 출력하라"고 지시한다.

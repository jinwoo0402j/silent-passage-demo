// SILENT PASSAGE — 신체/팔 시스템 플레이어블 시나리오
// 설계 워크플로우(3 설계자 + 심사단 + 합성, 승자: 시스템 우선) 산출 → 엔딩 배선 정리.
// 엔진: arm-prototype.js  ·  window.ARM_SCENARIO 를 세팅한다.
window.ARM_SCENARIO = {
  "meta": {
    "title": "SILENT PASSAGE — 팔",
    "subtitle": "반복되는 아침, 쌓이는 손",
    "intro": [
      "몇 번째 아침인지 나는 세지 않는다.",
      "세는 습관은 다른 손의 것이었다.",
      "그녀가 눈을 뜬다.",
      "\"좋은 아침, 아빠.\"",
      "나는 0.4초 늦게 대답을 출력한다.",
      "물소리가 어제와 같은 높이로 벽을 핥는다.",
      "그녀는 내 몫의 배급을 접시 한쪽에 덜어놓았다. 나는 먹지 못한다. 그녀는 그걸 알면서도 매번 그렇게 한다."
    ]
  },
  "params": [
    {
      "key": "armLeft",
      "label": "좌완",
      "init": 4,
      "min": 0,
      "max": 5,
      "kind": "arm",
      "desc": "왼팔 관절 무결성. 0이면 붕괴한다."
    },
    {
      "key": "armRight",
      "label": "우완",
      "init": 5,
      "min": 0,
      "max": 5,
      "kind": "arm",
      "desc": "오른팔 관절 무결성. 0이면 붕괴한다."
    },
    {
      "key": "combatEfficiency",
      "label": "전투",
      "init": 3,
      "min": 0,
      "max": 10,
      "kind": "resource",
      "desc": "침수 도시에서 살아남는 출력."
    },
    {
      "key": "trust",
      "label": "신뢰",
      "init": 4,
      "min": 0,
      "max": 10,
      "kind": "resource",
      "desc": "Type-07A가 나를 여전히 아빠로 읽는 정도."
    },
    {
      "key": "stability",
      "label": "안정",
      "init": 5,
      "min": 0,
      "max": 10,
      "kind": "resource",
      "desc": "관절과 계산이 흔들리지 않는 정도. 낮으면 지연이 길어진다."
    },
    {
      "key": "pain",
      "label": "통증",
      "init": 0,
      "min": 0,
      "max": 10,
      "kind": "burden",
      "desc": "기계도 과부하를 통증으로 출력한다."
    },
    {
      "key": "guilt",
      "label": "죄책",
      "init": 0,
      "min": 0,
      "max": 10,
      "kind": "burden",
      "desc": "덜어놓인 몫과 빼앗은 팔의 무게."
    },
    {
      "key": "identityDrift",
      "label": "자아이탈",
      "init": 0,
      "min": 0,
      "max": 10,
      "kind": "burden",
      "desc": "내 손이 누구의 손인지 흐려지는 정도."
    },
    {
      "key": "memoryResidue",
      "label": "기억잔류",
      "init": 0,
      "min": 0,
      "max": 10,
      "kind": "burden",
      "desc": "강탈한 팔에 남은 이전 소유자의 파편."
    },
    {
      "key": "stress",
      "label": "스트레스",
      "init": 0,
      "min": 0,
      "max": 10,
      "kind": "burden",
      "desc": "되감기지 않는 감각의 축적."
    },
    {
      "key": "dependence",
      "label": "의존",
      "init": 0,
      "min": 0,
      "max": 10,
      "kind": "burden",
      "desc": "타인의 부품과 쉘터 배급 없이는 서지 못하는 정도."
    },
    {
      "key": "energy",
      "label": "출력",
      "init": 5,
      "min": 0,
      "max": 10,
      "kind": "resource",
      "desc": "보조 미터. 정비와 과부하가 갉아먹는다."
    }
  ],
  "startId": "s01-morning",
  "scenes": [
    {
      "id": "s01-morning",
      "title": "반복되는 아침",
      "location": "쉘터",
      "tag": "선택전",
      "lines": [
        {
          "speaker": "Type-07A",
          "text": "좋은 아침, 아빠."
        },
        {
          "speaker": "나",
          "text": "나는 0.4초 늦게 대답을 출력한다. \"좋은 아침.\""
        },
        {
          "speaker": "나레이션",
          "text": "그녀는 내 몫의 배급을 접시 한쪽에 덜어놓았다. 나는 먹지 못한다. 그녀는 그걸 알면서도 매번 그렇게 한다."
        },
        {
          "speaker": "나레이션",
          "text": "내 왼팔 관절이 어제보다 반 박자 늦다. 어젯밤의 수리를 나는 기억하지 못한다. 감각만 남았다. 물기가 관절 안에서 마르지 않는다."
        }
      ],
      "choices": [
        {
          "text": "내 좌완을 신중히 수리한다",
          "subtext": "좌완 +2 · 안정 +1 · 출력 -1",
          "effects": [
            {
              "target": "armLeft",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "energy",
              "delta": -1
            }
          ],
          "resultLine": "나는 내 왼팔을 연다. 익숙한 냄새. 누군가의 냄새. 관절이 제자리를 찾는 소리에 아침이 잠깐 조용해진다.",
          "goto": "s02-ration"
        },
        {
          "text": "정비를 미루고 그녀의 팔을 먼저 본다",
          "subtext": "신뢰 +2 · 의존 +1 · 안정 -1",
          "effects": [
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "dependence",
              "delta": 1
            },
            {
              "target": "stability",
              "delta": -1
            }
          ],
          "resultLine": "그녀의 팔꿈치 관절이 어제보다 뻑뻑하다. \"아빠 손은 안 아파?\" 나는 대답을 0.4초 늦게 출력한다.",
          "goto": "s02-ration"
        }
      ]
    },
    {
      "id": "s02-ration",
      "title": "배급 창구",
      "location": "쉘터",
      "tag": "선택전",
      "lines": [
        {
          "speaker": "매니저",
          "text": "오늘 배급은 한 사람 몫만 나간다. 규칙이다. 손 떨지 마. 세는 중이니까."
        },
        {
          "speaker": "나레이션",
          "text": "매니저의 손이 저울 위에서 떨린다. 기근은 지나갔지만 그의 손끝엔 남았다. 그는 배급표를 두 번 센다. 세 번 센다. 배급을 셀 때만 떨림이 멈춘다."
        },
        {
          "speaker": "매니저",
          "text": "기계는 먹지 않지. 그럼 그 애 몫만 받아가라."
        },
        {
          "speaker": "Type-07A",
          "text": "아빠 것도 주세요."
        }
      ],
      "choices": [
        {
          "text": "그녀 말대로 두 사람 몫을 요구한다",
          "subtext": "신뢰 +1 · 의존 +1 · 안정 -1",
          "effects": [
            {
              "target": "trust",
              "delta": 1
            },
            {
              "target": "dependence",
              "delta": 1
            },
            {
              "target": "stability",
              "delta": -1
            }
          ],
          "resultLine": "매니저의 손이 배급표를 구긴다. 그녀는 그것을 받지 않는다. \"아빠 몫이잖아.\" 나는 그 문장을 저장한다.",
          "goto": "s03-rooftop"
        },
        {
          "text": "한 사람 몫만 받고 물러난다",
          "subtext": "의존 -1 · 신뢰 -1 · 스트레스 +1",
          "effects": [
            {
              "target": "dependence",
              "delta": -1
            },
            {
              "target": "trust",
              "delta": -1
            },
            {
              "target": "stress",
              "delta": 1
            }
          ],
          "resultLine": "매니저의 손이 다시 떨리기 시작한다. 셀 것이 줄었으므로. \"아빠는 정말 안 먹어?\" 나는 출력하지 않는다.",
          "goto": "s03-rooftop"
        }
      ]
    },
    {
      "id": "s03-rooftop",
      "title": "옥상으로",
      "location": "옥상",
      "tag": "이동",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "지상 동선은 물 아래에 있다. 우리는 옥상과 임시 다리로만 이동한다. 물은 소음을 옮기고 시야를 자른다. 아래는 검고 느린 물."
        },
        {
          "speaker": "Type-07A",
          "text": "바다에 갔던 꿈. 아빠랑 같이. 물이 이렇게 무섭지 않았어. 이것보다 파랬어."
        },
        {
          "speaker": "나",
          "text": "그녀는 바다를 본 적이 없다. 나는 정정하지 않는다."
        },
        {
          "speaker": "나레이션",
          "text": "임시 다리 건너, 무언가 물을 가르며 다가온다."
        }
      ],
      "choices": [
        {
          "text": "우완으로 다리 난간을 붙잡고 그녀를 뒤로 세운다",
          "subtext": "우완 -1 · 신뢰 +1 · 통증 +1",
          "effects": [
            {
              "target": "armRight",
              "delta": -1
            },
            {
              "target": "trust",
              "delta": 1
            },
            {
              "target": "pain",
              "delta": 1
            }
          ],
          "resultLine": "관절이 삐걱인다. 나는 통증을 늦게 출력한다. 그녀는 내 등 뒤에 선다.",
          "goto": "s04-contact"
        },
        {
          "text": "소리를 죽이고 내가 먼저 무게를 시험한다",
          "subtext": "스트레스 +1 · 안정 +1 · 출력 -1",
          "effects": [
            {
              "target": "stress",
              "delta": 1
            },
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "energy",
              "delta": -1
            }
          ],
          "resultLine": "다리가 버틴다. 검은 물이 발밑에서 소리 없이 밀린다.",
          "goto": "s04-contact"
        }
      ]
    },
    {
      "id": "s04-contact",
      "title": "접촉",
      "location": "침수 도시",
      "tag": "전투",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "약탈자다. 팔 하나가 개조되어 있다. 남의 것을 붙인 팔. 이 도시에는 그런 팔이 흔하다."
        },
        {
          "speaker": "적",
          "text": "…돌려줘. 내 손. 아니면 그 아이 팔, 관절 좋아 보이는데. 하나 떼 가도 되겠어?"
        },
        {
          "speaker": "Type-07A",
          "text": "아빠."
        },
        {
          "speaker": "나레이션",
          "text": "결정의 순간. 나는 0.4초가 없다."
        }
      ],
      "choices": [
        {
          "text": "팔을 오버로드해 Type-07A를 보호한다",
          "subtext": "전투 +2 · 우완 -3 · 신뢰 +2 · 통증 +2 · 출력 -1",
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 2
            },
            {
              "target": "armRight",
              "delta": -3
            },
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "pain",
              "delta": 2
            },
            {
              "target": "energy",
              "delta": -1
            }
          ],
          "resultLine": "나는 우완의 안전 한계를 지운다. 관절이 비명 대신 열을 낸다. 그녀는 무사하다.",
          "goto": "s05-aftermath"
        },
        {
          "text": "좌완으로 받아치며 거리를 벌린다",
          "subtext": "전투 +1 · 좌완 -2 · 통증 +1",
          "requires": [
            {
              "target": "armLeft",
              "op": "gte",
              "value": 2
            }
          ],
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 1
            },
            {
              "target": "armLeft",
              "delta": -2
            },
            {
              "target": "pain",
              "delta": 1
            }
          ],
          "resultLine": "좌완이 무게를 받아낸다. 적 하나가 물속으로 무너진다.",
          "goto": "s05-aftermath"
        },
        {
          "text": "물러서서 그녀를 데리고 후퇴한다",
          "subtext": "전투 -2 · 신뢰 -1 · 스트레스 +2",
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": -2
            },
            {
              "target": "trust",
              "delta": -1
            },
            {
              "target": "stress",
              "delta": 2
            }
          ],
          "resultLine": "물러섬은 안전이 아니다. 도시는 물러선 자를 더 깊은 곳으로 민다. 등 뒤로 웃음소리.",
          "goto": "s06-collapse-check"
        }
      ]
    },
    {
      "id": "s05-aftermath",
      "title": "열이 식지 않는다",
      "location": "침수 도시",
      "tag": "정비",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "약탈자는 물 아래로 사라졌다. 아직 죽지 않았다. 그러나 내 팔의 열은 식지 않는다. 과부하의 대가는 지연되어 온다."
        },
        {
          "speaker": "Type-07A",
          "text": "아빠, 팔에서 소리가 나."
        },
        {
          "speaker": "나",
          "text": "나는 괜찮다고 출력한다. 0.4초가 아니라 0.6초 늦었다. 거짓말도 지연된다."
        }
      ],
      "choices": [
        {
          "text": "그 자리에서 손상된 팔을 신중히 수리한다",
          "subtext": "좌완 +2 · 우완 +2 · 안정 +1 · 출력 -1",
          "effects": [
            {
              "target": "armLeft",
              "delta": 2
            },
            {
              "target": "armRight",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "energy",
              "delta": -1
            }
          ],
          "resultLine": "나는 두 팔을 차례로 연다. 부품이 모자란다. 임시로 채운다.",
          "goto": "s06-collapse-check"
        },
        {
          "text": "통증 신호를 억제하고 계속 나아간다",
          "subtext": "통증 +2 · 스트레스 +1 · 안정 -1 · 우완 -1",
          "effects": [
            {
              "target": "pain",
              "delta": 2
            },
            {
              "target": "stress",
              "delta": 1
            },
            {
              "target": "stability",
              "delta": -1
            },
            {
              "target": "armRight",
              "delta": -1
            }
          ],
          "resultLine": "낯선 소리를 몸에 달고 걷는다. 익숙해지는 것도 마모다.",
          "goto": "s06-collapse-check"
        }
      ]
    },
    {
      "id": "s06-collapse-check",
      "title": "붕괴의 문턱",
      "location": "침수 도시",
      "tag": "강탈",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "내부 진단이 올라온다. 팔 하나가 임계에 닿았다. 관절이 잠기기 직전이다. 시야 가장자리에 붉은 지연이 낀다."
        },
        {
          "speaker": "나레이션",
          "text": "물속에 방금 쓰러진 적의 팔이 떠 있다. 아직 온기가 있다. 잔류물이 있다는 뜻이다. 부품은 부품을 알아본다."
        },
        {
          "speaker": "Type-07A",
          "text": "아빠, 저거 안 봐도 돼."
        },
        {
          "speaker": "나",
          "text": "나는 이 경보를 세 번째 아침에도 봤던 것 같다. 확신은 없다. 감각만 남는다. 네 가지 길. 나는 넷 다 계산한다."
        }
      ],
      "choices": [
        {
          "text": "약화된 채로 계속 간다",
          "subtext": "가벼운 몸으로 · 전투 -1 · 스트레스 +1 · 죄책 -1",
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": -1
            },
            {
              "target": "stress",
              "delta": 1
            },
            {
              "target": "guilt",
              "delta": -1
            }
          ],
          "resultLine": "나는 빈 관절을 그대로 둔다. 가벼움은 정직하다.",
          "goto": "s07-weakened"
        },
        {
          "text": "부품을 긁어모아 임시로 수리한다",
          "subtext": "시끄러운 임시 팔 · 양팔 +2 · 안정 +1 · 출력 -1 · 의존 +1",
          "requires": [
            {
              "target": "energy",
              "op": "gte",
              "value": 1
            }
          ],
          "effects": [
            {
              "target": "armLeft",
              "delta": 2
            },
            {
              "target": "armRight",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "energy",
              "delta": -1
            },
            {
              "target": "dependence",
              "delta": 1
            }
          ],
          "resultLine": "고철과 방수 테이프. 아침용이 아니라 오늘용 수리. 원래보다 무겁고, 원래보다 시끄럽다.",
          "goto": "s07-repaired"
        },
        {
          "text": "적의 팔을 강탈해 붕괴한 팔을 복원한다",
          "subtext": "낯선 손 · 좌완 복원 · 전투 +3 · 죄책 +2 · 기억잔류 +2 · 자아이탈 +1 · 스트레스 +1",
          "setTargets": [
            {
              "target": "armLeft",
              "value": 5
            }
          ],
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 3
            },
            {
              "target": "guilt",
              "delta": 2
            },
            {
              "target": "memoryResidue",
              "delta": 2
            },
            {
              "target": "identityDrift",
              "delta": 1
            },
            {
              "target": "stress",
              "delta": 1
            }
          ],
          "setFlags": [
            "hasResidueArm",
            "stole-once"
          ],
          "resultLine": "관절을 뜯어 내 어깨에 끼운다. 그 팔이 먼저 움켜쥔다. 내 의지보다 0.4초 빠르게. 접합하는 순간 물이 아닌 기억이 손끝으로 밀려든다. 누군가의 딸 이름. 나는 그 이름을 모른다. 이미 안다.",
          "goto": "s07-graft"
        },
        {
          "text": "강탈을 거부한다",
          "subtext": "빈 손 · 죄책 -1 · 전투 -2 · 신뢰 +1 · 생존 위험 증가",
          "effects": [
            {
              "target": "guilt",
              "delta": -1
            },
            {
              "target": "combatEfficiency",
              "delta": -2
            },
            {
              "target": "trust",
              "delta": 1
            }
          ],
          "setFlags": [
            "refused-steal"
          ],
          "resultLine": "나는 따뜻한 부품을 물속에 도로 놓는다. 그녀가 내 빈 손을 잡는다. 대가는 지금이 아니라 다음 물길에서 온다.",
          "goto": "s07-refused"
        }
      ]
    },
    {
      "id": "s07-weakened",
      "title": "가벼운 손",
      "location": "침수 도시",
      "tag": "선택전",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "한쪽 팔이 없는 채로 물을 건넌다. 균형이 매번 0.4초씩 늦게 잡힌다."
        },
        {
          "speaker": "Type-07A",
          "text": "천천히 가. 내가 이쪽 잡을게."
        },
        {
          "speaker": "나레이션",
          "text": "그녀가 자기 팔을 내 빈 쪽에 댄다. 지지대처럼. 우리는 한 몸의 절반씩이 된다."
        }
      ],
      "choices": [
        {
          "text": "그녀의 지지를 받아들인다",
          "subtext": "신뢰 +2 · 의존 +2 · 안정 +1",
          "effects": [
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "dependence",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": 1
            }
          ],
          "resultLine": "기대는 법을 나는 계산으로 배운다. 늦지만 배운다.",
          "goto": "s09-shelter-return"
        },
        {
          "text": "혼자 균형을 잡으려 애쓴다",
          "subtext": "안정 -1 · 스트레스 +1 · 죄책 +1",
          "effects": [
            {
              "target": "stability",
              "delta": -1
            },
            {
              "target": "stress",
              "delta": 1
            },
            {
              "target": "guilt",
              "delta": 1
            }
          ],
          "resultLine": "나는 그녀 손을 밀어낸다. 물이 그 사이로 들어온다.",
          "goto": "s09-shelter-return"
        }
      ]
    },
    {
      "id": "s07-repaired",
      "title": "오늘용 수리",
      "location": "침수 도시",
      "tag": "정비",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "임시 관절이 버틴다. 원래보다 무겁고, 원래보다 시끄럽다."
        },
        {
          "speaker": "Type-07A",
          "text": "소리가 아빠 같지 않아."
        },
        {
          "speaker": "나",
          "text": "나는 \"곧 조용해질 거야\"라고 출력한다. 0.4초 늦게, 확신 없이."
        }
      ],
      "choices": [
        {
          "text": "관절 소음을 그녀 앞에서 조정한다",
          "subtext": "안정 +1 · 신뢰 +1 · 출력 -1",
          "requires": [
            {
              "target": "energy",
              "op": "gte",
              "value": 1
            }
          ],
          "effects": [
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "trust",
              "delta": 1
            },
            {
              "target": "energy",
              "delta": -1
            }
          ],
          "resultLine": "소리가 잦아든다. 그녀가 고개를 끄덕인다.",
          "goto": "s09-shelter-return"
        },
        {
          "text": "소음을 무시하고 진행한다",
          "subtext": "스트레스 +1 · 통증 +1",
          "effects": [
            {
              "target": "stress",
              "delta": 1
            },
            {
              "target": "pain",
              "delta": 1
            }
          ],
          "resultLine": "낯선 소리를 몸에 달고 걷는다. 익숙해지는 것도 마모다.",
          "goto": "s09-shelter-return"
        }
      ]
    },
    {
      "id": "s07-graft",
      "title": "낯선 손",
      "location": "침수 도시",
      "tag": "강탈",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "강탈한 관절이 내 회로에 동기화된다. 출력은 강력하다. 다리 난간을 부수고, 물살을 가른다. 반응이 나보다 빠르다. 그러나 그 팔은 나의 습관을 따르지 않는다."
        },
        {
          "speaker": "나레이션",
          "text": "손끝이 나 대신 겁을 낸다. 이전 소유자가 두려워하던 방향으로 손가락이 먼저 오므라든다."
        },
        {
          "speaker": "적",
          "text": "...따뜻해. 왜 이렇게 따뜻해."
        },
        {
          "speaker": "Type-07A",
          "text": "아빠 목소리가 아니었어. 방금."
        }
      ],
      "choices": [
        {
          "text": "잔류물을 억누르고 손을 그녀에게 내민다",
          "subtext": "신뢰 +1 · 자아이탈 +1 · 스트레스 +1",
          "effects": [
            {
              "target": "trust",
              "delta": 1
            },
            {
              "target": "identityDrift",
              "delta": 1
            },
            {
              "target": "stress",
              "delta": 1
            }
          ],
          "resultLine": "명령을 두 번 내린다. 한 번은 나, 한 번은 낯선 손을 위해. 덮어쓰기는 완전하지 않다. 밑줄이 남는다.",
          "goto": "s08-residue"
        },
        {
          "text": "잔류물을 흘려보내며 그 팔에 몸을 맡긴다",
          "subtext": "전투 +2 · 기억잔류 +2 · 자아이탈 +2 · 신뢰 -1",
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 2
            },
            {
              "target": "memoryResidue",
              "delta": 2
            },
            {
              "target": "identityDrift",
              "delta": 2
            },
            {
              "target": "trust",
              "delta": -1
            }
          ],
          "resultLine": "팔이 앞장선다. 나는 뒤따른다. 누가 나를 움직이는지 나는 더 이상 세지 않는다.",
          "goto": "s08-residue"
        }
      ]
    },
    {
      "id": "s08-residue",
      "title": "잔류물이 말을 건다",
      "location": "침수 도시",
      "tag": "강탈",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "강탈한 팔이 밤에 스스로 움직인다. 이전 소유자의 습관. 왼쪽을 세 번 두드리는 버릇. 그 팔은 그의 딸 이름을 부른다. 나는 그 이름을 모르는데, 손끝은 그리로 뻗는다."
        },
        {
          "speaker": "적",
          "text": "...누구야. 그 손 내려놔."
        },
        {
          "speaker": "나",
          "text": "그건 내 문장이 아니다. 팔이 기억하는 이전 소유자의 문장이다. 나는 그것을 출력하지 않으려 0.4초를 쓴다. 손이 먼저 주먹을 쥔다. 그녀를 향해서가 아니라, 그녀 방향으로."
        },
        {
          "speaker": "Type-07A",
          "text": "아빠 목소리가 두 개야."
        }
      ],
      "choices": [
        {
          "text": "공격성을 그대로 적에게 쏟는다",
          "subtext": "전투 +2 · 기억잔류 +1 · 죄책 +1 · 우완 -1",
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 2
            },
            {
              "target": "memoryResidue",
              "delta": 1
            },
            {
              "target": "guilt",
              "delta": 1
            },
            {
              "target": "armRight",
              "delta": -1
            }
          ],
          "resultLine": "낯선 분노가 정확하다. 적이 물러난다. 정확함이 무섭다.",
          "goto": "s09-shelter-return"
        },
        {
          "text": "낯선 손을 강제로 정지시키고 이름을 덮어쓴다",
          "subtext": "자아이탈 +2 · 안정 -1 · 통증 +1",
          "effects": [
            {
              "target": "identityDrift",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": -1
            },
            {
              "target": "pain",
              "delta": 1
            }
          ],
          "resultLine": "내 손을 내가 붙든다. 어느 쪽이 나인지 계산이 갈라진다.",
          "goto": "s09-shelter-return"
        },
        {
          "text": "그녀에게 이 손을 잘라내 달라 부탁한다",
          "subtext": "신뢰 +1 · 우완 -3 · 죄책 -1 · 의존 +2 · 자아이탈 -1",
          "requires": [
            {
              "target": "armRight",
              "op": "gte",
              "value": 3
            }
          ],
          "effects": [
            {
              "target": "trust",
              "delta": 1
            },
            {
              "target": "armRight",
              "delta": -3
            },
            {
              "target": "guilt",
              "delta": -1
            },
            {
              "target": "dependence",
              "delta": 2
            },
            {
              "target": "identityDrift",
              "delta": -1
            }
          ],
          "clearFlags": [
            "hasResidueArm",
            "stole-once"
          ],
          "resultLine": "그녀의 작은 손이 내 낯선 손을 떼어낸다. 다시 가벼워진다. 다시 절반이 된다.",
          "goto": "s09-shelter-return"
        }
      ]
    },
    {
      "id": "s07-refused",
      "title": "미뤄지지 않는 위험",
      "location": "침수 도시",
      "tag": "전투",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "거부는 안전이 아니다. 잠긴 팔로는 다리를 잡을 수 없다. 물살이 우리를 더 깊은 통로로 끌고 간다. 적이 다시 모인다. 부품을 노리는 눈들."
        },
        {
          "speaker": "적",
          "text": "거절했어? 그럼 통째로 가져가면 되지."
        },
        {
          "speaker": "나레이션",
          "text": "양쪽 관절이 동시에 임계로 떨어진다. 붉은 지연이 시야를 덮는다. 여기서 붕괴한 팔은 스스로 복구되지 않는다."
        },
        {
          "speaker": "Type-07A",
          "text": "아빠, 내 팔 써. 아빠가 정비해준 거잖아."
        }
      ],
      "choices": [
        {
          "text": "약해진 두 팔로 그녀를 지키며 버틴다",
          "subtext": "전투 -1 · 통증 +2 · 신뢰 +2 · 스트레스 +1",
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": -1
            },
            {
              "target": "pain",
              "delta": 2
            },
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "stress",
              "delta": 1
            }
          ],
          "resultLine": "빈손으로 막는다. 통증이 정직하게 켜진다. 그녀는 무사하다.",
          "goto": "s09-shelter-return"
        },
        {
          "text": "남은 안정을 모두 태워 두 팔을 억지로 세운다",
          "subtext": "좌완 +3 · 우완 +3 · 안정 -3 · 통증 +2",
          "requires": [
            {
              "target": "stability",
              "op": "gte",
              "value": 3
            }
          ],
          "effects": [
            {
              "target": "armLeft",
              "delta": 3
            },
            {
              "target": "armRight",
              "delta": 3
            },
            {
              "target": "stability",
              "delta": -3
            },
            {
              "target": "pain",
              "delta": 2
            }
          ],
          "resultLine": "나는 안정을 연료로 태운다. 팔은 서지만, 나는 무엇을 태웠는지 안다.",
          "goto": "s09-shelter-return"
        },
        {
          "text": "그녀의 팔을 빌린다",
          "subtext": "양팔 복원 · 신뢰 -1 · 의존 +3 · 죄책 +2",
          "setTargets": [
            {
              "target": "armLeft",
              "value": 4
            },
            {
              "target": "armRight",
              "value": 4
            }
          ],
          "effects": [
            {
              "target": "trust",
              "delta": -1
            },
            {
              "target": "dependence",
              "delta": 3
            },
            {
              "target": "guilt",
              "delta": 2
            }
          ],
          "setFlags": [
            "borrowedHerArm"
          ],
          "resultLine": "그녀가 자기 관절을 내게 넘긴다. 아빠가 딸의 팔로 선다. 이건 강탈이 아니라고, 나는 계산하지 못한다.",
          "goto": "s09-shelter-return"
        },
        {
          "text": "결국 떠 있는 적의 팔을 집는다",
          "subtext": "양팔 복원 · 전투 +3 · 죄책 +2 · 기억잔류 +2 · 자아이탈 +1 · 스트레스 +1",
          "setTargets": [
            {
              "target": "armLeft",
              "value": 5
            },
            {
              "target": "armRight",
              "value": 5
            }
          ],
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 3
            },
            {
              "target": "guilt",
              "delta": 2
            },
            {
              "target": "memoryResidue",
              "delta": 2
            },
            {
              "target": "identityDrift",
              "delta": 1
            },
            {
              "target": "stress",
              "delta": 1
            }
          ],
          "setFlags": [
            "hasResidueArm",
            "stole-once"
          ],
          "clearFlags": [
            "refused-steal"
          ],
          "resultLine": "거부는 되감기지 않았다. 두 번째 아침에 나는 결국 손을 뻗는다. 두 개의 낯선 손이 나를 대신해 움직인다.",
          "goto": "s08-residue"
        }
      ]
    },
    {
      "id": "s09-shelter-return",
      "title": "쉘터로 돌아오다",
      "location": "쉘터",
      "tag": "정비",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "물이 다시 벽을 어제와 같은 높이로 핥는다. 우리는 돌아왔다. 나는 돌아왔다."
        },
        {
          "speaker": "매니저",
          "text": "손 떨지 마. ...너, 팔이 바뀌었나? 아니야. 잊었어. 됐어."
        },
        {
          "speaker": "나레이션",
          "text": "매니저는 되감김의 상처를 기억하지 못한다. 그러나 그의 배급 집착은 한 눈금 더 깊어졌다."
        }
      ],
      "choices": [
        {
          "text": "그녀의 팔 관절을 먼저 정비한다",
          "subtext": "신뢰 +2 · 안정 +1 · 스트레스 -1",
          "effects": [
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "stress",
              "delta": -1
            }
          ],
          "resultLine": "관절이 부드러워진다. 그녀는 내 손 위에 자기 손을 겹친다. 만약 이 손이 남의 손이라면, 나는 남의 손으로 그녀를 만지는 것이다.",
          "goto": "s10-night-drift"
        },
        {
          "text": "내 팔을 조용히 손보며 밤을 대비한다",
          "subtext": "안정 +2 · 통증 -1 · 출력 -1",
          "requires": [
            {
              "target": "energy",
              "op": "gte",
              "value": 1
            }
          ],
          "effects": [
            {
              "target": "stability",
              "delta": 2
            },
            {
              "target": "pain",
              "delta": -1
            },
            {
              "target": "energy",
              "delta": -1
            }
          ],
          "resultLine": "관절을 하나씩 닫는다. 내 것이든, 남의 것이든, 오늘 밤은 조용히.",
          "goto": "s10-night-drift"
        },
        {
          "text": "아무것도 하지 않고 배급 창구에 기댄다",
          "subtext": "의존 +2 · 안정 +1 · 스트레스 -1",
          "effects": [
            {
              "target": "dependence",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "stress",
              "delta": -1
            }
          ],
          "resultLine": "안전은 통제의 다른 이름이다. 나는 그 이름 안에서 잠깐 쉰다.",
          "goto": "s10-night-drift"
        }
      ]
    },
    {
      "id": "s10-night-drift",
      "title": "밤, 손이 낯설다",
      "location": "쉘터",
      "tag": "정비",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "밤. 그녀는 잠들었다. 나는 잠들지 않는다. 나는 내 손을 본다."
        },
        {
          "speaker": "나",
          "text": "이 손으로 나는 몇 명의 팔을 만졌나. 몇 명의 습관이 내 안에서 셋을 헤아리나. 강탈한 팔이 밤에 스스로 움직이려 한다. 그의 딸 이름이 손끝에서 그녀 이름과 겹친다."
        },
        {
          "speaker": "나레이션",
          "text": "기억잔류가 높을수록, 이 팔은 밤에 스스로 움직이려 한다. 되감김은 상처를 지우지 않는다."
        }
      ],
      "choices": [
        {
          "text": "잔류물을 정면으로 마주하고 이름을 셈한다",
          "subtext": "자아이탈 -2 · 기억잔류 -1 · 스트레스 +2",
          "requires": [
            {
              "target": "memoryResidue",
              "op": "gte",
              "value": 3
            }
          ],
          "effects": [
            {
              "target": "identityDrift",
              "delta": -2
            },
            {
              "target": "memoryResidue",
              "delta": -1
            },
            {
              "target": "stress",
              "delta": 2
            }
          ],
          "resultLine": "나는 낯선 이름들을 하나씩 부른다. 그들에게, 내가 빼앗았다고 출력한다. 그의 딸에게, 이 손이 이제 다른 아이를 만진다고.",
          "goto": "s11-third-morning"
        },
        {
          "text": "그녀에게 이 낯선 손을 잘라내 달라 부탁한다",
          "subtext": "자아이탈 -2 · 우완 -3 · 죄책 -1 · 의존 +2 · 신뢰 +1",
          "requires": [
            {
              "target": "memoryResidue",
              "op": "gte",
              "value": 3
            },
            {
              "target": "armRight",
              "op": "gte",
              "value": 3
            }
          ],
          "effects": [
            {
              "target": "identityDrift",
              "delta": -2
            },
            {
              "target": "armRight",
              "delta": -3
            },
            {
              "target": "guilt",
              "delta": -1
            },
            {
              "target": "dependence",
              "delta": 2
            },
            {
              "target": "trust",
              "delta": 1
            }
          ],
          "clearFlags": [
            "hasResidueArm",
            "stole-once"
          ],
          "resultLine": "그녀가 잠에서 깬다. 묻지 않고 공구를 든다. 낯선 손이 물속으로 떨어진다. 다시 절반이 된다. 다시 내 것이 된다.",
          "goto": "s11-third-morning"
        },
        {
          "text": "그녀가 덜어둔 음식을 물끄러미 본다",
          "subtext": "신뢰 +1 · 스트레스 -1 · 안정 +1",
          "effects": [
            {
              "target": "trust",
              "delta": 1
            },
            {
              "target": "stress",
              "delta": -1
            },
            {
              "target": "stability",
              "delta": 1
            }
          ],
          "resultLine": "나는 먹지 못한다. 그러나 그 접시는 나를 사람의 형태로 붙잡아둔다.",
          "goto": "s11-third-morning"
        },
        {
          "text": "팔이 이끄는 대로 밤의 도시로 나선다",
          "subtext": "자아이탈 +2 · 전투 +1 · 신뢰 -2",
          "requires": [
            {
              "target": "identityDrift",
              "op": "gte",
              "value": 2
            }
          ],
          "effects": [
            {
              "target": "identityDrift",
              "delta": 2
            },
            {
              "target": "combatEfficiency",
              "delta": 1
            },
            {
              "target": "trust",
              "delta": -2
            },
            {
              "target": "memoryResidue",
              "delta": 1
            }
          ],
          "setFlags": [
            "night-hunt"
          ],
          "resultLine": "나는 나를 따라간다. 아니, 나는 그 팔을 따라간다. 누군가의 딸을 찾는 손이, 어둠 속을 더듬는다.",
          "goto": "s11-third-morning"
        }
      ]
    },
    {
      "id": "s11-third-morning",
      "title": "세 번째 아침",
      "location": "쉘터",
      "tag": "선택전",
      "lines": [
        {
          "speaker": "Type-07A",
          "text": "좋은 아침, 아빠."
        },
        {
          "speaker": "나",
          "text": "나는 대답을 출력한다. 0.4초가 아니라, 오늘은 0.7초 늦었다. 무언가 내 응답을 한 번 더 검열한다."
        },
        {
          "speaker": "나레이션",
          "text": "아침은 덮이지 않고 쌓였다. 그녀의 팔은 내가 어제 만진 자리에서 다시 뻑뻑하다. 되감김은 상처를 지우지 않는다. 그녀는 어제를 기억하지 못한다. 그러나 내 손을 볼 때 반 박자 머뭇거린다. 감각은 남는다."
        }
      ],
      "choices": [
        {
          "text": "쌓인 마모를 인정하고 두 팔을 한 번 더 신중히 수리한다",
          "subtext": "좌완 +2 · 우완 +2 · 안정 +1 · 출력 -1",
          "requires": [
            {
              "target": "energy",
              "op": "gte",
              "value": 1
            }
          ],
          "effects": [
            {
              "target": "armLeft",
              "delta": 2
            },
            {
              "target": "armRight",
              "delta": 2
            },
            {
              "target": "stability",
              "delta": 1
            },
            {
              "target": "energy",
              "delta": -1
            }
          ],
          "resultLine": "되감긴 아침에도 관절은 되감기지 않는다. 나는 어제의 손을 오늘 고친다.",
          "goto": "s12-final-passage"
        },
        {
          "text": "강탈로 얻은 힘을 믿고 정비를 건너뛴다",
          "subtext": "전투 +1 · 자아이탈 +1 · 스트레스 +1",
          "requires": [
            {
              "target": "identityDrift",
              "op": "gte",
              "value": 2
            }
          ],
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 1
            },
            {
              "target": "identityDrift",
              "delta": 1
            },
            {
              "target": "stress",
              "delta": 1
            }
          ],
          "resultLine": "손이 문을 먼저 연다. 나는 손을 따라간다.",
          "goto": "s12-final-passage"
        },
        {
          "text": "그녀에게 어제 있었던 일을 말해준다",
          "subtext": "신뢰 +2 · 스트레스 +1 · 자아이탈 -1",
          "requires": [
            {
              "target": "trust",
              "op": "gte",
              "value": 4
            }
          ],
          "effects": [
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "stress",
              "delta": 1
            },
            {
              "target": "identityDrift",
              "delta": -1
            }
          ],
          "resultLine": "\"바다 얘기 말고, 어제 얘기.\" 그녀는 듣는다. 믿지 않고 듣는다.",
          "goto": "s12-final-passage"
        },
        {
          "text": "그녀에게 오늘은 나가지 말자고 말한다",
          "subtext": "신뢰 +2 · 의존 +1 · 전투 -1",
          "effects": [
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "dependence",
              "delta": 1
            },
            {
              "target": "combatEfficiency",
              "delta": -1
            }
          ],
          "setFlags": [
            "stay-in"
          ],
          "resultLine": "우리는 물소리를 들으며 앉아 있다. 아무것도 강탈하지 않은 하루.",
          "goto": "s12-final-passage"
        }
      ]
    },
    {
      "id": "s12-final-passage",
      "title": "마지막 통로",
      "location": "옥상",
      "tag": "전투",
      "lines": [
        {
          "speaker": "나레이션",
          "text": "물이 가장 높은 통로. 바다로 나가는 마지막 옥상. 여기를 지나면 도시의 가장자리, 그녀가 말하던 바다에 가장 가까운 곳이다. 그녀가 꿈에서 본 파란 물은 없다. 검고 넓은 물뿐."
        },
        {
          "speaker": "나레이션",
          "text": "다리 반대편에서 매니저가 손을 떨며 서 있다. 뒤에는 부품을 노리는 자들."
        },
        {
          "speaker": "매니저",
          "text": "거긴 배급 밖이야. 규칙 밖으로 나가면 돌아올 자리는 없어."
        },
        {
          "speaker": "Type-07A",
          "text": "저기 냄새가 달라. 소금 냄새. 아빠, 바다야?"
        },
        {
          "speaker": "나",
          "text": "나는 남은 무결성을 센다. 남은 죄책을 센다. 남은 그녀를 센다."
        }
      ],
      "choices": [
        {
          "text": "두 팔로 물길을 열어 그녀를 가장자리로 보낸다",
          "subtext": "우완 -2 · 좌완 -2 · 신뢰 +2 · 통증 +1",
          "requires": [
            {
              "target": "armLeft",
              "op": "gte",
              "value": 2
            },
            {
              "target": "armRight",
              "op": "gte",
              "value": 2
            }
          ],
          "effects": [
            {
              "target": "armLeft",
              "delta": -2
            },
            {
              "target": "armRight",
              "delta": -2
            },
            {
              "target": "trust",
              "delta": 2
            },
            {
              "target": "pain",
              "delta": 1
            }
          ],
          "setFlags": [
            "reached-edge"
          ],
          "resultLine": "마지막 관절이 한계를 넘는다. 물그림자가 갈라진다. 빼앗지 않은 손으로 길이 열린다.",
          "goto": "end-sea"
        },
        {
          "text": "강탈한 손의 공격성을 마지막까지 앞세운다",
          "subtext": "전투 +3 · 자아이탈 +2 · 죄책 +1 · 기억잔류 +1",
          "requireFlags": [
            "hasResidueArm"
          ],
          "requires": [
            {
              "target": "identityDrift",
              "op": "gte",
              "value": 3
            }
          ],
          "effects": [
            {
              "target": "combatEfficiency",
              "delta": 3
            },
            {
              "target": "identityDrift",
              "delta": 2
            },
            {
              "target": "guilt",
              "delta": 1
            },
            {
              "target": "memoryResidue",
              "delta": 1
            }
          ],
          "setFlags": [
            "reached-edge"
          ],
          "resultLine": "낯선 분노가 매니저의 떨림을 읽고 정확히 파고든다. 나는 그 정확함을 후회할 시간이 없다.",
          "goto": "end-nameless"
        },
        {
          "text": "잠긴 팔로 버티다 그녀만 밀어보낸다",
          "subtext": "신뢰 +3 · 안정 -2 · 통증 +2",
          "requires": [
            {
              "target": "armLeft",
              "op": "lte",
              "value": 1
            },
            {
              "target": "armRight",
              "op": "lte",
              "value": 1
            }
          ],
          "effects": [
            {
              "target": "trust",
              "delta": 3
            },
            {
              "target": "stability",
              "delta": -2
            },
            {
              "target": "pain",
              "delta": 2
            }
          ],
          "setFlags": [
            "reached-edge",
            "sank-for-her"
          ],
          "resultLine": "나는 잠긴 팔로 그녀를 밀어올린다. 힘이 아니라 형태만 남은 팔로.",
          "goto": "end-quiet"
        },
        {
          "text": "싸우지 않고 쉘터의 배급 안으로 되돌아간다",
          "subtext": "의존 +3 · 신뢰 -1 · 스트레스 -2",
          "effects": [
            {
              "target": "dependence",
              "delta": 3
            },
            {
              "target": "trust",
              "delta": -1
            },
            {
              "target": "stress",
              "delta": -2
            }
          ],
          "resultLine": "우리는 등을 보이고 걷는다. 물 쪽이 아니라, 세어지는 몫 쪽으로.",
          "goto": "end-shelter"
        },
        {
          "text": "싸움을 내려놓고 그녀에게 업힌다",
          "subtext": "필요: 의존 ≥ 3 · 의존 +1 · 신뢰 +1",
          "requires": [
            {
              "target": "dependence",
              "op": "gte",
              "value": 3
            }
          ],
          "effects": [
            {
              "target": "dependence",
              "delta": 1
            },
            {
              "target": "trust",
              "delta": 1
            }
          ],
          "resultLine": "나는 팔을 내려놓는다. 강탈한 적 없는 빈손을. 그녀의 등이 따뜻하다.",
          "goto": "end-carried"
        }
      ]
    },
    {
      "id": "end-sea",
      "title": "소금 냄새",
      "location": "침수 도시",
      "tag": "엔딩",
      "terminal": true,
      "lines": [
        {
          "speaker": "나레이션",
          "text": "물가. 그녀가 발을 담근다. 물은 파랗지 않다. 그러나 그녀는 웃는다."
        },
        {
          "speaker": "Type-07A",
          "text": "바다야, 아빠. 우리 온 거야."
        },
        {
          "speaker": "나",
          "text": "나는 0.4초 늦게, 그렇다고 출력한다. 이번에는 지연이 거짓말이 아니다."
        }
      ],
      "choices": []
    },
    {
      "id": "end-nameless",
      "title": "이름 없는 손",
      "location": "침수 도시",
      "tag": "엔딩",
      "terminal": true,
      "lines": [
        {
          "speaker": "나레이션",
          "text": "팔이 그녀를 가장자리로 보냈다. 그러나 그녀를 안은 것은 내가 아니었다. 손이 먼저 웃고, 손이 먼저 겁을 냈다."
        },
        {
          "speaker": "Type-07A",
          "text": "...아빠 맞아?"
        }
      ],
      "choices": []
    },
    {
      "id": "end-quiet",
      "title": "조용한 아침",
      "location": "침수 도시",
      "tag": "엔딩",
      "terminal": true,
      "lines": [
        {
          "speaker": "나레이션",
          "text": "그녀는 가장자리에 닿았다. 나는 물 아래에 남는다. 다음 아침이 나 없이 되감긴다."
        },
        {
          "speaker": "나레이션",
          "text": "물소리만 남는다."
        }
      ],
      "choices": []
    },
    {
      "id": "end-shelter",
      "title": "세어지는 몫",
      "location": "쉘터",
      "tag": "엔딩",
      "terminal": true,
      "lines": [
        {
          "speaker": "매니저",
          "text": "잘 생각했어. 밖은 위험해. 여기서 세면 돼."
        },
        {
          "speaker": "Type-07A",
          "text": "...바다는, 다음에 갈까 아빠."
        },
        {
          "speaker": "나",
          "text": "나는 대답을 출력하지 않는다. 지연이 무한히 길어진다."
        }
      ],
      "choices": []
    },
    {
      "id": "end-carried",
      "title": "업힌 채로",
      "location": "쉘터",
      "tag": "엔딩",
      "terminal": true,
      "lines": [
        {
          "speaker": "Type-07A",
          "text": "이제 내가 아빠 팔이야."
        },
        {
          "speaker": "나",
          "text": "나는 대답을 출력한다. 0.4초. 그 안에 아무 강탈도 들어 있지 않다. 다만 그녀에게 전부를 얹었을 뿐."
        },
        {
          "speaker": "나레이션",
          "text": "물소리가 어제와 같은 높이로 벽을 핥는다."
        }
      ],
      "choices": []
    }
  ],
  "endings": [
    {
      "id": "end-nameless",
      "title": "이름을 잊다",
      "priority": 100,
      "when": [
        {
          "target": "identityDrift",
          "op": "gte",
          "value": 6
        }
      ],
      "text": [
        "나는 내가 누구의 손으로 그녀를 만졌는지 더 이상 셀 수 없다.",
        "강탈은 되감기지 않았다. 아침마다 낯선 습관이 하나씩 늘었고, 이제 그 손은 내 의지보다 0.4초 빠르다.",
        "손이 먼저 웃고, 손이 먼저 겁을 낸다. 나는 그 뒤를 0.7초 늦게 따라간다.",
        "그녀가 묻는다. \"아빠 맞아?\" 나는 그 질문에 답할 이름을 잃었다."
      ],
      "fromScene": "end-nameless"
    },
    {
      "id": "end-buried-in-residue",
      "title": "타인의 아침",
      "priority": 92,
      "when": [
        {
          "target": "memoryResidue",
          "op": "gte",
          "value": 6
        },
        {
          "target": "guilt",
          "op": "gte",
          "value": 3
        }
      ],
      "text": [
        "빼앗은 손들이 매일 아침 자기 딸의 이름을 부른다. 내 손끝에서.",
        "그 이름과 그녀의 이름이 손끝에서 겹친다. 나는 그들의 공포로 물을 두려워하고, 그들의 습관으로 그녀의 관절을 만진다.",
        "여러 사람의 파편이 하나의 팔 안에서 물처럼 섞였다. 나는 그중 어느 것도 아니고, 전부이기도 하다.",
        "되감기지 않는 손 위에서, 세 개의 아침이 서로를 밀어낸다. 그녀만이 나를 아빠라 부른다. 그 호칭이 내가 나로 남는 유일한 배선이다."
      ]
    },
    {
      "id": "end-drowned-guilt",
      "title": "빚진 물",
      "priority": 90,
      "when": [
        {
          "target": "guilt",
          "op": "gte",
          "value": 3
        },
        {
          "target": "trust",
          "op": "lte",
          "value": 3
        }
      ],
      "text": [
        "빼앗은 팔의 무게는 힘이 아니라 빚으로 남았다. 매일 아침 덜어놓인 몫만큼 정직하게 쌓인다.",
        "물은 빚진 자를 더 깊은 곳으로 민다. 그녀의 신뢰는 물처럼 손가락 사이로 빠져나갔다.",
        "나는 먹지 못하는데, 죄책은 삼킬 수 있다는 것을 배운다.",
        "나는 강해졌고, 혼자가 되었다."
      ]
    },
    {
      "id": "end-dependence",
      "title": "그녀가 나의 팔이 되다",
      "priority": 85,
      "when": [
        {
          "target": "dependence",
          "op": "gte",
          "value": 6
        }
      ],
      "fromScene": "end-carried",
      "text": [
        "팔 없는 나를 그녀가 업는다. 배급도, 정비도, 방어도 이제 그녀 몫이 되었다.",
        "\"이제 내가 아빠 팔이야.\" 딸이 아빠를 업는다. 아침은 이걸 되감지 않는다.",
        "나는 아무것도 강탈하지 않았다. 대신 그녀에게 나의 전부를 얹었다.",
        "의존은 붕괴한 팔보다 무겁다. 하지만 내 빈손은, 끝까지 내 것이었다."
      ]
    },
    {
      "id": "end-sea",
      "title": "가본 적 없는 바다",
      "priority": 70,
      "when": [],
      "fromScene": "end-sea",
      "text": [
        "그녀는 처음으로 진짜 소금 냄새를 맡는다. 물은 파랗지 않았지만, 꿈이 아니었다.",
        "나는 두 팔을 잃어가면서도 내 손으로 그녀를 여기까지 데려왔다. 빼앗지 않은 손으로.",
        "물에 비친 손은 전부 내 것이다. 그것만은 셀 필요가 없다.",
        "나는 먹지 못한다. 그러나 이 아침은 덜어둘 몫이 필요 없는 첫 아침이다."
      ]
    },
    {
      "id": "end-shelter",
      "title": "세어지는 몫",
      "priority": 60,
      "when": [],
      "fromScene": "end-shelter",
      "text": [
        "우리는 밖으로 나가지 않았다. 배급은 매일 세어지고, 손 떨림은 매니저에게서 나에게로 옮겨왔다.",
        "안전은 통제의 다른 이름이었다. 바다는 그녀의 문장 속에만 남았다.",
        "\"다음에 갈까, 아빠.\" 나는 다음이라는 단어를 무한히 지연시킨다."
      ]
    },
    {
      "id": "end-quiet",
      "title": "조용한 아침",
      "priority": 40,
      "when": [],
      "fromScene": "end-quiet",
      "text": [
        "나는 물 아래에 남고, 그녀는 가장자리에 닿았다.",
        "빼앗지 않았고, 지키기 위해 나를 내려놓았다. 다음 아침이 나 없이 되감긴다.",
        "그녀는 덜어둘 몫이 없다는 것을 아직 모른다. 물소리만 남는다."
      ]
    },
    {
      "id": "end-worn",
      "title": "마모된 형태",
      "priority": 55,
      "when": [
        {
          "target": "pain",
          "op": "gte",
          "value": 6
        }
      ],
      "text": [
        "두 팔은 힘을 잃었지만 형태는 남았다. 나는 그 형태로 그녀 곁에 남는다.",
        "되감기는 아침 속에서 우리는 조금씩 닳는다. 그러나 아직, 함께 닳는다.",
        "통증은 늦게 켜지고, 균형은 늦게 잡히고, 대답은 여전히 0.4초 늦다. 그러나 물에 비친 손은 전부 내 것이다.",
        "물소리가 어제와 같은 높이로 벽을 핥는다."
      ]
    }
  ]
};

// 유닛별 스탯과 공격 타이밍 (초)
export const DEFS = {
  ape: {
    burn: { time: 4.5, pct: 0.025, charTime: 5, panic: 0, look: 'bare' },   // 타도 계속 싸움, 털이 벗겨져 맨살이 드러남
    sweatBurn: true,     // 불붙은 동안 땀 흘림
    sweatAt: { x: 0.42, z: 0.95 },   // 땀방울이 튀는 머리 위치 (×H)
    fireResist: 0.35,
    fireKnock: 0.1,      // 불에 밀리지 않음 (불 맞으며 돌진 가능)     // 불 피해 배율 (두꺼운 털·덩치: 드래곤 불에 덜 녹음)
    name: '고릴라',
    bigUnit: { y: 1.08, w: 0.62 },   // 빅유닛: 피격 시 머리 위 체력바 (y 높이·w 폭, ×H)
    height: 84,          // 기준 몸높이 H (px)
    hp: 230,
    mass: 3,
    speed: 104,          // px/s 걷기 (솔져 52의 2배, 사용자 지정)
    runSpeed: 160,       // px/s 갤럽(질주)
    runDist: 2.6,        // ×H, 목표가 이보다 멀면 질주
    accel: 170,
    decel: 260,
    attackDecel: 300,    // 공격 동작 중 감속 (돌진 후 미끄러지며 멈춤)
    radius: 0.42,        // ×H, 분리용 반경
    range: 0.62,         // ×H, 내려찍기 사거리
    aoe: 0.42,           // ×H, 착지 범위
    shockR: 2.0,         // 충격파 반경 (×착지 범위): 안 맞은 유닛도 바깥으로 살짝 밀림
    shockPush: 27,       // 충격파 세기 (가운데 기준, 질량으로 나눔). 닭(0.3)은 몸 반 개쯤
    damage: 45,
    chargeKill: 0.5,     // 돌진 첫 타격: 솔져 즉사 확률 (나머지는 기절)
    chargeStun: 2.0,     // 돌진 첫 타격 기절 시간(초)
    killHeal: 0.15,      // 처치당 최대 체력 대비 회복
    swarmHeal: 0.1,      // 떼 유닛(def.swarm: 닭·들개) 처치 시엔 회복이 이 배수만 (분노 없음)
    rageTime: 3.0,       // 처치 후 공격력 증가 지속(초)
    rageMul: 1.3,        // 그동안 공격력 배수
    elbowMax: 15,
    kneeMax: 60,         // 무릎 최대 굽힘(도)        // 팔꿈치 최대 굽힘(도). 작을수록 어깨 위주로 움직임
    knock: 260,
    windup: 0.40,
    strike: 0.10,
    recover: 0.45,
    cooldown: 0.55,
    spring: { f: 2.0, z: 0.8 },
    colors: { body: '#3f3e45', far: '#2e2d33', plate: '#a89c8c', silver: '#5d5b66' },
  },
  soldier: {
    fireResist: 0.4,     // 드래곤 불 직접 피해 배수 (나머지는 불붙은 지속 피해로 탐)
    name: '솔져',
    ranged: true,        // 원거리 유닛: 팀전에서 방패병 호위가 지키고, 도망칠 때 방패병 뒤로 숨음 (ai/Guard.js)
    height: 60,          // 사람 = 1 기준. 고릴라(84)가 보이는 키로 약 1.5배
    hp: 60,
    mass: 1,
    speed: 52,           // px/s 걷기
    accel: 260,
    decel: 380,
    radius: 0.3,         // ×H
    range: 12.32,        // ×H, 사격 사거리 (4.8의 약 2.3배, 2026-12-14 8.64에서 1.3배, 2026-12-21 +10% 11.2→12.32)
    damage: 12,
    knock: 70,
    accuracy: 0.8,       // 명중 확률
    bulletSpeed: 900,
    windup: 0.35,        // 조준
    strike: 0.08,        // 발사
    recover: 0.45,       // 노리쇠 장전
    cooldown: 0.7,
    backSlow: 36,        // 이 속도 이하(방패병)의 적이 다가오면 거리를 벌림
    backNear: 3.5,       // ×H, 이 안으로 오면 물러남 시작
    backFar: 7,          // ×H, 이만큼 벌어지면 사격 재개
    backSpeed: 2.4,      // 걷기 속도 배수 (뜀)
    backMax: 2.0,        // 초, 최대 물러남 시간
    backCool: 1.2,       // 초, 물러난 뒤 다시 물러나기까지
    spring: { f: 3.0, z: 0.55 },
    colors: {
      uniform: '#7a8a4e', uniformFar: '#5f6d3b', pants: '#5d6a3c', pantsFar: '#48532e',
      skin: '#efc49c', skinFar: '#d2a77f', hair: '#5a4332', helmet: '#56633a', boot: '#3a3330', belt: '#4a3a2a',
      wood: '#9a6438', metal: '#3d3d42',
    },
  },
  ballista: {
    fireResist: 0.4,
    name: '대형 석궁병',
    ranged: true,
    height: 60,          // 병사 키 (솔져와 같음). 석궁 크기는 Ballista.js의 CS
    hp: 70,
    mass: 2,             // 병사 + 석궁
    speed: 20,           // px/s 석궁을 밀 때 (아주 느림)
    accel: 60,
    decel: 160,
    radius: 0.55,        // ×H, 석궁까지 포함한 몸 반경
    range: 25,           // ×H, 극원거리 (솔져 12.3의 약 2배)
    turnRate: 1.5,       // rad/s 석궁을 돌리는 속도
    damage: 9,           // 한 발 (관통 없음). 고릴라·코뿔소엔 core/Matchup.js에서 더 약하게
    far: { from: 8, min: 0.3 },   // 멀리 쏠수록 약해짐: from ×H까지는 그대로, 최대 사거리(range)에서 min배 (넓은 PC 화면에서 너무 세지 않게)
    shieldChip: 0.13,    // 방패에 막힌 화살 한 발이 내는 금 (방패는 금 3~5에서 부서짐 → 약 25~40발)
    knock: 40,
    boltSpeed: 1150,     // px/s
    mag: 24,             // 탄창 한 통 발수
    interval: 0.11,      // 연발 간격(초)
    spread: 0.022,       // rad, 연발 흔들림
    windup: 0.45,        // 첫 발 전 겨누기
    reload: 3.2,         // 탄창 갈아 끼우는 시간
    // 방패병과의 호흡 (팀전): 방패 든 아군이 coverR 안에 있으면 엄호받음
    coverR: 4.5,         // ×H
    guardR: 5.5,         // ×H, 이 안에 놓인 방패병은 호위가 됨 (석궁이 커서 솔져 4보다 넓게)
    guardFront: 5,       // ×H, 석궁보다 이만큼 앞에 놓아도 호위로 봄 (솔져 1.5)
    coverReload: 0.65,   // 엄호 중 탄창 교체 시간 배수
    coverBrave: 1.5,     // ×H, 엄호 중엔 적이 이만큼 코앞에 와야 석궁을 버림
    braveR: 3.2,         // ×H, 겁이 나도 적이 이 안에 들어와야 석궁을 버림
    throwK: 330,         // 이보다 세게 맞으면 석궁에서 튕겨 나감
    foot: {              // 석궁을 두고 내렸을 때 (공포·불·코뿔소 돌진)
      mass: 1, radius: 0.3, speed: 52, accel: 300, decel: 400,
      punch: 9, punchCD: 0.7, punchR: 0.45,
    },
    spring: { f: 3.0, z: 0.55 },
    colors: {
      coat: '#c09a4a', coatFar: '#96773a', pants: '#625a50', pantsFar: '#4b453d',
      skin: '#efc49c', skinFar: '#d2a77f', hat: '#8d949b', boot: '#3a3330', belt: '#4a3a2a',
      wood: '#9a6438', woodFar: '#744a29', box: '#b57f49', bow: '#6b4a33', bowFar: '#50372a', iron: '#5a5e64', string: '#efe6cf',
    },
  },
  grenadier: {
    fireResist: 0.4,
    name: '수류탄병',
    ranged: true,
    height: 60,          // 솔져와 같은 키
    hp: 60,
    mass: 1,
    speed: 52,
    accel: 260,
    decel: 380,
    radius: 0.3,         // ×H
    range: 9,            // ×H, 던지는 거리 (솔져 12.3의 약 3/4)
    damage: 34,          // 폭발 한가운데 피해
    edge: 0.45,          // 폭발 가장자리 피해 배수
    blast: 1.5,          // ×H, 폭발 반경
    knock: 210,          // 폭발 한가운데 밀치기
    fuse: 0.18,          // 초, 땅에 닿은 뒤 터지기까지
    windup: 0.5,         // 뒤로 젖혔다가 놓기까지
    strike: 0.1,
    recover: 0.35,
    cooldown: 2.2,       // 다음 수류탄 꺼내기까지
    nearR: 4,            // ×H, 적이 이 안이면 물러남
    nearFar: 5.5,        // ×H, 물러나기 시작하면 이만큼 벌어질 때까지
    nearSpeed: 1.35,     // 물러날 때 걷기 속도 배수
    tooClose: 1.4,       // ×H, 이 안이면 던지기보다 먼저 벗어남
    closeMax: 0.9,       // 초, 벗어나지 못하면 그냥 던짐
    spring: { f: 3.0, z: 0.55 },
    colors: {
      uniform: '#6f7f8f', uniformFar: '#55636f', pants: '#4d5661', pantsFar: '#3b434c', strap: '#4a3a2a', pouch: '#7a5a3a',
      skin: '#efc49c', skinFar: '#d2a77f', hair: '#7a5236', helmet: '#b23a35', boot: '#3a3330', bomb: '#4a4f45', stick: '#b07a48',
    },
  },
  tanker: {
    fireMode: 'shield',  // 불이 날아오는 쪽 방패가 막고 방패만 달궈짐 → 너무 뜨거우면 버리고 도망 (열 게이지는 안 보임)
    name: '방패병',
    height: 60,          // 솔져와 같은 키, 폭은 약 1.8배
    hp: 170,
    mass: 2.5,
    speed: 30,           // px/s 평상시 느릿느릿
    packR: 3,            // ×H, 이 안 방패 든 아군 수로 뭉침 판단
    packMax: 5,          // 최대 반영 인원
    packDef: 0.12,       // 1명당 받는 피해 -(1-1/(1+0.12n)) (5명이면 약 -37%)
    packAtk: 0.06,       // 1명당 밀치기 피해 +6% (5명이면 +30%)
    guardSpeed: 14,      // px/s 경계 자세(웅크림)로 다가갈 때
    guard: true,         // 팀전: 솔져 곁에 놓인 방패병은 호위 (솔져에게 오는 근접 적의 길목을 막음)
    shelter: true,       // 팀전: 도망치는 솔져가 가까운 방패병 뒤로 숨음
    guardRun: 50,        // px/s 호위가 길목으로 갈 때 (방패 들고 종종걸음)
    accel: 110,
    decel: 220,
    radius: 0.4,         // ×H
    alertR: 5,           // ×H, 적이 이 안이면 웅크리고 방패 세움
    range: 0.5,          // ×H, 방패 밀치기 사거리 (+상대 반경)
    damage: 10,
    knock: 230,
    bashStun: 0.6,       // 밀치기에 맞은 상대 휘청(초), 고릴라 제외
    bashLunge: 150,      // 밀치기 순간 전진 속도
    bashPush: 160,       // 방패 앞으로 튀어나가는 양 (스프링 충격)
    blockBullet: 0.2,    // 앞에서 온 총알 데미지 배수
    blockMelee: 0.5,     // 앞에서 온 근접 데미지 배수
    backTaken: 2,        // 등에 맞은 데미지 배수 (방패를 들고 있어도, 뭉침 효과 없음)
    turnRate: 6,         // rad/s, 방패 들고 돌아서는 속도 (뒤로 도는 데 약 0.5초)
    blockKnock: 2.0,     // 방패로 막은 근접 넉백 배수 (고릴라 한 방에 약 0.5H 밀림, 이전 0.5)
    meleeKnock: 2.5,     // 방패 없이 맞은 근접 넉백 배수
    shieldBreakMin: 3,   // 고릴라 근접을 앞에서 막을 수 있는 횟수 (탱커마다 min~max 랜덤)
    shieldBreakMax: 5,
    stubborn: 0.2,       // 방패 잃어도 안 도망가고 버티다 죽는 비율
    breakChance: 0.5,    // 나머지 중 방패가 깨지는 확률 (아니면 버리고 도망)
    breakStun: 0.6,      // 방패 깨질 때 비틀거림(초)
    nakedSpeed: 50,      // px/s 방패 없이 도망
    brawlR: 6,           // ×H, 방패 없을 때 들개가 이 안이면 도망 대신 맨손으로 맞섬
    nakedDamage: 14,     // 맨손 타격 피해
    nakedTaken: 4.5,     // 방패 없을 때 받는 근접 피해 배수 (체력 170 → 약 38, 솔져 60보다 물렁, 사용자 지정)
    panicSpeed: 145,     // px/s 방패 잃은 직후 전력 질주 (고릴라 질주 160보다 조금 느림, 사용자 지정)
    panicTime: 3,        // 초, 전력 질주 시간
    panicAccel: 600,     // 전력 질주 중 가속 (바로 튀어나가게)
    rallyCount: 3,       // 주변에 방패 든 아군이 이만큼 있으면 버린 방패 주우러 감
    rallyR: 3,           // ×H
    allySeekR: 15,       // ×H, 이 안의 방패 든 아군 쪽으로 도망
    hideDist: 1.2,       // ×H, 아군 뒤(적 반대편)에 숨는 거리
    fetchSafe: 3,        // ×H, 방패 근처에 고릴라가 이 안이면 주우러 안 감
    windup: 0.38,
    strike: 0.14,
    recover: 0.5,
    cooldown: 1.0,
    spring: { f: 2.2, z: 0.6 },
    colors: {
      uni: '#6b7346', uniFar: '#525935', pants: '#565d38', pantsFar: '#434929', vest: '#4b4f3a',
      skin: '#efc49c', boot: '#3a3330', belt: '#3e3326', helm: '#7d838a', helmBand: '#666c73',
      steel: '#9aa1a8', steelDark: '#6c737b', steelEdge: '#c3c8cd',
    },
  },
  viking: {
    fireResist: 0.4,
    name: '바이킹',
    height: 70,          // 솔져(60)보다 조금 크고 고릴라(84)보다 작게 (사용자 지정)
    hp: 120,
    mass: 1.5,
    speed: 80,           // px/s 걷기·틈 보기 (솔져 52보다 빠름)
    runSpeed: 140,       // px/s 달리기 (고릴라 질주 160보다 조금 느림)
    runDist: 1.6,        // ×H, 목표가 이보다 멀면 달림
    accel: 420,
    decel: 500,
    attackDecel: 380,    // 내려찍기 중 감속 (앞으로 뛰어든 뒤 멈춤)
    radius: 0.32,        // ×H
    range: 0.85,         // ×H, 도끼 사거리 (몸 앞 ~ 도끼날)
    width: 0.35,         // ×H, 앞쪽 판정 폭 (여러 명 동시 타격)
    lungeDist: 0.5,      // ×H, 이 거리만큼 앞에서 미리 도끼를 듦
    lunge: 150,          // 내려찍을 때 앞으로 뛰어드는 속도
    damage: 48,          // 강함: 솔져(60) 두 방, 방패로 막아도 24
    vsApe: 0.7,          // 고릴라 상대 데미지 배율 (바이킹 2명도 고릴라 1마리를 못 이기게, 사용자 지정)
    knock: 230,
    stun: 0.5,           // 맞은 솔져 휘청(초)
    shieldBonus: -0.5,   // 탱커 방패에 막히면 금 0.5회만 (고릴라 1회보다 느리게 부숨, 사용자 지정)
    windup: 0.55,        // 도끼 머리 위로 들기 (느린 편)
    strike: 0.13,
    recover: 0.5,
    cooldown: 0.9,
    spring: { f: 3.0, z: 0.5 },
    colors: {
      tunic: '#9a4a34', tunicFar: '#7a3826', pants: '#6a5a44', pantsFar: '#52463a', fur: '#8a7356',
      skin: '#efc49c', beard: '#c4682e', hair: '#a4531f', helm: '#8b9096', helmBand: '#6c737b', horn: '#ece3cf', hornFar: '#cfc4ad',
      boot: '#4a3a2a', belt: '#3e3326', wood: '#8a5a32', steel: '#b4bac0',
    },
  },
  rhino: {
    fireMode: 'sweat',   // 가죽이 두꺼워 안 탐: 땀이 나다가 열 차면 도망가서 식히고 복귀
    coolTime: 2.5,       // 초, 식히며 도망가는 최소 시간
    coolSpeed: 150,      // px/s
    sweatAt: { x: 0.95, z: 1.0 },
    name: '코뿔소',
    bigUnit: { y: 1.3, w: 0.9 },   // 빅유닛: 피격 시 머리 위 체력바 (y 높이·w 폭, ×H)
    height: 57,          // 어깨 높이 (사람 키 60의 95%, 사용자 지정), 몸길이 약 2.3H
    hp: 500,
    mass: 6,
    speed: 42,           // px/s 평소 느릿느릿
    accel: 120,
    decel: 200,
    radius: 0.55,        // ×H
    range: 0.55,         // ×H, 들이받기 사거리 (코끝 기준 추가 거리)
    damage: 40,          // 가까운 적 들이받기 (정면)
    goreSide: 30,        // 들이받기 옆 최대 피해
    goreBack: 25,        // 들이받기 뒤 최대 피해
    knock: 260,
    windup: 0.45,        // 뒤로 물러남(앞 75%) + 머리 낮춤
    strike: 0.3,         // 짧은 돌진, 끝에서 머리 쳐올리며 판정
    recover: 0.5,
    backSpeed: 70,       // 물러나는 속도 (약 0.8H)
    lungeSpeed: 150,     // 짧은 돌진 속도
    goreCooldown: 0.5,
    chargeMin: 2.4,      // ×H, 이보다 멀면 돌진 준비
    chargeRange: 20,     // ×H, 이 안이면 돌진
    aimTime: 0.8,        // 땅 긁으며 노려보기(초)
    chargeSpeed: 240,    // px/s 돌진 최고 속도 (고릴라 질주 160보다 빠름)
    chargeAccel: 380,    // 가속
    turnRate: 0.9,       // rad/s 돌진 중 방향 전환 (느림)
    chargeMax: 8,        // ×H, 최소 돌진 거리 (목표까지 거리 + 3H와 비교해 큰 쪽)
    overrun: 1.5,        // ×H, 목표를 이만큼 지나치면 멈춤
    brakeDecel: 300,     // 미끄러지며 멈춤
    restTime: 1.1,       // 멈춘 뒤 숨 고르기(초)
    cooldown: 0.9,       // 다음 돌진까지
    chargeDamage: 70,    // 사람 외(고릴라 등)에게 뿔 정면 피해 (최고 속도 기준)
    chargeKnock: 520,
    chargeKillKnock: 1400, // 뿔에 받쳐 즉사할 때 날아가는 힘 (일반 520의 약 2.7배)
    chargeStun: 1.2,
    hornW: 0.2,          // ×H, 뿔 정면 판정 반폭 (여기 걸린 사람: 솔져·바이킹 즉사, 탱커 규칙)
    sideW: 0.28,         // ×H, 몸통 옆 판정 반폭 (스치면 옆으로 튕김)
    tankerKill: 0.9,     // 탱커 뿔 정면: 방패 날아가며 90% 즉사, 나머지 기절 (사용자 지정)
    tankerStun: 3.0,
    sideDamage: 50,      // 몸통 옆에 스친 적 (솔져 체력 절반, 사용자: 꽤 아프게)
    sideKnock: 300,
    sideStun: 1.0,
    hornSlow: 0.85,      // 뿔로 한 명 받을 때마다 속도 ×0.85
    sideSlow: 0.95,      // 옆으로 튕길 때마다 ×0.95
    minHorn: 3,          // 빽빽한 무리에서도 뿔로 최소 3명까지는 받고 나서야 멈출 수 있음 (사용자 지정)
    stopSpeed: 0.5,      // 최고 속도의 절반 아래로 떨어지면 돌진 멈춤
    stopMass: 2.5,       // 이 이상 무거운 상대(탱커·고릴라)에 부딪히면 멈춤
    shieldBonus: 1,      // 탱커 방패에 막히면 금 1회 추가
    spring: { f: 1.6, z: 0.55 },
    colors: { body: '#8e8a86', far: '#6f6b68', horn: '#d8cfbe' },
  },
  dog: {
    fireResist: 0.25,
    burn: { time: 4.5, pct: 0.09, charTime: 1.5, panic: 1, look: 'soot' },   // 털은 안 벗기고 그을림+연기, 미친 듯이 뛰어다님
    name: '들개',
    swarm: true,         // 수가 많은 약한 유닛: 고릴라 처치 회복 약화
    height: 31,          // 어깨 높이 (시안 34에서 9% 축소, 사용자 지정). 한 번 배치에 3마리
    hp: 42,
    mass: 0.6,
    speed: 70,           // px/s 걷기·간 보기
    runSpeed: 200,       // 달리기 (고릴라 질주 160보다 25% 빠름, 사용자 지정)
    accel: 700,
    decel: 500,
    radius: 0.42,        // ×H
    range: 0.5,          // ×H, 덤벼들기 시작 거리 (몸 반경 + 상대 반경에 더함)
    damage: 13,
    knock: 70,
    biteStun: 0.15,
    windup: 0.18,        // 웅크림
    strike: 0.22,        // 도약
    recover: 0.3,
    cooldown: 0.55,
    leapSpeed: 260,
    retreatSpeed: 110,   // px/s, 물고 나서 뒤로 빠지는 속도
    kiteGap: 0.9,        // ×H, 쿨다운 동안 벌리는 최대 거리 (공격 시각엔 사거리로 복귀)
    kiteApproach: 70,   // px/s, 다시 다가오는 속도
    apeSurvive: 0.25,    // 풀피 들개는 고릴라 한 방에 안 죽고 최대체력의 이만큼 남음
    dodge: 0.2,          // 총알 회피 확률 (사용자 요청으로 0.35→0.2)
    dodgeKick: 140,
    packR: 4,            // ×H, 무리로 보는 반경
    packMin: 3,          // 이 이상 모이면 한꺼번에 덤빔
    packHold: 2.5,       // 한 번 덤비기 시작하면 무리가 줄어도 이 시간(초) 동안은 계속
    stalkR: 3.2,         // ×H, 무리가 덜 모였을 땐 이 거리에서 맴돎
    flankR: 0.9,         // ×H, 방패병 등 뒤로 돌아갈 거리
    ringSlow: 30,        // px/s, 목표가 이보다 느리면 3마리 이상일 때 둘러쌈
    fleeNear: 8,         // ×H, 혼자일 때 적이 이 안이면 도망
    fleeSafe: 11,        // ×H, 이만큼 벌어지면 멈춰서 경계(서성임)
    fleeTurn: 5,         // rad/s, 도망 방향 꺾는 속도 (지그재그 방지)
    fleeMax: 5,          // 혼자 버틴 시간(초)이 이만큼 되면 돌아서서 덤빔
    braveTime: 6,        // 그 뒤 이 시간 동안은 다시 안 도망
    rhinoSee: 0.75,     // 초, 돌진에 부딪히기 이만큼 전이면 옆으로 튐
    rhinoDodgeK: 0.85,   // 회피 속도 (달리기 배수)
    rhinoEvade: [0.3, 0.6], // 코뿔소 뿔 정면/몸통 옆에 닿는 순간 펄쩍 피할 확률
    rhinoMiss: 0.08,
    vsRhino: 0.8,        // 코뿔소 물 때 피해 배수 (회피가 좋아져 코뿔소가 너무 죽지 않게)    // 늦게 반응해서 받힐 확률
    spring: { f: 3.5, z: 0.45 },
    colors: [
      { body: '#b48a5a', far: '#8a6640', back: '#6e5236', belly: '#dcc5a0' },   // 황갈
      { body: '#6f6a65', far: '#54504c', back: '#3a3734', belly: '#b3aca1' },   // 어두운 회색
      { body: '#a5703f', far: '#7c522c', back: '#3d3a36', belly: '#e0cfae' },   // 적갈+검은 등
    ],
  },
  chicken: {
    soul: 2,             // 악령 하나에 필요한 영혼 수 (사용자 지정: 닭 2마리당 악령 하나). 안 적으면 1, 0이면 영혼 없음
    fireResist: 0.03,     // 한 방에 죽지 않고 잠깐 타면서 깃털이 빠짐
    burn: { time: 4.5, pct: 0.12, charTime: 1.2, panic: 1, look: 'raw' },    // 깃털이 빠지며 생닭 모습
    name: '닭',
    swarm: true,
    look: 2,             // 외형 시안 번호 (1 = 날렵, 2 = 통통)
    height: 19,          // 등 높이 (볏까지 약 1.7배). 한 번 배치에 7마리
    hp: 10,              // 한 방
    mass: 0.3,
    speed: 60,
    runSpeed: 130,
    accel: 500,
    decel: 700,
    radius: 0.4,
    personal: 1.6,       // 닭끼리 거리(×등 높이). 겹치면 스르륵 밀어냄, 싸우는 중엔 70%
    range: 0.12,
    damage: 3,           // 약한 쪼기 (스턴락 없음; 붙은 10~25마리가 동시에 쪼고, 고릴라 범위 공격에 한 번에 여럿 죽음)
    knock: 15,
    windup: 0.09,
    strike: 0.12,
    recover: 0.15,
    cooldown: 0.75,
    spring: { f: 4, z: 0.4 },
    colors: [
      { body: '#f4f0e6', far: '#d6cfbf', wing: '#e3dccb', comb: '#d8433a', beak: '#eaa83a', leg: '#e0a030', legFar: '#b98424' },   // 흰 닭
      { body: '#b9723f', far: '#8f5329', wing: '#9a5a2e', comb: '#d8433a', beak: '#eaa83a', leg: '#e0a030', legFar: '#b98424' },   // 갈색 닭
      { body: '#5e554d', far: '#3f3832', wing: '#463f38', comb: '#d8433a', beak: '#eaa83a', leg: '#e0a030', legFar: '#b98424' },   // 검은 닭
    ],
  },
  dragon: {
    soul: 0,             // 악령이 되면 너무 강해서 되살릴 수 없음
    fireMode: 'immune',
    name: '드래곤',
    bigUnit: { y: 2.35, w: 1.2 },   // 빅유닛: 피격 시 머리 위 체력바 (뿔·접은 날개와 안 겹치게)
    height: 62,          // 기준 길이 R (사용자: 78에서 20% 축소). 등 높이 약 0.9R, 몸길이(꼬리 끝~머리) 약 4.5R
    hp: 1070,
    stretchX: 2.2,       // 충돌 타원의 가로 배율 (몸이 길어서 다른 유닛이 몸 밑에 겹치지 않게)
    mass: 25,            // 아주 무거움: 다른 유닛에 밀리지 않고, 맞아도 거의 안 밀림
    speed: 66,           // px/s 걷기 (날지 않음)
    lightArmor: 0.25,   // 총알 등 가벼운 공격 피해 배수 (비늘)
    armor: 0.65,         // 그 밖의 공격 피해 배수 (방어력)
    accel: 130,
    decel: 230,
    radius: 0.62,        // ×H
    cooldown: 0.6,       // 공격 사이 쉬는 시간
    biteRange: 1.75,     // ×H, 몸 중심에서 입까지 닿는 거리
    fireMin: 2.1,        // ×H, 이보다 가까우면 불 대신 물기
    fireMax: 6.5,        // ×H, 이 안이면 불을 뿜음
    fireCooldown: 3.0,
    tailR: 2.3,          // ×H, 꼬리 감지 반경 (엉덩이 기준)
    fire: { windup: 0.5, strike: 3.0, recover: 0.4, len: 5.0, tick: 0.1, damage: 12, knock: 40, fear: 9, rate: 300 },   // 불: 초당 파티클 수 rate, len ×H
    tail: { windup: 0.5, strike: 0.18, recover: 0.55, reach: 2.3, damage: 50, knock: 1300, stun: 0.8, cooldown: 1.3 },
    bite: { windup: 0.4, strike: 0.12, recover: 0.5, damage: 82, knock: 220, stun: 0.5, cooldown: 0.66 },   // cooldown: 물기 뒤 쉬는 시간 (기본 0.6의 +10%)
    flyDist: 5.5,          // ×H, 목표가 이보다 멀면 날아서 다가감
    landDist: 3.6,       // ×H, 이 거리까지 다가가면 내려앉음
    flySpeed: 300,       // px/s 비행 속도 (걷기 66의 약 5.7배, 이전 150의 2.5배)
    flyAccel: 520,
    land: { r: 2.3, damage: 40, knock: 700, stun: 0.7 },   // 착지 충격: 반경 ×H, 바깥으로 밀어냄
    flyAlt: 1.5,         // ×H, 순항 높이
    takeoffTime: 0.8,
    flyMax: 4,          // 초, 한 번에 나는 최대 시간
    flyCooldown: 4,      // 착지 후 다시 날기까지
    raidEarly: 1.5,      // 초, 멀리서 쏘는 무리·다친 적을 치러 갈 땐 이만큼 일찍 날 수 있음
    iconScale: 0.4,
    spring: { f: 1.6, z: 0.5 },
    colors: { body: '#42424c', far: '#2b2b33', wing: '#b0293d', wingFar: '#6e1826', spike: '#15151a', horn: '#ece0bf', eye: '#c9c2ea' },
  },
  eagle: {
    fireResist: 0.35,
    burn: { time: 4, pct: 0.1, charTime: 1.6, panic: 0.4, look: 'soot' },
    name: '독수리',
    flies: true,
    height: 44,          // 앉은 키 (사람 60의 약 3/4). 날개를 펴면 폭이 약 3.2H
    hp: 62,
    mass: 0.8,
    radius: 0.34,        // ×H
    ring: 0.6,           // ×H, 팀 링 (앉으면 꼬리에 가려져서 몸 반경보다 크게)
    speed: 215,          // px/s 하늘에서 도는 속도
    turn: 3.1,           // rad/s
    cruise: 112,         // px, 나는 높이
    lowAlt: 72,          // px, 이보다 낮게 덮칠 땐 근접 공격에도 맞음
    evade: 0.45,         // 나는 동안 총알·화살이 비켜 갈 확률
    diveMin: 2.2,        // ×H, 이만큼은 떨어져야 내리꽂기 시작
    diveMax: 6.5,        // ×H
    diveSpeed: 430,
    diveTurn: 3.4,       // rad/s, 내리꽂는 동안 방향 전환 (빠르게 옆으로 피하면 놓침)
    grab: 6,             // 낚아채는 순간 피해 (떨어질 때 피해는 core/Lift.js)
    damage: 15,          // 못 드는 적을 할퀼 때
    knock: 90,
    cooldown: 0.9,       // 다음 내리꽂기까지
    carrySpeed: 175,
    lift: 105,           // px/s, 적을 들고 올라가는 속도
    dropAlt: 158,        // px, 이 높이에서 떨어뜨림
    carryMax: 2.4,       // 초
    stamina: 9,          // 초, 한 번에 나는 시간
    rest: 2.6,           // 초, 땅에서 다 회복하는 시간
    restMin: 0.9,        // 초, 적이 와도 이만큼은 못 뜸
    alarm: 2.9,          // ×H, 쉬는 중 이 안에 적이 오면 달아남
    iconScale: 1,
    colors: {
      body: '#5a3f2e', thigh: '#4c3527', wing: '#6e4e38', quill: '#3f2c21', under: '#352519', underCov: '#54392a', tail: '#f1ede2', head: '#f6f3ea',
      beak: '#f2b233', beakD: '#d9962a', cere: '#ffd05c', leg: '#eab02e', iris: '#ffd84a',
    },
  },
  soulmage: {
    soul: 0,
    fireResist: 0.4,
    name: '영혼 주술사',
    ranged: true,        // 방패병 호위 대상
    height: 66,          // 발밑~머리뼈 (뿔은 이보다 위로 나옴). 솔져(60)보다 조금 큼
    hover: 0.045,        // ×H, 떠 있는 높이
    hp: 70,
    mass: 1,
    speed: 40,           // px/s 느림 (솔져 52)
    accel: 150,
    decel: 170,
    radius: 0.3,         // ×H
    range: 9,            // ×H, 이 거리까지만 다가감 (혼불 사거리)
    nearR: 4.5,          // ×H, 적이 이 안이면 물러남
    nearFar: 6,
    nearSpeed: 1.3,
    tooClose: 1.4,       // ×H, 붙잡혔을 땐
    closeMax: 0.8,       //  이만큼(초) 벗어나지 못하면 그냥 쏨
    bolt: { damage: 9, knock: 25, speed: 330, windup: 0.4, strike: 0.12, recover: 0.4, cooldown: 1.3 },   // 혼불 (약함)
    // 되살리기: 한 번에 load만큼. weight = 유닛별 무게 (없으면 1)
    raise: { windup: 0.55, strike: 0.15, recover: 0.4, cooldown: 0.5, load: 1, weight: { chicken: 0.25, dog: 0.34, soldier: 0.5, grenadier: 0.5 } },
    raiseMove: 0.35,     // 되살리는 동안 이동 속도 배수
    wraithHp: 0.5,       // 악령 체력 (원래 최대 체력의)
    wraithTime: 15,      // 악령이 사라지기까지 (초)
    wraithRise: 0.7,     // 땅에서 솟아오르는 시간
    spring: { f: 2.4, z: 0.6 },
    colors: {
      robe: '#5b4636', robeFar: '#45352a', sleeve: '#5b4636', fur: '#a8977c', bone: '#e9e0c8', antler: '#dccfae', antlerFar: '#b3a582',
      hand: '#a08c78', handFar: '#83715f', wood: '#6d5238',
    },
  },
  dummy: {
    soul: 0,
    name: '허수아비',
    height: 48,          // 사람 크기 기준 (고릴라가 사람의 약 1.5배)
    hp: 90,
    mass: 1,
    radius: 0.32,
    hat: '#d9a441',
  },
};

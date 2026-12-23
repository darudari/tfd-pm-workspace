/* 대시보드 탭: 첫 화면 BM 반응 비교(#dash), 플레이 노트(#play), 판단 노트(#fdpm), Steam 탭(#steam), 넥슨 탭(#nexon).
   리뷰와 업데이트 수치는 수집 결과에서 계산한다. AI 제안과 직접 입력한 검토 일정은 구분한다. */
(function () {
  const $ = id => document.getElementById(id);
  const view = $('view-dash');
  if (!view) return;

  // 직접 작성하는 검토 일정. 공지된 패치일과 구분한다.
  const tasks = [
    ['2026-12-22', '윈터 패스 반응 1주 정리', true],
    ['2026-12-29', '장비 획득 보장 기준 3안 비교'],
    ['2027-01-07', '패스 무료 보상 비중 검토'],
    ['2027-01-14', '한국어·중국어 FAQ 점검'],
  ];
  const safe = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- 대시보드 첫 화면 'BM 반응 비교' (#dash). 다른 회사 사업 PM이 읽는 화면 (2026-12-22 지민 결정)
  // 과거 사례 해설과 자동 갱신되는 지표를 구분한다.
  const BM = {
    title: '접속 현황과 스팀 리뷰 반응',
    follow: ['외형만 담은 상품', '퍼디 1.4.4 판타지 외형 번들 {tfd144} · 배그 IVE 협업 스킨 {ive}'],
    avoid: ['확률·성장 이벤트와 유료 상품을 같은 날 출시', '성장 경쟁이 있는 게임에서는 확률을 판매하는 것으로 받아들여질 수 있다. 퍼디 1.4.5 {tfd145}, 비추천 리뷰 중 과금 언급 5% → 23%.'],
    ours: ['성능 관련 상품은 확률 이벤트와 다른 주에 출시한다', '유료 상품은 외형부터 시작한다. 퍼디는 2주 차이로 {tfd144}, {tfd145}.'],
    // 1.4.4·1.4.5 무엇을 팔았나: Steam 공지 Patch 1.4.4(2026-10-01, 스킨·등 장식·등장 효과·UI 테마) · reports.json 1.4.5
    pair: [['1.4.4', '스킨·등 장식·등장 효과 등', '외형 번들만'], ['1.4.5', '초월 무기 획득률 부스트', '+ 유료 할로윈 패스']],
    mixNote: '외형 언급이 많은 게임은 외형 상품이 받아들여질 여지가 클 수 있다. 퍼디는 외형의 가격과 노출에 대한 불만도 함께 있다.',
    // 배그 주술회전 협업(2026-09-10): data/competitors/daily_578080.csv 하루 리뷰 수·비추천 (평소 = 9/1~9/9)
    odd: { title: '배그 주술회전 협업', steps: [['9/10', '#6fb0ff', '출시일 리뷰 897건, 평소의 약 2.5배'], ['9/11~12', '#ff7a59', '비추천 37~38%, 평소 30% 안팎'], ['9/18~', '#5d6475', '대회 논란으로 비추천 90%대']],
      check: '확인할 것: 9/11~12 비추천 리뷰에 판매 방식(뽑기·가격) 이야기가 있었나. 같은 배그 IVE 협업은 {ive}였다.' },
  };
  const BMCAT = { '협업 스킨': '협업 스킨', '한정 번들': '한정 번들·상점', '한정 상점': '한정 번들·상점', '이벤트 패스': '이벤트 패스', '시즌 시작': '시즌 시작' };
  const BMCOL = { '퍼스트 디센던트': '#f5b544', PUBG: '#6fb0ff', 'Apex Legends': '#ff7a59', Warframe: '#b48cff', 'THE FINALS': '#34c38f' };
  const BMNAME = { '퍼스트 디센던트': '퍼스트 디센던트', PUBG: '배틀그라운드', 'Apex Legends': '에이펙스 레전드', Warframe: '워프레임', 'THE FINALS': '더 파이널스' };
  const BMLAB = { 'Black Market 2026': '블랙마켓', '주술회전 협업': '주술회전', 'IVE 협업': 'IVE', '스트리트 파이터 6 협업': '스파6', '고질라 협업 + 이벤트 패스': '고질라', '시즌 11': 'S11', '시즌 12 대형 개편': 'S12', 'Styanax 프라임 + Jade Shadows': 'Styanax', 'Citrine 프라임 + Iceblade': 'Citrine', '업데이트 1.4.4': '1.4.4', '업데이트 1.4.5': '1.4.5' };

  // ---------- 직접 플레이(#play): 새로 본 것은 notes 맨 위에 한 덩어리씩 더한다. BM·이벤트만 (shop·pass·event)
  const PLAY = {
    kinds: { shop: '상점', pass: '패스', event: '이벤트', grow: '성장', fight: '전투', guide: '안내' },
    groups: [['상점·패스·이벤트', ['shop', 'pass', 'event']], ['성장·전투·안내', ['grow', 'fight', 'guide']]],
    notes: [
      { k: 'pass', wide: true, where: '배틀패스 메인 화면', t: '배틀패스 진행 현황', img: 'progress.jpg', alt: '패스 9레벨, 도전 진행도, 업그레이드 버튼이 있는 배틀패스 화면',
        saw: '배틀패스는 캐릭터 레벨 1부터 열려 있다. 패스 레벨, 도전 진행도, 유료 혜택이 한 화면에 나온다.',
        me: '지금 레벨에서 업그레이드하면 바로 받는 보상을 버튼 옆에 보여 준다.' },
      { k: 'pass', where: '배틀패스 구매 화면', t: '배틀패스 3단계 가격', img: 'pass.jpg', alt: '프리미엄 500, 얼티밋 1,000, 얼티밋 번들 2,000칼리버 구매 화면',
        saw: '프리미엄 500, 얼티밋 1,000, 얼티밋 번들 2,000칼리버. 번들은 정가 3,000에서 할인하며 25레벨을 포함한다. 프리미엄은 520칼리버(10,800원)로 살 수 있고, 패스 레벨을 올리면 최대 300칼리버를 돌려받는다.',
        good: '단계마다 더해지는 혜택을 한 화면에서 비교할 수 있다.',
        me: '혜택 아이콘 옆에 이름을 함께 보여 준다.' },
      { k: 'shop', where: '상점 · 한정 번들', t: '한정 번들 할인', img: 'bundle.jpg', alt: '할인 중인 한정 번들 6종',
        saw: '한정 번들 6종을 20~41% 할인한다. 스킨 2세트 번들은 20%, 6세트인 첫눈 축제 번들은 41%로 5,100에서 2,990칼리버가 된다.',
        good: '정가, 할인가, 남은 기간을 카드 한 장에서 확인할 수 있다.',
        me: '할인율을 숫자로 표시하고, 이미 가진 구성품만큼 가격을 뺀다.' },
      { k: 'pass', where: '배틀패스 · 일일 도전', t: '일일 도전 보너스', img: 'daily.jpg', alt: '일일 도전 6개와 보너스 경험치',
        saw: '하루 도전은 6개다. 보너스 경험치는 2개째 80,000, 4개째 60,000, 6개째 30,000이다.',
        good: '보너스의 47%를 2개째에 받아, 짧게 접속해도 진행이 쌓인다.',
        me: '2개를 끝낸 직후 패스 레벨이 얼마나 올랐는지 보여 준다.' },
      { k: 'event', where: '로비 · 이벤트 목록', t: '누적 구매 이벤트', img: 'collect.jpg', alt: '겨울 콜렉션 누적 구매 이벤트 설명',
        saw: '겨울 스킨 3개 테마의 주요 스킨 10세트를 모두 가지면 1,000칼리버 할인 쿠폰을 준다. 번들 3개로 모으면 6,140칼리버(약 12만~14만 원)이고, 쿠폰은 한정 번들에만 쓸 수 있다.',
        good: '대상 스킨 목록을 이벤트 창에서 바로 확인할 수 있다.',
        me: '3세트, 6세트, 10세트로 보상을 나눠 중간 구매에도 혜택을 준다.' },
      { k: 'event', seconds: 1472, t: '출석 이벤트', img: 'event.jpg', alt: '본부 도착 직후 열린 출석 이벤트 화면',
        saw: '본부에 도착하면 열린다. 1일차 보상을 받고, 우편과 퀘스트 안내가 함께 나온다. 49일 동안 49일치 보상을 주며, 42일차 보상은 이네즈 스킨이다.',
        good: '첫 임무 중에는 이벤트 창이 없어 조작과 전투에 집중할 수 있다.',
        me: '퀘스트 안내가 끝난 뒤 이벤트를 보여 주고, 늦게 시작한 유저에게는 따라잡기 출석을 준다.' },
      { k: 'event', seconds: 1481, t: '부스트 패스', img: 'boost.jpg', alt: '부스트 패스 설명 화면',
        saw: '얼티밋 버니를 키우는 법을 익히는 성장 지원 이벤트다. 대상은 마스터리 랭크 20 이하다.',
        good: '첫 임무에 나온 버니와 이어지는 캐릭터를 목표로 보여 준다. 쓰던 빌드는 따로 저장하라고 미리 안내한다.',
        me: '첫 단계 보상을 먼저 보여 준다.' },
      { k: 'shop', official: true, where: '공식 상점 · 초보자', t: '첫 결제 상품', fig: 'first',
        saw: '얼티밋 계승자는 단품 2,200칼리버다. 얼티밋 프레이나 스타터 번들은 펫과 부스트를 더해 490칼리버이고, 계정당 한 번 살 수 있다.',
        me: '첫 구매 뒤에는 500~1,000칼리버 상품을 이어서 추천한다.' },
      { k: 'shop', official: true, where: '공식 상점 · 초보자', t: '신규 유저 7일 한정 번들', fig: 'week',
        saw: '신규 번들 8종은 계정을 만든 지 7일 안에만 살 수 있다. 가격은 1,290~3,900칼리버다.',
        me: '계정 생성일 대신 첫 본부 도착이나 캐릭터 레벨을 기준으로 판매 기간을 시작한다.' },
      { k: 'pass', official: true, where: '공식 안내 · 윈터 패스', t: '윈터 패스 스킨 보상', fig: 'winter',
        saw: '15레벨과 50레벨에서 머리 스킨은 무료, 같은 테마의 몸 스킨은 프리미엄 보상이다. 프리미엄은 1,000칼리버다.',
        me: '무료 보상만으로 완성되는 스킨 세트를 하나 넣는다.' },
      { k: 'event', official: true, where: '공식 안내 · 홀리데이 이벤트', t: '이벤트 간 연결', fig: 'loop',
        saw: '다이스 런 임무에 홀리데이 상점 이용이 있고, 다이스 런 보상으로 상점 토큰을 준다. 적 처치로 얻는 토큰은 하루 1,000개까지다.',
        me: '두 이벤트의 오늘 할 일과 토큰 수를 한 화면에 보여 준다.' },
      { k: 'grow', where: '킹스턴 · 첫 임무 완료', t: '스킬 해금 순서', img: 'unlock.jpg', alt: '임무 완료 배너와 함께 두 번째 스킬이 열리는 화면',
        saw: '레벨 4, 6, 7에 스킬이 하나씩 열린다. 임무 1, 2, 3을 완료한 순간과 겹친다.',
        me: '완료 배너가 사라진 뒤 새 스킬을 따로 알려 준다.' },
      { k: 'grow', where: '인벤토리 · 추천 장비', t: '초반 무료 장비 지급', img: 'gear.jpg', alt: 'DPS가 2,682에서 19,685로 오르는 추천 장비 장착 창',
        saw: '레벨 10에 추천 장비로 바꾸면 DPS가 2,682에서 19,685로 7.3배 오르고, 무기 강화 기능은 아직 잠겨 있다. 레벨 30에는 레벨 40 무기를 받아 무기별 DPS가 다시 3배 이상이 된다.',
        me: '성장 상품은 무기 강화가 열린 뒤에 보여 준다.' },
      { k: 'grow', where: '인벤토리 · 반응로', t: '반응로 장착 비교', img: 'reactor.jpg', alt: '스킬 위력이 237 오르는 반응로 비교 창',
        saw: '반응로를 고르면 스킬 위력이 99에서 336으로 오르는 것을 초록 화살표로 보여 준다. 모듈 창에는 효과만 나온다.',
        me: '모듈 창에도 장착 전후 수치를 보여 준다.' },
      { k: 'grow', where: '잠든 계곡 · 임무 완료', t: '한 번에 오른 9레벨', img: 'level.jpg', alt: '레벨 28 달성과 함께 네 스킬이 Lv.4로 오른 화면',
        saw: '경험치 부스트를 쓰고 임무를 완료하자 레벨이 19에서 28로 올랐다. 스킬 4개도 동시에 Lv.4가 됐다.',
        me: '임무 결과 화면에 레벨이 오르며 달라진 능력을 정리해 준다.' },
      { k: 'grow', where: '인벤토리 · 외장 부품', t: '외장 부품 세트 효과', img: 'setbonus.jpg', alt: '숙련 사수 4개 세트 효과 화면',
        saw: '숙련 사수 4개를 모으면 총기 치명타 확률, 총기 공격력, 약점 배율이 오른다. 세트 효과가 모두 총기에 붙는다.',
        me: '스킬을 자주 쓰는 유저에게는 스킬 세트를 먼저 추천한다.' },
      { k: 'grow', where: '알비온 · 연구소', t: '두 번째 캐릭터 버니', img: 'bunny.jpg', alt: '버니를 사용할 수 있게 된 화면',
        saw: '재료를 모으면 버니 연구는 9초 만에 끝난다. 같은 화면의 모네는 13시간 36분, 얼티밋 헤일리는 30시간이 걸린다.',
        me: '버니를 얻은 직후 바로 써 볼 수 있는 짧은 임무를 준다.' },
      { k: 'grow', where: '인벤토리 · 모듈', t: '모듈 강화와 추천 장착', img: 'module.jpg', alt: '추천 모듈 장착 버튼이 있는 무기 모듈 화면',
        saw: '교육에서 처음 강화한 모듈의 수치는 0.225에서 0.242로 오른다. 모듈 화면에는 자동으로 끼워 주는 추천 장착 버튼이 있다.',
        me: '첫 강화 재료를 넉넉히 주고, 강화 전후 전투력을 함께 보여 준다.' },
      { k: 'fight', where: '킹스턴 · 통신 중계기', t: '60초 방어 임무', img: 'defend.jpg', alt: '남은 시간 23초, 장치 내구도 66%인 방어 임무 화면',
        saw: '장치 내구도가 58%까지 떨어졌지만 캐릭터 체력은 줄지 않았다. 30명 중 10명을 처치하고 시간을 버텨 성공했다.',
        me: '처치 수에 따라 추가 보상을 준다.' },
      { k: 'fight', where: '무너진 극장 · 야전 발전시설', t: '6단계 전장 임무', img: 'generator.jpg', alt: '발전기에 폭탄을 붙이는 임무 화면',
        saw: '적 처치, 폭탄 운반, 발전기 파괴, 정예병 처치까지 6단계를 4분 36초에 완료했다. 발전기 A와 B의 진행 방식은 같다.',
        me: '발전기 B에는 다른 적이나 목표를 넣는다.' },
      { k: 'fight', where: '레픽 · 과출력 스킬', t: '스킬 지속 시간 표시', img: 'skill.jpg', alt: '과출력 효과의 시작, 종료 직전, 재사용 가능, 종료 화면',
        saw: '과출력 효과는 약 11초 이어지고, 약 10초 반 뒤에 다시 쓸 수 있다. 끝나기 직전 아이콘이 주황색으로 깜빡인다.',
        me: '조준점 가까이에 남은 시간을 보여 준다.' },
      { k: 'fight', where: '잠든 계곡 · 첫 보스', t: '보스 면역 해제', img: 'boss.jpg', alt: '보스와 부하들이 하얀 선으로 이어진 면역 상태 화면',
        saw: '약 52초의 보스전 중 약 40초가 면역이었다. 도움말은 약점 공략을 안내했지만, 면역은 선으로 이어진 부하가 맞았을 때 풀렸다. 다음 보스 카론도 선이 모두 사라지자 면역이 풀렸다.',
        me: '보스 체력 막대 아래에 면역 해제 조건을 보여 준다.' },
      { k: 'fight', where: '레픽 · 견인 수류탄', t: '스킬 조합', img: 'combo.jpg', alt: '견인 수류탄이 적을 한곳으로 끌어모으는 화면',
        saw: '견인 수류탄으로 적 5명을 모은 뒤 수류탄 투척으로 한꺼번에 처치했다.',
        me: '스킬을 처음 얻을 때 함께 쓰기 좋은 스킬을 알려 준다.' },
      { k: 'fight', where: '침투 작전 · 전장 임무', t: '임무별 전투 구성', img: 'stages.jpg', alt: '매지스터 연구지에서 목표 대상 19명 중 11명을 처치한 화면',
        saw: '임무 3개에 전투 단계가 15번 나온다. 대부분 정해진 수의 적을 처치하는 방식이다.',
        me: '처치 단계 일부를 퍼즐이나 운반 목표로 바꾼다.' },
      { k: 'fight', where: '불모지 · 벌거스 전략 초소', t: '임무 구역 이탈', img: 'leave.jpg', alt: '임무 구역 이탈로 5초 뒤 실패한다는 경고 화면',
        saw: '초소 임무를 완료하면 근처에서 새 판이 다시 시작된다. 적에게 쓰러진 적은 없지만, 구역을 벗어나 두 번 실패했다.',
        me: '새 판은 참여 버튼을 누른 유저에게만 시작하고, 구역 경계를 바닥에 표시한다.' },
      { k: 'guide', where: '무너진 극장 · 임무 시작', t: '구역과 임무 이름', img: 'zone.jpg', alt: '퀘스트 목록과 벌거스 야전 발전시설 임무 창',
        saw: '퀘스트에는 구역 이름 ‘무너진 극장’, 임무 창에는 시설 이름 ‘벌거스 야전 발전시설’이 나온다.',
        me: '임무 창에 구역 이름과 연결된 퀘스트를 함께 보여 준다.' },
      { k: 'guide', where: '인벤토리 · 마스터리 랭크', t: '랭크 업 안내', img: 'rank.jpg', alt: '마스터리 랭크 1부터 5까지의 혜택 화면',
        saw: '‘랭크 업 가능’ 알림이 먼저 뜨지만, 메인 퀘스트를 끝낸 뒤 ‘태초의 손’에서 올릴 수 있다. 혜택 화면에는 올리는 버튼이 없다. 이후 쌓인 경험치로 랭크 2에서 6까지 연달아 올렸다.',
        me: '랭크를 올릴 수 있을 때 알림을 띄우고, 올리는 장소로 안내한다.' },
      { k: 'guide', where: '알비온 · 새 지역 해금', t: '새 지역 진입 과정', img: 'region.jpg', alt: '신규 필드 불모지가 열린 본부 화면',
        saw: '불모지, 버니, 마스터리 랭크 6이 본부에 머문 약 10분 동안 전투 없이 차례로 열렸다.',
        me: '불모지를 연 뒤 첫 임무를 먼저 하고, 연구와 랭크는 다음 본부 방문 때 안내한다.' },
      { k: 'guide', where: '인벤토리 · 무기', t: '장비 분해 방법', img: 'salvage.jpg', alt: '잡동사니로 지정한 무기 목록과 분해 버튼',
        saw: '무기를 잡동사니로 지정해야 분해 버튼이 켜진다. 지정한 무기 26개를 한 번에 분해했다.',
        me: '무기를 고르면 바로 분해할 수 있는 버튼을 함께 보여 준다.' },
    ],
  };
  // 게임 화면 사진 대신 공식 가격·보상 구조를 그림으로 보여 주는 카드
  const FIG = (() => {
    const t = (x, y, s, size = 20, color = '#e9ecf2', extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${extra}>${s}</text>`;
    const box = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}" ${extra}/>`;
    const mid = 'text-anchor="middle"', bold = 'font-weight="800"', end = 'text-anchor="end"';
    const svg = (label, body) => `<svg class="ds-fig" viewBox="0 0 640 360" role="img" aria-label="${label}">${body}</svg>`;
    const week = [['이네즈 · 세레나 스킨', 1290], ['비에사 · 버니 · 밸비 스킨', 1690], ['글레이 스킨', 1890], ['계승자 스타터', 2400], ['계승자 스페셜', 3900]];
    const skin = (y, lv) => t(40, y + 50, lv, 22, '#aeb5c3', bold) + box(150, y, 210, 84, '#1f3a33') + t(255, y + 51, '머리 스킨', 22, '#e9ecf2', mid + ' ' + bold)
      + box(390, y, 210, 84, '#3b2d12') + t(495, y + 51, '몸 스킨', 22, '#e9ecf2', mid + ' ' + bold);
    return {
      first: svg('얼티밋 계승자 단품 2,200칼리버, 얼티밋 프레이나 스타터 번들 490칼리버', t(40, 74, '얼티밋 계승자 단품', 20, '#aeb5c3') + box(40, 90, 440, 54, '#4a5368') + t(600, 127, '2,200', 30, '#e9ecf2', end + ' ' + bold)
        + t(40, 206, '얼티밋 프레이나 스타터 번들', 20, '#aeb5c3') + box(40, 222, 98, 54, '#f5b544') + t(158, 259, '78% 할인', 24, '#ffce72', bold) + t(600, 259, '490', 30, '#ffce72', end + ' ' + bold) + t(600, 326, '단위: 칼리버', 16, '#8a93a5', end)),
      week: svg('계정 생성 7일 이내에 살 수 있는 신규 번들 가격', week.map(([n, v], i) => t(40, 62 + i * 58, n, 19, '#c9cfdb') + box(290, 40 + i * 58, v / 3900 * 220, 32, '#98c4ff') + t(600, 64 + i * 58, v.toLocaleString('ko-KR'), 22, '#e9ecf2', end + ' ' + bold)).join('') + t(600, 334, '단위: 칼리버', 16, '#8a93a5', end)),
      winter: svg('윈터 패스 15레벨과 50레벨의 무료 머리 스킨과 프리미엄 몸 스킨', t(255, 66, '무료', 20, '#34c38f', mid + ' ' + bold) + t(495, 66, '프리미엄', 20, '#ffce72', mid + ' ' + bold) + skin(88, 'Lv.15') + skin(204, 'Lv.50')),
      loop: svg('다이스 런과 홀리데이 상점이 서로 이어지는 구조', box(40, 126, 210, 108, '#1b2a44') + t(145, 188, '다이스 런', 24, '#e9ecf2', mid + ' ' + bold) + box(390, 126, 210, 108, '#3b2d12') + t(495, 188, '홀리데이 상점', 24, '#e9ecf2', mid + ' ' + bold)
        + '<path d="M145 112C190 46 450 46 495 112" fill="none" stroke="#98c4ff" stroke-width="3"/><path d="M487 98l8 16 8-16" fill="none" stroke="#98c4ff" stroke-width="3"/>' + t(320, 48, '보상: 상점 토큰', 20, '#98c4ff', mid + ' ' + bold)
        + '<path d="M495 248C450 314 190 314 145 248" fill="none" stroke="#ffce72" stroke-width="3"/><path d="M137 262l8-16 8 16" fill="none" stroke="#ffce72" stroke-width="3"/>' + t(320, 330, '임무: 상점 이용', 20, '#ffce72', mid + ' ' + bold)),
    };
  })();
  const observations={
    'bunny.jpg':['두 번째 캐릭터를 일찍 주어 캐릭터 수집의 재미를 알림','다음 캐릭터부터 연구 시간이 크게 늘어 흐름이 끊기기 쉬움'],
    'module.jpg':['강화를 직접 해 보게 하고 어려운 선택은 자동으로 해결','첫 강화의 수치 변화가 작아 성장을 체감하기 어려움'],
    'leave.jpg':['기다림 없이 다른 유저와 바로 반복하도록 설계','지나가던 중에도 임무가 시작되고 실패할 수 있음'],
    'region.jpg':['새 지역에 가기 전 성장 준비를 마치도록 구성','새 기능이 몰리고 전투 없는 시간이 길어짐'],
    'first':['낮은 가격으로 첫 결제의 부담 완화','다음 신규 번들이 1,290칼리버부터라 이어서 구매하기 부담스러움'],
    'week':['초반 관심이 높을 때 구매를 결정하도록 유도','게임과 캐릭터를 충분히 알기 전에 골라야 함'],
    'winter':['무료 보상으로 스킨을 알리고 나머지 구매 유도','무료 보상만으로는 머리와 몸 스킨 세트가 완성되지 않음'],
    'loop':['한 이벤트의 보상이 다른 이벤트 참여로 이어지도록 설계','할 일이 두 이벤트에 나뉘어 있어 진행 상황을 파악하기 어려움'],
    'level.jpg':['임무 완료 보상으로 큰 성장감 제공','한꺼번에 올라 무엇이 강해졌는지 알기 어려움'],
    'setbonus.jpg':['같은 세트를 모으는 장비 수집 목표 제공','스킬 위주로 싸우면 세트 효과를 체감하기 어려움'],
    'boss.jpg':['강한 스킬로 보스전이 바로 끝나지 않도록 조절','도움말만으로 부하를 공격해야 한다는 점을 알기 어려움'],
    'combo.jpg':['적을 모아 한 번에 처치하는 재미 제공','스킬을 함께 쓰는 방법을 스스로 찾아야 함'],
    'stages.jpg':['짧은 전투를 이어 붙여 임무 진행감 제공','장소가 달라도 할 일이 비슷해 반복적으로 느껴짐'],
    'salvage.jpg':['아끼는 장비를 실수로 분해하지 않도록 방지','지정 단계를 모르면 분해 버튼이 꺼진 이유를 알기 어려움'],
    'progress.jpg':['무료 진행 중에 업그레이드 혜택을 계속 노출','지금 업그레이드할 때 받는 보상을 한눈에 알기 어려움'],
    'unlock.jpg':['새 스킬을 바로 다음 임무에서 써 보도록 설계','배너, 보상, 대사가 겹쳐 스킬 해금을 놓치기 쉬움'],
    'gear.jpg':['초반에 막히지 않도록 전투력을 크게 보강','직접 얻은 장비의 가치와 강화의 필요성을 느끼기 어려움'],
    'reactor.jpg':['장착 전에 성장 폭을 바로 확인하도록 설계','모듈은 전후 비교가 없어 고르기 어려움'],
    'defend.jpg':['캐릭터가 쓰러지는 부담 없이 긴장감 제공','시간만 버티면 성공해 처치 목표의 의미가 약함'],
    'generator.jpg':['적을 강하게 하는 대신 할 일을 늘려 단조로움 완화','같은 과정을 두 번 반복해 지루해지기 쉬움'],
    'skill.jpg':['효과가 끝나기 전에 다시 써서 강화를 이어 가도록 설계','적을 조준하는 동안 작은 아이콘을 확인하기 어려움'],
    'zone.jpg':['구역 안에서 여러 임무를 고르도록 구성','두 이름이 달라 도착하고도 목적지를 찾기 어려움'],
    'rank.jpg':['다음 랭크 혜택으로 성장 동기 제공','알림이 뜨는 시점과 실제로 올릴 수 있는 시점이 다름'],
    'pass.jpg':['혜택과 레벨에 따라 구매 선택지 확대','아이콘만으로 단계별 혜택을 구분하기 어려움'],
    'bundle.jpg':['기간 한정 할인으로 묶음 구매 유도','이미 가진 구성품의 가치가 가격에 반영되는지 불명확'],
    'daily.jpg':['짧게 접속해도 초반에 보상을 체감하도록 설계','도전 완료가 패스 진행에 얼마나 기여하는지 확인이 어려움'],
    'collect.jpg':['여러 테마의 스킨을 모으도록 추가 구매 유도','첫 보상까지 필요한 구매 부담이 큼'],
    'event.jpg':['첫 전투 후 본부에서 재접속 동기 제공','안내가 겹쳐 다음 목표를 놓치기 쉽고, 늦게 시작하면 42일차 스킨을 받을 수 없음'],
    'boost.jpg':['첫 임무에 등장한 계승자를 성장 목표로 제시','초반 보상을 모르면 참여 가치를 가늠하기 어려움']
  };
  function play() {
    const P = PLAY, ks = Object.entries(P.kinds).map(([k, t]) => [k, t, P.notes.filter(x => x.k === k).length]).filter(x => x[2]);
    const timeline = P.notes.filter(x => x.seconds).sort((a,b) => a.seconds-b.seconds);
    const time = x => Math.floor(x.seconds/60)+'분 '+x.seconds%60+'초';
    const [first, second] = timeline;
    return `<div class="pm-head"><h2 class="pm-title">플레이 기록</h2><span>직접 플레이 ${P.notes.filter(x => !x.official).length}건 · 공식 정보 ${P.notes.filter(x => x.official).length}건</span></div>
     <section id="event-line" class="ds-g" hidden>
     <div class="pm-label">신규 유저 플레이 기록</div>
     <h2 class="pm-title">이벤트 첫 노출 시점</h2>
     ${second ? `<div class="pm-clock"><div>${first.t}<b>${time(first)}</b></div>
     <span>${second.seconds-first.seconds}초 간격</span>
     <div>${second.t}<b>${time(second)}</b></div></div>` : ''}
    </section>
    ${ks.length > 1 ? `<div class="ds-ph"><div class="ds-dtabs" role="group" aria-label="종류 고르기"><button type="button" class="ds-on" data-pk="">전체 ${P.notes.length}</button>${ks.map(([k, t, c]) => `<button type="button" data-pk="${k}">${t} ${c}</button>`).join('')}</div></div>` : ''}
    ${P.groups.map(([title, kinds]) => `<h3 class="ds-pgt">${title}</h3><div class="ds-pg">${P.notes.filter(x => kinds.includes(x.k)).map(x => `<article class="ds-g ds-pc${x.wide ? ' ds-pw' : ''}" data-k="${x.k}">${x.fig ? FIG[x.fig] : `<img src="img/play/${x.img}" alt="${x.alt}">`}
      <div class="ds-pcb"><div class="ds-pk"><span class="ds-chip ds-c">${P.kinds[x.k]}</span>${x.where || '시작 후 ' + time(x)}</div><h3>${x.t}</h3>
      <dl class="ds-pl"><dt>관찰</dt><dd>${x.saw}</dd><dt class="ds-ok">설계 의도 추정</dt><dd>${observations[x.img || x.fig]?.[0]||'검토 중'}</dd>
      <dt class="ds-dn">개선 여지</dt><dd>${observations[x.img || x.fig]?.[1]||'검토 중'}</dd></dl>${x.feel ? `<div class="ds-q">${x.feel}<small>플레이하며 든 생각</small></div>` : ''}
      <div class="ds-me"><span class="ds-lb">적용 아이디어</span>${x.me}</div></div></article>`).join('')}</div>`).join('')}`;
  }
  view.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (!b) return;
    $('event-line').hidden=b.dataset.pk!=='event';
    b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('ds-on', x === b));
    view.querySelectorAll('.ds-pc').forEach(c => { c.hidden = !!b.dataset.pk && c.dataset.k !== b.dataset.pk; });
    view.querySelectorAll('.ds-pgt').forEach(h => { h.hidden = h.nextElementSibling.hidden = !h.nextElementSibling.querySelector('.ds-pc:not([hidden])'); }); });

  // ---------- 리뷰 키워드 (여러 언어)
  const KW = [
    ['과금·패스', /p2w|pay to win|microtrans|battle ?pass|донат|氪|과금/i, 'dn'],
    ['지루함', /boring|скучн|无聊|지루/i, 'dn'],
    ['렉·크래시', /lag|crash|stutter|лаг|вылет|卡顿|闪退|렉|튕/i, 'am'],
    ['반복 파밍', /grind|farm|гринд|фарм|刷|파밍/i, 'am'],
  ];

  const J = id => { try { return JSON.parse($(id)?.textContent || '{}'); } catch { return {}; } };
  const D = J('dash-data'), B = J('biz-data');
  const n = v => Number(v).toLocaleString('ko-KR');
  const md = s => { const [, m, d] = String(s).slice(0, 10).split('-'); return `${+m}/${+d}`; };
  const day = s => Date.parse(s + 'T00:00:00Z');
  const addD = (s, k) => new Date(day(s) + k * 864e5).toISOString().slice(0, 10);

  const today = window.pmBrief.today;

  let S = null, R = null, NX = [], MIX = null, AG = null, VOC = null, RP = null, done = false;
  const load = () => Promise.all([
    fetch('summary.json').then(r => r.json()).catch(() => ({})),
    fetch('reviews.json').then(r => r.json()).catch(() => []),
    fetch('nexon_games.json').then(r => r.json()).catch(() => ({})),
    fetch('bm_mix.json').then(r => r.json()).catch(() => null),
    window.pmBrief.data,
    fetch('voc.json').then(r=>r.json()).catch(()=>null),
    window.pmBrief.reports
  ]).then(([s,r,x,m,a,v,rp])=>{
    S=s||{}; R=Array.isArray(r)?r:[]; NX=x?.games||[]; MIX=m; AG=a; VOC=v; RP=rp;
  });

  function calc() {
    const ccu = (B.ccu || []).filter(r => r[0] >= '2026-05');
    const last = ccu.at(-1);
    const st = (D.steam || []).map(r => [r.date, +r.current_players]).filter(r => r[1] > 0);
    const now = st[st.length - 1] || [today, 0];
    const curM = now[0].slice(0, 7), mon = st.filter(r => r[0].startsWith(curM));
    const monAvg = mon.length ? Math.round(mon.reduce((a, r) => a + r[1], 0) / mon.length) : 0;
    // Steam 추천 여부는 리뷰 전체의 평가. 키워드 언급 자체에 감정을 부여하지 않는다.
    const valid = R.filter(r=>typeof r?.up==='boolean' && typeof r.t==='string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(r.d) && r.d<=today && Number.isFinite(day(r.d)));
    const lastD = valid.reduce((m, v) => v.d > m ? v.d : m, '') || today;
    const a0 = addD(lastD,-10), b0 = addD(a0,-30), b1 = addD(a0,-1);
    const rec = valid.filter(v=>v.d>=a0), pre=valid.filter(v=>v.d>=b0 && v.d<=b1);
    const group=(xs,re)=>{
      const hits=xs.filter(r=>re.test(r.t));
      const pos=hits.filter(r=>r.up).length;
      return {n:hits.length, pos, neg:hits.length-pos, pct:xs.length?100*hits.length/xs.length:null};
    };
    const kw=KW.map(([name,re])=>({name,cur:group(rec,re),prev:group(pre,re)}));
    const periods={a0,lastD,b0,b1,rec:rec.length,pre:pre.length};
    const ups = (D.updates || []), lastUp = ups[ups.length - 1] || ['', ''];
    const rbm = B.warroom?.ops?.pay || [];
    const m2=rbm.at(-1), m1=rbm.at(-2);
    return { ccu, last, now, monAvg, curM, kw, periods, lastUp, m1, m2 };
  }

  function chart(c) {
    const pts = c.ccu.map(r => [r[0] + '-15', r[1]]);
    if (c.monAvg && !c.ccu.some(r => r[0] === c.curM)) pts.push([c.curM + '-16', c.monAvg]);
    if (!pts.length) return '';
    const x0 = 60, x1 = 880, t0 = day(pts[0][0].slice(0, 7) + '-01'), t1 = day(addD(pts[pts.length - 1][0], 15));
    const X = d => x0 + (day(d) - t0) / (t1 - t0) * (x1 - x0), Y = v => 210 - (v - 2500) / 4000 * 170;
    let h = '<defs><linearGradient id="dsar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5b544" stop-opacity=".35"/><stop offset="1" stop-color="#f5b544" stop-opacity="0"/></linearGradient></defs>';
    [3000, 4000, 5000, 6000].forEach(v => h += `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ffffff0d"/><text x="${x0 - 8}" y="${Y(v) + 4}" font-size="10" fill="#6b7280" text-anchor="end">${v / 1000}k</text>`);
    const p = pts.map(([d, v]) => X(d) + ',' + Y(v)).join(' ');
    h += `<polygon points="${X(pts[0][0])},210 ${p} ${X(pts[pts.length - 1][0])},210" fill="url(#dsar)"/><polyline points="${p}" fill="none" stroke="#f5b544" stroke-width="3" style="filter:drop-shadow(0 0 6px #f5b54499)"/>`;
    pts.forEach(([d, v]) => h += `<circle cx="${X(d)}" cy="${Y(v)}" r="3.5" fill="#0a0d13" stroke="#f5b544" stroke-width="2"/><text x="${X(d)}" y="232" font-size="11" fill="#8a93a5" text-anchor="middle">${+d.slice(5, 7)}월</text>`);
    // 업데이트 표시: summary.json의 큰 업데이트(7일 비추천 변화) + 아직 측정 전인 최신 업데이트
    const lo = pts[0][0].slice(0, 7) + '-01';
    const ev = (S.updates || []).filter(u => u.date >= lo).map(u => [u.date, u.version + (u.season_start ? ' 시즌 시작' : ''), u.change7_pp === '' || u.change7_pp == null ? null : +u.change7_pp])
      .filter((e, i, a) => e[2] == null ? i === a.length - 1 : e[2] >= 3); // 비추천이 3%p 넘게 오른 업데이트 + 최신 1개
    if (c.lastUp[1] && !ev.some(e => e[0] === c.lastUp[1])) ev.push([c.lastUp[1], c.lastUp[0], null]);
    ev.forEach(([d, name, ch]) => {
      const x = X(d), col = ch == null ? '#8a93a5' : ch >= 15 ? '#ff7a59' : ch >= 5 ? '#e0a106' : '#8a93a5';
      h += `<line x1="${x}" x2="${x}" y1="38" y2="210" stroke="${col}" stroke-dasharray="3 4" opacity=".7"/><rect x="${x - 44}" y="4" width="88" height="34" rx="8" fill="#0f141d" stroke="${col}" stroke-opacity=".7"/><text x="${x}" y="18" font-size="10" fill="#cfd5e0" text-anchor="middle">${name}</text><text x="${x}" y="32" font-size="11" font-weight="800" fill="${col}" text-anchor="middle">${ch == null ? '측정 중' : '비추천 ' + (ch > 0 ? '+' : '') + ch.toFixed(1) + '%p'}</text>`;
    });
    const top = pts.reduce((m, q) => q[1] > m[1] ? q : m, pts[0]), low = c.last;
    h += `<text x="${X(top[0]) - 12}" y="${Y(top[1]) + 4}" font-size="11" fill="#ffd27a" font-weight="700" text-anchor="end">${n(top[1])} 정점</text>`;
    if (low) h += `<text x="${X(low[0] + '-15')}" y="${Y(low[1]) + 20}" font-size="11" fill="#ff7a59" font-weight="700" text-anchor="middle">${n(low[1])}</text>`;
    return h;
  }

  // ---------- 대시보드 첫 화면: 상품 종류별 출시 뒤 7일 비추천 변화 (게임끼리 비교)
  // 주요 지표 4개 (대시보드·판단 노트가 같이 쓴다)
  function kpis(c) {
    const kwTop=c.kw.slice().sort((a,b)=>b.cur.n-a.cur.n)[0];
    const post=VOC?.compare?.post;
    const rate=m=>m?.reviews?m.neg/m.reviews*100:null;
    const m=rate(c.m2), prev=rate(c.m1);
    const diff=m!=null&&prev!=null?m-prev:null;
    const cards=[
      ['Steam 동접', c.now[1]?n(c.now[1])+'명':'–', c.now[1]?md(c.now[0])+' 수집':'집계 중'],
      ['월간 비추천 비율',m==null?'–':m.toFixed(1)+'%', (c.m2?.month||'')+(diff==null?'':' · 전월 대비 '+(diff>0?'+':'')+diff.toFixed(1)+'%p')],
      ['패치 후 비추천 리뷰',post?.reviews?post.neg+' / '+post.reviews+'건':'–',post?VOC.version+' · '+post.range:'집계 중'],
      ['최근 11일 주요 키워드',kwTop.cur.n?kwTop.name:'–',kwTop.cur.n?'추천 '+kwTop.cur.pos+'건 · 비추천 '+kwTop.cur.neg+'건':'언급 자료 부족']
    ];
    return '<div class="ds-kpis">'+cards.map(([l,v,d])=>`<div class="ds-kpi"><div class="ds-k">${safe(l)}</div><div class="ds-v">${safe(v)}</div><div class="ds-s">${safe(d)}</div></div>`).join('')+'</div>';
  }

  // 한 차트 안에서는 모든 행에 같은 축을 쓴다. 음수와 동률도 표시.
  function comparison(title,subtitle,legend,rows,unit) {
    if(!rows.length) return '';
    const nums=rows.flatMap(r=>r.slice(1,3)), lo=Math.min(0,...nums), hi=Math.max(1,...nums);
    const pos=v=>100*(v-lo)/(hi-lo);
    const fmt=v=>(unit==='%p'&&v>0?'+':'')+v+unit;
    return `<section class="ds-g pm-chart"><h3>${title}</h3>
      <div class="pm-legend"><span>${safe(subtitle)}</span><b>${legend[0]}</b><b>${legend[1]}</b></div>
      ${rows.map(([name,a,b])=>`<div class="pm-pair"><strong>${safe(name)}</strong>
        <div class="pm-track" aria-hidden="true" style="--zero:${pos(0)}%">
         <i style="left:${pos(Math.min(a,b))}%;width:${Math.abs(pos(a)-pos(b))}%"></i>
         <b style="left:${pos(a)}%"></b><b style="left:${pos(b)}%"></b>
        </div><span>${fmt(a)}</span><span>${fmt(b)}</span></div>`).join('')}
    </section>`;
  }
  function responses(themes=false) {
    const names={'1.4.3':'초월 무기 거래 도입','1.4.5':'할로윈 패스 + 획득률 부스트'};
    const measured=Object.entries(RP?.items||{}).filter(([,r])=>
      Number.isFinite(r.steam?.c7)&&Number.isFinite(r.steam?.c14)).sort((a,b)=>b[1].date.localeCompare(a[1].date)).slice(0,2);
    if(!measured.length) return '';
    const [v,item]=measured[0], name=k=>k+'  '+(names[k]||'업데이트');
    const rows=measured.map(([k,r])=>[name(k),r.steam.c7,r.steam.c14]);
    const issues=(item.topics||[]).filter(([,a,b])=>Number.isFinite(a)&&Number.isFinite(b)).map(row=>row.slice(0,3));
    return themes ? comparison('비추천 리뷰 내 주제별 언급률',name(v),['직전 14일','직후 7일'],issues,'%') :
      comparison('업데이트 전후 비추천 비율 변화','Steam · 직전 14일 대비',['직후 7일','직후 14일'],rows,'%p');
  }

  function bm(c) {
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = v => v === '' || v == null || isNaN(+v) ? null : +v;
    const pp = v => (v > 0 ? '+' : '') + v.toFixed(1) + '%p';
    const rows = {};
    (S.competitors || []).forEach(e => {
      const cat = BMCAT[e.bm_type], v = num(e.change7_pp);
      if (!cat || cat === '시즌 시작' || v == null) return;
      (rows[cat] = rows[cat] || []).push({ g: e.game, v, l: BMLAB[e.event] || String(e.event).slice(0, 6), ev: e.event });
    });
    const find = (g, l) => Object.values(rows).flat().find(p => p.g === g && p.l === l);
    const t144 = find('퍼스트 디센던트', '1.4.4'), t145 = find('퍼스트 디센던트', '1.4.5'), ive = find('PUBG', 'IVE');
    const fill = t => t.replace('{tfd144}', t144 ? `<strong class="ds-ok">${pp(t144.v)}</strong>` : '—').replace('{tfd145}', t145 ? `<strong class="ds-dn">${pp(t145.v)}</strong>` : '—').replace('{ive}', ive ? `<strong class="ds-ok">${pp(ive.v)}</strong>` : '—');
    const ORDER = ['협업 스킨', '한정 번들·상점', '이벤트 패스'].filter(k => rows[k]);
    const visible = ORDER.flatMap(k=>rows[k]);
    const games = new Set(visible.map(p=>p.g));
    const all = visible.map(p=>p.v), lo = Math.min(-2, Math.floor(Math.min(...all))), hi = Math.max(10, Math.ceil((Math.max(...all)+1)/2)*2);
    const x0 = 150, x1 = 780, X = v => x0 + (v - lo) / (hi - lo) * (x1 - x0);
    let h = '',mobile='';
    const H = 40 + ORDER.length * 68 + 14 + 30;
    for (let v = 0; v <= hi; v += 2) h += `<line x1="${X(v)}" x2="${X(v)}" y1="10" y2="${H - 40}" stroke="${v ? '#ffffff0d' : '#ffffff40'}"/><text x="${X(v)}" y="${H - 18}" font-size="11" fill="#6b7280" text-anchor="middle">${v ? '+' + v : 0}%p</text>`;
    ORDER.forEach((name, i) => {
      const pts = rows[name], y = 40 + i * 68;
      const so = pts.map(p => p.v).sort((a, b) => a - b), m = so.length % 2 ? so[(so.length - 1) / 2] : (so[so.length / 2 - 1] + so[so.length / 2]) / 2;
      mobile+=`<div class="review-count"><span>${name}</span><i style="--size:${100*Math.abs(m)/Math.max(1,...all.map(Math.abs))}%"></i><b>${pp(m)}</b></div>`;
      h += `<rect x="${x0 - 6}" y="${y - 22}" width="${x1 - x0 + 12}" height="44" rx="10" fill="#ffffff05"/><text x="10" y="${y + 5}" font-size="14" font-weight="800" fill="#e9ecf2">${name}</text><text x="10" y="${y + 21}" font-size="10.5" fill="#8a93a5">중앙값 ${pp(m)}</text>`;
      h += `<line x1="${X(m)}" x2="${X(m)}" y1="${y - 9}" y2="${y + 9}" stroke="#fff" stroke-width="3" opacity=".9"/>`;
      pts.slice().sort((a, b) => a.v - b.v).forEach((p, j) => {
        const c = BMCOL[p.g] || '#cfd5e0';
        h += `<circle cx="${X(p.v)}" cy="${y}" r="8" fill="${c}" stroke="#0a0d13" stroke-width="2" style="filter:drop-shadow(0 0 5px ${c}88)"><title>${BMNAME[p.g] || p.g} · ${safe(p.ev || p.l)} · ${pp(p.v)}</title></circle><text x="${X(p.v)}" y="${y + (j % 2 ? -15 : 26)}" font-size="10" fill="#aeb5c3" text-anchor="middle">${safe(p.l)}</text>`;
      });
    });
    const mxv = Math.max(1, ...(MIX?.games || []).flatMap(g => [g.combat_pct, g.cosmetic_pct]));
    const mix = (MIX?.games || []).map((g, i) => `<div class="ds-mx${i ? '' : ' ds-top'}"><span>${g.name}</span><span class="ds-mc"><small>${g.combat_pct}%</small><i style="width:${(g.combat_pct / mxv * 75).toFixed(1)}%"></i></span><span class="ds-mk"><i style="width:${(g.cosmetic_pct / mxv * 75).toFixed(1)}%"></i><small>${g.cosmetic_pct}%</small></span></div>`).join('');
    const top = MIX?.games?.[0];
    const card = (cls, icon, head, [b, p], draft) => `<div class="ds-bt ds-${cls}"><div class="ds-bth">${icon} ${head}${draft ? '<span class="ds-ex">초안</span>' : ''}</div><b>${b}</b><p>${fill(p)}</p></div>`;
    const P = BM.pair;
    const first=AG?.risks?.[0];
    return `<div id="release-strip"></div>${responses()}
    <section class="ds-g product-chart"><div class="pm-head"><h3>유료 상품 유형별 비추천 비율 변화</h3>
      <span>출시 직전 14일 대비 직후 7일</span></div>
      ${all.length?`<div class="product-full"><svg width="100%" viewBox="0 0 800 ${H}" role="img" aria-label="유료 상품별 출시 후 7일 비추천 비율 변화">${h}</svg>
      <div class="ds-leg">${[...games].map(g=>`<span><i style="background:${BMCOL[g]||'#cfd5e0'}"></i>${safe(BMNAME[g]||g)}</span>`).join('')}<span><i class="ds-mid"></i>중앙값</span></div></div>
      <div class="product-mini">유형별 중앙값${mobile}</div>`:'<p>비교할 상품 집계 중</p>'}</section>
    <section class="ds-g pm-head pm-highlight"><div><div class="pm-label">${AG&&(AG.stale||AG.version!==window.pmBrief.version)?'이전 검토 사항':'다음 업데이트 검토 사항'}</div>
     <h3>${safe(first?.title||'검토 항목 집계 중')}</h3><p>${safe(first?.action||AG?.judgment||'')}</p></div>
     <a href="#fdpm" data-choice="0">판단 노트 보기 →</a></section>
    ${mentions(c)}
    <details class="review-fold"><summary>비추천 리뷰 내 주제별 언급률</summary>${responses(true)}<a href="#report">업데이트 결과 리포트 →</a></details>
    <details class="review-fold"><summary>접속 지표와 AI 분석</summary>${kpis(c)}
    ${AG?.dash?`<p>${safe(AG.dash_at)} · ${safe(AG.dash)}</p>`:''}
    <svg width="100%" viewBox="0 0 900 240" role="img" aria-label="월평균 동접과 업데이트 시점">${chart(c)}</svg></details>
    <details class="review-fold"><summary>상품 구성과 게임별 사례</summary>
    <div class="ds-tk">${card('f','✓','참고할 것',BM.follow)}${card('a','✕','주의할 것',BM.avoid)}${card('u','→','우리라면',BM.ours)}</div>
   <div class="ds-brow">
    <section class="ds-g"><div class="ds-lab">퍼스트 디센던트 상품 구성별 비추천 변화</div>
     <div class="ds-vs"><div><div class="ds-vd">${P[0][0]}</div><div class="ds-vn ds-ok">${t144 ? pp(t144.v) : '—'}</div><div class="ds-vw">${P[0][1]}<br><b>${P[0][2]}</b></div></div><div class="ds-vm">vs</div>
      <div><div class="ds-vd">${P[1][0]}</div><div class="ds-vn ds-dn">${t145 ? pp(t145.v) : '—'}</div><div class="ds-vw">${P[1][1]}<br><b>${P[1][2]}</b></div></div></div></section>
    <section class="ds-g"><div class="ds-lab">게임별 리뷰 주제 언급률</div>
     ${top ? `<div class="ds-bsub">${top.name} 리뷰는 <span class="ds-gold">외형 이야기 비중이 ${MIX.games.length}개 게임 중 가장 높다</span></div>` : ''}
     <div class="ds-mix">${mix || '<p class="ds-src">불러오지 못했어요</p>'}</div>
     <div class="ds-leg"><span><i class="ds-bar" style="background:#ff7a59"></i>전투·총·무기·빌드</span><span><i class="ds-bar" style="background:#f5b544"></i>스킨·코스튬·외형</span></div>
     <div class="ds-note ds-gnote">${BM.mixNote} <span class="ds-ex">가설</span></div></section>
    <section class="ds-g"><div class="ds-lab">예외 사례 · ${BM.odd.title}${(() => { const p = find('PUBG', '주술회전'); return p ? ' ' + pp(p.v) : ''; })()}</div>
     <div class="ds-bsub">외형 상품이지만 <span class="ds-dn">비추천 비율이 상승했다</span></div>
     <div class="ds-btl">${BM.odd.steps.map(([d, c, t]) => `<div><span class="ds-vd">${d}</span><i style="background:${c}"></i><span>${t}</span></div>`).join('')}</div>
     <div class="ds-note">${fill(BM.odd.check)}</div></section>
   </div></details>`;
  }

  // 한 리뷰에 같은 단어가 여러 번 있어도 주제별 1건. 기간별 전체 리뷰가 분모다.
  function mentions(c) {
    const p=c.periods;
    if(!p.rec) return '<section class="ds-g"><h3>키워드별 리뷰 언급률</h3><p>리뷰 집계 대기 중</p></section>';
    const items=c.kw.slice().sort((a,b)=>
      (b.cur.pct-(b.prev.pct??0))-(a.cur.pct-(a.prev.pct??0)));
    const pct=r=>r.pct==null?'–':r.pct.toFixed(1)+'%';
    return `<section class="ds-g pm-mentions">
      <div class="pm-head"><h3>키워드별 리뷰 언급률</h3>
      <span>직전 30일 ${md(p.b0)}~${md(p.b1)} · ${p.pre}건　→　최근 11일 ${md(p.a0)}~${md(p.lastD)} · ${p.rec}건</span></div>
      <div class="pm-mrow pm-mhead"><span>키워드</span><span>전체 리뷰 언급률</span><span>최근 11일 언급 리뷰</span></div>
      ${items.map(({name,prev,cur})=>`<div class="pm-mrow">
        <b>${name}</b><span>${pct(prev)} → <b>${pct(cur)}</b></span>
        <div class="pm-split"><span>추천 ${cur.pos}건</span>
        <i aria-hidden="true">${cur.n?`<i style="width:${100*cur.pos/cur.n}%"></i><i style="width:${100*cur.neg/cur.n}%"></i>`:''}</i>
        <span>비추천 ${cur.neg}건</span></div></div>`).join('')}
    </section>`;
  }

  // Explicit editorial decisions are keyed to reviewed cases, never to an AI row number.
  const cases={
    pass:{
      title:'유료 패스와 성장 이벤트의 출시 일정 분리',
      options:[['기존 일정 유지','두 행사에 대한 관심을 한 번에 모을 수 있음','불만이 어느 행사에서 비롯됐는지 모호함'],
        ['판매 일정 분리','행사별 반응을 구분해 후속 대응 가능','홍보 일정과 운영 업무가 늘어날 수 있음'],
        ['무료 보상 선공개','무료·유료 보상 비교가 쉬워짐','동시 출시에 대한 반발이 남을 수 있음']],
      check:'출시 후 7일·14일 비추천 비율과 과금 관련 리뷰를 비교합니다. 반발이 이어지면 무료 보상과 유료 혜택의 차이를 다시 검토합니다.'
    },
    inventory:{
      title:'반복 파밍 중 가방 정리로 인한 전투 중단 완화',
      options:[['보관 한도 확대','전투 중 정리 횟수가 감소','가방이 다시 차면 불편이 반복됨'],
        ['자동 분해 조건 개선','원하지 않는 장비를 반복 정리하는 부담 완화','실수로 분해하지 않도록 잠금·미리보기 필요'],
        ['일괄 정리 필터 추가','유저가 선별 기준을 직접 지정','정리를 위해 전투를 멈춰야 함']],
      check:'같은 던전을 반복 플레이해 가방이 차기까지 걸린 시간과 정리 횟수를 비교합니다. 자동 분해 전에는 보존 장비가 제외되는지도 확인합니다.'
    },
    challenge:{
      title:'기본 난이도 유지와 선택형 고난도 콘텐츠 확대',
      options:[['전체 난이도 상향','전투 긴장감 회복','신규 유저의 진입 부담 증가'],
        ['고난도 선택지 확대','장비 세팅과 성장 목표를 제공','보상이 과하면 참여가 의무처럼 느껴질 수 있음'],
        ['현행 유지','진입 난이도 유지','숙련자에게 성장 목표가 부족할 수 있음']],
      check:'패치 전후 난이도 관련 리뷰를 플레이 시간대별로 구분합니다. 숙련자의 지루함과 초반 이용자의 진행 부담이 함께 줄었는지 확인합니다.'
    }
  };
  function decision() {
    const brief=window.pmBrief;
    const archive=(brief.archive&&AG?.source==='AI 제안')||!AG;
    const source=archive?brief.editorial:AG;
    const list=source.risks,i=brief.selected,chosen=list[i]||list[0];
    if(!chosen)return '<section class="ds-g">검토 항목을 집계하고 있습니다. <a href="#overview">업데이트 분석 →</a></section>';
    const option=cases[chosen.caseId],pass=chosen.caseId==='pass';
    const upcoming=tasks.filter(([date,,done])=>!done&&date>=today);
    const days=upcoming.length?Math.round((day(upcoming[0][0])-day(today))/864e5):null;
    const old=!archive&&(source.stale||source.version!==brief.version);
    const evidence=RP?.items?.['1.4.5'],pay=evidence?.topics?.find(([k])=>k.includes('과금'));
    const tabs=list.map((r,k)=>`<button type="button" aria-pressed="${r===chosen}" data-choice="${k}">0${k+1}  ${safe(r.title)}</button>`).join('');
    const values=pass&&pay&&Number.isFinite(evidence.steam?.c14)?`<div class="note-facts"><div>이슈 지속성<b>14일간 비추천 비율 변화 ${evidence.steam.c14>0?'+':''}${evidence.steam.c14}%p</b></div><div>비추천 리뷰 내 과금 언급률<b>${pay[1]}% → ${pay[2]}%</b></div><div>검토 시점<b>판매 공지 전 일정 조정</b></div></div>`:'';
    return `<section class="ds-g note-top">
      <div class="pm-head"><div class="pm-label">다음 업데이트 대응 방향</div><span>${old?'이전 분석 · ':''}${safe(source.source)} · ${safe(source.date)}</span></div>
      <h2 class="pm-title">${safe(option?.title||chosen.action||chosen.title)}</h2>
      <p>${safe(pass?source.judgment:chosen.reason||chosen.action||'')}</p>
      ${AG?.source==='AI 제안'?`<button type="button" data-archive>${archive?'현재 AI 제안 보기':'PM 검토 기록 보기 · 12/23'}</button>`:''}
      ${!AG?'<p>현재 AI 제안을 불러오지 못해 이전 PM 검토 기록을 표시합니다.</p>':''}</section>
      <div class="note-tabs" role="group" aria-label="검토할 항목">${tabs}</div>
      <section class="ds-g"><div class="pm-head"><h3>우선순위 선정 근거</h3>
      ${pass?'<a href="#report" data-report="1.4.5">1.4.5 결과 리포트 보기 →</a>':'<a href="#overview">업데이트 분석 →</a>'}</div>
      ${values}<p>${safe(chosen.text)}</p></section>
      ${option?`<section class="ds-g"><h3>대안별 기대 효과와 위험 요소</h3>
       <div class="option-row option-head"><span>검토 대안</span><span>기대 효과</span><span>위험 요소</span></div>
       ${option.options.map(([k,a,b],index)=>`<div class="option-row ${index===1?'preferred':''}"><b>${k}${index===1?'　추천':''}</b><span>${a}</span><span>${b}</span></div>`).join('')}</section>`:''}
      <div class="pm-decision"><section class="ds-g"><h3>${option?'재검토 조건':'대응 방향'}</h3>
        <p>${safe(option?.check||source.judgment||chosen.action)}</p>
        <details><summary>우선순위 판단 기준</summary><dl class="pm-rules">${window.pmBrief.criteria.map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></details></section>
       <section class="ds-g"><div class="pm-head"><h3>다음 검토 일정</h3>
       <b class="pm-label">${days==null?'등록된 일정 없음':days?'D-'+days:'오늘'}</b></div>
       <ul class="ds-todo">${upcoming.map(([d,t])=>`<li><em>${md(d)}</em>${t}</li>`).join('')}</ul></section></div>`;
  }
  function choose(){
    if(!$('decision-content'))return;
    $('decision-content').innerHTML=decision();
  }
  view.addEventListener('click',event=>{
    if(event.target.closest('[data-archive]')){
      window.pmBrief.archive=!window.pmBrief.archive;
      window.pmBrief.selected=0;
      choose();return;
    }
    const b=event.target.closest('[data-choice]');
    if(!b)return;
    if(b.tagName==='A')window.pmBrief.archive=false;
    window.pmBrief.selected=Number(b.dataset.choice);
    if(b.tagName==='BUTTON'){
      choose(); $('decision-content').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    }
  });
  function render() {
    const c=calc();
    // Steam(#steam)·넥슨(#nexon) 화면은 메뉴에서만 숨긴다. 화면·데이터·수집은 그대로 (2026-12-23 지민 결정)
    const tabs = [['office', '홈'], ['dash', '대시보드'], ['play', '플레이 노트'], ['fdpm', '판단 노트']];
    view.innerHTML = `<div class="ds-dw">
 <div class="ds-dtop"><div class="ds-dlogo"><i></i>퍼스트 디센던트 <small>사업 대시보드</small></div>
  <nav class="ds-dtabs" aria-label="화면">${tabs.map(([h, t]) => `<a href="#${h}">${t}</a>`).join('')}</nav></div>
 <div class="ds-dwrap" id="dsbm">${bm(c)}</div>
 <div class="ds-dwrap" id="dsfd" hidden>
  <div id="decision-content"></div>
  <div class="ds-rep" id="dsrep"></div>
 </div>
 <div class="ds-dwrap" id="dspl" hidden>${play()}</div>
 <div class="ds-dwrap" id="dsst" hidden><section class="ds-g ds-st" aria-label="Steam 순위"><p class="ds-src">불러오는 중…</p></section></div>
 <div class="ds-dwrap" id="dsnx" hidden></div></div>`;
    window.pmBrief.versions($('release-strip'),VOC,RP);
  }

  // ---------- 주간 리포트를 코파일럿(워드 파일 저장) · 노션(글 복사) · 지라(다음 주 할 일 복사)로 가져가기
  // 키 없이 브라우저에서만 동작하고 아무것도 보내지 않는다. 누르면 이름 자리에 결과를 잠깐 보여 준다
  const ICON = {cop:'<svg viewBox="0 0 24 24" width="24" height="24" class="ds-lg" aria-hidden="true"><path d="M16.295 5.29l-0.242 0.986h-2.32c-1.721 0-3.22 1.197-3.638 2.902l-2.101 8.593H3.798c-2.44 0-4.229-2.342-3.637-4.761l2.106-8.612c0.557-2.274 2.556-3.87 4.85-3.87h5.54c2.44 0 4.23 2.343 3.638 4.761" fill="url(#cp0)"/><path d="M16.295 5.29l-0.242 0.986h-2.32c-1.721 0-3.22 1.197-3.638 2.902l-2.101 8.593H3.798c-2.44 0-4.229-2.342-3.637-4.761l2.106-8.612c0.557-2.274 2.556-3.87 4.85-3.87h5.54c2.44 0 4.23 2.343 3.638 4.761" fill="url(#cp1)"/><path d="M7.752 18.758l0.242-0.986h2.321c1.72 0 3.22-1.197 3.637-2.903l2.102-8.593h4.196c2.439 0 4.228 2.343 3.637 4.762l-2.107 8.611c-0.556 2.274-2.555 3.87-4.85 3.87h-5.54c-2.44 0-4.229-2.342-3.638-4.761" fill="url(#cp2)"/><path d="M7.752 18.758l0.242-0.986h2.321c1.72 0 3.22-1.197 3.637-2.903l2.102-8.593h4.196c2.439 0 4.228 2.343 3.637 4.762l-2.107 8.611c-0.556 2.274-2.555 3.87-4.85 3.87h-5.54c-2.44 0-4.229-2.342-3.638-4.761" fill="url(#cp3)"/><defs><radialGradient cx="0" cy="0" gradientTransform="matrix(-9.77133 19.8405 38.9403 15.7727 12.674 0.587)" gradientUnits="userSpaceOnUse" id="cp0" r="1"><stop offset=".25" stop-color="#109df2"/><stop offset=".72" stop-color="#aad445"/><stop offset=".97" stop-color="#ffd400"/></radialGradient><radialGradient cx="0" cy="0" gradientTransform="matrix(-9.94414 20.7959 24.6537 12.5336 21.948 4.756)" gradientUnits="userSpaceOnUse" id="cp2" r="1"><stop offset=".07" stop-color="#8c48ff"/><stop offset=".5" stop-color="#f2598a"/><stop offset=".9" stop-color="#ffb152"/></radialGradient><linearGradient gradientUnits="userSpaceOnUse" id="cp1" x1="8.275" x2="8.177" y1="0.534" y2="17.776"><stop stop-color="#3dcbff"/><stop offset=".25" stop-color="#0588f7" stop-opacity="0"/></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="cp3" x1="15.839" x2="15.829" y1="5.211" y2="9.907"><stop offset=".06" stop-color="#f8adfa"/><stop offset=".71" stop-color="#a86edd" stop-opacity="0"/></linearGradient></defs></svg>',no:'<svg viewBox="0 0 24 24" width="24" height="24" class="ds-lg" aria-hidden="true"><path fill="#fff" d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z"/></svg>',ji:'<svg viewBox="0 0 24 24" width="24" height="24" class="ds-lg" aria-hidden="true"><path fill="#2684ff" d="M11.571 11.513H0a5.218 5.218 0 0 0 5.232 5.215h2.13v2.057A5.215 5.215 0 0 0 12.575 24V12.518a1.005 1.005 0 0 0-1.005-1.005zm5.723-5.756H5.736a5.215 5.215 0 0 0 5.215 5.214h2.129v2.058a5.218 5.218 0 0 0 5.215 5.214V6.758a1.001 1.001 0 0 0-1.001-1.001zM23.013 0H11.455a5.215 5.215 0 0 0 5.215 5.215h2.129v2.057A5.215 5.215 0 0 0 24 12.483V1.005A1.001 1.001 0 0 0 23.013 0Z"/></svg>'};
  function report() {
    const box = $('dsrep'), date = B.weekly_date;
    if (!box || !B.weekly || !date) return;
    const due = addD(date, 7 - (new Date(day(date)).getUTCDay() + 6) % 7), todo = [];
    let cur = '';
    const page = `# TFD 주간 사업 리포트 · ${date}\n` + B.weekly.split('\n').map(l => {
      l = l.trim();
      const m = l.match(/^\*\*(.+?)\*\*\s*:?\s*(.*)$/);
      if (m) { cur = m[1]; return `\n## ${cur}${m[2] ? '\n' + m[2] : ''}`; }
      if (l.startsWith('- ') && cur.startsWith('다음 주 확인할 것')) { todo.push(`${l.slice(2)} (기한 ${due})`); return '- [ ] ' + l.slice(2); }
      return l;
    }).join('\n') + '\n\n원본: https://darudari.github.io/tfd-pm-workspace/#office';
    box.innerHTML = `<span class="ds-lab">주간 리포트 ${md(date)}</span>
      <a class="ds-to" href="weekly.docx?d=${date}" download="TFD_weekly_${date}.docx" aria-label="코파일럿: 리포트를 워드 파일로 저장">${ICON.cop}<b>코파일럿</b></a>
      <button class="ds-to" type="button" aria-label="노션: 리포트 글 복사">${ICON.no}<b>노션</b></button>
      <button class="ds-to" type="button" aria-label="지라: 다음 주 할 일 복사"${todo.length ? '' : ' disabled'}>${ICON.ji}<b>지라</b></button><span class="ds-say" role="status"></span>`;
    const [cop, no, ji] = box.querySelectorAll('.ds-to');
    const say = (el, t) => { const b = el.querySelector('b'), old = b.dataset.n || (b.dataset.n = b.textContent); b.textContent = t; box.querySelector('.ds-say').textContent = t; clearTimeout(el._t); el._t = setTimeout(() => { b.textContent = old; }, 2000); };
    const copy = (el, text) => el.addEventListener('click', () => navigator.clipboard.writeText(text).then(() => say(el, '복사했어요'), () => say(el, '복사 실패')));
    cop.addEventListener('click', () => say(cop, '저장했어요'));
    copy(no, page); copy(ji, todo.join('\n'));
  }

  // ---------- 루터 슈터 경쟁작 비교: 퍼스트 디센던트 고정 + 경쟁작 최대 4개 + 중앙값
  // 데이터: looter_games.json (scripts/looter_games.py가 하루 한 번, 공개 Steam 수치만). 고른 게임은 이 브라우저에만 남는다
  function loot(L) {
    const box = $('dsloot'), OURS = '2074920', MAX = 4, KEY = 'dash.loot';
    const us = L?.games?.find(g => g.id === OURS);
    if (!box || !us) return;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = v => v == null ? '–' : n(v), M = L.median, others = L.games.filter(g => g.id !== OURS), find = id => others.find(g => g.id === id), base = others.filter(g => g.reviews >= L.min_reviews);
    let pick = null;
    try { pick = JSON.parse(localStorage.getItem(KEY)); } catch {}
    pick = (Array.isArray(pick) ? pick : L.rivals).filter(find).slice(0, MAX);
    // 우리 게임 칸에는 전체 순위, 나머지 칸에는 우리 게임과의 차이를 작게 붙인다
    const rank = k => `장르 ${base.filter(g => g[k] > us[k]).length + 1}위`;
    const times = (v, o) => { if (v == null || !o) return ''; const x = v / o; return x < .01 ? '우리의 1% 미만' : x < 1 ? `우리의 ${Math.round(x * 100)}%` : `우리의 ${x.toFixed(1)}배`; };
    const gap = v => { const d = v - us.pos; return v == null ? '' : d ? `우리보다 ${d > 0 ? '+' : ''}${d}%p` : '우리와 같음'; };
    const BIG = [['동접', 'ccu', num, v => times(v, us.ccu)], ['긍정률', 'pos', v => v == null ? '–' : v + '%', gap], ['리뷰 수', 'reviews', num, v => times(v, us.reviews)]];
    const SMALL = [['출시', g => g.date.slice(0, 7).replace('-', '.')], ['정가', g => g.price == null ? '–' : g.price ? '₩' + n(g.price) : '무료'], ['특징', g => g.tags.filter(t => t !== '무료 플레이' && t !== '선정적 콘텐츠').slice(0, 3).join(', ')]];
    box.innerHTML = `<div class="ds-lab">루트슈터 장르 내 위치 · ${safe(L.built)} 기준</div><div id="genre-list"></div>
     <details class="review-fold"><summary>비교작 선택과 세부 지표</summary><div class="ds-ltw"></div>
     <div class="ds-lpk"><label for="dslq">경쟁작 고르기 <b></b></label><input type="search" id="dslq" placeholder="게임 이름 (한글·영어)" autocomplete="off"><div class="ds-chips"></div></div></details>`;
    const table = box.querySelector('.ds-ltw'), chips = box.querySelector('.ds-lpk .ds-chips'), input = $('dslq');
    const drawTable = () => {
      const P = pick.map(find), blank = P.length < MAX ? '<td class="ds-lno"></td>' : '';
      const row = (h, cls, ours, cell, mid) => `<tr${cls}><th scope="row">${h}</th><td class="ds-lus">${ours}</td>${P.map(g => `<td>${cell(g)}</td>`).join('')}${blank}<td class="ds-lmd">${mid}</td></tr>`;
      const v = (big, sub) => `<b>${big}</b><small>${sub}</small>`;
      // 머리글을 th로 쓰면 app.js가 휴대폰에서 표를 카드로 바꿔 ×(빼기) 버튼이 사라진다. 옆으로 미는 표로 두려고 td를 쓴다
      const max=Math.max(1,...[us,...P].map(g=>g.ccu||0));
      $('genre-list').innerHTML=`<div class="pm-head"><h3>동접 ${rank('ccu')} / ${L.ccu_n}개　 추천 비율 ${rank('pos')} / ${L.rated}개</h3></div>
        <div class="genre-row"><span>게임</span><span>동시접속자</span><span>추천 비율</span></div>
        ${[us,...P].map(g=>`<div class="genre-row"><b>${safe(g===us?'퍼스트 디센던트':g.name)}</b><span><i style="width:${100*g.ccu/max}%"></i>${num(g.ccu)}명</span><span><i style="width:${g.pos||0}%"></i>${g.pos??'–'}%</span></div>`).join('')}`;
      table.innerHTML = `<table><thead><tr><td></td><td role="columnheader" class="ds-lus">퍼스트 디센던트</td>${P.map(g => `<td role="columnheader"><a href="https://store.steampowered.com/app/${g.id}/" target="_blank" rel="noopener">${esc(g.name)}</a><button type="button" data-id="${g.id}" aria-label="${esc(g.name)} 빼기">×</button></td>`).join('')}${blank && '<td role="columnheader" class="ds-lno">아래에서 추가</td>'}<td role="columnheader" class="ds-lmd">중앙값</td></tr></thead><tbody>
       ${BIG.map(([h, k, f, d]) => row(h, ' class="ds-lbig"', v(f(us[k]), rank(k)), g => v(f(g[k]), d(g[k])), v(f(M[k]), d(M[k])))).join('')}
       ${SMALL.map(([h, f]) => row(h, '', esc(f(us)), g => esc(f(g)), '')).join('')}</tbody></table>`;
    };
    const drawChips = () => {
      const q = input.value.trim().toLowerCase(), full = pick.length >= MAX;
      const list = others.filter(g => !pick.includes(g.id) && (!q || `${g.name} ${g.en || ''}`.toLowerCase().includes(q))).sort((a, b) => (b.ccu ?? 0) - (a.ccu ?? 0)).slice(0, 8);
      box.querySelector('.ds-lpk label b').textContent = `${pick.length}/${MAX}${full ? ' · 위에서 ×로 하나를 빼면 바꿀 수 있어요' : ''}`;
      chips.innerHTML = list.map(g => `<button type="button" class="ds-chip" data-id="${g.id}"${full ? ' disabled' : ''}>+ ${esc(g.name)}</button>`).join('') || `<span class="ds-src">맞는 게임이 없어요.</span>`;
    };
    box.addEventListener('click', e => {
      const id = e.target.closest('button[data-id]')?.dataset.id;
      if (!id) return;
      if (pick.includes(id)) pick = pick.filter(x => x !== id); else if (pick.length < MAX) { pick.push(id); input.value = ''; }
      try { localStorage.setItem(KEY, JSON.stringify(pick)); } catch {}
      drawTable(); drawChips(); input.focus({ preventScroll: true });
    });
    input.addEventListener('input', drawChips);
    drawTable(); drawChips();
    box.hidden = false;
  }

  // ---------- Steam 탭(#steam): 한국 게임 · 인기 순위 100위 · 인기 신작
  // 데이터: steam_games.json (steam_games.yml이 3시간마다 갱신, 공개 수치만). 여기서는 읽기만 한다
  const SHORT = 20, STEAM = [['kr', '한국 게임'], ['top', '인기 순위 100위'], ['new', '인기 신작']];
  function steam(T) {
    const box = document.querySelector('#dsst > section'), OURS = '2074920';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = v => v ? n(v) : '–', kr = g => g.tiers.includes('kr'), games = T.games.filter(g => g.status !== 'dropped');
    const LIST = {
      kr: games.filter(kr).sort((a, b) => a.soon - b.soon || (b.ccu_now || 0) - (a.ccu_now || 0)),
      top: games.filter(g => g.tiers.includes('top') && g.top_rank).sort((a, b) => a.top_rank - b.top_rank),
      new: games.filter(g => g.tiers.includes('new') && g.new_rank).sort((a, b) => a.new_rank - b.new_rank),
    };
    const spark = g => {
      const v = (g.series || []).slice(-56).map(p => p[1]);
      if (v.length < 2 || !Math.max(...v)) return '–';
      const mx = Math.max(...v), mn = Math.min(...v);
      return `<svg width="96" height="26" viewBox="0 0 96 26" aria-hidden="true"><polyline points="${v.map((q, i) => `${(2 + i * 92 / (v.length - 1)).toFixed(1)},${(23 - (q - mn) / (mx - mn || 1) * 20).toFixed(1)}`).join(' ')}"/></svg>`;
    };
    const move = g => {
      if (!(g.last_week_rank > 0)) return '<span class="ds-am">새로 진입</span>';
      const d = g.last_week_rank - g.top_rank;
      return d ? `<span class="${d > 0 ? 'ds-up' : 'ds-dn'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}</span>` : '그대로';
    };
    const when = g => g.soon ? `${esc(g.release_text || '미정')} 예정` : esc((g.release || '').replace(/-/g, '.')) || '–';
    let tab = 'kr', all = false;
    box.innerHTML = `<div class="ds-sth"><div class="ds-dtabs" role="group" aria-label="목록 고르기">${STEAM.map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('')}</div>
      <input type="search" placeholder="게임·회사 이름" aria-label="게임·회사 이름으로 찾기" autocomplete="off"></div>
     <div class="ds-stw"></div><button type="button" class="ds-to ds-more"></button>`;
    const input = box.querySelector('input'), more = box.querySelector('.ds-more');
    const draw = () => {
      const q = input.value.trim().toLowerCase(), L = LIST[tab].map((g, i) => [g, tab === 'kr' ? (g.soon ? '–' : i + 1) : g[tab + '_rank']])
        .filter(([g]) => !q || [g.name, g.name_en, g.dev, g.pub, g.kr_why].join(' ').toLowerCase().includes(q));
      const shown = all || q ? L : L.slice(0, SHORT);
      box.querySelectorAll('[data-k]').forEach(b => { const on = b.dataset.k === tab; b.classList.toggle('ds-on', on); b.setAttribute('aria-pressed', on); });
      // 비교표와 같은 이유로 머리글에 th를 쓰지 않는다 (app.js가 휴대폰에서 th 표를 카드로 바꾼다)
      const head = ['순위', '게임', '지금 동접', '동접 흐름', '24시간 최고', tab === 'top' ? '지난주 대비' : '출시일', '리뷰 긍정률'];
      box.querySelector('.ds-stw').innerHTML = shown.length ? `<table><thead><tr>${head.map(h => `<td role="columnheader">${h}</td>`).join('')}</tr></thead><tbody>${shown.map(([g, rank]) => `<tr${g.appid === OURS ? ' class="ds-us"' : ''}><td>${rank}</td>
        <td><a href="https://store.steampowered.com/app/${encodeURIComponent(g.appid)}/" target="_blank" rel="noopener">${esc(g.name)}</a>${tab !== 'kr' && kr(g) ? '<i>한국 게임</i>' : tab !== 'top' && g.top_rank ? `<i>인기 ${g.top_rank}위</i>` : ''}<small>${esc([kr(g) && g.kr_why || g.dev, g.group !== '기타' && g.group].filter(Boolean).join(' · '))}</small></td>
        <td><b>${g.soon && tab === 'kr' ? '출시 전' : num(g.ccu_now)}</b></td><td>${spark(g)}</td><td>${num(g.peak24)}</td><td>${tab === 'top' ? move(g) : when(g)}</td><td>${g.reviews?.pos == null ? '–' : Math.round(g.reviews.pos) + '%'}</td></tr>`).join('')}</tbody></table>` : '<p class="ds-stn">맞는 게임이 없어요.</p>';
      more.hidden = shown.length === L.length;
      more.textContent = `나머지 ${L.length - shown.length}개 더 보기`;
    };
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-k]');
      if (b) { tab = b.dataset.k; all = false; draw(); } else if (e.target === more) { all = true; draw(); }
    });
    input.addEventListener('input', draw);
    draw();
  }

  // ---------- 넥슨 탭(#nexon): 다른 넥슨 게임의 업데이트·이벤트·캐시샵 운영과 마비노기 경매장
  // 데이터: nexon_games.json (scripts/nexon_games.py가 하루 한 번, 넥슨 오픈 API). 열쇠가 등록된 게임만 나오고, 하나도 없으면 탭도 없다
  function nexon(games) {
    const box = $('dsnx'), KIND = [['update', '업데이트'], ['event', '이벤트'], ['shop', '캐시샵']], FULL = 20;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const live = games.filter(g => g.update), mabi = games.find(g => g.cats);
    // 최근 1년 동안 업데이트 글이 올라온 날 사이의 간격(가운데 값)
    const pace = dates => {
      const d = [...new Set(dates)].filter(x => x > addD(today, -365)).sort(), g = d.slice(1).map((x, i) => (day(x) - day(d[i])) / 864e5).sort((a, b) => a - b), m = g.length >> 1;
      return g.length < 2 ? '–' : `${Math.round(g.length % 2 ? g[m] : (g[m - 1] + g[m]) / 2)}일`;
    };
    const last = dates => { const d = dates.filter(Boolean).sort().pop(); return d ? `${md(d)}<small>${Math.max(0, Math.round((day(today) - day(d)) / 864e5))}일 전</small>` : '–'; };
    const on = x => x.always || ((!x.start || x.start <= today) && (!x.end || x.end >= today));
    // API가 최근 20개까지만 주므로, 20개가 모두 진행 중이면 '20개 이상'이다
    const count = L => { if (!L) return '–'; const k = L.filter(on).length; return k >= FULL ? `${FULL}개 이상` : `${k}개`; };
    const term = x => x.always ? '상시' : x.end ? `${x.start ? md(x.start) : ''} ~ ${md(x.end)}` : x.date ? md(x.date) : '–';
    const row = (name, dates, ev, shop, us) => `<tr${us ? ' class="ds-us"' : ''}><td>${name}</td><td>${last(dates)}</td><td><b>${pace(dates)}</b></td><td>${ev}</td><td>${shop}</td></tr>`;
    const tfd = (D.updates || []).map(u => u[1]);
    const table = (cls, head, rows) => `<div class="ds-stw"><table class="${cls}"><thead><tr>${head.map(h => `<td role="columnheader">${h}</td>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
    const gold = v => v >= 1e8 ? `${n(Math.round(v / 1e8))}억` : v >= 1e4 ? `${n(Math.round(v / 1e4))}만` : n(v);
    box.innerHTML = (live.length ? `<section class="ds-g ds-st" aria-label="넥슨 게임 운영 비교"><div class="ds-lab">넥슨 게임 운영 비교</div>
      ${table('ds-nxc', ['게임', '최근 업데이트', '업데이트 간격', '진행 중 이벤트', '판매 중 캐시샵'], row('퍼스트 디센던트', tfd, '–', '–', 1) + live.map(g => row(esc(g.name), g.update.map(x => x.date), count(g.event), count(g.shop))).join(''))}</section>
     <section class="ds-g ds-st" aria-label="게임별 공지"><div class="ds-sth"><div class="ds-dtabs" role="group" aria-label="게임 고르기">${live.map(g => `<button type="button" data-g="${g.id}">${esc(g.name)}</button>`).join('')}</div>
      <div class="ds-dtabs" role="group" aria-label="종류 고르기">${KIND.map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('')}</div></div><div class="ds-nxl"></div></section>` : '')
     + (mabi ? `<section class="ds-g ds-st" aria-label="마비노기 경매장"><div class="ds-lab">마비노기 경매장 · 1시간 거래</div>
      <p class="ds-stn"><b>${n(mabi.trades)}건${mabi.partial ? ' 이상' : ''}</b> · ${gold(mabi.gold)} 골드</p><div class="ds-nxm">
      ${table('ds-nxc', ['거래 금액이 큰 종류', '거래', '금액(골드)'], mabi.cats.map(c => `<tr><td>${esc(c[0])}</td><td>${n(c[1])}</td><td><b>${gold(c[2])}</b></td></tr>`).join(''))}
      ${table('ds-nxc', ['많이 거래된 아이템', '거래', '개당 가격(가운데 값)'], mabi.items.map(c => `<tr><td>${esc(c[0])}</td><td>${n(c[1])}</td><td><b>${gold(c[2])}</b></td></tr>`).join(''))}</div></section>` : '')
     + `<p class="ds-src">Data based on NEXON Open API</p>`;
    if (!live.length) return;
    let g = live[0], kind = 'update';
    const draw = () => {
      if (!g[kind]) kind = 'update';
      box.querySelectorAll('[data-g],[data-k]').forEach(b => { const cur = b.dataset.g ? b.dataset.g === g.id : b.dataset.k === kind; b.classList.toggle('ds-on', cur); b.setAttribute('aria-pressed', cur); if (b.dataset.k) b.hidden = !g[b.dataset.k]; });
      const L = kind === 'update' ? g[kind] : g[kind].filter(on);
      box.querySelector('.ds-nxl').innerHTML = (L.length ? table('ds-nxc ds-nxn', ['제목', kind === 'update' ? '올라온 날' : '기간'], L.map(x => `<tr><td>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}</td><td>${kind === 'update' ? md(x.date) : term(x)}</td></tr>`).join('')) : '<p class="ds-stn">지금 진행 중인 항목이 없어요.</p>');
    };
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.g) g = live.find(x => x.id === b.dataset.g); else kind = b.dataset.k;
      draw();
    });
    draw();
  }

  // ---------- 대시보드 ↔ Steam ↔ 넥슨: 위쪽 메뉴는 그대로 두고 아래 내용만 바꾼다
  let asked = false;
  const pane = () => {
    const st = $('dsst'), nx = $('dsnx'), on = location.hash === '#steam';
    if (!st) return;
    const cur = on ? st : location.hash === '#nexon' && NX.length ? nx : location.hash === '#play' ? $('dspl') : location.hash === '#fdpm' ? $('dsfd') : $('dsbm');
    view.querySelectorAll('.ds-dwrap').forEach(w => { w.hidden = w !== cur; });
    if(cur===$('dsfd'))choose();
    if (cur === nx && !nx.innerHTML) nexon(NX);
    view.querySelectorAll('nav.ds-dtabs a').forEach(a => {
      const cur = a.getAttribute('href') === location.hash;
      a.classList.toggle('ds-on', cur);
      if (cur) { a.setAttribute('aria-current', 'page'); a.parentNode.scrollLeft = a.offsetLeft - a.parentNode.offsetLeft - 40; } else a.removeAttribute('aria-current');
    });
    if (!on || asked) return;
    asked = true;
    fetch('steam_games.json').then(r => r.json()).then(steam).catch(() => { asked = false; st.querySelector('section').innerHTML = '<p class="ds-src">Steam 데이터를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>'; });
  };

  // ---------- 화면 전환: 다른 라우터들(app·biz·office)보다 늦게 돌아 다른 화면을 숨긴다
  const genre=document.createElement('section');
  genre.id='dsloot';genre.className='panel ds-loot';genre.hidden=true;
  $('gdetail').after(genre);
  fetch('looter_games.json').then(r=>r.json()).then(loot).catch(()=>{genre.hidden=true});
  const route = () => {
    const on = ['#dash', '#play', '#fdpm', '#steam', '#nexon'].includes(location.hash);
    view.hidden = !on;
    if (!on) return;
    document.querySelectorAll('main > section').forEach(s => { if (s !== view) s.hidden = true; });
    document.querySelector('.app')?.classList.add('nochat');
    const back = $('ofback'); if (back) back.hidden = true;
    window.scrollTo(0, 0);
    if (!done) { done = true; load().then(render).then(() => { pane(); report(); }).catch(() => { view.innerHTML = '<p style="padding:24px">데이터를 불러오지 못했어요.</p>'; }); } else pane();
  };
  addEventListener('hashchange', () => setTimeout(route, 60));
  setTimeout(route, 60);
})();

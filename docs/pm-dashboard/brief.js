// 홈과 판단 노트는 같은 시점의 검증된 에이전트 결과를 사용한다.
window.pmBrief = (() => {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  // action 필드를 도입하기 전 이미 발행된 카드에만 적용하는 편집 문구.
  const previous = [
    {caseId:'pass',original:'유료 상품 반발을 줄였는지', title:'유료 패스 출시 시 과금 반발 재발 가능성',
      text:'1.4.5에서 획득률 부스트와 할로윈 패스를 함께 출시한 후 7일간 비추천 비율이 직전 14일보다 8.3%p 상승했습니다.',
      reason:'패스 판매를 계획한다면 일정 확정 전에 성장 이벤트와 분리할 수 있어 먼저 검토합니다.',
      action:'무료 보상 선공개 및 성장 이벤트와 판매 일정 분리'},
    {caseId:'inventory',original:'가방 정리 피로를 줄였는지', title:'소지품 부족으로 인한 파밍 피로',
      text:'가방이 자주 차서 파밍 도중 전투를 멈추고 장비를 정리해야 한다는 의견이 나왔습니다.',
      reason:'반복 플레이가 끊기는 지점이 구체적이어서 난이도 조정보다 먼저 재현해 볼 수 있습니다.',
      action:'자동 분해 기능 및 소지품 보관 한도 개선'},
    {caseId:'challenge',original:'전투 난이도 조절이 맞는지', title:'낮은 전투 난이도로 인한 성장 체감 저하',
      text:'적이 너무 빨리 쓰러져 캐릭터 육성과 장비 조합의 필요성을 느끼기 어렵다는 의견이 나왔습니다.',
      reason:'일괄 상향은 신규 유저에게 부담이 될 수 있어 누적 플레이 시간별 반응을 비교한 뒤 결정합니다.',
      action:'선택형 고난도 콘텐츠 확대 검토'}
  ];
  const criteria = [
    ['사업 영향도','구매 결정이나 반복 플레이에 어떤 영향을 주는가?'],
    ['이슈 지속성','패치 후 7일과 14일에도 같은 변화가 이어지는가?'],
    ['재발 가능성','유사한 상품이나 패치에서 같은 불만이 있었는가?'],
    ['대응 시급성','지금 조정하지 않으면 출시 후 변경이 어려운가?']
  ];
  function normalize(a) {
    if (!Array.isArray(a?.risks)) return null;
    let risks = a.risks.filter(r => r?.title && r.text);
    if (!risks.length) return null;
    const legacy = a.at === '2026-12-23 03:45' && risks.length === previous.length && previous.every(
      item => risks.some(r => !r.action && r.title === item.original));
    if (legacy) {
      risks = previous;
    }
    return {...a, source:legacy ? 'PM 편집' : 'AI 제안', risks:risks.slice(0, 3).map(r=>legacy?r:{...r,caseId:null}), stale:a.status !== 'ok' || a.date !== today,
      summary:legacy ? '유료 패스 출시 일정과 반복 파밍 중 가방 정리 부담을 먼저 점검합니다.' : a.summary,
      judgment:legacy ? editorial.judgment : a.judgment};
  }
  const data = fetch('agent.json',{cache:'no-store'}).then(r => r.ok ? r.json() : null)
    .then(normalize).catch(() => null);
  // The same release labels are used in the summary and the detailed review.
  const reports = fetch('reports.json').then(r=>r.ok?r.json():null).catch(()=>null);
  function versions(el,voc,rp) {
    const finished=(rp?.order||[]).find(v=>Number.isFinite(rp.items?.[v]?.steam?.c14));
    el.className='review-versions';
    for(const [name,value] of [['운영 버전',api.version],['상세 분석',voc?.version],['완료 리포트',finished]]){
      const item=document.createElement('span');
      const version=document.createElement('b');version.textContent=value||'집계 중';item.append(name+'  ',version);
      el.append(item);
    }
  }
  const editorial={source:'PM 검토 기록',version:'1.4.12',date:'2026-12-23',risks:previous,
    judgment:'패스 판매가 예정돼 있다면 무료 보상을 먼저 알리고 성장 이벤트와 판매 일정을 나눕니다. 판매 계획이 없다면 가방 정리로 전투가 끊기는 구간부터 점검합니다.'};
  // AI 글은 보통 새벽에 바뀐다. 하루 넘게 밀리면 PM 검토 기록을 먼저 보여 주고, AI 글은 버튼으로 연다.
  const late=a=>Boolean(a) && Date.parse(today)-Date.parse(a.date) > 864e5;
  data.then(a=>{if(late(a))api.archive=true;});
  const api={today,data,criteria,reports,versions,selected:0,archive:false,editorial};
  return api;
})();

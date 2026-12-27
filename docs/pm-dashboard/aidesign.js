// AI 운영 센터 · AI 설계 구조 (코드에 실제로 들어간 구조와 설계 원리)
{const box=document.getElementById('aid');if(box){
 const E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 const ENG={r:['규칙','0원'],c:['Claude','구독 안']};
 const LANES=[
  ['① AI 서치','질문 → 답','대시보드 · Slack · MCP',[
   ['q','💬','질문','r'],['guard','🚧','가드레일','r','범위 밖 거절'],['date','📅','날짜 해석','r','최대 24개월'],['route','🧭','라우팅','r','시맨틱 사전'],['plan','📝','분석 계획','r','도구·기간'],
   ['agents','🤖','전문 에이전트 4','c','KPI · 리스크 · 경쟁작 · 사례'],['ans','🧾','3단 답','c','결과 · 인사이트 · 제안'],['ground','🔎','근거 검사','r','없는 숫자 → 확인 필요'],['mon','👀','모니터링','r','사람 검수']]],
  ['② BM · 이벤트 회의실','기획 → 출시 결정','대시보드 · Slack',[
   ['brief','✏️','기획 한 줄','r'],['ask','❓','되묻기','r','최대 3개'],['five','👥','AI 다섯','r','사례 · 기획 · 점검 · QA · 마케팅'],['diag','⚠️','어긋남 감지','r','6종 · 필요할 때만'],
   ['approve','✋','사람 승인','r','가격 · 공지'],['docs','📄','부서 문서 6종','r'],['impact','🌊','변경 파급','r','도미노'],['gate','🚦','출시 관문','r']]],
  ['③ 자동 운영','수집 → 알림','GitHub Actions',[
   ['collect','⚙️','매일 수집','r','Steam · 넥슨 · 경쟁작'],['valid','✅','검증','r'],['risk','📊','패치 리스크','r'],['live','🔴','라이브 감지','r','매시'],
   ['chat','🗣️','채팅 분류','c','번역 · 긍정/부정'],['report','📨','주간 리포트','r','키 있으면 Claude'],['slack','🔔','라이브·위험 표시','r','대시보드']]]];
 const P=[
  ['너무 일찍 끼어드는 AI','부를 때 · 정해진 때만 말함','PITCH 2026.10','should_speak',['five','diag']],
  ['협업이 어긋나도 모름','어긋남 6종 진단 · 아니면 조용히','ProACT 2026.7 (KAUST·Stanford)','Room.diagnose',['diag']],
  ['AI가 혼자 결정','가격 · 공지는 사람 승인','Agentic Teammates 2026.9 (Google)','Room.approve',['approve','gate']],
  ['준비 중 자료 무단 공유','비공개 방 내용 이동 금지','Agentic Teammates 2026.9 (Google)','can_share',['docs']],
  ['오래된 자료를 사실처럼 인용','답마다 자료 기준일 · 모든 행동 기록','Agentic Teammates 2026.9 (Google)','as_of · Room.log',['ans','five']],
  ['그럴듯한 지어내기','자료 없으면 "없음"','조수경 2026.2 설계원리','find_cases(min_score=3)',['five','ground']],
  ['같은 실수 반복','회고 등록 → 다음 기획에서 검색','사례 기반 추론 (조수경 4.1)','register_case',['five','mon']],
  ['빠진 정보 · 변경 도미노','되묻기 · 바뀐 값 들어간 문서 표시','Surk 외 2026.3','clarify · Room.impact',['ask','impact']],
  ['출시 판단 쏠림','AI는 의견만 · 결정은 사람','GoNoGo 2024 (Volvo)','go_no_go → decider',['gate','approve']],
  ['질문마다 제각각 해석','가드레일 · 시맨틱 사전 · 계획 먼저','넥슨 AI 서치 구조','orchestrator.py',['guard','route','plan']],
  ['숫자 환각','도구 결과에 없는 숫자 → 확인 필요','AI 서치 근거 검사','qa_monitor flags',['ground','mon']],
  ['비용 폭주','규칙 엔진 우선 · 유료 기능은 키 넣을 때만','무료 운영 원칙','키 없으면 건너뜀',['report','chat']]];
 box.textContent='';
 const hd=E('div','aidh');hd.append(E('h2','','AI 설계 구조'));const lg=E('div','aidlg');Object.entries(ENG).forEach(([k,[a,b]])=>{const s=E('span','eg '+k);s.append(E('i'),E('b','',a),document.createTextNode(' '+b));lg.append(s)});hd.append(lg);box.append(hd);
 const lanes=E('div','aidlanes');
 LANES.forEach(([n,sub,ch,steps])=>{const L=E('div','aidl'),h=E('div','aidlh');h.append(E('b','',n),E('span','',sub),E('em','',ch));const row=E('div','aidrow');
  steps.forEach(([id,ic,nm,eng,kw],i)=>{if(i)row.append(E('span','aar','→'));const s=E('div','ast '+eng);s.dataset.id=id;s.append(E('span','ai',ic),E('b','',nm));if(kw)s.append(E('span','ak',kw));s.append(E('span','ae',ENG[eng][0]));row.append(s)});
  L.append(h,row);lanes.append(L)});
 box.append(lanes);
 box.append(E('h3','aidh3','설계 원리 · 문제 → 규칙 → 근거'));
 const g=E('div','aidp');
 P.forEach(([pb,rule,src,code,at])=>{const c=E('div','apc');const r1=E('div','ap1');r1.append(E('span','tg bad','문제'),E('b','',pb));const r2=E('div','ap2');r2.append(E('span','tg ok','규칙'),E('b','',rule));const r3=E('div','ap3');r3.append(E('span','tg src','근거'),E('span','',src));const r4=E('code','',code);c.append(r1,r2,r3,r4);
  const on=v=>at.forEach(id=>box.querySelectorAll(`.ast[data-id="${id}"]`).forEach(x=>x.classList.toggle('hl',v)));c.onmouseenter=()=>on(true);c.onmouseleave=()=>on(false);g.append(c)});
 box.append(g)}}

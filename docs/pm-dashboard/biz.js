(()=>{
const D=JSON.parse(document.getElementById('biz-data').textContent);
const $=id=>document.getElementById(id),E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const NS='http://www.w3.org/2000/svg',S=(t,a)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);return e};
const fmt=n=>n.toLocaleString('en-US'),pct=v=>(v>0?'+':'')+Math.round(v*100)+'%';
const ym=(m,k)=>{let[y,mo]=m.split('-').map(Number);mo+=k;while(mo>12){mo-=12;y++}while(mo<1){mo+=12;y--}return y+'-'+String(mo).padStart(2,'0')};
const M={};D.ccu.forEach(r=>M[r[0]]=r[1]);const months=D.ccu.map(r=>r[0]);const last=months[months.length-1];
const season=s=>{const b=M[ym(s,-1)];return{bump:Math.max(M[s],M[ym(s,1)])/b-1,keep:M[ym(s,2)]/b,idx:[0,1,2,3,4].map(i=>M[ym(s,i-1)]!=null?Math.round(M[ym(s,i-1)]/b*100):null)}};
const s3=season('2025-08'),s4=season('2026-08');
const yoy=M[last]/M[ym(last,-12)]-1;
const G={};D.rivals.forEach(([g,m,a])=>{(G[g]??={})[m]=a});
const riv=Object.entries(G).map(([g,m])=>({g,c:m['2026-11']/m['2026-02']-1,a:D.last30[g]})).sort((a,b)=>b.c-a.c);riv.forEach((r,i)=>r.rank=i+1);
const tfd=riv.find(r=>r.g==='TFD');
const K={};D.paid.filter(p=>p[1]>='2024-12'&&p[4]!=null).forEach(p=>(K[p[2]]??=[]).push(p[4]));
const med=a=>{const b=[...a].sort((x,y)=>x-y),n=b.length;return n%2?b[(n-1)/2]:(b[n/2-1]+b[n/2])/2};
const kinds=Object.entries(K).map(([k,a])=>({k,m:med(a),n:a.length})).sort((a,b)=>b.m-a.m);
const km=k=>(kinds.find(x=>x.k===k)||{}).m;
// verdict
const v=$('bverdict');v.append('시즌으로 동접을 ',E('b',null,pct(s4.bump)),' 올려도 두 달 뒤엔 시즌 전의 ',E('b',null,Math.round(s4.keep*100)+'%'),'로 꺼진다. 문제는 유입이 아니라 유지.');
// KPIs
const kp=[['월 평균 동접 · '+last.replace('-','.'),fmt(M[last]),['전년 동월 ',[pct(yoy),yoy<0?'bb':'bg']]],
 ['시즌 4 두 달 뒤 유지율',Math.round(s4.keep*100)+'%',['시즌 전월 = 100% · 시즌 3 ',[Math.round(s3.keep*100)+'%','']]],
 ['올해 동접 변화 (2→11월)',pct(tfd.c),['루트슈터 6종 중 ',[tfd.rank+'위','bb']]],
 ['패스 출시 달 동접',(km('패스')>0?'+':'')+km('패스')+'%',['번들만 낸 달 ',[(km('번들')>0?'+':'')+km('번들')+'%','bb']]]];
kp.forEach(([l,val,[pre,[b,c]]])=>{const p=E('div','panel');p.append(E('div','l',l),E('div','v',val));const s=E('div','s',pre);s.append(E('b',c,b));p.append(s);$('bkpi').append(p)});
// hbars
const hb=(el,rows,{lab,val,txt,aux,me,col})=>{const mx=Math.max(...rows.map(r=>Math.abs(val(r))))||1;rows.forEach(r=>{const x=val(r),w=Math.abs(x)/mx*50;const row=E('div','r'+(me&&me(r)?' me':''));const t=E('span','t');const bar=E('i');bar.style.width=w+'%';bar.style.left=(x>=0?50:50-w)+'%';bar.style.background=col(r);t.append(E('s'),bar);row.append(E('span',null,lab(r)),t,E('span','n',txt(r)),E('span','a',aux(r)));el.append(row)})};
hb($('bpaid'),kinds,{lab:r=>r.k,val:r=>r.m,txt:r=>(r.m>0?'+':'')+r.m+'%',aux:r=>r.n+'회',col:r=>r.m>=0?'var(--acc)':'#6b7280'});
hb($('briv'),riv,{lab:r=>r.g,val:r=>r.c,txt:r=>pct(r.c),aux:r=>(r.a/1000).toFixed(1)+'k',me:r=>r.g==='TFD',col:r=>r.g==='TFD'?'var(--bad)':r.c>=0?'var(--up)':'#6b7280'});
$('btop2').textContent=riv.filter(r=>r.g!=='TFD').slice(0,2).map(r=>r.g+' '+pct(r.c)).join(', ');
const SN={'1.1.0':'시즌 1','1.3.0':'시즌 3','1.4.0':'시즌 4'};
hb($('bneg'),D.season_neg,{lab:r=>SN[r[0]]||r[0],val:r=>r[1],txt:r=>'+'+r[1]+'%p',aux:r=>r[0],col:r=>r[1]>=10?'var(--bad)':'#6b7280'});
// patch risk
if(D.risk){const R=D.risk,L=R.latest,lc={'높음':'bb','주의':'bw','낮음':'bg'}[L.level];
const rv=$('brv');rv.append(E('span','rver',L.version),E('b','rlv '+lc,L.level),E('span','rpp','7일 비추천 예측 '+(L.predicted_pp>0?'+':'')+L.predicted_pp+'%p'));
L.major_changes.forEach(c=>{const li=E('li');li.append(E('span','rt',c.type),E('span',null,c.target));li.title=c.quote;$('brc').append(li)});
const has=new Set(L.features);R.effects.filter(e=>Math.abs(e.effect_pp)>=5).forEach(e=>{const li=E('li',has.has(e.feature)?'on':'');li.append(E('i',null,has.has(e.feature)?'●':'○'),E('span',null,e.feature),E('b',e.effect_pp>0?'bb':'bg',(e.effect_pp>0?'+':'')+e.effect_pp+'%p'),E('small',null,e.n+'회'));$('brf').append(li)});
const B=R.back;$('brb').append('검증 ',E('b',null,B.n+'개 패치'),' · 높음·주의 → 악화 ',E('b','bb',B.flag_worse_pct+'%'),' · 낮음 → ',E('b','bg',B.low_worse_pct+'%'))}
// ===== AI 운영 센터 =====
const REPO='https://github.com/darudari/tfd-pm-workspace';
const O=D.ops||{last:{},history:[]},LS=O.last||{};
const inl=(p,t)=>String(t).split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/).forEach(s=>{if(!s)return;const m=s.match(/^\*\*(.+)\*\*$/)||s.match(/^\*(.+)\*$/);if(m)p.append(E('b',null,m[1]));else p.append(s)});
const md=(el,txt)=>{el.replaceChildren();let ul=null;String(txt).split('\n').forEach(l=>{l=l.trim();if(!l)return;if(/^#\s/.test(l)){ul=null;el.append(E('p','sh',l.replace(/^#+\s*/,'')));return}if(/^_.*_$/.test(l)){ul=null;el.append(E('p','cx',l.slice(1,-1)));return}if(/^[-•]\s/.test(l)){if(!ul){ul=E('ul');el.append(ul)}const li=E('li');inl(li,l.slice(2));ul.append(li)}else{ul=null;const p=E('p');inl(p,l);el.append(p)}})};
// 다음 월요일 09:47 KST
const nextRun=()=>{const n=new Date(Date.now()+9*3600e3);const d=new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate()));let add=(8-d.getUTCDay())%7;if(add===0&&(n.getUTCHours()*60+n.getUTCMinutes())>=9*60+47)add=7;d.setUTCDate(d.getUTCDate()+add);return (d.getUTCMonth()+1)+'/'+d.getUTCDate()+'(월) 09:47'};
const lastSent=LS.sent_at?LS.sent_at.slice(5).replace('-','/'):(LS.date?LS.date.slice(5).replace('-','/'):'—');
const sentOk=!LS.slack||/보냄/.test(LS.slack);
const aiOn=LS.engine&&!/규칙/.test(LS.engine);
// 상단 현황 띠
{const st=$('bops');const R=D.risk&&D.risk.latest;
 const tile=(k,v,s,c)=>{const t=E('span','ot');t.append(E('small',null,k),E('b',c||null,v),E('i',null,s));st.append(t)};
 tile('Slack 주간 리포트',sentOk?'연결됨':'발송 실패',' #tfd-pm · 최근 '+lastSent+' · 다음 '+nextRun(),sentOk?'bg':'bb');
 if(R)tile('다음 패치 리스크',R.version+' '+R.level,'7일 비추천 예측 '+(R.predicted_pp>0?'+':'')+R.predicted_pp+'%p',{'높음':'bb','주의':'bw','낮음':'bg'}[R.level]);
 tile('질문 에이전트','전문 4 · 라우팅','계획 먼저 → 3단 답 · Slack 봇 구현 완료 · 대기','bg');
 tile('요약 엔진',aiOn?'Claude':'규칙 기반',aiOn?'근거 없는 숫자 자동 차단':'Claude 요약 구현 완료 · 대기',aiOn?'bg':'bw');
 st.append(E('span','og','운영 센터 →'))}
// 설정
{const dl=$('oset');const row=(k,v,c)=>{dl.append(E('dt',null,k));const dd=E('dd',c||null);if(v instanceof Node)dd.append(v);else dd.textContent=v;dl.append(dd)};
 row('Slack','TFD PM 워크스페이스 · #tfd-pm');
 row('주간 리포트','매주 월 09:47 · 다음 '+nextRun());
 row('최근 발송',lastSent+(LS.slack?' · '+LS.slack:''),sentOk?'':'bb');
 row('요약 엔진',(LS.engine||'—')+(aiOn?'':' · Claude 요약은 구현 완료, API 비용 때문에 대기'),aiOn?'':'bw');
 row('데이터 수집','매일 09:17 · Steam·넥슨·경쟁작');
 row('패치 리스크','주간 리포트 때 · 새 패치노트 자동 태깅');
 row('질문봇 (Slack)','구현 완료 · 대기 (API 비용) · 대시보드 질문은 지금 작동','bw');
 const sec=E('span');[['SLACK_WEBHOOK_URL',true],['ANTHROPIC_API_KEY',false]].forEach(([n,ok])=>{const x=E('span','sk '+(ok?'on':'idle'),(ok?'✓ ':'○ ')+n+(ok?'':' 대기'));sec.append(x)});row('비밀값 (12/16)',sec);
 const bt=$('obtn');[['지금 리포트 보내기',REPO+'/actions/workflows/weekly_report.yml','Run workflow 누르기'],['발송 시간 바꾸기',REPO+'/edit/main/.github/workflows/weekly_report.yml','cron 줄 수정 (UTC)'],['Claude API 키 넣기',REPO+'/settings/secrets/actions/new','이름 ANTHROPIC_API_KEY'],['실행 기록',REPO+'/actions',''],['Slack 앱 설정','https://api.slack.com/apps','']].forEach(([t,u,h])=>{const a=E('a','obt',t);a.href=u;a.target='_blank';a.rel='noopener';if(h)a.title=h;bt.append(a)})}
// Slack 리포트 원문·이력
{const box=$('orep'),hs=$('ohist');const show=i=>{const h=O.history[i];const m=E('div','sm');const av=E('i','av b','AI');const c=E('div');const nm=E('p','nm','tfd-pm ');nm.append(E('span','sapp','앱'),E('small',null,h.date===LS.date&&LS.sent_at?LS.sent_at:h.date));const body=E('div');md(body,h.text);c.append(nm,body);m.append(av,c);box.replaceChildren(m);[...hs.children].forEach((b,j)=>b.setAttribute('aria-pressed',j===i))};
 if(O.history.length){O.history.forEach((h,i)=>{const b=E('button','oh',h.date.slice(5).replace('-','/'));b.type='button';b.onclick=()=>show(i);hs.append(b)});show(0)}else box.append(E('p','muted','아직 보낸 리포트 없음'))}
// ===== 바로 물어보기 (AI 서치 구조) =====
// 질문 → 오케스트레이터(router.js: 가드레일·날짜·라우팅·계획) → 전문 에이전트(해당 도구만) → 3단 답 → 검사 → 기록·사람 검수
{const A=D.ai||{},SEM=A.sem,RT=window.Router;const src=(o,s)=>Object.assign(o,{source:s});
 const W=D.warroom||{cases:[],calendar:[],kind_median:{}},PL=window.Planner;
 const KW=[['콜라보',/콜라보|collab/i],['패스',/패스|pass/i],['번들',/번들|패키지|bundle|package/i],['기타',/할인|쿠폰|세일/]];
 const inRange=(d,s,e)=>(!s||d>=s)&&(!e||d<=e);
 const TOOLS=[
  {name:'ccu_monthly',description:'TFD 월 평균 동시접속자(Steam, 외부 집계). 2024-07부터.',inputSchema:{type:'object',properties:{since:{type:'string',description:'YYYY-MM'}}},
   execute:({since='2025-01'}={})=>src({rows:D.ccu.filter(r=>r[0]>=since).map(r=>({month:r[0],avg:r[1],peak:r[2]}))},'TFD 월 평균 동접')},
  {name:'ccu_daily',description:'TFD 일별 동접(하루 1회 순간값, 자체 수집). 월 평균과 직접 비교 금지.',inputSchema:{type:'object',properties:{start:{type:'string'},end:{type:'string'}}},
   execute:({start='',end=''}={})=>{const rows=(A.daily||[]).filter(r=>inRange(r.date,start,end));return src({rows,days:rows.length,avg:rows.length?Math.round(rows.reduce((s,r)=>s+r.players,0)/rows.length):null,note:'하루 1회 순간값'},'TFD 일별 동접')}},
  {name:'season_effect',description:'시즌 시작 전월 동접=100 기준 시즌 3·4 지수(전월, 시작월, +1~+3개월).',inputSchema:{type:'object',properties:{}},
   execute:()=>src({base:'시즌 시작 전월=100',labels:['전월','시작월','+1개월','+2개월','+3개월'],season3_2025_08:s3.idx,season4_2026_08:s4.idx},'시즌 효과 지수')},
  {name:'paid_item_impact',description:'유료 상품(패스·콜라보·번들·기타) 업데이트별 출시 달 동접 전월 대비 변화(%)와 종류별 중앙값(2024-12~). 월 단위 상관.',inputSchema:{type:'object',properties:{}},
   execute:()=>src({median_by_kind:kinds.map(k=>({kind:k.k,median_pct:k.m,n:k.n})),updates:D.paid.map(p=>({version:p[0],date:p[1],kind:p[2],items:p[3],ccu_change_pct:p[4]}))},'유료 상품 업데이트 표')},
  {name:'revenue_signals',description:'매출 대리 지표: 넥슨 IR의 TFD 언급(금액 미공개), Steam 판매 순위. TFD 단독 매출은 없음.',inputSchema:{type:'object',properties:{}},
   execute:()=>src(Object.assign({},A.rev||{},{source:undefined}),'매출 대리 지표')},
  {name:'weekly_report',description:'이번 주 Slack으로 보낸 주간 사업 리포트 원문.',inputSchema:{type:'object',properties:{}},
   execute:()=>src({text:D.weekly,date:D.weekly_date,engine:D.weekly_engine},'주간 리포트')},
  {name:'patch_risk',description:'다음 패치의 출시 전 리스크 등급: 핵심 변경, 위험 신호별 과거 7일 비추천 영향, 검증 적중률.',inputSchema:{type:'object',properties:{}},
   execute:()=>src({latest:D.risk.latest,effects:D.risk.effects,backtest:D.risk.back},'패치 리스크 점수')},
  {name:'update_reaction',description:'업데이트별 직후 7일 Steam 비추천 비율 변화(%p)와 평소 대비 순위(90 이상=악화).',inputSchema:{type:'object',properties:{version:{type:'string'}}},
   execute:({version}={})=>src({rows:D.react.filter(r=>!version||r[0]===version).slice(-12).map(r=>({version:r[0],date:r[1],change7_pp:r[2],rank7:r[3]}))},'업데이트 후 반응')},
  {name:'rival_compare',description:'루트슈터 6종 월 평균 동접 변화율(2026-02→2026-11), 순위, 최근 30일 평균, 월별 값.',inputSchema:{type:'object',properties:{game:{type:'string'}}},
   execute:({game}={})=>src({rows:riv.map(r=>({game:r.g,change_pct:Math.round(r.c*100),rank:r.rank,avg_last30:r.a})),monthly:game?D.rivals.filter(r=>r[0]===game).map(r=>({month:r[1],avg:r[2]})):undefined},'경쟁작 동접')},
  {name:'rival_updates',description:'최근 N일(1~90) 경쟁작·TFD Steam 업데이트 공지 제목과 날짜.',inputSchema:{type:'object',properties:{days:{type:'integer'}}},
   execute:({days=14}={})=>{days=Math.max(1,Math.min(90,+days||14));const rows=A.rupd||[],end=rows.length?rows[rows.length-1].date:'';const s=new Date(Date.parse(A.timing&&A.timing.window?A.timing.window.slice(0,10):end)-(days+1)*864e5).toISOString().slice(0,10);const r=rows.filter(x=>x.date>=s);const by={};r.forEach(x=>by[x.game]=(by[x.game]||0)+1);return src({since:s,rows:r,count_by_game:by,note:'공지 제목만, 본문 없음'},'경쟁작 업데이트 공지')}},
  {name:'update_timing',description:'다음 TFD 업데이트 후보일 상위 3개: 경쟁작 예상 업데이트와 겹침·연휴·이미 잡힌 패치 고려. 휴리스틱 추정.',inputSchema:{type:'object',properties:{}},
   execute:()=>src(Object.assign({},A.timing||{},{all:undefined,source:undefined}),'경쟁작 업데이트 공지 · 일정표')},
  {name:'similar_events',description:'이벤트 기획과 비슷한 과거 이벤트(같은 상품 형식, 최근 순) 최대 3건과 형식별 동접 중앙값.',inputSchema:{type:'object',properties:{brief:{type:'string'}},required:['brief']},
   execute:({brief=''}={})=>{const k=(KW.find(([,r])=>r.test(brief))||[])[0]||null;const cs=(W.cases||[]).filter(c=>k&&c.kind===k&&c.ccu_change_pct!=null).sort((x,y)=>y.date.localeCompare(x.date)).slice(0,3);return src({kind:k,found:cs.length>0,cases:cs,kind_median:W.kind_median},'라이브 이벤트 사례 도서관')}},
  {name:'event_check',description:'출시/보류 점검용: 알려진 일정(패치·연휴), 위험 신호별 과거 7일 비추천 영향, 개발 마감(D-7).',inputSchema:{type:'object',properties:{}},
   execute:()=>src({calendar:W.calendar,risk_effects:D.risk?D.risk.effects:[],dev_deadline:'시작일 7일 전'},'라이브 이벤트 사례 도서관')},
  {name:'expected_effect',description:'이벤트·상품 기획의 예상 효과 범위: 비슷한 과거 업데이트의 출시 달 동접 변화·7일 비추천 변화 10~90% 구간과 과거 검증 적중률.',inputSchema:{type:'object',properties:{brief:{type:'string'}},required:['brief']},
   execute:({brief=''}={})=>src(PL.expectedEffect(brief,D),'사례 도서관 · 패치 리스크')},
  {name:'qa_checklist',description:'기획 한 줄 → 출시 전 QA 체크리스트 초안(결제·대상 경계값·기간·표기·과거 교훈, 우선순위).',inputSchema:{type:'object',properties:{brief:{type:'string'}},required:['brief']},
   execute:({brief=''}={})=>src(PL.qaChecklist(brief,D),'기획 문장 · 사례 도서관')},
  {name:'revenue_estimate',description:'추정 매출 범위(가정): 월 최고 동접 × 공개 벤치마크 가정 낮게~높게 (USD, Steam만). 실제 매출 아님. 계산식·가정·출처·민감도.',inputSchema:{type:'object',properties:{}},
   execute:()=>{const r=(A.plan||{}).rev_est||{};return src({formula:r.formula,latest:r.latest,assumptions:r.assumptions,sensitivity:r.sensitivity,caveats:r.caveats,rows:(r.rows||[]).map(x=>({month:x.month,low:x.low.revenue,mid:x.mid_revenue,high:x.high.revenue}))},'추정 매출 (가정)')}},
  {name:'monetization_voice',description:'매출 대리 지표: Steam 리뷰 중 과금 언급 비율(월별, 비추천/추천). 매출 금액 아님.',inputSchema:{type:'object',properties:{}},
   execute:()=>src({rows:(A.plan||{}).voice||[],note:'단어 매칭 · 2026-09부터'},'과금 반응 (리뷰)')},
  {name:'semantic_lookup',description:'시맨틱 사전에서 데이터의 뜻·단위·측정 방식·주의점 찾기.',inputSchema:{type:'object',properties:{topic:{type:'string'}},required:['topic']},
   execute:({topic=''}={})=>{const t=topic.toLowerCase();const m=(SEM?SEM.datasets:[]).filter(d=>(d.name+' '+d.keywords.join(' ')+' '+d.id).toLowerCase().includes(t)||d.keywords.some(k=>t.includes(k.toLowerCase())));return src({found:m.length>0,items:m.slice(0,3).map(d=>({name:d.name,grain:d.grain,columns:d.columns,measured:d.measured,caveats:d.caveats}))},'시맨틱 사전')}}];
 const BY=Object.fromEntries(TOOLS.map(t=>[t.name,t]));
 const Q=['이번 패치 위험해?','다음 업데이트 언제가 좋을까?','설 복귀 패스 내면 효과 얼마나 날까?','과금 불만 요즘 늘었어?','최근 2주 경쟁작 업데이트 요약해줘','지난달 매출액 얼마야?'];
 const out=$('oqa'),inp=$('oqi');let busy=false,samp,db=null,dbTried=false;
 const getDb=async()=>{if(!dbTried){dbTried=true;try{db=await claude.use('db')}catch(e){db=null}}return db};
 const save=async rec=>{try{const d=await getDb();if(!d)return null;const id='q'+Date.now();await d.doc('qa/'+id).set(rec);return id}catch(e){return null}};
 const planCard=p=>{const c=E('div','opl'+(p.refuse?' no':''));const h=E('div','ph');h.append(E('b',null,'분석 계획'),E('span','ag',p.refuse?'답하지 않음':p.agent.name));(p.helpers||[]).forEach(x=>h.append(E('span','fl','+ '+x.name)));if(p.date_range)h.append(E('span','fl',p.date_range.label));p.flags.forEach(f=>h.append(E('span','fl',f)));c.append(h);const ol=E('ol');p.steps.forEach(s=>ol.append(E('li',null,s)));c.append(ol);return c};
 const fmt3=(el,t)=>{md(el,t);el.querySelectorAll('p').forEach(p=>{if(/^(분석 결과|핵심 인사이트|추가 분석 제안)\s*:?$/.test(p.textContent.trim()))p.className='sh2'})};
 const feedback=(rec)=>{const f=E('div','ofb');f.append('이 답 맞나요?');let id=null;[['👍','good'],['👎','bad']].forEach(([l,v])=>{const b=E('button',null,l);b.type='button';b.onclick=async()=>{[...f.querySelectorAll('button')].forEach(x=>x.setAttribute('aria-pressed',x===b));rec.review=v;const d=await getDb();if(d&&rec._id){try{await d.doc('qa/'+rec._id).update({review:v})}catch(e){}}};f.append(b)});return f};
 const ask=async q=>{if(busy||!q.trim())return;inp.value=q;busy=true;out.replaceChildren();
  try{
   if(!RT||!SEM){out.append(E('p','muted','질문 규칙을 불러오지 못했어요.'));return}
   let p=RT.route(q,SEM,new Date());
   if(!p.refuse){try{if(!samp)samp=await claude.use('sample');if(samp){const rr=await samp(RT.classifyPrompt(q,SEM),{cache:false});const pick=RT.parseChoice(rr.text);
    if(pick&&pick!=='refuse'&&pick!==p.agent.id){const p2=RT.route(q,SEM,new Date(),{force:pick});p2.flags.push('AI 라우팅: 규칙 '+p.agent.name.replace(' 에이전트','')+' → '+p2.agent.name.replace(' 에이전트',''));p=p2}
    else p.flags.push(pick===p.agent.id?'규칙·AI 라우팅 일치':pick==='refuse'?'AI는 거절 의견 → 검수 대기':'AI 라우팅 응답 없음')}}catch(e){}}
   out.append(planCard(p));
   const rec={ts:new Date().toISOString(),channel:'dashboard',question:q.slice(0,200),agent:p.agent?p.agent.id:null,tools_planned:p.tools,flags:p.refuse?['refused']:[...(p.flags.some(f=>/의도/.test(f))?['routed_default']:[]),...(p.flags.some(f=>/AI 라우팅:|거절 의견/.test(f))?['ai_rerouted']:[])],review:null};
   if(p.refuse){const a=E('div','oans');a.append(E('p',null,p.refuse));out.append(a);rec.answer=p.refuse;rec._id=await save(rec);if(rec._id)out.append(feedback(rec));refreshMon();return}
   const tr=E('p','otr','조회 준비 중…'),ans=E('div','oans');out.append(tr,ans);const used=[],results=[];
   const tools=[...p.tools,'semantic_lookup'].filter(n=>BY[n]).map(n=>({...BY[n],execute:i=>{used.push(n);tr.textContent='🔍 '+p.agent.name+' · '+used.join(' → ');try{const r=BY[n].execute(i||{});results.push(r);return r}catch(e){throw new Error('조회 실패')}}}));
   if(!samp)samp=await claude.use('sample');if(!samp){ans.append(E('p','muted','이 화면에서는 질문 기능을 쓸 수 없어요. 위 분석 계획까지만 보여요.'));return}
   const r=await samp(RT.systemPrompt(p,SEM)+'\n\n질문: '+q,{tools,cache:false,onText:({text})=>fmt3(ans,text)});fmt3(ans,r.text);
   tr.textContent='🔍 '+p.agent.name+' · '+(used.length?used.join(' → '):'도구 안 씀')+' · 출처 '+([...new Set(results.map(x=>x.source))].join(', ')||'—');
   const nums=(r.text.replace(/,/g,'').match(/\d+(?:\.\d+)?/g)||[]),blob=JSON.stringify(results).replace(/,/g,'');const bad=[...new Set(nums.filter(x=>+x>14&&!/^20\d\d$/.test(x)&&!blob.includes(x)))];
   if(bad.length)out.append(E('p','owarn','⚠️ 데이터에서 확인 안 된 숫자: '+bad.join(', ')));
   const fok=RT.formatOk(r.text);if(!fok)out.append(E('p','owarn','⚠️ 3단 답 형식이 아님'));
   Object.assign(rec,{tools_used:used,answer:r.text.slice(0,1500),flags:[...rec.flags,...(bad.length?['unverified_numbers']:[]),...(fok?[]:['format_missing']),...(used.length?[]:['no_tool_used'])],unverified:bad});
   rec._id=await save(rec);if(rec._id)out.append(feedback(rec));refreshMon()}
  catch(e){out.append(E('p','muted',e&&e.code==='rate_limited'?'잠시 뒤 다시 물어봐 주세요.':e&&e.code==='not_granted'?'질문 기능 허용이 필요해요.':'지금은 답하지 못했어요.'))}
  finally{busy=false}};
 Q.forEach(q=>{const b=E('button','oc',q);b.type='button';b.onclick=()=>ask(q);$('oqchips').append(b)});
 $('oqf').addEventListener('submit',e=>{e.preventDefault();ask(inp.value)});
 // 기획 도우미
 if($('oplf')&&PL){const run=t=>{if(!t.trim())return;$('opli').value=t;const e=PL.expectedEffect(t,D),qa=PL.qaChecklist(t,D),bt=e.backtest||{};
   const ef=$('opleff');ef.replaceChildren();const h=E('div','opl');const ph=E('div','ph');ph.append(E('b',null,'예상 효과 범위'),E('span','ag',e.brief.kind||'형식 모름'));if(e.brief.target)ph.append(E('span','fl',e.brief.target));ph.append(E('span','fl',e.basis));h.append(ph);
   const c=e.ccu_change_pct,n=e.neg7_pp;const g=E('div','mk');[['출시 달 동접',c?(c.low>0?'+':'')+c.low+' ~ '+(c.high>0?'+':'')+c.high+'%':'—',c?'중앙 '+(c.mid>0?'+':'')+c.mid+'% · '+c.n+'건':'사례 부족'],['7일 비추천',n?(n.low>0?'+':'')+n.low+' ~ '+(n.high>0?'+':'')+n.high+'%p':'—',n?'중앙 '+(n.mid>0?'+':'')+n.mid+'%p':''],['과거 적중',bt.n?bt.in_range_pct+'%':'—',bt.n?bt.in_range+'/'+bt.n+'건 범위 안':'']].forEach(([k,v,s])=>{const x=E('div');x.append(E('small',null,k),E('b',null,v),E('small',null,s));g.append(x)});h.append(g);
   e.risk_adds.forEach(a=>h.append(E('p','owarn','⚠️ '+a.signal+': 과거 7일 비추천 +'+a.neg7_add_pp+'%p ('+a.n+'회)')));
   const ul=E('ul','mq');e.cases.forEach(x=>{const li=E('li');li.append(E('i',null,x.id),E('span','t',x.kind+' · 동접 '+(x.ccu_change_pct>0?'+':'')+x.ccu_change_pct+'%'+(x.neg7_pp!=null?' · 비추천 '+(x.neg7_pp>0?'+':'')+x.neg7_pp+'%p':'')));ul.append(li)});h.append(ul);
   h.append(E('p','muted','10~90% 구간 · 월 단위 상관 · 매출 금액 아님 · 일별 동접이 쌓이면 범위가 좁아짐'));ef.append(h);
   const qb=$('oplqa');qb.replaceChildren();const q2=E('div','opl');const qh=E('div','ph');qh.append(E('b',null,'QA 체크리스트 초안'),E('span','ag',qa.n+'개'),E('span','fl','높음 '+qa.high));q2.append(qh);
   const ol=E('ul','mq');qa.items.forEach(i=>{const li=E('li');li.append(E('span','mfl'+(i.priority==='높음'?'':' lo'),i.area),E('span','t',i.check));if(i.why)li.append(E('i',null,i.why));ol.append(li)});q2.append(ol,E('p','muted',qa.note));qb.append(q2)};
  ['설 연휴 복귀 유저 패스 9,900원 2/4부터 7일, 목표 복귀 유저 동접 +10%','신규 유저 성장 재료 부스트 번들','시즌 5 시작 배틀패스 보상 하향'].forEach(t=>{const b=E('button','oc',t.split(',')[0]);b.type='button';b.onclick=()=>run(t);$('oplc').append(b)});
  $('oplf').addEventListener('submit',ev=>{ev.preventDefault();run($('opli').value)});run('설 연휴 복귀 유저 패스 9,900원 2/4부터 7일, 목표 복귀 유저 동접 +10%')}
 // 구조 띠
 if($('oarch')&&SEM){const ag=SEM.agents.length,ev=A.qa&&A.qa.routing_eval;
  [['AI-ready 데이터','시맨틱 사전 '+SEM.datasets.length,'뜻·단위·주의점'],['오케스트레이터','라우팅 '+(ev?ev.accuracy+'%':'—'),'가드레일·날짜 해석'],['전문 에이전트',ag+'개',SEM.agents.map(a=>a.name.replace(' 에이전트','')).join(' · ')],['답 형식','3단',SEM.answer_format.join(' → ')],['모니터링','사람 검수','틀린 답 → 사전·규칙 수정']].forEach(([k,v,s])=>{const li=E('li');li.append(E('b',null,k),E('span',null,v),E('small',null,s));$('oarch').append(li)})}
 // 시맨틱 사전 보기
 if($('osem')&&SEM){const show=i=>{const d=SEM.datasets[i],dl=E('dl','sd');const row=(k,v)=>{dl.append(E('dt',null,k));const dd=E('dd');if(Array.isArray(v))v.forEach((x,j)=>{if(j)dd.append(E('br'));dd.append('· '+x)});else dd.textContent=v;dl.append(dd)};
   row(d.name+' · '+d.grain,Object.entries(d.columns).map(([k,v])=>k+' = '+v));row('어떻게 재나',d.measured);row('주의',d.caveats);row('이런 말이면 이 데이터',d.keywords.slice(0,10).join(', '));
   $('osem').replaceChildren(dl);[...$('osemt').children].forEach((b,j)=>b.setAttribute('aria-pressed',j===i))};
  SEM.datasets.forEach((d,i)=>{const b=E('button','oc',d.name);b.type='button';b.onclick=()=>show(i);$('osemt').append(b)});show(0)}
 // 모니터링 패널
 async function refreshMon(){const el=$('omon');if(!el)return;const qa=A.qa||{routing_eval:{},log:{}};el.replaceChildren();
  let rows=[];const d=await getDb();if(d){try{const s=await d.collection('qa').orderBy('ts','desc').limit(30).get();rows=s.docs.map(x=>x.data())}catch(e){}}
  const ev=qa.routing_eval||{},bad=rows.filter(r=>(r.flags||[]).some(f=>f!=='refused')||r.review==='bad');
  const mk=E('div','mk');[['라우팅 평가',(ev.correct??'—')+'/'+(ev.n??'—'),'튜닝 세트 · 보류 세트 '+(qa.routing_holdout?qa.routing_holdout.correct+'/'+qa.routing_holdout.n:'—')],['효과 범위 적중',qa.effect_backtest&&qa.effect_backtest.n?qa.effect_backtest.in_range_pct+'%':'—',qa.effect_backtest&&qa.effect_backtest.n?'과거 '+qa.effect_backtest.n+'건 · 방향 '+qa.effect_backtest.same_sign_pct+'%':''],['대시보드 질문',rows.length+'건','최근 30건 · 거절 '+rows.filter(r=>(r.flags||[]).includes('refused')).length],['검수 필요',bad.length+'건','경고·👎']].forEach(([k,v,s])=>{const x=E('div');x.append(E('small',null,k),E('b',null,v),E('small',null,s));mk.append(x)});el.append(mk);
  const ul=E('ul','mq');const FL={ai_rerouted:'AI 재라우팅',refused:'거절',unverified_numbers:'근거 없는 숫자',format_missing:'형식 누락',no_tool_used:'도구 안 씀',routed_default:'의도 불명확'};
  (bad.length?bad:rows).slice(0,5).forEach(r=>{const li=E('li');li.append(E('i',null,r.ts?new Date(Date.parse(r.ts)+9*3600e3).toISOString().slice(5,16).replace('T',' '):''),E('span','t',r.question));(r.flags||[]).forEach(f=>li.append(E('span','mfl',FL[f]||f)));if(r.review)li.append(E('span','mfl',r.review==='bad'?'👎':'👍'));ul.append(li)});
  if(!rows.length)ul.append(E('li',null,'아직 기록 없음 · 질문하면 여기 쌓이고 👎는 검수 대기로'));el.append(ul);
  const sg=E('p','muted');sg.textContent='수정 제안: '+((qa.suggestions||[]).join(' · ')||'—')+' · Slack 기록 '+((qa.log||{}).n??0)+'건 (기준 '+(qa.updated||'—')+')';el.append(sg)}
 refreshMon()}
// 시스템 지도 (파이프라인 탭)
{const el=$('smap');if(el){
 const L=[
  ['매일 09:17','GitHub Actions','자동 수집',['Steam 리뷰·공지·동접·업적','넥슨 API (메타·랭킹)','경쟁작 5종','Bungie'],'저장소 data/','NEXON·BUNGIE 키'],
  ['매시 · 하루 4번','GitHub Actions','방송 반응',['YouTube 라이브 찾기','채팅 30분 분석'],'저장소 data/','YOUTUBE 키'],
  ['매주 월 09:47','GitHub Actions','주간 사업 리포트',['Steam 판매 순위','유료 상품 표','패치 리스크 (새 패치노트 AI 태깅)','리포트 요약 (Claude 또는 규칙)','근거 없는 숫자 검사','모니터링 (라우팅 평가·Q&A 검수)'],'Slack #tfd-pm · 저장소 reports/','Slack 웹훅 ✓ · Claude 키 대기 (비용 0 모드: 규칙 요약)'],
  ['PR·push 때','GitHub Actions','테스트',['도구·라우팅 평가·가드레일·대시보드=Slack 라우터 일치'],'통과/실패 표시',''],
  ['대기','내 PC','Slack 질문봇',['@tfd-pm 질문 → 오케스트레이터 → 전문 에이전트 4 → 3단 답','범위 밖·데이터 없는 기간은 Claude 부르기 전 거절'],'Slack 스레드 답','구현 완료 · 대기 (Claude API 비용)'],
  ['켤 때만','내 PC','Slack 작전방',['@tfd-pm 작전방 <기획> → 되묻기·사례·점검·부서별 공유본','가격 변경·마감 전날만 알림 · 승인은 사람'],'Slack 스레드 · 부서 채널','Slack 토큰만 (비용 0)'],
  ['켤 때만','내 PC','MCP 서버',['Claude Desktop·Code에 꽂아 질문','질문 계획 도구 · 시맨틱 사전 리소스'],'Claude 대화창',''],
  ['열 때','Claude 아티팩트','이 대시보드',['지표·리스크·리포트 보기','바로 물어보기 (계획 → 전문 에이전트 → 3단 답)','질문 기록·👍👎 검수'],'화면','데이터 갱신은 Claude가 다시 올릴 때']];
 const tb=E('div','sgrid');['언제','어디서','무엇','하는 일','결과가 가는 곳','필요한 설정'].forEach(h=>tb.append(E('b','sh',h)));
 L.forEach(([w,where,what,steps,to,need])=>{tb.append(E('span','sw',w));tb.append(E('span','swh '+(where==='내 PC'?'pc':where==='GitHub Actions'?'gh':'cl'),where));tb.append(E('b','swt',what));const ul=E('span','sst');steps.forEach((s,i)=>{if(i)ul.append(E('i',null,'→'));ul.append(E('span',null,s))});tb.append(ul);tb.append(E('span','sto',to));tb.append(E('span','snd',need))});
 el.append(tb)}}
// charts
function tipOf(box){let t=box.querySelector('.tip');if(!t){t=E('div','tip');t.hidden=true;box.append(t)}return t}
// 동접 그래프 AI 요약 (데이터에서 계산)
{const L=document.getElementById('bail');if(L){const c=D.ccu.filter(r=>r[0]>='2024-10'),a=c[0],z=c[c.length-1],f=m=>m.slice(2).replace('-','.');
 const up=[];for(let i=1;i<c.length;i++){const g=c[i][1]/c[i-1][1]-1;if(g>=.25)up.push(i)}
 const bp=up.filter(i=>D.paid.some(p=>p[1].slice(0,7)===c[i][0]&&/배틀패스|배틀 패스/.test(p[3]))).length,dn=up.filter(i=>i+1<c.length&&c[i+1][1]<c[i][1]).length;
 ['2년 동안 동접이 계속 줄어, 지금은 2024년 10월의 약 '+Math.round(z[1]/a[1]*100)+'% 수준이에요.','새 배틀패스가 나올 때만 잠깐 오르고, 대부분 한 달 만에 다시 떨어져요.'].forEach(t=>{const li=document.createElement('li');li.textContent=t;L.append(li)})}}
function ccu(){const el=$('bccu'),W=el.clientWidth;if(!W)return;el.querySelectorAll('svg').forEach(s=>s.remove());
 const rows=D.ccu.filter(r=>r[0]>='2024-10'),H=250,ml=48,mr=14,mt=16,mb=26,n=rows.length;
 const X=i=>ml+(W-ml-mr)*i/(n-1),mx=Math.ceil(Math.max(...rows.map(r=>r[1]))*1.1/5000)*5000,Y=v=>mt+(H-mt-mb)*(1-v/mx);
 const svg=S('svg',{height:H,role:'img','aria-label':'월 평균 동접 꺾은선'});
 for(let g=0;g<=mx;g+=5000){svg.append(S('line',{x1:ml,x2:W-mr,y1:Y(g),y2:Y(g),stroke:'rgba(255,255,255,.07)'}));const t=S('text',{x:ml-8,y:Y(g)+4,'text-anchor':'end'});t.textContent=g?g/1000+'k':'0';svg.append(t)}
 const step=Math.max(1,Math.ceil(n/(W/70)));rows.forEach((r,i)=>{if(i%step)return;const t=S('text',{x:X(i),y:H-6,'text-anchor':'middle'});t.textContent=r[0].slice(2).replace('-','.');svg.append(t)});
 [['2025-08','시즌 3'],['2026-08','시즌 4']].forEach(([m,l])=>{const i=rows.findIndex(r=>r[0]===m);if(i<0)return;svg.append(S('line',{x1:X(i),x2:X(i),y1:mt,y2:H-mb,stroke:'rgba(245,181,68,.5)','stroke-dasharray':'3 3'}));const t=S('text',{x:X(i)+4,y:mt+10});t.textContent=l;t.style.fill='var(--acc)';svg.append(t)});
 svg.append(S('path',{d:rows.map((r,i)=>(i?'L':'M')+X(i)+','+Y(r[1])).join(''),fill:'none',stroke:'var(--acc)','stroke-width':2.5}));
 rows.forEach((r,i)=>svg.append(S('circle',{cx:X(i),cy:Y(r[1]),r:2.8,fill:'var(--acc)'})));
 const KC={'패스':'var(--up)','콜라보':'#c48cf5','번들':'#6b7280'};
 D.paid.forEach(p=>{const i=rows.findIndex(r=>r[0]===p[1].slice(0,7));if(i<0||!KC[p[2]])return;svg.append(S('circle',{cx:X(i),cy:H-mb-7,r:5,fill:KC[p[2]],stroke:'#0d1118','stroke-width':1.5}))});
 const l=rows[n-1],lt=S('text',{x:X(n-1),y:Y(l[1])-10,'text-anchor':'end'});lt.textContent=fmt(l[1]);lt.style.fill='#fff';lt.style.fontWeight=700;svg.append(lt);
 const tip=tipOf(el);svg.addEventListener('pointermove',ev=>{const b=svg.getBoundingClientRect(),i=Math.max(0,Math.min(n-1,Math.round((ev.clientX-b.left-ml)/(W-ml-mr)*(n-1)))),r=rows[i];const ps=D.paid.filter(p=>p[1].slice(0,7)===r[0]&&KC[p[2]]).map(p=>p[0]+' '+p[2]);tip.textContent=r[0].replace('-','.')+' · 평균 '+fmt(r[1])+' · 최고 '+fmt(r[2])+(ps.length?' · '+ps.join(', '):'');tip.hidden=false;tip.style.left=Math.max(0,Math.min(X(i)+10,W-tip.offsetWidth))+'px';tip.style.top=Math.max(0,Y(r[1])-38)+'px'});svg.addEventListener('pointerleave',()=>tip.hidden=true);
 el.prepend(svg)}
function sea(){const el=$('bseason'),W=el.clientWidth;if(!W)return;el.replaceChildren();
 const H=190,ml=34,mr=16,mt=16,mb=24,lab=['전월','시작월','+1개월','+2개월','+3개월'],X=i=>ml+(W-ml-mr)*i/4,lo=60,hi=170,Y=v=>mt+(H-mt-mb)*(1-(v-lo)/(hi-lo));
 const svg=S('svg',{height:H,role:'img','aria-label':'시즌 3·4 시작 전후 동접 지수'});
 [60,100,140].forEach(g=>{svg.append(S('line',{x1:ml,x2:W-mr,y1:Y(g),y2:Y(g),stroke:g===100?'rgba(255,255,255,.3)':'rgba(255,255,255,.07)'}));const t=S('text',{x:ml-6,y:Y(g)+4,'text-anchor':'end'});t.textContent=g;svg.append(t)});
 lab.forEach((l,i)=>{const t=S('text',{x:X(i),y:H-4,'text-anchor':'middle'});t.textContent=l;svg.append(t)});
 [[s3.idx,'#6b7280',2],[s4.idx,'var(--acc)',2.5]].forEach(([d,c,w],k)=>{const p=d.map((v,i)=>v==null?null:[X(i),Y(v)]).filter(Boolean);svg.append(S('path',{d:p.map((q,i)=>(i?'L':'M')+q).join(''),fill:'none',stroke:c,'stroke-width':w}));d.forEach((v,i)=>{if(v==null)return;svg.append(S('circle',{cx:X(i),cy:Y(v),r:3,fill:c}));if(k&&i){const t=S('text',{x:X(i),y:Y(v)-8,'text-anchor':'middle'});t.textContent=v;t.style.fill='#fff';svg.append(t)}})});
 const lg=S('text',{x:W-mr,y:mt+2,'text-anchor':'end'});lg.textContent='금색 시즌 4 · 회색 시즌 3';svg.append(lg);
 el.append(svg)}
const draw=()=>{ccu();sea()};
new ResizeObserver(draw).observe($('bccu'));new ResizeObserver(draw).observe($('bseason'));
// routing: 사업 대시보드를 기본 화면으로
const VIEWS=['overview','insight','checklist','report','games','stream','chat','detail','pipeline'];
function r(){if(location.hash==='#kpi'||location.hash==='#sim'){location.replace('#biz');return}if(location.hash==='#bm'||location.hash==='#war'){location.replace('#lounge');return}if(location.hash==='#val'||location.hash==='#pipeline'){location.replace('#ops');return}const h=location.hash.slice(1),ops=h==='ops',war=h==='war',kpi=h==='kpi',biz=h===''||h==='biz';const sim=h==='sim';if($('view-sim')){$('view-sim').hidden=!sim;$('tab-sim').setAttribute('aria-current',sim?'page':'false')}const val=h==='val';if($('view-val')){$('view-val').hidden=!val;$('tab-val').setAttribute('aria-current',val?'page':'false')}if($('view-kpi')){$('view-kpi').hidden=!kpi;$('tab-kpi').setAttribute('aria-current',kpi?'page':'false')}$('view-biz').hidden=!biz;$('view-ops').hidden=!ops;$('tab-ops').setAttribute('aria-current',ops?'page':'false');if($('view-war')){$('view-war').hidden=!war;$('tab-war').setAttribute('aria-current',war?'page':'false')}if(biz||ops||war||kpi||sim||val)VIEWS.forEach(k=>{const s=$('view-'+k);if(s)s.hidden=true;const t=$('tab-'+k);if(t)t.setAttribute('aria-current','false')});$('tab-biz').setAttribute('aria-current',biz?'page':'false');if(biz)setTimeout(draw,0)}
addEventListener('hashchange',()=>setTimeout(r,0));setTimeout(r,0);
})();
// (VOC 주제 패널은 홈 업데이트 분석의 '유저 반응 상세 보기'로 옮김 · lounge.js)

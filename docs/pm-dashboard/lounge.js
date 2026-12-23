// 라운지(홈): 이 도구가 무엇을 하는지 첫눈에.
// 데이터 출처 → 5단계 카드 → 핵심 지표(실제 Steam 데이터만) → 이벤트 검토 입력 → 기획안 예시(요약 · 참고 근거 · 오픈 전 검수).
(()=>{
const $=id=>document.getElementById(id);if(!$('view-lounge'))return;
const D=JSON.parse($('biz-data').textContent),W=D.warroom||{},O=W.ops||{},KM=W.kind_median||{},V=O.voc||{},PL=window.Planner;
const E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const sg=v=>(v>0?'+':'')+v,fmt=n=>n.toLocaleString('en-US'),nm=k=>k==='기타'?'할인·쿠폰':k;
const ym=(m,k)=>{let[y,mo]=m.split('-').map(Number);mo+=k;while(mo>12){mo-=12;y++}while(mo<1){mo+=12;y--}return y+'-'+String(mo).padStart(2,'0')};
const M={};(D.ccu||[]).forEach(r=>M[r[0]]=r);const ccu=D.ccu||[],last=ccu[ccu.length-1],L=last[0];
const mom=M[ym(L,-1)]?Number(((last[1]/M[ym(L,-1)][1]-1)*100).toFixed(1)):null;
const km=Object.entries(KM).sort((a,b)=>b[1].median-a[1].median),up=km.filter(x=>x[1].median>0),dn=km.filter(x=>x[1].median<0);
const n1=(V.neg||[])[0],pay=(O.pay||[]).slice(-1)[0],ideas=((O.ideas||{}).ideas||[]);
const rivals=Object.keys(D.last30||{}).filter(k=>k!=='TFD');
const rank=D.last30&&D.last30.TFD!=null?Object.values(D.last30).filter(v=>v>D.last30.TFD).length+1:null;
// 데이터 출처
void '데이터: Steam 동접 '+ccu.length+'개월 · Steam 리뷰 · 넥슨 오픈 API · 패치노트 '+(D.paid||[]).length+'개 · 경쟁작 '+rivals.length+'개';
// 시즌·업데이트 (출처: Steam 공식 패치노트 1.4.0, 'Patch 1.4.12 Schedule' 공지 12/15)
// 운영 중 버전: 오늘(한국 시간)까지 나온 마지막 패치, 없으면 리스크 데이터 버전
const TODAY=window.pmBrief.today;
const PV=(W.calendar||[]).filter(c=>c.kind==='patch'&&c.date<=TODAY).sort((a,b)=>a.date.localeCompare(b.date)).map(c=>(c.name.match(/\d+\.\d+\.\d+/)||[])[0]).filter(Boolean).pop();
const SV=PV||(O.risk&&O.risk.version)||'';
window.pmBrief.version=SV;
// 시즌 번호 = 버전 가운데 숫자 (1.4.x = 시즌 4). 1.5.0이 나오면 자동으로 시즌 5
const SEASON={no:+(SV.split('.')[1]||4),ver:SV};
// 핵심 지표 (실제 데이터)
{
 $('pm-version').textContent=SV?'시즌 '+SEASON.no+' · '+SEASON.ver+' 운영 중':'';
 document.querySelector('.pm-brand p').textContent='업데이트 전후 동접과 유저 반응을 비교해 다음 패치에서 먼저 검토할 문제를 제안합니다.';
 const K=$('lkpi'), h=E('div','pm-head'), src=E('span','pm-source');
 h.append(E('h2',null,'다음 업데이트 우선 검토 사항'),src);
 const queue=E('ol','pm-queue');
 queue.setAttribute('aria-live','polite');
 queue.append(E('li',null,'검토 사항을 불러오는 중…'));
 const nav=E('nav','pm-routes');
 nav.setAttribute('aria-label','분석 바로가기');
 for(const [href,name,topic,scope] of [
   ['#dash','대시보드','패치별 유저 반응','상품·패치별 비추천 변화'],
   ['#biz','사업 KPI','접속·판매 지표 변화','월평균 동접과 판매 순위'],
   ['#overview','업데이트 분석','주요 불만과 호평','패치 내용과 리뷰 원문']
 ]){
   const a=Object.assign(E('a'),{href});
   a.append(E('b',null,topic),E('span',null,scope),E('em',null,name+' →'));nav.append(a);
 }
 const grid=E('div','lkg');
 const stats=[
   [Number(L.slice(5))+'월 평균 동접',fmt(last[1])+'명'],
   ['전월 대비 동접',mom!=null?sg(mom)+'%':'–'],
   ['최근 30일 동접 순위',rank?(rivals.length+1)+'개 중 '+rank+'위':'–'],
   [(pay?.month ? Number(pay.month.slice(5))+'월 ' : '')+'비추천 비율',pay?.reviews?(pay.neg/pay.reviews*100).toFixed(1)+'%':'–']
 ];
 for(const [title,value] of stats){
   const cell=E('div','lk1');cell.append(E('p','lkl',title),E('p','lkv2',value));grid.append(cell);
 }
 K.append(nav,h,queue,grid);
 const months=$('pm-months');
 if(months){
   const series=(O.pay||[]).filter(r=>r.reviews).slice(-4);
   const max=Math.max(40,...series.map(r=>r.neg/r.reviews*100));
   for(const r of series){
     const rate=r.neg/r.reviews*100, cell=E('div','mc'), bar=E('i');
     bar.style.height=(rate/max*100)+'%';
     cell.append(E('b',null,rate.toFixed(1)+'%'),bar,E('span',null,+r.month.slice(5)+'월'));
     months.append(cell);
   }
 }
 $('lrisk')?.remove();
 window.pmBrief.data.then(a=>{
   queue.replaceChildren();
   if(!a) {
     queue.append(E('li',null,'검토 사항 집계 중 · 대시보드에서 지표를 확인하세요.'));
     return;
   }
   const stale=a.stale||a.version!==SV;
   src.textContent=(stale?'이전 분석 · ':'')+a.source;
   a.risks.forEach((r,i)=>{
     const item=E('li'),jump=E('button');
     jump.type='button';
     jump.append(E('strong',null,String(i+1).padStart(2,'0')),E('span',null,r.title),E('small',null,'판단 근거 보기 →'));
     jump.onclick=()=>{window.pmBrief.selected=i;window.pmBrief.archive=false;location.hash='#fdpm'};
     item.append(jump);
     if(i===0 && (r.reason||r.action))item.append(E('p',null,r.reason||r.action));
     queue.append(item);
   });
 });
}
// Place the timeline directly after priorities on narrow screens, keeping the 3D canvas mounted.
const compact=matchMedia('(max-width: 760px)');
const timeline=$('ofp-s'), routes=document.querySelector('.pm-routes'), queue=document.querySelector('.pm-queue');
function orderHome(){
 if(compact.matches){queue.after(timeline,routes)}
 else{document.querySelector('#view-office .ofr').prepend(timeline);$('lkpi').prepend(routes)}
}
compact.addEventListener('change',orderHome);orderHome();
// 기획안 예시: 데이터 추천 이벤트로 (이벤트 = 무료 이벤트, BM = 판매 상품)
const EX={'이벤트':ideas.find(x=>x.id==='less_grind')||ideas[0],'BM · 상품':ideas.find(x=>x.id==='return_pass')||ideas[1]};
let cur='이벤트';
function ex(){const X=$('lex');X.replaceChildren();const h=E('div','lexh');h.append(E('h3','lh3','기획안 예시'));const tg=E('div','ltog');
 Object.keys(EX).forEach(k=>{const b=E('button',k===cur?'on':'',k);b.type='button';b.onclick=()=>{cur=k;ex()};tg.append(b)});h.append(tg);X.append(h);
 const it=EX[cur];if(!it)return;const t=E('div','lext');t.append(E('b',null,it.title));X.append(t);
 const g=E('div','lex3');
 const c1=E('div','lexc');c1.append(E('h4',null,'기획 요약'),E('p',null,it.desc+'. '+it.insight+'.'),E('p','ldec','결정 필요: '+({less_grind:'보상 규모 · 시작일 (경쟁작 업데이트와 겹침)',return_pass:'가격 · 복귀 기준(며칠 미접속)',skin_collab:'IP 선정 · 가격'}[it.id]||it.decision)));
 const c2=E('div','lexc');c2.append(E('h4',null,'참고 근거'));it.why.forEach(w=>c2.append(E('p',null,'· '+w)));
 const c3=E('div','lexc');c3.append(E('h4',null,'오픈 전 검수'));
 if(PL){const b=PL.parse(it.line,new Date('2026-12-16'));if(/무료/.test(it.line)){b.kind='무료';b.price=0}const q=PL.qaChecklist(b,D).items.filter(i=>!(b.price===0&&/가격 확정/.test(i.check))).slice(0,3);q.forEach(i=>c3.append(E('p',null,'· '+i.area+': '+i.check.slice(0,48))))}
 g.append(c1,c2,c3);X.append(g)}
if($('lex'))ex();
// 예전 홈(#lounge)은 이제 홈(#office) 가운데에 들어 있음
if(!location.hash||location.hash==='#lounge')history.replaceState(null,'','#office');
addEventListener('hashchange',()=>{if(location.hash==='#lounge')location.replace('#office')});

// 1.4.11 업데이트 분석 (voc.json: Steam 리뷰 원문을 읽고 정리 · compare: 업데이트 전후 리뷰 집계)
fetch('voc.json').then(r=>r.json()).then(j=>{const U=$('lupd');if(!U||!j.compare)return;
 const {pre:P,post:Q,veteran_hours:vh}=j.compare;
 const neg=j.themes?.neg||[],pos=j.themes?.pos||[],nn=Q.neg,pn=Q.reviews-Q.neg;
 $('luh').textContent=j.version+' 업데이트 분석';
 const versions=E('div');
 const history=E('details','review-fold');history.append(E('summary',null,'지난 업데이트별 반응과 판정'),$('o3a'));U.after(history);
 $('luai').replaceWith(versions);
 window.pmBrief.reports.then(rp=>window.pmBrief.versions(versions,j,rp));
 const contrast=E('section','review-grid review-compare'), rates=E('div'),vets=E('div');
 rates.append(E('h3',null,'업데이트 전후 비추천 비율'));
 for(const [label,x] of [['적용 전',P],['적용 후',Q]]){
   const r=E('div','review-count'), rate=x.reviews?100*x.neg/x.reviews:null;
   const bar=E('i');bar.style.setProperty('--size',(rate||0)+'%');
   r.append(E('span',null,label+' · '+x.range),bar,E('b',null,rate==null?'집계 중':rate.toFixed(1)+'%'),E('span',null,x.neg+' / '+x.reviews+'건'));
   rates.append(r);
 }
 const veteran=x=>x.neg_veteran??x.neg_by_hours?.[2];
 const share=x=>x.neg&&veteran(x)!=null?Math.round(100*veteran(x)/x.neg)+'%':'–';
 vets.append(E('h3',null,(vh||100)+'시간 이상 플레이한 비추천 작성자'),
   E('strong',null,[P,Q].map(x=>veteran(x)==null?'–':veteran(x)+'명').join(' → ')),
   E('span',null,'비추천 내 비중   '+share(P)+' → '+share(Q)));
 contrast.append(rates,vets);
 const ch=E('div','review-changes');ch.append(E('h3',null,'주요 변경 사항'));
 const ul=E('ul','vlist');
 for(const text of j.patch||[]){const li=E('li');li.innerHTML=text;ul.append(li)}
 ch.append(ul);
 const rv=E('details','review-fold');
 rv.append(E('summary',null,'주제별 리뷰 원문 · AI 번역'));
 const topics=E('div','review-grid');
 const max=Math.max(10,...[...neg,...pos].map(r=>r[1]));
 for(const [title,list,count] of [['비추천 리뷰의 주요 불만',neg,nn],['추천 리뷰의 주요 호평',pos,pn]]){
   const col=E('div');col.append(E('h3',null,title+' · '+count+'건'));
   for(const [key,v] of list.slice(0,4)){
     const r=E('div','review-count'),bar=E('i');bar.style.setProperty('--size',100*v/max+'%');
     r.append(E('span',null,key),bar,E('b',null,v+'건'));col.append(r);
   }
   topics.append(col);
 }
 {const LN={koreana:'한국어',english:'영어',schinese:'중국어',tchinese:'중국어',russian:'러시아어',german:'독일어',spanish:'스페인어',latam:'스페인어',french:'프랑스어',turkish:'튀르키예어',brazilian:'포르투갈어',japanese:'일본어',polish:'폴란드어'},LG=j.lang||{};const dt=E('div','ludet');const g=E('div','ludg');
  [['비추천 이유',neg,'kbad'],['추천 이유',pos,'kgood']].forEach(([t,rows,k])=>{const col=E('div');col.append(E('p','ludh '+k,t));
   rows.forEach(([name,n,ids])=>{const qi=(ids||[]).find(id=>{const x=(j.tr||{})[id];return x&&!/^\(/.test(x)});if(!qi)return;const q=j.tr[qi],lg=LN[LG[qi]]||'';const it=E('div','ludi');const hb=E('b',null,name);if(lg)hb.append(E('span','lulg',lg));it.append(hb,E('p',null,'“'+q+'”'));col.append(it)});g.append(col)});
  dt.append(g);rv.append(dt)}
 const builds=E('details','review-fold');
 builds.append(E('summary',null,'계승자별 인기 빌드와 모듈'));
 for(const node of [$('rp4'),$('hpick'),lbxPanel()])if(node)builds.append(node);
 U.replaceChildren(ch,contrast,topics,rv,builds);
}).catch(()=>{});
})();

// 홈 · 배너 옆: 주간 리포트 작성 기록
{const B=document.getElementById('lrep');if(B){let Z={};try{Z=JSON.parse(document.getElementById('biz-data').textContent)}catch(e){}
 // 다음 월요일 예정 1줄 + 가장 최근 리포트 1줄만. 월요일 리포트가 나가면 지난 것은 내려가고 새 것이 그 자리에 들어옴
 const O=Z.ops||{},H=(O.history||[]).slice(0,1),LS=O.last||{},W=['일','월','화','수','목','금','토'],E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 const md=d=>{const x=new Date(d+'T00:00:00Z');return `${x.getUTCMonth()+1}/${x.getUTCDate()} (${W[x.getUTCDay()]})`};
 {const h=E('h3','lsh');h.append('주간 사업 리포트');B.append(h)}
 // 다음 작성일은 오늘(한국 시간) 기준: 오늘이 월요일이고 아직 안 썼으면 오늘, 아니면 다음 월요일
 const today=new Date(Date.now()+9*36e5).toISOString().slice(0,10);let nx;{const x=new Date(today+'T00:00:00Z');if(!(x.getUTCDay()===1&&!(H[0]&&H[0].date>=today)))do{x.setUTCDate(x.getUTCDate()+1)}while(x.getUTCDay()!==1);nx=x.toISOString().slice(0,10)}
 if(nx){const d=E('div','lrr lrnx');d.append(E('i','ck','○'),E('b','',md(nx)),E('span','','09:47 예정'));B.append(d)}
 H.forEach(h=>{const d=E('div','lrr lrok');d.append(E('i','ck','✓'),E('b','',md(h.date)),E('span','',h.date===LS.date&&LS.sent_at?LS.sent_at.slice(11)+' 작성':'작성'));B.append(d)});
 if(!H.length)B.append(E('p','muted','아직 없음'));
}}

// 업데이트 VOC: 솔로 랭킹 + 넥슨 추천 빌드 (biz-data.lbx, make_pm_dashboard.py lb_extra)
function lbxPanel(){let X;try{X=JSON.parse(document.getElementById('biz-data').textContent).lbx}catch(e){return null}if(!X||(!X.solo&&!X.reco))return null;
 const sec=document.createElement('section');sec.className='lubox lbx';sec.id='hlbx';
 const t=v=>{const r=Math.round(v),m=Math.floor(r/60),s=String(r%60).padStart(2,'0');return m+':'+s};
 let h='<div class="lbxg">';
 if(X.solo){const M=Object.keys(X.solo.modes);h+=`<div class="lbxs"><h2>솔로 랭킹 <span class="hpsub">캐릭터별</span></h2><p class="lbxk">혼자 깬 기록이 가장 빠른 캐릭터</p><div class="lbxm">${M.map((m,i)=>`<button type="button" data-m="${m}"${i?'':' class="on"'}>${m}</button>`).join('')}</div><div class="lbxt" id="lbxt"></div></div>`}
 if(X.reco){const R=X.reco;h+=`<div class="lbxr"><h2>넥슨 추천 빌드 <span class="hpsub">${R.days}일치</span></h2><p class="lbxk"><b>${R.descendant}</b> · ${R.battle} 보스전 · 최근 7일 성공 기록 기준</p><ul class="lbxc">${R.modules.map(m=>`<li>${m}</li>`).join('')}</ul><p class="lbxn">무기 ${R.weapons.length}종 모두 같은 계승자 모듈을 추천해요. 상위권 빌드가 하나로 굳어 있어요.</p></div>`}
 sec.innerHTML=h+'</div>';
 const draw=m=>{const L=X.solo.modes[m].slice(0,8),T=sec.querySelector('#lbxt');T.innerHTML=`<div class="lbxh"><span>캐릭터</span><span>최고 기록</span><span>기록한 유저</span><span>평균 마스터리</span></div>`+L.map((r,i)=>`<div class="lbxrw"><b>${i+1}. ${r.name}</b><span>${t(r.best)}</span><span>${r.n>=100?'100명+':r.n+'명'}</span><span>${r.mr}</span></div>`).join('')};
 if(X.solo){sec.querySelectorAll('.lbxm button').forEach(b=>b.onclick=()=>{sec.querySelectorAll('.lbxm button').forEach(x=>x.classList.toggle('on',x===b));draw(b.dataset.m)});draw(Object.keys(X.solo.modes)[0])}
 return sec}

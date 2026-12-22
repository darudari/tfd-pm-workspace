// 라운지(홈): 이 도구가 무엇을 하는지 첫눈에.
// 데이터 출처 → 5단계 카드 → 핵심 지표(실제 Steam 데이터만) → 이벤트 검토 입력 → 기획안 예시(요약 · 참고 근거 · 오픈 전 검수).
(()=>{
const $=id=>document.getElementById(id);if(!$('view-lounge'))return;
const D=JSON.parse($('biz-data').textContent),W=D.warroom||{},O=W.ops||{},KM=W.kind_median||{},V=O.voc||{},PL=window.Planner;
const E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const sg=v=>(v>0?'+':'')+v,fmt=n=>n.toLocaleString('en-US'),nm=k=>k==='기타'?'할인·쿠폰':k;
const ym=(m,k)=>{let[y,mo]=m.split('-').map(Number);mo+=k;while(mo>12){mo-=12;y++}while(mo<1){mo+=12;y--}return y+'-'+String(mo).padStart(2,'0')};
const M={};(D.ccu||[]).forEach(r=>M[r[0]]=r);const ccu=D.ccu||[],last=ccu[ccu.length-1],L=last[0];
const mom=M[ym(L,-1)]?Math.round((last[1]/M[ym(L,-1)][1]-1)*100):null;
// 시즌 4 [이름, 시작일, 시작월]. 유지율은 시작월(시즌인 날이 절반 이상인 첫 달) 2개월 뒤 달 기준
const S4=(D.seasons||[]).find(r=>r[0]==='시즌 4'),s4m=S4[1].slice(0,7),s4b=M[ym(s4m,-1)][1],bump=Math.round((Math.max(M[s4m][1],M[ym(s4m,1)][1])/s4b-1)*100),keep=Math.round(M[ym(S4[2],2)][1]/s4b*100);
const km=Object.entries(KM).sort((a,b)=>b[1].median-a[1].median),up=km.filter(x=>x[1].median>0),dn=km.filter(x=>x[1].median<0);
const n1=(V.neg||[])[0],pay=(O.pay||[]).slice(-1)[0],ideas=((O.ideas||{}).ideas||[]);
const rivals=Object.keys(D.last30||{}).filter(k=>k!=='TFD');
const rank=D.last30&&D.last30.TFD!=null?Object.values(D.last30).filter(v=>v>D.last30.TFD).length+1:null;
// 데이터 출처
void '데이터: Steam 동접 '+ccu.length+'개월 · Steam 리뷰 · 넥슨 오픈 API · 패치노트 '+(D.paid||[]).length+'개 · 경쟁작 '+rivals.length+'개';
// 시즌·업데이트 (출처: Steam 공식 패치노트 1.4.0, 'Patch 1.4.12 Schedule' 공지 12/15)
// 운영 중 버전: 오늘(한국 시간)까지 나온 마지막 패치, 없으면 리스크 데이터 버전
const TODAY=new Date(Date.now()+9*36e5).toISOString().slice(0,10);
const PV=(W.calendar||[]).filter(c=>c.kind==='patch'&&c.date<=TODAY).map(c=>(c.name.match(/\d+\.\d+\.\d+/)||[])[0]).filter(Boolean).pop();
const SV=PV||(O.risk&&O.risk.version)||'1.4.11';
// 시즌 번호 = 버전 가운데 숫자 (1.4.x = 시즌 4). 1.5.0이 나오면 자동으로 시즌 5
const SEASON={no:+(SV.split('.')[1]||4),ver:SV};
// 핵심 지표 (실제 데이터)
{const K=$('lkpi'); K.append(E('h3','lh3big','시즌 '+SEASON.no+' · '+SEASON.ver+' 운영 중'));
 // AI 요약: VOC 요약(voc.json voc_take)을 한 문장으로
 {const p=E('p','lins lai');const v=E('span',null,'새 재미를 더하는 방향이지만 반복 파밍·성장 체감 부족이 그대로라 기존 유저가 빠지고 있어요.');v.id='lnow';p.append(E('b',null,'AI 요약'),v);K.append(p)}
 const g=E('div','lkg');[[(+L.slice(0,4))+'년 '+(+L.slice(5))+'월 평균 동접',fmt(last[1])+'명',''],['전월 대비 동접',mom!=null?sg(mom)+'%':'-',''],['경쟁작 중 동접 순위',rank?(rivals.length+1)+'개 중 '+rank+'위':'-',''],['이번 달 비추천 비율',pay?Math.round(pay.neg/pay.reviews*100)+'%':'-','']]
  .forEach(([a,b,c])=>{const x=E('div','lk1');x.append(E('p','lkl',a),E('p','lkv2',b));g.append(x)});K.append(g);
}
// 다음 패치 리스크: 주의할 점 3개와 판단 글. 기본 글(과거 패치 7일 비추천 영향 = D.risk.effects)을 먼저 그리고,
// 사업 PM AI 에이전트(scripts/pm_agent.py → agent.json)가 오늘 쓴 글이 있으면 그걸로 바꿔 그림
{const X=$('lrisk');if(X){const ef=f=>((D.risk&&D.risk.effects)||[]).find(e=>e.feature===f)||{};const pp=f=>{const e=ef(f);return e.effect_pp!=null?(e.effect_pp>0?'+':'')+e.effect_pp+'%p ('+e.n+'회)':'-'};
 const nx=(W.calendar||[]).filter(c=>c.kind==='patch'&&c.date>=TODAY).map(c=>(c.name.match(/\d+\.\d+\.\d+/)||[])[0]).filter(Boolean)[0]||SEASON.ver;
 const draw=(risks,judge,meta)=>{X.replaceChildren(E('h2','lrh','다음 패치 리스크'));
  const ul=E('ul','lrl');risks.forEach(([t,x])=>{const li=E('li');li.append(E('b',null,t),E('span',null,x));ul.append(li)});X.append(ul);
  const j=E('div','lrj');j.append(E('b',null,'AI 판단'),E('p',null,judge));if(meta)j.append(E('p','lrm',meta));X.append(j)};
 draw([
  ['유료 상품에 성능이 섞이는지','새 이벤트 패스·상품이 들어와요. 유료 성능 상품이 있던 패치는 7일 비추천이 '+pp('유료 성능 상품')+' 늘었어요. 외형·편의 위주인지 확인해야 해요.'],
  ['패스 과제가 반복 파밍을 늘리는지','지금 비추천의 중심은 반복 파밍·성장 체감 부족이에요. 과제가 같은 판을 여러 번 돌게 하면 기존 유저 이탈이 빨라져요.'],
  ['콘텐츠 개선에 보상 하향이 숨어 있는지','보상 하향이 있던 패치는 7일 비추천이 '+pp('보상 하향')+' 늘었어요. 드롭률·보상 수치 변경을 따로 봐야 해요.']
 ],nx+'는 새 이벤트 패스와 상품이 중심이라 수익은 기대할 수 있어요. 다만 유저 불만이 반복 파밍에 몰려 있어서, 패스 보상은 외형 위주로 두고 과제는 짧게 가져가는 게 안전해요. 패치 뒤 7일 동안 비추천 비율이 이번 달 '+(pay?Math.round(pay.neg/pay.reviews*100)+'%':'수준')+'보다 오르는지 지켜봐요.');
 fetch('agent.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(A=>{if(!A||!A.summary||!(A.risks||[]).length)return;
  $('lnow').textContent=A.summary;
  draw(A.risks.map(r=>[r.title,r.text]),A.judgment,'위험도 '+A.level+' · '+(A.at||A.date)+' AI 에이전트 작성')}).catch(()=>{});
}}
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
 const C=j.compare,pc=(a,b)=>Math.round(a/b*100),pre=C.pre.neg/C.pre.reviews*100,post=C.post.neg/C.post.reviews*100,dp=Math.round(post-pre);
 const T=j.themes||{},neg=T.neg||[],pos=T.pos||[],nn=C.post.neg,pn=C.post.reviews-C.post.neg;
 {const h=$('luh');if(h){h.textContent=j.version+' 업데이트 분석';const ud=(D.paid||[]).find(r=>r[0]===j.version),en=ud?new Date(ud[1]+'T00:00:00Z'):null;if(en)en.setUTCDate(en.getUTCDate()+8);if(!en||new Date()<en)h.append(E('span','pill wait luwait','측정 중'))}}
 {const L=$('luail'),P=C.pre,Q=C.post,vb=(a,t)=>a&&t?Math.round(a[2]/t*100):null;if(L){
  const it=[['비추천 증가','비추천 비율이 업데이트 전 '+Math.round(pre)+'%에서 '+Math.round(post)+'%로 올랐어요. 이번 업데이트는 반응이 좋지 않아요.'],
   ['기존 유저 이탈',vb(Q.neg_by_hours,Q.neg)!=null?'비추천 중 100시간 이상 기존 유저가 '+vb(P.neg_by_hours,P.neg)+'%에서 '+vb(Q.neg_by_hours,Q.neg)+'%로 늘었어요. 오래 한 유저가 돌아서고 있어요.':null],
   ['불만 원인',neg[0]?'새 모드보다 '+neg[0][0]+' 불만이 가장 많아요. 오래된 문제라 파밍 부담부터 줄여야 해요.':null],
   ['지킬 강점',pos[0]?pos[0][0]+' 칭찬이 가장 많아요. 스킨 같은 꾸미기 상품은 계속 통할 가능성이 커요.':null]];
  try{const DD=JSON.parse($('dash-data').textContent),PK=DD.picks||{},bn=Object.keys(PK).find(b=>b.includes('요격전 4'));if(bn){const ds=Object.keys(PK[bn]).sort(),t=Object.entries(PK[bn][ds[ds.length-1]].pick).sort((a,b)=>b[1]-a[1])[0];
   if(t)it.push(['캐릭터 쏠림','보이드 요격전 상위 팀의 '+Math.round(t[1])+'%가 '+t[0]+'를 써요. 이 캐릭터를 조정하면 반발이 클 수 있어요.'])}}catch(e){}
  it.filter(x=>x[1]).forEach(([k,t])=>{const li=E('li');li.append(E('b',null,k),document.createTextNode(t));L.append(li)})}}

 const two=E('div','lu2');
 const ch=E('div','lubox');ch.append(E('p','lut','업데이트 내용'));
 {const ul=E('ul','vlist');(j.patch||[]).forEach(t=>{const li=E('li');li.innerHTML=t;ul.append(li)});ch.append(ul);if(j.patch_take){const t=E('p','vtake');t.append(E('span',null,'방향성'));const x=E('span','vtx');x.innerHTML=j.patch_take;t.append(x);ch.append(t)}}
 const rv=E('div','lubox');rv.append(E('p','lut','유저 반응 · 리뷰 '+C.post.reviews+'건 ('+C.post.range+')'));
 const bars=(arr,tot,k)=>arr.slice(0,4).forEach(([n,c])=>{const r=E('div','lubar');const w=E('div','lubw');const f=E('i',k);f.style.width=Math.round(c/tot*100)+'%';w.append(f);r.append(E('span','lubn',n),w,E('b',null,c+'건'));rv.append(r)});
 rv.append(E('p','lusub kbad','불만 (비추천 '+nn+'건)'));bars(neg,nn,'kbad');
 rv.append(E('p','lusub kgood','칭찬 (추천 '+pn+'건)'));bars(pos,pn,'kgood');
 {const LN={koreana:'한국어',english:'영어',schinese:'중국어',tchinese:'중국어',russian:'러시아어',german:'독일어',spanish:'스페인어',latam:'스페인어',french:'프랑스어',turkish:'튀르키예어',brazilian:'포르투갈어',japanese:'일본어',polish:'폴란드어'},LG=j.lang||{};const dt=E('div','ludet');const sm=E('p','ludsum','유저 반응 상세');sm.append(E('span','lutag','AI 번역'));dt.append(sm);const g=E('div','ludg');
  [['비추천 이유',neg,'kbad'],['추천 이유',pos,'kgood']].forEach(([t,rows,k])=>{const col=E('div');col.append(E('p','ludh '+k,t));
   rows.forEach(([name,n,ids])=>{const qi=(ids||[]).find(id=>{const x=(j.tr||{})[id];return x&&!/^\(/.test(x)});if(!qi)return;const q=j.tr[qi],lg=LN[LG[qi]]||'';const it=E('div','ludi');const hb=E('b',null,name);if(lg)hb.append(E('span','lulg',lg));it.append(hb,E('p',null,'“'+q+'”'));col.append(it)});g.append(col)});
  dt.append(g);rv.append(dt)}
 two.append(ch);{const r4=$('rp4');if(r4)two.append(r4)}{const hp=$('hpick');if(hp)two.append(hp)}{const lx=lbxPanel();if(lx)two.append(lx)}two.append(rv);U.append(two);
 {const P=C.pre,Q=C.post,dn=E('div','ludn2'),vh=C.veteran_hours,nh=C.new_hours||10;
  const l=E('div','ludc');l.append(E('p','ludt','비추천 비율'));const d=E('div','donut');d.style.setProperty('--p',Math.round(post));d.append(E('b',null,Math.round(post)+'%'));l.append(d,E('p','ludm','업데이트 전 '+Math.round(pre)+'%'));
  const r=E('div','ludc ludr');r.append(E('p','ludt','비추천 유저 플레이 시간'));
  const lg=E('div','ludlg');[['s1',nh+'시간 미만 신규'],['s2',nh+'~'+vh+'시간'],['s3',vh+'시간 이상 기존']].forEach(([k,t])=>{const x=E('span');x.append(E('i',k),document.createTextNode(t));lg.append(x)});r.append(lg);
  [['업데이트 후',Q.neg_by_hours,Q.neg],['업데이트 전',P.neg_by_hours,P.neg]].forEach(([t,arr,tot])=>{if(!arr)return;const row=E('div','ludrow');row.append(E('b',null,t));const bar=E('div','ludbar');
   arr.forEach((c,i)=>{const s=E('i','s'+(i+1),Math.round(c/tot*100)+'%');s.style.flex=c;bar.append(s)});row.append(bar);r.append(row)});
  dn.append(l,r);U.append(dn)}

}).catch(()=>{});
})();

// 홈 · 배너 옆: 주간 리포트 작성 기록
{const B=document.getElementById('lrep');if(B){let Z={};try{Z=JSON.parse(document.getElementById('biz-data').textContent)}catch(e){}
 // 다음 월요일 예정 1줄 + 가장 최근 리포트 1줄만. 월요일 리포트가 나가면 지난 것은 내려가고 새 것이 그 자리에 들어옴
 const O=Z.ops||{},H=(O.history||[]).slice(0,1),LS=O.last||{},W=['일','월','화','수','목','금','토'],E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
 const md=d=>{const x=new Date(d+'T00:00:00Z');return `${x.getUTCMonth()+1}/${x.getUTCDate()} (${W[x.getUTCDay()]})`};
 {const h=E('h3','lsh');h.append('주간 리포트');B.append(h)}
 // 다음 작성일은 오늘(한국 시간) 기준: 오늘이 월요일이고 아직 안 썼으면 오늘, 아니면 다음 월요일
 const today=new Date(Date.now()+9*36e5).toISOString().slice(0,10);let nx;{const x=new Date(today+'T00:00:00Z');if(!(x.getUTCDay()===1&&!(H[0]&&H[0].date>=today)))do{x.setUTCDate(x.getUTCDate()+1)}while(x.getUTCDay()!==1);nx=x.toISOString().slice(0,10)}
 if(nx){const d=E('div','lrr lrnx');d.append(E('i','ck','○'),E('b','',md(nx)),E('span','','09:47 예정'));B.append(d)}
 H.forEach(h=>{const d=E('div','lrr lrok');d.append(E('i','ck','✓'),E('b','',md(h.date)),E('span','',h.date===LS.date&&LS.sent_at?LS.sent_at.slice(11)+' 작성':'작성'));B.append(d)});
 if(!H.length)B.append(E('p','muted','아직 없음'));
 // 리포트 이어 쓰기: 코파일럿(워드 받기) · 노션(본문 복사) · 지라(할 일 복사). 버튼은 키 없이 브라우저에서만 동작하고 아무것도 보내지 않음
 if(H.length&&Z.weekly){const IC={cop:'<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M16.295 5.29l-0.242 0.986h-2.32c-1.721 0-3.22 1.197-3.638 2.902l-2.101 8.593H3.798c-2.44 0-4.229-2.342-3.637-4.761l2.106-8.612c0.557-2.274 2.556-3.87 4.85-3.87h5.54c2.44 0 4.23 2.343 3.638 4.761" fill="url(#cp0)"/><path d="M16.295 5.29l-0.242 0.986h-2.32c-1.721 0-3.22 1.197-3.638 2.902l-2.101 8.593H3.798c-2.44 0-4.229-2.342-3.637-4.761l2.106-8.612c0.557-2.274 2.556-3.87 4.85-3.87h5.54c2.44 0 4.23 2.343 3.638 4.761" fill="url(#cp1)"/><path d="M7.752 18.758l0.242-0.986h2.321c1.72 0 3.22-1.197 3.637-2.903l2.102-8.593h4.196c2.439 0 4.228 2.343 3.637 4.762l-2.107 8.611c-0.556 2.274-2.555 3.87-4.85 3.87h-5.54c-2.44 0-4.229-2.342-3.638-4.761" fill="url(#cp2)"/><path d="M7.752 18.758l0.242-0.986h2.321c1.72 0 3.22-1.197 3.637-2.903l2.102-8.593h4.196c2.439 0 4.228 2.343 3.637 4.762l-2.107 8.611c-0.556 2.274-2.555 3.87-4.85 3.87h-5.54c-2.44 0-4.229-2.342-3.638-4.761" fill="url(#cp3)"/><defs><radialGradient cx="0" cy="0" gradientTransform="matrix(-9.77133 19.8405 38.9403 15.7727 12.674 0.587)" gradientUnits="userSpaceOnUse" id="cp0" r="1"><stop offset=".25" stop-color="#109df2"/><stop offset=".72" stop-color="#aad445"/><stop offset=".97" stop-color="#ffd400"/></radialGradient><radialGradient cx="0" cy="0" gradientTransform="matrix(-9.94414 20.7959 24.6537 12.5336 21.948 4.756)" gradientUnits="userSpaceOnUse" id="cp2" r="1"><stop offset=".07" stop-color="#8c48ff"/><stop offset=".5" stop-color="#f2598a"/><stop offset=".9" stop-color="#ffb152"/></radialGradient><linearGradient gradientUnits="userSpaceOnUse" id="cp1" x1="8.275" x2="8.177" y1="0.534" y2="17.776"><stop stop-color="#3dcbff"/><stop offset=".25" stop-color="#0588f7" stop-opacity="0"/></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="cp3" x1="15.839" x2="15.829" y1="5.211" y2="9.907"><stop offset=".06" stop-color="#f8adfa"/><stop offset=".71" stop-color="#a86edd" stop-opacity="0"/></linearGradient></defs></svg>',no:'<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="#fff" d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z"/></svg>',ji:'<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="#2684ff" d="M11.571 11.513H0a5.218 5.218 0 0 0 5.232 5.215h2.13v2.057A5.215 5.215 0 0 0 12.575 24V12.518a1.005 1.005 0 0 0-1.005-1.005zm5.723-5.756H5.736a5.215 5.215 0 0 0 5.215 5.214h2.129v2.058a5.218 5.218 0 0 0 5.215 5.214V6.758a1.001 1.001 0 0 0-1.001-1.001zM23.013 0H11.455a5.215 5.215 0 0 0 5.215 5.215h2.129v2.057A5.215 5.215 0 0 0 24 12.483V1.005A1.001 1.001 0 0 0 23.013 0Z"/></svg>'};
  const day=Z.weekly_date,due=new Date(day+'T00:00:00Z');do{due.setUTCDate(due.getUTCDate()+1)}while(due.getUTCDay()!==1);const dd=due.toISOString().slice(0,10);
  let cur='';const todo=[],out=Z.weekly.split('\n').map(l=>{l=l.trim();const m=l.match(/^\*\*(.+?)\*\*\s*:?\s*(.*)$/);if(m){cur=m[1];return '\n## '+cur+(m[2]?'\n'+m[2]:'')}
   if(l.startsWith('- ')&&cur.startsWith('다음 주 확인할 것')){todo.push(l.slice(2)+' (기한 '+dd+')');return '- [ ] '+l.slice(2)}return l});
  const page='# TFD 주간 사업 리포트 · '+day+'\n'+out.join('\n')+'\n\n원본: https://darudari.github.io/tfd-pm-workspace/#office';
  const box=E('div','lrx'),note=E('p','lrxn');note.setAttribute('role','status');
  const add=(ic,name,act,el)=>{el.className='lrxb';el.innerHTML=ic;const t=E('span','lrxg');t.append(E('b','',name),E('small','',act));el.append(t);box.append(el);return el};
  const copy=(text,ok)=>async()=>{try{await navigator.clipboard.writeText(text);note.textContent=ok}catch(e){note.textContent='복사하지 못했어요. 브라우저의 복사 권한을 확인해 주세요.'}};
  const a=add(IC.cop,'코파일럿으로 문서 만들기','워드 파일로 저장돼요',E('a'));a.href='weekly.docx?d='+day;a.download='TFD_weekly_'+day+'.docx';a.onclick=()=>{note.textContent='✓ 저장했어요. 이 파일을 코파일럿에 넣고 "발표 자료로 바꿔 줘"라고 해 보세요.'};
  const n=add(IC.no,'노션에 리포트 옮기기','복사해서 노션에 붙여넣기',E('button'));n.type='button';n.onclick=copy(page,'✓ 리포트를 복사했어요. 노션 빈 페이지에 붙여넣으세요 (Ctrl+V).');
  const j=add(IC.ji,'지라에 할 일 옮기기','복사해서 지라에 붙여넣기',E('button'));j.type='button';j.disabled=!todo.length;j.onclick=copy(todo.join('\n'),'✓ 다음 주 할 일 '+todo.length+'개를 복사했어요. 지라의 새 할 일에 붙여넣으세요 (Ctrl+V).');
  B.append(E('p','lrxt',md(day)+' 리포트를 다른 도구에서 쓰기'),box,note)}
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

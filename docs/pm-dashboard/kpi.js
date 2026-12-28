/* KPI 탭: 사업PM KPI 트리 + 스코어카드 (현재 · 비교 기준 · 목표 대비 · 추세 · 데이터 종류).
   숫자는 모두 biz-data(저장소 파일)에서 계산. 매출은 대리 지표로만. 목표는 PM이 입력(아티팩트 db, 본인만 저장). */
(()=>{
const D=JSON.parse(document.getElementById('biz-data').textContent),A=D.ai||{};
const $=id=>document.getElementById(id),E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const NS='http://www.w3.org/2000/svg',S=(t,a)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);return e};
const ym=(m,k)=>{let[y,mo]=m.split('-').map(Number);mo+=k;while(mo>12){mo-=12;y++}while(mo<1){mo+=12;y--}return y+'-'+String(mo).padStart(2,'0')};
const fmt=n=>Math.round(n).toLocaleString('en-US'),sg=v=>(v>0?'+':'')+v;
const M={};D.ccu.forEach(r=>M[r[0]]=r);const months=D.ccu.map(r=>r[0]),last=months[months.length-1];
const avg=m=>M[m]?M[m][1]:null,pk=m=>M[m]?M[m][2]:null;
// 시즌: [이름, 시작일, 시작월]. 기준 = 시작일이 든 달의 전월, 유지율 = 시작월 2개월 뒤 달 (월 후반 시작이면 시작월이 다음 달)
const SZ={};(D.seasons||[]).forEach(r=>SZ[r[0]]=r);const sb=n=>avg(ym(SZ[n][1].slice(0,7),-1));
const seasonKeep=n=>Math.round(avg(ym(SZ[n][2],2))/sb(n)*100),seasonBump=n=>{const s=SZ[n][1].slice(0,7);return Math.round((Math.max(avg(s),avg(ym(s,1)))/sb(n)-1)*100)};
const med=a=>{const b=[...a].sort((x,y)=>x-y),n=b.length;return n?(n%2?b[(n-1)/2]:(b[n/2-1]+b[n/2])/2):null};
const byKind=k=>D.paid.filter(p=>p[1]>='2024-12'&&p[2]===k&&p[4]!=null).map(p=>p[4]);
const lastPaid=[...D.paid].reverse().find(p=>p[4]!=null);
const G={};D.rivals.forEach(([g,m,a])=>{(G[g]??={})[m]=a});
const riv=Object.entries(G).map(([g,m])=>({g,c:m['2026-11']/m['2026-02']-1})).sort((a,b)=>b.c-a.c);
const rank=riv.findIndex(r=>r.g==='TFD')+1;
const L30=D.last30||{},share=L30.TFD/Object.values(L30).reduce((s,v)=>s+v,0)*100;
const sd=A.steam_daily||[],sd0=sd[0],sd1=sd[sd.length-1];
const posAll=sd1?sd1.pos/sd1.total*100:null,newN=sd1&&sd0?sd1.total-sd0.total:0,newPos=newN?(sd1.pos-sd0.pos)/newN*100:null;
const daily=A.daily||[],dAvg=daily.length?daily.reduce((s,r)=>s+r.players,0)/daily.length:null;
const react=D.react[D.react.length-1],R=D.risk&&D.risk.latest;
const ts=((A.rev||{}).steam_top_sellers||[]);const tsNew=Array.isArray(ts)?ts.map(r=>r.week_start).sort().at(-1):null;const tsT=Array.isArray(ts)?ts.filter(r=>r.game==='TFD'&&r.week_start===tsNew):[];
const tsWeek=tsT.length?tsT[0].week_start:null,tsTxt=tsT.length?tsT.map(r=>r.country+' '+(r.rank?r.rank+'위':'100위 밖')).join(' · '):'수집 전';
const pv=((A.plan||{}).voice||[]).filter(r=>r.neg_pay_pct!=null&&r.reviews>=200),pvL=pv[pv.length-1],pvP=pv[pv.length-2];
const RE=(A.plan||{}).rev_est,usd=v=>v>=1e6?'$'+(v/1e6).toFixed(1)+'M':v<1000?'$'+Math.round(v):'$'+Math.round(v/1000)+'k';
const spark12=months.slice(-12).map(m=>avg(m));
const DD=(()=>{try{return JSON.parse(document.getElementById('dash-data').textContent)}catch(e){return{}}})(),dl=DD.daily||[];
const r30=a=>{const p=a.reduce((s,r)=>s+r[1],0),n=a.reduce((s,r)=>s+r[2],0);return p+n?{pct:p/(p+n)*100,n:p+n}:null};
const rc=r30(dl.slice(-30)),rp=r30(dl.slice(-60,-30));
const stLbl=v=>v>=95?'압도적 긍정':v>=80?'매우 긍정적':v>=70?'대체로 긍정적':v>=40?'복합적':v>=20?'대체로 부정적':'매우 부정적';
// KPI 정의: dir +1 높을수록 좋음, -1 낮을수록 좋음
const K=[
 {g:'핵심',id:'ccu_m',name:'월 평균 동접',v:avg(last),f:v=>fmt(v)+'명',when:last,base:[['전월',avg(ym(last,-1))],['전년 동월',avg(ym(last,-12))]],pct:true,dir:1,spark:spark12,kind:'외부 집계',def:'Steam 동시접속자 월 평균 (콘솔 제외)'},
 {g:'핵심',id:'pcu_m',name:'월 최고 동접',v:pk(last),f:v=>fmt(v)+'명',when:last,base:[['전월',pk(ym(last,-1))],['전년 동월',pk(ym(last,-12))]],pct:true,dir:1,spark:months.slice(-12).map(m=>pk(m)),kind:'외부 집계',def:''},
 {g:'핵심',id:'ccu_d',name:'일별 동접 (최근 평균)',v:dAvg,f:v=>fmt(v)+'명',when:daily.length?daily[0].date.slice(5)+'~'+daily[daily.length-1].date.slice(5):'',base:[],dir:1,spark:daily.map(r=>r.players),kind:'자체 수집',def:'하루 1회 순간값 · 월 평균과 직접 비교 금지'},
 {g:'유입',id:'season_bump',name:'시즌 시작 동접 상승',v:seasonBump('시즌 4'),f:v=>sg(v)+'%',when:'시즌 4',base:[['시즌 3',seasonBump('시즌 3')]],pp:true,dir:1,kind:'외부 집계',def:'시즌 시작 달(또는 다음 달) ÷ 시즌 전월 − 1'},
 {g:'유지',id:'season_keep',name:'시즌 2개월 뒤 유지율',v:seasonKeep('시즌 4'),f:v=>v+'%',when:'시즌 4',base:[['시즌 3',seasonKeep('시즌 3')],['시즌 전월',100]],pp:true,dir:1,kind:'외부 집계',def:'시작월 2개월 뒤 달 ÷ 시즌 전월 (100% = 시즌 전 수준). 시작월 = 시즌인 날이 절반 이상인 첫 달(시즌 4는 8/20 시작이라 9월). 월 단위라 몇 %p 차이는 오차 범위'},
 {g:'수익화',id:'paid_pass',name:'패스 출시 달 동접 변화',v:med(byKind('패스')),f:v=>sg(v)+'%',when:'중앙값 '+byKind('패스').length+'회',base:[['번들',med(byKind('번들'))],['콜라보',med(byKind('콜라보'))]],pp:true,dir:1,kind:'대리 지표',def:'유료 상품 출시 달 동접 전월 대비 · 월 단위 상관'},
 {g:'수익화',id:'paid_last',name:'최근 유료 업데이트 동접 변화',v:lastPaid[4],f:v=>sg(v)+'%',when:lastPaid[0]+' '+lastPaid[2],base:[[lastPaid[2]+' 중앙값',med(byKind(lastPaid[2]))]],pp:true,dir:1,kind:'대리 지표',def:'출시 달 동접 전월 대비 · '+lastPaid[3]},
 {g:'수익화',id:'rev_est',name:'추정 월 매출 (Steam)',v:null,txt:RE&&RE.latest?usd(RE.latest.low.revenue)+' ~ '+usd(RE.latest.high.revenue):'—',when:RE&&RE.latest?RE.latest.month+' · 가정 기반 범위':'',base:[],dir:1,kind:'추정',def:'월 최고 동접 × 공개 벤치마크 가정 · 실제 매출 아님'},
 {g:'수익화',id:'topsell',name:'Steam 주간 판매 순위',v:null,txt:tsTxt,when:tsWeek?tsWeek.slice(5).replace('-','/')+' 주':'',base:[],dir:-1,kind:'대리 지표',def:'Steam 국가별 주간 판매 상위 100 (매출 금액 아님)'},
 {g:'수익화',id:'payvoice',name:'비추천 리뷰 속 과금 불만',v:pvL?pvL.neg_pay_pct:null,f:v=>v+'%',when:pvL?pvL.month+' · 리뷰 '+pvL.reviews:'',base:pvP?[['전월',pvP.neg_pay_pct]]:[],pp:true,dir:-1,spark:pv.map(r=>r.neg_pay_pct),kind:'대리 지표',def:'비추천 리뷰 중 과금 단어(여러 언어) 언급 비율 · 매출 위험 신호'},
 {g:'유저 건강',id:'neg7',name:'업데이트 후 7일 비추천 변화',v:react[2],f:v=>sg(v)+'%p',when:react[0],base:[['평소 대비 순위',null,react[3]+' / 100']],dir:-1,kind:'자체 수집',def:'직전 14일 대비 직후 7일 Steam 비추천 비율 · 순위 90+ = 악화'},
 {g:'유저 건강',id:'pos_all',name:'Steam 누적 긍정률',v:posAll,f:v=>v.toFixed(1)+'%',when:sd1?sd1.date.slice(5)+' · '+sd1.desc:'',base:newPos!=null?[['최근 신규 리뷰',null,newPos.toFixed(0)+'% (n='+newN+')']]:[],dir:1,spark:sd.map(r=>r.pos/r.total*100),kind:'자체 수집',def:'Steam 전체 리뷰 중 추천 비율'},
 {g:'유저 평가',id:'pos30',name:'최근 30일 Steam 평가',v:rc?Math.round(rc.pct*10)/10:null,f:v=>v.toFixed(1)+'%',when:rc?stLbl(rc.pct)+' · 리뷰 '+rc.n:'',base:rp?[['직전 30일',Math.round(rp.pct*10)/10]]:[],pp:true,dir:1,kind:'자체 수집',def:''},
 {g:'시장',id:'share',name:'루트슈터 6종 중 동접 점유율',v:share,f:v=>v.toFixed(1)+'%',when:'최근 30일',base:[],dir:1,kind:'외부 집계',def:'TFD 최근 30일 평균 ÷ 6종 합 (Warframe·Destiny 2 등)'},
 {g:'시장',id:'rank',name:'올해 동접 변화 순위',v:rank,f:v=>v+'위 / '+riv.length,when:'2026.2→11',base:[['TFD 변화',null,sg(Math.round(riv[rank-1].c*100))+'%']],dir:-1,kind:'외부 집계',def:'6종 월 평균 동접 변화율 순위'},
 {g:'리스크',id:'risk',name:'다음 패치 리스크',v:null,txt:R?R.version+' '+R.level:'—',when:R?'7일 비추천 예측 '+sg(R.predicted_pp)+'%p':'',base:[],dir:-1,kind:'모델 예측',def:'AI 패치노트 태깅 × 과거 23개 패치 영향 · 적중 검증'},
].filter(k=>['ccu_m','pcu_m','topsell','pos30','pos_all'].includes(k.id)).map(k=>Object.assign(k,{g:{ccu_m:'동접',pcu_m:'동접',topsell:'매출',pos30:'유저 평가',pos_all:'유저 평가'}[k.id]}));
const GR=['동접','매출','유저 평가'];
// 상태: 목표가 있으면 목표 대비, 없으면 첫 비교 기준 대비
let T={};
const status=k=>{if(k.v==null){if(k.id==='risk')return R?{'낮음':'g','주의':'w','높음':'b'}[R.level]:'n';if(k.id==='rev_est')return 'n';if(k.id==='topsell')return tsT.some(r=>r.rank)?'w':'b';return 'n'}
 const t=null;if(t!=null){const ok=k.dir>0?k.v>=+t:k.v<=+t;return ok?'g':'b'}
 const b=(k.base||[]).find(x=>x[1]!=null);if(!b&&k.id==='rank')return k.v>=riv.length-1?'b':k.v<=2?'g':'w';if(!b)return k.id==='neg7'?(k.v>=5?'b':k.v>=2?'w':'g'):'n';
 const d=(k.v-b[1])*k.dir;return d>=0?'g':d>-Math.abs(b[1])*0.1-1?'w':'b'};
const SL={g:'좋음',w:'주의',b:'나쁨',n:'—'};
const diffTxt=(k,b)=>{if(b[2])return b[2];if(k.v==null||b[1]==null)return '—';if(k.pct){const d=(k.v/b[1]-1)*100;return k.f(b[1])+' ('+sg(Math.round(d*10)/10)+'%)'}return k.f(b[1])+' ('+sg(Math.round((k.v-b[1])*10)/10)+(k.pp?'%p':'')+')'};
const spark=a=>{const w=90,h=26,v=a.filter(x=>x!=null);if(v.length<2)return E('span','muted','—');const lo=Math.min(...v),hi=Math.max(...v),X=i=>i*(w-4)/(a.length-1)+2,Y=x=>h-3-(x-lo)/((hi-lo)||1)*(h-6);const s=S('svg',{width:w,height:h,viewBox:`0 0 ${w} ${h}`,role:'img','aria-label':'추세'});s.append(S('path',{d:a.map((x,i)=>(i?'L':'M')+X(i)+','+Y(x)).join(''),fill:'none',stroke:'var(--acc)','stroke-width':1.6}));s.append(S('circle',{cx:X(a.length-1),cy:Y(a[a.length-1]),r:2.5,fill:'var(--acc)'}));return s};
let db=null;
async function loadT(){try{db=await claude.use('db');if(!db)return;const s=await db.doc('kpi_targets/main').get();if(s.exists){T=Object.assign({},s.data().t||{});render()}}catch(e){db=null}}
let saveTimer;const saveT=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{const m=$('ksave');if(!db){m.textContent='목표는 이 화면에서만 (저장 안 됨)';return}try{await db.doc('kpi_targets/main').set({t:T,at:new Date().toISOString()});m.textContent='목표 저장됨'}catch(e){m.textContent='저장 실패'}},600)};
function render(){
 const tree=$('ktree');tree.replaceChildren();
 GR.forEach(g=>{const ks=K.filter(k=>k.g===g);const c={g:0,w:0,b:0};ks.forEach(k=>{const s=status(k);if(c[s]!=null)c[s]++});const n=E('a','kn'+(g==='동접'?' root':''));n.href='#kpi';n.onclick=e=>{e.preventDefault();const r=document.querySelector(`[data-g="${g}"]`);if(r)r.scrollIntoView({behavior:'smooth',block:'center'})};n.append(E('b',null,g));const d=E('span','kc');[['g','좋음'],['w','주의'],['b','나쁨']].forEach(([s,l])=>{if(c[s])d.append(E('i','s'+s,c[s]+' '+l))});n.append(d);tree.append(n)});
 const tb=$('ktab');tb.replaceChildren();
 GR.forEach(g=>{const tr=E('tr','kg');tr.dataset.g=g;const th=E('th',null,g);th.colSpan=7;tr.append(th);tb.append(tr);
  K.filter(k=>k.g===g).forEach(k=>{const r=E('tr');const st=status(k);
   const n=E('td','kname');n.append(E('b',null,k.name),E('small',null,k.def));
   const v=E('td','kv');v.append(E('b',null,k.v!=null?k.f(k.v):k.txt),E('small',null,k.when||''));
   const b=E('td','kb');(k.base.length?k.base:[['—',null,'—']]).forEach(x=>{const d=E('div');d.append(E('span',null,x[0]+' '),E('b',null,x[0]==='—'?'':diffTxt(k,x)));b.append(d)});
   const t=E('td','kt');if(k.v!=null){const inp=E('input');inp.type='number';inp.step='any';inp.placeholder='목표 입력';inp.value=T[k.id]??'';inp.setAttribute('aria-label',k.name+' 목표');inp.onchange=()=>{const x=inp.value.trim();if(x==='')delete T[k.id];else T[k.id]=+x;saveT();render()};t.append(inp);if(T[k.id]!=null){const gap=k.v-T[k.id];t.append(E('small',null,'차이 '+sg(Math.round(gap*10)/10)))}}else t.append(E('small','muted','—'));
   r.append(n,v,b,t,E('td','ks',null),E('td','kst'),E('td','kk'));
   r.children[4].append(k.spark?spark(k.spark):E('span','muted','—'));
   r.children[5].append(E('span','st s'+st,SL[st]));
   r.children[6].append(E('span','kind k'+({'외부 집계':'x','자체 수집':'x','대리 지표':'x','모델 예측':'m','추정':'e'}[k.kind]),{'외부 집계':'Steam 지표','자체 수집':'Steam 지표','대리 지표':'Steam 지표'}[k.kind]||k.kind));
   tb.append(r)})});
 const bad=K.filter(k=>status(k)==='b').map(k=>k.name);$('kverdict').textContent=bad.length?'나쁨 '+bad.length+'개: '+bad.slice(0,3).join(' · ')+(bad.length>3?' 외':''):'나쁨 없음';
}
function revPanel(){const el=$('krev');if(!el||!RE||!RE.rows)return;el.replaceChildren();const L=RE.latest;
 const top=E('div','krh');top.append(E('span','etag','추정 · 가정 기반'),E('b',null,L.month+' Steam 월 매출 '),E('span','kbig',usd(L.low.revenue)+' ~ '+usd(L.high.revenue)),E('small',null,'가운데(기하 평균) '+usd(L.mid_revenue)+' · 실제 매출 아님'));el.append(top);
 // 범위 차트
 const W=el.clientWidth||900,H=170,ml=46,mr=10,mt=10,mb=22,R=RE.rows,n=R.length,mx=Math.max(...R.map(r=>r.high.revenue))*1.1,X=i=>ml+(W-ml-mr)*(i+.5)/n,Y=v=>mt+(H-mt-mb)*(1-v/mx);
 const svg=S('svg',{width:'100%',height:H,viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'추정 매출 범위'});
 [0,mx/2].forEach(g=>{svg.append(S('line',{x1:ml,x2:W-mr,y1:Y(g),y2:Y(g),stroke:'rgba(255,255,255,.07)'}));const t=S('text',{x:ml-6,y:Y(g)+4,'text-anchor':'end'});t.textContent=usd(g);svg.append(t)});
 const bw=Math.max(6,(W-ml-mr)/n*.45);R.forEach((r,i)=>{svg.append(S('rect',{x:X(i)-bw/2,y:Y(r.high.revenue),width:bw,height:Math.max(1,Y(r.low.revenue)-Y(r.high.revenue)),rx:3,fill:'rgba(196,140,245,.35)'}));if(i%2===n%2||n<8){const t=S('text',{x:X(i),y:H-6,'text-anchor':'middle'});t.textContent=r.month.slice(2).replace('-','.');svg.append(t)}});
 el.append(svg,E('p','muted','막대 = 낮게~높게 · 점 = 가운데 · 동접 모양을 따라가므로 추세는 동접과 같음'));
 el.append(E('p','kform',RE.formula));
 const tb=E('table','ktab ka');const hd=E('tr');['가정','낮게','높게','근거','출처'].forEach(h=>hd.append(E('th',null,h)));tb.append(hd);
 RE.assumptions.forEach(a=>{const tr=E('tr');const f=v=>a.unit==='USD'?'$'+v:(v*100).toFixed(0)+'%';tr.append(E('td',null,a.name),E('td',null,f(a.low)),E('td',null,f(a.high)),E('td','muted',a.why));const td=E('td');if(/^https:\/\//.test(a.source)){const l=E('a',null,new URL(a.source).hostname.replace('www.',''));l.href=a.source;l.target='_blank';l.rel='noopener';td.append(l)}tr.append(td);tb.append(tr)});
 el.append(tb);
 const sv=E('div','ksens');sv.append(E('b',null,'무엇이 범위를 넓히나 (한 가정만 낮게→높게 바꿀 때 배수)'));RE.sensitivity.forEach(x=>{const r=E('div','ksr');const bar=E('i');bar.style.width=Math.min(100,x.factor/RE.sensitivity[0].factor*100)+'%';r.append(E('span',null,x.name),bar,E('b',null,'×'+x.factor));sv.append(r)});el.append(sv);
 const ul=E('ul','kcav');RE.caveats.forEach(c=>ul.append(E('li',null,c)));el.append(ul)}
(()=>{const L=$('kail');if(!L)return;const a=avg(last),ap=avg(ym(last,-1)),ay=avg(ym(last,-12)),p=pk(last),pp=pk(ym(last,-1));
 const t1='동접은 전달보다 '+(a<ap?'조금 줄었고':'늘었고')+', 1년 전의 약 '+Math.round(a/ay*100)+'% 수준이에요. 다만 최고 동접은 전달보다 '+(p>pp?'올라':'내려')+' 반짝 몰리는 날은 있어요.';
 const t2=(rc&&rp?'최근 30일 평가는 직전 30일보다 '+(rc.pct>rp.pct?'좋아졌지만':'나빠졌고')+', ':'')+'Steam 판매 순위는 '+(tsT.some(r=>r.rank)?'일부 국가에서만 100위 안이에요.':'미국·한국 모두 100위 밖이에요.');
 [t1,t2].forEach(t=>{const li=E('li',null,t);L.append(li)})})();
(()=>{
 const metrics=$('btodo'),prev=ym(last,-1);
 const change=get=>get(prev)&&get(last)!=null?'전월 대비 '+sg(Number(((get(last)/get(prev)-1)*100).toFixed(1)))+'%':'전월 자료 없음';
 const CN={US:'미국',KR:'한국'},inTop=tsT.filter(r=>r.rank),outTop=tsT.filter(r=>!r.rank).map(r=>(CN[r.country]||r.country)+' 100위 밖');
 const sales=inTop.length?inTop.map(r=>(CN[r.country]||r.country)+' '+r.rank+'위').join(' · '):tsT.length?'100위 밖':'';
 metrics.className='review-metrics'; metrics.replaceChildren();
 for(const [title,v,desc] of [
   [Number(last.slice(5))+'월 평균 동시접속자',fmt(avg(last))+'명',change(avg)],
   [Number(last.slice(5))+'월 최고 동시접속자',fmt(pk(last))+'명',change(pk)],
   ['주간 판매 순위',sales||'집계 중',(inTop.length?outTop.concat(tsWeek||''):[tsT.map(r=>r.country).join(' · ')+' '+(tsWeek||'')]).join(' · ')],
   ['최근 30일 추천 비율',rc?rc.pct.toFixed(1)+'%':'집계 중',rp&&rc?'이전 30일 대비 '+sg(Number((rc.pct-rp.pct).toFixed(1)))+'%p':'']
 ]){
   const tile=E('div');tile.append(E('span',null,title),E('strong',null,v),E('small',null,desc));metrics.append(tile);
 }
 const graph=$('bccu').closest('section'),salesPanel=$('bpaidk').closest('section'),row=E('div','review-grid kpi-charts');
 graph.querySelector('h2').textContent='월평균 동시접속자 추이 · 최근 12개월';
 graph.before(row); row.append(graph,salesPanel);
 const paid=$('bpaidk'),KM=D.warroom?.kind_median||{};
 paid.append(E('p',null,'전월 대비 월평균 동접 증감률 중앙값'));
 const mx=Math.max(1,...Object.values(KM).map(r=>Math.abs(r.median||0)));
 for(const [name,key] of [['패스','패스'],['협업 상품','콜라보'],['번들','번들'],['기타','기타']]){
   const v=KM[key]?.median;if(v==null)continue;
   const item=E('div','paid-row'),track=E('div'),bar=E('i');
   bar.style.width=50*Math.abs(v)/mx+'%';item.classList.toggle('minus',v<0);
   track.append(bar);item.append(E('span',null,name),track,E('b',null,sg(v)+'%'));paid.append(item);
 }
 const ach=document.querySelector('.bachp'),tip=ach.querySelector('.aai');
 const [a,b]=[...ach.querySelectorAll('.ach strong')].map(el=>parseFloat(el.textContent));
 ach.querySelector('h2').textContent='초반 진행 구간별 Steam 업적 달성률';
 ach.querySelectorAll('em,.atag').forEach(x=>x.remove());
 tip.replaceChildren(E('b',null,'튜토리얼과 킹스턴 완료율 차이'),E('strong',null,Number.isFinite(a-b)?Math.abs(a-b).toFixed(1)+'%p':'집계 중'),
  '첫 지역의 임무 길이와 보상 구성을 점검합니다. 실제 이탈 규모는 구간별 플레이 기록으로 확인해야 합니다.');
})();
(()=>{const el=$('hpickb'),mb=$('hpm');const P=DD.picks||{};const keys=Object.keys(P);if(!el||!keys.length)return;
 const modes=[...new Set(keys.map(k=>k.replace(/\s*\d인$/,'')))],sizes=[...new Set(keys.map(k=>(k.match(/\d인$/)||[''])[0]))].filter(Boolean);
 let md=modes.find(m=>m.includes('요격전'))||modes[0],sz=sizes.includes('4인')?'4인':sizes[0];
 function draw(){el.replaceChildren();const bn=keys.find(k=>k===md+' '+sz)||keys[0];
  const byDay=P[bn],days=Object.keys(byDay).sort(),L=byDay[days[days.length-1]],F=byDay[days[0]];
  if($('hpkw'))$('hpkw').textContent='상위 '+L.n+'팀의 캐릭터 선택 비율';
  
  Object.entries(L.pick).sort((a,b)=>b[1]-a[1]).slice(0,8).forEach(([w,v])=>{const r=E('div','hpr'),b=E('div','hpb'),i=E('i');i.style.width=v+'%';b.append(i);
   const dv=days.length>1?Math.round(v-(F.pick[w]||0)):null;r.append(E('b',null,w),b,E('span','hpv',Math.round(v)+'%'));el.append(r)})}
 function btns(){if(!mb)return;mb.replaceChildren();[[modes,()=>md,v=>md=v],[sizes,()=>sz,v=>sz=v]].forEach(([arr,get,set])=>{const g=E('div','hpg');arr.forEach(v=>{const x=E('button',v===get()?'on':'',v);x.type='button';x.onclick=()=>{set(v);btns();draw()};g.append(x)});mb.append(g)})}
 btns();draw()})();
render();loadT();revPanel();new ResizeObserver(()=>{if(!$('view-biz').hidden)revPanel()}).observe($('krev'));
})();

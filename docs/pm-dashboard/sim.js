/* 시뮬레이션 모드: "회사 데이터를 꽂으면 이렇게 보인다"를 보여 주는 가상 화면.
   모든 숫자는 고정 시드로 만든 가상 값이다. 실제 화면(사업·KPI·운영 센터)과 데이터를 섞지 않는다. */
(()=>{
const $=id=>document.getElementById(id),E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const NS='http://www.w3.org/2000/svg',S=(t,a)=>{const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);return e};
if(!$('view-sim'))return;
let seed=20261216;const rnd=()=>{seed=(seed*1664525+1013904223)%4294967296;return seed/4294967296};
const fmt=n=>Math.round(n).toLocaleString('en-US');
// 가상 DAU 90일: 기본선 + 주말 + 이벤트 2번 + 잡음
const days=90,ev=[{d:30,name:'가상 이벤트 A (패스)',up:.35},{d:68,name:'가상 이벤트 B (번들)',up:.08}];
const dau=[...Array(days)].map((_,i)=>{let v=40000*(1-i*.002);ev.forEach(e=>{if(i>=e.d)v*=1+e.up*Math.exp(-(i-e.d)/12)});if(i%7>=5)v*=1.12;return Math.round(v*(0.95+rnd()*.1))});
const mau=Math.round(dau.slice(-30).reduce((s,v)=>s+v,0)/30/0.27);
const months=['M-5','M-4','M-3','M-2','M-1','M'],kinds=[['패스','var(--up)'],['번들','#6b7280'],['콜라보','#c48cf5'],['기타','#9cc4ff']];
const rev=months.map((m,i)=>kinds.map(([k],j)=>Math.round([90,35,i===3?80:15,12][j]*1000*(0.8+rnd()*.4))));
const payers=Math.round(mau*0.034),arppu=rev[5].reduce((s,v)=>s+v,0)/payers;
const coh=[...Array(8)].map((_,w)=>{const b=0.42+rnd()*.06+(w===4?.06:0);return [1,3,7,14,30].map((d,j)=>w+ [0,0,1,2,4][j]>7?null:Math.round(b*Math.pow(d,-0.38)*100))});
function tag(p){p.append(E('span','simtag','가상'));return p}
function cards(){const el=$('simk');el.replaceChildren();[['DAU (최근 7일 평균)',fmt(dau.slice(-7).reduce((s,v)=>s+v,0)/7)],['MAU',fmt(mau)],['월 매출',  '$'+fmt(rev[5].reduce((s,v)=>s+v,0))],['월 결제율',(payers/mau*100).toFixed(1)+'%'],['월 ARPPU','$'+arppu.toFixed(1)],['D7 리텐션 (최근 코호트)',coh[3][2]+'%']].forEach(([k,v])=>{const p=E('div','panel sk');p.append(E('small',null,k),E('b',null,v));el.append(tag(p))})}
function dauChart(){const el=$('simdau');el.querySelectorAll('svg').forEach(x=>x.remove());const W=el.clientWidth||800,H=200,ml=44,mr=10,mt=12,mb=20,mx=Math.max(...dau)*1.1,X=i=>ml+(W-ml-mr)*i/(days-1),Y=v=>mt+(H-mt-mb)*(1-v/mx);
 const s=S('svg',{width:'100%',height:H,viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'가상 DAU'});[0,mx/2].forEach(g=>{s.append(S('line',{x1:ml,x2:W-mr,y1:Y(g),y2:Y(g),stroke:'rgba(255,255,255,.07)'}));const t=S('text',{x:ml-6,y:Y(g)+4,'text-anchor':'end'});t.textContent=Math.round(g/1000)+'k';s.append(t)});
 ev.forEach(e=>{s.append(S('line',{x1:X(e.d),x2:X(e.d),y1:mt,y2:H-mb,stroke:'rgba(245,181,68,.5)','stroke-dasharray':'3 3'}));const t=S('text',{x:X(e.d)+4,y:mt+10});t.textContent=e.name;s.append(t)});
 s.append(S('path',{d:dau.map((v,i)=>(i?'L':'M')+X(i)+','+Y(v)).join(''),fill:'none',stroke:'#9cc4ff','stroke-width':2}));el.append(s)}
function revChart(){const el=$('simrev');el.querySelectorAll('svg').forEach(x=>x.remove());const W=el.clientWidth||400,H=200,ml=44,mr=10,mt=12,mb=20,tot=rev.map(r=>r.reduce((s,v)=>s+v,0)),mx=Math.max(...tot)*1.1,bw=(W-ml-mr)/months.length*.6,X=i=>ml+(W-ml-mr)*(i+.5)/months.length,Y=v=>mt+(H-mt-mb)*(1-v/mx);
 const s=S('svg',{width:'100%',height:H,viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':'가상 상품 형식별 매출'});
 rev.forEach((r,i)=>{let acc=0;r.forEach((v,j)=>{s.append(S('rect',{x:X(i)-bw/2,y:Y(acc+v),width:bw,height:Y(acc)-Y(acc+v),fill:kinds[j][1]}));acc+=v});const t=S('text',{x:X(i),y:H-6,'text-anchor':'middle'});t.textContent=months[i];s.append(t)});
 const t=S('text',{x:ml-6,y:Y(mx/1.1)+4,'text-anchor':'end'});t.textContent='$'+Math.round(mx/1.1/1000)+'k';s.append(t);el.append(s)}
function cohort(){const el=$('simcoh');el.replaceChildren();const tb=E('table','scoh');const h=E('tr');['코호트(주)','D1','D3','D7','D14','D30'].forEach(x=>h.append(E('th',null,x)));tb.append(h);
 coh.forEach((r,w)=>{const tr=E('tr');tr.append(E('td',null,'W-'+(8-w)+(w===4?' (이벤트 주)':'')));r.forEach(v=>{const td=E('td',null,v==null?'':v+'%');if(v!=null)td.style.background=`rgba(91,156,240,${(v/50).toFixed(2)})`;tr.append(td)});tb.append(tr)});el.append(tb)}
function warroom(){const el=$('simwar');el.replaceChildren();const rows=[['구매자','12,000명','13,480명','+12%'],['이벤트 매출','$180k','$171k','-5%'],['복귀 유저 동접','+10%','+14%','+4%p'],['7일 비추천','+3%p 이하','+1.8%p','달성']];
 const tb=E('table','scoh');const h=E('tr');['지표','목표','결과 (가상)','차이'].forEach(x=>h.append(E('th',null,x)));tb.append(h);rows.forEach(r=>{const tr=E('tr');r.forEach((v,i)=>tr.append(E('td',i===3?(/[-]/.test(v)?'bad':'good'):null,v)));tb.append(tr)});el.append(tb,E('p','muted','작전방 회고: 이 결과가 사례 도서관에 등록되면 다음 기획의 예상 효과 범위가 좁아짐'))}
function schema(){const el=$('simsch');el.replaceChildren();[['daily_active','date, users, new_users, returning_users','DAU·MAU·고착도 카드, DAU 차트'],['payments','date, user_hash, product_id, product_kind, amount_usd','월 매출·결제율·ARPPU, 상품 형식별 매출'],['cohorts','install_week, day_n, retained_users','리텐션 코호트 표'],['event_results','event_id, target_metric, target, actual','작전방 결과 · 사례 도서관 · 예상 효과 범위 보정']].forEach(([t,c,u])=>{const d=E('div','ssch');d.append(E('b',null,t),E('code',null,c),E('small',null,'→ '+u));el.append(d)})}
const draw=()=>{if($('view-sim').hidden)return;dauChart();revChart()};
cards();cohort();warroom();schema();new ResizeObserver(draw).observe($('simdau'));addEventListener('hashchange',()=>setTimeout(draw,0));setTimeout(draw,0);
})();

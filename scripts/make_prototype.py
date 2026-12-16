"""판단 카드를 한 화면으로 보여주는 시험판을 만든다.

사용법:  python scripts/make_prototype.py

reports/cards.json (카드) 과 reports/competitors.csv (업데이트 비교) 를 읽어 docs/prototype.html 을 만든다.
최종 결정은 사람이 화면에서 고르고 "결정 저장"으로 decisions.csv 를 내려받는다.
"""

import csv
import json

from review_window import ROOT

PAGE = r"""<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>업데이트 검증 시험판</title><style>
*{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font:16px/1.6 "Noto Sans KR","Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{max-width:1080px;margin:0 auto;padding:40px 24px 80px}h1{font-size:30px;line-height:1.3;margin:0 0 8px;text-wrap:balance}h2{font-size:22px;margin:52px 0 6px}
p{margin:0 0 10px}.muted{color:#4b5563;font-size:15px}.lead{max-width:760px}
.filters{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}button{font:inherit;cursor:pointer;background:#fff;color:#111;border:1px solid #9ca3af;border-radius:8px;padding:6px 14px}
button[aria-pressed=true]{background:#102f57;border-color:#102f57;color:#fff}button:focus-visible,summary:focus-visible{outline:3px solid #c2410c;outline-offset:2px}
details.card{border:1px solid #d1d5db;border-radius:10px;margin:10px 0}details.card>summary{cursor:pointer;padding:16px 18px;display:grid;grid-template-columns:96px 1fr auto;gap:14px;align-items:center}
summary b{font-size:17px}.v{font-size:14px;font-weight:700;text-align:center;border-radius:6px;padding:3px 0;border:1px solid}
.v.d{background:#102f57;border-color:#102f57;color:#fff}.v.a{background:#1f7a4a;border-color:#1f7a4a;color:#fff}.v.h{background:#fff;border-color:#6b7280;color:#374151}
.body{padding:4px 18px 18px;border-top:1px solid #e5e7eb}dl{display:grid;grid-template-columns:130px 1fr;gap:10px 14px;margin:14px 0}dt{font-weight:700;font-size:15px}dd{margin:0}
.action{background:#f3f4f6}.rebut{background:#fdf3ec}dd.action,dd.rebut{padding:8px 12px;border-radius:6px}ul{margin:0;padding-left:18px}code{font-size:13px;color:#4b5563}
.decide{display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-top:1px solid #e5e7eb;padding-top:14px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;min-width:760px;font-size:15px}th,td{padding:8px 10px;text-align:left;border-bottom:1px solid #e5e7eb}th{color:#4b5563;font-weight:600}
td.n{font-variant-numeric:tabular-nums;white-space:nowrap}.track{position:relative;height:12px;width:220px;background:#f3f4f6}.track i{position:absolute;left:0;top:0;height:100%;background:#3b6ea5;border-radius:0 4px 4px 0}.track i.hi{background:#c2410c}
.track:after{content:"";position:absolute;left:90%;top:-4px;bottom:-4px;border-left:2px solid #111}.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:20px;margin-top:14px}.steps h3{font-size:17px;margin:0 0 4px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:16px 0}.tile{border:1px solid #d1d5db;border-radius:10px;padding:12px 16px}.tile b{display:block;font-size:28px;font-variant-numeric:tabular-nums}
.chart{position:relative}.chart svg{display:block;width:100%;height:auto}.chart text{font-size:12px;fill:#4b5563}.tip{position:absolute;top:0;pointer-events:none;background:#fff;border:1px solid #9ca3af;border-radius:6px;padding:6px 10px;font-size:14px;line-height:1.45;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,.12)}
@media(max-width:640px){details.card>summary{grid-template-columns:84px 1fr}.grade{grid-column:2}dl{grid-template-columns:1fr;gap:4px}dd{margin-bottom:10px}}
</style></head><body><main>
<h1>다른 게임의 업데이트에서, 우리 게임이 적용할 것과 막을 것</h1>
<p class="lead">우리 게임은 배틀패스와 스킨을 파는 루트슈터라고 가정했습니다. 슈팅 게임 __GAMES__개의 업데이트 __N__건 전후로 Steam 리뷰가 어떻게 달라졌는지 비교했습니다.</p>
<p class="lead"><b>지금까지의 답:</b> __ANSWER__</p>
<h2>매일 리뷰 추이</h2>
<p class="muted lead">퍼스트 디센던트 Steam 리뷰를 날짜별로 셌습니다. 하루치는 건수가 적어 크게 흔들리므로, 선은 <b>그날까지 7일을 합친 비추천 비율</b>입니다. 회색 세로선은 큰 업데이트, 주황 세로선은 시즌을 연 업데이트입니다. 아래 막대는 그날 올라온 리뷰 수입니다. 스팀 어워드 후보 추천 기간(11/23~12/1)에는 추천 리뷰가 늘어 비추천 비율이 낮게 보입니다.</p>
<div class="tiles" id="tiles"></div>
<div class="filters" id="range"></div>
<div class="chart" id="trend"><div class="tip" id="tip" hidden></div></div>
<h2>판단 카드</h2><p class="muted">카드를 누르면 근거와 반박 AI의 의견이 열립니다. AI는 초안만 쓰고, 최종 결정은 사람이 고릅니다.</p>
<div class="filters" id="filters"></div><div id="cards"></div>
<p><button id="save">결정 저장 (decisions.csv)</button> <span class="muted" id="left"></span></p>
<h2>업데이트 뒤 비추천이 얼마나 늘었나</h2>
<p class="muted lead">막대는 "평소 대비 순위"입니다. 같은 게임의 모든 날짜에 같은 계산을 했을 때 이번 변화가 몇 번째로 나쁜지를 0~100으로 나타냅니다. 검은 선은 90입니다. 7일과 14일이 모두 90 이상일 때만 주황색으로 표시하고, 평소보다 나빠진 것으로 봅니다.</p>
<div class="scroll"><table><thead><tr><th>게임</th><th>업데이트</th><th>적용일</th><th>비추천 비율 (직전 14일 → 직후 7일)</th><th>평소 대비 순위 (7일)</th><th></th><th>14일 순위</th></tr></thead><tbody id="rows"></tbody></table></div>
<p class="muted lead" style="margin-top:12px">11/23~12/1은 뺐습니다. 스팀 어워드 후보 추천 기간이라 리뷰를 쓰면 배지를 줬고, 비교한 5개 게임 모두에서 추천 리뷰가 늘었습니다. PUBG는 대회 논란으로 비추천이 폭증한 9/18~10/13도 뺐습니다.</p>
<h2>AI가 한 일과 확인한 방법</h2><div class="steps">
<div><h3>정리</h3><p>패치노트를 변경 사항 표로 만들고, 적은 문구가 공지 원문에 있는지 코드로 대조했습니다.</p></div>
<div><h3>분류</h3><p>리뷰의 주제를 나눴습니다. 사람이 AI 답을 보기 전에 50건을 따로 분류했고, 주된 주제의 <b>일치율은 74%</b>였습니다. 갈린 리뷰를 보고 기준을 고친 뒤 새 50건으로 다시 재니 <b>60%</b>로 나아지지 않았습니다. 주제 경계가 겹치기 때문이라, AI의 주제별 비율은 참고로만 씁니다.</p></div>
<div><h3>반박</h3><p>카드를 쓴 대화를 모르는 다른 AI가 숫자와 논리를 공격했고, 확인된 지적만 반영했습니다. '적용' 카드 1장을 포함해 여러 결론이 '판단 보류'로 내려갔습니다.</p></div>
<div><h3>결정</h3><p>적용, 방어, 보류의 최종 결정은 사람이 합니다.</p></div></div>
<h2>이 화면으로 알 수 없는 것</h2><ul class="lead"><li>매출이 없어 상품이 잘 팔렸는지는 모릅니다. 유저 반응만 봅니다.</li><li>한 업데이트에 여러 변경이 섞여 있어 원인을 하나로 단정할 수 없습니다.</li><li>Steam 리뷰는 콘솔 유저와 리뷰를 쓰지 않는 유저를 대표하지 않습니다.</li><li>게임마다 2~4건만 골랐습니다. 리뷰 수치를 보기 전에 공지만 보고 골랐습니다.</li></ul>
</main><script>
const C=__CARDS__,E=__EVENTS__,KEY='tfd-decisions-v2',V=['적용','방어','판단 보류'];let D={},F='전체';try{D=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){}
const $=i=>document.getElementById(i),el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
function press(b,on){b.setAttribute('aria-pressed',on)}
['전체',...V].forEach(v=>{const n=v==='전체'?C.length:C.filter(c=>c.verdict===v).length,b=el('button','',`${v} ${n}`);press(b,v===F);b.onclick=()=>{F=v;[...$('filters').children].forEach(x=>press(x,x===b));[...$('cards').children].forEach((x,i)=>x.hidden=F!=='전체'&&C[i].verdict!==F)};$('filters').append(b)});
function left(){$('left').textContent=`${C.filter(c=>D[c.title]).length} / ${C.length}장 결정함`}
C.forEach(c=>{const d=el('details','card'),s=el('summary');s.append(el('span','',c.verdict),el('b','',c.title),el('span','muted grade','근거 '+c.grade));s.firstChild.className='v '+({방어:'d',적용:'a'}[c.verdict]||'h');
 const b=el('div','body'),l=el('dl');const add=(k,v,cl)=>{if(v){l.append(el('dt','',k),typeof v==='string'?el('dd',cl,v):v)}};
 add('유형',c.bm);add('사례',c.case);add('유저 반응',c.reaction);const dd=el('dd'),ul=el('ul');c.evidence.forEach(([id,t])=>{const li=el('li','',t+' ');if(id)li.append(el('code','','리뷰 '+id));ul.append(li)});dd.append(ul);(c.links||[]).forEach(([t,u])=>{const li=el('li'),a=el('a','',t);a.href=u;li.append(a);ul.append(li)});add('근거',dd);
 add('닮은 점',c.similar);add('다른 점',c.differ);add('우리가 할 일',c.action,'action');add('다시 볼 기준',c.alarm);add('반박 AI',c.rebuttal,'rebut');add('반영한 내용',c.applied);
 const q=el('div','decide');q.append(el('b','','사람의 최종 결정'));V.forEach(v=>{const x=el('button','',v);press(x,D[c.title]===v);x.onclick=()=>{D[c.title]=D[c.title]===v?'':v;try{localStorage.setItem(KEY,JSON.stringify(D))}catch(e){}[...q.querySelectorAll('button')].forEach(y=>press(y,y.textContent===D[c.title]));left()};q.append(x)});
 b.append(l,q);d.append(s,b);$('cards').append(d)});left();
E.forEach(e=>{const r=el('tr'),n=+e.rank7,bad=n>=90&&+e.rank14>=90,t=el('td'),k=el('div','track'),i=el('i',bad?'hi':'');i.style.width=n+'%';k.append(i);if(e.rank7)t.append(k);r.append(el('td','',e.game),el('td','',e.event),el('td','n',e.date.slice(5).replace('-','/')),el('td','n',e.rank7?`${e.before_pct}% → ${e.after7_pct}% (${+e.change7_pp>0?'+':''}${e.change7_pp}%p)`:'비교 불가 (다른 사건과 겹침)'),t,el('td','n',e.rank7?n+(bad?' · 평소보다 나쁨':''):'–'),el('td','n',e.rank14||'–'));$('rows').append(r)});
const R=__DAILY__,U=__UPDATES__,NS='http://www.w3.org/2000/svg';
const roll=R.map((_,i)=>{let u=0,d=0;for(let j=Math.max(0,i-6);j<=i;j++){u+=R[j][1];d+=R[j][2]}return{n:u+d,p:u+d?d/(u+d)*100:null}});
const pct=v=>v==null?'–':v.toFixed(1)+'%';
{const L=R.length-1,a=roll[L],b=roll[L-7],t=(k,v,s)=>{const x=el('div','tile');x.append(el('span','muted',k),el('b','',v),el('span','muted',s));$('tiles').append(x)},dp=a.p-b.p;
 t('최근 7일 비추천 비율',pct(a.p),`리뷰 ${a.n}건 · ${R[L-6][0].slice(5)}~${R[L][0].slice(5)}`);t('그 전 7일과 비교',(dp>0?'+':'')+dp.toFixed(1)+'%p',`그 전 7일 ${pct(b.p)} (${b.n}건)`);t('마지막 데이터',R[L][0],'이 날까지 받은 리뷰')}
function svg(t,a){const e=document.createElementNS(NS,t);for(const k in a)e.setAttribute(k,a[k]);return e}
function draw(days){const s=days?Math.max(0,R.length-days):0,n=R.length-s,W=1000,X0=44,X1=990,T=24,B1=224,T2=250,B2=330,g=svg('svg',{viewBox:`0 0 ${W} 356`,role:'img','aria-label':'날짜별 7일 비추천 비율과 리뷰 수'}),
 x=i=>X0+(i-s)/(n-1)*(X1-X0),y=p=>B1-p/100*(B1-T),mx=Math.max(1,...R.slice(s).map(r=>r[1]+r[2])),h=c=>c/mx*(B2-T2);
 [0,25,50,75,100].forEach(p=>{g.append(svg('line',{x1:X0,x2:X1,y1:y(p),y2:y(p),stroke:'#e5e7eb'}));const t=svg('text',{x:X0-6,y:y(p)+4,'text-anchor':'end'});t.textContent=p+'%';g.append(t)});
 const bw=Math.max(.6,(X1-X0)/n-.6);R.slice(s).forEach((r,k)=>{const c=r[1]+r[2];if(c)g.append(svg('rect',{x:x(s+k)-bw/2,y:B2-h(c),width:bw,height:h(c),fill:'#9ca3af'}))});
 const mt=svg('text',{x:X0-6,y:T2+4,'text-anchor':'end'});mt.textContent=mx.toLocaleString();g.append(mt);g.append(svg('line',{x1:X0,x2:X1,y1:B2,y2:B2,stroke:'#9ca3af'}));
 U.forEach(([v,d,season])=>{const i=R.findIndex(r=>r[0]===d);if(i<s)return;const c=season?'#c2410c':'#9ca3af';g.append(svg('line',{x1:x(i),x2:x(i),y1:T,y2:B2,stroke:c,'stroke-width':season?2:1,'stroke-dasharray':season?'':'3 3'}));
  if(season||days&&days<=400){const t=svg('text',{x:x(i),y:T-8,'text-anchor':x(i)>X1-30?'end':'middle'});t.textContent=v;if(season)t.style.fill='#c2410c';g.append(t)}});
 let dpath='',pen=false;roll.slice(s).forEach((r,k)=>{if(r.p==null){pen=false;return}dpath+=(pen?'L':'M')+x(s+k).toFixed(1)+' '+y(r.p).toFixed(1);pen=true});
 g.append(svg('path',{d:dpath,fill:'none',stroke:'#102f57','stroke-width':2,'stroke-linejoin':'round'}));
 for(let k=0;k<6;k++){const i=s+Math.round(k*(n-1)/5),t=svg('text',{x:x(i),y:350,'text-anchor':k?k==5?'end':'middle':'start'});t.textContent=R[i][0].slice(0,7);g.append(t)}
 const cross=svg('line',{y1:T,y2:B2,stroke:'#111',visibility:'hidden'}),dot=svg('circle',{r:4,fill:'#102f57',stroke:'#fff','stroke-width':2,visibility:'hidden'}),hit=svg('rect',{x:X0,y:T,width:X1-X0,height:B2-T,fill:'transparent'});g.append(cross,dot,hit);
 const tip=$('tip'),box=$('trend');hit.onmousemove=ev=>{const pt=g.createSVGPoint();pt.x=ev.clientX;pt.y=ev.clientY;const px=pt.matrixTransform(g.getScreenCTM().inverse()).x,i=Math.min(R.length-1,Math.max(s,Math.round(s+(px-X0)/(X1-X0)*(n-1)))),r=R[i],q=roll[i];
  cross.setAttribute('x1',x(i));cross.setAttribute('x2',x(i));cross.setAttribute('visibility','visible');if(q.p!=null){dot.setAttribute('cx',x(i));dot.setAttribute('cy',y(q.p));dot.setAttribute('visibility','visible')}
  const up=U.filter(u=>{const j=R.findIndex(r=>r[0]===u[1]);return j>=0&&Math.abs(j-i)<=1});tip.textContent='';tip.append(el('b','',r[0]),el('div','',`7일 비추천 비율 ${pct(q.p)} (${q.n}건)`),el('div','',`이날 추천 ${r[1]} · 비추천 ${r[2]}`));up.forEach(u=>tip.append(el('div','',`업데이트 ${u[0]}${u[2]?' (시즌 시작)':''}`)));
  tip.hidden=false;const bx=box.getBoundingClientRect(),lx=ev.clientX-bx.left;tip.style.left=Math.min(bx.width-tip.offsetWidth,Math.max(0,lx+(lx>bx.width/2?-tip.offsetWidth-14:14)))+'px'};
 hit.onmouseleave=()=>{tip.hidden=true;cross.setAttribute('visibility','hidden');dot.setAttribute('visibility','hidden')};
 box.querySelector('svg')?.remove();box.prepend(g)}
[['최근 90일',90],['최근 1년',365],['전체',0]].forEach(([k,d],j)=>{const b=el('button','',k);press(b,j==1);b.onclick=()=>{[...$('range').children].forEach(x=>press(x,x===b));draw(d)};$('range').append(b)});draw(365);
$('save').onclick=()=>{const q=s=>'"'+s.replace(/"/g,'""')+'"',a=el('a');a.href=URL.createObjectURL(new Blob(['\ufeffid,title,ai_draft,human_decision\r\n'+C.map(c=>[c.id,q(c.title),c.verdict,D[c.title]||''].join()).join('\r\n')],{type:'text/csv'}));a.download='decisions.csv';a.click()};
</script></body></html>
"""

# 화면 맨 위의 한 문장 결론. 카드가 바뀌면 함께 고친다.
ANSWER = ("막아야 할 것은 두 가지입니다. 국제 대회에서 규칙이 불명확해 국가 간 공정성 논란이 커지는 일과, 유저가 익힌 플레이 방식을 "
          "한 번에 강제로 바꾸는 일입니다. 적용할 것은 아직 근거가 부족해 정하지 않았습니다.")


def main():
    cards = json.loads((ROOT / "reports" / "cards.json").read_text(encoding="utf-8"))
    with (ROOT / "reports" / "competitors.csv").open(encoding="utf-8-sig", newline="") as f:
        events = sorted(csv.DictReader(f), key=lambda e: -int(e["rank7"] or -1))
    # 매일 리뷰 추이: 날짜별 추천·비추천 수 (compare_games.py 가 채움) 와 업데이트 날짜
    with (ROOT / "data" / "competitors" / "daily_2074920.csv").open(encoding="utf-8-sig", newline="") as f:
        daily = [[r["date"], int(r["up"]), int(r["down"])] for r in csv.DictReader(f)]
    summary = json.loads((ROOT / "reports" / "summary.json").read_text(encoding="utf-8"))
    updates = [[u["version"], u["date"], u["season_start"]] for u in summary["updates"]]
    dump = lambda x: json.dumps(x, ensure_ascii=False).replace("<", "\\u003c")
    html = PAGE
    for key, value in {"__GAMES__": str(len({e["game"] for e in events})), "__N__": str(sum(1 for e in events if e["rank7"])),
                       "__ANSWER__": ANSWER, "__CARDS__": dump(cards), "__EVENTS__": dump(events),
                       "__DAILY__": dump(daily), "__UPDATES__": dump(updates)}.items():
        html = html.replace(key, value)
    (ROOT / "docs" / "prototype.html").write_text(html, encoding="utf-8")
    print(f"docs/prototype.html: 카드 {len(cards)}장, 업데이트 {len(events)}건")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

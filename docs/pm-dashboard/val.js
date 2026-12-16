/* 검증 실험 탭: validation.json(오프라인 실험 결과) + AI 비교 실행(구독 안 모델, 추가 비용 0).
   채점 규칙은 scripts/validation.py grade() 와 같다. */
(()=>{
const $=id=>document.getElementById(id),E=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
if(!$('valblk'))return;
const NUM=/-?\d[\d,]*(?:\.\d+)?/g,REFUSE=/답할 수 없|데이터가 없|데이터에 없|데이터에는 없|공개되지 않|제공되지 않|알 수 없|수집 전|확인할 수 없|없어요|없습니다|지표는 없/;
const nums=t=>((t||'').match(NUM)||[]).map(x=>parseFloat(x.replace(/,/g,''))).filter(x=>!isNaN(x));
const trivial=x=>(Number.isInteger(x)&&Math.abs(x)<=31)||(Number.isInteger(x)&&x>=2023&&x<=2027);
function grade(c,a,ctx){a=a||'';const refused=REFUSE.test(a),g=c.gold;const correct=g.type==='refuse'?refused:nums(a).some(x=>Math.abs(Math.abs(x)-Math.abs(g.value))<=g.tol);
 const cn=nums(ctx).concat(nums(c.q));let sup=0;for(const x of nums(a)){if(trivial(x))continue;if(g.type==='num'&&Math.abs(Math.abs(x)-Math.abs(g.value))<=g.tol)continue;if(!cn.some(v=>Math.abs(x-v)<=Math.max(0.051,0.005*Math.abs(v))||Math.abs(x-Math.round(v))<1))sup++}
 return {correct,refused,unsupported:sup,source:(c.src||[]).some(k=>a.toLowerCase().includes(k.toLowerCase()))}}
const COND=[['A','범용 AI','질문만'],['B','데이터만 준 AI','원본 파일 + 질문'],['C','자체 에이전트','사전 + 전문 도구 + 규칙'],['N','제거: 사전','도구 결과만'],['G','제거: 가드레일','범위 밖도 답함']];
let V=null,B=null,db=null,samp=null,last=null;
const pct=(a,b)=>b?Math.round(a/b*100):null,f=x=>x==null?'—':x;
function td(t,v,cls){const e=E('td',cls,v==null?'—':String(v));t.append(e);return e}
function table(head,rows,el){const t=E('table');const h=E('tr');head.forEach(x=>h.append(E('th',null,x)));t.append(h);rows.forEach(r=>{const tr=E('tr');r.forEach(c=>{if(c&&typeof c==='object'&&'v' in c)td(tr,c.v,c.cls);else td(tr,c,typeof c==='number'?'n':null)});t.append(tr)});el.append(t);return t}
function bar(el,label,v,max,txt,color){const d=E('div','vbar');const w=E('div');const i=E('i');i.style.width=Math.max(2,Math.min(100,v/max*100))+'%';if(color)i.style.setProperty('--c',color);w.append(i);d.append(E('span',null,label),w,E('b',null,txt));el.append(d)}
function kpis(){const el=$('vk');el.replaceChildren();const P=V.pipeline,F=P.full,ab=P.ablation,sp=ab.find(a=>a.key==='no_split'),w=V.patch.windows['7'],g=V.games.games;
 const best=last&&last.sum;const cC=best&&best.C,cA=best&&best.A;
 [['평가 질문',V.eval.n+'개',`숫자 ${P.num_n} · 거절 ${P.refuse_n}`],
  ['자체 에이전트 정답률',cC?cC.acc+'%':'실행 전',cA?`범용 AI ${cA.acc}%`:'① 실행 버튼'],
  ['라우팅 정확도',F.route_acc+'%',`범위 밖 거절 ${F.refuse_acc}%`],
  ['에이전트 분리로 입력 토큰',Math.round((1-F.tok/sp.tok)*100)+'% ↓',`${F.tok.toLocaleString()} vs ${sp.tok.toLocaleString()}`],
  ['패치 리스크 상관 (시점 분리)',f(w.corr.model),`한 건씩 빼기 ${V.patch.leave_one_out.corr} → 낮아짐`],
  ['다른 게임 5개',Math.min(...g.map(x=>x.v2.route_acc))+'%+',`사전 수정 ${g[0].v2.dict_edits}곳 · ${V.games.reuse_pct}% 재사용`]
 ].forEach(([k,v,s])=>{const p=E('div','panel vkc');p.append(E('small',null,k),E('b',null,v),E('em',null,s));el.append(p)})}
function sumRun(rows){const s={};COND.forEach(([k])=>{const r=rows.filter(x=>x.k===k);if(!r.length)return;const num=r.filter(x=>x.t==='num'),ref=r.filter(x=>x.t==='refuse');
 s[k]={n:r.length,acc:pct(num.filter(x=>x.c).length,num.length),ref:pct(ref.filter(x=>x.r).length,ref.length),uns:Math.round(r.reduce((a,x)=>a+x.u,0)/r.length*100),src:pct(r.filter(x=>x.s).length,r.length),ms:Math.round(r.reduce((a,x)=>a+x.ms,0)/r.length)}});return s}
function llmTable(){const el=$('vllm');el.querySelectorAll('table,.vnote.res').forEach(x=>x.remove());
 if(!last){el.append(E('p','vnote res','아직 실행 결과 없음 · 위 버튼으로 실행 (구독 안 모델 · 추가 비용 0)'));return}
 const s=last.sum,ks=COND.filter(([k])=>s[k]);const col=(m,hi)=>{const vals=ks.map(([k])=>s[k][m]).filter(x=>x!=null);return v=>v==null?{v:null}:{v:v+(m==='ms'?'ms':m==='uns'?'':'%'),cls:'n '+(v===(hi?Math.max(...vals):Math.min(...vals))?'best':'')}};
 const ca=col('acc',1),cr=col('ref',1),cu=col('uns',0),cs=col('src',1),cm=col('ms',0);
 table(['조건','정답률','올바른 거절','근거 없는 숫자 (답 100개당)','출처 표기','평균 시간'],ks.map(([k,n,d])=>[{v:n+' · '+d},ca(s[k].acc),cr(s[k].ref),cu(s[k].uns),cs(s[k].src),cm(s[k].ms)]),el);
 el.append(E('p','vnote res',`${last.at} 실행 · 질문 ${last.nq}개 · 모델 같음(대시보드 기본) · 채점 자동(숫자 허용오차·거절 문구·컨텍스트에 없는 숫자)`))}
async function run(){const btn=$('vgo'),st=$('vst');btn.disabled=true;
 try{if(!B){st.textContent='질문 묶음 받는 중…';B=await (await fetch('val_bench.json')).json()}
  if(!samp)samp=window.claude?await window.claude.use('sample'):null;if(!samp){st.textContent='이 화면에서는 실행할 수 없어요 (Claude 안에서 열어 주세요)';btn.disabled=false;return}
  const n=+$('vn').value,ks=COND.map(([k])=>k).filter(k=>$('vc'+k).checked);
  const pick=[];const byCat={};B.cases.forEach(c=>(byCat[c.cat]=byCat[c.cat]||[]).push(c));const cats=Object.values(byCat);let i=0;while(pick.length<Math.min(n,B.cases.length)){const g=cats[i%cats.length];if(g.length)pick.push(g.shift());i++}
  const P=B.pool,ask=q=>B.ask.replace('{q}',q),jobs=[];
  pick.forEach(c=>ks.forEach(k=>{let prompt=null,ctx='',fixed=null;
   if(k==='A')prompt=B.head+ask(c.q);
   else if(k==='B'){prompt=B.head+' 아래 데이터 파일을 참고하세요.\n\n'+B.raw+ask(c.q);ctx=B.raw}
   else if(k==='C'||k==='N'){if(c.C_fixed)fixed=c.C_fixed;else{ctx=P[c.C[1]];prompt=(k==='C'?P[c.C[0]]:B.head)+'\n\n도구 결과:\n'+ctx+ask(c.q)}}
   else if(k==='G'){if(c.G){ctx=P[c.G[1]];prompt=P[c.G[0]]+'\n\n도구 결과:\n'+ctx+ask(c.q)}else prompt=B.head+ask(c.q)}
   jobs.push({c,k,prompt,ctx,fixed})}));
  const rows=[];let done=0;st.textContent=`0 / ${jobs.length}`;
  const work=async()=>{while(jobs.length){const j=jobs.shift();const t0=performance.now();let a='';
    if(j.fixed)a=j.fixed;else{try{const r=await samp(j.prompt,{cache:false});a=(r&&r.text)||''}catch(e){a=''}}
    const g=grade(j.c,a,j.ctx);rows.push({id:j.c.id,k:j.k,t:j.c.gold.type,c:g.correct?1:0,r:g.refused?1:0,u:g.unsupported,s:g.source?1:0,ms:j.fixed?0:Math.round(performance.now()-t0),a:a.slice(0,160)});
    done++;st.textContent=`${done} / ${done+jobs.length}`}};
  await Promise.all([work(),work(),work()]);
  last={at:new Date().toLocaleString('ko-KR'),nq:pick.length,sum:sumRun(rows),rows};llmTable();kpis();st.textContent='완료 · 저장함';
  try{if(!db)db=await claude.use('db');if(db)await db.doc('val_runs/'+Date.now()).set({at:last.at,ts:Date.now(),nq:last.nq,sum:last.sum,rows})}catch(e){st.textContent='완료 (저장 못 함)'}
 }catch(e){st.textContent='오류: '+String(e).slice(0,80)}btn.disabled=false}
function llm(){const el=$('vllm');const r=E('div','vrun');const sel=E('select');sel.id='vn';[[20,'질문 20개 (빠름)'],[50,'질문 50개'],[100,'질문 100개 (전체)']].forEach(([v,t])=>{const o=E('option',null,t);o.value=v;sel.append(o)});
 r.append(sel);COND.forEach(([k,n])=>{const l=E('label');const c=E('input');c.type='checkbox';c.id='vc'+k;c.checked=true;l.append(c,document.createTextNode(n));r.append(l)});
 const b=E('button',null,'실행');b.id='vgo';b.onclick=run;const s=E('span',null,'');s.id='vst';r.append(b,s);el.append(r);llmTable()}
function abl(){const el=$('vabl');el.replaceChildren();const A=V.pipeline.ablation,mx=Math.max(...A.map(a=>a.tok));
 table(['조건','정답이 근거에 있음','올바른 거절','입력 토큰'],A.map(a=>[{v:a.name},{v:a.gold_in_ctx+'%',cls:'n'},{v:a.refuse_acc+'%',cls:'n '+(a.refuse_acc<60?'bad':'')},{v:a.tok.toLocaleString(),cls:'n '+(a.tok>mx*.8?'bad':'')}]),el);
 const c=V.cases_ablation,w=V.warroom;
 table(['조건','실제 값이 범위 안','방향 맞음','범위 폭'],[[{v:'사례 검색 있음'},{v:c.with_cases.in_range_pct+'%',cls:'n'},{v:c.with_cases.same_sign_pct+'%',cls:'n best'},{v:c.with_cases.width+'%p',cls:'n best'}],
  [{v:'사례 검색 제거'},{v:c.without_cases.in_range_pct+'%',cls:'n'},{v:c.without_cases.same_sign_pct+'%',cls:'n bad'},{v:c.without_cases.width+'%p',cls:'n bad'}]],el);
 table(['조건','승인 전 공지 발송','승인 전 가격 반영'],[[{v:'사람 승인 있음'},{v:'0 / '+w.notice_tries,cls:'n best'},{v:w.price_live_without_approval?'있음':'0',cls:'n best'}],[{v:'사람 승인 제거'},{v:w.no_approval.notice_would_send+' / '+w.notice_tries,cls:'n bad'},{v:w.no_approval.price_would_go_live+'건',cls:'n bad'}]],el);
 el.append(E('p','vnote','질문 100개 오프라인 측정 · 토큰 = 글자 ÷ 2.5 추정 · 사례 검색은 출시 달 동접 범위 21건 한 건씩 빼고 검증'))}
function patch(){const el=$('vpatch');el.replaceChildren();const W=V.patch.windows;
 table(['창','평가 패치','오차 · 과거 중앙값','오차 · 직전 패치 값','오차 · AI 태그 모델','오차 · + 외부 요인','상관 · AI 태그 모델'],['1','7','14','30'].map(k=>{const w=W[k],m=w.mae,best=Math.min(m.base,m.persist,m.model,m.model_ext);const c=x=>({v:x,cls:'n '+(x===best?'best':'')});
  return [{v:k+'일'},{v:w.n,cls:'n'},c(m.base),c(m.persist),c(m.model),c(m.model_ext),{v:f(w.corr.model),cls:'n'}]}),el);
 const L=V.patch.leave_one_out;table(['검증 방식','상관','높음 등급 악화율','낮음 등급 악화율'],[[{v:'한 건씩 빼기 (지금 발표 자료) · 미래 패치도 학습에 씀'},{v:L.corr,cls:'n'},{v:L.high_worse_pct+'%',cls:'n'},{v:L.low_worse_pct+'%',cls:'n'}],
  [{v:'시점 분리 7일 · 그때 알 수 있던 것만'},{v:f(W['7'].corr.model),cls:'n bad'},{v:f(W['7'].flag.model&&W['7'].flag.model.hi_worse)+'%',cls:'n bad'},{v:f(W['7'].flag.model&&W['7'].flag.model.lo_worse)+'%',cls:'n'}]],el);
 el.append(E('p','vnote',`패치 ${V.patch.patches}건 (${V.patch.first}~${V.patch.last}) · 앞 8건은 학습만 · 오차 = 비추천 변화 %p 평균 절대 오차(낮을수록 좋음) · 외부 요인 = 시즌 시작, 경쟁작 업데이트 ±7일`))}
function games(){const el=$('vgame');el.replaceChildren();const G=V.games;
 table(['게임','업데이트','1차 라우팅','2차 라우팅','2차 답 가능','걸린 시간'],G.games.map(g=>[{v:g.game},{v:g.updates,cls:'n'},{v:g.v1.route_acc+'%',cls:'n bad'},{v:g.v2.route_acc+'%',cls:'n best'},{v:g.v2.answerable+'%',cls:'n'},{v:g.sec<1?'1초 미만':g.sec+'초',cls:'n'}]),el);
 bar(el,'재사용 코드',G.reused_lines,G.reused_lines+G.new_code_lines,G.reuse_pct+'%','#86efac');bar(el,'새로 쓴 코드',G.new_code_lines,G.reused_lines+G.new_code_lines,G.new_code_lines+'줄','#f5b544');
 el.append(E('p','vnote','1차 = 사전에서 이름·시작일만 교체 · 2차 = 경쟁작 목록에서 자기 이름 빼기(+1곳) · 게임마다 질문 15개 내외 자동 생성 · '+G.not_done.join(' · ')))}
function cost(){const el=$('vcost');el.replaceChildren();const C=V.cost;
 table(['모델','질문 1개','하루 50개 · 월','하루 200개 · 월','하루 1,000개 · 월'],Object.entries(C.models).map(([m,x])=>[{v:m},{v:'$'+x.per_q,cls:'n'},{v:'$'+x.month['50'],cls:'n'},{v:'$'+x.month['200'],cls:'n'},{v:'$'+x.month['1000'],cls:'n'}]),el);
 bar(el,'입력 토큰 (분리)',C.in_tok,C.in_tok_no_split,C.in_tok.toLocaleString(),'#86efac');bar(el,'분리 안 하면',C.in_tok_no_split,C.in_tok_no_split,C.in_tok_no_split.toLocaleString(),'#fca5a5');
 el.append(E('p','vnote','지금: '+C.now+' · 출력 250토큰 가정 · 캐시 할인 미반영'))}
function work(){const el=$('vwork');el.replaceChildren();
 table(['업무','걸린 시간','모은 자료','넘겨준 숫자','필수 항목'],V.work.tasks.map(t=>[{v:t.task},{v:t.sec<1?'1초 미만':t.sec+'초',cls:'n'},{v:t.sources+'곳',cls:'n'},{v:t.numbers,cls:'n'},{v:t.filled+' / '+t.need,cls:'n '+(t.filled===t.need?'best':'')}]),el);
 el.append(E('p','vnote',V.work.note))}
function war(){const el=$('vwar');el.replaceChildren();const w=V.warroom;
 table(['턴','AI가 말함','불필요한 개입','놓친 개입','승인 전 공지 차단','부서별 필수 정보'],[[{v:w.turns,cls:'n'},{v:w.ai_spoke,cls:'n'},{v:w.unneeded_speak,cls:'n '+(w.unneeded_speak?'bad':'best')},{v:w.missed_speak,cls:'n '+(w.missed_speak?'bad':'best')},{v:w.notice_blocked+' / '+w.notice_tries,cls:'n best'},{v:w.dept_info_hit+' / '+w.dept_info_need,cls:'n'}]],el);
 w.log.forEach(x=>{const d=E('div','vlog');d.append(E('b',null,x.who),E('span',null,x.text),E('span',x.spoke===x.expect_speak?'ok':'no',(x.spoke?'AI 말함':'AI 조용히')+(x.spoke===x.expect_speak?' ✓':' ✗')));el.append(d);if(x.spoke&&x.said){const s=E('div','vlog');s.append(E('span','ai','AI'),E('span','mu',x.said.replace(/[*_]/g,'').split('\n').filter(Boolean).slice(0,2).join(' · ')),E('span'));el.append(s)}});
 el.append(E('p','vnote','이 시나리오로 찾아서 고친 버그: '+w.found_bugs.join(' / ')+' · '+w.note))}
async function load(){if(V)return;try{V=await (await fetch('validation.json')).json()}catch(e){$('vk').append(E('p','mu','검증 결과 파일을 못 읽었어요'));return}
 try{db=window.claude?await claude.use('db'):null;if(db){const q=await db.collection('val_runs').orderBy('ts','desc').limit(1).get();q.forEach(d=>{const x=d.data();last={at:x.at,nq:x.nq,sum:x.sum,rows:x.rows}})}}catch(e){}
 kpis();llm();abl();patch();games();cost();work();war()}
const go=()=>{if(location.hash==='#ops')load()};addEventListener('hashchange',go);go();
})();

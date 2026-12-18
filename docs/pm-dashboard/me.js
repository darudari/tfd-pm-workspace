/* 개인 화면 (#me): 홈(오피스)에서 옆으로 밀면 나오는 게임 · 스터디 공간.
   메뉴에는 넣지 않는다 (취업용 화면과 섞이지 않게).
   기록은 이 브라우저의 localStorage에만 저장한다. 저장소·서버로 가지 않는다. */
(function () {
  const $ = id => document.getElementById(id);
  const view = $('view-me');
  if (!view) return;

  // ---------- 저장 (이 브라우저에만)
  const KEY = 'me.v1';
  const kst = (off = 0) => new Date(Date.now() + 9 * 3600e3 + off * 864e5).toISOString().slice(0, 10);
  const monday = d => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - (t.getUTCDay() + 6) % 7); return t.toISOString().slice(0, 10); };
  const DEF = {
    tab: 'game',
    games: [{ id: 'g1', name: '퍼스트 디센던트' }],
    chores: [
      { id: 'c1', game: 'g1', text: '일일 미션', every: 'day', done: '' },
      { id: 'c2', game: 'g1', text: '주간 보이드 요격전', every: 'week', done: '' }
    ],
    play: {},          // { 날짜: { 게임id: 분 } }
    gmemo: '',
    study: {},         // { 날짜: 분 }
    goal: 600,         // 주간 공부 목표(분)
    todos: [],         // { id, text, done }
    focus: 25,
    timer: null        // { end, left, len } 진행 중인 집중 타이머
  };
  let S;
  try { S = Object.assign(structuredClone(DEF), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { S = structuredClone(DEF); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hm = m => { m = Math.round(m); const h = Math.floor(m / 60); return h ? `${h}시간${m % 60 ? ' ' + (m % 60) + '분' : ''}` : `${m}분`; };
  const today = () => kst();
  const period = c => c.every === 'week' ? monday(today()) : today();
  const isDone = c => c.done === period(c);

  // ---------- 틀
  view.innerHTML = `
  <div class="mew">
   <header class="mehd">
    <a class="meback" href="#office" aria-label="업무 화면으로">‹ 업무</a>
    <div class="metabs" role="tablist" aria-label="개인 화면">
     <button role="tab" data-t="game">🎮 게임</button><button role="tab" data-t="study">📚 스터디</button>
    </div>
    <span class="medate" id="medate"></span>
   </header>
   <div class="mebody">
    <div class="mepane" data-p="game">
     <section class="mecard mechore"><div class="mech"><h3>오늘 할 일</h3><small id="mechn"></small></div><ul id="mechl"></ul>
      <form class="meadd" id="mechf"><select id="mechg" aria-label="게임"></select><input id="mecht" placeholder="숙제 추가 (예: 일일 미션)" maxlength="60"><select id="meche" aria-label="주기"><option value="day">매일</option><option value="week">매주</option></select><button>추가</button></form></section>
     <section class="mecard meplay"><div class="mech"><h3>플레이 시간</h3><small>이번 주</small></div><div id="meplay"></div>
      <div class="mebars" id="mepbar" aria-label="최근 7일 플레이 시간"></div></section>
     <section class="mecard megames"><div class="mech"><h3>내 게임</h3></div><ul id="megl"></ul>
      <form class="meadd" id="megf"><input id="megt" placeholder="게임 추가" maxlength="40"><button>추가</button></form></section>
     <section class="mecard mememo"><div class="mech"><h3>메모</h3><small>빌드 · 파밍 목록 · 할 것</small></div><textarea id="megm" rows="7" placeholder="예: 비에사 빌드 바꿔 보기"></textarea></section>
    </div>
    <div class="mepane" data-p="study">
     <section class="mecard metimer"><div class="mech"><h3>집중 타이머</h3><small id="mefl"></small></div>
      <div class="meclock" id="meclock">25:00</div>
      <div class="mebtns"><button data-m="25">25분</button><button data-m="50">50분</button><button class="go" id="mego">시작</button><button id="mestop">멈춤</button></div>
      <p class="mehint">끝나면 오늘 공부 시간에 자동으로 더해져요</p></section>
     <section class="mecard mestat"><div class="mech"><h3>공부 시간</h3></div>
      <div class="mekpi" id="mekpi"></div>
      <div class="megoal"><div class="mebar"><i id="megb"></i></div><label>주간 목표 <input type="number" id="megoal" min="0" step="30"> 분</label></div>
      <div class="memanual"><span>직접 더하기</span><button data-a="30">+30분</button><button data-a="60">+1시간</button><button data-a="-30">-30분</button></div></section>
     <section class="mecard megrass"><div class="mech"><h3>공부 기록</h3><small>최근 16주</small></div><div class="megr" id="megr"></div></section>
     <section class="mecard metodo"><div class="mech"><h3>공부 할 일</h3><small id="metdn"></small></div><ul id="metdl"></ul>
      <form class="meadd" id="metdf"><input id="metdt" placeholder="할 일 추가 (예: SQL 3강)" maxlength="80"><button>추가</button></form></section>
    </div>
   </div>
   <footer class="mefoot"><span>기록은 이 브라우저에만 저장돼요</span><button id="meexp">백업 받기</button><label class="meimp">불러오기<input type="file" id="meimp" accept="application/json" hidden></label></footer>
  </div>`;

  // ---------- 탭
  const setTab = t => {
    S.tab = t; save();
    view.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
    view.querySelectorAll('[data-p]').forEach(p => p.hidden = p.dataset.p !== t);
  };
  view.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.t)));

  // ---------- 게임
  const gname = id => S.games.find(g => g.id === id)?.name || '';
  function drawGame() {
    $('medate').textContent = today().slice(5).replace('-', '/') + ' · ' + '일월화수목금토'[new Date(today() + 'T00:00:00Z').getUTCDay()] + '요일';
    const ch = S.chores.filter(c => S.games.some(g => g.id === c.game));
    $('mechn').textContent = `${ch.filter(isDone).length}/${ch.length} 완료`;
    $('mechl').innerHTML = ch.length ? ch.map(c => `<li class="${isDone(c) ? 'ok' : ''}"><label><input type="checkbox" data-c="${c.id}" ${isDone(c) ? 'checked' : ''}><span>${esc(c.text)}</span></label><em>${esc(gname(c.game))} · ${c.every === 'week' ? '매주' : '매일'}</em><button class="mex" data-cx="${c.id}" aria-label="삭제">×</button></li>`).join('') : '<li class="meempty">아래에서 숙제를 추가해요</li>';
    $('mechg').innerHTML = S.games.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
    $('megl').innerHTML = S.games.map(g => `<li><b>${esc(g.name)}</b><button class="mex" data-gx="${g.id}" aria-label="삭제">×</button></li>`).join('') || '<li class="meempty">게임을 추가해요</li>';
    const wk = monday(today()), days = Object.keys(S.play).filter(d => d >= wk);
    const sum = id => days.reduce((s, d) => s + (S.play[d][id] || 0), 0);
    $('meplay').innerHTML = S.games.map(g => `<div class="mepr"><b>${esc(g.name)}</b><span>${hm(sum(g.id))}</span><button data-p="${g.id}" data-v="30">+30분</button><button data-p="${g.id}" data-v="60">+1시간</button><button data-p="${g.id}" data-v="-30">-30</button></div>`).join('') || '<p class="meempty">게임을 먼저 추가해요</p>';
    const last7 = [...Array(7)].map((_, i) => kst(i - 6)), tot = d => Object.values(S.play[d] || {}).reduce((a, b) => a + b, 0);
    const mx = Math.max(60, ...last7.map(tot));
    $('mepbar').innerHTML = last7.map(d => `<div title="${d} ${hm(tot(d))}"><i style="height:${tot(d) / mx * 100}%"></i><small>${'일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()]}</small></div>`).join('');
    if (document.activeElement !== $('megm')) $('megm').value = S.gmemo;
  }
  view.addEventListener('change', e => {
    const c = e.target.dataset.c; if (!c) return;
    const x = S.chores.find(k => k.id === c); x.done = e.target.checked ? period(x) : ''; save(); drawGame();
  });
  view.addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    const d = t.dataset;
    if (d.cx) { S.chores = S.chores.filter(c => c.id !== d.cx); save(); drawGame(); }
    else if (d.gx) { if (!confirmRemove()) return; S.games = S.games.filter(g => g.id !== d.gx); S.chores = S.chores.filter(c => c.game !== d.gx); save(); drawGame(); }
    else if (d.p && d.v) { const day = S.play[today()] ||= {}; day[d.p] = Math.max(0, (day[d.p] || 0) + +d.v); save(); drawGame(); }
    else if (d.a) { addStudy(+d.a); }
    else if (d.m) { if (!S.timer) { S.focus = +d.m; save(); drawClock(); } }
    else if (d.tx) { S.todos = S.todos.filter(x => x.id !== d.tx); save(); drawStudy(); }
  });
  // 실수로 게임을 지우지 않게: 같은 버튼을 2초 안에 두 번 눌러야 지운다
  let armed = 0;
  function confirmRemove() { const now = Date.now(); if (now - armed < 2000) { armed = 0; return true; } armed = now; toast('한 번 더 누르면 지워요'); return false; }
  $('mechf').addEventListener('submit', e => { e.preventDefault(); const t = $('mecht').value.trim(); if (!t || !S.games.length) return; S.chores.push({ id: uid(), game: $('mechg').value, text: t, every: $('meche').value, done: '' }); $('mecht').value = ''; save(); drawGame(); });
  $('megf').addEventListener('submit', e => { e.preventDefault(); const t = $('megt').value.trim(); if (!t) return; S.games.push({ id: uid(), name: t }); $('megt').value = ''; save(); drawGame(); });
  $('megm').addEventListener('input', e => { S.gmemo = e.target.value; save(); });

  // ---------- 스터디
  function addStudy(m) { const d = today(); S.study[d] = Math.max(0, (S.study[d] || 0) + m); save(); drawStudy(); }
  function drawStudy() {
    const t = today(), wk = monday(t);
    const week = Object.entries(S.study).filter(([d]) => d >= wk).reduce((s, [, m]) => s + m, 0);
    let streak = 0; for (let i = (S.study[t] ? 0 : 1); S.study[kst(-i)] > 0; i++) streak++;
    $('mekpi').innerHTML = [['오늘', hm(S.study[t] || 0)], ['이번 주', hm(week)], ['연속', `${streak}일`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('');
    $('megb').style.width = Math.min(100, S.goal ? week / S.goal * 100 : 0) + '%';
    if (document.activeElement !== $('megoal')) $('megoal').value = S.goal;
    // 잔디: 16주 × 7일, 월요일 시작
    const start = new Date(monday(t) + 'T00:00:00Z'); start.setUTCDate(start.getUTCDate() - 15 * 7);
    const cells = [];
    for (let i = 0; i < 16 * 7; i++) {
      const d = new Date(start.getTime() + i * 864e5).toISOString().slice(0, 10), m = S.study[d] || 0;
      const lv = d > t ? 'f' : m === 0 ? 0 : m < 60 ? 1 : m < 120 ? 2 : m < 240 ? 3 : 4;
      cells.push(`<i class="l${lv}" title="${d} ${hm(m)}"></i>`);
    }
    $('megr').innerHTML = cells.join('');
    $('metdn').textContent = `${S.todos.filter(x => x.done).length}/${S.todos.length}`;
    $('metdl').innerHTML = S.todos.map(x => `<li class="${x.done ? 'ok' : ''}"><label><input type="checkbox" data-td="${x.id}" ${x.done ? 'checked' : ''}><span>${esc(x.text)}</span></label><button class="mex" data-tx="${x.id}" aria-label="삭제">×</button></li>`).join('') || '<li class="meempty">공부할 것을 적어 둬요</li>';
  }
  $('megoal').addEventListener('change', e => { S.goal = Math.max(0, +e.target.value || 0); save(); drawStudy(); });
  $('metdf').addEventListener('submit', e => { e.preventDefault(); const t = $('metdt').value.trim(); if (!t) return; S.todos.push({ id: uid(), text: t, done: false }); $('metdt').value = ''; save(); drawStudy(); });
  view.addEventListener('change', e => { const id = e.target.dataset.td; if (!id) return; S.todos.find(x => x.id === id).done = e.target.checked; save(); drawStudy(); });

  // 집중 타이머: 끝나는 시각을 저장해서 새로고침해도 이어진다
  let tick = null;
  const left = () => S.timer ? (S.timer.end ? Math.max(0, (S.timer.end - Date.now()) / 1000) : S.timer.left) : S.focus * 60;
  function drawClock() {
    const s = Math.ceil(left());
    $('meclock').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    $('mego').textContent = S.timer?.end ? '진행 중' : S.timer ? '이어서' : '시작';
    $('mefl').textContent = S.timer ? `${S.timer.len}분 집중` : '';
    view.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', +b.dataset.m === (S.timer?.len || S.focus)));
    if (S.timer?.end && s <= 0) finish();
  }
  function finish() {
    const len = S.timer.len; S.timer = null; clearInterval(tick); tick = null; save();
    addStudy(len); drawClock(); toast(`${len}분 집중 끝! 오늘 공부 시간에 더했어요`);
  }
  function run() { if (!tick) tick = setInterval(drawClock, 500); }
  $('mego').addEventListener('click', () => {
    if (S.timer?.end) return;
    S.timer = S.timer ? { len: S.timer.len, end: Date.now() + S.timer.left * 1000 } : { len: S.focus, end: Date.now() + S.focus * 60e3 };
    save(); run(); drawClock();
  });
  $('mestop').addEventListener('click', () => {
    if (!S.timer) return;
    if (S.timer.end) { S.timer = { len: S.timer.len, left: left() }; }
    else { // 멈춘 상태에서 한 번 더: 지금까지 한 만큼만 기록하고 초기화
      const done = Math.floor((S.timer.len * 60 - S.timer.left) / 60); S.timer = null; if (done > 0) addStudy(done);
    }
    clearInterval(tick); tick = null; save(); drawClock();
  });
  if (S.timer?.end) run();

  // ---------- 백업
  $('meexp').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }));
    a.download = `my-space-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('meimp').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (typeof j !== 'object' || !Array.isArray(j.games)) throw 0; S = Object.assign(structuredClone(DEF), j); save(); drawAll(); toast('불러왔어요'); }
    catch { toast('백업 파일이 아니에요'); }
    e.target.value = '';
  });

  let tt;
  function toast(msg) {
    let el = $('metoast'); if (!el) { el = document.createElement('div'); el.id = 'metoast'; el.className = 'metoast'; el.setAttribute('role', 'status'); view.append(el); }
    el.textContent = msg; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), 2200);
  }
  function drawAll() { setTab(S.tab); drawGame(); drawStudy(); drawClock(); }

  // ---------- 화면 전환: 다른 라우터(오피스 30ms)보다 늦게 돌아 다른 화면을 숨김
  let from = '';
  const route = () => {
    const on = location.hash === '#me';
    view.hidden = !on;
    document.body.classList.toggle('me-on', on);
    if (!on) return;
    document.querySelectorAll('main > section').forEach(s => { if (s !== view) s.hidden = true; });
    document.querySelector('.app')?.classList.add('nochat');
    const back = $('ofback'); if (back) back.hidden = true;
    view.classList.remove('slin'); void view.offsetWidth; view.classList.add('slin');
    drawAll(); window.scrollTo(0, 0);
  };
  addEventListener('hashchange', () => setTimeout(route, 45));
  setTimeout(route, 45);

  // 홈 ↔ 개인 화면: 손가락으로 밀기 · 트랙패드 가로 스크롤 · 방향키 · 오른쪽 끝 화살표
  const go = dir => {
    const h = location.hash;
    if (h === '#office' && dir === 'next') location.hash = '#me';
    else if (h === '#me' && dir === 'prev') location.hash = '#office';
  };
  const typing = el => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  let tx = 0, ty = 0, tOk = false;
  addEventListener('touchstart', e => { const t = e.touches[0]; tx = t.clientX; ty = t.clientY; tOk = e.touches.length === 1 && !typing(e.target); }, { passive: true });
  addEventListener('touchend', e => {
    if (!tOk) return; const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 'next' : 'prev');
  }, { passive: true });
  let wx = 0, wt = 0, wLock = 0;
  addEventListener('wheel', e => {
    if (location.hash !== '#office' && location.hash !== '#me') return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5) return;
    if (e.target.closest && e.target.closest('.scroll,textarea,.megr')) return;
    const now = Date.now(); if (now < wLock) return;
    if (now - wt > 250) wx = 0; wt = now; wx += e.deltaX;
    if (Math.abs(wx) > 160) { go(wx > 0 ? 'next' : 'prev'); wx = 0; wLock = now + 900; }
  }, { passive: true });
  addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || typing(document.activeElement)) return;
    if (e.key === 'ArrowRight') go('next'); else if (e.key === 'ArrowLeft') go('prev');
  });
  // 오피스 오른쪽 끝의 작은 화살표 (눈에 띄지 않게)
  const edge = document.createElement('a');
  edge.href = '#me'; edge.className = 'meedge'; edge.setAttribute('aria-label', '개인 화면'); edge.textContent = '›';
  document.body.append(edge);
  // 시간이 지나 날짜가 바뀌면 숙제를 다시 그린다
  setInterval(() => { if (!view.hidden) { drawGame(); drawStudy(); } }, 60e3);
})();

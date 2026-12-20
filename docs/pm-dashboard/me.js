/* 개인 화면 (#me): 홈(오피스)에서 옆으로 밀면 나오는 Steam 게임 분석.
   메뉴에는 넣지 않는다 (취업용 화면과 섞이지 않게).
   데이터는 저장소가 3시간마다 모으는 steam_games.json (공개 Steam·YouTube 수치, 개인 기록 없음)
   → 어느 기기에서 열어도 같은 화면이다. */
(function () {
  const $ = id => document.getElementById(id);
  const view = $('view-me');
  if (!view) return;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const n0 = v => v == null ? '–' : Math.round(v).toLocaleString('ko-KR');
  const kn = v => v == null ? '–' : v >= 1e8 ? (v / 1e8).toFixed(1) + '억' : v >= 1e4 ? (v / 1e4).toFixed(v >= 1e5 ? 0 : 1) + '만' : n0(v);
  const pct = (v, d = 1) => v == null ? '–' : (v > 0 ? '+' : '') + v.toFixed(d) + '%';
  const TIER = { kr: '한국 회사', top: '동접100', new: '신작100' };
  const ST = { active: '추적 중', watch: '관찰', dropped: '이탈' };
  const UI = Object.assign({ tab: 'office', f: 'all', g: '', q: '', sort: 'ccu', sel: '', grp: '' }, (() => { try { return JSON.parse(localStorage.getItem('me.ui') || '{}'); } catch { return {}; } })());
  const keep = () => { try { localStorage.setItem('me.ui', JSON.stringify(UI)); } catch {} };
  let DATA = null;

  view.innerHTML = `
  <div class="mew">
   <header class="mehd">
    <a class="meback" href="#office" aria-label="업무 화면으로">‹ 업무</a>
    <span class="melogo"><i aria-hidden="true"></i>Workspace</span>
    <div class="metabs" role="tablist" aria-label="Steam 게임 분석 보기">
     <button role="tab" data-t="office"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x='3' y='7' width='18' height='13' rx='2.5'/><path d='M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2'/><path d='M3 12h18'/></svg>오피스</button><button role="tab" data-t="study"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d='M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z'/><path d='M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5'/><path d='M9 8h7'/></svg>일정 관리</button><button role="tab" data-t="list"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d='M7 9h4'/><path d='M9 7v4'/><circle cx='15.5' cy='9.5' r='1'/><circle cx='17.5' cy='11.5' r='1'/><path d='M7.5 5h9a5 5 0 0 1 4.9 6l-.9 4.4a2.5 2.5 0 0 1-4.3 1.2L14 14.5h-4l-2.2 2.1a2.5 2.5 0 0 1-4.3-1.2L2.6 11A5 5 0 0 1 7.5 5z'/></svg>게임</button><button role="tab" data-t="genre"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d='M4 20V10'/><path d='M9.5 20V4'/><path d='M15 20v-7'/><path d='M20.5 20V8'/></svg>장르 비교</button><button role="tab" data-t="rank"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x='4' y='3' width='16' height='18' rx='2.5'/><path d='M8 8h8'/><path d='M8 12h8'/><path d='M8 16h5'/></svg>순위 변동</button>
    </div>
    <span class="medate" id="medate"></span>
    <button type="button" class="meicon" id="mebell" title="오늘 순위 변동" aria-label="오늘 순위 변동 보기"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg><em id="mebelln"></em></button>
    <span class="meicon meavatar" role="img" aria-label="프로필: 로봇 아바타"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="3.5" y="6" width="17" height="13" rx="5" fill="#2f6dff"/><rect x="5.5" y="8.3" width="13" height="8.4" rx="3.4" fill="#061125"/><path d="M8.3 13.4a1.5 1.5 0 0 1 3 0M12.7 13.4a1.5 1.5 0 0 1 3 0" fill="none" stroke="#00F5FF" stroke-width="1.3" stroke-linecap="round"/></svg></span>
   </header>
   <div class="mecounts" id="mecounts"></div>
   <div class="mebody">
    <div class="mepane meoffice" data-p="office" aria-label="오피스"></div>
    <div class="mepane mestudy" data-p="study" id="mestudy" aria-label="일정 관리"><p class="meempty">일정 관리 정보를 불러오는 중…</p></div>
    <div class="mepane" data-p="list">
     <div class="mefilt">
      <div class="mechips" id="mechips"></div>
      <select id="megsel" aria-label="장르"></select>
      <select id="mesort" aria-label="정렬">
       <option value="ccu">동접 많은 순</option><option value="wow">전주 대비 상승</option><option value="rank">동접 순위</option>
       <option value="pos">리뷰 긍정률</option><option value="depth">업적 깊이</option><option value="yt">유튜브 조회</option><option value="new">최근 출시</option>
      </select>
      <input id="meq" type="search" placeholder="게임·회사 찾기" aria-label="게임·회사 찾기">
     </div>
     <div class="mefnow" id="mefnow"></div>
     <div class="megrid">
      <section class="mecard melist"><div class="mehead"><span>게임</span><span>동접 · 7일</span><span>전주 대비</span><span>리뷰</span><span>업적 깊이</span></div><ul id="melist"></ul></section>
      <section class="mecard medetail" id="medetail"></section>
     </div>
    </div>
    <div class="mepane" data-p="genre">
     <div class="megrid g2">
      <section class="mecard"><div class="mech"><h3>장르 묶음</h3><small>Steam 장르로 자동 분류 · 동접 7일 평균 합 순</small></div><div class="scroll"><table class="metbl" id="megtbl"></table></div></section>
      <section class="mecard"><div class="mech"><h3 id="megtitle">묶음 안 비교</h3><small><i class="mek kr"></i>한국 게임 <i class="mek"></i>그 외</small></div><div id="megbars"></div></section>
     </div>
    </div>
    <div class="mepane" data-p="rank">
     <div class="megrid g2">
      <section class="mecard"><div class="mech"><h3>추적 규칙</h3><small>순위표가 매일 바뀌어도 이 규칙으로 정리</small></div><div id="merules"></div></section>
      <section class="mecard"><div class="mech"><h3>최근 변동</h3><small id="meevn"></small></div><div class="mechips sm" id="meevf"></div><ul class="meev" id="meev"></ul></section>
     </div>
    </div>
   </div>
   <footer class="mefoot" id="mefoot"></footer>
  </div>`;

  // 일정 관리 탭 (mestudy.js · mestudy.css): Workspace 안에서만 불러온다
  { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'mestudy.css'; document.head.append(l);
    const sc = document.createElement('script'); sc.src = 'mestudy.js'; document.head.append(sc); }

  // ---------- 데이터
  async function load() {
    try {
      const r = await fetch('steam_games.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw 0;
      DATA = await r.json();
    } catch { DATA = { games: [], groups: [], events: [], counts: {}, rules: {}, sources: {} }; }
    drawAll();
  }
  const live = () => DATA.games.filter(g => g.status !== 'dropped');
  const byId = id => DATA.games.find(g => g.appid === id);

  // ---------- 탭
  const setTab = t => {
    UI.tab = t; keep();
    view.querySelectorAll('[data-t]').forEach(b => b.setAttribute('aria-selected', b.dataset.t === t));
    view.querySelectorAll('[data-p]').forEach(p => p.hidden = p.dataset.p !== t);
    const mc = $('mecounts'); if (mc) mc.hidden = t === 'office' || t === 'study'; const mf = $('mefoot'); if (mf) mf.hidden = t === 'study';  // 일정 관리 탭: Steam 출처 줄 숨김  // 오피스(홈): 게임 수 카드 숨김
    view.classList.toggle('me-office', t === 'office');
    view.classList.toggle('me-study', t === 'study');             // 일정 관리: 오피스와 같은 라벤더 글래스 (mestudy.css)           // 밝은 3D 공간 (meoffice.js)
    window.dispatchEvent(new CustomEvent('me:tab', { detail: t }));
  };
  $('mebell').addEventListener('click', () => setTab('rank'));
  // 오피스의 '상세 확인' → 해당 탭(필요하면 게임 선택·필터)으로
  window.addEventListener('me:open', e => {
    const o = e.detail || {}; if (o.sel) UI.sel = o.sel; if (o.f) { UI.f = o.f; UI.g = ''; UI.q = ''; }
    keep(); setTab(o.tab || 'list'); if (DATA) { drawHead(); drawList(); }
  });
  view.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => setTab(b.dataset.t)));

  function drawHead() {
    const c = DATA.counts || {};
    $('medate').textContent = DATA.built ? `갱신 ${DATA.built.slice(5).replace('-', '/')}` : '';
    const nEv = (DATA.events || []).filter(e => e.date === DATA.today).length; $('mebelln').textContent = nEv ? String(Math.min(nEv, 99)) : '';
    $('mecounts').innerHTML = [['한국 회사 게임', c.kr, 'kr'], ['한국 신작·출시 예정', c.kr_new, 'kr_new'], ['동접 100위', c.top, 'top'], ['인기 신작 100', c.new, 'new'], ['관찰 (빠진 뒤 14일)', c.watch, 'watch']]
      .map(([k, v, f]) => `<button class="mecnt ${UI.f === f ? 'on' : ''}" data-f="${f}"><small>${k}</small><b>${v ?? 0}</b></button>`).join('');
    const s = DATA.sources || {};
    $('mefoot').innerHTML = `<span>출처: ${esc(Object.values(s).join(' · '))}</span>`;
  }

  // ---------- 게임 목록
  function filtered() {
    const q = UI.q.trim().toLowerCase();
    let L = live();
    if (UI.f === 'watch') L = L.filter(g => g.status === 'watch');
    else if (UI.f === 'kr_new') L = L.filter(g => g.kr_new);
    else if (UI.f !== 'all') L = L.filter(g => g.tiers.includes(UI.f));
    if (UI.g) L = L.filter(g => g.group === UI.g);
    if (q) L = L.filter(g => (g.name + ' ' + g.name_en + ' ' + g.dev + ' ' + g.pub + ' ' + g.kr_why).toLowerCase().includes(q));
    const key = {
      ccu: g => -(g.avg7 ?? g.ccu_now ?? -1), wow: g => -(g.wow ?? -1e9), rank: g => g.top_rank ?? 999,
      pos: g => -(g.reviews.pos ?? -1), depth: g => -(g.ach?.depth ?? -1), yt: g => -(g.yt?.views ?? -1), new: g => -(Date.parse(g.release) || 0)
    }[UI.sort];
    // 한국 신작은 출시 예정 → 최근 출시 순 (동접이 아직 없을 수 있어서)
    if (UI.f === 'kr_new') return L.sort((a, b) => (b.soon - a.soon) || (Date.parse(b.release) || 0) - (Date.parse(a.release) || 0));
    return L.sort((a, b) => key(a) - key(b));
  }
  function spark(series, w = 84, h = 22) {
    const v = series.map(x => x[1]); if (v.length < 2) return '<svg class="mesp" width="' + w + '" height="' + h + '"></svg>';
    const mx = Math.max(...v), mn = Math.min(...v), sx = w / (v.length - 1), sy = mx === mn ? 0 : (h - 4) / (mx - mn);
    const d = v.map((p, i) => `${i ? 'L' : 'M'}${(i * sx).toFixed(1)},${(h - 2 - (p - mn) * sy).toFixed(1)}`).join('');
    return `<svg class="mesp" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}"/></svg>`;
  }
  const badges = g => g.tiers.map(t => `<i class="meb ${t}">${TIER[t]}${t === 'top' && g.top_rank ? ' ' + g.top_rank + '위' : t === 'new' && g.new_rank ? ' ' + g.new_rank + '위' : ''}</i>`).join('') + (g.soon ? `<i class="meb soon">출시 예정 ${esc(g.release_text || '')}</i>` : g.kr_new && g.release ? `<i class="meb fresh">출시 ${Math.max(0, Math.round((Date.now() - Date.parse(g.release)) / 864e5))}일</i>` : '') + (g.status === 'watch' ? '<i class="meb watch">관찰</i>' : '');
  const wowCls = v => v == null ? '' : v > 5 ? 'up' : v < -5 ? 'dn' : '';
  const filterText = () => [UI.f !== 'all' && ({ kr: '한국 회사', kr_new: '한국 신작·예정', top: '동접100', new: '신작100', watch: '관찰' })[UI.f], UI.g && `장르 '${UI.g}'`, UI.q.trim() && `검색 '${UI.q.trim()}'`].filter(Boolean).join(' + ');
  function drawList() {
    const chips = [['all', '전체'], ['kr', '한국 회사'], ['kr_new', '한국 신작·예정'], ['top', '동접100'], ['new', '신작100'], ['watch', '관찰']];
    $('mechips').innerHTML = chips.map(([k, t]) => `<button class="mechip ${UI.f === k ? 'on' : ''}" data-f="${k}">${t}</button>`).join('');
    const groups = [...new Set(live().map(g => g.group))].sort();
    $('megsel').innerHTML = '<option value="">모든 장르</option>' + groups.map(g => `<option ${UI.g === g ? 'selected' : ''}>${esc(g)}</option>`).join('');
    $('mesort').value = UI.sort; if (document.activeElement !== $('meq')) $('meq').value = UI.q;
    const L = filtered();
    if (!UI.sel || !L.some(g => g.appid === UI.sel)) UI.sel = L[0]?.appid || '';
    $('melist').innerHTML = L.length ? L.map(g => `
      <li class="${g.appid === UI.sel ? 'on' : ''}" data-id="${g.appid}" tabindex="0" role="button" aria-label="${esc(g.name)} 자세히">
       <div class="men"><b>${esc(g.name)}</b><span>${badges(g)}${g.kr_why ? `<em class="meco">${esc(g.kr_why)}</em>` : ''}<em>${esc(g.group)}</em></span></div>
       <div class="mec"><b>${g.soon ? '출시 전' : kn(g.ccu_now)}</b>${spark(g.series.slice(-56))}</div>
       <div class="mew2 ${wowCls(g.wow)}">${pct(g.wow)}</div>
       <div class="mer">${g.reviews.pos == null ? '–' : g.reviews.pos.toFixed(0) + '%'}</div>
       <div class="med">${g.ach?.depth == null ? '–' : Math.round(g.ach.depth * 100)}</div>
      </li>`).join('') : `<li class="meempty">${DATA.games.length ? `${esc(filterText())} 조건에 맞는 게임이 없어요 <button class="mereset" data-reset>필터 지우기</button>` : '첫 수집 전이에요. 3시간마다 자동으로 모입니다.'}</li>`;
    $('mefnow').innerHTML = L.length && (UI.g || UI.q) ? `${esc(filterText())} · ${L.length}개 <button class="mereset" data-reset>필터 지우기</button>` : '';
    drawDetail();
  }
  view.addEventListener('click', e => {
    if (e.target.closest('[data-reset]')) { UI.g = ''; UI.q = ''; UI.f = 'all'; keep(); drawHead(); drawList(); return; }
    const f = e.target.closest('[data-f]'); if (f && f.closest('#mechips,#mecounts')) {
      const card = f.closest('#mecounts');
      UI.f = card && UI.f === f.dataset.f ? 'all' : f.dataset.f;
      if (card) { UI.g = ''; UI.q = ''; }
      keep(); setTab('list'); drawHead(); drawList(); return;
    }
    const li = e.target.closest('#melist li[data-id]'); if (li) { UI.sel = li.dataset.id; keep(); drawList(); if (innerWidth < 900) $('medetail').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const gr = e.target.closest('[data-grp]'); if (gr) { UI.grp = gr.dataset.grp; keep(); drawGenre(); return; }
    const go = e.target.closest('[data-go]'); if (go) { UI.sel = go.dataset.go; UI.f = 'all'; UI.g = ''; UI.q = ''; keep(); setTab('list'); drawHead(); drawList(); window.scrollTo(0, 0); return; }
    const ef = e.target.closest('[data-ef]'); if (ef) { UI.ef = ef.dataset.ef; drawRank(); }
  });
  view.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('#melist li[data-id]')) e.target.click(); });
  $('megsel').addEventListener('change', e => { UI.g = e.target.value; keep(); drawList(); });
  $('mesort').addEventListener('change', e => { UI.sort = e.target.value; keep(); drawList(); });
  $('meq').addEventListener('input', e => { UI.q = e.target.value; keep(); drawList(); });

  // ---------- 상세
  function tile(k, v, sub = '', cls = '') { return `<div class="met ${cls}"><small>${k}</small><b>${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`; }
  function drawDetail() {
    const g = byId(UI.sel), el = $('medetail');
    if (!g) { el.innerHTML = '<p class="meempty">게임을 고르면 KPI · 동접 · 업적 · 유튜브 반응이 나와요</p>'; return; }
    const rk = g.top_rank ? `${g.top_rank}위` : '100위 밖';
    const rkSub = g.top_rank && g.last_week_rank ? (g.last_week_rank > g.top_rank ? `▲ ${g.last_week_rank - g.top_rank} (지난주 ${g.last_week_rank}위)` : g.last_week_rank < g.top_rank ? `▼ ${g.top_rank - g.last_week_rank} (지난주 ${g.last_week_rank}위)` : '지난주와 같음') : '';
    const sell = ['KR', 'US'].filter(c => g.sellers?.[c]).map(c => `${c} ${g.sellers[c]}위`).join(' · ') || '100위 밖';
    const p = g.price || {};
    const price = g.free ? '무료' : p.final ? `₩${n0(p.final)}` : '–';
    const peers = live().filter(x => x.group === g.group);
    const rankIn = (f, hi = true) => { const v = peers.filter(x => f(x) != null).sort((a, b) => hi ? f(b) - f(a) : f(a) - f(b)); const i = v.indexOf(g); return i < 0 ? '–' : `${i + 1}/${v.length}`; };
    const a = g.ach, y = g.yt;
    el.innerHTML = `
     <div class="medh"><div><h3>${esc(g.name)}</h3><p>${esc(g.name_en !== g.name ? g.name_en + ' · ' : '')}${esc(g.dev)}${g.pub && g.pub !== g.dev ? ' / ' + esc(g.pub) : ''}${g.release ? ' · 출시 ' + g.release : ''}</p>
      <span>${badges(g)}<em>${esc(g.genres.join(' · '))}</em>${g.kr_why ? `<em>한국: ${esc(g.kr_why)}</em>` : ''}</span></div>
      <a class="mest" href="https://store.steampowered.com/app/${encodeURIComponent(g.appid)}/" target="_blank" rel="noopener">Steam ↗</a></div>
     <h4>사업 KPI</h4>
     <div class="metiles">
      ${tile('지금 동접', n0(g.ccu_now), g.ccu_at ? g.ccu_at.slice(5) + ' 기준' : '')}
      ${tile('24시간 최고', n0(g.peak24))}
      ${tile('7일 평균', n0(g.avg7), g.wow == null ? '전주 데이터 쌓는 중' : `전주 대비 ${pct(g.wow)}`, wowCls(g.wow))}
      ${tile('동접 순위', rk, rkSub)}
      ${tile('주간 판매 순위', sell, '매출 기준 · 금액 비공개')}
      ${tile('가격', price, p.discount ? `${p.discount}% 할인 중 (정가 ₩${n0(p.initial)})` : '')}
      ${tile('리뷰 긍정', g.reviews.pos == null ? '–' : g.reviews.pos + '%', `${n0(g.reviews.total)}개${g.reviews.week != null ? ` · 7일 +${n0(g.reviews.week)}` : ''}`)}
      ${tile('추정 주간 판매', g.est ? `${kn(g.est.units[0])}~${kn(g.est.units[1])}장` : g.free ? '무료 게임' : '–', g.est ? `추정 순매출 ₩${kn(g.est.krw[0])}~${kn(g.est.krw[1])}` : '', 'est')}
     </div>
     <h4>동접 추이 <small>3시간마다 · 최근 30일</small></h4>
     <div class="mechart" id="meccu"></div>
     <h4>업적 달성 <small>Steam 전체 유저 기준</small></h4>
     ${a ? `<div class="metiles t3">
       ${tile('시작 비율', a.easiest.toFixed(1) + '%', '가장 쉬운 업적')}
       ${tile('업적 깊이', Math.round((a.depth || 0) * 100), `중앙값 ${a.median}% ÷ 시작 비율${a.median_wow != null ? ` · 7일 ${a.median_wow > 0 ? '+' : ''}${a.median_wow}%p` : ''}`)}
       ${tile('가장 많이 멈추는 곳', `${a.drop_at}→${a.drop_at + 1}번째`, `${a.drop}%p 떨어짐${a.stuck?.length === 2 ? ' · ' + esc(a.stuck[0].name) + ' → ' + esc(a.stuck[1].name) : ''}`)}
      </div><div class="mechart" id="meach"></div>` : '<p class="meempty">Steam 업적이 없거나 아직 수집 전이에요</p>'}
     <h4>유튜브 반응 <small>${y ? `최근 7일 업로드 · 조회수 상위 ${y.videos}개 · ${y.date}` : ''}</small></h4>
     ${y ? `<div class="metiles t3">
       ${tile('조회수 합', kn(y.views))}
       ${tile('좋아요율', y.views ? (y.likes / y.views * 100).toFixed(1) + '%' : '–')}
       ${tile('댓글 / 만 회', y.views ? (y.comments / y.views * 1e4).toFixed(0) : '–')}
      </div>
      <ul class="meyt">${y.top.map(v => `<li><a href="https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}" target="_blank" rel="noopener">${esc(v.title)}</a><em>${esc(v.channel)} · ${kn(v.views)}회</em></li>`).join('')}</ul>`
       : '<p class="meempty">한국 게임은 매일, 나머지는 돌아가며 하루 25개까지 봐요</p>'}
     <h4>장르 안 위치 <small>${esc(g.group)} ${peers.length}개 중</small></h4>
     <div class="metiles t3">
      ${tile('동접 7일 평균', rankIn(x => x.avg7 ?? x.ccu_now))}
      ${tile('리뷰 긍정', rankIn(x => x.reviews.pos))}
      ${tile('업적 깊이', rankIn(x => x.ach?.depth))}
     </div>
     <button class="melink" data-grp="${esc(g.group)}" data-t2="genre">장르 비교에서 보기 ›</button>`;
    el.querySelector('[data-t2]').addEventListener('click', () => { UI.grp = g.group; keep(); setTab('genre'); drawGenre(); });
    line($('meccu'), g.series.map(([t, v]) => ({ x: t, y: v })), v => n0(v) + '명', '데이터 쌓는 중 (3시간마다)');
    if (a) line($('meach'), a.curve.map((v, i) => ({ x: `${i + 1}번째 업적`, y: v })), v => v.toFixed(1) + '%', '', true);
  }

  // 선 하나 + 가로선 + 마우스 올리면 값 (dataviz: 2px 선, 연한 격자, 툴팁)
  function line(el, pts, fmt, empty, area) {
    if (pts.length < 2) { el.innerHTML = `<p class="meempty">${empty || '데이터 없음'}</p>`; return; }
    const W = el.clientWidth || 520, H = 150, P = { l: 44, r: 8, t: 8, b: 20 };
    const ys = pts.map(p => p.y), mx = area ? Math.min(100, Math.max(...ys) * 1.05) : Math.max(...ys) * 1.05 || 1, mn = area ? 0 : Math.min(...ys) * 0.95;
    const X = i => P.l + i * (W - P.l - P.r) / (pts.length - 1), Y = v => P.t + (1 - (v - mn) / (mx - mn || 1)) * (H - P.t - P.b);
    const ticks = [0, .5, 1].map(f => mn + (mx - mn) * f);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.y).toFixed(1)}`).join('');
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="추이 차트">
      ${ticks.map(t => `<line class="grid" x1="${P.l}" x2="${W - P.r}" y1="${Y(t)}" y2="${Y(t)}"/><text class="ax" x="${P.l - 6}" y="${Y(t) + 4}" text-anchor="end">${area ? Math.round(t) + '%' : kn(t)}</text>`).join('')}
      <text class="ax" x="${P.l}" y="${H - 4}">${esc(pts[0].x)}</text><text class="ax" x="${W - P.r}" y="${H - 4}" text-anchor="end">${esc(pts[pts.length - 1].x)}</text>
      ${area ? `<path class="ar" d="${d}L${X(pts.length - 1)},${Y(0)}L${X(0)},${Y(0)}Z"/>` : ''}
      <path class="ln" d="${d}"/><line class="xh" y1="${P.t}" y2="${H - P.b}" hidden/><circle class="dot" r="4" hidden/></svg><div class="tip" hidden></div>`;
    const svg = el.querySelector('svg'), xh = svg.querySelector('.xh'), dot = svg.querySelector('.dot'), tip = el.querySelector('.tip');
    const move = e => {
      const r = svg.getBoundingClientRect(), cx = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
      const i = Math.max(0, Math.min(pts.length - 1, Math.round((cx - P.l) / ((W - P.l - P.r) / (pts.length - 1)))));
      xh.setAttribute('x1', X(i)); xh.setAttribute('x2', X(i)); dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(pts[i].y));
      xh.hidden = dot.hidden = tip.hidden = false;
      tip.innerHTML = `<small>${esc(pts[i].x)}</small><b>${fmt(pts[i].y)}</b>`;
      tip.style.left = Math.min(W - 110, Math.max(0, X(i) - 50)) + 'px';
    };
    svg.addEventListener('pointermove', move); svg.addEventListener('touchmove', move, { passive: true });
    svg.addEventListener('pointerleave', () => { xh.hidden = dot.hidden = tip.hidden = true; });
  }

  // ---------- 장르 비교
  function drawGenre() {
    const G = DATA.groups || [];
    if (!UI.grp || !G.some(g => g.group === UI.grp)) UI.grp = G[0]?.group || '';
    $('megtbl').innerHTML = `<thead><tr><th>묶음</th><th class="n">게임</th><th class="n">한국</th><th class="n">동접 합</th><th class="n">중앙값</th><th class="n">리뷰</th><th class="n">업적 깊이</th></tr></thead><tbody>` +
      (G.length ? G.map(g => `<tr class="${g.group === UI.grp ? 'on' : ''}" data-grp="${esc(g.group)}"><td>${esc(g.group)}</td><td class="n">${g.games}</td><td class="n">${g.kr || ''}</td><td class="n">${kn(g.ccu_total)}</td><td class="n">${kn(g.ccu_median)}</td><td class="n">${g.pos_median == null ? '–' : g.pos_median + '%'}</td><td class="n">${g.depth_median == null ? '–' : Math.round(g.depth_median * 100)}</td></tr>`).join('')
        : '<tr><td colspan="7" class="meempty">첫 수집 전이에요</td></tr>') + '</tbody>';
    $('megtitle').textContent = UI.grp ? `${UI.grp} 안 비교` : '묶음 안 비교';
    const L = live().filter(g => g.group === UI.grp).sort((a, b) => (b.avg7 ?? b.ccu_now ?? 0) - (a.avg7 ?? a.ccu_now ?? 0));
    const mx = Math.max(1, ...L.map(g => g.avg7 ?? g.ccu_now ?? 0));
    $('megbars').innerHTML = L.length ? `<div class="mebl"><span></span><span>동접 7일 평균</span><span class="n">리뷰</span><span class="n">깊이</span></div>` + L.slice(0, 40).map(g => {
      const v = g.avg7 ?? g.ccu_now ?? 0;
      return `<button class="mebr" data-go="${g.appid}" title="${esc(g.name)} · ${n0(v)}명"><span class="nm">${esc(g.name)}</span><span class="bar"><i class="${g.tiers.includes('kr') ? 'kr' : ''}" style="width:${Math.max(1, v / mx * 100)}%"></i><em>${kn(v)}</em></span><span class="n">${g.reviews.pos == null ? '–' : g.reviews.pos.toFixed(0) + '%'}</span><span class="n">${g.ach?.depth == null ? '–' : Math.round(g.ach.depth * 100)}</span></button>`;
    }).join('') : '<p class="meempty">묶음을 고르세요</p>';
  }

  // ---------- 순위 변동
  function drawRank() {
    const R = DATA.rules || {};
    $('merules').innerHTML = `
     <ol class="merl">
      <li><b>1순위 한국 회사 게임</b><span>목록 + 배급·개발사가 한국 회사면 자동 · 항상 추적 · 이탈 없음</span></li>
      <li><b>한국 회사 신작·출시 예정은 꼭</b><span>인기와 상관없이 매일: 한국 회사별 Steam 검색(출시·출시 예정) + 새로 나온 Steam 게임 전부 훑기 → 출시 예정은 매일 확인해 출시 순간 기록</span></li>
      <li><b>2순위 동접 100위</b><span>Steam 동접 순위 · 매일</span></li>
      <li><b>3순위 인기 신작 100</b><span>출시 ${R.new_days ?? 90}일 이내만 · 매일</span></li>
     </ol>
     <div class="meflow">
      <span class="s new">신작 진입</span><i>→ 동접 100위 들면</i><span class="s top">안착</span>
      <i>→ 출시 ${R.new_days ?? 90}일</i><span class="s">신작 졸업</span>
      <i>→ 순위표 밖</i><span class="s watch">관찰 ${R.grace_days ?? 14}일</span><i>→</i><span class="s drop">이탈 (기록 보관)</span>
      <i>→ 다시 들면</i><span class="s top">재진입</span>
     </div>
     <div class="metiles t3">
      ${tile('추적 중', n0(DATA.counts?.active))}${tile('관찰', n0(DATA.counts?.watch))}${tile('이탈', n0(DATA.counts?.dropped))}
     </div>
     <p class="mehint">동접 3시간마다 · 순위·리뷰·업적·가격 하루 1번 · 유튜브 하루 ${R.yt_max ?? 25}개</p>`;
    const types = ['전체', '진입', '출시', '안착', '재진입', '관찰', '이탈', '신작 졸업'];
    UI.ef = UI.ef || '전체';
    $('meevf').innerHTML = types.map(t => `<button class="mechip ${UI.ef === t ? 'on' : ''}" data-ef="${t}">${t}</button>`).join('');
    const E = (DATA.events || []).filter(e => UI.ef === '전체' || e.event === UI.ef);
    $('meevn').textContent = `${E.length}건`;
    $('meev').innerHTML = E.length ? E.slice(0, 120).map(e => {
      const g = byId(e.appid);
      return `<li><time>${esc(e.date.slice(5))}</time><i class="mee e${esc(e.event).replace(/\s/g, '')}">${esc(e.event)}</i><button data-go="${esc(e.appid)}" ${g && g.status !== 'dropped' ? '' : 'disabled'}>${esc(g?.name || e.name)}</button><em>${esc(e.detail)}</em></li>`;
    }).join('') : '<li class="meempty">아직 변동 기록이 없어요</li>';
  }

  function drawAll() { if (!DATA) return; setTab(UI.tab); drawHead(); drawList(); drawGenre(); drawRank(); }
  let rz; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (!view.hidden && DATA) drawDetail(); }, 200); });

  // ---------- 화면 전환: 다른 라우터(오피스 30ms)보다 늦게 돌아 다른 화면을 숨김
  const route = () => {
    const on = location.hash === '#me';
    view.hidden = !on;
    document.body.classList.toggle('me-on', on);
    if (!on) return;
    document.querySelectorAll('main > section').forEach(s => { if (s !== view) s.hidden = true; });
    document.querySelector('.app')?.classList.add('nochat');
    const back = $('ofback'); if (back) back.hidden = true;
    view.classList.remove('slin'); void view.offsetWidth; view.classList.add('slin');
    // 들어올 때는 항상 홈(오피스)부터 (데이터 오기 전에도 밝은 공간). 디스코드 알림 링크는 ?tab=study 로 스터디 탭을 바로 연다
    const first = new URLSearchParams(location.search).get('tab') === 'study' && !route.done ? 'study' : 'office'; route.done = true;
    UI.tab = first; setTab(first);
    if (DATA) drawAll(); else load();
    window.scrollTo(0, 0);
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
  addEventListener('touchstart', e => { const t = e.touches[0]; tx = t.clientX; ty = t.clientY; tOk = e.touches.length === 1 && !typing(e.target) && !e.target.closest?.('.mechart,.scroll'); }, { passive: true });
  addEventListener('touchend', e => {
    if (!tOk) return; const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 'next' : 'prev');
  }, { passive: true });
  let wx = 0, wt = 0, wLock = 0;
  addEventListener('wheel', e => {
    if (location.hash !== '#office' && location.hash !== '#me') return;
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) * 1.5) return;
    if (e.target.closest && e.target.closest('.scroll,textarea,.mechart')) return;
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
  edge.href = '#me'; edge.className = 'meedge'; edge.setAttribute('aria-label', 'Steam 게임 분석'); edge.textContent = '›';
  document.body.append(edge);
  // 열어 둔 채로 있으면 30분마다 새 데이터
  setInterval(() => { if (!view.hidden) load(); }, 30 * 60e3);
})();

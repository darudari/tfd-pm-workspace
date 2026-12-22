/* 대시보드 탭: 첫 화면 BM 반응 비교(#dash), 플레이 노트(#play), 판단 노트(#fdpm), Steam 탭(#steam), 넥슨 탭(#nexon).
   #fdpm: "AI가 본 것 → 내 기준 → 내 판단"이 먼저 보이는 홈 시안 (2026-12-22, 지민 요청으로 기존 홈과 따로 둔다).
   숫자는 매일 쌓이는 데이터(dash-data · biz-data · summary.json · reviews.json)에서 계산하고,
   판단 문장·기준·할 일은 사람이 직접 쓰는 칸(JUDGE)에 둔다. 기존 화면 코드는 건드리지 않는다. */
(function () {
  const $ = id => document.getElementById(id);
  const view = $('view-dash');
  if (!view) return;

  // ---------- 사람이 직접 쓰는 칸 (판단은 AI가 아니라 PM이 쓴다)
  const JUDGE = {
    written: '2026-12-22',
    next: { date: '2027-01-21', from: '2026-12-10', note: '윈터 패스 종료일(공식 공지) 기준 추정. 시즌 4 큰 업데이트는 보통 4주 간격.' },
    todo: [ // [날짜, 할 일, 끝남]
      ['12/22', '윈터 패스 반응 1주 정리', 1],
      ['12/29', "파밍 '천장' 수치안 3개 비교", 0],
      ['01/07', '다음 패스 무료 보상 비중 검토', 0],
      ['01/14', '공지 문구 · 한국어/중국어 FAQ', 0],
    ],
    criteria: ['기존 유저 이탈', '성장 체감', '과금 언급 변화'],
    decisions: ['다음 업데이트: 파밍 부담 줄이기', '패스는 무료 보상 먼저 공개'],
    headline: "월평균 동접은 9월 대비 <em>{drop}</em>이고, 새 모드 뒤에도 비슷하다.<br>다음 업데이트는 <em>새 콘텐츠보다 반복 파밍 부담 줄이기</em>를 우선한다.",
    counter: '근거 3개 · 반대 근거 1개 검토 (콜로세움 불만은 1.4.11 뒤 6일 동안 1건뿐이라 제외)',
    me: [
      "새 모드 뒤에도 동접은 크게 늘지 않았다. 이탈에는 할 거리보다 성장 체감이 더 영향을 준 것으로 본다.",
      "고난도 던전 추가보다, 일정 횟수를 돌면 반드시 얻는 천장을 먼저 넣는다.",
      "패스 자체보다 유료 상품이 이어지는 피로감이 큰 것으로 본다. 다음 패스는 무료 구간 보상부터 공개한다.",
    ],
    quotes: [null,
      ['"캐릭터 하나 얻으려면 100번은 파밍해야 해요."', '스팀 비추천 리뷰 · 원문 번역'],
      ['"새 배틀패스는 돈을 더 내야 평범한 것들을 다시 쓸 수 있게 해요."', '스팀 비추천 리뷰 · 원문 번역']],
    kwJudge: '렉은 핫픽스로 하루 만에 대응 중이다. 과금과 지루함 언급이 함께 늘어난 점을 더 중요하게 본다.',
  };

  // ---------- 대시보드 첫 화면 'BM 반응 비교' (#dash). 다른 회사 사업 PM이 읽는 화면 (2026-12-22 지민 결정)
  // 숫자는 summary.json competitors · updates, bm_mix.json 에서 읽는다. 문장은 사람이 쓰는 칸 (2026-12-22 지민 확인)
  const BM = {
    who: '라이브 게임을 운영하는 사업 PM을 위한 화면',
    q: '유료 상품 종류별로 유저 반응은 어떻게 달랐나',
    headline: '<em>외형 상품</em>은 비추천 변화가 작았고, <s>성장 관련 상품</s>은 더 컸다.',
    follow: ['외형만 담은 상품', '퍼디 1.4.4 판타지 외형 번들 {tfd144} · 배그 IVE 협업 스킨 {ive}'],
    avoid: ['확률·성장 이벤트와 유료 상품을 같은 날 출시', '성장 경쟁이 있는 게임에서는 확률을 판매하는 것으로 받아들여질 수 있다. 퍼디 1.4.5 {tfd145}, 과금 불만 5% → 23%.'],
    ours: ['성능 관련 상품은 확률 이벤트와 다른 주에 출시한다', '유료 상품은 외형부터 시작한다. 퍼디는 2주 차이로 {tfd144}, {tfd145}.'],
    // 1.4.4·1.4.5 무엇을 팔았나: Steam 공지 Patch 1.4.4(2026-10-01, 스킨·등 장식·등장 효과·UI 테마) · reports.json 1.4.5
    pair: [['1.4.4', '스킨·등 장식·등장 효과 등', '외형 번들만'], ['1.4.5', '초월 무기 획득률 부스트', '+ 유료 할로윈 패스']],
    mixNote: '외형 언급이 많은 게임은 외형 상품이 받아들여질 여지가 클 수 있다. 퍼디는 외형의 가격과 노출에 대한 불만도 함께 있다.',
    // 배그 주술회전 협업(2026-09-10): data/competitors/daily_578080.csv 하루 리뷰 수·비추천 (평소 = 9/1~9/9)
    odd: { title: '배그 주술회전 협업', steps: [['9/10', '#6fb0ff', '출시일 리뷰 897건, 평소의 약 2.5배'], ['9/11~12', '#ff7a59', '비추천 37~38%, 평소 30% 안팎'], ['9/18~', '#5d6475', '대회 논란으로 비추천 90%대 · <b>7일 범위 밖</b>이라 이 숫자엔 안 들어감']],
      check: '확인할 것: 9/11~12 비추천 리뷰에 판매 방식(뽑기·가격) 이야기가 있었나. 같은 배그 IVE 협업은 {ive}였다.' },
    limit: '스팀 리뷰 기준 · 게임별 출시 2~5건의 경향 비교 · 매출 데이터 미포함',
  };
  const BMCAT = { '협업 스킨': '협업 스킨', '한정 번들': '한정 번들·상점', '한정 상점': '한정 번들·상점', '이벤트 패스': '이벤트 패스', '시즌 시작': '시즌 시작' };
  const BMCOL = { '퍼스트 디센던트': '#f5b544', PUBG: '#6fb0ff', 'Apex Legends': '#ff7a59', Warframe: '#b48cff', 'THE FINALS': '#34c38f' };
  const BMNAME = { '퍼스트 디센던트': '퍼스트 디센던트', PUBG: '배틀그라운드', 'Apex Legends': '에이펙스 레전드', Warframe: '워프레임', 'THE FINALS': '더 파이널스' };
  const BMLAB = { 'Black Market 2026': '블랙마켓', '주술회전 협업': '주술회전', 'IVE 협업': 'IVE', '스트리트 파이터 6 협업': '스파6', '고질라 협업 + 이벤트 패스': '고질라', '시즌 11': 'S11', '시즌 12 대형 개편': 'S12', 'Styanax 프라임 + Jade Shadows': 'Styanax', 'Citrine 프라임 + Iceblade': 'Citrine', '업데이트 1.4.4': '1.4.4', '업데이트 1.4.5': '1.4.5' };

  // ---------- 직접 플레이(#play): 새로 본 것은 notes 맨 위에 한 덩어리씩 더한다. BM·이벤트만 (shop·pass·event)
  const PLAY = {
    kinds: { shop: '상점', pass: '패스', event: '이벤트' },
    notes: [
      { k: 'event', at: '24분 32초', t: '출석 이벤트', img: 'event.jpg', alt: '본부 도착 직후 열린 출석 이벤트 화면',
        saw: '본부에 도착하면 열린다. 1일차 보상을 받고, 우편과 퀘스트 안내가 함께 나온다. 이벤트 목록에 누적 구매 이벤트도 있다.',
        good: '첫 임무 중에는 이벤트 창이 없어 조작과 전투에 집중할 수 있다.',
        me: '이벤트와 퀘스트 안내를 차례로 보여 준다.' },
      { k: 'event', at: '24분 41초', t: '부스트 패스', img: 'boost.jpg', alt: '부스트 패스 설명 화면',
        saw: '얼티밋 버니를 키우는 법을 익히는 성장 지원 이벤트다. 대상은 마스터리 랭크 20 이하다(공식 공지).',
        good: '첫 임무에 나온 버니와 이어지는 캐릭터를 목표로 보여 준다. 쓰던 빌드는 따로 저장하라고 미리 안내한다.',
        me: '첫 단계 보상을 먼저 보여 준다.' },
    ],
  };
  function play() {
    const P = PLAY, ks = Object.entries(P.kinds).map(([k, t]) => [k, t, P.notes.filter(x => x.k === k).length]).filter(x => x[2]);
    return `<section class="ds-g ds-bmh"><div class="ds-glow"></div><span class="ds-who">플레이 노트 · 퍼스트 디센던트</span>
     <div class="ds-bq">새 유저가 이벤트를 처음 보는 시점</div>
     <p class="ds-bhl">첫 임무가 끝나고 본부에 도착하면<br><em>출석 이벤트와 부스트 패스</em>가 나온다.</p>
     <div class="ds-pt" role="img" aria-label="시작부터 24분 32초까지는 첫 임무, 그 뒤 본부에서 출석 이벤트와 부스트 패스가 나옴"><i>첫 임무 · 이야기와 전투</i><b>출석 이벤트 → 부스트 패스</b></div>
     <div class="ds-px"><span>시작</span><span>24분 32초 · 본부 도착</span></div></section>
    ${ks.length > 1 ? `<div class="ds-ph"><div class="ds-dtabs" role="group" aria-label="종류 고르기"><button type="button" class="ds-on" data-pk="">전체 ${P.notes.length}</button>${ks.map(([k, t, c]) => `<button type="button" data-pk="${k}">${t} ${c}</button>`).join('')}</div></div>` : ''}
    <div class="ds-pg">${P.notes.map(x => `<article class="ds-g ds-pc" data-k="${x.k}"><img src="img/play/${x.img}" alt="${x.alt}">
      <div class="ds-pcb"><div class="ds-pk"><span class="ds-chip ds-c">${P.kinds[x.k]}</span>시작 후 ${x.at}</div><h3>${x.t}</h3>
      <dl class="ds-pl"><dt>본 것</dt><dd>${x.saw}</dd><dt class="ds-ok">잘된 점</dt><dd>${x.good}</dd></dl>${x.feel ? `<div class="ds-q">${x.feel}<small>플레이하며 든 생각</small></div>` : ''}
      <div class="ds-me"><span class="ds-lb">우리 게임이라면</span>${x.me}</div></div></article>`).join('')}</div>`;
  }
  view.addEventListener('click', e => { const b = e.target.closest('[data-pk]'); if (!b) return;
    b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('ds-on', x === b));
    view.querySelectorAll('.ds-pc').forEach(c => { c.hidden = !!b.dataset.pk && c.dataset.k !== b.dataset.pk; }); });

  // ---------- 리뷰 키워드 (여러 언어)
  const KW = [
    ['과금·패스', /p2w|pay to win|microtrans|battle ?pass|донат|氪|과금/i, 'dn'],
    ['지루함', /boring|скучн|无聊|지루/i, 'dn'],
    ['렉·크래시', /lag|crash|stutter|лаг|вылет|卡顿|闪退|렉|튕/i, 'am'],
    ['반복 파밍', /grind|farm|гринд|фарм|刷|파밍/i, 'am'],
  ];

  const J = id => { try { return JSON.parse($(id)?.textContent || '{}'); } catch { return {}; } };
  const D = J('dash-data'), B = J('biz-data');
  const n = v => Number(v).toLocaleString('ko-KR');
  const md = s => { const [, m, d] = String(s).slice(0, 10).split('-'); return `${+m}/${+d}`; };
  const day = s => Date.parse(s + 'T00:00:00Z');
  const addD = (s, k) => new Date(day(s) + k * 864e5).toISOString().slice(0, 10);
  const pct = (a, b) => Math.round((a / b - 1) * 100);
  const today = D.today || new Date().toISOString().slice(0, 10);

  let S = null, R = null, NX = [], MIX = null, AG = null, done = false;
  const load = () => Promise.all([
    fetch('summary.json').then(r => r.json()).catch(() => ({})),
    fetch('reviews.json').then(r => r.json()).catch(() => []),
    fetch('nexon_games.json').then(r => r.json()).catch(() => ({})),
    fetch('bm_mix.json').then(r => r.json()).catch(() => null),
    fetch('agent.json', { cache: 'no-store' }).then(r => r.json()).catch(() => null),
  ]).then(([s, r, x, m, a]) => { S = s; R = r; NX = x.games || []; MIX = m; AG = a; });

  function calc() {
    const ccu = (B.ccu || []).filter(r => r[0] >= '2026-05');
    const sep = (B.ccu || []).find(r => r[0] === '2026-09'), last = ccu[ccu.length - 1];
    const st = (D.steam || []).map(r => [r.date, +r.current_players]).filter(r => r[1] > 0);
    const now = st[st.length - 1] || [today, 0];
    const curM = now[0].slice(0, 7), mon = st.filter(r => r[0].startsWith(curM));
    const monAvg = mon.length ? Math.round(mon.reduce((a, r) => a + r[1], 0) / mon.length) : 0;
    // 리뷰: 최근 11일 vs 그 전 30일
    const lastD = R.reduce((m, v) => v.d > m ? v.d : m, '0'), a0 = addD(lastD, -10), b0 = addD(a0, -31), b1 = addD(a0, -1);
    const rec = R.filter(v => v.d >= a0), pre = R.filter(v => v.d >= b0 && v.d <= b1);
    const rate = (arr, re) => arr.length ? arr.filter(v => re.test(v.t)).length / arr.length * 100 : 0;
    const kw = KW.map(([name, re, c]) => { const a = rate(rec, re), b = rate(pre, re); return { name, c, a, b, n: rec.filter(v => re.test(v.t)).length, x: b ? a / b : 0 }; });
    const ups = (D.updates || []), lastUp = ups[ups.length - 1] || ['', ''];
    const after = R.filter(v => v.d > lastUp[1] && v.d <= addD(lastUp[1], 6));
    const rbm = (S.reviews_by_month || []), m2 = rbm[rbm.length - 1] || {}, m1 = rbm[rbm.length - 2] || {};
    const langs = new Set(R.map(v => v.lang)).size;
    const node = id => (D.pipeline?.nodes || []).find(x => x.id === id) || {};
    return { ccu, sep, last, st, now, monAvg, curM, kw, rec, pre, a0, b0, b1, lastUp, after, m1, m2, langs, node };
  }

  function chart(c) {
    const pts = c.ccu.map(r => [r[0] + '-15', r[1]]);
    if (c.monAvg && !c.ccu.some(r => r[0] === c.curM)) pts.push([c.curM + '-16', c.monAvg]);
    const x0 = 60, x1 = 880, t0 = day(pts[0][0].slice(0, 7) + '-01'), t1 = day(addD(pts[pts.length - 1][0], 15));
    const X = d => x0 + (day(d) - t0) / (t1 - t0) * (x1 - x0), Y = v => 210 - (v - 2500) / 4000 * 170;
    let h = '<defs><linearGradient id="dsar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5b544" stop-opacity=".35"/><stop offset="1" stop-color="#f5b544" stop-opacity="0"/></linearGradient></defs>';
    [3000, 4000, 5000, 6000].forEach(v => h += `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ffffff0d"/><text x="${x0 - 8}" y="${Y(v) + 4}" font-size="10" fill="#6b7280" text-anchor="end">${v / 1000}k</text>`);
    const p = pts.map(([d, v]) => X(d) + ',' + Y(v)).join(' ');
    h += `<polygon points="${X(pts[0][0])},210 ${p} ${X(pts[pts.length - 1][0])},210" fill="url(#dsar)"/><polyline points="${p}" fill="none" stroke="#f5b544" stroke-width="3" style="filter:drop-shadow(0 0 6px #f5b54499)"/>`;
    pts.forEach(([d, v]) => h += `<circle cx="${X(d)}" cy="${Y(v)}" r="3.5" fill="#0a0d13" stroke="#f5b544" stroke-width="2"/><text x="${X(d)}" y="232" font-size="11" fill="#8a93a5" text-anchor="middle">${+d.slice(5, 7)}월</text>`);
    // 업데이트 표시: summary.json의 큰 업데이트(7일 비추천 변화) + 아직 측정 전인 최신 업데이트
    const lo = pts[0][0].slice(0, 7) + '-01';
    const ev = (S.updates || []).filter(u => u.date >= lo).map(u => [u.date, u.version + (u.season_start ? ' 시즌 시작' : ''), u.change7_pp === '' || u.change7_pp == null ? null : +u.change7_pp])
      .filter((e, i, a) => e[2] == null ? i === a.length - 1 : e[2] >= 3); // 비추천이 3%p 넘게 오른 업데이트 + 최신 1개
    if (c.lastUp[1] && !ev.some(e => e[0] === c.lastUp[1])) ev.push([c.lastUp[1], c.lastUp[0], null]);
    ev.forEach(([d, name, ch]) => {
      const x = X(d), col = ch == null ? '#8a93a5' : ch >= 15 ? '#ff7a59' : ch >= 5 ? '#e0a106' : '#8a93a5';
      h += `<line x1="${x}" x2="${x}" y1="38" y2="210" stroke="${col}" stroke-dasharray="3 4" opacity=".7"/><rect x="${x - 44}" y="4" width="88" height="34" rx="8" fill="#0f141d" stroke="${col}" stroke-opacity=".7"/><text x="${x}" y="18" font-size="10" fill="#cfd5e0" text-anchor="middle">${name}</text><text x="${x}" y="32" font-size="11" font-weight="800" fill="${col}" text-anchor="middle">${ch == null ? '측정 중' : '비추천 ' + (ch > 0 ? '+' : '') + ch.toFixed(1) + '%p'}</text>`;
    });
    const top = pts.reduce((m, q) => q[1] > m[1] ? q : m, pts[0]), low = c.last;
    h += `<text x="${X(top[0]) - 12}" y="${Y(top[1]) + 4}" font-size="11" fill="#ffd27a" font-weight="700" text-anchor="end">${n(top[1])} 정점</text>`;
    if (low) h += `<text x="${X(low[0] + '-15')}" y="${Y(low[1]) + 20}" font-size="11" fill="#ff7a59" font-weight="700" text-anchor="middle">${n(low[1])}</text>`;
    return h;
  }

  // ---------- 대시보드 첫 화면: 상품 종류별 출시 뒤 7일 비추천 변화 (게임끼리 비교)
  function bm() {
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = v => v === '' || v == null || isNaN(+v) ? null : +v;
    const pp = v => (v > 0 ? '+' : '') + v.toFixed(1) + '%p';
    const rows = {};
    (S.competitors || []).forEach(e => {
      const cat = BMCAT[e.bm_type], v = num(e.change7_pp);
      if (!cat || v == null) return;
      (rows[cat] = rows[cat] || []).push({ g: e.game, v, l: BMLAB[e.event] || String(e.event).slice(0, 6), ev: e.event });
    });
    (S.updates || []).filter(u => u.season_start && num(u.change7_pp) != null).forEach(u => (rows['시즌 시작'] = rows['시즌 시작'] || []).push({ g: '퍼스트 디센던트', v: +u.change7_pp, l: u.version }));
    const find = (g, l) => Object.values(rows).flat().find(p => p.g === g && p.l === l);
    const t144 = find('퍼스트 디센던트', '1.4.4'), t145 = find('퍼스트 디센던트', '1.4.5'), ive = find('PUBG', 'IVE');
    const fill = t => t.replace('{tfd144}', t144 ? `<strong class="ds-ok">${pp(t144.v)}</strong>` : '—').replace('{tfd145}', t145 ? `<strong class="ds-dn">${pp(t145.v)}</strong>` : '—').replace('{ive}', ive ? `<strong class="ds-ok">${pp(ive.v)}</strong>` : '—');
    const ORDER = ['협업 스킨', '한정 번들·상점', '이벤트 패스', '시즌 시작'].filter(k => rows[k]);
    const nProd = ORDER.filter(k => k !== '시즌 시작').reduce((a, k) => a + rows[k].length, 0), nRef = (rows['시즌 시작'] || []).length;
    const games = new Set(Object.values(rows).flat().map(p => p.g));
    const all = Object.values(rows).flat().map(p => p.v), lo = Math.min(-2, Math.floor(Math.min(...all))), hi = Math.max(28, Math.ceil(Math.max(...all)) + 2);
    const x0 = 150, x1 = 780, X = v => x0 + (v - lo) / (hi - lo) * (x1 - x0);
    let h = '';
    const H = 40 + ORDER.length * 68 + 14 + 30;
    for (let v = 0; v <= hi; v += 5) h += `<line x1="${X(v)}" x2="${X(v)}" y1="10" y2="${H - 40}" stroke="${v ? '#ffffff0d' : '#ffffff40'}"/><text x="${X(v)}" y="${H - 18}" font-size="11" fill="#6b7280" text-anchor="middle">${v ? '+' + v : 0}%p</text>`;
    ORDER.forEach((name, i) => {
      const ref = name === '시즌 시작', pts = rows[name], y = 40 + i * 68 + (ref ? 14 : 0);
      const so = pts.map(p => p.v).sort((a, b) => a - b), m = so.length % 2 ? so[(so.length - 1) / 2] : (so[so.length / 2 - 1] + so[so.length / 2]) / 2;
      if (ref) h += `<line x1="10" x2="${x1}" y1="${y - 34}" y2="${y - 34}" stroke="#ffffff22" stroke-dasharray="4 4"/>`;
      h += `<rect x="${x0 - 6}" y="${y - 22}" width="${x1 - x0 + 12}" height="44" rx="10" fill="#ffffff05"/><text x="10" y="${y + 5}" font-size="14" font-weight="800" fill="${ref ? '#8a93a5' : '#e9ecf2'}">${name}${ref ? ' (참고)' : ''}</text><text x="10" y="${y + 21}" font-size="10.5" fill="#8a93a5">${ref ? '상품 아님 · ' : ''}중앙값 ${pp(m)} · ${pts.length}건</text>`;
      h += `<line x1="${X(m)}" x2="${X(m)}" y1="${y - 9}" y2="${y + 9}" stroke="#fff" stroke-width="3" opacity=".9"/>`;
      pts.slice().sort((a, b) => a.v - b.v).forEach((p, j) => {
        const c = BMCOL[p.g] || '#cfd5e0';
        h += `<circle cx="${X(p.v)}" cy="${y}" r="8" fill="${ref ? '#5d6475' : c}" stroke="${ref ? c : '#0a0d13'}" stroke-width="2"${ref ? '' : ` style="filter:drop-shadow(0 0 5px ${c}88)"`}><title>${BMNAME[p.g] || p.g} · ${p.ev || p.l} · ${pp(p.v)}</title></circle><text x="${X(p.v)}" y="${y + (j % 2 ? -15 : 26)}" font-size="10" fill="#aeb5c3" text-anchor="middle">${p.l}</text>`;
      });
    });
    const mxv = Math.max(1, ...(MIX?.games || []).flatMap(g => [g.combat_pct, g.cosmetic_pct]));
    const mix = (MIX?.games || []).map((g, i) => `<div class="ds-mx${i ? '' : ' ds-top'}"><span>${g.name}</span><span class="ds-mc"><small>${g.combat_pct}%</small><i style="width:${(g.combat_pct / mxv * 75).toFixed(1)}%"></i></span><span class="ds-mk"><i style="width:${(g.cosmetic_pct / mxv * 75).toFixed(1)}%"></i><small>${g.cosmetic_pct}%</small></span></div>`).join('');
    const top = MIX?.games?.[0];
    const card = (cls, icon, head, [b, p], draft) => `<div class="ds-bt ds-${cls}"><div class="ds-bth">${icon} ${head}${draft ? '<span class="ds-ex">초안</span>' : ''}</div><b>${b}</b><p>${fill(p)}</p></div>`;
    const P = BM.pair;
    return `<section class="ds-g ds-bmh"><span class="ds-who">${BM.who}</span><div class="ds-bq">${BM.q}</div>
    <p class="ds-bhl">${BM.headline}</p>
    <div class="ds-scope"><span>${games.size}개 게임</span><span>유료 상품 출시 ${nProd}건 + 시즌 시작 ${nRef}건(참고)</span><span>출시 뒤 7일 스팀 비추천 비율 변화</span><span class="ds-x">매출은 공개되지 않아 보지 않음</span></div></section>
   ${AG?.dash ? `<section class="ds-g ds-agl"><b>AI 에이전트 분석</b><p>${esc(AG.dash)}</p><small>${AG.dash_at ? md(AG.dash_at) + ' · ' : ''}Gemini</small></section>` : ''}
   <div class="ds-bmain">
    <section class="ds-g"><div class="ds-lab">상품 종류별 · 출시 뒤 7일 비추천 변화 (점 하나 = 출시 1건)</div>
     <svg width="100%" viewBox="0 0 800 ${H}" role="img" aria-label="상품 종류별 출시 뒤 7일 비추천 변화">${h}</svg>
     <div class="ds-leg">${[...games].map(g => `<span><i style="background:${BMCOL[g] || '#cfd5e0'}"></i>${BMNAME[g] || g}</span>`).join('')}</div>
     <div class="ds-src">출시 직전 14일 대비 7일 뒤 비추천 비율(%p). 세로 흰 줄 = 종류별 중앙값. 시즌 시작은 새 콘텐츠·시스템이 한꺼번에 바뀌는 날이라 상품 효과와 섞여 회색 참고용으로만 둠.</div></section>
    <div class="ds-tk">${card('f', '✓', '참고할 것', BM.follow)}${card('a', '✕', '주의할 것', BM.avoid)}${card('u', '→', '우리라면', BM.ours)}<a class="ds-more" href="#fdpm">퍼스트 디센던트 자세히 보기 →</a></div>
   </div>
   <div class="ds-brow">
    <section class="ds-g"><div class="ds-lab">같은 게임, 2주 차이 · 상품 구성 비교</div>
     <div class="ds-vs"><div><div class="ds-vd">${P[0][0]}</div><div class="ds-vn ds-ok">${t144 ? pp(t144.v) : '—'}</div><div class="ds-vw">${P[0][1]}<br><b>${P[0][2]}</b></div></div><div class="ds-vm">vs</div>
      <div><div class="ds-vd">${P[1][0]}</div><div class="ds-vn ds-dn">${t145 ? pp(t145.v) : '—'}</div><div class="ds-vw">${P[1][1]}<br><b>${P[1][2]}</b></div></div></div>
     <div class="ds-src">둘 다 시즌 시작이 아닌 업데이트.</div></section>
    <section class="ds-g"><div class="ds-lab">게임별 리뷰 주제</div>
     ${top ? `<div class="ds-bsub">${top.name} 리뷰는 <span class="ds-gold">외형 이야기 비중이 ${MIX.games.length}개 게임 중 가장 높다</span></div>` : ''}
     <div class="ds-mix">${mix || '<p class="ds-src">불러오지 못했어요</p>'}</div>
     <div class="ds-leg"><span><i class="ds-bar" style="background:#ff7a59"></i>전투·총·무기·빌드</span><span><i class="ds-bar" style="background:#f5b544"></i>스킨·코스튬·외형</span></div>
     <div class="ds-note ds-gnote">${BM.mixNote} <span class="ds-ex">가설</span></div>
     <div class="ds-src">${MIX ? `${MIX.how} ${MIX.built_kst} 기준` : ''}</div></section>
    <section class="ds-g"><div class="ds-lab">예외 사례 · ${BM.odd.title}${(() => { const p = find('PUBG', '주술회전'); return p ? ' ' + pp(p.v) : ''; })()}</div>
     <div class="ds-bsub">외형 상품이지만 <span class="ds-dn">비추천이 늘었다</span></div>
     <div class="ds-btl">${BM.odd.steps.map(([d, c, t]) => `<div><span class="ds-vd">${d}</span><i style="background:${c}"></i><span>${t}</span></div>`).join('')}</div>
     <div class="ds-note">${fill(BM.odd.check)}</div>
     <div class="ds-src">배틀그라운드 하루 리뷰 수 · 스팀</div></section>
   </div>
   <section class="ds-g ds-lim"><b>분석 기준</b><span>${BM.limit}</span></section>`;
  }

  function render() {
    const c = calc(), J0 = JUDGE;
    const drop = c.sep && c.last ? pct(c.last[1], c.sep[1]) : 0;
    const dd = Math.round((day(J0.next.date) - day(today)) / 864e5);
    const span = Math.max(1, (day(J0.next.date) - day(J0.next.from)) / 864e5), gone = Math.min(1, Math.max(0, (day(today) - day(J0.next.from)) / 864e5 / span));
    const kwTop = c.kw.slice().sort((a, b) => b.a - a.a)[0];
    const farm = c.kw.find(k => k.name === '반복 파밍'), pay = c.kw.find(k => k.name === '과금·패스');
    const afterNeg = c.after.filter(v => !v.up), vet = afterNeg.filter(v => v.h >= 100).length;
    const conf = (lv, txt) => `<div class="ds-conf">근거 강도<span class="ds-bars${lv < 3 ? ' ds-m' : ''}">${[1, 2, 3].map(i => `<i${i <= lv ? ' class="ds-on"' : ''}></i>`).join('')}</span>${txt}</div>`;
    const chip = (t, cls = '') => `<span class="ds-chip${cls ? ' ' + cls : ''}">${t}</span>`;
    // Steam(#steam)·넥슨(#nexon) 화면은 메뉴에서만 숨긴다. 화면·데이터·수집은 그대로 (2026-12-23 지민 결정)
    const tabs = [['office', '홈'], ['dash', '대시보드'], ['play', '플레이 노트'], ['fdpm', '판단 노트']];
    const bar = (a, b, k) => { const mx = Math.max(...c.kw.map(q => Math.max(q.a, q.b)), 1); return `<div class="ds-trk"><i style="width:${Math.min(100, a / mx * 100)}%;background:linear-gradient(90deg,${k === 'dn' ? '#ff7a5955,#ff7a59' : '#e0a10655,#e0a106'})"></i><u style="left:${Math.min(99, b / mx * 100)}%"></u></div>`; };
    const spark = () => { const v = c.ccu.map(r => r[1]), mx = Math.max(...v), mn = Math.min(...v); return `<svg width="150" height="46" viewBox="0 0 150 46"><polyline fill="none" stroke="#ff7a59" stroke-width="2.5" points="${v.map((q, i) => `${4 + i * 142 / (v.length - 1)},${42 - (q - mn) / (mx - mn || 1) * 36}`).join(' ')}"/></svg>`; };
    const pair = (a, b, col, fa, fb) => { const mx = Math.max(a, b, 1); return `<svg width="150" height="58" viewBox="0 -12 150 58"><rect x="30" y="${44 - b / mx * 38}" width="34" height="${b / mx * 38}" rx="4" fill="#ffffff22"/><rect x="86" y="${44 - a / mx * 38}" width="34" height="${a / mx * 38}" rx="4" fill="${col}"/><text x="47" y="${40 - b / mx * 38}" font-size="10" fill="#8a93a5" text-anchor="middle">${fb}</text><text x="103" y="${40 - a / mx * 38}" font-size="10" fill="${col}" text-anchor="middle">${fa}</text></svg>`; };

    view.innerHTML = `<div class="ds-dw">
 <div class="ds-dtop"><div class="ds-dlogo"><i></i>라이브 게임 BM 반응 분석 <small>퍼스트 디센던트 사례 중심</small></div>
  <nav class="ds-dtabs" aria-label="화면">${tabs.map(([h, t]) => `<a href="#${h}">${t}</a>`).join('')}</nav>
  <div class="ds-dlive"><span><span class="ds-dot"></span>자동 수집 ${D.built || today}</span><span>판단 작성 ${md(J0.written)}</span></div></div>
 <div class="ds-dwrap" id="dsbm">${bm()}</div>
 <div class="ds-dwrap" id="dsfd" hidden>
  <section class="ds-g ds-flow" aria-label="판단 흐름">
   <div class="ds-fbox"><div class="ds-t">① AI가 본 것</div><div class="ds-chips">${chip(`스팀 리뷰 <b>${n(R.length)}</b>건 · ${c.langs}개 언어`)}${chip(`공식 공지 <b>${n(c.node('steam_news').count || 0)}</b>건`)}${chip(`동접 매일`)}${chip(`경쟁 루트슈터 <b>${(D.totals?.games || 6) - 1}</b>종`)}${chip(`업적 <b>${c.node('steam_ach').count || 0}</b>개`)}</div></div>
   <div class="ds-arr" aria-hidden="true">→</div>
   <div class="ds-fbox"><div class="ds-t">② 내가 정한 기준으로 거름</div><div class="ds-chips">${J0.criteria.map(t => chip(t, 'ds-c')).join('')}</div></div>
   <div class="ds-arr" aria-hidden="true">→</div>
   <div class="ds-fbox"><div class="ds-t">③ 오늘의 판단</div><div class="ds-chips">${J0.decisions.map(t => chip(t, 'ds-j')).join('')}</div></div>
  </section>
  <div class="ds-hero">
   <section class="ds-g"><div class="ds-glow"></div><div class="ds-lab">다음 큰 업데이트까지<span class="ds-ex">추정</span></div>
    <div class="ds-dd"><div class="ds-ring"><svg width="150" height="150" aria-hidden="true"><defs><linearGradient id="dsgr" x1="0" x2="1"><stop offset="0" stop-color="#ffe29e"/><stop offset="1" stop-color="#d9921f"/></linearGradient></defs><circle cx="75" cy="75" r="64" fill="none" stroke="#ffffff10" stroke-width="10"/><circle cx="75" cy="75" r="64" fill="none" stroke="url(#dsgr)" stroke-width="10" stroke-linecap="round" stroke-dasharray="402" stroke-dashoffset="${(402 * (1 - gone)).toFixed(0)}" transform="rotate(-90 75 75)" style="filter:drop-shadow(0 0 6px #f5b544aa)"/></svg>
     <div class="ds-n"><b>${dd >= 0 ? 'D-' + dd : 'D+' + -dd}</b><span>${c.lastUp[0]} 이후 ${Math.round(gone * 100)}%</span></div></div>
     <div class="ds-ddt">${J0.next.date} 예상<br><span>${J0.next.note}</span></div></div>
    <div class="ds-lab" style="margin-top:16px">남은 기간 챙길 일</div>
    <ul class="ds-todo">${J0.todo.map(([d, t, ok]) => `<li><span class="ds-cb${ok ? ' ds-d' : ''}"></span><em>${d}</em>${t}</li>`).join('')}</ul>
   </section>
   <section class="ds-g"><div class="ds-glow"></div><div class="ds-lab">오늘의 한 줄 판단</div>
    <p class="ds-hl">${J0.headline.replace('{drop}', drop + '%')}</p>
    <div class="ds-sig"><span class="ds-av">PM</span>${J0.counter}</div>
    <div class="ds-kpis">
     <div class="ds-kpi"><div class="ds-k">스팀 동접 (${md(c.now[0])} ${(D.steam || []).slice(-1)[0]?.collected_at_kst?.slice(11, 16) || ''})</div><div class="ds-v">${n(c.now[1])}</div><div class="ds-s ${c.sep && c.now[1] < c.sep[1] ? 'ds-dn' : 'ds-up'}">${c.sep ? `${c.now[1] < c.sep[1] ? '▼' : '▲'} 9월 평균 대비 ${pct(c.now[1], c.sep[1])}%` : ''}</div></div>
     <div class="ds-kpi"><div class="ds-k">${+String(c.m2.month).slice(5)}월 비추천률</div><div class="ds-v ds-dn">${c.m2.negative_pct ?? '—'}%</div><div class="ds-s ${c.m2.negative_pct > c.m1.negative_pct ? 'ds-dn' : 'ds-up'}">${c.m1.month ? `${c.m2.negative_pct > c.m1.negative_pct ? '▲' : '▼'} ${+String(c.m1.month).slice(5)}월 ${c.m1.negative_pct}%보다 ${(c.m2.negative_pct - c.m1.negative_pct > 0 ? '+' : '') + (c.m2.negative_pct - c.m1.negative_pct).toFixed(1)}%p` : ''}</div></div>
     <div class="ds-kpi"><div class="ds-k">${c.lastUp[0]} 뒤 7일 비추천</div><div class="ds-v">${afterNeg.length}<small> / ${c.after.length}건</small></div><div class="ds-s ds-am">${afterNeg.length ? `${vet}건이 100시간+ 유저` : ''}</div></div>
     <div class="ds-kpi"><div class="ds-k">최근 리뷰에서 가장 많은 말</div><div class="ds-v" style="font-size:19px;padding-top:3px">${kwTop.name}</div><div class="ds-s ds-am">리뷰 100건당 ${kwTop.a.toFixed(0)}번</div></div>
    </div><div class="ds-rep" id="dsrep"></div></section>
  </div>
  <div class="ds-ins">
   <section class="ds-g ds-ic"><div class="ds-hd"><span class="ds-rk">1</span><span class="ds-tt">동접: 9월 이후 감소</span></div>
    <div class="ds-row"><span class="ds-num ds-dn">${drop}%</span>${spark()}</div>
    <div class="ds-sec">AI가 본 것</div><div class="ds-ai">월평균 동접 9월 ${n(c.sep?.[1] || 0)} → ${+c.last[0].slice(5)}월 ${n(c.last[1])}. ${c.lastUp[0]} 뒤에도 최근 7일 평균 ${n(Math.round(c.st.slice(-7).reduce((a, r) => a + r[1], 0) / Math.max(1, c.st.slice(-7).length)))}명.</div>
    <div class="ds-me"><span class="ds-lb">내 판단</span>${J0.me[0]}</div>${conf(3, '높음 · 월평균 동접 + 매일 수집')}</section>
   <section class="ds-g ds-ic"><div class="ds-hd"><span class="ds-rk">2</span><span class="ds-tt">반복 파밍 언급</span></div>
    <div class="ds-row"><span class="ds-num ds-am">${farm.a.toFixed(0)}%</span>${pair(farm.a, farm.b, '#e0a106', farm.a.toFixed(0) + '%', farm.b.toFixed(0) + '%')}</div>
    <div class="ds-sec">AI가 본 것</div><div class="ds-ai">최근 11일 리뷰 ${c.rec.length}건 중 ${farm.n}건이 파밍 이야기 (직전 한 달 ${farm.b.toFixed(0)}%).</div>
    <div class="ds-q">${J0.quotes[1][0]}<small>${J0.quotes[1][1]}</small></div>
    <div class="ds-me"><span class="ds-lb">내 판단</span>${J0.me[1]}</div>${conf(c.rec.length >= 60 ? 2 : 1, `${c.rec.length >= 60 ? '중간' : '낮음'} · 표본 ${c.rec.length}건`)}</section>
   <section class="ds-g ds-ic"><div class="ds-hd"><span class="ds-rk">3</span><span class="ds-tt">과금 언급 ${pay.x >= 1.5 ? '증가' : '추이'}</span></div>
    <div class="ds-row"><span class="ds-num ds-dn">×${pay.x.toFixed(1)}</span>${pair(pay.a, pay.b, '#ff7a59', pay.a.toFixed(1), pay.b.toFixed(1))}</div>
    <div class="ds-sec">AI가 본 것</div><div class="ds-ai">과금·패스 언급이 리뷰 100건당 ${pay.b.toFixed(1)} → ${pay.a.toFixed(1)}. 12/17 칼리버 유료 '윈터 패스'와 겹침. 1.4.5 할로윈 패스 때 비추천 +8.3%p.</div>
    <div class="ds-q">${J0.quotes[2][0]}<small>${J0.quotes[2][1]}</small></div>
    <div class="ds-me"><span class="ds-lb">내 판단</span>${J0.me[2]}</div>${conf(pay.n >= 20 ? 2 : 1, `${pay.n >= 20 ? '중간' : '낮음'} · ${pay.n}건${pay.n < 20 ? ' · 1주 더 지켜봄' : ''}`)}</section>
  </div>
  <div class="ds-bot">
   <section class="ds-g"><div class="ds-lab">동접과 업데이트 · 업데이트 뒤 7일 비추천 변화</div>
    <svg width="100%" viewBox="0 0 900 240" role="img" aria-label="월평균 동접과 업데이트 시점">${chart(c)}</svg>
    <div class="ds-src">월평균 동접(tracker.gg), 이번 달은 매일 밤 스팀 수집 평균 · 비추천 변화 = 업데이트 전 대비 7일 뒤 (%p)</div></section>
   <section class="ds-g"><div class="ds-lab">최근 늘어난 언급</div>
    <div class="ds-src" style="margin-top:4px">리뷰 100건당 언급 · 흰 눈금 = 직전 한 달</div>
    <div class="ds-kw">${c.kw.map(k => `<div class="ds-kr">${k.name}${bar(k.a, k.b, k.c)}<span class="ds-m ${k.x >= 2 ? 'ds-dn' : 'ds-am'}">×${k.x.toFixed(1)}</span></div>`).join('')}</div>
    <div class="ds-me" style="margin-top:14px;font-size:12.5px"><span class="ds-lb">내 판단</span>${J0.kwJudge}</div>
    <div class="ds-src">스팀 리뷰 다국어 키워드 · ${md(c.a0)}~ (${c.rec.length}건) vs ${md(c.b0)}~${md(c.b1)} (${c.pre.length}건)</div></section>
  </div>
  <section class="ds-g ds-loot" id="dsloot" aria-label="루터 슈터 경쟁작 비교" hidden></section>
 </div>
 <div class="ds-dwrap" id="dspl" hidden>${play()}</div>
 <div class="ds-dwrap" id="dsst" hidden><section class="ds-g ds-st" aria-label="Steam 순위"><p class="ds-src">불러오는 중…</p></section></div>
 <div class="ds-dwrap" id="dsnx" hidden></div></div>`;
  }

  // ---------- 주간 리포트를 코파일럿(워드 파일 저장) · 노션(글 복사) · 지라(다음 주 할 일 복사)로 가져가기
  // 키 없이 브라우저에서만 동작하고 아무것도 보내지 않는다. 누르면 이름 자리에 결과를 잠깐 보여 준다
  const ICON = {cop:'<svg viewBox="0 0 24 24" width="24" height="24" class="ds-lg" aria-hidden="true"><path d="M16.295 5.29l-0.242 0.986h-2.32c-1.721 0-3.22 1.197-3.638 2.902l-2.101 8.593H3.798c-2.44 0-4.229-2.342-3.637-4.761l2.106-8.612c0.557-2.274 2.556-3.87 4.85-3.87h5.54c2.44 0 4.23 2.343 3.638 4.761" fill="url(#cp0)"/><path d="M16.295 5.29l-0.242 0.986h-2.32c-1.721 0-3.22 1.197-3.638 2.902l-2.101 8.593H3.798c-2.44 0-4.229-2.342-3.637-4.761l2.106-8.612c0.557-2.274 2.556-3.87 4.85-3.87h5.54c2.44 0 4.23 2.343 3.638 4.761" fill="url(#cp1)"/><path d="M7.752 18.758l0.242-0.986h2.321c1.72 0 3.22-1.197 3.637-2.903l2.102-8.593h4.196c2.439 0 4.228 2.343 3.637 4.762l-2.107 8.611c-0.556 2.274-2.555 3.87-4.85 3.87h-5.54c-2.44 0-4.229-2.342-3.638-4.761" fill="url(#cp2)"/><path d="M7.752 18.758l0.242-0.986h2.321c1.72 0 3.22-1.197 3.637-2.903l2.102-8.593h4.196c2.439 0 4.228 2.343 3.637 4.762l-2.107 8.611c-0.556 2.274-2.555 3.87-4.85 3.87h-5.54c-2.44 0-4.229-2.342-3.638-4.761" fill="url(#cp3)"/><defs><radialGradient cx="0" cy="0" gradientTransform="matrix(-9.77133 19.8405 38.9403 15.7727 12.674 0.587)" gradientUnits="userSpaceOnUse" id="cp0" r="1"><stop offset=".25" stop-color="#109df2"/><stop offset=".72" stop-color="#aad445"/><stop offset=".97" stop-color="#ffd400"/></radialGradient><radialGradient cx="0" cy="0" gradientTransform="matrix(-9.94414 20.7959 24.6537 12.5336 21.948 4.756)" gradientUnits="userSpaceOnUse" id="cp2" r="1"><stop offset=".07" stop-color="#8c48ff"/><stop offset=".5" stop-color="#f2598a"/><stop offset=".9" stop-color="#ffb152"/></radialGradient><linearGradient gradientUnits="userSpaceOnUse" id="cp1" x1="8.275" x2="8.177" y1="0.534" y2="17.776"><stop stop-color="#3dcbff"/><stop offset=".25" stop-color="#0588f7" stop-opacity="0"/></linearGradient><linearGradient gradientUnits="userSpaceOnUse" id="cp3" x1="15.839" x2="15.829" y1="5.211" y2="9.907"><stop offset=".06" stop-color="#f8adfa"/><stop offset=".71" stop-color="#a86edd" stop-opacity="0"/></linearGradient></defs></svg>',no:'<svg viewBox="0 0 24 24" width="24" height="24" class="ds-lg" aria-hidden="true"><path fill="#fff" d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z"/></svg>',ji:'<svg viewBox="0 0 24 24" width="24" height="24" class="ds-lg" aria-hidden="true"><path fill="#2684ff" d="M11.571 11.513H0a5.218 5.218 0 0 0 5.232 5.215h2.13v2.057A5.215 5.215 0 0 0 12.575 24V12.518a1.005 1.005 0 0 0-1.005-1.005zm5.723-5.756H5.736a5.215 5.215 0 0 0 5.215 5.214h2.129v2.058a5.218 5.218 0 0 0 5.215 5.214V6.758a1.001 1.001 0 0 0-1.001-1.001zM23.013 0H11.455a5.215 5.215 0 0 0 5.215 5.215h2.129v2.057A5.215 5.215 0 0 0 24 12.483V1.005A1.001 1.001 0 0 0 23.013 0Z"/></svg>'};
  function report() {
    const box = $('dsrep'), date = B.weekly_date;
    if (!box || !B.weekly || !date) return;
    const due = addD(date, 7 - (new Date(day(date)).getUTCDay() + 6) % 7), todo = [];
    let cur = '';
    const page = `# TFD 주간 사업 리포트 · ${date}\n` + B.weekly.split('\n').map(l => {
      l = l.trim();
      const m = l.match(/^\*\*(.+?)\*\*\s*:?\s*(.*)$/);
      if (m) { cur = m[1]; return `\n## ${cur}${m[2] ? '\n' + m[2] : ''}`; }
      if (l.startsWith('- ') && cur.startsWith('다음 주 확인할 것')) { todo.push(`${l.slice(2)} (기한 ${due})`); return '- [ ] ' + l.slice(2); }
      return l;
    }).join('\n') + '\n\n원본: https://darudari.github.io/tfd-pm-workspace/#office';
    box.innerHTML = `<span class="ds-lab">주간 리포트 ${md(date)}</span>
      <a class="ds-to" href="weekly.docx?d=${date}" download="TFD_weekly_${date}.docx" aria-label="코파일럿: 리포트를 워드 파일로 저장">${ICON.cop}<b>코파일럿</b></a>
      <button class="ds-to" type="button" aria-label="노션: 리포트 글 복사">${ICON.no}<b>노션</b></button>
      <button class="ds-to" type="button" aria-label="지라: 다음 주 할 일 복사"${todo.length ? '' : ' disabled'}>${ICON.ji}<b>지라</b></button><span class="ds-say" role="status"></span>`;
    const [cop, no, ji] = box.querySelectorAll('.ds-to');
    const say = (el, t) => { const b = el.querySelector('b'), old = b.dataset.n || (b.dataset.n = b.textContent); b.textContent = t; box.querySelector('.ds-say').textContent = t; clearTimeout(el._t); el._t = setTimeout(() => { b.textContent = old; }, 2000); };
    const copy = (el, text) => el.addEventListener('click', () => navigator.clipboard.writeText(text).then(() => say(el, '복사했어요'), () => say(el, '복사 실패')));
    cop.addEventListener('click', () => say(cop, '저장했어요'));
    copy(no, page); copy(ji, todo.join('\n'));
  }

  // ---------- 루터 슈터 경쟁작 비교: 퍼스트 디센던트 고정 + 경쟁작 최대 4개 + 중앙값
  // 데이터: looter_games.json (scripts/looter_games.py가 하루 한 번, 공개 Steam 수치만). 고른 게임은 이 브라우저에만 남는다
  function loot(L) {
    const box = $('dsloot'), OURS = '2074920', MAX = 4, KEY = 'dash.loot';
    const us = L?.games?.find(g => g.id === OURS);
    if (!box || !us) return;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = v => v == null ? '–' : n(v), M = L.median, others = L.games.filter(g => g.id !== OURS), find = id => others.find(g => g.id === id), base = others.filter(g => g.reviews >= L.min_reviews);
    let pick = null;
    try { pick = JSON.parse(localStorage.getItem(KEY)); } catch {}
    pick = (Array.isArray(pick) ? pick : L.rivals).filter(find).slice(0, MAX);
    // 우리 게임 칸에는 전체 순위, 나머지 칸에는 우리 게임과의 차이를 작게 붙인다
    const rank = k => `${L.rated}개 중 ${base.filter(g => g[k] > us[k]).length + 1}위`;
    const times = (v, o) => { if (v == null || !o) return ''; const x = v / o; return x < .01 ? '우리의 1% 미만' : x < 1 ? `우리의 ${Math.round(x * 100)}%` : `우리의 ${x.toFixed(1)}배`; };
    const gap = v => { const d = v - us.pos; return v == null ? '' : d ? `우리보다 ${d > 0 ? '+' : ''}${d}%p` : '우리와 같음'; };
    const BIG = [['동접', 'ccu', num, v => times(v, us.ccu)], ['긍정률', 'pos', v => v == null ? '–' : v + '%', gap], ['리뷰 수', 'reviews', num, v => times(v, us.reviews)]];
    const SMALL = [['출시', g => g.date.slice(0, 7).replace('-', '.')], ['정가', g => g.price == null ? '–' : g.price ? '₩' + n(g.price) : '무료'], ['특징', g => g.tags.filter(t => t !== '무료 플레이' && t !== '선정적 콘텐츠').slice(0, 3).join(', ')]];
    box.innerHTML = `<div class="ds-lab">루터 슈터 경쟁작 비교</div><div class="ds-ltw"></div>
     <div class="ds-lpk"><label for="dslq">경쟁작 고르기 <b></b></label><input type="search" id="dslq" placeholder="게임 이름 (한글·영어)" autocomplete="off"><div class="ds-chips"></div></div>
     <div class="ds-src">Steam 'Looter Shooter' 태그 게임 중 리뷰 ${n(L.min_reviews)}개 이상 ${L.rated}개의 중앙값·순위 · 동접은 모두 ${esc(L.built)} 즈음 Steam 값 (다른 플랫폼·런처 제외)</div>`;
    const table = box.querySelector('.ds-ltw'), chips = box.querySelector('.ds-lpk .ds-chips'), input = $('dslq');
    const drawTable = () => {
      const P = pick.map(find), blank = P.length < MAX ? '<td class="ds-lno"></td>' : '';
      const row = (h, cls, ours, cell, mid) => `<tr${cls}><th scope="row">${h}</th><td class="ds-lus">${ours}</td>${P.map(g => `<td>${cell(g)}</td>`).join('')}${blank}<td class="ds-lmd">${mid}</td></tr>`;
      const v = (big, sub) => `<b>${big}</b><small>${sub}</small>`;
      // 머리글을 th로 쓰면 app.js가 휴대폰에서 표를 카드로 바꿔 ×(빼기) 버튼이 사라진다. 옆으로 미는 표로 두려고 td를 쓴다
      table.innerHTML = `<table><thead><tr><td></td><td role="columnheader" class="ds-lus">퍼스트 디센던트</td>${P.map(g => `<td role="columnheader"><a href="https://store.steampowered.com/app/${g.id}/" target="_blank" rel="noopener">${esc(g.name)}</a><button type="button" data-id="${g.id}" aria-label="${esc(g.name)} 빼기">×</button></td>`).join('')}${blank && '<td role="columnheader" class="ds-lno">아래에서 추가</td>'}<td role="columnheader" class="ds-lmd">중앙값</td></tr></thead><tbody>
       ${BIG.map(([h, k, f, d]) => row(h, ' class="ds-lbig"', v(f(us[k]), rank(k)), g => v(f(g[k]), d(g[k])), v(f(M[k]), d(M[k])))).join('')}
       ${SMALL.map(([h, f]) => row(h, '', esc(f(us)), g => esc(f(g)), '')).join('')}</tbody></table>`;
    };
    const drawChips = () => {
      const q = input.value.trim().toLowerCase(), full = pick.length >= MAX;
      const list = others.filter(g => !pick.includes(g.id) && (!q || `${g.name} ${g.en || ''}`.toLowerCase().includes(q))).sort((a, b) => (b.ccu ?? 0) - (a.ccu ?? 0)).slice(0, 8);
      box.querySelector('.ds-lpk label b').textContent = `${pick.length}/${MAX}${full ? ' · 위에서 ×로 하나를 빼면 바꿀 수 있어요' : ''}`;
      chips.innerHTML = list.map(g => `<button type="button" class="ds-chip" data-id="${g.id}"${full ? ' disabled' : ''}>+ ${esc(g.name)}</button>`).join('') || `<span class="ds-src">맞는 게임이 없어요. 리뷰 ${L.pick_reviews}개 이상 루터 슈터만 나와요.</span>`;
    };
    box.addEventListener('click', e => {
      const id = e.target.closest('button[data-id]')?.dataset.id;
      if (!id) return;
      if (pick.includes(id)) pick = pick.filter(x => x !== id); else if (pick.length < MAX) { pick.push(id); input.value = ''; }
      try { localStorage.setItem(KEY, JSON.stringify(pick)); } catch {}
      drawTable(); drawChips(); input.focus({ preventScroll: true });
    });
    input.addEventListener('input', drawChips);
    drawTable(); drawChips();
    box.hidden = false;
  }

  // ---------- Steam 탭(#steam): 한국 게임 · 인기 순위 100위 · 인기 신작
  // 데이터: steam_games.json (steam_games.yml이 3시간마다 갱신, 공개 수치만). 여기서는 읽기만 한다
  const SHORT = 20, STEAM = [['kr', '한국 게임'], ['top', '인기 순위 100위'], ['new', '인기 신작']];
  function steam(T) {
    const box = document.querySelector('#dsst > section'), OURS = '2074920';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = v => v ? n(v) : '–', kr = g => g.tiers.includes('kr'), games = T.games.filter(g => g.status !== 'dropped');
    const LIST = {
      kr: games.filter(kr).sort((a, b) => a.soon - b.soon || (b.ccu_now || 0) - (a.ccu_now || 0)),
      top: games.filter(g => g.tiers.includes('top') && g.top_rank).sort((a, b) => a.top_rank - b.top_rank),
      new: games.filter(g => g.tiers.includes('new') && g.new_rank).sort((a, b) => a.new_rank - b.new_rank),
    };
    const NOTE = {
      kr: '한국 회사가 만들거나 배급하는 게임을 지금 동접이 많은 순으로 보여 줘요. 출시 예정작은 맨 아래에 있어요.',
      top: 'Steam이 발표하는 인기 순위 그대로예요. 순위는 하루 한 번 받아서 지금 동접 순서와 다를 수 있고, 게임으로 분류되지 않은 항목은 빠져 번호가 건너뛸 수 있어요.',
      new: `Steam 인기 신작 목록에서 출시 ${T.rules.new_days}일이 안 된 게임만 골랐어요. 번호는 그 목록의 순위예요.`,
    };
    const spark = g => {
      const v = (g.series || []).slice(-56).map(p => p[1]);
      if (v.length < 2 || !Math.max(...v)) return '–';
      const mx = Math.max(...v), mn = Math.min(...v);
      return `<svg width="96" height="26" viewBox="0 0 96 26" aria-hidden="true"><polyline points="${v.map((q, i) => `${(2 + i * 92 / (v.length - 1)).toFixed(1)},${(23 - (q - mn) / (mx - mn || 1) * 20).toFixed(1)}`).join(' ')}"/></svg>`;
    };
    const move = g => {
      if (!(g.last_week_rank > 0)) return '<span class="ds-am">새로 진입</span>';
      const d = g.last_week_rank - g.top_rank;
      return d ? `<span class="${d > 0 ? 'ds-up' : 'ds-dn'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}</span>` : '그대로';
    };
    const when = g => g.soon ? `${esc(g.release_text || '미정')} 예정` : esc((g.release || '').replace(/-/g, '.')) || '–';
    // 수집을 시작한 지 7일이 안 됐으면 시작일을 밝힌다
    const start = T.games.reduce((m, g) => g.first_seen && g.first_seen < m ? g.first_seen : m, T.today), since = start > addD(T.today, -7) ? start : '';
    let tab = 'kr', all = false;
    box.innerHTML = `<div class="ds-sth"><div class="ds-dtabs" role="group" aria-label="목록 고르기">${STEAM.map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('')}</div>
      <input type="search" placeholder="게임·회사 이름" aria-label="게임·회사 이름으로 찾기" autocomplete="off"></div>
     <p class="ds-stn"></p><div class="ds-stw"></div><button type="button" class="ds-to ds-more"></button>
     <div class="ds-src">Steam 공개 수치 · 동접은 3시간마다 수집 (마지막 ${esc(T.built)}) · 흐름은 최근 7일${since ? `(${md(since)}부터 수집)` : ''} · 다른 플랫폼·런처 이용자는 빠져 있어요</div>`;
    const input = box.querySelector('input'), more = box.querySelector('.ds-more');
    const draw = () => {
      const q = input.value.trim().toLowerCase(), L = LIST[tab].map((g, i) => [g, tab === 'kr' ? (g.soon ? '–' : i + 1) : g[tab + '_rank']])
        .filter(([g]) => !q || [g.name, g.name_en, g.dev, g.pub, g.kr_why].join(' ').toLowerCase().includes(q));
      const shown = all || q ? L : L.slice(0, SHORT);
      box.querySelectorAll('[data-k]').forEach(b => { const on = b.dataset.k === tab; b.classList.toggle('ds-on', on); b.setAttribute('aria-pressed', on); });
      box.querySelector('.ds-stn').textContent = NOTE[tab];
      // 비교표와 같은 이유로 머리글에 th를 쓰지 않는다 (app.js가 휴대폰에서 th 표를 카드로 바꾼다)
      const head = ['순위', '게임', '지금 동접', '동접 흐름', '24시간 최고', tab === 'top' ? '지난주 대비' : '출시일', '리뷰 긍정률'];
      box.querySelector('.ds-stw').innerHTML = shown.length ? `<table><thead><tr>${head.map(h => `<td role="columnheader">${h}</td>`).join('')}</tr></thead><tbody>${shown.map(([g, rank]) => `<tr${g.appid === OURS ? ' class="ds-us"' : ''}><td>${rank}</td>
        <td><a href="https://store.steampowered.com/app/${encodeURIComponent(g.appid)}/" target="_blank" rel="noopener">${esc(g.name)}</a>${tab !== 'kr' && kr(g) ? '<i>한국 게임</i>' : tab !== 'top' && g.top_rank ? `<i>인기 ${g.top_rank}위</i>` : ''}<small>${esc([kr(g) && g.kr_why || g.dev, g.group !== '기타' && g.group].filter(Boolean).join(' · '))}</small></td>
        <td><b>${g.soon && tab === 'kr' ? '출시 전' : num(g.ccu_now)}</b></td><td>${spark(g)}</td><td>${num(g.peak24)}</td><td>${tab === 'top' ? move(g) : when(g)}</td><td>${g.reviews?.pos == null ? '–' : Math.round(g.reviews.pos) + '%'}</td></tr>`).join('')}</tbody></table>` : '<p class="ds-stn">맞는 게임이 없어요.</p>';
      more.hidden = shown.length === L.length;
      more.textContent = `나머지 ${L.length - shown.length}개 더 보기`;
    };
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-k]');
      if (b) { tab = b.dataset.k; all = false; draw(); } else if (e.target === more) { all = true; draw(); }
    });
    input.addEventListener('input', draw);
    draw();
  }

  // ---------- 넥슨 탭(#nexon): 다른 넥슨 게임의 업데이트·이벤트·캐시샵 운영과 마비노기 경매장
  // 데이터: nexon_games.json (scripts/nexon_games.py가 하루 한 번, 넥슨 오픈 API). 열쇠가 등록된 게임만 나오고, 하나도 없으면 탭도 없다
  function nexon(games) {
    const box = $('dsnx'), KIND = [['update', '업데이트'], ['event', '이벤트'], ['shop', '캐시샵']], FULL = 20;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const live = games.filter(g => g.update), mabi = games.find(g => g.cats);
    // 최근 1년 동안 업데이트 글이 올라온 날 사이의 간격(가운데 값)
    const pace = dates => {
      const d = [...new Set(dates)].filter(x => x > addD(today, -365)).sort(), g = d.slice(1).map((x, i) => (day(x) - day(d[i])) / 864e5).sort((a, b) => a - b), m = g.length >> 1;
      return g.length < 2 ? '–' : `${Math.round(g.length % 2 ? g[m] : (g[m - 1] + g[m]) / 2)}일`;
    };
    const last = dates => { const d = dates.filter(Boolean).sort().pop(); return d ? `${md(d)}<small>${Math.max(0, Math.round((day(today) - day(d)) / 864e5))}일 전</small>` : '–'; };
    const on = x => x.always || ((!x.start || x.start <= today) && (!x.end || x.end >= today));
    // API가 최근 20개까지만 주므로, 20개가 모두 진행 중이면 '20개 이상'이다
    const count = L => { if (!L) return '–'; const k = L.filter(on).length; return k >= FULL ? `${FULL}개 이상` : `${k}개`; };
    const term = x => x.always ? '상시' : x.end ? `${x.start ? md(x.start) : ''} ~ ${md(x.end)}` : x.date ? md(x.date) : '–';
    const row = (name, dates, ev, shop, us) => `<tr${us ? ' class="ds-us"' : ''}><td>${name}</td><td>${last(dates)}</td><td><b>${pace(dates)}</b></td><td>${ev}</td><td>${shop}</td></tr>`;
    const tfd = (D.updates || []).map(u => u[1]);
    const table = (cls, head, rows) => `<div class="ds-stw"><table class="${cls}"><thead><tr>${head.map(h => `<td role="columnheader">${h}</td>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
    const gold = v => v >= 1e8 ? `${n(Math.round(v / 1e8))}억` : v >= 1e4 ? `${n(Math.round(v / 1e4))}만` : n(v);
    box.innerHTML = (live.length ? `<section class="ds-g ds-st" aria-label="넥슨 게임 운영 비교"><div class="ds-lab">넥슨 게임 운영 비교</div>
      ${table('ds-nxc', ['게임', '최근 업데이트', '업데이트 간격', '진행 중 이벤트', '판매 중 캐시샵'], row('퍼스트 디센던트', tfd, '–', '–', 1) + live.map(g => row(esc(g.name), g.update.map(x => x.date), count(g.event), count(g.shop))).join(''))}
      <div class="ds-src">간격 = 최근 1년 업데이트 글이 올라온 날 사이의 가운데 값 (퍼스트 디센던트는 큰 업데이트만) · 이벤트·캐시샵은 최근 ${FULL}개 글 기준 · – 는 모으지 않는 값</div></section>
     <section class="ds-g ds-st" aria-label="게임별 공지"><div class="ds-sth"><div class="ds-dtabs" role="group" aria-label="게임 고르기">${live.map(g => `<button type="button" data-g="${g.id}">${esc(g.name)}</button>`).join('')}</div>
      <div class="ds-dtabs" role="group" aria-label="종류 고르기">${KIND.map(([k, t]) => `<button type="button" data-k="${k}">${t}</button>`).join('')}</div></div><div class="ds-nxl"></div></section>` : '')
     + (mabi ? `<section class="ds-g ds-st" aria-label="마비노기 경매장"><div class="ds-lab">마비노기 경매장 · 1시간 거래</div>
      <p class="ds-stn"><b>${n(mabi.trades)}건${mabi.partial ? ' 이상' : ''}</b> · ${gold(mabi.gold)} 골드 (${esc(mabi.at)} 기준)</p><div class="ds-nxm">
      ${table('ds-nxc', ['거래 금액이 큰 종류', '거래', '금액(골드)'], mabi.cats.map(c => `<tr><td>${esc(c[0])}</td><td>${n(c[1])}</td><td><b>${gold(c[2])}</b></td></tr>`).join(''))}
      ${table('ds-nxc', ['많이 거래된 아이템', '거래', '개당 가격(가운데 값)'], mabi.items.map(c => `<tr><td>${esc(c[0])}</td><td>${n(c[1])}</td><td><b>${gold(c[2])}</b></td></tr>`).join(''))}</div>
      <div class="ds-src">마비노기는 공지 API가 없어 경매장 거래를 봐요. 거래한 유저 정보는 받지 않아요</div></section>` : '')
     + `<p class="ds-src">Data based on NEXON Open API · 하루 한 번 수집이라 바뀐 공지가 늦게 반영될 수 있어요. 정확한 내용은 각 게임 홈페이지에서 확인해 주세요</p>`;
    if (!live.length) return;
    let g = live[0], kind = 'update';
    const draw = () => {
      if (!g[kind]) kind = 'update';
      box.querySelectorAll('[data-g],[data-k]').forEach(b => { const cur = b.dataset.g ? b.dataset.g === g.id : b.dataset.k === kind; b.classList.toggle('ds-on', cur); b.setAttribute('aria-pressed', cur); if (b.dataset.k) b.hidden = !g[b.dataset.k]; });
      const L = kind === 'update' ? g[kind] : g[kind].filter(on);
      box.querySelector('.ds-nxl').innerHTML = (L.length ? table('ds-nxc ds-nxn', ['제목', kind === 'update' ? '올라온 날' : '기간'], L.map(x => `<tr><td>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)}</td><td>${kind === 'update' ? md(x.date) : term(x)}</td></tr>`).join('')) : '<p class="ds-stn">지금 진행 중인 항목이 없어요.</p>') + `<div class="ds-src">마지막 수집 ${esc(g.at)}</div>`;
    };
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.g) g = live.find(x => x.id === b.dataset.g); else kind = b.dataset.k;
      draw();
    });
    draw();
  }

  // ---------- 대시보드 ↔ Steam ↔ 넥슨: 위쪽 메뉴는 그대로 두고 아래 내용만 바꾼다
  let asked = false;
  const pane = () => {
    const st = $('dsst'), nx = $('dsnx'), on = location.hash === '#steam';
    if (!st) return;
    const cur = on ? st : location.hash === '#nexon' && NX.length ? nx : location.hash === '#play' ? $('dspl') : location.hash === '#fdpm' ? $('dsfd') : $('dsbm');
    view.querySelectorAll('.ds-dwrap').forEach(w => { w.hidden = w !== cur; });
    if (cur === nx && !nx.innerHTML) nexon(NX);
    view.querySelectorAll('nav.ds-dtabs a').forEach(a => {
      const cur = a.getAttribute('href') === location.hash;
      a.classList.toggle('ds-on', cur);
      if (cur) { a.setAttribute('aria-current', 'page'); a.parentNode.scrollLeft = a.offsetLeft - a.parentNode.offsetLeft - 40; } else a.removeAttribute('aria-current');
    });
    if (!on || asked) return;
    asked = true;
    fetch('steam_games.json').then(r => r.json()).then(steam).catch(() => { asked = false; st.querySelector('section').innerHTML = '<p class="ds-src">Steam 데이터를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>'; });
  };

  // ---------- 화면 전환: 다른 라우터들(app·biz·office)보다 늦게 돌아 다른 화면을 숨긴다
  const route = () => {
    const on = ['#dash', '#play', '#fdpm', '#steam', '#nexon'].includes(location.hash);
    view.hidden = !on;
    if (!on) return;
    document.querySelectorAll('main > section').forEach(s => { if (s !== view) s.hidden = true; });
    document.querySelector('.app')?.classList.add('nochat');
    const back = $('ofback'); if (back) back.hidden = true;
    window.scrollTo(0, 0);
    if (!done) { done = true; load().then(render).then(() => { pane(); report(); }).then(() => { fetch('looter_games.json').then(r => r.json()).then(loot).catch(() => {}); }).catch(() => { view.innerHTML = '<p style="padding:24px">데이터를 불러오지 못했어요.</p>'; }); } else pane();
  };
  addEventListener('hashchange', () => setTimeout(route, 60));
  setTimeout(route, 60);
})();

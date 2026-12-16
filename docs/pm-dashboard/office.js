// 오피스 탭: 3D 사무실에서 비서 "PM될래요" 한 명이 책상에 앉아 타자 치는 장면 (three.js, 모양만)
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

const $ = id => document.getElementById(id);
const view = $('view-office'), cv = $('ofcv');
if (view && cv) {
  // ---------- 화면 전환 (다른 탭 라우터들보다 늦게 돌아 다른 화면을 숨김)
  const route = () => {
    const on = location.hash === '#office';
    view.hidden = !on;
    $('tab-office').setAttribute('aria-current', on ? 'page' : 'false');
    if (on) {
      document.querySelectorAll('main > section').forEach(s => { if (s !== view) s.hidden = true; });
      document.querySelectorAll('nav.side a[id^="tab-"]').forEach(a => { if (a.id !== 'tab-office') a.setAttribute('aria-current', 'false'); });
      document.querySelector('.app')?.classList.add('nochat');
      start();
    }
  };
  addEventListener('hashchange', () => setTimeout(route, 30));
  setTimeout(route, 30);

  // ---------- 시계 (한국 시간)
  const tick = () => { const c = $('ofclock'); if (c) c.textContent = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Seoul' }); };
  tick(); setInterval(tick, 20000);

  // ---------- 비서 "PM될래요": 실제 데이터로 말풍선·점검 카드 채우기
  const J = id => { try { return JSON.parse($(id)?.textContent || '{}'); } catch { return {}; } };
  const D = J('dash-data'), B = J('biz-data');
  const n = v => Number(v).toLocaleString('ko-KR');
  const md = s => { const [, m, d] = String(s).slice(0, 10).split('-'); return `${+m}/${+d}`; };
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const kday = off => new Date(Date.now() + off * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
  const today = kday(0), tmr = kday(1);
  const iga = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? '이' : '가'; };
  const nodes = D.pipeline?.nodes || [];
  const STAT = { stale: '늦어지고 있어요', failed: '끊겼어요', off: '꺼져 있어요' };
  const issues = nodes.filter(x => x.status && x.status !== 'ok' && x.status !== 'off');
  (D.last_run?.errors || []).forEach(e => issues.push({ label: '마지막 수집', status: 'failed', note: String(e) }));
  // 데이터가 하루 넘게 안 바뀌면 그것도 문제
  const builtAt = D.pipeline?.checked_at_kst || D.built;
  const hrs = builtAt ? (Date.now() - new Date(builtAt.replace(' ', 'T') + '+09:00')) / 36e5 : 0;
  if (hrs > 30) issues.unshift({ label: '대시보드 갱신', status: 'stale', note: `${Math.floor(hrs)}시간째 새 데이터가 없어요`, fix: 'GitHub Actions의 daily-collect 실행 기록 확인' });

  const lines = [];
  issues.forEach(x => lines.push({ w: 1, t: `${x.label}${iga(x.label)} ${STAT[x.status] || '이상해요'}. 오른쪽 스레드에 적어뒀어요` }));
  const st = (D.steam || []).at(-1);
  if (st?.current_players) lines.push({ t: `지금 동접 ${n(st.current_players)}명이에요 (${md(st.date)} 수집)` });
  const neg = /7일 비추천 ([\d.]+%)\((\d+)건\)/.exec(D.tiles?.summary || '');
  if (neg) lines.push({ t: `최근 7일 리뷰 비추천은 ${neg[1]}예요 (${neg[2]}건)` });
  const up = (D.updates || []).at(-1), rk = B.risk?.latest;
  if (up) lines.push({ t: `최신 업데이트는 ${up[0]} (${md(up[1])})` + (rk?.version === up[0] ? `, 위험도 ${rk.level} 예상이에요` : '이에요') });
  const cal = (B.warroom?.calendar || []).filter(c => c.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  if (cal[0]) { const d0 = cal[0].date, same = cal.filter(c => c.date === d0).map(c => c.name.replace(/ \(KST\)/, '')); lines.push({ t: `${d0 === today ? '오늘' : d0 === tmr ? '내일' : md(d0)} 일정: ${same.join(' · ')}` }); }
  const cc = (B.ccu || []).at(-1);
  if (cc) lines.push({ t: `${+cc[0].slice(5)}월 평균 동접은 ${n(cc[1])}명이었어요` });
  if (D.live) lines.push({ t: D.live.lives?.length ? `지금 유튜브 라이브 ${D.live.lives.length}개 진행 중이에요` : `지금 진행 중인 TFD 라이브 방송은 없어요 (${(D.live.checked_at_kst || '').slice(11, 16)} 확인)` });
  const rc = B.lbx?.reco;
  if (rc?.descendant) lines.push({ t: `요즘 상위권은 ${rc.descendant}를 많이 써요 (${rc.battle})` });
  if (!issues.length && nodes.length) lines.push({ t: `자동 수집 ${nodes.length}개 모두 정상이에요` });

  const tag = $('oftag'), tagt = $('oftagt');
  let li = 0;
  const say = () => {
    if (!tag || !lines.length) return;
    tag.classList.add('fade');
    setTimeout(() => { const L = lines[li++ % lines.length]; tagt.textContent = L.t; tag.classList.toggle('warn', !!L.w); tag.classList.remove('fade'); }, 350);
  };
  setTimeout(() => { say(); setInterval(say, 6000); }, 2500); // 처음엔 '오늘 현황 확인 중…'

  const sb = $('ofst');
  if (sb) { sb.textContent = issues.length ? `확인 필요 ${issues.length}` : '모두 정상'; sb.classList.toggle('warn', !!issues.length); }
  const need = $('ofneed');
  if (need) need.innerHTML = issues.length
    ? `<p><span class="ofnb">확인 필요</span> PM될래요</p><p>자동 수집에 문제가 ${issues.length}개 있어요.</p><ul class="ofneed-list">${issues.map(x => `<li><b>${esc(x.label)}</b>: ${esc(STAT[x.status] || '이상')}${x.fix ? ` · ${esc(x.fix)}` : ''}</li>`).join('')}</ul><p><a href="#ops">AI 운영 센터에서 자세히 보기 →</a></p>`
    : `<p><span class="ofnb">수집 상태</span> PM될래요</p><p>자동 수집 ${nodes.length}개 모두 정상이에요. ${builtAt ? `(${md(builtAt)} ${builtAt.slice(11, 16)} 확인)` : ''}</p>`;
  const steps = $('ofsteps');
  if (steps) {
    const nx = cal.find(c => c.kind === 'patch');
    steps.innerHTML = [
      ['done', '자동 수집 확인', issues.length ? `문제 ${issues.length}개 발견` : `${nodes.length}개 모두 정상`],
      ['done', '오늘 현황 정리', '동접 · 리뷰 · 라이브 방송'],
      ['now', nx ? '다음 패치 지켜보기' : '업데이트 반응 지켜보기', nx ? `${nx.name.replace(/ \(KST\)/, '')} · ${md(nx.date)}` : (up ? `${up[0]} 이후 리뷰` : '')],
      ['', '주간 리포트', '매주 월요일 아침'],
    ].map(([c, b, s]) => `<li class="${c}"><b>${b}</b><small>${esc(s)}</small>${c === 'now' ? '<span class="ofpb"><i></i></span>' : ''}</li>`).join('');
  }


  // ---------- 왼쪽 방 목록 · 오른쪽 상세/결과/스레드
  const pct = (a, b) => `${a >= b ? '+' : ''}${((a / b - 1) * 100).toFixed(1)}%`;
  const prev = (B.ccu || []).at(-2);
  const ccuMonth = cc ? `${+cc[0].slice(5)}월 ${n(cc[1])}명` : '—';
  const posPct = st?.total_reviews ? `${(st.total_positive / st.total_reviews * 100).toFixed(1)}%` : '—';
  const rv = Object.entries(B.last30 || {}).sort((a, b) => b[1] - a[1]);
  const lv = D.live?.lives?.length || 0, streams = D.stream?.streams || [];
  const wk = /한 줄 요약\**:?\s*(.+)/.exec(B.weekly || '');
  const ROOMS = [
    { id: 'lounge', ic: '🏠', name: '홈', sum: st ? `지금 동접 ${n(st.current_players)}명` : '—',
      rows: [['지금 동접', st ? `${n(st.current_players)}명` : '—', st ? `${md(st.date)} ${String(st.collected_at_kst).slice(11, 16)} 수집` : ''],
             ['최근 7일 비추천', neg ? neg[1] : '—', neg ? `리뷰 ${neg[2]}건` : ''],
             ['Steam 전체 추천', posPct, st ? `리뷰 ${n(st.total_reviews)}건` : ''],
             ['최신 업데이트', up ? up[0] : '—', up ? `${md(up[1])} 적용` : '']] },
    { id: 'biz', ic: '₩', name: '사업 KPI', sum: cc ? `${ccuMonth} 평균 동접` : '—',
      rows: [['월 평균 동접', ccuMonth, cc && prev ? `전월 대비 ${pct(cc[1], prev[1])}` : ''],
             ['최근 30일 평균 동접', B.last30?.TFD ? `${n(B.last30.TFD)}명` : '—', 'Steam 기준'],
             ['이번 주 판단', wk ? wk[1].replace(/\*\*/g, '') : '—', B.weekly_date ? `${md(B.weekly_date)} 리포트` : '']] },
    { id: 'overview', ic: '◎', name: '업데이트 분석', sum: up ? `최신 ${up[0]} · 위험 ${rk?.level || '—'}` : '—',
      rows: [['최신 업데이트', up ? up[0] : '—', up ? `${md(up[1])} 적용` : ''],
             ['예상 위험도', rk ? `${rk.level} (+${rk.predicted_pp}%p)` : '—', '패치노트로 본 비추천 변화 예상'],
             ['다음 패치', cal.find(c => c.kind === 'patch') ? md(cal.find(c => c.kind === 'patch').date) : '—', cal.find(c => c.kind === 'patch')?.name.replace(/ \(KST\)/, '') || ''],
             ['마지막으로 잰 업데이트', D.measured ? `${D.measured.version} · ${D.measured.change7_pp >= 0 ? '+' : ''}${D.measured.change7_pp}%p` : '—', '7일 비추천 변화']] },
    { id: 'stream', ic: '▶', name: '유튜브 반응', sum: lv ? `라이브 ${lv}개 진행 중` : '지금 라이브 없음',
      rows: [['지금 라이브', `${lv}개`, D.live?.checked_at_kst ? `${String(D.live.checked_at_kst).slice(11, 16)} 확인` : ''],
             ['분석한 방송', `${streams.length}개`, '채팅 반응 분석'],
             ['채팅 수 합계', `${n(streams.reduce((s, x) => s + (x.chats || 0), 0))}개`, '분석한 방송 기준']] },
    { id: 'games', ic: '▦', name: '경쟁작 분석', sum: rv.length ? `TFD ${rv.findIndex(r => r[0] === 'TFD') + 1}위 / ${rv.length}개` : '—',
      rows: rv.map(([g, v], i) => [`${i + 1}. ${g}`, `${n(v)}명`, g === 'TFD' ? '우리 게임' : '']) },
  ];
  ROOMS.at(-1).rows.unshift(['최근 30일 평균 동접', '', '']);
  let room = 'lounge', tab = 'd';
  const rbox = $('ofrooms'), pd = $('ofp-d');
  const draw = () => {
    if (rbox) rbox.innerHTML = ROOMS.map(r => `<button type="button" class="ofroom${r.id === room ? ' on' : ''}" data-r="${r.id}"><span class="ofi">${r.ic}</span><div><b>${r.name}</b><small>${esc(r.sum)}</small></div></button>`).join('');
    const R = ROOMS.find(r => r.id === room);
    if (pd && R) pd.innerHTML = `<div class="ofcard"><p class="ofkt">${R.ic} ${R.name}</p>${R.rows.map(([k, v, s]) => v === '' ? `<p class="ofsub">${esc(k)}</p>` : `<div class="ofkv${String(v).length > 14 ? ' wide' : ''}"><span>${esc(k)}</span><b>${esc(v)}</b>${s ? `<small>${esc(s)}</small>` : ''}</div>`).join('')}<a class="ofgo" href="#${R.id}">${R.name} 전체 보기 →</a></div>`;
    document.querySelectorAll('#view-office .oftabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    drawThread?.();
    ['d', 'r', 's'].forEach(k => { const p = $('ofp-' + k); if (p) p.hidden = k !== tab; });
  };
  rbox?.addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) { room = b.dataset.r; draw(); } });
  document.querySelector('#view-office .oftabs')?.addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; draw(); } });
  $('ofsched')?.addEventListener('click', () => { room = 'overview'; tab = 'd'; draw(); });
  const pr = $('ofp-r');
  if (pr) {
    const body = String(B.weekly || '').split('\n').filter(l => l.trim()).slice(0, 14).map(l => {
      const t = esc(l.replace(/^\s*-\s*/, '')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      return /^\s*-/.test(l) ? `<li>${t}</li>` : `<p>${t}</p>`;
    }).join('').replace(/(<li>.*?<\/li>)+/g, m => `<ul class="ofneed-list">${m}</ul>`);
    pr.innerHTML = `<div class="ofcard"><p class="ofkt">📨 이번 주 리포트 ${B.weekly_date ? `· ${md(B.weekly_date)}` : ''}</p><div class="ofrep">${body || '<p>아직 리포트가 없어요.</p>'}</div><a class="ofgo" href="#biz">사업 KPI에서 전체 보기 →</a></div>`;
  }
  const sc = $('ofschedt');
  if (sc && cal[0]) { const d0 = cal[0].date; sc.textContent = `${d0 === today ? '오늘' : d0 === tmr ? '내일' : md(d0)} ${cal.filter(c => c.date === d0).map(c => c.name.replace(/ \(KST\)/, '')).join(' · ')}`; }
  // ---------- 스레드: 고른 방마다 PM될래요 메모 + 그 방에 쓰는 데이터 수집 상태
  const NODE = Object.fromEntries(nodes.map(x => [x.id, x]));
  const stl = (D.steam || []), st0 = stl.at(-2);
  const nxp = cal.find(c => c.kind === 'patch');
  const dayWord = d => d === today ? '오늘' : d === tmr ? '내일' : md(d);
  const rexp = (B.ai?.timing?.rival_expected || []).filter(r => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const rec = (B.ai?.timing?.recommend || [])[0];
  const THREAD = {
    lounge: { src: ['steam_ccu', 'steam_reviews', 'steam_news'], memo: [
      st ? `오늘 수집한 동접은 ${n(st.current_players)}명이에요.${st0 ? ` 직전 수집(${md(st0.date)})은 ${n(st0.current_players)}명이었어요. 수집 시각마다 차이가 커서 하루 값만으로는 판단하지 않아요.` : ''}` : '',
      neg ? `최근 7일 리뷰 비추천은 ${neg[1]}예요 (${neg[2]}건).` : '',
      nxp ? `${dayWord(nxp.date)} ${nxp.name.replace(/ \(KST\)/, '')}가 있어요. 이후 7일 리뷰를 따로 지켜볼게요.` : ''] },
    biz: { src: ['steam_ccu', 'actions'], memo: [
      wk ? `이번 주 판단: ${wk[1].replace(/\*\*/g, '')}` : '',
      cc && prev ? `${+cc[0].slice(5)}월 평균 동접 ${n(cc[1])}명, 전월보다 ${pct(cc[1], prev[1])}예요.` : '',
      cal.find(c => c.kind === 'sale' && c.date >= today) ? `다음 판매 일정: ${dayWord(cal.find(c => c.kind === 'sale' && c.date >= today).date)} ${cal.find(c => c.kind === 'sale' && c.date >= today).name}.` : ''] },
    overview: { src: ['steam_reviews', 'steam_news', 'summary', 'stats'], memo: [
      up && rk ? `${up[0]}는 패치노트로 보면 위험도 ${rk.level}이에요 (비추천 +${rk.predicted_pp}%p 예상).` : '',
      D.measured ? `마지막으로 실제로 잰 ${D.measured.version}는 7일 비추천이 ${D.measured.change7_pp >= 0 ? '+' : ''}${D.measured.change7_pp}%p 변했어요.` : '',
      nxp ? `다음 패치는 ${dayWord(nxp.date)}예요. 7일치 리뷰가 쌓이면 바로 잴게요.` : ''] },
    stream: { src: [], memo: [
      D.live ? (lv ? `지금 TFD 라이브 ${lv}개가 진행 중이에요.` : `지금 진행 중인 TFD 라이브는 없어요.`) + (D.live.checked_at_kst ? ` (${String(D.live.checked_at_kst).slice(11, 16)} 확인)` : '') : '',
      streams.length ? `최근 방송 ${streams.length}개의 채팅 ${n(streams.reduce((s, x) => s + (x.chats || 0), 0))}개를 분석했어요.` : '',
      '업데이트 후 7일 동안은 방송 채팅을 더 자주 모아요.'] },
    games: { src: ['rivals', 'bungie', 'rival_rep'], memo: [
      rv.length ? `최근 30일 평균 동접은 TFD가 ${rv.length}개 중 ${rv.findIndex(r => r[0] === 'TFD') + 1}위예요.` : '',
      rexp ? `다음 경쟁작 업데이트 예상: ${rexp.game} ${md(rexp.date)} (지난 간격으로 추정).` : '',
      rec ? `겹치지 않는 업데이트 날짜 후보는 ${md(rec.date)}(${rec.weekday})예요.` : ''] },
  };
  const ps = $('ofp-s');
  const drawThread = () => {
    if (!ps) return;
    const R = ROOMS.find(r => r.id === room), T = THREAD[room] || { src: [], memo: [] };
    const bad = T.src.map(id => NODE[id]).filter(x => x && x.status !== 'ok');
    const memo = [...bad.map(x => `⚠ ${x.label}${iga(x.label)} ${STAT[x.status] || '이상해요'}. ${x.fix || ''}`), ...T.memo.filter(Boolean)];
    const time = builtAt ? builtAt.slice(11, 16) : '';
    ps.innerHTML = `<div class="ofcard"><p class="ofkt">${R.ic} ${R.name} 스레드</p>${memo.map(m => `<div class="ofmsg${m.startsWith('⚠') ? ' warn' : ''}"><p class="ofwho">PM될래요 <small>${time}</small></p><p>${esc(m)}</p></div>`).join('')}</div>`
      + (T.src.length ? `<h4 class="ofh">이 방 데이터 수집</h4><div class="ofcard">${T.src.map(id => NODE[id]).filter(Boolean).map(x => `<div class="ofnode"><i class="${x.status === 'ok' ? 'ok' : 'bad'}">${x.status === 'ok' ? '✓' : '!'}</i><span>${esc(x.label)}</span><small>${esc(String(x.last || '').slice(5, 10).replace('-', '/'))}</small></div>`).join('')}</div>` : '');
  };
  draw();

  let started = false;
  function start() {
    if (started) return; started = true;
    const stage = cv.parentElement;
    const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const cam = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 100);
    cam.position.set(10, 8.6, 10); cam.lookAt(0, 0.7, 0);

    scene.add(new THREE.HemisphereLight(0xffffff, 0xdfe3ea, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(6, 12, 4); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
    sun.shadow.radius = 6; sun.shadow.bias = -0.0005;
    scene.add(sun);

    const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0, ...o });
    const add = (geo, m, x, y, z, parent = scene) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
    const rbox = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 4, r);
    const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 16);
    const sph = r => new THREE.SphereGeometry(r, 32, 24);

    // 바닥 판
    const white = mat(0xf7f8fa), light = mat(0xeceef2), mid = mat(0xd5d9e0);
    add(rbox(6.0, 0.5, 6.0, 0.22), white, 0, -0.25, 0);
    // 책상·의자·사람 묶음: 사람이 카메라 쪽(대각선)을 보고 앉아 얼굴이 보이게
    const set = new THREE.Group(); scene.add(set); set.rotation.y = -0.55; set.position.set(-0.3, 0, -0.3);
    add(rbox(3.0, 0.04, 2.6, 0.02), mat(0xe8ebf1), 0.3, 0.02, 0, set); // 러그

    // 책상 (사람 앞, +x 쪽)
    const desk = new THREE.Group(); set.add(desk); desk.position.set(1.05, 0, 0);
    add(rbox(1.1, 0.1, 2.2, 0.05), white, 0, 1.12, 0, desk);
    [[-0.45, -0.98], [-0.45, 0.98], [0.45, -0.98], [0.45, 0.98]].forEach(([x, z]) => add(new THREE.CylinderGeometry(0.045, 0.045, 1.08, 12), mid, x, 0.54, z, desk));
    // 노트북 (화면이 사람 쪽을 봄, 낮아서 얼굴을 가리지 않음)
    add(rbox(0.5, 0.03, 0.72, 0.015), mat(0xdfe3ea), -0.12, 1.185, 0, desk);
    const lid = new THREE.Group(); desk.add(lid); lid.position.set(0.12, 1.2, 0); lid.rotation.z = -0.32;
    add(rbox(0.03, 0.48, 0.72, 0.015), mat(0xdfe3ea), 0.015, 0.24, 0, lid);
    const glow = add(new THREE.PlaneGeometry(0.64, 0.4), mat(0x9cc4ff, { emissive: 0x6fa3ff, emissiveIntensity: 0.6 }), -0.002, 0.25, 0, lid);
    glow.rotation.y = -Math.PI / 2;
    // 컵 · 작은 화분
    add(new THREE.CylinderGeometry(0.09, 0.08, 0.2, 20), mat(0xffb27a), 0.05, 1.27, 0.78, desk);
    add(new THREE.CylinderGeometry(0.11, 0.09, 0.16, 20), mat(0xffffff), 0.2, 1.25, -0.8, desk);
    add(sph(0.13), mat(0x7fc77a), 0.2, 1.4, -0.8, desk);

    // 의자 (사람 뒤)
    const chair = new THREE.Group(); set.add(chair); chair.position.set(-0.05, 0, 0);
    add(rbox(0.8, 0.14, 0.85, 0.07), mat(0xffd36e), 0, 0.68, 0, chair);
    add(rbox(0.14, 0.7, 0.8, 0.07), mat(0xffd36e), -0.4, 1.08, 0, chair);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 12), mid, 0, 0.36, 0, chair);
    add(new THREE.CylinderGeometry(0.4, 0.4, 0.06, 24), mid, 0, 0.08, 0, chair);

    // 큰 화분 · 서랍장
    add(new THREE.CylinderGeometry(0.32, 0.25, 0.55, 24), mat(0xf1f2f4), 1.8, 0.28, -2.1);
    const leaf = mat(0x7fc77a);
    [[0, 0.85, 0, 0.32], [0.18, 1.1, 0.1, 0.24], [-0.15, 1.05, -0.12, 0.26], [0.05, 1.32, -0.05, 0.2]].forEach(([x, y, z, r]) => add(sph(r), leaf, 1.8 + x, y, -2.1 + z));
    add(rbox(0.6, 0.8, 1.0, 0.05), white, -2.3, 0.4, 1.5);
    add(rbox(0.5, 0.02, 0.9, 0.01), light, -1.99, 0.55, 1.5);

    // ---------- 사람: 넓적한 큰 얼굴 · 큰 귀 · 동그란 눈 (말랑한 장난감 느낌)
    const toy = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.4, ...o });
    const skin = toy(0xf7b9a1), ear = toy(0xf2a68c), hairM = toy(0xe8763a, { roughness: 0.5 }), shirt = toy(0x6f9cff), pants = toy(0x45506a);
    const P = new THREE.Group(); set.add(P); P.position.set(0.05, 0.75, 0); P.rotation.y = -Math.PI / 2; // 책상(+x)을 봄
    // 몸 (짧고 통통하게)
    add(cap(0.27, 0.22), shirt, 0, 0.36, 0.02, P);
    [-0.14, 0.14].forEach(x => {
      const th = add(cap(0.11, 0.32), pants, x, 0.06, -0.22, P); th.rotation.x = Math.PI / 2;
      add(cap(0.1, 0.28), pants, x, -0.26, -0.42, P);
      add(rbox(0.17, 0.1, 0.26, 0.045), toy(0xffffff), x, -0.52, -0.5, P);
    });
    // 머리
    const head = new THREE.Group(); P.add(head); head.position.set(0, 1.0, 0);
    const face = add(sph(0.42), skin, 0, 0, 0, head); face.scale.set(1.28, 0.98, 1.02);
    [-1, 1].forEach(s => { // 귀
      const e = add(sph(0.17), ear, 0.55 * s, -0.02, 0.02, head); e.scale.set(0.75, 1, 0.9);
      const ei = add(sph(0.09), toy(0xe48f76), 0.6 * s, -0.02, -0.04, head); ei.scale.set(0.5, 0.9, 0.6);
    });
    const eyeW = toy(0xffffff, { roughness: 0.2 }), eyeB = toy(0x17181c, { roughness: 0.15, clearcoat: 1 });
    [-1, 1].forEach(s => { // 눈 · 눈썹
      const w = add(sph(0.125), eyeW, 0.14 * s, 0.02, -0.35, head); w.scale.set(1, 1.18, 0.55);
      add(sph(0.078), eyeB, 0.145 * s, 0.02, -0.405, head);
      add(sph(0.022), eyeW, 0.12 * s, 0.06, -0.45, head);
      const br = add(cap(0.016, 0.09), toy(0x5a3a2a), 0.15 * s, 0.2, -0.38, head); br.rotation.z = Math.PI / 2;
    });
    add(sph(0.035), toy(0xf26a3d), 0, -0.1, -0.415, head); // 코
    // 머리카락: 둥근 앞머리 + 위로 묶은 머리
    const cap1 = add(new THREE.SphereGeometry(0.45, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.34), hairM, 0, 0.06, 0.05, head); cap1.scale.set(1.22, 1, 1.04);
    [-0.16, 0.16].forEach(x => { const f = add(sph(0.15), hairM, x, 0.33, -0.2, head); f.scale.set(1.25, 0.62, 0.85); });
    add(sph(0.17), hairM, 0, 0.5, 0.06, head);
    add(sph(0.12), hairM, 0, 0.68, 0.1, head);
    // 팔 (어깨에서 노트북 쪽으로)
    const arms = [-1, 1].map(s => {
      const sh = new THREE.Group(); P.add(sh); sh.position.set(0.27 * s, 0.5, 0.02);
      const up = add(cap(0.08, 0.18), shirt, 0, -0.14, 0, sh); up.rotation.x = 0.35;
      const el = new THREE.Group(); sh.add(el); el.position.set(0, -0.26, -0.08);
      const fo = add(cap(0.072, 0.22), skin, 0, 0, -0.16, el); fo.rotation.x = Math.PI / 2;
      add(sph(0.085), skin, 0, 0, -0.34, el);
      sh.rotation.z = 0.1 * s; el.rotation.x = 0.05;
      return { el };
    });

    // ---------- 크기 맞춤 · 그리기
    const fit = () => {
      const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false);
      const a = w / h, hw = Math.max(2.7 * a, 4.3), hh = hw / a; // 바닥 판이 잘리지 않게 가로 기준으로 맞춤
      Object.assign(cam, { left: -hw, right: hw, top: hh + 0.3, bottom: -hh + 0.3 });
      cam.updateProjectionMatrix();
    };
    new ResizeObserver(fit).observe(stage); fit();

    // 닉네임은 머리 바로 위, 말풍선은 그 위에 (3D 머리 위치를 화면 좌표로 바꿔 따라감)
    const nameEl = $('ofname'), tagEl = $('oftag'), hp = new THREE.Vector3();
    const placeTag = () => {
      head.getWorldPosition(hp); hp.y += 1.02; hp.project(cam);
      const x = (hp.x + 1) / 2 * stage.clientWidth, y = (1 - hp.y) / 2 * stage.clientHeight;
      if (nameEl) { nameEl.style.left = x + 'px'; nameEl.style.top = y + 'px'; }
      if (tagEl) { tagEl.style.left = x + 'px'; tagEl.style.top = (y - 30) + 'px'; }
    };
    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      if (view.hidden) return;
      const t = clock.getElapsedTime();
      arms.forEach(({ el }, i) => { el.rotation.x = 0.05 + Math.max(0, Math.sin(t * 14 + i * 1.7)) * 0.12; });
      head.rotation.x = 0.12 + Math.sin(t * 1.3) * 0.03; head.rotation.y = Math.sin(t * 0.6) * 0.1;
      P.position.y = 0.75 + Math.sin(t * 2.6) * 0.008;
      glow.material.emissiveIntensity = 0.5 + Math.sin(t * 2) * 0.06;
      placeTag();
      renderer.render(scene, cam);
    });
  }
}

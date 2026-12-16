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
    const back = $('ofback'); if (back) back.hidden = on;
    if (on) {
      document.querySelectorAll('main > section').forEach(s => { if (s !== view) s.hidden = true; });
      document.querySelector('.app')?.classList.add('nochat');
      start();
    }
  };
  addEventListener('hashchange', () => setTimeout(route, 30));
  setTimeout(route, 30);

  // ---------- 비서 "PM될래요": 실제 데이터로 말풍선 채우기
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

  // ---------- 오른쪽 스레드: PM될래요 수집 상태 · 지금 하는 일
  const sb = $('ofst');
  if (sb) { sb.textContent = issues.length ? `확인 필요 ${issues.length}` : '모두 정상'; sb.classList.toggle('warn', !!issues.length); }
  const need = $('ofneedb');
  if (need) need.innerHTML = issues.length
    ? `<p>자동 수집에 문제가 ${issues.length}개 있어요.</p><ul class="ofneed-list">${issues.map(x => `<li><b>${esc(x.label)}</b>: ${esc(STAT[x.status] || '이상')}${x.fix ? ` · ${esc(x.fix)}` : ''}</li>`).join('')}</ul><p><a href="#ops">AI 운영 센터에서 자세히 보기 →</a></p>`
    : `<p>자동 수집 ${nodes.length}개 모두 정상이에요.</p>${builtAt ? `<p class="ofmut">${md(builtAt)} ${builtAt.slice(11, 16)} 확인</p>` : ''}`;
  // ---------- 왼쪽 둘째 칸: 다음 패치 리스크 (업데이트별 체크할 점)
  const rbx = $('ofrisk');
  if (rbx && rk) {
    const CHK = { '신규 콘텐츠': ['🏟️', '난이도·보상 반응'], '신규 캐릭터·무기': ['⚔️', '성능 밸런스 반응'], '시스템 개편': ['🛠️', '기존 빌드 불만'], '과금 추가·변경': ['💎', '가격·과금 반응'] };
    rbx.innerHTML = `<div class="ofrh"><h2>다음 패치 리스크</h2><span class="ofver">${esc(rk.version)} 업데이트</span></div>
      <p class="ofrp">7일 비추천 <b>${rk.predicted_pp > 0 ? '+' : ''}${rk.predicted_pp}%p</b> 예상</p>
      <ul class="ofrc">${(rk.major_changes || []).map(c => { const [e, w] = CHK[c.type] || ['📌', '유저 반응']; return `<li><span class="ofemo">${e}</span><div><b>${esc(c.target)}</b><small>${w}</small></div></li>`; }).join('')}</ul>`;
  } else if (rbx) rbx.hidden = true;
  // ---------- 가운데: 배너 제목 · 패치 분석 흐름
  const nxv = (cal.find(c => c.kind === 'patch')?.name.match(/\d+\.\d+\.\d+/) || [])[0];
  const bt = $('ofbt'); if (bt) bt.textContent = `시즌 4 · ${nxv || (rk ? rk.version : '')} 패치 분석`;
  // 배너 오른쪽 숫자 3개
  const dl = D.daily || [], since = up ? dl.filter(r => r[0] >= up[1]) : [];
  const negSince = since.reduce((t, r) => t + (+r[2] || 0), 0), allSince = since.reduce((t, r) => t + (+r[1] || 0) + (+r[2] || 0), 0);
  const stb = $('ofstats');
  if (stb) stb.innerHTML = [
    ['지금 동접', st?.current_players ? `${n(st.current_players)}명` : '—'],
    [up ? `${up[0]} 이후 비추천` : '비추천', allSince ? `${Math.round(negSince / allSince * 100)}%` : '—'],
    ['7일 비추천 예측', rk ? `${rk.predicted_pp > 0 ? '+' : ''}${rk.predicted_pp}%p` : '—'],
  ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  // 아래 상태 줄: 지금 하는 일
  const nx0 = cal.find(c => c.kind === 'patch');
  const bar = $('ofbar');
  if (bar) bar.innerHTML = `<span class="ofme">● PM될래요</span><b>${nx0 ? '다음 패치 지켜보기' : '업데이트 반응 지켜보기'}</b><span>${nx0 ? `${esc(nx0.name.replace(/ \(KST\)/, ''))} · ${md(nx0.date)}` : ''}</span><span class="ofok">${issues.length ? `수집 확인 필요 ${issues.length}` : `자동 수집 ${nodes.length}개 정상`}</span>`;
  // 3D 화면 위 핀 2개 (보드·노트북 옆)
  const pin1 = $('ofpin1'), pin2 = $('ofpin2');
  if (pin1) pin1.innerHTML = `<b>최근 30일 리뷰</b><span>${up ? `${up[0]} 이후 ${n(allSince)}건` : ''}</span>`;
  if (pin2) pin2.innerHTML = `<b>패치노트 분석</b><span>${rk ? `${rk.version} · 변경 ${(rk.major_changes || []).length}개` : ''}</span>`;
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

  // ---------- 홈 카드
  const lv = D.live?.lives?.length || 0;
  const dayWord = d => d === today ? '오늘' : d === tmr ? '내일' : md(d);
  // 왼쪽 둘째 칸 홈 카드 3개 (문구는 docs/UI_COPY_GUIDE.md): 보기 전용
  // 실시간 방송은 유튜브, 주간 리포트는 디스코드 로고
  const LOGO = {
    yt: '<svg viewBox="0 0 28 20" width="30" height="22" aria-label="유튜브"><rect width="28" height="20" rx="6" fill="#ff0033"/><path d="M11 6v8l7-4z" fill="#fff"/></svg>',
    dc: '<svg viewBox="0 0 28 28" width="30" height="30" aria-label="디스코드"><rect width="28" height="28" rx="8" fill="#5865f2"/><path d="M8 9.5c3.8-2 8.2-2 12 0 1.3 2.5 2 5.2 2 8-1.5 1.2-3 2-4.6 2.4l-1-1.6c-2.2.6-4.6.6-6.8 0l-1 1.6C7 19.5 5.5 18.7 4 17.5c0-2.8.7-5.5 2-8z" fill="#fff"/><circle cx="11" cy="14.5" r="1.7" fill="#5865f2"/><circle cx="17" cy="14.5" r="1.7" fill="#5865f2"/></svg>' };
  const sentOk = /보냄/.test(B.ops?.last?.slack || '');
  const HOME = [
    { r: 'overview', emo: '⏰', name: '일정', sum: cal[0] ? `${dayWord(cal[0].date)} ${cal.filter(c => c.date === cal[0].date).map(c => c.name.replace(/ \(KST\)/, '')).join(' · ')}` : '—' },
    { r: 'stream', logo: 'yt', name: '실시간 방송', sum: lv ? `라이브 ${lv}개 진행 중` : '라이브 없음' },
    { r: 'biz', logo: 'dc', name: '주간 리포트', sum: B.ops?.last ? (sentOk ? '✓ 전송완료' : '🔴 발송 실패') : '—' },
  ];
  // 맨 왼쪽 아이콘 메뉴: 각 화면으로 이동
  const SV = p => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const MENU = [
    { h: 'biz', ic: SV('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'), name: '사업 KPI' },
    { h: 'overview', ic: SV('<path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 4v5h-5"/>'), name: '업데이트 분석' },
    { h: 'stream', ic: SV('<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>'), name: '유튜브 반응' },
    { h: 'games', ic: SV('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 6h3v2a3 3 0 0 1-3 3M7 6H4v2a3 3 0 0 0 3 3"/>'), name: '경쟁작 분석' },
  ];
  const mbox = $('ofmenu');
  if (mbox) mbox.innerHTML = MENU.map(m => `<a class="ofrl-i" href="#${m.h}"><span class="ofi">${m.ic}</span><b>${m.name}</b></a>`).join('');
  const rbox = $('ofrooms');
  if (rbox) rbox.innerHTML = HOME.map(h => `<div class="ofroom big"><span class="ofemo">${h.logo ? LOGO[h.logo] : h.emo}</span><div><b>${h.name}</b><small>${esc(h.sum)}</small></div></div>`).join('');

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
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const CDIR = new THREE.Vector3(10, 8.6, 10).normalize(), LOOK = new THREE.Vector3(-0.7, 0.9, 0.35);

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

    const white = mat(0xf7f8fa), mid = mat(0xd5d9e0);
    // 그림자만 받는 투명 바닥
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.18 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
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

    // ---------- 분석 보드: 최근 30일 일별 리뷰 (추천/비추천) 막대
    const bc = document.createElement('canvas'); bc.width = 640; bc.height = 400;
    { const g = bc.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 640, 400);
      g.fillStyle = '#111827'; g.font = 'bold 34px sans-serif'; g.fillText('최근 30일 리뷰', 30, 56);
      const rows = (D.daily || []).slice(-30), mx = Math.max(1, ...rows.map(r => (+r[1] || 0) + (+r[2] || 0)));
      const bw = 560 / Math.max(rows.length, 1);
      rows.forEach((r, i) => { const p = (+r[1] || 0) / mx * 270, q = (+r[2] || 0) / mx * 270, x = 40 + i * bw;
        g.fillStyle = '#7aa7ff'; g.fillRect(x, 370 - p, bw - 4, p); g.fillStyle = '#ff7a7a'; g.fillRect(x, 370 - p - q, bw - 4, q);
        if (up && r[0] === up[1]) { g.fillStyle = '#111827'; g.fillRect(x + bw / 2 - 2, 80, 3, 290); g.font = 'bold 24px sans-serif'; g.fillText(up[0], Math.min(x + 8, 520), 100); } });
    }
    const btex = new THREE.CanvasTexture(bc); btex.colorSpace = THREE.SRGBColorSpace; btex.anisotropy = 4;
    const board = new THREE.Group(); scene.add(board); board.position.set(-2.3, 0, 0.5); board.rotation.y = Math.PI / 4; // 카메라를 정면으로 봄
    add(rbox(1.9, 1.22, 0.08, 0.04), mat(0xdfe3ea), 0, 1.75, 0, board);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 1.1), new THREE.MeshBasicMaterial({ map: btex, toneMapped: false })); scr.position.set(0, 1.75, 0.045); board.add(scr);
    add(rbox(2.4, 0.04, 1.4, 0.02), mat(0xe8ebf1), 0, 0.02, 0.2, board); // 보드 발판
    add(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 12), mid, 0, 0.58, -0.05, board);
    add(rbox(0.8, 0.06, 0.5, 0.03), mid, 0, 0.03, -0.05, board);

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
      // 원근 카메라: 책상 묶음(반지름 약 3.3)이 화면에 다 들어오는 거리
      const a = w / h, t = Math.tan(THREE.MathUtils.degToRad(15)), d = 3.3 / (t * Math.min(1, a));
      cam.aspect = a; cam.position.copy(CDIR).multiplyScalar(d).add(LOOK); cam.lookAt(LOOK);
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
      pin(pin1, scr, -40, -96); pin(pin2, desk, 150, -40);
    };
    const pp = new THREE.Vector3();
    const pin = (el, obj, ox, oy) => { if (!el) return; obj.getWorldPosition(pp); pp.project(cam); // ox, oy: 화면 픽셀 오프셋
      el.style.left = (pp.x + 1) / 2 * stage.clientWidth + ox + 'px'; el.style.top = (1 - pp.y) / 2 * stage.clientHeight + oy + 'px'; };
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

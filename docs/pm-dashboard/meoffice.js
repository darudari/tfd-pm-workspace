/* 개인 화면(#me) 오피스 탭: 작은 AI 에이전트 로봇들이 한 사무실에서 협업하는 3D AI Workspace.
   구조 (React 프로젝트가 아니라 three.js 로 같은 구성을 함수로 나눔)
     AIWorkspace → OfficeEnvironment · CameraController · Lighting · Agents[Robot · Accessories · HologramMonitor]
                 · ChargingStations · FX(파티클·파동·연결선) · StateMachine · Movement · Director(이벤트 → 연출)
                 · TaskRunner(실제 업무) · DemoMode · TaskGraph · ChatInput
   원칙
   - 애니메이션과 실제 업무를 분리한다. 실제 업무(TaskRunner)는 이벤트만 내보내고, 연출(Director)은 이벤트를 받아 움직인다.
     애니메이션이 끝났다고 업무를 성공 처리하거나 승인하지 않는다. 승인은 사용자가 버튼으로만.
   - 실제 업무 = 저장소의 steam_games.json 을 불러와 브라우저에서 계산 (외부 AI 호출 없음, 비용 0). 숫자를 지어내지 않는다.
   - 개인정보 없음: 모든 에이전트는 닉네임으로만 표시한다.
   - 스터디 연결 (mestudy.js 의 'study:data'): 로봇 = 스터디원. 일감 진행 중 → 자리에서 작업(모니터에 일감), 할 일 없음 → 잠(zzz),
     오늘 불참 → 충전대. 입력창의 스터디 요청(일정·할 일·불참·마감·진행 상황)도 같은 이벤트 흐름으로 처리 (규칙만, AI 없음). */
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

// ---------- 에이전트 설정 (기존 닉네임 우선. 7번째는 기존 닉네임이 없어 가상 닉네임)
const LUDA = { main: '#105BFF', deep: '#003BCB', hi: '#489BFF', face: '#061125', eye: '#00F5FF' };
const PALETTE = { Blue: '#105BFF', Mint: '#13DDB1', Yellow: '#FFBC00', Purple: '#974DFF', Coral: '#FF6B8B', Orange: '#FF7A32' };
const NICK_POOL = ['사업PM될래용', '모찌', '민트', '포포', '푸딩', '코코'];
const randomNick = taken => NICK_POOL.find(n => !taken.includes(n)) || '로봇' + Math.floor(100 + Math.random() * 900);
const AGENTS = [
  { id: 'luda', nickname: '사업PM될래용', color: PALETTE.Blue, hi: LUDA.hi, accessory: 'silver_headset', role: '메인 · 결과 통합·보고', main: true },
  { id: 'mint', nickname: '민트', color: PALETTE.Mint, role: '데이터 수집', kind: 'list' },
  { id: 'pudding', nickname: '푸딩', color: PALETTE.Yellow, role: '데이터 분석', kind: 'bars' },
  { id: 'popo', nickname: '포포', color: PALETTE.Purple, role: '추세 분석', kind: 'line' },
  { id: 'mochi', nickname: '모찌', color: PALETTE.Coral, role: '비율 분석', kind: 'donut' },
  { id: 'coco', nickname: '코코', color: PALETTE.Orange, role: '비교 분석', kind: 'compare' },
].map((a, i, all) => ({ ...a, nickname: a.nickname || randomNick(all.map(x => x.nickname)) }));
// 공간 배치 (작업 영역 기준 화면 좌표 = 로봇 몸 중심). 일렬·격자가 되지 않게 흩어 둔다.
const ZONES = {
  ludaHome: [0.27, 0.64],                                   // 중앙 전방 왼쪽: 루다
  hub: [0.5, 0.5],                                         // 중앙 공동 작업 (회의 홀로그램)
  pairL: { spots: [[0.1, 0.46], [0.27, 0.38]], members: ['mint', 'pudding'] },     // 좌측 가운데 2인 협업 (2026-12-20: 뒤쪽에 몰리지 않게 내림)
  pairR: { spots: [[0.66, 0.64], [0.82, 0.58]], members: ['popo', 'mochi'] },     // 우측 전방 2인 협업 (크리에이티브 데스크)
  solo: { coco: [0.9, 0.3] },   // 2026-12-20: 우측 데스크 앞을 비우려고 오른쪽 뒤로                                // 개별 작업 자리
  charge: [[0.42, 0.16], [0.7, 0.2], [0.96, 0.52], [0.1, 0.86], [0.5, 0.88]],   // 충전·휴식 (외곽에 흩어서, 일렬 아님)
};
const STATES = ['SLEEPING', 'WAKING', 'IDLE', 'MOVING', 'THINKING', 'ANALYZING', 'WORKING', 'COLLABORATING', 'HANDOFF', 'HIGH_FIVE', 'MEETING', 'SUCCESS', 'ERROR', 'RETRYING', 'RETURNING', 'CHARGING', 'SOCIALIZING'];
const LABEL = { MOVING: '이동 중', RETURNING: '복귀 중', THINKING: '고민 중', ANALYZING: '분석 중', WORKING: '작업 중', COLLABORATING: '공동 작업', HANDOFF: '업무 전달', MEETING: '회의 중', SUCCESS: '완료', ERROR: '확인 필요', RETRYING: '재시도', CHARGING: '충전 중' };
const C = { bg: '#EDE7F5', tx: '#24242E', mu: '#858594' };

const view = document.getElementById('view-me');
const pane = view && view.querySelector('[data-p="office"]');
if (pane) AIWorkspace();

function AIWorkspace() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = matchMedia('(max-width: 820px)').matches || /Mobi|Android/i.test(navigator.userAgent);
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // ease-in-out
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const clamp = THREE.MathUtils.clamp, rand = (a, b) => a + Math.random() * (b - a), pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kn = v => v == null ? '–' : v >= 1e4 ? (v / 1e4).toFixed(v >= 1e5 ? 0 : 1) + '만' : Math.round(v).toLocaleString('ko-KR');
  const FONT = '"Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif';
  const now = () => performance.now();

  // ---------- 떠 있는 UI (Lucide 스타일 선 아이콘은 직접 그린 단순 경로)
  const I = {
    mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M19 11a7 7 0 0 1-14 0"/><path d="M12 18v3"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>', send: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>', chev: '<path d="M6 9l6 6 6-6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    graph: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4"/><path d="M8.2 13.2l7.6 4.4"/>',
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h6"/>',
    play: '<path d="M8 5v14l11-7z"/>',
  };
  const svg = (k, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const spin = col => `<span class="mospin" style="--c:${col}" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>`;
  pane.innerHTML = `
   <div class="mo">
    <canvas class="mocv" aria-label="밝은 3D 가상 사무실에서 색이 다른 AI 에이전트 로봇들이 떠다니며 협업하는 장면. 실버 헤드셋을 쓴 파란색 로봇이 메인 에이전트 사업PM될래용"></canvas>
    <div class="moblur mob-top" aria-hidden="true"></div><div class="moblur mob-l" aria-hidden="true"></div><div class="moblur mob-r" aria-hidden="true"></div>
    <div class="mobadges" id="mobadges"></div>
    <div class="moprog" id="moprog" aria-live="polite" hidden><b id="moprogt"></b><span class="moseg" id="moseg"></span><em id="moprogn"></em></div>
    <button type="button" class="modemo" id="modemo" aria-pressed="false" title="실제 업무 없이 업무 흐름을 미리 보는 데모 모드">${svg('play', 14)}<span>데모</span></button>
    <aside class="mopanel" id="mopanel" aria-label="작업 패널">
     <section class="mocard">
      <header class="mohd"><span class="moico">${svg('graph', 20)}</span><h3>Task Graph</h3><button class="mofold" id="mofold" type="button" aria-expanded="true" aria-label="작업 패널 접기">${svg('chev', 18)}</button></header>
      <div class="mobody"><div class="moagent" id="moagent"></div><div class="motask" id="motask"><p class="moempty">아래 입력창에 요청을 적으면 <b>사업PM될래용</b>이 분석부터 보고까지 처리해요.</p></div></div>
     </section>
     <section class="mocard mosum mobody">
      <header class="mohd"><span class="moico">${svg('doc', 20)}</span><h3>Summary</h3></header>
      <div id="mosum"><p class="moempty">작업 결과가 여기에 정리돼요.</p></div>
      <div class="mobtns"><button type="button" id="modetail" disabled>상세 확인</button><button type="button" class="pri" id="moapprove" disabled>승인</button></div>
     </section>
    </aside>
    <form class="mochat" id="mochat" autocomplete="off">
     <button type="button" class="moic" title="음성 입력 (준비 중)" aria-label="음성 입력 (준비 중)" disabled>${svg('mic')}</button>
     <input id="moin" type="text" maxlength="120" placeholder="사업PM될래용에게 요청하기" aria-label="사업PM될래용에게 요청하기">
     <button type="button" class="moic" title="파일 첨부 (준비 중)" aria-label="파일 첨부 (준비 중)" disabled>${svg('plus')}</button>
     <button type="submit" class="mosend" aria-label="보내기">${svg('send', 18)}</button>
    </form>
   </div>`;
  const $ = id => document.getElementById(id);
  const box = pane.querySelector('.mo'), cv = pane.querySelector('.mocv'), panel = $('mopanel'), form = $('mochat'), inp = $('moin');

  // ---------- 렌더러·장면
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: !mobile, powerPreference: 'high-performance' }); }
  catch (e) { box.classList.add('nogl'); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  scene.fog = new THREE.Fog('#ebe4f4', 28, 52);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);

  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const radial = stops => canvasTex(256, 256, g => { const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); });
  const shadowTex = radial([[0, 'rgba(46,40,92,.62)'], [.4, 'rgba(46,40,92,.3)'], [1, 'rgba(46,40,92,0)']]);
  const glowTex = radial([[0, 'rgba(255,255,255,1)'], [.3, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);
  const starTex = canvasTex(128, 128, g => { g.translate(64, 64); g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 14 : 58, a = i * Math.PI / 4; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.shadowColor = '#fff'; g.shadowBlur = 16; g.fill(); });
  const blob = (parent, w, d, op, x = 0, z = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: op, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); m.renderOrder = 2; parent.add(m); return m;
  };
  const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const rrect = (s, w, h, r) => { s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); return s; };

  // ---------- Lighting (기존 유지)
  {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), new THREE.MeshBasicMaterial({ color: '#ebe6f3', side: THREE.BackSide })));
    const panelL = (w, h, x, y, z, ry, rx, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m); };
    panelL(14, 9, 0, 5.9, 0, 0, Math.PI / 2, '#ffffff', 2.2); panelL(10, 4, 0, 2.5, -11.9, 0, 0, '#fff3e3', 1.7);
    panelL(6, 4, -11.9, 2, 3, Math.PI / 2, 0, '#e8e2ff', 1.4); panelL(5, 3, 11.9, 2, -2, -Math.PI / 2, 0, '#dff4ff', 1.2);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.035).texture; pm.dispose();
    scene.add(new THREE.HemisphereLight('#ffffff', '#dcdbe6', 0.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.0); key.position.set(-6, 12, 9); scene.add(key);
    const rim = new THREE.DirectionalLight('#d9e6ff', 1.4); rim.position.set(5, 6, -10); scene.add(rim);
    const fill = new THREE.DirectionalLight('#efe8ff', 0.5); fill.position.set(8, 3, 6); scene.add(fill);
  }

  // ---------- OfficeEnvironment (2026-12-20 리디자인: 구름 위 미래 도시가 보이는 곡선형 오피스)
  //   곡면 바닥·낮은 곡선 창턱 + 후방 아치형 파노라마 통유리창(흰 아치 프레임·실버 창살·프레임 속 간접조명) + 창밖 도시·구름(천천히 흐름)
  const R0 = 15.5, COVE = 1.4, PHI0 = Math.PI * 0.62, PHIL = Math.PI * 1.76, WR = R0 + COVE;   // R0 = 로봇이 다니는 범위
  const OC = { white: '#FAF9FF', floor: '#ECE8FA', wall: '#E5DFF5', cab: '#D8CCF3', holo: '#83CFFF', led: '#8DF5FF', warm: '#FFF2DE', silver: '#C8CDDB' };
  const skyLayers = [];
  {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(WR + 0.4, 128), new THREE.MeshStandardMaterial({ color: OC.floor, roughness: 0.3, metalness: 0.1 }));
    floor.rotation.x = -Math.PI / 2; floor.renderOrder = 1; scene.add(floor);
    // 낮은 곡선 창턱 (바닥에서 부드럽게 올라오는 코브 + 둥근 윗면)
    const prof = [[R0 - 0.01, -0.01]];
    for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; prof.push([R0 + Math.sin(a) * COVE, COVE - Math.cos(a) * COVE]); }
    prof.push([WR, 1.55]); prof.push([WR + 0.12, 1.72]); prof.push([WR + 0.45, 1.78]); prof.push([WR + 0.6, 1.7]); prof.push([WR + 0.6, -0.01]);
    scene.add(new THREE.Mesh(lathe(prof, 160), new THREE.MeshStandardMaterial({ color: OC.wall, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide })));
    // 창턱 아래 따뜻한 간접조명 줄
    const ledG = new THREE.Group(); ledG.rotation.y = PHI0 + PHIL - Math.PI / 2;
    const led = new THREE.Mesh(new THREE.TorusGeometry(WR + 0.05, 0.03, 6, 220, PHIL), new THREE.MeshBasicMaterial({ color: OC.warm, toneMapped: false }));
    led.rotation.x = Math.PI / 2; led.position.y = 1.62; ledG.add(led); scene.add(ledG);
    // 통유리창: 아주 옅은 곡면 유리
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(WR + 0.3, WR + 0.3, 12, 120, 1, true, PHI0, PHIL), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.16, side: THREE.BackSide, depthWrite: false }));
    glass.position.y = 7.7; scene.add(glass);
    // 흰 아치 프레임(두꺼운 세로 기둥 + 위로 휘는 아치) · 얇은 실버 창살 · 프레임 안쪽 간접조명
    const frameM = new THREE.MeshStandardMaterial({ color: OC.white, roughness: 0.3, metalness: 0.12 });
    const silverM = new THREE.MeshStandardMaterial({ color: OC.silver, roughness: 0.25, metalness: 0.6 });
    const glowM = new THREE.MeshBasicMaterial({ color: OC.warm, toneMapped: false });
    const N = 9, A0 = Math.PI - 1.15, A1 = Math.PI + 1.15;
    for (let k = 0; k <= N; k++) {
      const a = A0 + (A1 - A0) * k / N, r = WR + 0.3;
      const rib = new THREE.Mesh(new RoundedBoxGeometry(0.7, 11, 0.5, 4, 0.2), frameM); rib.position.set(Math.sin(a) * r, 7.2, Math.cos(a) * r); rib.rotation.y = a; scene.add(rib);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 10, 0.02), glowM); strip.position.set(Math.sin(a) * (r - 0.27), 7.2, Math.cos(a) * (r - 0.27)); strip.rotation.y = a; scene.add(strip);
      if (k === N) break;
      const am = a + (A1 - A0) / N / 2, span = (A1 - A0) / N * r;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(span / 2, 0.22, 10, 40, Math.PI), frameM); arch.position.set(Math.sin(am) * r, 8.4, Math.cos(am) * r); arch.rotation.y = am; scene.add(arch);
      const mull = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, span, 8), silverM); mull.rotation.z = Math.PI / 2; mull.position.set(Math.sin(am) * r, 4.4, Math.cos(am) * r); mull.rotation.y = am; scene.add(mull);
    }
    // 창밖: 하늘·미래 도시 파노라마 + 그 앞을 아주 천천히 흐르는 구름 (채도·대비 낮게 → 로봇이 더 눈에 띄게)
    const pano = canvasTex(2048, 1024, (g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#d6e6ff'); sky.addColorStop(0.45, '#e9e3fa'); sky.addColorStop(0.7, '#f3eefb'); sky.addColorStop(1, '#f6f3fc');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      [[0.62, '#d9cfee', 0.5], [0.58, '#e3dcf4', 0.75], [0.55, '#efeafa', 1]].forEach(([base, col, sc], li) => {   // 먼 줄 → 가까운 줄
        for (let x = -40; x < w + 40;) {
          const bw = (26 + rnd() * 46) * sc * 1.4, bh = (90 + rnd() * 260) * sc, y = h * base - bh;
          g.fillStyle = col; g.beginPath(); g.roundRect(x, y, bw, bh + h * 0.2, [bw / 2, bw / 2, 4, 4]); g.fill();
          if (rnd() < 0.35) { g.fillStyle = 'rgba(131,207,255,.18)'; g.fillRect(x + bw * 0.35, y + 20, bw * 0.3, bh * 0.7); }
          if (li === 2 && rnd() < 0.3) { g.strokeStyle = col; g.lineWidth = 6; g.beginPath(); g.moveTo(x + bw, y + bh * 0.45); g.quadraticCurveTo(x + bw + 40, y + bh * 0.38, x + bw + 80, y + bh * 0.5); g.stroke(); }   // 공중 연결 통로
          x += bw + 14 + rnd() * 60;
        }
      });
      const haze = g.createLinearGradient(0, h * 0.5, 0, h * 0.66); haze.addColorStop(0, 'rgba(241,238,250,0)'); haze.addColorStop(1, 'rgba(241,238,250,.9)'); g.fillStyle = haze; g.fillRect(0, h * 0.5, w, h * 0.5);
    });
    pano.wrapS = THREE.RepeatWrapping;
    const sky = new THREE.Mesh(new THREE.CylinderGeometry(46, 46, 70, 96, 1, true), new THREE.MeshBasicMaterial({ map: pano, side: THREE.BackSide, fog: false, toneMapped: false }));
    sky.position.y = -7; scene.add(sky);   // 창으로 보이는 높이(대략 y -8~-2)에 도시가 오도록
    const cloudTex = canvasTex(2048, 512, (g, w, h) => {
      let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 46; i++) { const x = rnd() * w, y = h * (0.45 + rnd() * 0.4), r = 40 + rnd() * 110; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.8, r, 0, 0, 7); g.fill(); }
    });
    cloudTex.wrapS = THREE.RepeatWrapping;
    const clouds = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 24, 96, 1, true), new THREE.MeshBasicMaterial({ map: cloudTex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    clouds.position.y = -9.5; scene.add(clouds); skyLayers.push(cloudTex);   // 구름은 도시 아래쪽에 깔림
  }
  function Plant(s, leaf) {
    const g = new THREE.Group(); g.scale.setScalar(s);
    g.add(new THREE.Mesh(lathe([[0, 0], [0.42, 0], [0.5, 0.08], [0.54, 0.7], [0.5, 0.76], [0, 0.76]]), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.25, clearcoat: 0.6 })));
    const leafG = new THREE.SphereGeometry(0.5, 24, 16); leafG.scale(0.34, 1, 0.08);
    const lm = new THREE.MeshStandardMaterial({ color: leaf, roughness: 0.45 });
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2 + (i % 2) * 0.4, tilt = 0.55 + (i % 3) * 0.2, len = 1.0 + (i % 4) * 0.22;
      const p = new THREE.Group(); p.position.y = 0.72; p.rotation.y = a;
      const l = new THREE.Mesh(leafG, lm); l.scale.setScalar(len); l.position.set(0, 0.45 * len * Math.cos(tilt), 0.45 * len * Math.sin(tilt)); l.rotation.x = tilt; p.add(l); g.add(p);
    }
    scene.add(g); blob(g, 1.9, 1.9, 0.4); return g;
  }
  const plants = [Plant(1.8, '#6fae7c'), Plant(2.0, '#5f9f6e')];
  // 창문 양쪽 작은 화분 (창턱 위)
  [Math.PI - 1.22, Math.PI + 1.22].forEach((a, i) => { const p = Plant(0.75, i ? '#5f9f6e' : '#6fae7c'); p.position.set(Math.sin(a) * (WR + 0.3), 1.78, Math.cos(a) * (WR + 0.3)); });

  // ---------- 데스크 (2026-12-20): 좌측 중후방 = 초승달 데이터 분석 데스크, 우측 전방 = 콩 모양 크리에이티브 데스크
  //   로봇 = 데스크 뒤 작업 자리(pairL·pairR), 실시간 업무 화면 = 기존 pairMon 그대로. 여기 모니터는 장식(고정 화면)
  const pearlM = new THREE.MeshPhysicalMaterial({ color: OC.white, roughness: 0.3, metalness: 0.15, clearcoat: 0.6 });
  const cabM = new THREE.MeshStandardMaterial({ color: OC.cab, roughness: 0.35, metalness: 0.12 });
  const ledLineM = new THREE.LineBasicMaterial({ color: OC.led, transparent: true, opacity: 0.95 });
  const silverM2 = new THREE.MeshStandardMaterial({ color: OC.silver, roughness: 0.25, metalness: 0.6 });
  const holoScreen = draw => canvasTex(512, 340, (g, w, h) => {
    g.fillStyle = 'rgba(131,207,255,.28)'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 34); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 6; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.75)'; [0, 1, 2].forEach(i => { g.beginPath(); g.arc(36 + i * 20, 34, 6, 0, 7); g.fill(); });
    g.strokeStyle = g.fillStyle = 'rgba(16,91,255,.55)'; g.lineWidth = 8; g.lineCap = g.lineJoin = 'round'; draw(g, w, h);
  });
  const SCREENS = {
    bars: holoScreen((g, w, h) => [0.45, 0.7, 0.55, 0.9, 0.65].forEach((v, i) => { g.beginPath(); g.roundRect(70 + i * 78, h - 50 - v * 200, 46, v * 200, 10); g.fill(); })),
    pad: holoScreen((g, w, h) => { g.beginPath(); g.roundRect(w / 2 - 120, h / 2 - 50, 240, 120, 60); g.stroke(); g.beginPath(); g.moveTo(w / 2 - 75, h / 2 + 10); g.lineTo(w / 2 - 35, h / 2 + 10); g.moveTo(w / 2 - 55, h / 2 - 10); g.lineTo(w / 2 - 55, h / 2 + 30); g.stroke(); [[45, 0], [75, 22]].forEach(([dx, dy]) => { g.beginPath(); g.arc(w / 2 + dx, h / 2 + dy - 4, 10, 0, 7); g.fill(); }); }),
    line: holoScreen((g, w, h) => { g.beginPath(); [[60, 250], [140, 200], [220, 220], [300, 150], [380, 165], [450, 90]].forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.fillStyle = 'rgba(141,245,255,.9)'; g.beginPath(); g.arc(450, 90, 12, 0, 7); g.fill(); }),
    wire: holoScreen((g, w, h) => { g.lineWidth = 4; const cx = w / 2, cy = h / 2 + 20; g.beginPath(); g.ellipse(cx, cy - 50, 62, 52, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(cx, cy - 50, 62, 18, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(cx, cy - 50, 22, 52, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(cx, cy + 50, 48, 42, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(cx, cy + 50, 48, 14, 0, 0, 7); g.stroke(); g.beginPath(); g.ellipse(cx - 88, cy - 90, 16, 22, -0.4, 0, 7); g.ellipse(cx + 88, cy - 90, 16, 22, 0.4, 0, 7); g.stroke(); }),
    palette: holoScreen((g, w, h) => { ['#105BFF', '#13DDB1', '#FFBC00', '#974DFF', '#FF6B8B', '#FF7A32'].forEach((c, i) => { g.fillStyle = c; g.globalAlpha = 0.75; g.beginPath(); g.arc(110 + (i % 3) * 145, 130 + Math.floor(i / 3) * 120, 42, 0, 7); g.fill(); }); g.globalAlpha = 1; }),
  };
  function DecorMonitor(tex, w = 1.0, h = 0.66) {
    const g = new THREE.Group();
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })); sc.position.y = 0.22 + h / 2; sc.renderOrder = 5; g.add(sc);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, h * 1.6), new THREE.MeshBasicMaterial({ map: glowTex, color: OC.holo, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })); halo.position.set(0, 0.22 + h / 2, -0.03); g.add(halo);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 8), silverM2); stem.position.y = 0.12; g.add(stem);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.025, 24), silverM2); g.add(foot);
    return g;
  }
  const outlineOf = (shape, y) => { const pts = shape.getPoints(48).map(p => new THREE.Vector3(p.x, y, -p.y)); return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), ledLineM); };
  function slab(shape, depth, y, mat, bevel = 0.06) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 32 });
    geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, mat); m.position.y = y; return m;
  }
  const TOP = 0.42;   // 데스크 상판 높이 (모델 단위 × S). 실시간 모니터 아래쪽(≈0.38)과 맞춤
  // 좌측: 초승달 (오목한 쪽이 로봇 = 화면 반대쪽). 로컬 좌표: +z = 카메라 쪽, x = 좌우
  function DataDesk() {
    const g = new THREE.Group(), cz = -2.0, r0 = 2.75, r1 = 3.4, a = 0.86;
    const crescent = (ri, ro, aa) => { const s = new THREE.Shape(); const P = (r, t) => [Math.sin(t) * r, -(cz + Math.cos(t) * r)];
      s.moveTo(...P(ro, -aa)); for (let i = 1; i <= 40; i++) s.lineTo(...P(ro, -aa + 2 * aa * i / 40));
      const e1 = P(ro, aa), e2 = P(ri, aa); s.quadraticCurveTo(e1[0] + 0.2, (e1[1] + e2[1]) / 2, ...e2);
      for (let i = 39; i >= 0; i--) s.lineTo(...P(ri, -aa + 2 * aa * i / 40));
      const f1 = P(ri, -aa), f2 = P(ro, -aa); s.quadraticCurveTo(f1[0] - 0.2, (f1[1] + f2[1]) / 2, ...f2); return s; };
    const top = crescent(r0, r1, a), body = crescent(r0 + 0.12, r1 - 0.12, a - 0.05);
    g.add(slab(body, TOP - 0.12, 0.04, cabM, 0.04)); g.add(slab(top, 0.05, TOP - 0.05, pearlM, 0.04));
    const led = outlineOf(crescent(r0 + 0.1, r1 - 0.1, a - 0.04), 0.03); g.add(led);
    // 서랍 (매립형: 앞면에 얇은 홈)
    [-0.45, 0, 0.45].forEach(t => { const d = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.16, 0.02, 2, 0.008), pearlM); d.position.set(Math.sin(t) * (r1 - 0.1), 0.22, cz + Math.cos(t) * (r1 - 0.1)); d.rotation.y = t; g.add(d); });
    // 장식 모니터 3: 막대그래프 · 게임 패드 · 선 그래프 (가운데는 실시간 화면이 뜨면 숨김)
    const mons = [['bars', -0.6], ['pad', 0], ['line', 0.6]].map(([k, t]) => { const m = DecorMonitor(SCREENS[k]); const r = (r0 + r1) / 2 + 0.05; m.position.set(Math.sin(t) * r, TOP, cz + Math.cos(t) * r); m.rotation.y = t * 0.5; g.add(m); return m; });
    // 홀로그램 키보드 2 (로봇 앞)
    [-0.3, 0.3].forEach(t => { const kb = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.015, 0.2, 2, 0.006), new THREE.MeshBasicMaterial({ color: OC.holo, transparent: true, opacity: 0.55, toneMapped: false })); kb.position.set(Math.sin(t) * (r0 + 0.2), TOP + 0.01, cz + Math.cos(t) * (r0 + 0.2)); kb.rotation.y = t; g.add(kb); });
    // 작은 화분
    const pot = Plant(0.22, '#6fae7c'); scene.remove(pot); pot.position.set(Math.sin(-a + 0.1) * (r0 + r1) / 2, TOP, cz + Math.cos(-a + 0.1) * (r0 + r1) / 2); g.add(pot);
    // 뒤쪽 곡선 유리 파티션 (로봇 뒤, 반투명 + 위쪽 시안 테두리)
    const pr = 1.25, pa = 1.25;
    const part = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr, 1.7, 48, 1, true, Math.PI - pa, 2 * pa), new THREE.MeshStandardMaterial({ color: '#f1ecff', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    part.position.set(0, 0.85 + 0.2, cz + 0.6); g.add(part);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(pr, 0.012, 6, 64, 2 * pa), new THREE.MeshBasicMaterial({ color: OC.led, toneMapped: false })); rim.rotation.set(Math.PI / 2, 0, -Math.PI / 2 - pa); rim.position.set(0, 1.9, cz + 0.6); g.add(rim);
    blob(g, 7.5, 3.2, 0.18, 0, 0.9);
    scene.add(g); return { g, center: mons[1], foot: 2.6 };
  }
  // 우측: 콩 모양 아일랜드 (좌측보다 작고 다른 모양·기능)
  function CreativeDesk() {
    const g = new THREE.Group();
    const bean = (k = 1) => { const s = new THREE.Shape(), X = v => v * k, Z = v => -(1.15 + v * k);
      s.moveTo(X(-1.9), Z(0)); s.bezierCurveTo(X(-1.95), Z(-0.75), X(-0.9), Z(-0.62), X(-0.2), Z(-0.38));   // 로봇 쪽(뒤) 가장자리는 살짝 오목
      s.bezierCurveTo(X(0.5), Z(-0.62), X(1.95), Z(-0.8), X(1.9), Z(0)); s.bezierCurveTo(X(1.85), Z(0.8), X(0.4), Z(0.72), X(-0.3), Z(0.66));
      s.bezierCurveTo(X(-1.0), Z(0.6), X(-1.85), Z(0.7), X(-1.9), Z(0)); return s; };
    g.add(slab(bean(0.9), TOP - 0.12, 0.04, cabM, 0.04)); g.add(slab(bean(1), 0.05, TOP - 0.05, pearlM, 0.04)); g.add(outlineOf(bean(0.92), 0.03));
    [-0.6, 0.6].forEach(x => { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.02, 24), pearlM); d.rotation.x = Math.PI / 2; d.position.set(x, 0.22, 1.15 + 0.62); g.add(d); });   // 둥근 매립 서랍
    [['wire', -1.25, 0.25], ['palette', 1.25, -0.25]].forEach(([k, x, ry]) => { const m = DecorMonitor(SCREENS[k], 0.9, 0.6); m.position.set(x, TOP, 1.0); m.rotation.y = ry; g.add(m); });
    const cube = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.3, 0.3, 3, 0.04), new THREE.MeshPhysicalMaterial({ color: '#eaf6ff', roughness: 0.08, transparent: true, opacity: 0.4, clearcoat: 1 })); cube.position.set(-0.35, TOP + 0.2, 1.45); cube.rotation.set(0.4, 0.6, 0); g.add(cube);
    const cubeE = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.3, 0.3, 0.3)), new THREE.LineBasicMaterial({ color: OC.holo })); cubeE.position.copy(cube.position); cubeE.rotation.copy(cube.rotation); g.add(cubeE);
    const proj = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.08, 32), silverM2); proj.position.set(0.45, TOP + 0.04, 1.5); g.add(proj);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 32, 1, true), new THREE.MeshBasicMaterial({ color: OC.holo, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); beam.rotation.x = Math.PI; beam.position.set(0.45, TOP + 0.31, 1.5); g.add(beam);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.012, 6, 48), new THREE.MeshBasicMaterial({ color: OC.led, toneMapped: false })); ring.rotation.x = Math.PI / 2; ring.position.set(0.45, TOP + 0.56, 1.5); g.add(ring);
    const pot = Plant(0.2, '#5f9f6e'); scene.remove(pot); pot.position.set(1.65, TOP, 1.3); g.add(pot);
    blob(g, 5.2, 2.6, 0.18, 0, 1.15);
    scene.add(g); return { g, center: null, foot: 2.0, spin: [cube, cubeE, ring] };
  }
  const desks = { pairL: DataDesk(), pairR: CreativeDesk() };
  // 바닥 S자 발광 라인: 두 데스크를 잇는 얇은 매립선 (해상도 바뀌면 다시 그림)
  const floorLineM = new THREE.MeshBasicMaterial({ color: '#e3f2ff', transparent: true, opacity: 0.55, toneMapped: false });
  const floorHaloM = new THREE.MeshBasicMaterial({ color: OC.holo, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  let floorLine = [];
  function drawFloorLine(a, b) {
    floorLine.forEach(m => { scene.remove(m); m.geometry.dispose(); }); floorLine = [];
    const d = b.clone().sub(a), n = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(d.length() * 0.16);
    const c = new THREE.CatmullRomCurve3([a, a.clone().lerp(b, 0.33).add(n), a.clone().lerp(b, 0.66).sub(n), b].map(p => new THREE.Vector3(p.x, 0.015, p.z)));
    const core = new THREE.Mesh(new THREE.TubeGeometry(c, 140, 0.03, 6), floorLineM); core.scale.y = 0.3;
    const halo = new THREE.Mesh(new THREE.TubeGeometry(c, 140, 0.09, 8), floorHaloM); halo.scale.y = 0.1;
    [core, halo].forEach(m => { m.renderOrder = 2; scene.add(m); floorLine.push(m); });
  }

  // ---------- Robot (기존 모델 그대로: 공유 Geometry + 에이전트별 Material)
  const GEO = {
    head: new RoundedBoxGeometry(1.3, 0.95, 1.02, 10, 0.34), face: new RoundedBoxGeometry(1.08, 0.7, 0.34, 10, 0.16),
    eye: new THREE.TorusGeometry(0.09, 0.03, 12, 32, Math.PI), eyeO: new THREE.TorusGeometry(0.075, 0.028, 12, 32),
    body: lathe([[0, 0.12], [0.26, 0.11], [0.42, 0.05], [0.49, -0.07], [0.48, -0.2], [0.42, -0.35], [0.32, -0.5], [0.2, -0.61], [0.09, -0.675], [0.03, -0.69], [0, -0.692]], 64),
    arm: new THREE.CapsuleGeometry(0.115, 0.2, 8, 20), hand: new THREE.SphereGeometry(0.105, 24, 16),
    finger: new THREE.CapsuleGeometry(0.032, 0.06, 4, 10), thumb: new THREE.CapsuleGeometry(0.034, 0.05, 4, 10),
  };
  const robotMaterials = u => ({
    body: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(u.color).multiplyScalar(0.9), metalness: 0.15, roughness: 0.25, clearcoat: 0.65, clearcoatRoughness: 0.2, envMapIntensity: 0.55, specularColor: new THREE.Color(u.hi || '#ffffff').lerp(new THREE.Color('#ffffff'), 0.5) }),
    face: new THREE.MeshPhysicalMaterial({ color: LUDA.face, metalness: 0.1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.5 }),
    eye: new THREE.MeshBasicMaterial({ color: LUDA.eye, toneMapped: false }),
    glow: new THREE.SpriteMaterial({ map: glowTex, color: LUDA.eye, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
  });
  function Robot(u, ghost) {
    const M = robotMaterials(u);
    const R = { root: new THREE.Group(), bob: new THREE.Group(), lean: new THREE.Group(), body: new THREE.Group(), head: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group(), eyes: [], eyesO: [], acc: new THREE.Group(), M };
    R.root.add(R.bob); R.bob.add(R.lean); R.lean.add(R.body); R.body.add(R.head);
    R.head.add(new THREE.Mesh(GEO.head, M.body));
    const face = new THREE.Mesh(GEO.face, M.face); face.position.set(0, -0.03, 0.37); R.head.add(face);
    [-1, 1].forEach(s => {
      const e = new THREE.Mesh(GEO.eye, M.eye); e.position.set(s * 0.21, -0.05, 0.545); e.userData.bx = s * 0.21; R.head.add(e); R.eyes.push(e);
      const o = new THREE.Mesh(GEO.eyeO, M.eye); o.position.set(s * 0.21, -0.02, 0.545); o.visible = false; R.head.add(o); R.eyesO.push(o);
      if (!ghost) { const gl = new THREE.Sprite(M.glow); gl.scale.set(0.36, 0.26, 1); gl.position.set(s * 0.21, -0.03, 0.57); R.head.add(gl); }
    });
    R.head.position.y = 0.6; R.head.add(R.acc);
    R.body.add(new THREE.Mesh(GEO.body, M.body));
    [[R.armL, 1], [R.armR, -1]].forEach(([g, s]) => {
      const arm = new THREE.Mesh(GEO.arm, M.body); arm.position.y = -0.17; g.add(arm);
      const hand = new THREE.Group(); hand.position.y = -0.36; g.add(hand);
      hand.add(new THREE.Mesh(GEO.hand, M.body));
      [-0.05, 0, 0.05].forEach(fx => { const f = new THREE.Mesh(GEO.finger, M.body); f.position.set(fx * 1.1, -0.1, 0.03); f.rotation.x = 0.25; f.rotation.z = fx * 1.6; hand.add(f); });
      const th = new THREE.Mesh(GEO.thumb, M.body); th.position.set(s * -0.07, -0.04, 0.07); th.rotation.set(0.9, 0, s * -0.8); hand.add(th);
      g.position.set(s * 0.5, -0.02, 0.04); g.userData = { s, hand, base: g.position.clone(), ext: 0 }; g.rotation.z = s * 0.38; R.body.add(g);
    });
    return R;
  }
  function SilverHeadset() {   // 루다 전용 (별도 그룹, 착용·해제 가능)
    const g = new THREE.Group(); g.name = 'silver_headset';
    const metal = new THREE.MeshPhysicalMaterial({ color: '#c3c8d2', metalness: 0.85, roughness: 0.32, clearcoat: 0.3, envMapIntensity: 1.5 });
    const fabric = new THREE.MeshStandardMaterial({ color: '#dcdde2', roughness: 0.95 });
    const meshTex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#f7f7f9'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(160,165,180,.45)'; for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 * 4; x < w; x += 8) { c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill(); } });
    meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping; meshTex.repeat.set(10, 2);
    const meshM = new THREE.MeshStandardMaterial({ color: '#ffffff', map: meshTex, roughness: 0.85 });
    const cupG = new RoundedBoxGeometry(0.2, 0.52, 0.44, 8, 0.095), cushG = new RoundedBoxGeometry(0.09, 0.46, 0.38, 6, 0.04);
    [-1, 1].forEach(s => {
      const cup = new THREE.Mesh(cupG, metal); cup.position.set(s * 0.8, -0.02, -0.02); g.add(cup);
      const cu = new THREE.Mesh(cushG, fabric); cu.position.set(s * 0.68, -0.02, -0.02); g.add(cu);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 12), metal); stem.position.set(s * 0.8, 0.38, -0.02); g.add(stem);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), metal); cap.position.set(s * 0.8, 0.55, -0.02); g.add(cap);
    });
    const arcPts = (cx, cy, rx, ry, a0, a1) => new THREE.CatmullRomCurve3(new THREE.EllipseCurve(cx, cy, rx, ry, a0, a1, false).getPoints(48).map(p => new THREE.Vector3(p.x, p.y, 0)));
    const frame = new THREE.Mesh(new THREE.TubeGeometry(arcPts(0, 0.55, 0.8, 0.36, 0, Math.PI), 64, 0.024, 10, false), metal); frame.position.z = -0.02; g.add(frame);
    const canopy = new THREE.Mesh(new THREE.TubeGeometry(arcPts(0, 0.52, 0.72, 0.29, 0.12, Math.PI - 0.12), 64, 0.05, 12, false), meshM); canopy.scale.z = 2.6; canopy.position.z = -0.02; g.add(canopy);
    return g;
  }
  const ACCESSORIES = { silver_headset: SilverHeadset };
  const wear = (R, name) => { R.acc.clear(); if (name && ACCESSORIES[name]) R.acc.add(ACCESSORIES[name]()); };

  // ---------- HologramMonitor (기존 투명 모니터 재사용, 넓은 공용 화면은 가로만 넓힘)
  function HologramMonitor(accent, wk = 1, hk = 1) {
    const MW = 1.69 * wk, MH = 1.238 * hk;
    const c = document.createElement('canvas'); c.width = Math.round(900 * Math.min(wk, 1.6)); c.height = Math.round(c.width * MH / MW);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new RoundedBoxGeometry(MW, MH, 0.03, 6, 0.012), new THREE.MeshPhysicalMaterial({ color: '#f4f7ff', roughness: 0.06, transparent: true, opacity: 0.18, clearcoat: 1, envMapIntensity: 1.0, depthWrite: false }));
    glass.renderOrder = 4; g.add(glass);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(MW - 0.06, MH - 0.06), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false }));
    screen.position.z = 0.02; screen.renderOrder = 6; g.add(screen);
    const outer = rrect(new THREE.Shape(), MW + 0.035, MH + 0.035, 0.11); outer.holes.push(rrect(new THREE.Path(), MW - 0.005, MH - 0.005, 0.095));
    const edge = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.04, bevelEnabled: false, curveSegments: 12 }), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
    edge.position.z = -0.02; g.add(edge);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(MW * 1.5, MH * 1.6), new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffffff', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.z = -0.05; halo.renderOrder = 3; g.add(halo);
    const clear = new THREE.MeshPhysicalMaterial({ color: '#eef3ff', roughness: 0.1, transparent: true, opacity: 0.78, clearcoat: 1, envMapIntensity: 1.4, depthWrite: false });
    const stem = new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.62, 0.05, 3, 0.02), clear); stem.position.set(0, -MH / 2 - 0.3, -0.04); g.add(stem);
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.66 * Math.max(1, wk * 0.8), 0.04, 0.42, 3, 0.018), clear);
    scene.add(g, base); g.visible = base.visible = false;
    return { g, base, c, tex, screen, halo, MW, MH, accent, view: { kind: 'idle', data: null, at: now(), seq: 0 }, drawn: '', typing: false, k: 0, on: 0, pos: new THREE.Vector3(), yaw: 0, y: 1 };
  }
  function drawMonitor(m) {
    const g = m.c.getContext('2d'), W = m.c.width, H = m.c.height, v = m.view, t = (now() - v.at) / 1000, accent = m.accent;
    const soft = new THREE.Color(accent), rgba = a => `rgba(${Math.round(soft.r * 255)},${Math.round(soft.g * 255)},${Math.round(soft.b * 255)},${a})`;
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, 'rgba(255,255,255,.5)'); bg.addColorStop(1, 'rgba(226,234,255,.34)');
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, W, H, 46); g.fill();
    g.fillStyle = 'rgba(133,133,148,.7)'; [0, 1, 2].forEach(i => { g.beginPath(); g.arc(56 + i * 28, 52, 9, 0, 7); g.fill(); });
    const SW = 0.55, e = ease(Math.min(1, t / SW));
    const layer = (vv, tt, dy, alpha) => { g.save(); g.beginPath(); g.roundRect(0, 0, W, H, 46); g.clip(); g.globalAlpha = alpha; g.translate(0, dy); drawBody(vv, tt, g, W, H, accent, rgba); g.restore(); };
    if (v.prev && t < SW) { layer(v.prev, (now() - v.prev.at) / 1000, -e * H * 0.55, 1 - e); layer(v, t, (1 - e) * H * 0.55, e); } else layer(v, t, 0, 1);
    if (m.typing) {
      const n = Math.floor((now() / 1000 * 9) % 12), y = 52;
      g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.roundRect(150, y - 16, 300, 32, 16); g.fill();
      g.fillStyle = accent; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(170 + i * 22, y, 5, 0, 7); g.fill(); }
      if ((now() / 500 | 0) % 2) g.fillRect(166 + n * 22, y - 11, 3, 22);
    }
    if (v.data && v.data.demo) { g.fillStyle = rgba(0.85); g.beginPath(); g.roundRect(W - 150, H - 58, 104, 34, 17); g.fill(); g.fillStyle = '#fff'; g.font = `700 22px ${FONT}`; g.textAlign = 'center'; g.fillText('DEMO', W - 98, H - 34); g.textAlign = 'left'; }
    if (v.kind !== 'idle') {
      const th = H * 0.18, span = H - 200 - th, ty = 90 + ((v.seq || 0) % 6) / 5 * span * (v.prev && t < SW ? e : 1) + (v.prev && t < SW ? ((v.prev.seq || 0) % 6) / 5 * span * (1 - e) : 0);
      g.fillStyle = 'rgba(36,36,46,.08)'; g.beginPath(); g.roundRect(W - 22, 90, 8, H - 200, 4); g.fill(); g.fillStyle = rgba(0.55); g.beginPath(); g.roundRect(W - 22, ty, 8, th, 4); g.fill();
    }
  }
  // 화면 종류: 데이터 수집(채워지는 리스트) · 분석(막대) · 추세(선) · 비율(도넛) · 비교(다중 막대) · 보고서(문서) · 검증(체크리스트) · 완료(체크) · 오류(경고) · 회의(역할표)
  // 데모 데이터는 숫자 없이 모양만 그린다.
  function drawBody(v, t, g, W, H, accent, rgba) {
    const d = v.data || {}, demo = !!d.demo;
    const title = s => { g.fillStyle = C.mu; g.font = `600 34px ${FONT}`; g.textAlign = 'right'; g.fillText(s, W - 46, 64); g.textAlign = 'left'; };
    const none = () => { g.fillStyle = C.mu; g.font = `600 44px ${FONT}`; g.textAlign = 'center'; g.fillText('데이터 없음', W / 2, H / 2 + 14); g.textAlign = 'left'; };
    const k = ease(Math.min(1, t / 1.1)), cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
    if (v.kind === 'idle') { title('대기 중'); return; }
    if (v.kind === 'list') {
      title('데이터 수집'); const rows = demo ? Array.from({ length: 6 }, (_, i) => ['', 1 - i * 0.13]) : (d.rows || []); if (!rows.length) return none();
      const max = Math.max(...rows.map(r => r[1]), 1), shown = Math.min(rows.length, Math.floor(t * 4) + 1);
      rows.slice(0, 6).forEach(([name, val], i) => {
        if (i >= shown) return; const y = 120 + i * ((H - 170) / 6);
        g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.roundRect(50, y, W - 100, (H - 170) / 6 - 12, 12); g.fill();
        g.fillStyle = accent; g.beginPath(); g.roundRect(64, y + 14, 14, 14, 7); g.fill();
        if (!demo) { g.fillStyle = C.tx; g.font = `600 26px ${FONT}`; g.fillText(cut(name, 12), 90, y + 30); g.textAlign = 'right'; g.fillText(kn(val), W - 70, y + 30); g.textAlign = 'left'; }
        else { g.fillStyle = 'rgba(36,36,46,.12)'; g.beginPath(); g.roundRect(90, y + 14, (W - 260) * val, 16, 8); g.fill(); }
      });
      return;
    }
    if (v.kind === 'load') {
      title('데이터 수집'); const ga = g.globalAlpha;
      for (let i = 0; i < 10; i++) { const a = t * 3.5 + i / 10 * Math.PI * 2; g.fillStyle = accent; g.globalAlpha = ga * (0.15 + 0.85 * (i / 10)); g.beginPath(); g.arc(W / 2 + Math.cos(a) * 80, H / 2 + 24 + Math.sin(a) * 80, 15, 0, 7); g.fill(); }
      g.globalAlpha = ga; return;
    }
    if (v.kind === 'bars' || v.kind === 'compare') {
      title(v.kind === 'bars' ? '데이터 분석' : '비교 분석');
      const b = demo ? [['', .9, .7], ['', .65, .7], ['', .5, .42], ['', .38, .45], ['', .24, .3]] : (d.bars || []).filter(x => x[1] > 0).slice(0, 5); if (!b.length) return none();
      const two = v.kind === 'compare', max = Math.max(...b.map(x => Math.max(x[1], two ? x[2] || 0 : 0)), 1), x0 = 70, y0 = H - 76, bw = (W - 140) / b.length;
      b.forEach(([name, val, val2], i) => {
        const wob = 1 + Math.sin(t * 3 + i) * 0.025 * Math.min(1, t), x = x0 + i * bw + bw * 0.16, w = two ? bw * 0.32 : bw * 0.6;
        [[val, accent], ...(two ? [[val2, 'rgba(36,36,46,.22)']] : [])].forEach(([vv, col], j) => {
          const h = (H - 240) * (vv || 0) / max * k * wob, xx = x + j * (w + 6);
          const gr = g.createLinearGradient(0, y0 - h, 0, y0); gr.addColorStop(0, col); gr.addColorStop(1, j ? col : rgba(0.35));
          g.fillStyle = gr; g.beginPath(); g.roundRect(xx, y0 - h, w, Math.max(h, 1), 10); g.fill();
        });
        if (!demo) {
          g.fillStyle = C.tx; g.font = `700 28px ${FONT}`; g.textAlign = 'center'; g.fillText(kn(val), x + (two ? w : w / 2), y0 - (H - 240) * val / max * k - 14);
          g.fillStyle = C.mu; g.font = `500 24px ${FONT}`; g.fillText(cut(name, 6), x + (two ? w : w / 2), y0 + 38); g.textAlign = 'left';
        }
      });
      if (two && !demo) { g.font = `600 24px ${FONT}`; g.fillStyle = accent; g.fillText('● 지금', 70, 120); g.fillStyle = C.mu; g.fillText('● 7일 평균', 180, 120); }
      return;
    }
    if (v.kind === 'line') {
      title('추세 분석'); const s = demo ? [[0, .3], [1, .5], [2, .42], [3, .7], [4, .66], [5, .9]] : (d.series || []).filter(p => p[1] != null); if (s.length < 2) return none();
      const vals = s.map(p => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), x0 = 70, x1 = W - 70, y0 = H - 80, y1 = 150;
      const X = i => x0 + (x1 - x0) * i / (s.length - 1), Y = val => y0 - (y0 - y1) * (val - lo) / ((hi - lo) || 1), n = Math.max(1, Math.ceil((s.length - 1) * k));
      g.beginPath(); g.moveTo(X(0), y0); for (let i = 0; i <= n; i++) g.lineTo(X(i), Y(vals[i])); g.lineTo(X(n), y0); g.closePath();
      const ar = g.createLinearGradient(0, y1, 0, y0); ar.addColorStop(0, rgba(0.28)); ar.addColorStop(1, rgba(0)); g.fillStyle = ar; g.fill();
      g.strokeStyle = accent; g.lineWidth = 9; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i <= n; i++) i ? g.lineTo(X(i), Y(vals[i])) : g.moveTo(X(i), Y(vals[i])); g.stroke();
      g.fillStyle = accent; g.beginPath(); g.arc(X(n), Y(vals[n]), 13, 0, 7); g.fill();
      if (!demo) { g.fillStyle = C.tx; g.font = `700 32px ${FONT}`; g.fillText(cut(d.label || '', 18), 70, 124); }
      return;
    }
    if (v.kind === 'donut') {
      title('비율 분석'); const p = demo ? [['', 5], ['', 3], ['', 2], ['', 1.4]] : (d.parts || []).filter(x => x[1] > 0).slice(0, 5); if (!p.length) return none();
      const tot = p.reduce((s, x) => s + x[1], 0), cx = W * 0.3, cy = H / 2 + 26, r = Math.min(W, H) * 0.25;
      let a = -Math.PI / 2; const cols = [accent, rgba(0.75), rgba(0.55), rgba(0.38), rgba(0.22)];
      p.forEach(([, val], i) => { const da = val / tot * Math.PI * 2 * k; g.strokeStyle = cols[i]; g.lineWidth = r * 0.45; g.beginPath(); g.arc(cx, cy, r, a, a + da); g.stroke(); a += val / tot * Math.PI * 2; });
      g.font = `600 28px ${FONT}`;
      p.forEach(([name, val], i) => { const y = 160 + i * 64; g.fillStyle = cols[i]; g.beginPath(); g.roundRect(W * 0.56, y - 24, 26, 26, 7); g.fill(); if (!demo) { g.fillStyle = C.tx; g.fillText(cut(name, 7) + ' ' + Math.round(val / tot * 100) + '%', W * 0.56 + 40, y); } else { g.fillStyle = 'rgba(36,36,46,.12)'; g.beginPath(); g.roundRect(W * 0.56 + 40, y - 20, 160, 18, 9); g.fill(); } });
      return;
    }
    if (v.kind === 'verify') {
      title('검증'); const items = demo ? [['', true], ['', true], ['', true]] : (d.checks || []); if (!items.length) return none();
      const shown = Math.min(items.length, Math.floor(t * 2.2) + 1);
      items.slice(0, 5).forEach(([label, ok], i) => {
        const y = 140 + i * 80; g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.roundRect(50, y - 40, W - 100, 62, 14); g.fill();
        if (i < shown) { g.fillStyle = ok ? accent : '#f0a23a'; g.beginPath(); g.arc(90, y - 9, 18, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); if (ok) { g.moveTo(81, y - 9); g.lineTo(88, y - 2); g.lineTo(100, y - 16); } else { g.moveTo(90, y - 18); g.lineTo(90, y - 8); g.moveTo(90, y - 1); g.lineTo(90, y); } g.stroke(); }
        if (!demo) { g.fillStyle = C.tx; g.font = `500 26px ${FONT}`; g.fillText(cut(label, 22), 124, y); } else { g.fillStyle = 'rgba(36,36,46,.12)'; g.beginPath(); g.roundRect(124, y - 20, W * 0.45, 18, 9); g.fill(); }
      });
      return;
    }
    if (v.kind === 'doc') {
      title(d.title || '보고서 작성'); const L = demo ? ['', '', '', ''] : (d.lines || []).slice(0, 5); if (!L.length) return none();
      if (demo) { L.forEach((_, i) => { g.fillStyle = i ? 'rgba(36,36,46,.12)' : rgba(0.5); g.beginPath(); g.roundRect(60, 120 + i * 66, (W - 160) * Math.min(1, t * 0.8 - i * 0.2 + 0.2) * (i ? 0.8 : 0.5), 24, 12); g.fill(); }); return; }
      const chars = Math.floor(t * 40); let used = 0, lastY = 150;
      L.forEach((s, i) => { const show = s.slice(0, Math.max(0, chars - used)); used += s.length; g.fillStyle = i === 0 ? accent : C.tx; g.font = i === 0 ? `700 38px ${FONT}` : `500 32px ${FONT}`; g.fillText(show, 60, 150 + i * 66); if (show) lastY = 150 + i * 66; });
      if ((t * 2) % 1 < 0.5) { g.fillStyle = accent; g.fillRect(60, lastY + 16, 28, 5); }
      return;
    }
    if (v.kind === 'plan') {
      title('업무 분배'); const m = d.members || [];
      m.slice(0, 6).forEach((a, i) => { const col = i % 2, row = Math.floor(i / 2), x = 60 + col * (W - 120) / 2, y = 130 + row * 82;
        if (t * 3 < i * 0.6) return; g.fillStyle = 'rgba(255,255,255,.72)'; g.beginPath(); g.roundRect(x, y - 40, (W - 140) / 2, 62, 14); g.fill();
        g.fillStyle = a.color; g.beginPath(); g.arc(x + 32, y - 9, 13, 0, 7); g.fill(); g.fillStyle = C.tx; g.font = `700 26px ${FONT}`; g.fillText(a.nickname, x + 56, y - 2); g.fillStyle = C.mu; g.font = `500 22px ${FONT}`; g.fillText(cut(a.role, 7), x + 56 + g.measureText(a.nickname).width + 70, y - 2); });
      return;
    }
    if (v.kind === 'done') {
      title('완료'); const cx = W / 2, cy = H / 2 + 14, r = 94 * (0.6 + 0.4 * k);
      g.fillStyle = '#105BFF'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 18; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(cx - 40, cy + 2); g.lineTo(cx - 10, cy + 32); g.lineTo(cx + 44, cy - 30); g.stroke();
      return;
    }
    if (v.kind === 'error') {
      title('오류'); const cx = W / 2, cy = H / 2 + 4, r = 70 * (0.7 + 0.3 * k);
      g.fillStyle = '#f0a23a'; g.beginPath(); g.moveTo(cx, cy - r); g.lineTo(cx + r * 1.05, cy + r * 0.75); g.lineTo(cx - r * 1.05, cy + r * 0.75); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = '#f0a23a'; g.stroke(); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx, cy - r * 0.4); g.lineTo(cx, cy + r * 0.2); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy + r * 0.48, 7, 0, 7); g.fill();
      if (d.msg) { g.fillStyle = C.tx; g.font = `600 28px ${FONT}`; g.textAlign = 'center'; g.fillText(cut(d.msg, 24), cx, H - 50); g.textAlign = 'left'; }
    }
  }

  // ---------- 충전 스테이션: 낮은 원형 플랫폼 · 실버 · 하늘색 LED · 번개 아이콘 · 충전 중 퍼지는 빛
  const boltTex = canvasTex(128, 128, g => { g.fillStyle = '#7fd4ff'; g.shadowColor = '#bfeaff'; g.shadowBlur = 10; g.beginPath(); g.moveTo(72, 14); g.lineTo(36, 72); g.lineTo(60, 72); g.lineTo(52, 116); g.lineTo(92, 52); g.lineTo(66, 52); g.closePath(); g.fill(); });
  const stationMat = new THREE.MeshPhysicalMaterial({ color: '#eef0f6', metalness: 0.55, roughness: 0.3, clearcoat: 0.7, envMapIntensity: 1.3 });
  const stations = ZONES.charge.map((frac, i) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(lathe([[0, 0], [0.82, 0], [0.86, 0.03], [0.84, 0.08], [0.78, 0.1], [0, 0.1]], 64), stationMat));
    const led = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.016, 8, 96), new THREE.MeshBasicMaterial({ color: '#8fdcff', toneMapped: false, transparent: true, opacity: 0.85 })); led.rotation.x = Math.PI / 2; led.position.y = 0.105; g.add(led);
    const bolt = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: boltTex, transparent: true, toneMapped: false, depthWrite: false })); bolt.rotation.x = -Math.PI / 2; bolt.position.y = 0.106; g.add(bolt);
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.76, 96), new THREE.MeshBasicMaterial({ color: '#9fe2ff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); wave.rotation.x = -Math.PI / 2; wave.position.y = 0.02; g.add(wave);
    blob(g, 2.2, 2.2, 0.28);
    scene.add(g);
    return { i, frac, g, led, wave, pos: new THREE.Vector3(), occupant: null, phase: i * 0.7 };
  });

  // ---------- FX: 파티클(이동 잔상·별빛·전달 빛) · 원형 파동 · 바닥 연결선 (개수 제한, 미리 만들어 재사용)
  const MAX_P = reduce ? 0 : mobile ? 40 : 90;
  const particles = Array.from({ length: MAX_P }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); s.visible = false; s.renderOrder = 8; scene.add(s); return { s, life: 0, max: 1, vel: new THREE.Vector3(), size: 0.1, from: null, to: null, arc: 0, kind: '' }; });
  let pIdx = 0;
  const spawn = (pos, { color = '#ffffff', life = 0.35, size = 0.12, vel = null, star = false, from = null, to = null, arc = 0 } = {}) => {
    if (!MAX_P) return null; const p = particles[pIdx = (pIdx + 1) % MAX_P];
    p.s.visible = true; p.s.position.copy(pos); p.s.material.color.set(color); p.s.material.map = star ? starTex : glowTex; p.s.material.needsUpdate = true;
    p.life = p.max = life; p.size = size; p.vel.copy(vel || new THREE.Vector3()); p.from = from && from.clone(); p.to = to && to.clone(); p.arc = arc; return p;
  };
  const waves = Array.from({ length: 4 }, () => { const m = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: '#fff4d6', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 9; scene.add(m); return { m, t: 1, size: 1 }; });
  let wIdx = 0;
  const wave = (pos, size) => { const w = waves[wIdx = (wIdx + 1) % waves.length]; w.m.visible = true; w.m.position.copy(pos); w.t = 0; w.size = size; };
  const LINK_COL = { idle: '#cfefff', transfer: '#bfeaff', work: '#a8dcff', done: '#9fe7b9', error: '#ffc07a' };
  const links = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#cfefff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.016; m.renderOrder = 3; m.visible = false; scene.add(m);
    return { m, a: null, b: null, mode: 'idle', op: 0, kill: 0, lastOrb: 0 };
  });
  const linkOf = (a, b) => links.find(l => l.a && ((l.a === a && l.b === b) || (l.a === b && l.b === a)));
  const setLink = (a, b, mode) => { let l = linkOf(a, b) || links.find(x => !x.a); if (!l) return; l.a = a; l.b = b; l.mode = mode; l.kill = mode === 'done' ? now() + 1600 : 0; };

  // ---------- 에이전트 만들기
  const agents = [], byId = {};
  const badges = $('mobadges');
  AGENTS.forEach((cfg, i) => {
    const a = { ...cfg, i, R: Robot(cfg), state: 'SLEEPING', prevState: null, stateAt: now(), pos: new THREE.Vector3(), target: new THREE.Vector3(), speed: rand(2.2, 2.8), taskId: null, partner: null, duration: 0, emotion: 'neutral', emoUntil: 0, anim: 0,
      phase: i * 1.37 + 0.3, tempo: 0.9 + ((i * 37) % 20) / 100, move: null, bounceAt: -1e9, jumpAt: -1e9, off: new THREE.Vector3(), yaw: 0, faceYaw: null, faceAt: null, lookAt: null, lookMode: '', sleepK: 1, workK: 0, bobY: 1.15,
      flags: {}, ik: { L: null, R: null }, busy: 0, queue: Promise.resolve(), tok: {}, nextIdle: now() + rand(4000, 12000), anchor: null, desk: null, reserved: null };
    if (cfg.accessory) wear(a.R, cfg.accessory);
    scene.add(a.R.root);
    if (!mobile) { a.G = Robot(cfg, true); a.G.root.scale.y = -1; scene.add(a.G.root); [a.G.M.body, a.G.M.face].forEach(m => { m.transparent = true; m.opacity = 0.16; m.roughness = 1; m.clearcoat = 0; m.envMapIntensity = 0.3; }); if (cfg.accessory) wear(a.G, cfg.accessory); }
    a.shadow = blob(scene, 1.5, 1.2, 0.5);
    a.mon = HologramMonitor(cfg.color);
    a.badge = document.createElement('div'); a.badge.className = 'mobadge'; a.badge.dataset.s = 'SLEEPING';
    a.badge.innerHTML = `<span class="mobst" style="--c:${cfg.color}">${spin(cfg.color)}<i></i></span><b>${esc(cfg.nickname)}</b><span class="mobtx"></span>`;
    a.zzz = document.createElement('div'); a.zzz.className = 'mozzz'; a.zzz.setAttribute('aria-hidden', 'true'); a.zzz.innerHTML = '<i>z</i><i>z</i><i>Z</i>';
    a.emo = document.createElement('div'); a.emo.className = 'moemo'; a.emo.setAttribute('aria-hidden', 'true');
    badges.append(a.badge, a.zzz, a.emo);
    a.badge.addEventListener('click', () => select(a));
    agents.push(a); byId[a.id] = a;
  });
  const luda = byId.luda;
  // 루다 자리: 원형 플랫폼 (기존)
  const ludaRing = (() => {
    const col = new THREE.Color(LUDA.hi).lerp(new THREE.Color('#ffffff'), 0.12), g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.012, 8, 180), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, toneMapped: false })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; ring.renderOrder = 3;
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.05, 128), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false })); halo.rotation.x = -Math.PI / 2; halo.position.y = 0.01;
    g.add(ring, halo); scene.add(g); return { g, ring, halo, pulse: 0 };
  })();
  // 공용 홀로그램 (업무 전달·회의·2인 협업용 넓은 화면)
  const shared = HologramMonitor(LUDA.main, 1.5, 1);
  const pairMon = { pairL: HologramMonitor(PALETTE.Mint, 1.8, 1), pairR: HologramMonitor(PALETTE.Purple, 1.8, 1) };

  const trans = [];
  // ---------- 상태 머신
  const setState = (a, s, duration = 0) => {
    if (!STATES.includes(s)) return;
    if (a.state !== s) { a.prevState = a.state; a.state = s; a.stateAt = now(); trans.push([a.id, s]); if (trans.length > 400) trans.shift(); }
    a.duration = duration; a.anim = 0;
    a.badge.dataset.s = s; const tx = a.studyTx || ((a.main || a.busy) ? LABEL[s] || '' : ''); a.badge.querySelector('.mobtx').textContent = tx;
    a.badge.setAttribute('aria-label', `${a.nickname} ${tx || (s === 'SLEEPING' ? '자는 중' : '대기 중')}`);
    if (a === selected) drawAgentInfo();
  };
  const EMO = {
    think: '<b>?</b>', surprise: '<b>!</b>',
    sweat: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 3c3 4.5 5 7.2 5 10a5 5 0 0 1-10 0c0-2.8 2-5.5 5-10z" fill="#7cc8ff"/></svg>',
    warn: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 3l10 18H2z" fill="#f0a23a"/><path d="M12 10v5M12 18v.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="10" fill="#105BFF"/><path d="M7 12.5l3.5 3.5L17 9" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    call: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#105BFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg>',
    chat: '<span class="modots"><i></i><i></i><i></i></span>',
    star: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 2l2.6 6.5L21 9l-5 4.3L17.5 20 12 16.5 6.5 20 8 13.3 3 9l6.4-.5z" fill="#FFBC00"/></svg>',
    note: '<span class="modots"><i></i><i></i><i></i></span>',
  };
  const emote = (a, type, ms = 1400) => { a.emoType = type; a.emoUntil = type ? now() + ms : 0; a.emo.innerHTML = type ? EMO[type] || '' : ''; a.emo.className = 'moemo' + (type ? ' on mo-' + type : ''); };
  const feel = (a, emotion, ms = 1500) => { a.emotion = emotion; a.feelUntil = now() + ms; };

  // ---------- 카메라·배치 (쿼터뷰 고정, 해상도 변경 시 위치 다시 계산)
  const CAM = { yaw: THREE.MathUtils.degToRad(17), pitch: THREE.MathUtils.degToRad(30), dist: 30, target: new THREE.Vector3(0, 0.4, -0.6) };   // 2026-12-20: 쿼터뷰를 조금 멀리·위로 (한눈에 보이게)
  const camPos = (dx = 0, dy = 0) => {
    const yaw = CAM.yaw + dx * 0.012, pitch = CAM.pitch + dy * 0.008;
    return new THREE.Vector3(CAM.target.x + Math.sin(yaw) * Math.cos(pitch) * CAM.dist, CAM.target.y + Math.sin(pitch) * CAM.dist, CAM.target.z + Math.cos(yaw) * Math.cos(pitch) * CAM.dist);
  };
  const camBase = camPos();
  let S = 0.8, area = { x: 0, y: 76, w: 1, h: 1 }, W = 1, H = 1, laidOut = false;
  const BODYC = 1.15 + 0.17;   // 몸 중심 높이 (모델 단위)
  const toWorld = (fx, fy, planeY) => {
    const ndc = new THREE.Vector3(((area.x + fx * area.w) / W) * 2 - 1, -((area.y + fy * area.h) / H) * 2 + 1, 0.5).unproject(camera);
    const dir = ndc.sub(camera.position).normalize(), tt = (planeY - camera.position.y) / dir.y;
    const p = camera.position.clone().addScaledVector(dir, tt); p.y = 0; return p;
  };
  const fracOf = p => { const v = new THREE.Vector3(p.x, BODYC * S, p.z).project(camera); return [((v.x * 0.5 + 0.5) * W - area.x) / area.w, ((-v.y * 0.5 + 0.5) * H - area.y) / area.h]; };
  const frameAt = (p) => { const fx = camBase.x - p.x, fz = camBase.z - p.z, l = Math.hypot(fx, fz) || 1; return { fwd: new THREE.Vector3(fx / l, 0, fz / l), right: new THREE.Vector3(fz / l, 0, -fx / l), yaw: Math.atan2(fx, fz) }; };
  const spotW = f => toWorld(f[0], f[1], BODYC * S);
  const placeMon = (m, d) => { m.pos.copy(d.monPos); m.yaw = d.monYaw; m.y = d.mon && m.MH > 1.3 ? 1.1 : 1.0; };
  function deskFor(a) {   // 작업 자리 계산: 모니터 위치·방향 + 로봇이 서는 자리(화면 바로 뒤)
    if (a.main) {
      const home = spotW(ZONES.ludaHome), f = frameAt(home), monYaw = f.yaw - 0.42;
      const monPos = home.clone().addScaledVector(f.right, 1.62 * S).addScaledVector(f.fwd, 1.05 * S);
      const n = new THREE.Vector3(Math.sin(monYaw), 0, Math.cos(monYaw)), tg = new THREE.Vector3(Math.cos(monYaw), 0, -Math.sin(monYaw));
      return { home, monPos, monYaw, work: monPos.clone().addScaledVector(n, -0.5 * S).addScaledVector(tg, -0.12 * S), mon: a.mon, k: 1 };
    }
    for (const key of ['pairL', 'pairR']) {
      const z = ZONES[key], idx = z.members.indexOf(a.id); if (idx < 0) continue;
      const p0 = spotW(z.spots[0]), p1 = spotW(z.spots[1]), c = p0.clone().add(p1).multiplyScalar(0.5), f = frameAt(c);
      const monPos = c.clone().addScaledVector(f.fwd, 0.62 * S);
      return { home: idx ? p1 : p0, monPos, monYaw: f.yaw, work: c.clone().addScaledVector(f.right, (idx ? 0.98 : -0.98) * S), mon: pairMon[key], pair: key, k: 1 };
    }
    const sp = spotW(ZONES.solo[a.id] || [0.5, 0.5]), f = frameAt(sp);
    return { home: sp, monPos: sp.clone().addScaledVector(f.fwd, 0.55 * S), monYaw: f.yaw + (a.i % 2 ? 0.12 : -0.12), work: sp, mon: a.mon, k: 1 };
  }
  // 이동 가능 영역: 작업 영역(패널·상단 메뉴·하단 입력창 제외) 안, 좌우 식물 자리 제외, 화면 밖 제외
  const walkable = (p, margin = 0.04) => {
    const [fx, fy] = fracOf(p);
    if (fx < margin || fx > 1 - margin || fy < 0.06 || fy > 0.92) return false;
    if ((fx < 0.11 && fy > 0.7) || (fx > 0.92 && fy > 0.62)) return false;
    return Math.hypot(p.x, p.z) < R0 - 2.6;
  };
  const occupied = (p, self, r = 1.5) => agents.some(b => b !== self && (b.pos.distanceTo(p) < r * S || (b.move && b.target.distanceTo(p) < r * S) || (b.reserved && b.reserved.distanceTo(p) < r * S)));
  const nearDesk = p => Object.values(desks).some(d => d.mid && d.mid.distanceTo(p) < (d.foot + 0.6) * S) || agents.some(b => b.desk && (b.desk.monPos.distanceTo(p) < 1.4 * S || b.desk.work.distanceTo(p) < 1.0 * S)) || stations.some(s => s.pos.distanceTo(p) < 1.8 * S);
  function freeSpot(a, near = null, tries = 40) {
    let best = null, bestScore = -1e9;
    for (let i = 0; i < tries; i++) {
      const f = near ? fracOf(near) : [rand(0.08, 0.9), rand(0.12, 0.86)];
      if (near) { f[0] += rand(-0.14, 0.14); f[1] += rand(-0.12, 0.12); }
      const p = toWorld(f[0], f[1], BODYC * S);
      if (!walkable(p) || nearDesk(p)) continue;
      const fp = fracOf(p); if (agents.some(b => { if (b === a) return false; const fb = fracOf(b.move ? b.target : b.pos); return Math.abs(fb[0] - fp[0]) < 0.09 && Math.abs(fb[1] - fp[1]) < 0.16; })) continue;   // 화면에서 겹치지 않게
      const score = Math.min(...agents.filter(b => b !== a).map(b => Math.min(b.pos.distanceTo(p), b.reserved ? b.reserved.distanceTo(p) : 99))) - (near ? near.distanceTo(p) * 0.3 : 0);
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best && bestScore > 1.5 * S ? best : (best || a.pos.clone());
  }

  function layout() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return false;
    W = w; H = h; renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = w / h < 0.9 ? 44 : 32;
    camera.position.copy(camBase); camera.lookAt(CAM.target); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const pr = panel.getBoundingClientRect(), br = box.getBoundingClientRect(), fr = form.getBoundingClientRect();
    const right = w >= 820 && !panel.classList.contains('folded') ? pr.left - br.left - 16 : w;
    area = { x: 0, y: 76, w: Math.max(200, right), h: Math.max(200, fr.top - br.top - 76 - 10) };
    // 로봇 본체 높이 ≈ 화면 높이의 12% (루다 자리 기준, 예전 19%). 사람 수와 무관하게 고정
    const frac = w / h < 0.9 ? 0.085 : 0.125;
    for (let k = 0; k < 2; k++) { const p = toWorld(...ZONES.ludaHome, BODYC * S); p.y = BODYC * S; S = frac * 2 * camera.position.distanceTo(p) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 1.72; }
    agents.forEach(a => { a.R.root.scale.setScalar(S); if (a.G) a.G.root.scale.set(S, -S, S); a.shadow.scale.setScalar(S); a.desk = deskFor(a); });
    stations.forEach(s => { s.pos.copy(spotW(s.frac)); s.g.position.copy(s.pos); s.g.scale.setScalar(S); });
    placeMon(luda.mon, luda.desk); ['pairL', 'pairR'].forEach(k => placeMon(pairMon[k], byId[ZONES[k].members[0]].desk));
    ['pairL', 'pairR'].forEach(k => {   // 데스크: 두 로봇 작업 자리 가운데, 화면 쪽을 향하게
      const c = spotW(ZONES[k].spots[0]).add(spotW(ZONES[k].spots[1])).multiplyScalar(0.5), f = frameAt(c), d = desks[k];
      d.g.position.copy(c); d.g.rotation.y = f.yaw; d.g.scale.setScalar(S); d.mid = c.clone().addScaledVector(f.fwd, (k === 'pairL' ? 0.9 : 1.15) * S); d.front = c.clone().addScaledVector(f.fwd, 2.0 * S);
    });
    drawFloorLine(desks.pairL.front, desks.pairR.mid.clone().addScaledVector(frameAt(desks.pairR.mid).right, -2.1 * S));
    agents.forEach(a => { if (a.desk.mon === a.mon && !a.main && a.mon.on > 0.5) placeMon(a.mon, a.desk); });
    ludaRing.g.position.copy(luda.desk.home); ludaRing.g.scale.setScalar(S);
    const tall = w / h < 0.9, pl = toWorld(tall ? -0.32 : -0.04, 1.0, 0), prr = toWorld(tall ? 1.32 : (w + 20) / area.w, 1.0, 0);
    plants[0].position.copy(pl); plants[1].position.copy(prr); plants[0].scale.setScalar(tall ? 1.1 : 1.8); plants[1].scale.setScalar(tall ? 1.2 : 2.0);
    if (!laidOut) { laidOut = true; initialPlacement(); }
    else agents.forEach(a => { if (!a.move && a.anchor) { const p = anchorPos(a.anchor); if (p && p.distanceTo(a.pos) > 0.05 * S) startMove(a, p, { quick: true, keepState: true }); } });   // 해상도 변경: 자리로 부드럽게 보정
    return true;
  }
  const anchorPos = an => an.type === 'home' ? luda.desk.home : an.type === 'work' ? byId[an.id].desk.work : an.type === 'station' ? stations[an.i].pos : an.type === 'frac' ? toWorld(an.f[0], an.f[1], BODYC * S) : null;
  const setAnchor = (a, an) => { a.anchor = an; };
  function initialPlacement() {
    luda.pos.copy(luda.desk.home); setAnchor(luda, { type: 'home' }); setState(luda, 'SLEEPING'); luda.yaw = frameAt(luda.pos).yaw;
    luda.mon.on = 0; placeMon(luda.mon, luda.desk);
    // 시작: 멤버 로봇은 앞·옆·뒤에 흩어진 각자의 충전대에서 잠 (로봇이니까 충전하며 쉼). 프로젝트 상태가 오면 다시 자리 잡음
    agents.filter(a => !a.main).forEach((a, i) => {
      const st = stations.find(s => !s.occupant);
      if (st) { st.occupant = a; a.pos.copy(st.pos); setAnchor(a, { type: 'station', i: st.i }); setState(a, 'CHARGING'); a.sleepK = 1; }
      else { const p = freeSpot(a); a.pos.copy(p); setAnchor(a, { type: 'frac', f: fracOf(p) }); setState(a, 'IDLE'); a.sleepK = 0; }
      a.yaw = frameAt(a.pos).yaw + rand(-0.5, 0.5);
    });
  }
  new ResizeObserver(() => layout()).observe(box);

  // ---------- 자율 이동: 고개 → 상승 → 기울임 → 가속 → 곡선 경로 → 감속 → 작은 반동 → 부유 복귀 (경과 시간 기반)
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
  const bez = (p0, p1, p2, u, out) => out.set(0, 0, 0).addScaledVector(p0, (1 - u) * (1 - u)).addScaledVector(p1, 2 * (1 - u) * u).addScaledVector(p2, u * u);
  function planCurve(a, from, to, detour = 1) {
    const mid = from.clone().add(to).multiplyScalar(0.5), d = to.clone().sub(from), len = d.length() || 1;
    const perp = new THREE.Vector3(-d.z / len, 0, d.x / len);
    // 다른 로봇·협업 중인 두 로봇 사이를 피하는 쪽으로 휘게 (두 방향 중 장애물과 더 먼 쪽)
    const obstacles = agents.filter(b => b !== a).map(b => b.pos);
    links.filter(l => l.a && l.a !== a && l.b !== a).forEach(l => obstacles.push(l.a.pos.clone().add(l.b.pos).multiplyScalar(0.5)));
    let best = null, bestClear = -1;
    for (const k of [0.22, -0.22, 0.45, -0.45].map(x => x * detour)) {
      const c = mid.clone().addScaledVector(perp, k * len); let clear = 99;
      for (let u = 0.1; u < 0.95; u += 0.1) { bez(from, c, to, u, tmpA); obstacles.forEach(o => { clear = Math.min(clear, tmpA.distanceTo(o)); }); }
      if (clear > bestClear + 0.05 * S) { bestClear = clear; best = c; }
    }
    return best;
  }
  function startMove(a, dest, o = {}) {
    const from = a.pos.clone().add(a.off), d = from.distanceTo(dest);
    if (a.reserved) a.reserved = null;
    if (d < 0.04 * S) { a.pos.copy(dest); o.onArrive && o.onArrive(); return; }
    a.reserved = dest.clone(); a.target.copy(dest); a.off.set(0, 0, 0);
    const prep = o.quick ? 0.08 : rand(0.15, 0.3), dur = clamp(d / (a.speed * S), o.quick ? 0.5 : 0.8, 3.0);
    a.move = { p0: from, p1: planCurve(a, from, dest), p2: dest.clone(), start: now(), prep, dur, paused: 0, onArrive: o.onArrive, prevState: o.keepState ? null : a.state, keep: !!o.keepState, lastTrail: 0, waitFor: 0 };
    if (!o.keepState) setState(a, o.state || 'MOVING');
    a.lookAt = dest.clone(); a.lookAt.y = BODYC * S;
  }
  const moveTo = (a, dest, o = {}) => new Promise(res => startMove(a, dest, { ...o, onArrive: res }));
  const vel = new THREE.Vector3();
  function updateMove(a, t, dt) {
    const m = a.move; if (!m) { a.speedK = damp(a.speedK || 0, 0, 6, dt); return; }
    const el = (t - m.start) / 1000 - m.paused;
    if (el < m.prep) { a.rise = damp(a.rise || 0, 0.12, 10, dt); return; }   // 준비: 목적지를 보고 살짝 상승
    let u = (el - m.prep) / m.dur;
    // 충돌 방지: 앞쪽이 다른 로봇과 겹치면 잠깐 기다림 → 오래 막히면 더 크게 돌아가는 경로로 다시
    const ahead = bez(m.p0, m.p1, m.p2, clamp(u + 0.08, 0, 1), tmpB);
    const blocker = agents.find(b => b !== a && b.state !== 'CHARGING' && !(a.partner && a.partner === b) && b.pos.distanceTo(ahead) < 1.15 * S && (!b.move || b.i < a.i) && ahead.distanceTo(m.p2) > 0.6 * S);
    if (blocker && u < 0.92) {
      m.paused += dt; m.waitFor += dt;
      if (m.waitFor > 1.2) { m.waitFor = 0; m.p0 = a.pos.clone(); m.p1 = planCurve(a, m.p0, m.p2, 2); m.start = t; m.paused = 0; m.prep = 0; }
      return;
    }
    u = clamp(u, 0, 1);
    const eu = ease(u);
    bez(m.p0, m.p1, m.p2, eu, tmpA);
    vel.copy(tmpA).sub(a.pos); const sp = vel.length() / Math.max(dt, 1e-3) / (a.speed * S * 1.6);
    a.speedK = damp(a.speedK || 0, clamp(sp, 0, 1), 8, dt);
    if (vel.lengthSq() > 1e-8) { a.moveDir = (a.moveDir || new THREE.Vector3()).copy(vel).normalize(); a.yawT = Math.atan2(a.moveDir.x, a.moveDir.z); }
    a.pos.copy(tmpA);
    if (MAX_P && a.speedK > 0.3 && t - m.lastTrail > 55) {   // 뒤쪽에 작은 빛 입자 (0.35초 안에 사라짐)
      m.lastTrail = t; tmpC.copy(a.pos).addScaledVector(a.moveDir, -0.45 * S); tmpC.y = (a.bobY - 0.1) * S;
      spawn(tmpC, { color: new THREE.Color(a.color).lerp(new THREE.Color('#ffffff'), 0.5), life: 0.35, size: 0.16 * S });
    }
    if (u >= 1) {   // 도착: 작은 반동(0.2초) 후 원래 부유
      a.move = null; a.reserved = null; a.bounceAt = t; a.rise = 0;
      if (!m.keep && a.state === 'MOVING') setState(a, ['ANALYZING', 'WORKING', 'COLLABORATING', 'MEETING', 'RETRYING', 'THINKING', 'SLEEPING', 'CHARGING'].includes(m.prevState) ? m.prevState : 'IDLE');   // 도착하면 하던 일로, 아니면 대기
      a.lookAt = null; m.onArrive && m.onArrive();
    } else a.rise = damp(a.rise || 0, 0.12, 6, dt);
  }

  // ---------- 포즈 (상태·감정 → 몸·고개·팔·눈). 기존 분석·작업·수면 애니메이션 유지
  const DOWN = new THREE.Vector3(0, -1, 0), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), eul = new THREE.Euler(), headW = new THREE.Vector3(), lookV = new THREE.Vector3(), dirV = new THREE.Vector3();
  const mouse = new THREE.Vector2(0, 0), par = { x: 0, y: 0 }; let hovering = false, T = 0;
  function aimArm(a, arm, target, k, dt, dur = 0.465) {   // 손(손바닥) 위치를 실제 월드 좌표에 맞춘다
    const base = arm.userData.base, shoulder = a.R.body.localToWorld(tmpA.copy(base));
    dirV.copy(target).sub(shoulder); const dist = dirV.length(); dirV.normalize();
    a.R.body.getWorldQuaternion(qA).invert(); dirV.applyQuaternion(qA);
    qB.setFromUnitVectors(DOWN, dirV); arm.quaternion.slerp(qB, 1 - Math.exp(-k * dt));
    const ext = clamp(dist / S - 0.36, 0, 0.24); arm.userData.ext = damp(arm.userData.ext, ext, k, dt);
    arm.position.copy(base).addScaledVector(dirV, arm.userData.ext);
  }
  function eulerArm(arm, rx, rz, hx, k, dt) {
    qB.setFromEuler(eul.set(rx, 0, rz)); arm.quaternion.slerp(qB, 1 - Math.exp(-k * dt));
    arm.userData.ext = damp(arm.userData.ext, 0, k, dt); arm.position.copy(arm.userData.base);
    arm.userData.hand.rotation.x = damp(arm.userData.hand.rotation.x, hx, k, dt);
  }
  function pose(a, t, dt) {
    const R = a.R, st = a.state, ph = T * a.tempo + a.phase, F = a.flags;
    if (a.feelUntil && t > a.feelUntil) a.emotion = 'neutral';
    if (a.emoUntil && t > a.emoUntil) emote(a, null);
    const sleeping = st === 'SLEEPING' || st === 'CHARGING';
    a.sleepK = damp(a.sleepK, sleeping ? 1 : 0, sleeping ? 1.1 : st === 'WAKING' ? 1.6 : 3.5, dt);
    const atDesk = a.desk && a.pos.distanceTo(a.desk.work) < 0.3 * S && !a.move;
    const working = ['WORKING', 'ANALYZING', 'RETRYING', 'COLLABORATING'].includes(st) && atDesk;
    a.workK = damp(a.workK, working ? 1 : 0, 3, dt); const wk = a.workK;
    // 높이: 기본 부유 · 작업 중 화면 위로 얼굴 · 잠 낮게 · 이동 시 상승 · 도착 반동 · 점프
    const bounce = (t - a.bounceAt) / 1000 < 0.2 ? Math.sin((t - a.bounceAt) / 200 * Math.PI) * -0.05 : 0;
    const jt = (t - a.jumpAt) / 1000, jump = jt < 0.6 ? Math.sin(jt / 0.6 * Math.PI) * 0.32 : 0;
    const breathe = a.sleepK > 0.5 ? Math.sin(ph * 0.7) * 0.03 : Math.sin(ph * 1.25) * (reduce ? 0.02 : 0.06);
    let bob = 1.15 + wk * 0.56 - a.sleepK * (st === 'CHARGING' ? 0.28 : 0.1) + breathe + (a.rise || 0) + bounce + jump;
    if (F.hf) bob = 1.25 + Math.sin(ph * 1.25) * 0.01;   // 하이파이브: 두 로봇 높이를 같게
    a.bobY = damp(a.bobY, bob, F.hf ? 10 : 8, dt); R.bob.position.y = a.bobY;
    R.bob.rotation.z = Math.sin(ph * 0.8) * 0.03 * (1 - wk * 0.6) + (F.playful ? Math.sin(ph * 6) * 0.12 : 0);
    // 몸 방향 (월드 기준 yaw)
    let yawT = a.yaw;
    if (a.move && a.yawT != null && (t - a.move.start) / 1000 > a.move.prep) yawT = a.yawT;
    else if (a.faceAt) yawT = Math.atan2(a.faceAt.x - a.pos.x, a.faceAt.z - a.pos.z);
    else if (a.faceYaw != null) yawT = a.faceYaw;
    else if (working && a.desk) yawT = a.desk.monYaw;
    else { const fy = frameAt(a.pos).yaw; yawT = a.main && a.state !== 'SLEEPING' ? fy : fy + Math.sin(ph * 0.11) * 0.35; }
    if (F.spinAt && t - F.spinAt < 1200) yawT += ease((t - F.spinAt) / 1200) * Math.PI * 2;
    a.yaw += angDiff(a.yaw, yawT) * (1 - Math.exp(-(a.move ? 5 : 3) * dt));
    R.body.rotation.y = a.yaw;
    // 기울임: 이동 방향으로 최대 12° · 작업 중 화면 쪽 · 잠 앞으로 · 놀람 뒤로 · 하이파이브 젖힘
    let tiltF = wk * 0.06 + a.sleepK * 0.08 + (a.emotion === 'focus' ? 0.08 : 0) - (a.emotion === 'surprise' ? 0.12 : 0) + (F.lean || 0), tx = 0, tz = 0;
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    tx += tiltF * fz; tz -= tiltF * fx;
    if (a.move && a.moveDir) { const k = 0.21 * a.speedK; tx += k * a.moveDir.z; tz -= k * a.moveDir.x; }
    R.lean.rotation.x = damp(R.lean.rotation.x, tx, 4, dt); R.lean.rotation.z = damp(R.lean.rotation.z, tz, 4, dt);
    // 고개: 보는 곳 (목적지 / 화면 / 상대 / 사용자 / 마우스 / 두리번)
    R.head.getWorldPosition(headW);
    if (a.lookAt) lookV.copy(a.lookAt);
    else if (working && a.desk) { lookV.copy(a.desk.mon.pos); lookV.y = (a.desk.mon.y + 0.1) * S; }
    else if (a.main && hovering && st === 'IDLE') { dirV.set(mouse.x, mouse.y, 0.5).unproject(camera).sub(camera.position).normalize(); lookV.copy(camera.position).addScaledVector(dirV, camera.position.distanceTo(headW)); }
    else lookV.copy(camera.position);
    let hy = clamp(angDiff(a.yaw, Math.atan2(lookV.x - headW.x, lookV.z - headW.z)), -0.6, 0.6);
    let hp = clamp(-Math.atan2(lookV.y - headW.y, Math.hypot(lookV.x - headW.x, lookV.z - headW.z)), -0.2, working ? 0.26 : 0.24), hr = 0;
    if (a.lookMode === 'around' || st === 'WAKING') hy = Math.sin(ph * 1.6) * 0.55;
    if (a.emotion === 'panic') hy = Math.sin(t / 1000 * 7) * 0.5;
    if (a.emotion === 'think' || F.tilt) hr = 0.22;
    if (a.emotion === 'fail') hp = 0.32;
    if (F.nodAt && t - F.nodAt < 900) hp += Math.max(0, Math.sin((t - F.nodAt) / 900 * Math.PI * 3)) * 0.22;
    R.head.rotation.y = damp(R.head.rotation.y, hy * (1 - a.sleepK), 4.5, dt);
    R.head.rotation.x = damp(R.head.rotation.x, hp * (1 - a.sleepK) + a.sleepK * 0.34 + wk * Math.sin(ph * 6) * 0.02, 4, dt);
    R.head.rotation.z = damp(R.head.rotation.z, hr + a.sleepK * 0.13 + Math.sin(ph * 0.7) * 0.03 * a.sleepK, 2.5, dt);
    // 팔
    const swipeP = (t - (a.swipeAt || -1e9)) / 700;
    [R.armL, R.armR].forEach((arm, i) => {
      const s = arm.userData.s, side = s > 0 ? 'L' : 'R', ik = a.ik[side];
      if (ik) return aimArm(a, arm, ik, F.hf ? 16 : 8, dt);
      let rz = s * (0.38 + Math.sin(ph * 1.25 + i) * 0.04), rx = 0, hx = 0, k = 6;
      if (a.sleepK > 0.5 || a.emotion === 'fail') { rz = s * 0.14; rx = 0.16; }                       // 힘 빠진 팔
      if (a.move && a.speedK > 0.15) { rx = 0.5 * a.speedK; rz = s * 0.3; }                           // 이동: 팔이 뒤로
      if (wk > 0.3) {   // 타이핑: 두 손을 화면에 대고 번갈아 톡톡 + 쓸어 넘기기
        const tap = Math.pow(Math.max(0, Math.sin(ph * 13 * (a.emotion === 'focus' ? 1.3 : 1) + i * 2.1)), 4);
        rx = -1.05 + tap * 0.15 + Math.sin(ph * 1.7 + i * 1.3) * 0.06; rz = s * (0.05 + Math.sin(ph * 2.3 + i) * 0.07); hx = 0.55 - tap * 0.3; k = 14;
        if (s < 0 && swipeP >= 0 && swipeP < 1) { rx = -1.4 + ease(swipeP) * 0.7; rz = s * 0.02; hx = 0.2; }
      }
      if (F.stretch) { rz = s * (2.85 + Math.sin(ph * 2) * 0.1); rx = -0.1; }                         // 스트레칭
      if (a.emotion === 'joy' || a.emotion === 'success') { rz = s * (2.5 + Math.sin(ph * 8) * 0.12); rx = -0.2; }   // 양팔 번쩍
      if (F.wave && s < 0) { rz = -2.4 + Math.sin(ph * 9) * 0.32; rx = -0.15; }                       // 손 흔들기
      if (F.raise === side) { rz = s * 2.75; rx = -0.15; }                                             // 손 들기 (질문)
      if (F.present && s < 0) { rz = -1.15; rx = -0.75; hx = -0.6; }                                   // 손바닥 펴서 설명
      eulerArm(arm, rx, rz, hx, k, dt);
    });
    // 고민: 한 손을 턱 근처로, 가리키기: 화면 쪽으로 (IK)
    if (a.emotion === 'think' && !a.ik.R) { tmpC.set(0.12, -0.5, 0.52); R.head.localToWorld(tmpC); aimArm(a, R.armR, tmpC, 6, dt); }
    if (F.pointAt) aimArm(a, R.armR, F.pointAt, 6, dt);
    // 눈: 기본 ∩ · 잠 ︶ · 웃음 크게 · 집중 좁게 · 놀람 동그랗게 · 당황 흔들림 · 실패 처짐
    const blink = ((ph * 0.9) % 4.3) > 4.18 ? 0.15 : 1, emo = a.emotion;
    const round = emo === 'surprise', happy = emo === 'joy' || emo === 'success' || st === 'SUCCESS' || F.hfSmile;
    R.eyes.forEach((e, i) => {
      e.visible = !round;
      const sad = emo === 'fail', sl = a.sleepK > 0.55;
      e.rotation.z = damp(e.rotation.z, sl ? Math.PI : sad ? Math.PI + (i ? -0.35 : 0.35) : 0, 7, dt);
      e.scale.y = damp(e.scale.y, sl ? 0.5 : sad ? 0.7 : happy ? 1.25 : (wk > 0.5 || emo === 'focus') ? 0.8 * blink : blink, 10, dt);
      e.scale.x = damp(e.scale.x, happy ? 1.12 : 1, 6, dt);
      e.position.x = e.userData.bx + (emo === 'panic' ? Math.sin(t / 1000 * 40 + i) * 0.015 : 0);
    });
    R.eyesO.forEach(o => { o.visible = round; });
    R.M.glow.opacity = damp(R.M.glow.opacity, a.sleepK > 0.5 ? 0.06 : working ? 0.4 : 0.28, 3, dt);
    // 루트 위치 + 반사 + 그림자 (높이가 올라갈수록 옅게)
    R.root.position.set(a.pos.x + a.off.x, 0, a.pos.z + a.off.z);
    if (a.G) {
      a.G.root.position.copy(R.root.position);
      ['bob', 'lean', 'body', 'head'].forEach(k => { a.G[k].position.copy(R[k].position); a.G[k].rotation.copy(R[k].rotation); });
      ['armL', 'armR'].forEach(k => { a.G[k].quaternion.copy(R[k].quaternion); a.G[k].position.copy(R[k].position); a.G[k].userData.hand.rotation.copy(R[k].userData.hand.rotation); });
      a.G.eyes.forEach((e, i) => { e.scale.copy(R.eyes[i].scale); e.rotation.copy(R.eyes[i].rotation); e.visible = R.eyes[i].visible; }); a.G.eyesO.forEach((o, i) => { o.visible = R.eyesO[i].visible; });
    }
    const hgt = a.bobY - 1.15;
    a.shadow.position.set(R.root.position.x, 0.006, R.root.position.z);
    a.shadow.material.opacity = clamp(0.5 - hgt * 1.2, 0.16, 0.6); a.shadow.scale.setScalar(S * (1 + Math.max(0, hgt) * 0.7));
  }

  // ---------- 모니터 표시·애니메이션 (이동하면 줄어들고, 일을 시작하면 다시 나타남)
  const monShow = (m, on, d) => { m.on = on; if (d) placeMon(m, d); };
  const monView = (m, kind, data, swipeBy = []) => {
    const prev = m.view; prev.prev = null; m.view = { kind, data, at: now(), prev, seq: (prev.seq || 0) + 1 };
    swipeBy.forEach(a => { if (a.workK > 0.5) a.swipeAt = now(); });
  };
  const allMons = () => [...agents.map(a => a.mon), shared, ...Object.values(pairMon)];
  function updateMon(m, t, dt) {
    m.k = damp(m.k, m.on, 4, dt);
    const vis = m.k > 0.02; m.g.visible = m.base.visible = vis; if (!vis) return;
    const sc = S * (m.k < 1 ? ease(Math.min(1, m.k)) : 1);
    m.g.position.set(m.pos.x, (m.y + Math.sin(t / 1000 * 1.1 + m.pos.x) * 0.02) * S, m.pos.z); m.g.rotation.y = m.yaw; m.g.scale.setScalar(Math.max(0.001, sc));
    m.base.position.set(m.pos.x, 0.02 * S, m.pos.z - 0.0); m.base.rotation.y = m.yaw; m.base.scale.setScalar(Math.max(0.001, sc));
    m.screen.material.opacity = 0.5 + Math.min(1, m.on) * 0.5;
    const age = (t - m.view.at) / 1000;
    if (m.drawn !== m.view.kind || age < 0.7 || m.typing || (m.view.kind !== 'idle' && age < 2.6) || ['load', 'bars', 'doc', 'compare', 'list', 'verify'].includes(m.view.kind) && age < 6) { drawMonitor(m); m.tex.needsUpdate = true; m.drawn = m.view.kind; }
  }

  // ---------- 연출 스크립트 (에이전트별 큐. 새 업무가 오면 일상 행동을 즉시 정리)
  const CANCEL = Symbol('cancel');
  const wait = ms => new Promise(r => setTimeout(r, reduce ? ms * 0.6 : ms));
  const clearFlags = a => { a.flags = {}; a.ik.L = a.ik.R = null; a.lookAt = null; a.lookMode = ''; a.faceAt = null; a.faceYaw = null; a.partner = null; };
  const cancelIdle = a => { a.tok = {}; if (a.chatWith) { const b = a.chatWith; b.chatWith = null; a.chatWith = null; if (!b.busy) { clearFlags(b); emote(b, null); if (b.state === 'SOCIALIZING') setState(b, 'IDLE'); } } if (!a.busy) { clearFlags(a); emote(a, null); } };
  const enqueue = (a, fn) => {
    a.busy++; cancelIdle(a);
    a.queue = a.queue.then(fn).catch(e => { if (e !== CANCEL) console.error('[오피스]', e); }).finally(() => { a.busy--; if (!a.busy) a.nextIdle = now() + rand(4000, 9000); });
    return a.queue;
  };
  const barrier = n => { let c = 0, res; const p = new Promise(r => res = r); return { arrive() { if (++c >= n) res(); return p; } }; };
  async function wake(a) {
    if (!['SLEEPING', 'CHARGING'].includes(a.state)) return;
    const st = stations.find(s => s.occupant === a); if (st) st.occupant = null;
    setState(a, 'WAKING'); await wait(900); a.lookMode = 'around'; await wait(700); a.lookMode = ''; a.rise = 0.12; setState(a, 'IDLE'); await wait(200);
  }
  async function goCharge(a, tok) {
    const st = stations.find(s => !s.occupant) ; if (!st) { setState(a, 'SLEEPING'); return; }
    st.occupant = a; setState(a, 'RETURNING');
    await moveTo(a, st.pos, { state: 'RETURNING' }); if (tok && a.tok !== tok) { st.occupant = null; throw CANCEL; }
    setAnchor(a, { type: 'station', i: st.i }); a.faceYaw = frameAt(a.pos).yaw; setState(a, 'CHARGING');
  }
  async function goWork(a, kind, data, label) {
    await wake(a);
    const d = a.desk; if (d.mon !== a.mon) a.mon.on = 0;
    if (a.pos.distanceTo(d.work) > 0.2 * S) await moveTo(a, d.work);
    setAnchor(a, { type: 'work', id: a.id });
    d.mon.accent = a.color; monShow(d.mon, 1, d); d.mon.typing = true;
    const pairBusy = d.pair && ZONES[d.pair].members.some(id => id !== a.id && ['WORKING', 'ANALYZING', 'COLLABORATING'].includes(byId[id].state));
    setState(a, pairBusy ? 'COLLABORATING' : ['bars', 'line', 'donut', 'compare'].includes(kind) ? 'ANALYZING' : 'WORKING');
    if (pairBusy) ZONES[d.pair].members.forEach(id => { const b = byId[id]; if (b !== a && ['WORKING', 'ANALYZING'].includes(b.state)) setState(b, 'COLLABORATING'); });
    feel(a, 'focus', 2500); await wait(350); monView(d.mon, kind, data, [a]);
  }
  async function leaveDesk(a) {
    const d = a.desk; if (!d) return;
    const others = d.pair && ZONES[d.pair].members.some(id => id !== a.id && byId[id].workK > 0.5 && byId[id].busy);
    if (!others && d.mon !== luda.mon) { d.mon.typing = false; monShow(d.mon, 0); }
    if (d.mon === luda.mon) { d.mon.typing = false; d.mon.on = 0; }
  }
  // 업무 전달: 서로 바라봄 → 이동 → 거리 두고 정지 → 공용 화면 → 전달자가 가리킴 → 받는 쪽 끄덕 → (확인되면) 하이파이브 → 각자 다음 위치
  const HF_D = 1.15;   // 하이파이브 거리 (모델 단위). 머리끼리 겹치지 않는 가장 가까운 거리
  async function meetSpot(mover, host) {
    const f = frameAt(host.pos); let best = null;
    for (const sgn of [1, -1]) { const p = host.pos.clone().addScaledVector(f.right, sgn * HF_D * 1.09 * S); if (walkable(p, 0.02) && !occupied(p, mover, 0.9)) { best = p; break; } }
    return best || host.pos.clone().addScaledVector(f.right, HF_D * 1.09 * S);
  }
  async function handoff(giver, taker, gate) {
    const mover = giver.main ? taker : giver, host = mover === giver ? taker : giver;
    await wake(mover); await wake(host);
    if (host.main && host.pos.distanceTo(host.desk.work) < 0.3 * S) { await leaveDesk(host); await moveTo(host, host.desk.home); }   // 화면 뒤에서 나와서 맞이함
    mover.partner = host; host.partner = mover;
    mover.faceAt = host.pos.clone(); host.faceAt = mover.pos.clone(); await wait(300);
    host.faceAt = null; host.lookAt = null;
    setLink(giver, taker, 'transfer');
    const spot = await meetSpot(mover, host);
    await leaveDesk(mover);
    await moveTo(mover, spot, { state: 'MOVING' });
    mover.faceAt = host.pos.clone(); host.faceAt = mover.pos.clone();
    setState(giver, 'HANDOFF'); setState(taker, 'HANDOFF');
    // 공용 홀로그램: 두 로봇 뒤쪽 가운데 (얼굴을 가리지 않게)
    const mid = giver.pos.clone().add(taker.pos).multiplyScalar(0.5), f = frameAt(mid);
    shared.accent = giver.color; placeMon(shared, { monPos: mid.clone().addScaledVector(f.fwd, -1.0 * S), monYaw: f.yaw, mon: shared }); shared.y = 1.35; monShow(shared, 0.9);
    monView(shared, giver.handoffKind || 'plan', giver.handoffData || { members: [taker] });
    giver.flags.pointAt = new THREE.Vector3(shared.pos.x, shared.y * S, shared.pos.z); await wait(900); giver.flags.pointAt = null;
    taker.flags.nodAt = now(); await wait(800);
    await gate;   // handoff_confirmed 이벤트를 받아야 하이파이브
    await highFive(giver, taker);
    monShow(shared, 0); clearFlags(giver); clearFlags(taker); setLink(giver, taker, 'done');
  }
  // 하이파이브 (1.2초): 바라봄·화면 축소 → 접근·높이 맞춤 → 마주 보는 팔 들기·몸 젖힘 → 손바닥 접촉·웃는 눈 → 별빛·파동 → 튕김 → 팔 내림
  let lastHF = null;
  async function highFive(a, b) {
    setState(a, 'HIGH_FIVE'); setState(b, 'HIGH_FIVE'); monShow(shared, 0);
    a.partner = b; b.partner = a; a.faceAt = b.pos.clone(); b.faceAt = a.pos.clone();
    // 거리 맞춤 (너무 멀거나 가까우면 b가 조정)
    const u = b.pos.clone().sub(a.pos); u.y = 0; const dist = u.length(); u.normalize();
    if (Math.abs(dist - HF_D * 1.09 * S) > 0.08 * S) { await moveTo(b, a.pos.clone().addScaledVector(u, HF_D * 1.09 * S), { keepState: true, quick: true }); a.faceAt = b.pos.clone(); b.faceAt = a.pos.clone(); }
    await wait(200);
    a.flags.hf = b.flags.hf = true;
    const near = (x, y) => { const L = x.R.body.localToWorld(tmpA.copy(x.R.armL.userData.base)).distanceTo(y.pos), Rr = x.R.body.localToWorld(tmpB.copy(x.R.armR.userData.base)).distanceTo(y.pos); return L < Rr ? 'L' : 'R'; };
    await wait(200);
    const sa = near(a, b), sb = near(b, a), armA = sa === 'L' ? a.R.armL : a.R.armR, armB = sb === 'L' ? b.R.armL : b.R.armR;
    const shoulder = (x, arm) => x.R.body.localToWorld(new THREE.Vector3().copy(arm.userData.base));
    // 0.40: 팔 들기 + 몸 살짝 젖힘
    const up = (x, arm, y) => shoulder(x, arm).add(new THREE.Vector3(0, 0.4 * S, 0)).addScaledVector(y.pos.clone().sub(x.pos).setY(0).normalize(), 0.12 * S);
    a.ik[sa] = up(a, armA, b); b.ik[sb] = up(b, armB, a); a.flags.lean = b.flags.lean = -0.1;
    await wait(250);
    // 0.65: 앞으로 움직이며 손바닥 접촉 (두 손 중심이 손 지름만큼 떨어진 점)
    a.off.copy(u).multiplyScalar(0.05 * S); b.off.copy(u).multiplyScalar(-0.05 * S); a.flags.lean = b.flags.lean = 0.04;
    const C = shoulder(a, armA).add(shoulder(b, armB)).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.2 * S, 0));
    a.ik[sa] = C.clone().addScaledVector(u, -0.105 * S); b.ik[sb] = C.clone().addScaledVector(u, 0.105 * S);
    a.flags.hfSmile = b.flags.hfSmile = true;
    await wait(80);
    // 0.70: 별빛 + 금빛/흰 파티클 + 얇은 원형 파동, 실제 두 손 거리 기록
    const hA = armA.userData.hand.getWorldPosition(new THREE.Vector3()), hB = armB.userData.hand.getWorldPosition(new THREE.Vector3());
    lastHF = { a: a.id, b: b.id, handGap: +(hA.distanceTo(hB) / S).toFixed(3), handDiameter: 0.21, at: Date.now() };
    for (let i = 0; i < 10; i++) spawn(C, { color: i % 2 ? '#fff3c4' : '#ffffff', life: 0.6, size: (0.12 + Math.random() * 0.1) * S, star: i % 3 === 0, vel: new THREE.Vector3(rand(-1, 1), rand(0.2, 1.4), rand(-1, 1)).multiplyScalar(1.6 * S) });
    wave(C, 0.5 * S);
    await wait(200);
    // 0.90: 살짝 뒤로 튕김
    a.off.copy(u).multiplyScalar(-0.07 * S); b.off.copy(u).multiplyScalar(0.07 * S); a.flags.lean = b.flags.lean = -0.06;
    await wait(300);
    // 1.20: 팔 내림 → 다음 행동
    a.ik.L = a.ik.R = b.ik.L = b.ik.R = null; a.flags.hf = b.flags.hf = false; a.flags.lean = b.flags.lean = 0; a.flags.hfSmile = b.flags.hfSmile = false;
    a.off.set(0, 0, 0); b.off.set(0, 0, 0);
    await wait(250);
  }
  // 팀 회의: 호출 아이콘 → 담당자들이 루다를 봄 → 각자 다른 경로로 중앙 → 반원 배치(얼굴이 보이게) → 공용 화면 → 루다가 가리키며 설명 → 순서대로 끄덕 → 질문 손 들기 → 흩어짐
  async function meeting(host, members, gate) {
    const hub = spotW(ZONES.hub), f = frameAt(hub), all = [host, ...members], n = all.length;
    // 반원: 화면(카메라 쪽)을 향해 열린 호. 루다가 가운데
    const order = [host]; members.forEach((m, i) => (i % 2 ? order.push(m) : order.unshift(m)));
    const spread = Math.min(1.35, 0.32 * (n - 1)), r = Math.max(2.4, 0.8 * n) * S;
    const seats = order.map((a, i) => { const th = n === 1 ? 0 : -spread + 2 * spread * i / (n - 1); return hub.clone().addScaledVector(f.fwd, -Math.cos(th) * r * 0.62).addScaledVector(f.right, Math.sin(th) * r); });
    const ready = barrier(n);
    emote(host, 'call', 2600);
    await Promise.all(all.map((a, i) => enqueue(a, async () => {
      await wake(a); setState(a, a === host ? 'THINKING' : 'IDLE'); a.lookAt = host.R.head.getWorldPosition(new THREE.Vector3()); await wait(300 + i * 120);
      await leaveDesk(a); a.lookAt = null;
      await moveTo(a, seats[order.indexOf(a)]); a.faceAt = hub.clone(); setState(a, 'MEETING');
      await ready.arrive();
      if (a === host) {
        shared.accent = host.color; placeMon(shared, { monPos: hub.clone().addScaledVector(f.fwd, 0.5 * S), monYaw: f.yaw, mon: shared }); shared.y = 0.95; monShow(shared, 1);
        monView(shared, 'plan', { members: members.map(m => ({ nickname: m.nickname, role: m.role, color: m.color })) });
        await wait(500); host.flags.pointAt = new THREE.Vector3(shared.pos.x, 1.0 * S, shared.pos.z); await wait(1800); host.flags.pointAt = null; host.flags.nodAt = now();
      } else {
        const k = members.indexOf(a); await wait(900 + k * 380); a.flags.nodAt = now(); await wait(900);
        if (k === Math.min(1, members.length - 1)) { a.flags.raise = a.yaw > 0 ? 'L' : 'R'; emote(a, 'think', 1300); await wait(1300); a.flags.raise = null; }
      }
      await wait(a === host ? 900 : 300); await gate; monShow(shared, 0); a.faceAt = null;
      if (a === host) { await moveTo(a, a.desk.work); monShow(a.mon, 1, a.desk); a.mon.typing = true; setState(a, 'ANALYZING'); monView(a.mon, 'load', null, [a]); }   // 루다는 자리로 돌아가 진행 상황을 봄
      else setState(a, 'IDLE');
    })));
  }

  // ---------- 일상 행동 (업무 없을 때, 8~25초 사이 무작위 간격. 루다는 쉬는 동안 잠)
  const IDLE_ACTS = [
    ['lookAround', 3], ['tilt', 2], ['stretch', 2], ['wave', 2], ['watch', 2], ['spin', 1], ['chat', 3], ['play', 1], ['checkHolo', 2], ['doze', 2], ['wander', 3],
  ];
  const pickAct = () => { const tot = IDLE_ACTS.reduce((s, x) => s + x[1], 0); let r = Math.random() * tot; for (const [k, w] of IDLE_ACTS) { if ((r -= w) < 0) return k; } return 'wander'; };
  const freeIdle = (self) => agents.filter(b => b !== self && !b.main && !b.busy && b.state === 'IDLE' && !b.chatWith);
  async function idleAct(a) {
    const tok = a.tok = {}, ok = () => { if (a.tok !== tok || a.busy) throw CANCEL; };
    try {
      if (a.state === 'CHARGING') { if (Math.random() < 0.6) return; await wake(a); ok(); setAnchor(a, { type: 'frac', f: fracOf(a.pos) }); const p = freeSpot(a); await moveTo(a, p); ok(); setAnchor(a, { type: 'frac', f: fracOf(p) }); return; }
      const act = pickAct();
      if (act === 'lookAround') { a.lookMode = 'around'; await wait(2400); }
      else if (act === 'tilt') { a.flags.tilt = true; emote(a, 'think', 1200); await wait(1500); }
      else if (act === 'stretch') { a.flags.stretch = true; feel(a, 'joy', 400); await wait(1900); }
      else if (act === 'wave') { const b = pick(agents.filter(x => x !== a && x.state !== 'CHARGING' && x.state !== 'SLEEPING')); if (!b) return; a.faceAt = b.pos.clone(); await wait(300); ok(); a.flags.wave = true; if (!b.busy && b.state === 'IDLE') { b.faceAt = a.pos.clone(); setTimeout(() => { if (!b.busy) { b.flags.wave = true; setTimeout(() => { b.flags.wave = false; b.faceAt = null; }, 1200); } }, 500); } await wait(1600); }
      else if (act === 'watch') { const b = agents.find(x => x !== a && x.move); if (!b) { a.lookMode = 'around'; await wait(1500); return; } const until = now() + 3000; while (now() < until && b.move) { a.lookAt = b.R.head.getWorldPosition(new THREE.Vector3()); await wait(120); ok(); } }
      else if (act === 'spin') { a.flags.spinAt = now(); await wait(1300); }
      else if (act === 'chat') {
        const b = pick(freeIdle(a)); if (!b) return;
        a.chatWith = b; b.chatWith = a; const btok = b.tok = {};
        const spot = await meetSpot(a, b); await moveTo(a, spot); ok(); if (b.tok !== btok) throw CANCEL;
        a.faceAt = b.pos.clone(); b.faceAt = a.pos.clone(); setState(a, 'SOCIALIZING'); setState(b, 'SOCIALIZING');
        for (let i = 0; i < 4; i++) { emote(i % 2 ? b : a, 'chat', 1100); (i % 2 ? b : a).flags.nodAt = now(); await wait(1200); ok(); }
        if (Math.random() < 0.5) { a.flags.wave = true; await wait(900); }
        a.chatWith = b.chatWith = null; clearFlags(b); setState(b, 'IDLE'); setState(a, 'IDLE'); b.nextIdle = now() + rand(8000, 25000);
        setAnchor(a, { type: 'frac', f: fracOf(a.pos) });
      }
      else if (act === 'play') { const b = pick(freeIdle(a)); if (!b) return; a.faceAt = b.pos.clone(); a.flags.playful = true; a.jumpAt = now(); await wait(650); ok(); a.jumpAt = now(); await wait(650); a.flags.spinAt = now(); await wait(1200); }
      else if (act === 'checkHolo') { const f = frameAt(a.pos); placeMon(a.mon, { monPos: a.pos.clone().addScaledVector(f.fwd, 0.6 * S), monYaw: f.yaw }); a.mon.y = 0.75; monShow(a.mon, 0.8); monView(a.mon, 'idle', null); a.lookAt = a.mon.pos.clone().setY(0.8 * S); await wait(2600); monShow(a.mon, 0); }
      else if (act === 'doze') { a.lookMode = ''; feel(a, 'neutral'); setState(a, 'IDLE'); await wait(400); await goCharge(a, tok); }
      else { const p = freeSpot(a); await moveTo(a, p); ok(); setAnchor(a, { type: 'frac', f: fracOf(p) }); }
    } catch (e) { if (e !== CANCEL) console.error(e); }
    finally { if (a.tok === tok && !a.busy) { clearFlags(a); if (a.state === 'SOCIALIZING') setState(a, 'IDLE'); } }
  }

  // ---------- 이벤트 → 연출 (Director). 실제 업무와 분리: 연출은 이벤트만 따라간다
  const bus = new EventTarget();
  const emit = (type, detail = {}) => { bus.dispatchEvent(new CustomEvent(type, { detail })); log.push([Date.now(), type, detail.agent || detail.from || detail.host || '', detail.to || '']); if (log.length > 200) log.shift(); };
  const log = [];
  const on = (type, fn) => bus.addEventListener(type, e => fn(e.detail));
  const gates = {};   // handoff_confirmed / meeting 끝을 기다리는 문
  const gateFor = key => gates[key] || (gates[key] = (() => { let r; const p = new Promise(res => r = res); p.open = r; return p; })());
  on('task_assigned', ({ agent }) => { const a = byId[agent]; enqueue(a, async () => { await wake(a); setState(a, 'THINKING'); feel(a, 'think', 1200); emote(a, 'think', 1100); a.faceYaw = frameAt(a.pos).yaw; await wait(1200); a.faceYaw = null; }); });
  on('analysis_started', ({ agent }) => { const a = byId[agent]; enqueue(a, async () => { if (a.main) { await moveTo(a, a.desk.work); monShow(a.mon, 1, a.desk); a.mon.typing = true; setState(a, 'ANALYZING'); monView(a.mon, 'load', null, [a]); feel(a, 'focus', 1500); await wait(600); } }); });
  on('meeting_requested', ({ host, members, key }) => { meeting(byId[host], members.map(id => byId[id]), gateFor(key)); });
  on('meeting_done', ({ key }) => gateFor(key).open());
  on('collaboration_requested', ({ from, to, key, kind, data }) => {
    const g = byId[from], t = byId[to]; g.handoffKind = kind; g.handoffData = data; const ready = barrier(2), done = barrier(2);
    [g, t].forEach(x => enqueue(x, async () => { await ready.arrive(); if (x === g) await handoff(g, t, gateFor(key)); await done.arrive(); }));
  });
  on('handoff_confirmed', ({ key }) => gateFor(key).open());
  on('task_started', ({ agent, kind, data }) => { const a = byId[agent]; enqueue(a, async () => { await goWork(a, kind, data); if (!a.main) setLink(luda, a, 'work'); }); });
  on('task_progress', ({ agent, kind, data }) => { const a = byId[agent]; enqueue(a, async () => { if (a.desk) monView(a.desk.mon, kind, data, [a]); }); });
  on('task_completed', ({ agent, main }) => {
    const a = byId[agent];
    enqueue(a, async () => {
      if (a.desk) { monView(a.desk.mon, 'done', null, [a]); a.desk.mon.typing = false; }
      if (!main) {   // 부분 업무 완료: 결과를 빛 입자로 루다에게 전달 + 짧은 기쁨
        setState(a, 'SUCCESS'); feel(a, 'joy', 900); a.jumpAt = now(); emote(a, 'check', 1200); await wait(700);
        setLink(luda, a, 'transfer'); a.transferTo = luda; await wait(900); a.transferTo = null; setLink(luda, a, 'done');
        await leaveDesk(a); setState(a, 'IDLE');
      } else {   // 전체 완료: 작은 점프 · 체크 · 링 발광 · 근처 협업 로봇과 하이파이브 · 사용자에게 소개
        a.mon.typing = false; await moveTo(a, a.desk.home); setAnchor(a, { type: 'home' });
        setState(a, 'SUCCESS'); feel(a, 'success', 1600); a.jumpAt = now(); emote(a, 'check', 1800); ludaRing.pulse = 1; await wait(900);
        const mate = byId[main.mate]; if (mate && !mate.busy) { await enqueuePair(a, mate); }
        a.faceYaw = frameAt(a.pos).yaw; a.flags.present = true; await wait(2400); a.flags.present = false; a.faceYaw = null;
        setState(a, 'IDLE'); monView(a.mon, 'idle', null); a.mon.on = 0;
      }
    });
  });
  async function enqueuePair(a, b) {   // 루다 큐 안에서 동료를 불러 하이파이브
    const arrived = new Promise(res => enqueue(b, async () => { await wake(b); const spot = await meetSpot(b, a); await moveTo(b, spot); res(); await gateFor('hf-' + b.id); clearFlags(b); setState(b, 'IDLE'); }));
    await arrived; await highFive(a, b); gateFor('hf-' + b.id).open(); delete gates['hf-' + b.id];
  }
  on('task_failed', ({ agent, msg, final }) => {
    const a = byId[agent];
    enqueue(a, async () => {
      await wake(a); setState(a, 'ERROR'); feel(a, 'panic', 1400); emote(a, 'sweat', 1400);
      const m = a.desk && a.desk.mon && a.desk.mon.on > 0.2 ? a.desk.mon : a.mon;
      if (m === a.mon && m.on < 0.2) { const f = frameAt(a.pos); placeMon(m, { monPos: a.pos.clone().addScaledVector(f.fwd, 0.6 * S), monYaw: f.yaw }); m.y = 0.8; }
      monShow(m, 1); monView(m, 'error', { msg: msg || '데이터를 불러오지 못했어요' });
      if (!a.main) setLink(luda, a, 'error');
      await wait(1400); feel(a, 'fail', final ? 60000 : 1600); emote(a, 'warn', final ? 60000 : 1600); await wait(final ? 400 : 1600);
    });
  });
  on('task_retrying', ({ agent }) => {
    const a = byId[agent];
    enqueue(a, async () => { setState(a, 'RETRYING'); feel(a, 'focus', 1600); emote(a, null); const m = a.desk && a.desk.mon.on > 0.2 ? a.desk.mon : a.mon; monShow(m, 0); await wait(350); monShow(m, 1); monView(m, 'load', null, [a]); await wait(900); });
  });
  on('agent_idle', ({ agent }) => {
    const a = byId[agent];
    enqueue(a, async () => {
      clearFlags(a); emote(a, null); if (a.emotion !== 'fail') a.emotion = 'neutral'; const lk = linkOf(luda, a); if (lk && lk.mode !== 'error') setLink(luda, a, 'done');
      if (a.main) { setState(a, 'IDLE'); doze(1500); return; }
      await leaveDesk(a);
      if (Math.random() < 0.55) await goCharge(a); else { const p = freeSpot(a, a.pos); await moveTo(a, p); setAnchor(a, { type: 'frac', f: fracOf(p) }); setState(a, 'IDLE'); }
    });
  });

  // ---------- TaskRunner: 실제 업무 (steam_games.json 불러오기 → 단계별 계산 → 통합 → 보고). 이벤트만 내보낸다
  // 지금은 팀원 합류 전: 루다 혼자 모든 단계를 처리 (다른 로봇은 자리만 지킴). 팀원이 합류하면 false로 바꾸면 협업 흐름이 그대로 켜짐
  const SOLO = !/[?&]team=1/.test(location.search);
  const SOLO_STEPS = [['list', '데이터 수집'], ['bars', '데이터 분석'], ['line', '추세 분석'], ['donut', '비율 분석'], ['compare', '비교 분석'], ['verify', '검증']];
  let DATA = null, running = false, demoOn = false; const team = new Set();   // 지금 업무에 참여 중인 에이전트
  const pace = ms => new Promise(r => setTimeout(r, reduce ? ms * 0.6 : ms));
  const loadData = async (force) => {
    if (DATA && !force) return DATA;
    try { const r = await fetch('steam_games.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; DATA = await r.json(); } catch { if (force) DATA = null; return DATA; }
    return DATA;
  };
  function plan(q, D) {
    const games = (D.games || []).filter(g => g.status !== 'dropped'), groups = [...(D.groups || [])];
    const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ''), nq = norm(q);
    const top = (arr, k = 5) => [...arr].sort((a, b) => (b.ccu_now || 0) - (a.ccu_now || 0)).slice(0, k);
    const evToday = (D.events || []).filter(e => e.date === D.today);
    const hit = games.filter(g => [g.name, g.name_en].some(n => n && norm(n).length >= 3 && (nq.includes(norm(n)) || (nq.length >= 3 && norm(n).includes(nq))))).sort((a, b) => (b.ccu_now || 0) - (a.ccu_now || 0))[0];
    const share = arr => arr.map(g => [g.name, g.ccu_now || 0]);
    const cmp = arr => arr.map(g => [g.name, g.ccu_now || 0, g.avg7 || 0]);
    const checks = scope => [[`데이터 기준일 ${D.today || '없음'}`, !!D.today], [`추적 게임 ${scope.length}개`, scope.length > 0], [`동접 값 빠짐 ${scope.filter(g => g.ccu_now == null).length}개`, scope.every(g => g.ccu_now != null)], [`오늘 변동 기록 ${evToday.length}건`, true]];
    let P;
    if (hit) {
      const grp = games.filter(g => g.group === hit.group), rank = top(grp, 999).indexOf(hit) + 1;
      P = { intent: 'game', title: hit.name + ' 분석', bars: top(grp).map(g => [g.name, g.ccu_now || 0]), series: hit.series || [], label: hit.name, parts: share(top(grp)), compare: cmp(top(grp)), rows: share(top(grp, 6)), checks: checks(grp),
        lines: [hit.name, `지금 동접 ${kn(hit.ccu_now)}명 · 7일 평균 ${kn(hit.avg7)}명`, `리뷰 긍정 ${hit.reviews?.pos ?? '–'}%`, `${hit.group} ${grp.length}개 중 ${rank}위`],
        summary: [`지금 동접 <b>${kn(hit.ccu_now)}</b>명, 7일 평균 ${kn(hit.avg7)}명`, `리뷰 긍정률 <b>${hit.reviews?.pos ?? '–'}%</b>`, `${esc(hit.group)} ${grp.length}개 중 동접 <b>${rank}위</b>`], open: { tab: 'list', sel: hit.appid } };
    } else if (/한국|국내|kr/i.test(q)) {
      const kr = games.filter(g => (g.tiers || []).includes('kr')), t = top(kr), byG = Object.entries(kr.reduce((m, g) => (m[g.group] = (m[g.group] || 0) + (g.ccu_now || 0), m), {})).sort((a, b) => b[1] - a[1]);
      P = { intent: 'kr', title: '한국 회사 게임 현황', bars: t.map(g => [g.name, g.ccu_now || 0]), series: t[0]?.series || [], label: t[0]?.name, parts: byG.slice(0, 5), compare: cmp(t), rows: share(top(kr, 6)), checks: checks(kr),
        lines: ['한국 회사 게임', `추적 중 ${kr.length}개`, `동접 1위 ${t[0]?.name || '–'} (${kn(t[0]?.ccu_now)}명)`, `신작 ${kr.filter(g => g.kr_new).length}개 · 출시 예정 ${kr.filter(g => g.soon).length}개`],
        summary: [`한국 회사 게임 <b>${kr.length}</b>개 추적 중`, `동접 1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`, `신작 ${kr.filter(g => g.kr_new).length}개 · 출시 예정 ${kr.filter(g => g.soon).length}개`], open: { tab: 'list', f: 'kr' } };
    } else if (/장르|genre/i.test(q)) {
      const G = groups.sort((a, b) => (b.ccu_total || 0) - (a.ccu_total || 0)), best = [...G].sort((a, b) => (b.pos_median || 0) - (a.pos_median || 0))[0], g1 = top(games.filter(g => g.group === G[0]?.group), 1)[0];
      P = { intent: 'genre', title: '장르 비교', bars: G.slice(0, 5).map(g => [g.group, g.ccu_total || 0]), series: g1?.series || [], label: g1?.name, parts: G.slice(0, 5).map(g => [g.group, g.ccu_total || 0]), compare: cmp(top(games)), rows: G.slice(0, 6).map(g => [g.group, g.ccu_total || 0]), checks: checks(games),
        lines: ['장르 비교', ...G.slice(0, 3).map(g => `${g.group}: ${g.games}개 · 긍정 ${g.pos_median ?? '–'}%`)],
        summary: [`동접이 가장 큰 장르 <b>${esc(G[0]?.group || '–')}</b>`, `리뷰 긍정 중앙값 1위 <b>${esc(best?.group || '–')}</b>`, `장르 묶음 ${G.length}개 비교`], open: { tab: 'genre' } };
    } else if (/신작|새로|new/i.test(q)) {
      const nw = games.filter(g => (g.tiers || []).includes('new')), t = top(nw);
      P = { intent: 'new', title: '인기 신작', bars: t.map(g => [g.name, g.ccu_now || 0]), series: t[0]?.series || [], label: t[0]?.name, parts: share(t), compare: cmp(t), rows: share(top(nw, 6)), checks: checks(nw),
        lines: ['인기 신작', `추적 중 ${nw.length}개`, ...t.slice(0, 3).map(g => `${g.name} · ${kn(g.ccu_now)}명`)],
        summary: [`인기 신작 <b>${nw.length}</b>개 추적 중`, `1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`], open: { tab: 'list', f: 'new' } };
    } else if (/순위|변동|진입|이탈|바뀐/i.test(q)) {
      const by = Object.entries(evToday.reduce((m, e) => (m[e.event] = (m[e.event] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]);
      P = { intent: 'rank', title: '오늘 순위 변동', bars: by.slice(0, 5), series: [], parts: by.slice(0, 5), compare: [], rows: evToday.slice(0, 6).map(e => [`${e.event} · ${e.name}`, 1]), checks: checks(games),
        lines: ['오늘 변동', `변동 ${evToday.length}건`, ...evToday.slice(0, 3).map(e => `${e.event} · ${e.name}`)],
        summary: [`오늘 변동 <b>${evToday.length}</b>건`, ...by.slice(0, 2).map(([k, v]) => `${esc(k)} ${v}건`)], open: { tab: 'rank' } };
    } else {
      const t = top(games), G = groups.sort((a, b) => (b.ccu_total || 0) - (a.ccu_total || 0));
      P = { intent: 'trend', title: '오늘 Steam 동향', bars: t.map(g => [g.name, g.ccu_now || 0]), series: t[0]?.series || [], label: t[0]?.name, parts: G.slice(0, 5).map(g => [g.group, g.ccu_total || 0]), compare: cmp(t), rows: share(top(games, 6)), checks: checks(games),
        lines: ['오늘 Steam 동향', `추적 중 ${games.length}개`, `동접 1위 ${t[0]?.name || '–'} (${kn(t[0]?.ccu_now)}명)`, `오늘 변동 ${evToday.length}건`],
        summary: [`추적 중 <b>${games.length}</b>개 게임`, `동접 1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`, `오늘 순위 변동 ${evToday.length}건`], open: { tab: 'list' } };
    }
    const TEAM = { game: ['pudding', 'popo', 'coco'], rank: ['mint', 'mochi'] };
    P.team = SOLO ? [] : (TEAM[P.intent] || ['mint', 'pudding', 'popo', 'mochi', 'coco']);
    return P;
  }
  const partData = (P, kind) => ({ list: { rows: P.rows }, bars: { bars: P.bars }, line: { series: P.series, label: P.label }, donut: { parts: P.parts }, compare: { bars: P.compare }, verify: { checks: P.checks } }[kind]);
  // TaskGraph · Summary (실제 업무 상태를 그대로 보여줌)
  const taskEl = $('motask'), sumEl = $('mosum'), btnD = $('modetail'), btnA = $('moapprove');
  const ico = s => s === 'done' ? `<i class="ok">${svg('check', 13)}</i>` : s === 'run' ? '<i class="run"></i>' : s === 'err' ? '<i class="err">!</i>' : '<i></i>';
  let job = null;
  const progEl = $('moprog');
  const drawProg = () => {
    if (!job || !running) { progEl.hidden = true; return; }
    const sub = job.steps, done = sub.filter(s => s.st === 'done').length, cur = sub.find(s => s.st === 'run' || s.st === 'err') || sub.find(s => s.st === 'wait');
    progEl.hidden = false; $('moprogt').textContent = cur ? `${byId[cur.agent].nickname} ${cur.st === 'err' ? '확인 필요' : cur.label}` : '보고 준비';
    $('moseg').innerHTML = sub.map(s => `<i class="${s.st}"></i>`).join(''); $('moprogn').textContent = `${done} / ${sub.length}`;
  };
  const drawTask = () => {
    drawProg();
    if (!job) return;
    const done = job.steps.filter(s => s.st === 'done').length, p = Math.round(done / job.steps.length * 100);
    taskEl.innerHTML = `<div class="moth"><span class="moico sm" style="color:${LUDA.main}">${svg('trend', 18)}</span><b>${esc(job.title)}</b>${job.demo ? '<span class="motag">데모</span>' : ''}<span class="mopct" style="color:${LUDA.main}">${p}%</span></div><div class="mobar"><i style="width:${p}%;background:${LUDA.main}"></i></div>
      <ol class="mosteps" style="--c:${LUDA.main}">${job.steps.map(s => `<li class="${s.st}">${ico(s.st)}<span><em style="background:${byId[s.agent].color}"></em>${esc(byId[s.agent].nickname)} · ${esc(s.label)}</span></li>`).join('')}</ol>`;
  };
  const stepSet = (agent, st, label) => { if (!job) return; const s = job.steps.find(x => x.agent === agent && (!label || x.label === label) && x.st !== 'done') || job.steps.find(x => x.agent === agent && (!label || x.label === label)); if (s) { s.st = st; drawTask(); } };
  const teamSet = ids => { team.clear(); ids.forEach(id => team.add(id)); };
  async function runTask(q, demo = false) {
    if (running) return; running = true; const key = 'T' + Date.now().toString(36);
    btnD.disabled = btnA.disabled = true; btnA.textContent = '승인';
    sumEl.innerHTML = `<p class="moload">${spin(LUDA.main)}${demo ? '데모 흐름을 보여주고 있어요…' : '분석하고 있어요…'}</p>`;
    job = { title: demo ? '협업 흐름 데모' : '요청 분석', demo, steps: [{ agent: 'luda', label: '요청 분석', st: 'run' }] }; drawTask();
    emit('task_assigned', { taskId: key, agent: 'luda', q });
    await pace(1300);
    let D = demo ? { demo: true } : await loadData();
    emit('analysis_started', { taskId: key, agent: 'luda' });
    if (!D) {   // 실제 오류 → 재시도 1번 → 그래도 실패면 '확인 필요'
      stepSet('luda', 'err'); emit('task_failed', { taskId: key, agent: 'luda', msg: '데이터를 불러오지 못했어요' }); await pace(3000);
      emit('task_retrying', { taskId: key, agent: 'luda' }); stepSet('luda', 'run'); await pace(1200); D = await loadData(true);
      if (!D) { stepSet('luda', 'err'); emit('task_failed', { taskId: key, agent: 'luda', final: true, msg: '데이터를 불러오지 못했어요' }); sumEl.innerHTML = '<p class="moempty">데이터를 불러오지 못했어요. 잠시 뒤 다시 요청해 주세요.</p>'; running = false; return; }
    }
    const P = demo ? { title: SOLO ? '사업PM될래용 업무 흐름 데모' : '협업 흐름 데모', team: SOLO ? [] : ['mint', 'pudding', 'popo', 'mochi', 'coco'], intent: 'demo' } : plan(q, D);
    const team = P.team.map(id => byId[id]); teamSet(P.team);
    const dd = kind => demo ? { demo: true } : partData(P, kind);
    if (!team.length) {   // 혼자 처리: 루다가 자기 화면에서 단계를 차례로 진행
      job = { title: P.title, demo, steps: [{ agent: 'luda', label: '요청 분석', st: 'done' }, ...SOLO_STEPS.map(([, label]) => ({ agent: 'luda', label, st: 'wait' })), { agent: 'luda', label: '결과 통합·보고', st: 'wait' }] }; drawTask();
      await pace(900);
      for (const [kind, label] of SOLO_STEPS) {
        stepSet('luda', 'run', label); emit('task_started', { taskId: key, agent: 'luda', kind, data: dd(kind) }); await pace(2600);
        if (demo && kind === 'verify') {   // 데모 전용: 오류 → 재시도 흐름 보여주기
          stepSet('luda', 'err', label); emit('task_failed', { taskId: key, agent: 'luda', msg: '데모: 연결이 잠깐 끊겼어요' }); await pace(3200);
          emit('task_retrying', { taskId: key, agent: 'luda' }); stepSet('luda', 'run', label); await pace(1400); emit('task_started', { taskId: key, agent: 'luda', kind, data: dd(kind) }); await pace(2200);
        }
        stepSet('luda', 'done', label);
      }
    } else {
    job = { title: P.title, demo, steps: [{ agent: 'luda', label: '요청 분석', st: 'done' }, ...team.map(a => ({ agent: a.id, label: a.role, st: 'wait' })), { agent: 'luda', label: '결과 통합·보고', st: 'wait' }] }; drawTask();
    await pace(1500);
    // 담당 에이전트 호출: 4명 이상이면 팀 회의, 적으면 한 명씩 업무 전달 (전달 → 하이파이브)
    if (team.length >= 4) { emit('meeting_requested', { taskId: key, host: 'luda', members: P.team, key: key + '-m' }); await pace(9500); emit('meeting_done', { key: key + '-m' }); await pace(2200); }
    else for (const a of team) { const hk = key + '-h-' + a.id; emit('collaboration_requested', { taskId: key, from: 'luda', to: a.id, key: hk, kind: 'plan', data: { members: [{ nickname: a.nickname, role: a.role, color: a.color }] } }); await pace(4200); emit('handoff_confirmed', { taskId: key, from: 'luda', to: a.id, key: hk }); await pace(2200); }
    // 개별 작업 (동시에, 시작 시간을 조금씩 다르게). 계산 결과는 이미 실제 데이터에서 나온 값
    const failOne = demo ? 'coco' : null;
    await Promise.all(team.map(async (a, i) => {
      await pace(i * 450); stepSet(a.id, 'run');
      emit('task_started', { taskId: key, agent: a.id, kind: a.kind, data: dd(a.kind) });
      await pace(3600 + i * 350);
      if (a.id === failOne) {   // 데모 전용: 오류 → 재시도 흐름 보여주기
        stepSet(a.id, 'err'); emit('task_failed', { taskId: key, agent: a.id, msg: '데모: 연결이 잠깐 끊겼어요' }); await pace(3200);
        emit('task_retrying', { taskId: key, agent: a.id }); stepSet(a.id, 'run'); await pace(1400); emit('task_progress', { taskId: key, agent: a.id, kind: a.kind, data: dd(a.kind) }); await pace(2400);
      }
      stepSet(a.id, 'done'); emit('task_completed', { taskId: key, agent: a.id });
    }));
    }
    await pace(1800);
    // 결과 통합 · 보고서 (루다)
    stepSet('luda', 'run', '결과 통합·보고');
    emit('task_started', { taskId: key, agent: 'luda', kind: 'doc', data: demo ? { demo: true } : { lines: P.lines } });
    await pace(3400);
    stepSet('luda', 'done', '결과 통합·보고');
    emit('task_completed', { taskId: key, agent: 'luda', main: { mate: team[team.length - 1]?.id } });
    // 결과는 실제 업무가 끝난 이 시점에 표시. 승인은 사용자가 직접
    if (demo) sumEl.innerHTML = '<p class="moempty"><b>데모 모드</b>예요. 실제 업무 결과가 아니라 업무 흐름만 보여줘요.</p>';
    else { sumEl.innerHTML = `<ul class="mosumul">${P.summary.map(s => `<li>${s}</li>`).join('')}</ul><p class="mosrc">출처: steam_games.json (${esc(D.built || D.today || '')})</p>`; btnD.disabled = btnA.disabled = false; lastJob = P; }
    sumEl.classList.remove('in'); void sumEl.offsetWidth; sumEl.classList.add('in');
    await pace(4500);
    team.forEach(a => emit('agent_idle', { agent: a.id })); emit('agent_idle', { agent: 'luda' });
    teamSet([]); running = false; drawProg();
    if (STUDY) setTimeout(() => applyStudy(STUDY), 5000);
  }
  let lastJob = null;
  btnD.addEventListener('click', () => { const o = lastJob?.open; if (o) window.dispatchEvent(new CustomEvent('me:open', { detail: o })); });
  btnA.addEventListener('click', () => { btnA.textContent = '승인됨'; btnA.disabled = true; });
  form.addEventListener('submit', e => { e.preventDefault(); if (demoOn) setDemo(false); const q = inp.value.trim() || '오늘 Steam 동향'; inp.value = ''; if (isStudyQ(q)) runStudy(q); else runTask(q); });
  // 데모 모드: 실제 업무 이벤트 없이 협업 흐름(회의·작업·오류·재시도·성공·하이파이브)을 반복
  const demoBtn = $('modemo');
  const setDemo = v => { demoOn = v; demoBtn.setAttribute('aria-pressed', String(v)); demoBtn.classList.toggle('on', v); if (v) demoLoop(); };
  async function demoLoop() { while (demoOn) { if (!running) await runTask('데모', true); await pace(6000); } }
  demoBtn.addEventListener('click', () => setDemo(!demoOn));
  if (/[?&]demo=1/.test(location.search)) setTimeout(() => setDemo(true), 1500);
  const fold = $('mofold');
  const setFold = f => { panel.classList.toggle('folded', f); fold.setAttribute('aria-expanded', String(!f)); fold.setAttribute('aria-label', f ? '작업 패널 펼치기' : '작업 패널 접기'); setTimeout(layout, 420); };
  fold.addEventListener('click', () => setFold(!panel.classList.contains('folded')));
  if (mobile) setFold(true);

  // ---------- 선택한 로봇 정보 (닉네임·역할·상태)
  let selected = luda;
  const agentEl = $('moagent');
  function drawAgentInfo() { const a = selected; agentEl.innerHTML = `<span class="modot" style="background:${a.color}"></span><b>${esc(a.nickname)}</b><span>${esc(a.studyRole || a.role)}</span><span class="mostat">${esc(LABEL[a.state] || (a.state === 'SLEEPING' ? '자는 중' : a.state === 'MOVING' || a.state === 'RETURNING' ? '이동 중' : a.state === 'SOCIALIZING' ? '수다 중' : '대기 중'))}</span>`; }
  function select(a) { selected = a; agents.forEach(x => x.badge.classList.toggle('sel', x === a)); drawAgentInfo(); if (typeof drawStudy === 'function' && !running) drawStudy(); }
  select(luda);
  // 루다: 쉴 때는 잠, 입력창을 누르면 깨어나 사용자를 봄, 벗어나면 다시 잠
  let dozeT = 0;
  const doze = ms => { clearTimeout(dozeT); dozeT = setTimeout(() => { if (!luda.busy && !running && document.activeElement !== inp) enqueue(luda, async () => { if (luda.pos.distanceTo(luda.desk.home) > 0.2 * S) await moveTo(luda, luda.desk.home); setState(luda, 'SLEEPING'); luda.mon.on = 0; }); }, ms); };
  inp.addEventListener('focus', () => { clearTimeout(dozeT); if (!running && ['SLEEPING'].includes(luda.state)) enqueue(luda, async () => { await wake(luda); luda.lookAt = null; }); });
  inp.addEventListener('blur', () => { if (!running) doze(3500); });
  box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)); hovering = true; });
  box.addEventListener('pointerleave', () => { mouse.set(0, 0); hovering = false; });
  const ray = new THREE.Raycaster();
  cv.addEventListener('click', e => {
    const r = box.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)), camera);
    const hit = agents.find(a => ray.intersectObject(a.R.root, true).length); if (hit) select(hit);
  });

  // ---------- 스터디 연결 (mestudy.js → 'study:data'). 실제 데이터 = 스터디 관리 시트 → study.json. 숫자·일감을 지어내지 않는다
  var STUDY = null;   // var: select(luda)가 이 줄보다 먼저 drawStudy를 부름
  const cutT = (t, n = 10) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
  const memberOf = a => STUDY && !a.main ? STUDY.S.members.find(m => m.robot === a.id) || null : null;
  const robotOf = m => m && byId[m.robot] && !byId[m.robot].main ? byId[m.robot] : null;
  const STX = { work: t => `${cutT(t)} 하는 중`, late: () => '마감 지남', off: () => '오늘 불참', done: t => `${cutT(t)} 완료`, todo: () => '할 일 대기', sleep: () => '' };
  // 스터디 상태대로 자리 잡기: 작업 / 잠 / 충전(불참) / 깨어 있음(할 일 대기·방금 완료)
  function settle(a) {
    if (a.main || running || a.busy) return;
    const m = memberOf(a), s = m ? STUDY.status(m) : { k: 'sleep' };
    a.studyK = s.k; a.studyTx = m ? STX[s.k](s.task?.title) : ''; a.studyHold = ['work', 'late', 'off', 'sleep'].includes(s.k);
    a.badge.querySelector('.mobtx').textContent = a.studyTx;
    if (s.k === 'work' || s.k === 'late') enqueue(a, async () => {
      if (!a.desk) return;
      await goWork(a, 'doc', { title: s.k === 'late' ? '마감 지남' : '작업 중', lines: [m.nick, s.task.title, s.task.due ? `마감 ${STUDY.md(s.task.due)}` : ''].filter(Boolean) });
      if (s.k === 'late') { feel(a, 'fail', 60000); emote(a, 'warn', 60000); }
    });
    else if (s.k === 'off') enqueue(a, async () => { await leaveDesk(a); if (a.state !== 'CHARGING') await goCharge(a); });
    else if (s.k === 'sleep') enqueue(a, async () => { await leaveDesk(a); if (a.state !== 'CHARGING') await goCharge(a); });   // 할 일 없음: 충전대에서 충전하며 잠
    else enqueue(a, async () => { await leaveDesk(a); await wake(a); if (s.k === 'done') { feel(a, 'joy', 1500); emote(a, 'check', 1800); a.jumpAt = now(); } setState(a, 'IDLE'); });
  }
  function applyStudy(st) {
    STUDY = st; if (!st) return;
    agents.forEach(a => {
      const m = memberOf(a);
      if (a.main) a.studyRole = '일정 관리 · 일감 배정·알림';
      else { a.studyRole = m ? '멤버' : '빈 자리 (멤버가 늘면 여기)'; if (m && m.nick !== a.nickname) { a.nickname = m.nick; a.badge.querySelector('b').textContent = m.nick; a.badgeW = 0; } }
      settle(a);
    });
    if (st.me && robotOf(st.me) && !studyPicked) { studyPicked = true; select(robotOf(st.me)); }
    else if (!running) drawStudy();
  }
  var studyPicked = false;
  const SICO = { work: 'run', late: 'err', done: 'done', todo: 'wait', off: 'wait', sleep: 'wait' };
  // Task Graph (업무가 없을 때): 다음 일정 + 선택한 로봇 기준 스터디 현황
  function drawStudy() {
    if (!STUDY || running) return;
    const { S, next } = STUDY, a = selected, m = memberOf(a);
    const head = `<div class="moth"><span class="moico sm" style="color:${LUDA.main}">${svg('graph', 18)}</span><b>${next ? esc(next.title) : '예정된 일정 없음'}</b>${next ? `<span class="mopct" style="color:${LUDA.main}">${esc(STUDY.left())}</span>` : ''}</div>
      ${next ? `<p class="mosnext">${esc(STUDY.md(next.date))}${next.time ? ' ' + esc(next.time) : ''}${next.where ? ' · ' + esc(next.where) : ''}</p>` : ''}`;
    let list;
    if (a.main) list = S.members.map(x => { const s = STUDY.status(x), r = robotOf(x);
      return `<li class="${SICO[s.k]}">${ico(SICO[s.k] === 'wait' ? '' : SICO[s.k])}<span><em style="background:${r ? r.color : '#999'}"></em>${esc(x.nick)} · ${esc(s.task ? `${s.label}: ${cutT(s.task.title, 14)}` : s.label)}</span></li>`; }).join('');
    else if (m) list = STUDY.notes(m).map(n => `<li class="${n.k === 'bad' ? 'err' : n.k === 'warn' ? 'run' : 'wait'}">${ico(n.k === 'bad' ? 'err' : n.k === 'warn' ? 'run' : '')}<span>${esc(n.t)}</span></li>`).join('');
    else list = '<li class="wait"><i></i><span>빈 자리예요. 멤버가 늘면 이 로봇이 맡아요.</span></li>';
    taskEl.innerHTML = head + `<ol class="mosteps" style="--c:${LUDA.main}">${list}</ol>`;
  }
  window.addEventListener('study:data', e => applyStudy(e.detail));
  if (window.__study) applyStudy(window.__study);

  // 입력창의 스터디 요청: 사업PM될래용이 시트 데이터로 답하고, 관련 멤버 로봇에게 전달 (TaskRunner와 같은 이벤트)
  const isStudyQ = q => !!STUDY && (/스터디|프로젝트|일정|회의|할\s*일|일감|불참|마감|진행|현황|로드맵|간트|멤버|누가/.test(q) || STUDY.S.members.some(m => q.includes(m.nick)));
  function studyAnswer(q) {
    const { S, next, evs, md, status, notes } = STUDY, nick = id => S.members.find(m => m.id === id)?.nick || '';
    const named = S.members.find(m => q.includes(m.nick)) || (/내|나의|제/.test(q) ? STUDY.me : null);
    if (/할\s*일|일감|뭐 해|해야/.test(q) && named) return { title: `${named.nick} 할 일`, who: named, sum: notes(named).map(n => esc(n.t)), lines: [`${named.nick} 할 일`, ...notes(named).map(n => n.t)] };
    if (/불참/.test(q)) { const up = S.absences.filter(a => a.date >= STUDY.today).sort((a, b) => a.date.localeCompare(b.date));
      return { title: '불참 현황', sum: up.length ? up.slice(0, 5).map(a => `<b>${esc(nick(a.who))}</b> ${esc(md(a.date))} 불참`) : ['예정된 불참 신고가 없어요'], extra: '불참 신고는 일정 관리 탭의 활동 기록하기 버튼으로 해요', lines: ['불참 현황', `신고 ${up.length}건`] }; }
    if (/마감/.test(q)) { const open = S.tasks.filter(t => t.status !== 'done' && /^\d{4}-\d{2}-\d{2}$/.test(t.due || '')).sort((a, b) => a.due.localeCompare(b.due));
      const late = open.filter(t => t.due < STUDY.today), soon = open.filter(t => t.due >= STUDY.today).slice(0, 4);
      return { title: '마감 확인', sum: [...late.map(t => `<b>${esc(nick(t.who))}</b> '${esc(t.title)}' 마감 지남 (${esc(md(t.due))})`), ...soon.map(t => `<b>${esc(nick(t.who))}</b> '${esc(t.title)}' ${esc(md(t.due))}까지`)].slice(0, 5).concat(open.length ? [] : ['남은 일감이 없어요']), lines: ['마감 확인', `지남 ${late.length}건 · 다가오는 ${soon.length}건`] }; }
    if (/일정|회의/.test(q)) return { title: '다음 일정', sum: next ? [`<b>${esc(next.title)}</b> ${esc(md(next.date))}${next.time ? ' ' + esc(next.time) : ''} (${esc(STUDY.left())})`, ...evs.slice(1, 4).map(e => `${esc(md(e.date))}${e.time ? ' ' + esc(e.time) : ''} ${esc(e.title)}`)] : ['예정된 일정이 없어요'], lines: ['다음 일정', next ? next.title : '없음', next ? `${md(next.date)} ${next.time || ''}` : ''] };
    if (named) { const s = status(named); return { title: `${named.nick} 현황`, who: named, sum: [`<b>${esc(named.nick)}</b> ${esc(s.label)}${s.task ? `: ${esc(s.task.title)}` : ''}`, ...notes(named).slice(0, 3).map(n => esc(n.t))], lines: [named.nick, s.label] }; }
    const cnt = k => S.members.filter(m => status(m).k === k).length, road = (S.roadmap || []).find(r => r.status === 'now');
    return { title: '진행 상황', sum: [`지금 단계 <b>${esc(road?.name || '–')}</b>`, `작업 중 <b>${cnt('work')}</b>명 · 마감 지남 ${cnt('late')}명 · 오늘 불참 ${cnt('off')}명`, `일감 ${S.tasks.length}개 중 완료 <b>${S.tasks.filter(t => t.status === 'done').length}</b>개`], lines: ['진행 상황', `단계 ${road?.name || '–'}`, `일감 ${S.tasks.length}개`] };
  }
  async function runStudy(q) {
    if (running) return; running = true; const key = 'S' + Date.now().toString(36);
    btnD.disabled = btnA.disabled = true; btnA.textContent = '승인';
    sumEl.innerHTML = `<p class="moload">${spin(LUDA.main)}일정 관리 시트를 확인하고 있어요…</p>`;
    const A = studyAnswer(q), mate = robotOf(A.who);
    job = { title: A.title, steps: [{ agent: 'luda', label: '요청 분석', st: 'run' }, { agent: 'luda', label: '일정 관리 시트 확인', st: 'wait' }, ...(mate ? [{ agent: mate.id, label: '본인에게 알림', st: 'wait' }] : []), { agent: 'luda', label: '결과 정리·보고', st: 'wait' }] }; drawTask();
    emit('task_assigned', { taskId: key, agent: 'luda', q }); await pace(1300); stepSet('luda', 'done', '요청 분석');
    emit('analysis_started', { taskId: key, agent: 'luda' });
    stepSet('luda', 'run', '일정 관리 시트 확인');
    emit('task_started', { taskId: key, agent: 'luda', kind: 'list', data: { rows: STUDY.S.members.map(m => [m.nick, STUDY.S.tasks.filter(t => t.who === m.id && t.status !== 'done').length]) } });
    await pace(2600); stepSet('luda', 'done', '일정 관리 시트 확인');
    if (mate) {
      mate.studyHold = true; mate.studyTx = ''; stepSet(mate.id, 'run'); const hk = key + '-h';   // 전달받는 동안은 원래 상태 이름표(이동 중 등)
      emit('collaboration_requested', { taskId: key, from: 'luda', to: mate.id, key: hk, kind: 'plan', data: { members: [{ nickname: mate.nickname, role: '멤버', color: mate.color }] } });
      await pace(4200); emit('handoff_confirmed', { taskId: key, from: 'luda', to: mate.id, key: hk }); await pace(2400); stepSet(mate.id, 'done');
    }
    stepSet('luda', 'run', '결과 정리·보고');
    emit('task_started', { taskId: key, agent: 'luda', kind: 'doc', data: { title: '일정 보고', lines: A.lines.filter(Boolean) } }); await pace(3000);
    stepSet('luda', 'done', '결과 정리·보고');
    emit('task_completed', { taskId: key, agent: 'luda', main: { mate: mate?.id } });
    sumEl.innerHTML = `<ul class="mosumul">${A.sum.map(x => `<li>${x}</li>`).join('')}</ul>${A.extra ? `<p class="mosrc">${esc(A.extra)}</p>` : ''}<p class="mosrc">출처: 일정 관리 시트 (${esc(STUDY.S.updated || '')})</p>`;
    sumEl.classList.remove('in'); void sumEl.offsetWidth; sumEl.classList.add('in');
    btnD.disabled = btnA.disabled = false; lastJob = { open: { tab: 'study' } };
    await pace(4500);
    emit('agent_idle', { agent: 'luda' }); if (mate) emit('agent_idle', { agent: mate.id });
    running = false; drawProg(); setTimeout(() => applyStudy(STUDY), 5000);
  }

  // ---------- 프레임 (경과 시간 기반)
  let last = now(), raf = 0, frames = 0;
  const badgeBox = [];
  function frame(t) {
    raf = requestAnimationFrame(frame); frames++;
    const dt = Math.min(0.05, (t - last) / 1000); last = t; T += dt;
    par.x = damp(par.x, mouse.x, 2, dt); par.y = damp(par.y, mouse.y, 2, dt);
    camera.position.copy(camPos(par.x, par.y)); camera.lookAt(CAM.target);
    agents.forEach(a => {
      updateMove(a, t, dt);
      if (!a.main && !a.busy && !a.studyHold && !(running && team.has(a.id)) && t > a.nextIdle && !a.move && ['IDLE', 'CHARGING'].includes(a.state) && !a.chatWith) { a.nextIdle = t + rand(8000, 25000); idleAct(a); }
      pose(a, t, dt);
    });
    // 협업 중이 아닌 로봇끼리 너무 가까우면 살짝 밀어냄 (충돌 방지)
    for (let i = 0; i < agents.length; i++) for (let j = i + 1; j < agents.length; j++) {
      const a = agents[i], b = agents[j]; if (a.partner === b || a.chatWith === b || a.flags.hf || b.flags.hf) continue;
      const d = a.pos.distanceTo(b.pos), min = 1.25 * S; if (d > min || d < 1e-4) continue;
      const push = (min - d) * 0.5 * Math.min(1, dt * 4); tmpA.copy(a.pos).sub(b.pos).setY(0).normalize();
      if (!a.move && !a.busy && a.state !== 'CHARGING') a.pos.addScaledVector(tmpA, push);
      if (!b.move && !b.busy && b.state !== 'CHARGING') b.pos.addScaledVector(tmpA, -push);
    }
    allMons().forEach(m => updateMon(m, t, dt));
    desks.pairL.center.visible = !pairMon.pairL.g.visible;   // 실시간 업무 화면이 뜨면 가운데 장식 화면은 숨김
    desks.pairR.spin.forEach((o, i) => { o.rotation.y += dt * (i < 2 ? 0.4 : 1.2); });
    skyLayers.forEach(tx => { tx.offset.x = (tx.offset.x + dt * 0.0015) % 1; });   // 구름이 아주 천천히 흐름
    // 충전 스테이션: 사용 중이면 빛이 천천히 퍼짐
    stations.forEach(s => { const on = s.occupant && s.occupant.state === 'CHARGING'; const k = ((t / 1000 + s.phase) % 2.4) / 2.4; s.wave.material.opacity = on ? (1 - k) * 0.5 : 0; s.wave.scale.setScalar(1 + k * 0.7); s.led.material.opacity = on ? 0.75 + Math.sin(t / 600) * 0.2 : 0.55; });
    ludaRing.pulse = damp(ludaRing.pulse, 0, 0.7, dt); ludaRing.ring.material.opacity = 0.8 + Math.sin(T * 1.8) * 0.08 + ludaRing.pulse * 0.2; ludaRing.halo.material.opacity = 0.12 + ludaRing.pulse * 0.45;
    // 연결선: 실제로 협업 중인 두 로봇만. 전달 중엔 빛이 선을 따라 이동, 작업 중엔 펄스, 완료 연두 후 사라짐, 오류 주황
    links.forEach(l => {
      if (!l.a) { l.op = damp(l.op, 0, 4, dt); l.m.visible = l.op > 0.01; return; }
      if (l.kill && t > l.kill) { l.a = l.b = null; return; }
      const pa = l.a.pos, pb = l.b.pos, len = pa.distanceTo(pb);
      l.m.visible = true; l.m.position.set((pa.x + pb.x) / 2, 0.016, (pa.z + pb.z) / 2); l.m.rotation.z = -Math.atan2(pb.z - pa.z, pb.x - pa.x); l.m.scale.set(len, 0.045 * S, 1);
      l.m.material.color.set(LINK_COL[l.mode] || '#cfefff');
      const target = l.mode === 'work' ? 0.35 + Math.sin(t / 380) * 0.15 : l.mode === 'done' ? 0.45 * Math.max(0, (l.kill - t) / 1600) : 0.55;
      l.op = damp(l.op, target, 6, dt); l.m.material.opacity = l.op;
      if (l.mode === 'transfer' && t - l.lastOrb > 140) { l.lastOrb = t; const from = (l.a.transferTo === l.b ? l.a : l.b.transferTo === l.a ? l.b : l.a).pos, to = from === pa ? pb : pa; spawn(from.clone().setY(0.05 * S), { color: '#dff6ff', life: 0.8, size: 0.13 * S, from: from.clone().setY(0.06 * S), to: to.clone().setY(0.06 * S), arc: 0 }); }
    });
    // 업무 결과 전달: 두 로봇 사이를 빛 입자가 날아감
    agents.forEach(a => { if (a.transferTo && MAX_P && (frames % 4 === 0)) { const f = a.R.body.getWorldPosition(new THREE.Vector3()), to = a.transferTo.R.body.getWorldPosition(new THREE.Vector3()); spawn(f, { color: new THREE.Color(a.color).lerp(new THREE.Color('#ffffff'), 0.5), life: 0.8, size: 0.14 * S, from: f, to, arc: 0.8 * S }); } });
    // 파티클·파동
    particles.forEach(p => {
      if (!p.s.visible) return; p.life -= dt; if (p.life <= 0) { p.s.visible = false; return; }
      const k = 1 - p.life / p.max;
      if (p.from) { p.s.position.lerpVectors(p.from, p.to, ease(k)); p.s.position.y += Math.sin(k * Math.PI) * p.arc; }
      else { p.s.position.addScaledVector(p.vel, dt); p.vel.multiplyScalar(1 - dt * 2.5); }
      p.s.material.opacity = Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.9; p.s.scale.setScalar(p.size * (1 - k * 0.5));
    });
    waves.forEach(w => { if (!w.m.visible) return; w.t += dt / 0.6; if (w.t >= 1) { w.m.visible = false; return; } w.m.quaternion.copy(camera.quaternion); w.m.scale.setScalar(w.size * (0.4 + w.t * 1.6)); w.m.material.opacity = (1 - w.t) * 0.8; });
    renderer.render(scene, camera);
    // 이름표·감정 표시·Zzz (항상 정면, 일정한 글자 크기, 겹침 최소화)
    badgeBox.length = 0;
    agents.forEach(a => {
      tmpA.set(0, a.accessory ? 1.08 : 0.82, 0); a.R.head.localToWorld(tmpA); tmpA.project(camera);
      badgeBox.push({ a, x: (tmpA.x * 0.5 + 0.5) * W, y: (-tmpA.y * 0.5 + 0.5) * H, w: a.badge.classList.contains('dim') ? 0 : a.badgeW || (a.badgeW = a.badge.offsetWidth || 80) });
    });
    badgeBox.sort((p, q) => q.y - p.y);
    for (let i = 0; i < badgeBox.length; i++) for (let j = 0; j < i; j++) { const p = badgeBox[i], q = badgeBox[j]; if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 + 4 && Math.abs(p.y - q.y) < 34) p.y = q.y - 34; }
    badgeBox.forEach(({ a, x, y }) => {
      a.badge.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      a.badge.classList.toggle('dim', !(a.main || a === selected || (a.busy && !['SLEEPING', 'CHARGING', 'IDLE'].includes(a.state)) || a.emoType || a.studyTx));
      tmpA.set(0.62, 0.62, 0); a.R.head.localToWorld(tmpA); tmpA.project(camera);
      const zx = (tmpA.x * 0.5 + 0.5) * W, zy = (-tmpA.y * 0.5 + 0.5) * H;
      a.zzz.style.transform = `translate(${zx}px, ${zy}px)`; a.zzz.style.opacity = Math.max(0, Math.min(1, a.sleepK * 1.6 - 0.6)).toFixed(2);
      a.emo.style.transform = `translate(${x + a.badgeW / 2 + 6}px, ${y - 30}px)`;
    });
    if (frames % 30 === 0) { agents.forEach(a => { a.badgeW = a.badge.offsetWidth || a.badgeW; }); if (selected) drawAgentInfo(); }
  }
  const visible = () => !view.hidden && !pane.hidden && document.visibilityState === 'visible';
  const sync = () => {
    if (visible()) { if (!raf) { layout(); last = now(); raf = requestAnimationFrame(frame); } }
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  window.addEventListener('me:tab', sync);
  window.addEventListener('hashchange', () => setTimeout(sync, 60));
  document.addEventListener('visibilitychange', sync);
  setTimeout(sync, 80);
  // 확인용 (테스트·디버그): 상태 조회, 이벤트 기록, 하이파이브 손 거리, 데모 켜기
  window.__meOffice = {
    run: q => runTask(q), demo: v => setDemo(v !== false), emit, wear: name => wear(luda.R, name),
    state: () => agents.map(a => ({ id: a.id, nickname: a.nickname, state: a.state, emotion: a.emotion, busy: a.busy, pos: [+(a.pos.x / S).toFixed(2), +(a.pos.z / S).toFixed(2)], frac: fracOf(a.pos).map(v => +v.toFixed(2)), walkable: walkable(a.pos, 0) })),
    log: () => log.slice(), trans: () => trans.slice(), study: q => runStudy(q), highFive: () => lastHF, frames: () => frames, S: () => S,
  };
}

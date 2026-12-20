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
  ludaHome: [0.295, 0.74],                                   // 중앙 전방 왼쪽: 루다
  hub: [0.5, 0.5],                                         // 중앙 공동 작업 (회의 홀로그램)
  pairL: { spots: [[0.20, 0.50], [0.375, 0.45]], members: ['mint', 'pudding'] },     // 좌측 후방 2인 협업
  pairR: { spots: [[0.68, 0.42], [0.85, 0.44]], members: ['popo', 'mochi'] },       // 우측 전방 2인 협업
  solo: { coco: [0.51, 0.82] },                                // 개별 작업 자리
  charge: [[0.49, 0.84], [0.14, 0.77], [0.9, 0.30], [0.67, 0.285], [0.51, 0.53]],   // 충전·휴식 (주로 후방, 가장자리)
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

  // OfficeEnvironment: fixed artwork, live Three.js actors and contact shadows.
  const R0 = 15.5;
  const studio = new THREE.TextureLoader().load(studioPlate(), texture => {
    texture.colorSpace = THREE.SRGBColorSpace;
    scene.background = texture;
  });
  box.querySelectorAll('.moblur').forEach(el => el.hidden = true);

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
  const overFurniture = (fx,fy) => {
    const u = studio.offset.x + fx * area.w/W * studio.repeat.x;
    const v = (area.y + fy * area.h)/H;
    return v < .29 || (u < .41 && v < .52 - .28*u)
      || (u > .43 && u < .73 && v > .54 + Math.abs(u-.57)*.52 && v < .85);
  };
  const walkable = (p, margin = 0.04) => {
    const [fx, fy] = fracOf(p);
    if (overFurniture(fx,fy)) return false;
    if (fx < margin || fx > 1 - margin || fy < 0.06 || fy > 0.92) return false;
    if ((fx < 0.11 && fy > 0.7) || (fx > 0.92 && fy > 0.62)) return false;
    return Math.hypot(p.x, p.z) < R0 - 2.6;
  };
  const occupied = (p, self, r = 1.5) => agents.some(b => b !== self && (b.pos.distanceTo(p) < r * S || (b.move && b.target.distanceTo(p) < r * S) || (b.reserved && b.reserved.distanceTo(p) < r * S)));
  const nearDesk = p => agents.some(b => b.desk && (b.desk.monPos.distanceTo(p) < 1.4 * S || b.desk.work.distanceTo(p) < 1.0 * S)) || stations.some(s => s.pos.distanceTo(p) < 1.8 * S);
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
    area = { x: 0, y: 76, w: Math.max(200, right), h: Math.max(200, (fr.height ? fr.top - br.top - 10 : h - 45) - 76) };
    // 로봇 본체 높이 ≈ 화면 높이의 12% (루다 자리 기준, 예전 19%). 사람 수와 무관하게 고정
    const portrait = w/h < 0.9;
    const frac = Math.min(portrait ? 0.078 : 0.115, area.w/h * 0.115);
    // Crop the horizontal margins on narrow screens instead of squeezing the desks.
    studio.repeat.x = Math.min(1, Math.max(0.34, w/h / 1.52));
    studio.offset.x = (1 - studio.repeat.x) * 0.5;
    for (let k = 0; k < 2; k++) { const p = toWorld(...ZONES.ludaHome, BODYC * S); p.y = BODYC * S; S = frac * 2 * camera.position.distanceTo(p) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 1.72; }
    agents.forEach(a => { a.R.root.scale.setScalar(S); if (a.G) a.G.root.scale.set(S, -S, S); a.shadow.scale.setScalar(S); a.desk = deskFor(a); });
    stations.forEach(s => { s.pos.copy(spotW(s.frac)); s.g.position.copy(s.pos); s.g.scale.setScalar(S); });
    placeMon(luda.mon, luda.desk); ['pairL', 'pairR'].forEach(k => placeMon(pairMon[k], byId[ZONES[k].members[0]].desk));
    agents.forEach(a => { if (a.desk.mon === a.mon && !a.main && a.mon.on > 0.5) placeMon(a.mon, a.desk); });
    ludaRing.g.position.copy(luda.desk.home); ludaRing.g.scale.setScalar(S);
    if (!laidOut) { laidOut = true; initialPlacement(); }
    else agents.forEach(a => { if (!a.move && a.anchor) { const p = anchorPos(a.anchor); if (p && p.distanceTo(a.pos) > 0.05 * S) startMove(a, p, { quick: true, keepState: true }); } });   // 해상도 변경: 자리로 부드럽게 보정
    return true;
  }
  const anchorPos = an => an.type === 'home' ? luda.desk.home : an.type === 'work' ? byId[an.id].desk.work : an.type === 'station' ? stations[an.i].pos : an.type === 'frac' ? toWorld(an.f[0], an.f[1], BODYC * S) : null;
  const setAnchor = (a, an) => { a.anchor = an; };
  function initialPlacement() {
    luda.pos.copy(luda.desk.home); setAnchor(luda, { type: 'home' }); setState(luda, 'SLEEPING'); luda.yaw = frameAt(luda.pos).yaw;
    luda.mon.on = 0; placeMon(luda.mon, luda.desk);
    // 시작: 4명은 충전하며 잠, 2명은 대기 (서로 다른 자리)
    const charging = ['popo', 'mochi', 'pudding'];
    agents.filter(a => !a.main).forEach((a, i) => {
      if (charging.includes(a.id)) { const st = stations[charging.indexOf(a.id)]; st.occupant = a; a.pos.copy(st.pos); setAnchor(a, { type: 'station', i: st.i }); setState(a, 'CHARGING'); a.sleepK = 1; }
      else { const p = a.id === "mint" ? spotW([.20,.55]) : spotW([.72,.43]); a.pos.copy(p); setAnchor(a, { type: 'frac', f: fracOf(p) }); setState(a, 'IDLE'); a.sleepK = 0; }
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
    let best = null, bestClear = -Infinity;
    for (const k of [0.22, -0.22, 0.45, -0.45].map(x => x * detour)) {
      const c = mid.clone().addScaledVector(perp, k * len); let clear = 99;
      for (let u = 0.1; u < 0.95; u += 0.1) { bez(from, c, to, u, tmpA); if (overFurniture(...fracOf(tmpA))) clear = Math.min(clear,0) - S; obstacles.forEach(o => { clear = Math.min(clear, tmpA.distanceTo(o)); }); }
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
    else if (s.k === 'sleep') enqueue(a, async () => { await leaveDesk(a); if (a.state === 'CHARGING') return; setState(a, 'SLEEPING'); });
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
      const pad = Math.min(area.w/2, a.badgeW/2 + 8);
      x = clamp(x, pad, area.w-pad);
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


// Static WebP plate for the fixed camera. Kept in this module so a cached
// deployment cannot mix the previous layout with a missing image.
function studioPlate() {
  return 'data:image/webp;base64,' + [
    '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'
  ].join('');
}

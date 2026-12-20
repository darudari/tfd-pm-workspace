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
    R.root.visible = a.shadow.visible = !a.gone; if (a.G) a.G.root.visible = !a.gone;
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
    P.team = (SOLO ? [] : (TEAM[P.intent] || ['mint', 'pudding', 'popo', 'mochi', 'coco'])).filter(id => !byId[id].gone);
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
    const P = demo ? { title: SOLO ? '사업PM될래용 업무 흐름 데모' : '협업 흐름 데모', team: SOLO ? [] : ['mint', 'pudding', 'popo', 'mochi', 'coco'].filter(id => !byId[id].gone), intent: 'demo' } : plan(q, D);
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
    const hit = agents.find(a => !a.gone && ray.intersectObject(a.R.root, true).length); if (hit) select(hit);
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
      // 멤버가 없는 로봇(시트에 구글 메일이 아직 없는 사람)은 오피스에서 숨긴다. 메일이 등록되면 다시 나온다
      a.gone = !a.main && !m; [a.badge, a.zzz, a.emo].forEach(el => { el.style.display = a.gone ? 'none' : ''; });
      if (a.gone && selected === a) select(luda);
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
      badgeBox.push({ a, x: (tmpA.x * 0.5 + 0.5) * W, y: (-tmpA.y * 0.5 + 0.5) * H, w: a.gone || a.badge.classList.contains('dim') ? 0 : a.badgeW || (a.badgeW = a.badge.offsetWidth || 80) });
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

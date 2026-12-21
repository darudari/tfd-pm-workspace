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
  const beyondFloor = (_fx, fy) => (area.y + fy * area.h) / H < .29;
  const walkable = (p, margin = 0.04) => {
    const [fx, fy] = fracOf(p);
    if (beyondFloor(fx,fy)) return false;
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
    // Crop the horizontal margins on narrow screens.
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
      for (let u = 0.1; u < 0.95; u += 0.1) { bez(from, c, to, u, tmpA); if (beyondFloor(...fracOf(tmpA))) clear = Math.min(clear,0) - S; obstacles.forEach(o => { clear = Math.min(clear, tmpA.distanceTo(o)); }); }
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

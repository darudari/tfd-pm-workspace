/* 개인 화면(#me) 오피스 탭: 여러 사용자가 함께 쓰는 3D AI Workspace (지금은 '루다' 1명만 렌더링).
   구조(React 프로젝트가 아니라 three.js 로 같은 구성을 함수로 나눔):
     AIWorkspace → OfficeEnvironment · CameraController · Lighting · Workstation[Robot(Head·FaceDisplay·Eyes·Body·Arms·Accessories) ·
     HologramMonitor · PlatformRing · NicknameBadge] · TaskGraph · ChatInput
   개인정보: 사용자는 닉네임으로만 표시한다. 실명·이메일·사진을 쓰지 않고, 계정 정보를 닉네임으로 바꾸지 않는다.
   채팅은 비용 0: 외부 AI 를 부르지 않고 저장소의 steam_games.json 으로 정해진 분석을 돌린다. 데이터가 없으면 숫자를 지어내지 않는다. */
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

// ---------- 사용자 설정 (닉네임·색·액세서리·상태·위치). 실제 사용자가 생길 때만 추가한다. 빈 자리는 그리지 않는다.
const LUDA = { main: '#105BFF', deep: '#003BCB', hi: '#489BFF', face: '#061125', eye: '#00F5FF' };
const PALETTE = { Blue: '#105BFF', Pink: '#FF4C9D', Mint: '#13DDB1', Purple: '#974DFF', Yellow: '#FFBC00', Orange: '#FF7A32' };
const NICK_POOL = ['루다', '모찌', '민트', '포포', '푸딩', '코코'];   // 가상 닉네임 예시 (개인정보 아님)
const randomNick = taken => NICK_POOL.find(n => !taken.includes(n)) || '로봇' + Math.floor(100 + Math.random() * 900);
const USERS = [
  { nickname: '루다', color: PALETTE.Blue, hi: LUDA.hi, accessory: 'silver_headset', status: 'idle', position: 'front_left' },
].map((u, i, a) => ({ ...u, nickname: u.nickname || randomNick(a.map(x => x.nickname)) }));
// 5인 배치 (작업 영역 기준 화면 좌표: 로봇 몸 중심). 6인 이상이면 SLOTS 를 다시 계산한다.
const SLOTS = { back_left: [0.21, 0.32], back_center: [0.49, 0.32], back_right: [0.77, 0.32], front_left: [0.34, 0.68], front_right: [0.68, 0.68] };
const STATUS = { idle: '대기 중', analyze: '분석 중', work: '작업 중', done: '완료', check: '확인 필요', sleep: '대기 중' };
const C = { bg: '#EDE7F5', tx: '#24242E', mu: '#858594' };

const view = document.getElementById('view-me');
const pane = view && view.querySelector('[data-p="office"]');
if (pane) AIWorkspace();

function AIWorkspace() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = matchMedia('(max-width: 820px)').matches || /Mobi|Android/i.test(navigator.userAgent);
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // ease-in-out
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kn = v => v == null ? '–' : v >= 1e4 ? (v / 1e4).toFixed(v >= 1e5 ? 0 : 1) + '만' : Math.round(v).toLocaleString('ko-KR');
  const FONT = '"Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif';

  // ---------- 떠 있는 UI (Lucide 스타일 선 아이콘은 직접 그린 단순 경로)
  const I = {
    mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M19 11a7 7 0 0 1-14 0"/><path d="M12 18v3"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    send: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
    chev: '<path d="M6 9l6 6 6-6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    graph: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4"/><path d="M8.2 13.2l7.6 4.4"/>',
    doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h6"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  };
  const svg = (k, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const spin = col => `<span class="mospin" style="--c:${col}" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</span>`;
  pane.innerHTML = `
   <div class="mo">
    <canvas class="mocv" aria-label="밝은 3D 가상 사무실에서 실버 헤드셋을 쓴 파란색 AI 로봇 루다가 홀로그램 모니터 옆에 떠 있는 장면"></canvas>
    <div class="moblur mob-top" aria-hidden="true"></div><div class="moblur mob-l" aria-hidden="true"></div><div class="moblur mob-r" aria-hidden="true"></div>
    <div class="mobadges" id="mobadges"></div>
    <aside class="mopanel" id="mopanel" aria-label="작업 패널">
     <section class="mocard">
      <header class="mohd"><span class="moico">${svg('graph', 20)}</span><h3>Task Graph</h3><button class="mofold" id="mofold" type="button" aria-expanded="true" aria-label="작업 패널 접기">${svg('chev', 18)}</button></header>
      <div class="mobody"><div class="motask" id="motask"><p class="moempty">아래 입력창에 요청을 적으면 <b class="monick"></b>가 작업을 시작해요.</p></div></div>
     </section>
     <section class="mocard mosum mobody">
      <header class="mohd"><span class="moico">${svg('doc', 20)}</span><h3>Summary</h3></header>
      <div id="mosum"><p class="moempty">작업 결과가 여기에 정리돼요.</p></div>
      <div class="mobtns"><button type="button" id="modetail" disabled>상세 확인</button><button type="button" class="pri" id="moapprove" disabled>승인</button></div>
     </section>
    </aside>
    <form class="mochat" id="mochat" autocomplete="off">
     <button type="button" class="moic" title="음성 입력 (준비 중)" aria-label="음성 입력 (준비 중)" disabled>${svg('mic')}</button>
     <input id="moin" type="text" maxlength="120" aria-label="로봇에게 요청하기">
     <button type="button" class="moic" title="파일 첨부 (준비 중)" aria-label="파일 첨부 (준비 중)" disabled>${svg('plus')}</button>
     <button type="submit" class="mosend" aria-label="보내기">${svg('send', 18)}</button>
    </form>
   </div>`;
  const $ = id => document.getElementById(id);
  const box = pane.querySelector('.mo'), cv = pane.querySelector('.mocv'), panel = $('mopanel'), form = $('mochat'), inp = $('moin');

  // ---------- 렌더러
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: !mobile, powerPreference: 'high-performance' }); }
  catch (e) { box.classList.add('nogl'); return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  scene.fog = new THREE.Fog('#ebe4f4', 28, 52);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);

  // ---------- 공용 텍스처·도형
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const radial = stops => canvasTex(256, 256, (g) => { const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(([o, c]) => gr.addColorStop(o, c)); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); });
  const shadowTex = radial([[0, 'rgba(46,40,92,.62)'], [.4, 'rgba(46,40,92,.3)'], [1, 'rgba(46,40,92,0)']]);
  const glowTex = radial([[0, 'rgba(255,255,255,1)'], [.3, 'rgba(255,255,255,.5)'], [1, 'rgba(255,255,255,0)']]);
  const blob = (parent, w, d, op, x = 0, z = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: op, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.006, z); m.renderOrder = 2; parent.add(m); return m;
  };
  const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const rrect = (s, w, h, r) => { s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); return s; };

  // ---------- Lighting: 흰 환경광 + 라벤더 간접광 + 웜 화이트 벽 조명 + 은은한 림 라이트 (강한 블룸 없음)
  function Lighting() {
    const env = new THREE.Scene();
    env.add(new THREE.Mesh(new THREE.BoxGeometry(24, 12, 24), new THREE.MeshBasicMaterial({ color: '#ebe6f3', side: THREE.BackSide })));
    const panelL = (w, h, x, y, z, ry, rx, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m); };
    panelL(14, 9, 0, 5.9, 0, 0, Math.PI / 2, '#ffffff', 2.2);       // 천장 간접광
    panelL(10, 4, 0, 2.5, -11.9, 0, 0, '#fff3e3', 1.7);            // 뒷벽 웜 화이트
    panelL(6, 4, -11.9, 2, 3, Math.PI / 2, 0, '#e8e2ff', 1.4);      // 라벤더
    panelL(5, 3, 11.9, 2, -2, -Math.PI / 2, 0, '#dff4ff', 1.2);
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.035).texture; pm.dispose();
    scene.add(new THREE.HemisphereLight('#ffffff', '#dcdbe6', 0.6));
    const key = new THREE.DirectionalLight('#ffffff', 2.0); key.position.set(-6, 12, 9); scene.add(key);
    const rim = new THREE.DirectionalLight('#d9e6ff', 1.4); rim.position.set(5, 6, -10); scene.add(rim);
    const fill = new THREE.DirectionalLight('#efe8ff', 0.5); fill.position.set(8, 3, 6); scene.add(fill);
  }

  // ---------- OfficeEnvironment: 넓은 곡면 사무실 (바닥 → 둥근 코브 → 곡면 벽), 큰 기둥, 벽 아래 웜 간접조명, 바닥 곡선
  const R0 = 15.5, COVE = 1.8, PHI0 = Math.PI * 0.62, PHIL = Math.PI * 1.76;   // 바닥 반지름 · 코브 · 벽이 감싸는 각도 (앞쪽은 열림)
  function OfficeEnvironment() {
    const floorM = new THREE.MeshPhysicalMaterial({ color: '#e9e2f4', roughness: 0.35, metalness: 0.05, clearcoat: 0.85, clearcoatRoughness: 0.25, transparent: true, opacity: 0.93 });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R0 + 0.02, 128), floorM); floor.rotation.x = -Math.PI / 2; floor.renderOrder = 1; scene.add(floor);
    const prof = [[R0 - 0.01, -0.01]];
    for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; prof.push([R0 + Math.sin(a) * COVE, COVE - Math.cos(a) * COVE]); }
    prof.push([R0 + COVE, 9]);
    const wall = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 160, PHI0, PHIL), new THREE.MeshStandardMaterial({ color: '#f3eef9', roughness: 0.9, side: THREE.BackSide }));
    scene.add(wall);
    // 웜 화이트 간접조명: 벽 하단 띠 (lathe 각도와 맞춤: 토러스 각 a ↔ 방위 φ = π/2 - a + δ)
    const stripG = new THREE.Group(); stripG.rotation.y = PHI0 + PHIL - Math.PI / 2;
    const strip = new THREE.Mesh(new THREE.TorusGeometry(R0 + 0.12, 0.045, 8, 220, PHIL), new THREE.MeshBasicMaterial({ color: '#fff4e4', toneMapped: false }));
    strip.rotation.x = Math.PI / 2; strip.position.y = 0.09; stripG.add(strip); scene.add(stripG);
    const warmM = new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffe9c9', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    // 벽 위쪽 은은한 빛 패널 (높은 창)
    const lightM = new THREE.MeshBasicMaterial({ map: glowTex, color: '#fff6ea', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = -4; i <= 4; i++) {
      const a = Math.PI + i * 0.2, r = R0 + COVE - 0.25;
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 3.4), lightM); p.position.set(Math.sin(a) * r, 5.6, Math.cos(a) * r); p.lookAt(0, 5.6, 0); scene.add(p);
      const w = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.0), warmM); w.position.set(Math.sin(a) * (r - 0.05), 0.55, Math.cos(a) * (r - 0.05)); w.lookAt(0, 0.55, 0); scene.add(w);
    }
    // 큰 둥근 기둥
    const pillarM = new THREE.MeshStandardMaterial({ color: '#f7f4fb', roughness: 0.8 });
    [-0.66, -0.32, 0.32, 0.66].forEach(k => {
      const a = Math.PI + k, r = R0 - 1.4;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 9, 48), pillarM); p.position.set(Math.sin(a) * r, 4.5, Math.cos(a) * r); scene.add(p);
      const foot = new THREE.Mesh(lathe([[0, 0], [1.25, 0], [1.15, 0.12], [0.92, 0.32], [0, 0.32]], 48), pillarM); foot.position.set(p.position.x, 0, p.position.z); scene.add(foot);
      blob(scene, 3.6, 3.6, 0.32, p.position.x, p.position.z);
    });
    // 얇은 화이트 곡선: 공간의 흐름
    const lineM = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, toneMapped: false });
    [[10.5, 0.15, 0.32], [12.6, 1.05, 0.28], [8.2, 4.25, 0.3], [13.4, 3.6, 0.22]].forEach(([r, start, len]) => {
      const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.028, 6, 160, Math.PI * len), lineM); t.rotation.set(-Math.PI / 2, 0, start); t.position.y = 0.012; t.renderOrder = 2; scene.add(t);
    });
  }

  // 전경 식물 (화면 좌우 가장자리, CSS 로 아웃포커싱)
  function Plant(x, z, s, leaf) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
    const pot = new THREE.Mesh(lathe([[0, 0], [0.42, 0], [0.5, 0.08], [0.54, 0.7], [0.5, 0.76], [0, 0.76]]), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.25, clearcoat: 0.6 }));
    g.add(pot);
    const leafG = new THREE.SphereGeometry(0.5, 24, 16); leafG.scale(0.34, 1, 0.08);
    const lm = new THREE.MeshStandardMaterial({ color: leaf, roughness: 0.45 });
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2 + (i % 2) * 0.4, tilt = 0.55 + (i % 3) * 0.2, len = 1.0 + (i % 4) * 0.22;
      const p = new THREE.Group(); p.position.y = 0.72; p.rotation.y = a;
      const l = new THREE.Mesh(leafG, lm); l.scale.setScalar(len); l.position.set(0, 0.45 * len * Math.cos(tilt), 0.45 * len * Math.sin(tilt)); l.rotation.x = tilt; p.add(l); g.add(p);
    }
    scene.add(g); blob(g, 1.9, 1.9, 0.4); return g;
  }

  // ---------- Robot: 공유 Geometry (한 번만 만든다) + 사용자별 Material
  const GEO = {
    head: new RoundedBoxGeometry(1.3, 0.95, 1.02, 10, 0.34),                          // 가로로 넓은 둥근 큐브 (본체의 55%)
    face: new RoundedBoxGeometry(1.08, 0.7, 0.34, 10, 0.16),                          // 전면을 넓게 덮는 볼록한 디스플레이
    eye: new THREE.TorusGeometry(0.09, 0.03, 12, 32, Math.PI),                        // ∩
    body: lathe([[0, 0.12], [0.26, 0.11], [0.42, 0.05], [0.49, -0.07], [0.48, -0.2], [0.42, -0.35], [0.32, -0.5], [0.2, -0.61], [0.09, -0.675], [0.03, -0.69], [0, -0.692]], 64),  // 역물방울 (본체의 45%)
    arm: new THREE.CapsuleGeometry(0.115, 0.2, 8, 20),                                // 짧고 통통한 팔
    hand: new THREE.SphereGeometry(0.105, 24, 16),
    finger: new THREE.CapsuleGeometry(0.032, 0.06, 4, 10),
    thumb: new THREE.CapsuleGeometry(0.034, 0.05, 4, 10),
  };
  function robotMaterials(u) {   // 사용자별로 분리 (한 로봇 색을 바꿔도 다른 로봇에 영향 없음)
    return {
      body: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(u.color).multiplyScalar(0.9), metalness: 0.15, roughness: 0.25, clearcoat: 0.65, clearcoatRoughness: 0.2, envMapIntensity: 0.55, specularColor: new THREE.Color(u.hi || '#9cc2ff') }),
      face: new THREE.MeshPhysicalMaterial({ color: LUDA.face, metalness: 0.1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.5 }),
      eye: new THREE.MeshBasicMaterial({ color: LUDA.eye, toneMapped: false }),
      glow: new THREE.SpriteMaterial({ map: glowTex, color: LUDA.eye, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
    };
  }
  function Robot(u) {
    const M = robotMaterials(u);
    const R = { root: new THREE.Group(), bob: new THREE.Group(), lean: new THREE.Group(), body: new THREE.Group(), head: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group(), handL: null, handR: null, eyes: [], acc: new THREE.Group(), M };
    R.root.add(R.bob); R.bob.add(R.lean); R.lean.add(R.body); R.body.add(R.head);
    // Head · FaceDisplay · Eyes
    R.head.add(new THREE.Mesh(GEO.head, M.body));
    const face = new THREE.Mesh(GEO.face, M.face); face.position.set(0, -0.03, 0.37); R.head.add(face);
    [-1, 1].forEach(s => {
      const e = new THREE.Mesh(GEO.eye, M.eye); e.position.set(s * 0.21, -0.05, 0.545); R.head.add(e); R.eyes.push(e);
      const gl = new THREE.Sprite(M.glow); gl.scale.set(0.36, 0.26, 1); gl.position.set(s * 0.21, -0.03, 0.57); R.head.add(gl);
    });
    R.head.position.y = 0.6; R.head.add(R.acc);
    // Body (하나의 매끄러운 메시, 다리·주머니 없음)
    R.body.add(new THREE.Mesh(GEO.body, M.body));
    // LeftArm · RightArm: 둥근 어깨에서 시작하는 통통한 팔 + 작은 손 (손가락 3 + 엄지), 양팔 독립
    [[R.armL, 1], [R.armR, -1]].forEach(([g, s]) => {
      const arm = new THREE.Mesh(GEO.arm, M.body); arm.position.y = -0.17; g.add(arm);
      const hand = new THREE.Group(); hand.position.y = -0.36; g.add(hand);
      hand.add(new THREE.Mesh(GEO.hand, M.body));
      [-0.05, 0, 0.05].forEach(fx => { const f = new THREE.Mesh(GEO.finger, M.body); f.position.set(fx * 1.1, -0.1, 0.03); f.rotation.x = 0.25; f.rotation.z = fx * 1.6; hand.add(f); });
      const th = new THREE.Mesh(GEO.thumb, M.body); th.position.set(s * -0.07, -0.04, 0.07); th.rotation.set(0.9, 0, s * -0.8); hand.add(th);
      g.position.set(s * 0.5, -0.02, 0.04); g.rotation.z = s * 0.38; g.userData.s = s; g.userData.hand = hand; R.body.add(g);
      if (s > 0) R.handL = hand; else R.handR = hand;
    });
    return R;
  }

  // ---------- Accessories / SilverHeadset: 별도 그룹 (착용·해제 가능), 루다에게만. 로고·글자·마이크 없음
  function SilverHeadset() {
    const g = new THREE.Group(); g.name = 'silver_headset';
    const metal = new THREE.MeshPhysicalMaterial({ color: '#c3c8d2', metalness: 0.85, roughness: 0.32, clearcoat: 0.3, envMapIntensity: 1.5 });
    const fabric = new THREE.MeshStandardMaterial({ color: '#dcdde2', roughness: 0.95 });
    const meshTex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#f7f7f9'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(160,165,180,.45)'; for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 * 4; x < w; x += 8) { c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill(); } });
    meshTex.wrapS = meshTex.wrapT = THREE.RepeatWrapping; meshTex.repeat.set(10, 2);
    const meshM = new THREE.MeshStandardMaterial({ color: '#ffffff', map: meshTex, roughness: 0.85 });
    const cupG = new RoundedBoxGeometry(0.2, 0.52, 0.44, 8, 0.095), cushG = new RoundedBoxGeometry(0.09, 0.46, 0.38, 6, 0.04);
    [-1, 1].forEach(s => {
      const cup = new THREE.Mesh(cupG, metal); cup.position.set(s * 0.8, -0.02, -0.02); g.add(cup);          // 둥근 사각 이어컵
      const cu = new THREE.Mesh(cushG, fabric); cu.position.set(s * 0.68, -0.02, -0.02); g.add(cu);         // 패브릭 쿠션
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 12), metal); stem.position.set(s * 0.8, 0.38, -0.02); g.add(stem);   // 얇은 연결 프레임
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.035, 16, 12), metal); cap.position.set(s * 0.8, 0.55, -0.02); g.add(cap);
    });
    // 머리 위 헤드밴드: 실버 프레임 아치 + 그 아래 화이트 메쉬 캐노피 (머리와 사이를 조금 띄움)
    const arcPts = (cx, cy, rx, ry, a0, a1) => new THREE.CatmullRomCurve3(new THREE.EllipseCurve(cx, cy, rx, ry, a0, a1, false).getPoints(48).map(p => new THREE.Vector3(p.x, p.y, 0)));
    const frame = new THREE.Mesh(new THREE.TubeGeometry(arcPts(0, 0.55, 0.8, 0.36, 0, Math.PI), 64, 0.024, 10, false), metal); frame.position.z = -0.02; g.add(frame);
    const canopy = new THREE.Mesh(new THREE.TubeGeometry(arcPts(0, 0.52, 0.72, 0.29, 0.12, Math.PI - 0.12), 64, 0.05, 12, false), meshM); canopy.scale.z = 2.6; canopy.position.z = -0.02; g.add(canopy);
    return g;
  }
  const ACCESSORIES = { silver_headset: SilverHeadset };
  const wear = (R, name) => { R.acc.clear(); if (name && ACCESSORIES[name]) R.acc.add(ACCESSORIES[name]()); };

  // ---------- HologramMonitor: 반투명 유리 + 얇은 화이트 발광 테두리 + 투명 받침대. 사용자 색을 차트 포인트로
  function HologramMonitor() {
    const MW = 1.3 * 1.3, MH = 0.72 * 1.72;    // 머리 너비의 1.3배 · 본체 높이의 72%
    const c = document.createElement('canvas'); c.width = 900; c.height = Math.round(900 * MH / MW);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const g = new THREE.Group();
    const glass = new THREE.Mesh(new RoundedBoxGeometry(MW, MH, 0.03, 6, 0.012), new THREE.MeshPhysicalMaterial({ color: '#f4f7ff', roughness: 0.06, metalness: 0, transparent: true, opacity: 0.18, clearcoat: 1, envMapIntensity: 1.0, depthWrite: false }));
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
    const base = new THREE.Mesh(new RoundedBoxGeometry(0.66, 0.04, 0.42, 3, 0.018), clear);
    return { g, c, tex, screen, halo, base, MW, MH, view: { kind: 'idle', data: null, at: performance.now() }, drawn: '' };
  }

  // 모니터 화면: 대기 / 로딩 / 막대 / 선 / 도넛 / 문서 / 완료 (실제 데이터가 없으면 '데이터 없음', 숫자를 지어내지 않음)
  function drawMonitor(m, u) {
    const g = m.c.getContext('2d'), W = m.c.width, H = m.c.height, v = m.view, t = (performance.now() - v.at) / 1000, accent = u.color;
    const soft = new THREE.Color(u.color), rgba = a => `rgba(${Math.round(soft.r * 255)},${Math.round(soft.g * 255)},${Math.round(soft.b * 255)},${a})`;
    const body = (vv, tt) => drawBody(m, u, vv, tt, g, W, H, accent, rgba);
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, 'rgba(255,255,255,.5)'); bg.addColorStop(1, 'rgba(226,234,255,.34)');
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, W, H, 46); g.fill();
    g.fillStyle = 'rgba(133,133,148,.7)'; [0, 1, 2].forEach(i => { g.beginPath(); g.arc(56 + i * 28, 52, 9, 0, 7); g.fill(); });
    // 손으로 쓸어 내리면: 이전 화면은 위로 밀려 나가고 새 화면이 아래에서 올라온다
    const SW = 0.55, age = t, e = ease(Math.min(1, age / SW));
    const layer = (vv, tt, dy, alpha) => { g.save(); g.beginPath(); g.roundRect(0, 0, W, H, 46); g.clip(); g.globalAlpha = alpha; g.translate(0, dy); body(vv, tt); g.restore(); };
    if (v.prev && age < SW) { layer(v.prev, (performance.now() - v.prev.at) / 1000, -e * H * 0.55, 1 - e); layer(v, t, (1 - e) * H * 0.55, e); }
    else layer(v, t, 0, 1);
    if (m.typing) {   // 타이핑 중: 아래쪽 입력 줄에 글자가 찍히는 표시
      const n = Math.floor((performance.now() / 1000 * 9) % 12), y = 52;
      g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.roundRect(150, y - 16, 300, 32, 16); g.fill();
      g.fillStyle = accent; for (let i = 0; i < n; i++) { g.beginPath(); g.arc(170 + i * 22, y, 5, 0, 7); g.fill(); }
      if ((performance.now() / 500 | 0) % 2) g.fillRect(166 + n * 22, y - 11, 3, 22);
    }
    // 오른쪽 스크롤 막대: 화면을 넘길 때마다 아래로
    if (v.kind !== 'idle') { const th = H * 0.18, ty = 90 + ((v.seq || 0) % 6) / 5 * (H - 200 - th) * (v.prev && age < SW ? e : 1) + (v.prev && age < SW ? ((v.prev.seq || 0) % 6) / 5 * (H - 200 - th) * (1 - e) : 0);
      g.fillStyle = 'rgba(36,36,46,.08)'; g.beginPath(); g.roundRect(W - 22, 90, 8, H - 200, 4); g.fill(); g.fillStyle = rgba(0.55); g.beginPath(); g.roundRect(W - 22, ty, 8, th, 4); g.fill(); }
  }
  function drawBody(m, u, v, t, g, W, H, accent, rgba) {
    const d = v.data || {};
    const title = s => { g.fillStyle = C.mu; g.font = `600 34px ${FONT}`; g.textAlign = 'right'; g.fillText(s, W - 46, 64); g.textAlign = 'left'; };
    const none = () => { g.fillStyle = C.mu; g.font = `600 44px ${FONT}`; g.textAlign = 'center'; g.fillText('데이터 없음', W / 2, H / 2 + 14); g.textAlign = 'left'; };
    const k = ease(Math.min(1, t / 1.1));
    if (v.kind === 'idle') { title('대기 중'); return; }
    if (v.kind === 'load') {
      title('데이터 수집');
      const ga = g.globalAlpha; for (let i = 0; i < 10; i++) { const a = t * 3.5 + i / 10 * Math.PI * 2; g.fillStyle = accent; g.globalAlpha = ga * (0.15 + 0.85 * (i / 10)); g.beginPath(); g.arc(W / 2 + Math.cos(a) * 80, H / 2 + 24 + Math.sin(a) * 80, 15, 0, 7); g.fill(); }
      g.globalAlpha = ga; return;
    }
    if (v.kind === 'bars') {
      title('데이터 분석'); const b = (d.bars || []).filter(x => x[1] > 0).slice(0, 5); if (!b.length) return none();
      const max = Math.max(...b.map(x => x[1]), 1), x0 = 70, y0 = H - 76, bw = (W - 140) / b.length;
      b.forEach(([name, val], i) => {
        const wob = 1 + Math.sin(t * 3 + i) * 0.025 * Math.min(1, t), h = (H - 240) * val / max * k * wob, x = x0 + i * bw + bw * 0.2, w = bw * 0.6;
        const gr = g.createLinearGradient(0, y0 - h, 0, y0); gr.addColorStop(0, accent); gr.addColorStop(1, rgba(0.35));
        g.fillStyle = gr; g.beginPath(); g.roundRect(x, y0 - h, w, Math.max(h, 1), 10); g.fill();
        g.fillStyle = C.tx; g.font = `700 30px ${FONT}`; g.textAlign = 'center'; g.fillText(kn(val), x + w / 2, y0 - h - 14);
        g.fillStyle = C.mu; g.font = `500 24px ${FONT}`; g.fillText(name.length > 6 ? name.slice(0, 5) + '…' : name, x + w / 2, y0 + 38); g.textAlign = 'left';
      });
      return;
    }
    if (v.kind === 'line') {
      title('추이 분석'); const s = (d.series || []).filter(p => p[1] != null); if (s.length < 2) return none();
      const vals = s.map(p => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), x0 = 70, x1 = W - 70, y0 = H - 80, y1 = 150;
      const X = i => x0 + (x1 - x0) * i / (s.length - 1), Y = val => y0 - (y0 - y1) * (val - lo) / ((hi - lo) || 1);
      const n = Math.max(1, Math.ceil((s.length - 1) * k));
      g.beginPath(); g.moveTo(X(0), y0); for (let i = 0; i <= n; i++) g.lineTo(X(i), Y(vals[i])); g.lineTo(X(n), y0); g.closePath();
      const ar = g.createLinearGradient(0, y1, 0, y0); ar.addColorStop(0, rgba(0.28)); ar.addColorStop(1, rgba(0)); g.fillStyle = ar; g.fill();
      g.strokeStyle = accent; g.lineWidth = 9; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i <= n; i++) i ? g.lineTo(X(i), Y(vals[i])) : g.moveTo(X(i), Y(vals[i])); g.stroke();
      g.fillStyle = accent; g.beginPath(); g.arc(X(n), Y(vals[n]), 13, 0, 7); g.fill();
      g.fillStyle = C.tx; g.font = `700 32px ${FONT}`; g.fillText((d.label || '').slice(0, 18), 70, 124);
      g.fillStyle = C.mu; g.font = `500 24px ${FONT}`; g.fillText(s[0][0], x0, H - 34); g.textAlign = 'right'; g.fillText(s[s.length - 1][0], x1, H - 34); g.textAlign = 'left';
      return;
    }
    if (v.kind === 'donut') {
      title('비율 분석'); const p = (d.parts || []).filter(x => x[1] > 0).slice(0, 5); if (!p.length) return none();
      const tot = p.reduce((s, x) => s + x[1], 0), cx = W * 0.3, cy = H / 2 + 26, r = Math.min(W, H) * 0.25;
      let a = -Math.PI / 2; const cols = [accent, rgba(0.75), rgba(0.55), rgba(0.38), rgba(0.22)];
      p.forEach(([, val], i) => { const da = val / tot * Math.PI * 2 * k; g.strokeStyle = cols[i]; g.lineWidth = r * 0.45; g.beginPath(); g.arc(cx, cy, r, a, a + da); g.stroke(); a += val / tot * Math.PI * 2; });
      g.font = `600 28px ${FONT}`;
      p.forEach(([name, val], i) => { const y = 160 + i * 64; g.fillStyle = cols[i]; g.beginPath(); g.roundRect(W * 0.56, y - 24, 26, 26, 7); g.fill(); g.fillStyle = C.tx; g.fillText((name.length > 7 ? name.slice(0, 6) + '…' : name) + ' ' + Math.round(val / tot * 100) + '%', W * 0.56 + 40, y); });
      return;
    }
    if (v.kind === 'doc') {
      title('보고서 작성'); const L = (d.lines || []).slice(0, 5); if (!L.length) return none();
      const chars = Math.floor(t * 40); let used = 0, lastY = 150;
      L.forEach((s, i) => { const show = s.slice(0, Math.max(0, chars - used)); used += s.length; g.fillStyle = i === 0 ? accent : C.tx; g.font = i === 0 ? `700 38px ${FONT}` : `500 32px ${FONT}`; g.fillText(show, 60, 150 + i * 66); if (show) lastY = 150 + i * 66; });
      if ((t * 2) % 1 < 0.5) { g.fillStyle = accent; g.fillRect(60, lastY + 16, 28, 5); }
      return;
    }
    if (v.kind === 'done') {
      title('작업 완료'); const cx = W / 2, cy = H / 2 + 14, r = 94 * (0.6 + 0.4 * k);
      g.fillStyle = accent; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 18; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(cx - 40, cy + 2); g.lineTo(cx - 10, cy + 32); g.lineTo(cx + 44, cy - 30); g.stroke();
    }
  }

  // ---------- PlatformRing: 바닥 평면 위 얇은 원형 라인 (사용자 색, 안은 투명, 두꺼운 원판 없음)
  function PlatformRing(u) {
    const col = new THREE.Color(u.hi || u.color).lerp(new THREE.Color('#ffffff'), 0.12);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.012, 8, 180), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, toneMapped: false }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; ring.renderOrder = 3;
    const halo = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.05, 128), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.01; halo.renderOrder = 3;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: glowTex, color: u.color, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.y = 0.008; pool.renderOrder = 2;
    return { ring, halo, pool };
  }

  // ---------- Workstation: 로봇 + 모니터 + 원형 플랫폼 + 닉네임 표시를 한 그룹으로
  const MON = { x: 1.62, z: 1.05, y: 1.0, ry: -0.42 };   // 로봇 오른쪽 앞, 로봇 쪽으로 살짝 기울임
  const workstations = [];
  function Workstation(u, i) {
    const ws = { u, group: new THREE.Group(), state: 'idle', phase: i * 1.7 + 0.4, speed: 1 + i * 0.07 };   // 로봇마다 타이밍 다르게
    ws.R = Robot(u); if (u.accessory) wear(ws.R, u.accessory);
    ws.group.add(ws.R.root); ws.R.bob.position.y = 1.15;
    if (!mobile) {   // 흐린 바닥 반사: 사용자 색, 거꾸로, 반투명 바닥 아래 (모바일에선 생략)
      ws.G = Robot(u); ws.G.root.scale.y = -1; ws.group.add(ws.G.root);
      [ws.G.M.body, ws.G.M.face].forEach(m => { m.transparent = true; m.opacity = 0.3; m.roughness = 1; m.clearcoat = 0; m.envMapIntensity = 0.3; }); ws.G.M.glow.opacity = 0; ws.G.root.traverse(o => { if (o.isSprite) o.visible = false; });
      if (u.accessory) wear(ws.G, u.accessory);
    }
    ws.mon = HologramMonitor(); ws.mon.g.position.set(MON.x, MON.y, MON.z); ws.mon.g.rotation.y = MON.ry; ws.group.add(ws.mon.g);
    ws.mon.base.position.set(MON.x, 0.02, MON.z - 0.04); ws.mon.base.rotation.y = MON.ry; ws.group.add(ws.mon.base);
    blob(ws.group, 1.1, 0.75, 0.26, MON.x, MON.z - 0.05);
    ws.P = PlatformRing(u); ws.group.add(ws.P.ring, ws.P.halo, ws.P.pool);
    ws.shadow = blob(ws.group, 1.5, 1.2, 0.55);
    ws.badge = document.createElement('div'); ws.badge.className = 'mobadge'; ws.badge.dataset.s = 'idle';
    ws.badge.innerHTML = `<span class="mobst" style="--c:${u.color}">${spin(u.color)}<i></i></span><b>${esc(u.nickname)}</b><span class="mobtx"></span>`;
    $('mobadges').appendChild(ws.badge);
    Object.assign(ws, { mode: 'monitor', typing: 0, workK: 0, swipeAt: -1e9, awake: false, wave: 0, present: 0, sleep: 1, ringPulse: 0, monOn: 0.35, monK: 0.35, look: new THREE.Vector3() });
    // 일하는 자리: 홀로그램 화면 바로 뒤 (얼굴은 화면 위로 보이고, 두 손이 유리 화면에 닿음)
    const n = new THREE.Vector3(Math.sin(MON.ry), 0, Math.cos(MON.ry)), tg = new THREE.Vector3(Math.cos(MON.ry), 0, -Math.sin(MON.ry));
    ws.workPos = new THREE.Vector3(MON.x, 0, MON.z).addScaledVector(n, -0.5).addScaledVector(tg, -0.12);
    ws.zzz = document.createElement('div'); ws.zzz.className = 'mozzz'; ws.zzz.setAttribute('aria-hidden', 'true'); ws.zzz.innerHTML = '<i>z</i><i>z</i><i>Z</i>';
    $('mobadges').appendChild(ws.zzz);
    scene.add(ws.group);
    return ws;
  }
  const setStatus = (ws, s) => {
    ws.state = s; ws.u.status = s;
    ws.badge.dataset.s = s; ws.badge.querySelector('.mobtx').textContent = s === 'idle' || s === 'sleep' ? '' : STATUS[s];
    ws.badge.setAttribute('aria-label', `${ws.u.nickname} ${STATUS[s]}`);
  };

  // ---------- 장면 구성
  Lighting();
  OfficeEnvironment();
  const plants = [Plant(-9, 6, 1.8, '#6fae7c'), Plant(9, 6, 2.0, '#5f9f6e')];
  USERS.forEach((u, i) => workstations.push(Workstation(u, i)));
  let selected = workstations[0];
  const applySelected = () => { inp.placeholder = `${selected.u.nickname}에게 요청하기`; inp.setAttribute('aria-label', `${selected.u.nickname}에게 요청하기`); pane.querySelectorAll('.monick').forEach(e => e.textContent = selected.u.nickname); };
  applySelected(); workstations.forEach(ws => setStatus(ws, 'idle'));

  // ---------- CameraController: 쿼터뷰 (하향 22°, 수평 17°, FOV 32). 사용자 수와 관계없이 고정, 미세 패럴랙스만
  const CAM = { yaw: THREE.MathUtils.degToRad(17), pitch: THREE.MathUtils.degToRad(22), dist: 21, target: new THREE.Vector3(0, 0.4, -0.6) };
  const camPos = (dx = 0, dy = 0) => {
    const yaw = CAM.yaw + dx * 0.012, pitch = CAM.pitch + dy * 0.008;
    return new THREE.Vector3(CAM.target.x + Math.sin(yaw) * Math.cos(pitch) * CAM.dist, CAM.target.y + Math.sin(pitch) * CAM.dist, CAM.target.z + Math.cos(yaw) * Math.cos(pitch) * CAM.dist);
  };
  let scaleR = 0.8;
  function layout() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return false;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.fov = w / h < 0.9 ? 44 : 32;
    camera.position.copy(camPos()); camera.lookAt(CAM.target); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    // 작업 영역: 오른쪽 패널·상단 메뉴·하단 입력창을 뺀 부분
    const pr = panel.getBoundingClientRect(), br = box.getBoundingClientRect(), fr = form.getBoundingClientRect();
    const right = w >= 820 && !panel.classList.contains('folded') ? pr.left - br.left - 16 : w;
    const area = { x: 0, y: 76, w: Math.max(200, right), h: Math.max(200, fr.top - br.top - 76 - 10) };
    const toWorld = (fx, fy, planeY) => {
      const ndc = new THREE.Vector3(((area.x + fx * area.w) / w) * 2 - 1, -((area.y + fy * area.h) / h) * 2 + 1, 0.5).unproject(camera);
      const dir = ndc.sub(camera.position).normalize(), tt = (planeY - camera.position.y) / dir.y;
      return camera.position.clone().addScaledVector(dir, tt);
    };
    // 로봇 본체 높이 ≈ 화면 높이의 14% (사용자 수와 무관, 자동 확대 없음)
    const frac = w / h < 0.9 ? 0.13 : 0.16, center = 1.15 + 0.17;
    for (let k = 0; k < 2; k++) {
      const p = toWorld(...SLOTS.front_left, center * scaleR), d = camera.position.distanceTo(p);
      scaleR = frac * 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 1.72;
    }
    workstations.forEach(ws => {
      const p = toWorld(...(SLOTS[ws.u.position] || SLOTS.front_left), center * scaleR);
      ws.group.position.set(p.x, 0, p.z); ws.group.scale.setScalar(scaleR);
      ws.group.rotation.y = Math.atan2(camera.position.x - p.x, camera.position.z - p.z) - 0.05;   // 작업대 정면이 카메라 쪽
    });
    // 식물은 화면 좌우 아래 가장자리에 걸치게 (작업 영역 밖)
    const tall = w / h < 0.9, pl = toWorld(tall ? -0.32 : -0.04, 1.0, 0), prr = toWorld(tall ? 1.32 : (w + 20) / area.w, 1.0, 0);
    plants[0].position.set(pl.x, 0, pl.z); plants[1].position.set(prr.x, 0, prr.z);
    plants[0].scale.setScalar(tall ? 1.1 : 1.8); plants[1].scale.setScalar(tall ? 1.2 : 2.0);
    return true;
  }
  new ResizeObserver(() => layout()).observe(box);

  // ---------- 데이터·작업 흐름 (비용 0)
  let DATA = null;
  const loadData = async () => {
    if (DATA) return DATA;
    try { const r = await fetch('steam_games.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; DATA = await r.json(); } catch { DATA = null; }
    return DATA;
  };
  function plan(q, D) {
    const games = (D.games || []).filter(g => g.status !== 'dropped'), groups = [...(D.groups || [])];
    const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ''), nq = norm(q);
    const top = (arr, k = 5) => [...arr].sort((a, b) => (b.ccu_now || 0) - (a.ccu_now || 0)).slice(0, k);
    const evToday = (D.events || []).filter(e => e.date === D.today);
    const hit = games.filter(g => [g.name, g.name_en].some(n => n && norm(n).length >= 3 && (nq.includes(norm(n)) || (nq.length >= 3 && norm(n).includes(nq))))).sort((a, b) => (b.ccu_now || 0) - (a.ccu_now || 0))[0];
    const share = arr => arr.map(g => [g.name, g.ccu_now || 0]);
    if (hit) {
      const grp = games.filter(g => g.group === hit.group), rank = top(grp, 999).indexOf(hit) + 1;
      return { title: hit.name + ' 분석', steps: ['데이터 불러오기', '동접 비교', '동접 추이', '장르 안 비율', '요약 정리'],
        bars: top(grp).map(g => [g.name, g.ccu_now || 0]), series: hit.series || [], label: hit.name, parts: share(top(grp)),
        lines: [hit.name, `지금 동접 ${kn(hit.ccu_now)}명 · 7일 평균 ${kn(hit.avg7)}명`, `리뷰 긍정 ${hit.reviews?.pos ?? '–'}%`, `${hit.group} ${grp.length}개 중 ${rank}위`],
        summary: [`지금 동접 <b>${kn(hit.ccu_now)}</b>명, 7일 평균 ${kn(hit.avg7)}명`, `리뷰 긍정률 <b>${hit.reviews?.pos ?? '–'}%</b>`, `${esc(hit.group)} ${grp.length}개 중 동접 <b>${rank}위</b>`],
        open: { tab: 'list', sel: hit.appid } };
    }
    if (/한국|국내|kr/i.test(q)) {
      const kr = games.filter(g => (g.tiers || []).includes('kr')), t = top(kr), byG = Object.entries(kr.reduce((m, g) => (m[g.group] = (m[g.group] || 0) + (g.ccu_now || 0), m), {})).sort((a, b) => b[1] - a[1]);
      return { title: '한국 회사 게임 현황', steps: ['데이터 불러오기', '동접 순위', '1위 게임 추이', '장르별 비율', '요약 정리'],
        bars: t.map(g => [g.name, g.ccu_now || 0]), series: t[0]?.series || [], label: t[0]?.name, parts: byG.slice(0, 5),
        lines: ['한국 회사 게임', `추적 중 ${kr.length}개`, `동접 1위 ${t[0]?.name || '–'} (${kn(t[0]?.ccu_now)}명)`, `신작 ${kr.filter(g => g.kr_new).length}개 · 출시 예정 ${kr.filter(g => g.soon).length}개`],
        summary: [`한국 회사 게임 <b>${kr.length}</b>개 추적 중`, `동접 1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`, `신작 ${kr.filter(g => g.kr_new).length}개 · 출시 예정 ${kr.filter(g => g.soon).length}개`],
        open: { tab: 'list', f: 'kr' } };
    }
    if (/장르|genre/i.test(q)) {
      const G = groups.sort((a, b) => (b.ccu_total || 0) - (a.ccu_total || 0)), best = [...G].sort((a, b) => (b.pos_median || 0) - (a.pos_median || 0))[0];
      const g1 = top(games.filter(g => g.group === G[0]?.group), 1)[0];
      return { title: '장르 비교', steps: ['데이터 불러오기', '장르별 동접', '1위 장르 대표작 추이', '장르 비율', '요약 정리'],
        bars: G.slice(0, 5).map(g => [g.group, g.ccu_total || 0]), series: g1?.series || [], label: g1?.name, parts: G.slice(0, 5).map(g => [g.group, g.ccu_total || 0]),
        lines: ['장르 비교', ...G.slice(0, 3).map(g => `${g.group}: ${g.games}개 · 긍정 ${g.pos_median ?? '–'}%`)],
        summary: [`동접이 가장 큰 장르 <b>${esc(G[0]?.group || '–')}</b>`, `리뷰 긍정 중앙값 1위 <b>${esc(best?.group || '–')}</b>`, `장르 묶음 ${G.length}개 비교`],
        open: { tab: 'genre' } };
    }
    if (/신작|새로|new/i.test(q)) {
      const nw = games.filter(g => (g.tiers || []).includes('new')), t = top(nw);
      return { title: '인기 신작', steps: ['데이터 불러오기', '신작 동접', '1위 신작 추이', '신작 비율', '요약 정리'],
        bars: t.map(g => [g.name, g.ccu_now || 0]), series: t[0]?.series || [], label: t[0]?.name, parts: share(t),
        lines: ['인기 신작', `추적 중 ${nw.length}개`, ...t.slice(0, 3).map(g => `${g.name} · ${kn(g.ccu_now)}명`)],
        summary: [`인기 신작 <b>${nw.length}</b>개 추적 중`, `1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`], open: { tab: 'list', f: 'new' } };
    }
    if (/순위|변동|진입|이탈|바뀐/i.test(q)) {
      const by = Object.entries(evToday.reduce((m, e) => (m[e.event] = (m[e.event] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]);
      return { title: '오늘 순위 변동', steps: ['데이터 불러오기', '변동 종류별 건수', '추이 (기록 없음)', '변동 비율', '요약 정리'],
        bars: by.slice(0, 5), series: [], parts: by.slice(0, 5),
        lines: ['오늘 변동', `변동 ${evToday.length}건`, ...evToday.slice(0, 3).map(e => `${e.event} · ${e.name}`)],
        summary: [`오늘 변동 <b>${evToday.length}</b>건`, ...by.slice(0, 2).map(([k, v]) => `${esc(k)} ${v}건`)], open: { tab: 'rank' } };
    }
    const t = top(games), G = groups.sort((a, b) => (b.ccu_total || 0) - (a.ccu_total || 0));
    return { title: '오늘 Steam 동향', steps: ['데이터 불러오기', '동접 상위 정리', '1위 게임 추이', '장르 흐름 보기', '요약 정리'],
      bars: t.map(g => [g.name, g.ccu_now || 0]), series: t[0]?.series || [], label: t[0]?.name, parts: G.slice(0, 5).map(g => [g.group, g.ccu_total || 0]),
      lines: ['오늘 Steam 동향', `추적 중 ${games.length}개`, `동접 1위 ${t[0]?.name || '–'} (${kn(t[0]?.ccu_now)}명)`, `오늘 변동 ${evToday.length}건`],
      summary: [`추적 중 <b>${games.length}</b>개 게임`, `동접 1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`, `오늘 순위 변동 ${evToday.length}건`], open: { tab: 'list' } };
  }

  // ---------- TaskGraph · Summary (선택한 로봇의 작업과 연동)
  const taskEl = $('motask'), sumEl = $('mosum'), btnD = $('modetail'), btnA = $('moapprove');
  const ico = s => s === 'done' ? `<i class="ok">${svg('check', 13)}</i>` : s === 'run' ? '<i class="run"></i>' : '<i></i>';
  const drawTask = ws => {
    const j = ws.job; if (!j || ws !== selected) return;
    const done = j.st.filter(s => s === 'done').length, p = Math.round(done / j.st.length * 100);
    taskEl.innerHTML = `<div class="moth"><span class="moico sm" style="color:${ws.u.color}">${svg('trend', 18)}</span><b>${esc(j.title)}</b><span class="mopct" style="color:${ws.u.color}">${p}%</span></div><div class="mobar"><i style="width:${p}%;background:${ws.u.color}"></i></div>
      <ol class="mosteps" style="--c:${ws.u.color}">${j.steps.map((s, i) => `<li class="${j.st[i]}">${ico(j.st[i])}<span>${esc(s)}</span></li>`).join('')}</ol>`;
  };
  const sleepMs = ms => new Promise(r => setTimeout(r, reduce ? ms * 0.4 : ms));
  const show = (ws, kind, data) => {
    const prev = ws.mon.view; prev.prev = null;
    ws.mon.view = { kind, data, at: performance.now(), prev, seq: (prev.seq || 0) + 1 };
    if (ws.typing) ws.swipeAt = performance.now();   // 화면을 넘길 때 한 손으로 쓸어 내림
  };
  async function run(ws, q) {
    if (ws.busy) return; ws.busy = true; ws.awake = true;
    const D = await loadData();
    if (!D) {   // 데이터가 없으면 숫자를 만들지 않고 '확인 필요'
      setStatus(ws, 'check'); ws.mode = 'user'; sumEl.innerHTML = '<p class="moempty">데이터를 불러오지 못했어요. 잠시 뒤 다시 요청해 주세요.</p>';
      await sleepMs(2500); ws.busy = false; setStatus(ws, 'idle'); doze(ws, 1500); return;
    }
    const P = plan(q, D);
    ws.job = { ...P, st: P.steps.map(() => 'wait') }; drawTask(ws);
    sumEl.innerHTML = `<p class="moload">${spin(ws.u.color)}분석하고 있어요…</p>`; btnD.disabled = btnA.disabled = true; btnA.textContent = '승인';
    const step = async (i, kind, data, ms) => { ws.job.st[i] = 'run'; drawTask(ws); if (kind) show(ws, kind, data); await sleepMs(ms); ws.job.st[i] = 'done'; drawTask(ws); };
    setStatus(ws, 'analyze'); ws.mode = 'user'; await sleepMs(800);          // 깨어나 요청을 들으며 사용자를 봄
    ws.mode = 'monitor'; ws.monOn = 1; ws.typing = 1; ws.mon.typing = true;   // 모니터 뒤로 가서 두 손으로 타이핑
    await sleepMs(900);
    await step(0, 'load', null, 1500);
    await step(1, 'bars', { bars: P.bars }, 2100);                           // 단계마다 화면을 손으로 쓸어 내려 넘김
    await step(2, 'line', { series: P.series, label: P.label }, 2100);
    await step(3, 'donut', { parts: P.parts }, 2100);
    setStatus(ws, 'work');                                                    // 보고서 작성
    await step(4, 'doc', { lines: P.lines }, 2600);
    show(ws, 'done', null); ws.mon.typing = false; await sleepMs(500);
    ws.typing = 0; await sleepMs(900);                                         // 제자리로 돌아와서
    setStatus(ws, 'done'); ws.mode = 'user'; ws.present = 1; ws.ringPulse = 1; // 완료: 사용자 쪽으로, 손을 들어 결과 소개, 링 은은하게
    sumEl.innerHTML = `<ul class="mosumul">${P.summary.map(s => `<li>${s}</li>`).join('')}</ul><p class="mosrc">출처: steam_games.json (${esc(D.built || D.today || '')})</p>`;
    sumEl.classList.remove('in'); void sumEl.offsetWidth; sumEl.classList.add('in'); btnD.disabled = btnA.disabled = false; ws.lastJob = P;
    await sleepMs(2800); ws.present = 0;
    await sleepMs(2200); ws.monOn = 0.35; show(ws, 'idle', null); ws.busy = false; setStatus(ws, 'idle'); doze(ws, 600);   // 다시 잠들기
  }
  btnD.addEventListener('click', () => { const o = selected.lastJob?.open; if (o) window.dispatchEvent(new CustomEvent('me:open', { detail: o })); });
  btnA.addEventListener('click', () => { btnA.textContent = '승인됨'; btnA.disabled = true; });
  form.addEventListener('submit', e => { e.preventDefault(); const q = inp.value.trim() || '오늘 Steam 동향'; inp.value = ''; run(selected, q); });
  const fold = $('mofold');
  const setFold = f => { panel.classList.toggle('folded', f); fold.setAttribute('aria-expanded', String(!f)); fold.setAttribute('aria-label', f ? '작업 패널 펼치기' : '작업 패널 접기'); setTimeout(layout, 420); };
  fold.addEventListener('click', () => setFold(!panel.classList.contains('folded')));
  if (mobile) setFold(true);

  // ---------- 입력: 마우스 → 시선·패럴랙스, 로봇 클릭 → 선택, 오래 안 쓰면 졸기
  const mouse = new THREE.Vector2(0, 0), par = { x: 0, y: 0 }; let lastInput = performance.now(), hovering = false;
  let dozeT = 0;
  const doze = (ws, ms) => { clearTimeout(dozeT); dozeT = setTimeout(() => { if (!ws.busy && document.activeElement !== inp) { ws.awake = false; ws.mode = 'monitor'; } }, ms); };
  const wake = () => { lastInput = performance.now(); const ws = selected; clearTimeout(dozeT); if (!ws.busy) { ws.awake = true; ws.mode = 'user'; } };
  box.addEventListener('pointermove', e => { const r = box.getBoundingClientRect(); mouse.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)); hovering = true; });
  box.addEventListener('pointerleave', () => { mouse.set(0, 0); hovering = false; });
  inp.addEventListener('focus', wake); inp.addEventListener('input', wake);
  inp.addEventListener('blur', () => { if (!selected.busy) doze(selected, 3500); });
  const ray = new THREE.Raycaster();
  cv.addEventListener('click', e => {
    const r = box.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1)), camera);
    const hit = workstations.find(ws => ray.intersectObject(ws.R.root, true).length);
    if (hit && hit !== selected) { selected = hit; applySelected(); drawTask(hit); }
  });

  // ---------- 애니메이션
  let last = performance.now(), T = 0, raf = 0;
  const tmp = new THREE.Vector3(), headW = new THREE.Vector3(), dirV = new THREE.Vector3(), rootW = new THREE.Vector3();
  const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt;
    par.x = damp(par.x, mouse.x, 2, dt); par.y = damp(par.y, mouse.y, 2, dt);
    camera.position.copy(camPos(par.x, par.y)); camera.lookAt(CAM.target);
    workstations.forEach(ws => {
      const R = ws.R, t = T * ws.speed + ws.phase;
      // 상태: 일 안 할 때는 잠 (입력창을 누르면 깸), 일할 때는 화면 뒤로 가서 타이핑
      const sleeping = !ws.busy && !ws.awake;
      if (sleeping && ws.state !== 'sleep') setStatus(ws, 'sleep'); else if (!sleeping && ws.state === 'sleep') setStatus(ws, 'idle');
      ws.sleep = damp(ws.sleep, sleeping ? 1 : 0, sleeping ? 1.1 : 3.5, dt);
      ws.workK = damp(ws.workK, ws.typing ? 1 : 0, 2.2, dt);
      const wk = ease(Math.min(1, Math.max(0, ws.workK)));
      R.root.position.set(ws.workPos.x * wk, 0, ws.workPos.z * wk);                                   // 제자리 ↔ 화면 뒤 작업 자리
      const breathe = ws.sleep > 0.5 ? Math.sin(t * 0.7) * 0.03 : Math.sin(t * 1.25) * (reduce ? 0.02 : 0.06);
      R.bob.position.y = 1.15 + wk * 0.56 - ws.sleep * 0.1 + breathe;                                // 잠잘 땐 낮게·천천히 숨쉬듯
      R.bob.rotation.z = Math.sin(t * 0.8) * 0.03 * (1 - wk * 0.6);
      R.head.getWorldPosition(headW); ws.mon.g.getWorldPosition(tmp); R.root.getWorldPosition(rootW);
      if (wk > 0.5) { ws.look.copy(tmp); ws.look.y += 0.1 * ws.group.scale.x; }                       // 손이 닿는 화면을 봄
      else if (hovering && ws.awake && !ws.busy && ws.mode !== 'user') { dirV.set(mouse.x, mouse.y, 0.5).unproject(camera).sub(camera.position).normalize(); ws.look.copy(camera.position).addScaledVector(dirV, camera.position.distanceTo(headW)); }
      else ws.look.copy(camera.position);
      const inv = ws.group.rotation.y, toUser = yawTo(rootW, camera.position) - inv;
      const idleT = ws.mode === 'user' ? toUser : toUser * 0.45;
      R.body.rotation.y = damp(R.body.rotation.y, idleT * (1 - wk) + MON.ry * wk, 2.6, dt);             // 일할 땐 화면과 같은 방향 (얼굴은 카메라 쪽)
      const hy = THREE.MathUtils.clamp(yawTo(headW, ws.look) - inv - R.body.rotation.y, -0.4, 0.4);
      const hp = THREE.MathUtils.clamp(-Math.atan2(ws.look.y - headW.y, Math.hypot(ws.look.x - headW.x, ws.look.z - headW.z)), -0.18, wk > 0.5 ? 0.26 : 0.22);
      R.head.rotation.y = damp(R.head.rotation.y, hy * (1 - ws.sleep), 4.5, dt);
      R.head.rotation.x = damp(R.head.rotation.x, hp * (1 - ws.sleep) + ws.sleep * 0.34 + wk * Math.sin(t * 6) * 0.02, 4, dt);   // 잠: 고개 숙임
      R.head.rotation.z = damp(R.head.rotation.z, ws.sleep * 0.13 + Math.sin(t * 0.7) * 0.03 * ws.sleep, 2.5, dt);              // 잠: 고개 갸웃
      R.lean.rotation.x = damp(R.lean.rotation.x, ws.sleep * 0.08 + wk * 0.06 + (hovering && ws.awake && !ws.busy ? 0.05 : 0), 2, dt);
      const swipeP = (now - ws.swipeAt) / 700;   // 0~1 동안 한 손으로 화면을 쓸어 내림
      [R.armL, R.armR].forEach((a, i) => {
        const s = a.userData.s; let rz = s * (0.38 + Math.sin(t * 1.25 + i) * 0.04), rx = 0, hx = 0;
        if (ws.sleep > 0.5) { rz = s * 0.15; rx = 0.14; }                                               // 잠: 팔을 내려놓음
        if (wk > 0.3) {   // 타이핑: 두 손을 유리 화면에 대고 번갈아 톡톡, 손 위치도 조금씩 옮김
          const tap = Math.pow(Math.max(0, Math.sin(t * 13 + i * 2.1)), 4);
          rx = -1.05 + tap * 0.15 + Math.sin(t * 1.7 + i * 1.3) * 0.06; rz = s * (0.05 + Math.sin(t * 2.3 + i) * 0.07); hx = 0.55 - tap * 0.3;
          if (s < 0 && swipeP >= 0 && swipeP < 1) { rx = -1.4 + ease(swipeP) * 0.7; rz = s * 0.02; hx = 0.2; }
        }
        if (ws.wave && s < 0) { rz = -2.4 + Math.sin(t * 9) * 0.32; rx = -0.15; }
        if (ws.present && s < 0) { rz = -1.15; rx = -0.75; hx = -0.6; }                                // 손바닥 펴서 결과 소개
        const k2 = wk > 0.3 ? 14 : 6;
        a.rotation.z = damp(a.rotation.z, rz, k2, dt); a.rotation.x = damp(a.rotation.x, rx, k2, dt);
        a.userData.hand.rotation.x = damp(a.userData.hand.rotation.x, hx, k2, dt);
      });
      // 눈: 잠잘 땐 감은 눈(︶), 타이핑 중엔 집중, 완료 땐 웃는 눈 크게
      const blink = ((t * 0.9) % 4.3) > 4.18 ? 0.15 : 1;
      R.eyes.forEach(e => {
        e.rotation.z = damp(e.rotation.z, ws.sleep > 0.55 ? Math.PI : 0, 7, dt);
        e.scale.y = damp(e.scale.y, ws.sleep > 0.55 ? 0.5 : ws.state === 'done' ? 1.25 : wk > 0.5 ? 0.85 * blink : blink, 10, dt);
        e.scale.x = damp(e.scale.x, ws.state === 'done' ? 1.12 : 1, 6, dt);
      });
      R.M.glow.opacity = damp(R.M.glow.opacity, ws.sleep > 0.5 ? 0.06 : ws.busy ? 0.4 : 0.28, 3, dt);
      if (ws.G) {   // 반사 로봇: 같은 자리·자세
        ws.G.root.position.x = R.root.position.x; ws.G.root.position.z = R.root.position.z;
        ['bob', 'lean', 'body', 'head', 'armL', 'armR'].forEach(k => { ws.G[k].position.copy(R[k].position); ws.G[k].rotation.copy(R[k].rotation); });
        ws.G.eyes.forEach((e, i) => { e.scale.copy(R.eyes[i].scale); e.rotation.copy(R.eyes[i].rotation); }); ws.G.handL.rotation.copy(R.handL.rotation); ws.G.handR.rotation.copy(R.handR.rotation);
      }
      const hgt = R.bob.position.y - 1.15; ws.shadow.position.x = R.root.position.x; ws.shadow.position.z = R.root.position.z;
      ws.shadow.material.opacity = THREE.MathUtils.clamp(0.5 - hgt * 1.2, 0.18, 0.6); ws.shadow.scale.setScalar(1 + Math.max(0, hgt) * 0.7);   // 부유 높이 ↔ 그림자
      ws.ringPulse = damp(ws.ringPulse, 0, 0.7, dt);
      ws.P.ring.material.opacity = 0.8 + Math.sin(t * 1.8) * 0.08 + ws.ringPulse * 0.2;
      ws.P.halo.material.opacity = 0.12 + ws.ringPulse * 0.45; ws.P.pool.material.opacity = 0.08 + ws.ringPulse * 0.18;
      ws.monK = damp(ws.monK, ws.monOn, 3, dt);
      ws.mon.screen.material.opacity = 0.5 + ws.monK * 0.5; ws.mon.halo.material.opacity = 0.12 + ws.monK * 0.2;
      const mv = ws.mon.view, age = (now - mv.at) / 1000;
      if (ws.mon.drawn !== mv.kind || age < 0.7 || ws.mon.typing || (mv.kind !== 'idle' && (age < 2.4 || ['load', 'bars', 'doc'].includes(mv.kind)))) { drawMonitor(ws.mon, ws.u); ws.mon.tex.needsUpdate = true; ws.mon.drawn = mv.kind; }
    });
    renderer.render(scene, camera);
    // NicknameBadge: 헤드밴드 위, 항상 정면, 일정한 글자 크기
    const r = box.getBoundingClientRect();
    workstations.forEach(ws => {
      tmp.set(0, ws.u.accessory ? 1.08 : 0.78, 0); ws.R.head.localToWorld(tmp); tmp.project(camera);
      ws.badge.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * r.width}px, ${(-tmp.y * 0.5 + 0.5) * r.height}px) translate(-50%, -100%)`;
      ws.badge.classList.toggle('sel', ws === selected && workstations.length > 1);
      tmp.set(0.62, 0.62, 0); ws.R.head.localToWorld(tmp); tmp.project(camera);
      ws.zzz.style.transform = `translate(${(tmp.x * 0.5 + 0.5) * r.width}px, ${(-tmp.y * 0.5 + 0.5) * r.height}px)`;
      ws.zzz.style.opacity = Math.max(0, Math.min(1, ws.sleep * 1.6 - 0.6)).toFixed(2);
    });
  }

  // 보이는 동안만 그린다 (브라우저 비활성·다른 탭이면 멈춤)
  const visible = () => !view.hidden && !pane.hidden && document.visibilityState === 'visible';
  const sync = () => {
    if (visible()) { if (!raf) { layout(); last = performance.now(); raf = requestAnimationFrame(frame); } }
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  window.addEventListener('me:tab', sync);
  window.addEventListener('hashchange', () => setTimeout(sync, 60));
  document.addEventListener('visibilitychange', sync);
  setTimeout(sync, 80);
  window.__meOffice = { run: q => run(selected, q), users: USERS, wear: name => wear(selected.R, name), show: (k, d) => { selected.monOn = 1; show(selected, k, d); } };   // 확인용 (헤드셋 착용·해제 포함)
}

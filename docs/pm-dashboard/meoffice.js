/* 개인 화면(#me) 오피스 탭: 밝은 3D AI 작업 공간.
   - 사용자마다 고유 색 로봇 1개 + 독립 작업 공간 (지금은 '루다' 1명, 파란색). 개인정보(실명 등)는 넣지 않는다.
   - 채팅 입력은 비용 0: 외부 AI를 부르지 않고 저장소의 steam_games.json 으로 정해진 분석을 돌린다.
   - three.js 는 저장소 vendor 폴더 것을 쓴다. */
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';

// ---------- 사용자(로봇) 설정: 이름·색·위치·상태를 변수로 관리. 사용자를 늘리면 공간이 자동 배치된다.
const USERS = [
  { id: 'luda', name: '루다', color: '#398BFF', glow: '#80DFFF', status: 'idle' },
];
const STATUS = { idle: '대기 중', analyze: '분석 중', work: '작업 중', done: '완료' };
const C = { bg: '#F2F0F5', space: '#DEDFED', main: '#398BFF', sub: '#80DFFF', tx: '#24242E', mu: '#858594' };

const view = document.getElementById('view-me');
const pane = view && view.querySelector('[data-p="office"]');
if (pane) init();

function init() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // ease-in-out
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kn = v => v == null ? '–' : v >= 1e4 ? (v / 1e4).toFixed(v >= 1e5 ? 0 : 1) + '만' : Math.round(v).toLocaleString('ko-KR');

  // ---------- 화면 뼈대 (3D 캔버스 + 떠 있는 UI)
  const I = {  // Lucide 스타일 선 아이콘 (직접 그린 단순 경로)
    mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M19 11a7 7 0 0 1-14 0"/><path d="M12 18v3"/>',
    clip: '<path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>',
    send: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  };
  const svg = (k, s = 20) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  pane.innerHTML = `
   <div class="mo">
    <canvas class="mocv" aria-label="밝은 3D 사무 공간에서 파란색 AI 로봇 루다가 떠 있는 장면"></canvas>
    <div class="moblur" aria-hidden="true"></div>
    <div class="motag" id="motag"><i></i><b>${esc(USERS[0].name)}</b><span id="motags">${STATUS.idle}</span></div>
    <aside class="mopanel" id="mopanel" aria-label="작업 패널">
     <button class="mofold" id="mofold" type="button" aria-expanded="true" aria-label="작업 패널 접기">${svg('chev', 18)}</button>
     <section class="mosec">
      <h3>Task Graph</h3>
      <div class="motask" id="motask"><p class="moempty">아래 입력창에 요청을 적으면 루다가 작업을 시작해요.</p></div>
     </section>
     <section class="mosec mosum">
      <h3>Summary</h3>
      <div id="mosum"><p class="moempty">작업 결과가 여기에 정리돼요.</p></div>
      <div class="mobtns"><button type="button" id="modetail" disabled>상세 확인</button><button type="button" class="pri" id="moapprove" disabled>승인</button></div>
     </section>
    </aside>
    <form class="mochat" id="mochat" autocomplete="off">
     <button type="button" class="moic" title="음성 입력 (준비 중)" aria-label="음성 입력 (준비 중)" disabled>${svg('mic')}</button>
     <input id="moin" type="text" maxlength="120" placeholder="루다에게 요청하기 · 예: 오늘 Steam 동향, 한국 게임, 장르 비교" aria-label="루다에게 요청하기">
     <button type="button" class="moic" title="파일 첨부 (준비 중)" aria-label="파일 첨부 (준비 중)" disabled>${svg('clip')}</button>
     <button type="submit" class="mosend" aria-label="보내기">${svg('send')}</button>
    </form>
   </div>`;
  const $ = id => document.getElementById(id);
  const cv = pane.querySelector('.mocv'), box = pane.querySelector('.mo'), tagEl = $('motag'), tagS = $('motags');

  // ---------- 렌더러·장면
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    pane.querySelector('.mo').classList.add('nogl');
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setClearColor(C.bg);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.bg);
  scene.fog = new THREE.Fog(C.bg, 20, 38);   // 먼 곳은 배경색으로 녹아 들어 연속된 공간처럼
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);

  // 부드러운 반사용 환경맵: 밝은 방 + 천장·창 쪽 넓은 빛 판 (RoomEnvironment 와 같은 생각을 작게)
  {
    const env = new THREE.Scene();
    const room = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 20), new THREE.MeshBasicMaterial({ color: '#e9e7f1', side: THREE.BackSide }));
    env.add(room);
    const panel = (w, h, x, y, z, ry, rx, c, k) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.set(rx, ry, 0); env.add(m);
    };
    panel(12, 8, 0, 4.9, 0, 0, Math.PI / 2, '#ffffff', 2.4);     // 천장 간접조명
    panel(8, 5, -9.9, 1.5, 0, Math.PI / 2, 0, '#fff8f0', 2.0);   // 왼쪽 창 (자연광)
    panel(5, 3, 9.9, 1.5, -3, -Math.PI / 2, 0, '#dfeaff', 1.2);  // 오른쪽 푸른 반사
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.04).texture;
    pm.dispose();
  }

  // 조명: 은은한 전체광 + 왼쪽 위 자연광 + 뒤쪽 블루/시안 테두리광
  scene.add(new THREE.HemisphereLight('#ffffff', '#cfcde0', 0.75));
  const key = new THREE.DirectionalLight('#fffaf3', 2.3); key.position.set(-5, 9, 6); scene.add(key);
  const rimA = new THREE.DirectionalLight('#8fdcff', 2.0); rimA.position.set(4, 3, -6); scene.add(rimA);
  const rimB = new THREE.DirectionalLight('#6aa8ff', 0.9); rimB.position.set(-6, 2, -4); scene.add(rimB);
  const fill = new THREE.DirectionalLight('#eef2ff', 0.45); fill.position.set(6, 2, 8); scene.add(fill);

  // 부드러운 원형 그라디언트 텍스처 (접촉 그림자·바닥 반사광·발광용)
  const radial = (stops) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const shadowTex = radial([[0, 'rgba(40,38,70,.55)'], [.45, 'rgba(40,38,70,.22)'], [1, 'rgba(40,38,70,0)']]);
  const glowTex = radial([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]);
  const blob = (w, d, op, x, z, y = 0.004) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: op, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 2; scene.add(m); return m;
  };

  // ---------- 공간: 벽과 바닥이 이어지는 곡면 (단면을 돌려 만든 큰 무대) + 은은한 유광 바닥
  const SPACE = new THREE.Color(C.space).lerp(new THREE.Color(C.bg), 0.35);
  {
    // 단면: 바닥(앞) → 부드러운 곡선 → 뒷벽. x 방향으로 길게 밀어 만든다.
    const sh = new THREE.Shape();
    const R = 3.2, back = -5.2, top = 9;
    sh.moveTo(9, -0.02); sh.lineTo(back + R, -0.02);
    sh.absarc(back + R, R - 0.02, R, -Math.PI / 2, -Math.PI, true);
    sh.lineTo(back, top); sh.lineTo(back - 0.2, top); sh.lineTo(back - 0.2, -0.3); sh.lineTo(9, -0.3); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 30, bevelEnabled: false, curveSegments: 48 });
    g.translate(0, 0, -15); g.rotateY(-Math.PI / 2);   // 단면의 x(앞뒤)를 z 로
    const wall = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: SPACE, roughness: 0.9, metalness: 0 }));
    wall.position.y = -0.0005; scene.add(wall);
  }
  // 유광 바닥: 반투명 판 아래에 로봇을 거꾸로 한 번 더 그려 은은한 반사를 만든다
  const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 96), new THREE.MeshPhysicalMaterial({
    color: SPACE, roughness: 0.32, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.18, envMapIntensity: 0.9,
    transparent: true, opacity: 0.86, depthWrite: true,
  }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, -0.6); floor.renderOrder = 1; scene.add(floor);

  // ---------- 주변 소품: 작은 식물과 미니멀 가구 (모두 부드러운 무광)
  const matte = (c, r = 0.75) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });
  const lathe = (pts, seg = 48) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const plant = (x, z, s, leafCol) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s);
    const pot = new THREE.Mesh(lathe([[0, 0], [0.34, 0], [0.4, 0.06], [0.42, 0.55], [0.38, 0.6], [0, 0.6]]), matte('#f7f6fa', 0.6));
    g.add(pot);
    const soil = new THREE.Mesh(new THREE.CircleGeometry(0.37, 32), matte('#b9b2a8', 1)); soil.rotation.x = -Math.PI / 2; soil.position.y = 0.58; g.add(soil);
    const leafG = new THREE.SphereGeometry(0.5, 24, 16); leafG.scale(0.22, 1, 0.07);
    const lm = matte(leafCol, 0.6);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + (i % 2) * 0.3, tilt = 0.35 + (i % 3) * 0.14, len = 0.8 + (i % 4) * 0.16;
      const p = new THREE.Group(); p.position.y = 0.58; p.rotation.y = a;
      const l = new THREE.Mesh(leafG, lm); l.scale.setScalar(len); l.position.set(0, 0.5 * len * Math.cos(tilt), 0.5 * len * Math.sin(tilt)); l.rotation.x = tilt;
      p.add(l); g.add(p);
    }
    scene.add(g); blob(1.3 * s, 1.3 * s, 0.55, x, z);
    return g;
  };
  plant(-5.6, -3.4, 1.15, '#9cc3a6');
  plant(4.9, -3.9, 0.95, '#a9cdb2');
  plant(-3.6, -4.1, 0.6, '#b4d3bb');
  {  // 낮은 원형 사이드 테이블 + 책·컵
    const t = new THREE.Group(); t.position.set(3.2, 0, -2.4);
    const top = new THREE.Mesh(lathe([[0, 0.5], [0.62, 0.5], [0.66, 0.53], [0.66, 0.57], [0.62, 0.6], [0, 0.6]]), matte('#ffffff', 0.45)); t.add(top);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.5, 24), matte('#efeef4', 0.5)); leg.position.y = 0.25; t.add(leg);
    const base = new THREE.Mesh(lathe([[0, 0], [0.36, 0], [0.38, 0.02], [0.34, 0.04], [0, 0.04]]), matte('#efeef4', 0.5)); t.add(base);
    const book = new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.06, 0.36, 2, 0.015), matte('#c9d6ff', 0.7)); book.position.set(-0.08, 0.63, 0.02); book.rotation.y = 0.3; t.add(book);
    const cup = new THREE.Mesh(lathe([[0, 0], [0.08, 0], [0.095, 0.16], [0.085, 0.16], [0.07, 0.01], [0, 0.01]]), matte('#ffffff', 0.35)); cup.position.set(0.25, 0.6, -0.12); t.add(cup);
    scene.add(t); blob(1.7, 1.7, 0.5, 3.2, -2.4);
  }
  {  // 뒷벽 앞 낮은 벤치 + 작은 조약돌
    const b = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.42, 0.7, 4, 0.18), matte('#f4f3f8', 0.6)); b.position.set(-1.6, 0.21, -4.2); scene.add(b); blob(3.4, 1.4, 0.45, -1.6, -4.2);
    [[-2.4, 0.18], [-2.05, 0.12], [-1.0, 0.15]].forEach(([x, r], i) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), matte(i === 1 ? '#d6dcf5' : '#ffffff', 0.5)); s.scale.y = 0.7; s.position.set(x, 0.42 + r * 0.6, -4.15); scene.add(s);
    });
  }

  const rrect = (s, w, h, r) => { s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2); return s; };
  // ---------- 로봇 (모델링 프롬프트: 무광 화이트 장난감 질감, 다리 없음, 넓은 둥근 머리 + 귀 캡, 어두운 코발트 유리 화면 + 시안 테두리, ∩ 눈, 달걀형 몸통, 떨어진 물방울 팔)
  function makeRobot(u, ghost) {
    const col = new THREE.Color(u.color), glow = new THREE.Color(u.glow);
    const white = new THREE.MeshPhysicalMaterial({ color: '#f4f4f9', roughness: 0.5, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.6, sheen: 0.25, sheenColor: new THREE.Color('#dff3ff'), sheenRoughness: 0.5 });
    const screenM = new THREE.MeshPhysicalMaterial({ color: col.clone().multiplyScalar(0.16).lerp(new THREE.Color('#0b1d55'), 0.5), roughness: 0.08, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6 });
    const rimM = new THREE.MeshBasicMaterial({ color: glow.clone().lerp(new THREE.Color('#ffffff'), 0.15) });
    const eyeM = new THREE.MeshBasicMaterial({ color: '#e9fdff' });
    if (ghost) [white, screenM].forEach(m => { m.transparent = true; m.opacity = 0.9; });
    const R = { root: new THREE.Group(), bob: new THREE.Group(), body: new THREE.Group(), head: new THREE.Group(), armL: new THREE.Group(), armR: new THREE.Group(), eyes: [] };
    R.root.add(R.bob); R.bob.add(R.body); R.body.add(R.head);
    // 머리
    const head = new THREE.Mesh(new RoundedBoxGeometry(1.36, 0.98, 1.0, 10, 0.3), white); R.head.add(head);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), white); dome.scale.set(1.12, 0.2, 0.84); dome.position.y = 0.36; R.head.add(dome);
    const earG = lathe([[0, -0.07], [0.15, -0.07], [0.19, -0.04], [0.2, 0], [0.19, 0.04], [0.15, 0.07], [0, 0.07]], 40);
    [-1, 1].forEach(s => { const e = new THREE.Mesh(earG, white); e.rotation.z = Math.PI / 2; e.position.set(s * 0.7, -0.02, 0); R.head.add(e); });
    // 얼굴 화면: 테두리(시안 발광) 위에 볼록한 어두운 유리
    const ring = rrect(new THREE.Shape(), 1.045, 0.685, 0.19); ring.holes.push(rrect(new THREE.Path(), 0.99, 0.63, 0.165));
    const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: 0.07, bevelEnabled: false, curveSegments: 16 }), rimM); rim.position.set(0, -0.02, 0.455); R.head.add(rim);
    const scr = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.64, 0.3, 10, 0.145), screenM); scr.position.set(0, -0.02, 0.38); R.head.add(scr);
    // ∩ 모양 웃는 눈
    const eyeG = new THREE.TorusGeometry(0.095, 0.026, 12, 32, Math.PI);
    [-1, 1].forEach(s => { const e = new THREE.Mesh(eyeG, eyeM); e.position.set(s * 0.2, -0.04, 0.535); R.head.add(e); R.eyes.push(e); });
    if (!ghost) {  // 눈의 은은한 번짐(블룸 대신 더하기 혼합 스프라이트)
      [-1, 1].forEach(s => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: glow, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
        sp.scale.set(0.42, 0.3, 1); sp.position.set(s * 0.21, -0.02, 0.57); R.head.add(sp);
      });
    }
    R.head.position.y = 0.62;
    // 몸통: 머리보다 조금 작은 달걀형, 아래로 둥글게
    const torso = new THREE.Mesh(lathe([[0, 0.1], [0.24, 0.09], [0.38, 0.02], [0.45, -0.14], [0.46, -0.3], [0.42, -0.46], [0.33, -0.6], [0.2, -0.7], [0.08, -0.745], [0, -0.75]], 56), white);
    R.body.add(torso);
    // 팔: 어깨에서 떨어진 짧은 물방울 캡슐, 환영하는 자세
    const armG = lathe([[0, -0.3], [0.08, -0.28], [0.13, -0.2], [0.14, -0.1], [0.12, 0.02], [0.08, 0.1], [0, 0.13]], 32);
    [[R.armL, 1], [R.armR, -1]].forEach(([g, s]) => {
      const a = new THREE.Mesh(armG, white); a.position.y = -0.14; g.add(a);
      g.position.set(s * 0.62, -0.06, 0.02); g.rotation.z = s * 0.42; g.userData.s = s; R.body.add(g);
    });
    R.bob.position.y = 1.32;
    return R;
  }

  // ---------- 사용자 배치: 사용자 수에 맞춰 위치·카메라 거리를 정한다 (지금은 1명)
  const n = USERS.length, spread = 3.4;
  const bots = USERS.map((u, i) => {
    const x = -1.25 + (i - (n - 1) / 2) * spread;
    const R = makeRobot(u, false); R.root.position.set(x, 0, 0.2); scene.add(R.root);
    const G = makeRobot(u, true); G.root.position.set(x, 0, 0.2); G.root.scale.y = -1; scene.add(G.root);   // 바닥 반사용
    // 바닥 발광 링 + 링 안쪽 은은한 반사광 + 접촉 그림자
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.009, 8, 180), new THREE.MeshBasicMaterial({ color: new THREE.Color(u.glow).lerp(new THREE.Color('#ffffff'), 0.25), transparent: true, opacity: 0.9 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.012, 0.2); ring.renderOrder = 3; scene.add(ring);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(u.glow).lerp(new THREE.Color(u.color), 0.4), transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(x, 0.008, 0.2); pool.renderOrder = 2; scene.add(pool);
    const sh = blob(1.5, 1.5, 0.5, x, 0.2, 0.01);
    return { u, R, G, ring, pool, sh, x, state: 'idle', look: new THREE.Vector3() };
  });
  const me = bots[0];

  // ---------- 홀로그램 모니터: 로봇 앞쪽(오른쪽 앞), 몸을 가리지 않게 비스듬히
  const MW = 2.2, MH = 1.38, mcv = document.createElement('canvas'); mcv.width = 1100; mcv.height = 686;
  const mctx = mcv.getContext('2d'), mtex = new THREE.CanvasTexture(mcv); mtex.colorSpace = THREE.SRGBColorSpace; mtex.anisotropy = 4;
  const mon = new THREE.Group(); mon.position.set(me.x + 2.35, 1.5, 1.25); mon.rotation.y = -0.4; scene.add(mon);
  const glass = new THREE.Mesh(new RoundedBoxGeometry(MW, MH, 0.02, 6, 0.008), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, clearcoat: 1, envMapIntensity: 1.4, depthWrite: false }));
  mon.add(glass);
  const content = new THREE.Mesh(new THREE.PlaneGeometry(MW - 0.08, MH - 0.08), new THREE.MeshBasicMaterial({ map: mtex, transparent: true, toneMapped: false, depthWrite: false }));
  content.position.z = 0.013; mon.add(content);
  {  // 얇은 화이트 프레임 (둥근 사각 테)
    const rr = rrect;
    const outer = new THREE.Shape(); rr(outer, MW + 0.05, MH + 0.05, 0.09);
    const hole = new THREE.Path(); rr(hole, MW - 0.02, MH - 0.02, 0.07); outer.holes.push(hole);
    const fr = new THREE.Mesh(new THREE.ExtrudeGeometry(outer, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 12 }), matte('#ffffff', 0.35));
    fr.position.z = -0.017; mon.add(fr);
  }
  const monGlow = new THREE.Mesh(new THREE.PlaneGeometry(MW * 1.7, MH * 1.9), new THREE.MeshBasicMaterial({ map: glowTex, color: C.main, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  monGlow.position.z = -0.06; mon.add(monGlow);
  const monPool = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshBasicMaterial({ map: glowTex, color: C.sub, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  monPool.rotation.x = -Math.PI / 2; monPool.position.set(mon.position.x, 0.009, mon.position.z - 0.1); monPool.renderOrder = 2; scene.add(monPool);
  const monTarget = new THREE.Vector3(); mon.getWorldPosition(monTarget);

  // 모니터 화면 그리기: 대기 / 차트 / 문서 / 이미지(장르 지도)
  let mview = { kind: 'idle', data: null, t: 0, at: performance.now() };
  function drawMonitor() {
    const W = mcv.width, H = mcv.height, g = mctx, d = mview.data || {};
    g.clearRect(0, 0, W, H);
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, 'rgba(255,255,255,.62)'); bg.addColorStop(1, 'rgba(214,232,255,.5)');
    g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, W, H, 34); g.fill();
    g.font = '600 38px "Pretendard Variable", Pretendard, sans-serif'; g.fillStyle = C.mu; g.textBaseline = 'alphabetic';
    const head = { idle: '대기 중', chart: '분석 · 차트', doc: '정리 · 문서', image: '시각화 · 지도' }[mview.kind];
    g.fillText(head, 52, 78);
    g.fillStyle = C.main; g.beginPath(); g.arc(W - 64, 60, 10, 0, 7); g.fill();
    g.font = '700 60px "Pretendard Variable", Pretendard, sans-serif'; g.fillStyle = C.tx;
    if (mview.kind === 'idle') {
      g.fillText('무엇을 도와드릴까요?', 52, 168);
      g.font = '500 42px "Pretendard Variable", Pretendard, sans-serif'; g.fillStyle = C.mu;
      ['오늘 Steam 동향', '한국 회사 게임', '장르 비교', '게임 이름으로 분석'].forEach((s, i) => { g.fillText('· ' + s, 60, 270 + i * 82); });
      return;
    }
    g.fillText(d.title || '', 52, 152);
    if (mview.kind === 'chart' && d.bars) {
      const bars = d.bars.slice(0, 5), max = Math.max(...bars.map(b => b[1]), 1), x0 = 60, y0 = H - 76, bw = (W - 120) / bars.length;
      const k = ease(Math.min(1, mview.t / 0.9));
      bars.forEach(([name, v], i) => {
        const h = (H - 330) * v / max * k, x = x0 + i * bw + bw * 0.18, w = bw * 0.64;
        const gr = g.createLinearGradient(0, y0 - h, 0, y0); gr.addColorStop(0, C.main); gr.addColorStop(1, C.sub);
        g.fillStyle = gr; g.beginPath(); g.roundRect(x, y0 - h, w, h, 12); g.fill();
        g.fillStyle = C.tx; g.font = '700 34px "Pretendard Variable", Pretendard, sans-serif'; g.textAlign = 'center';
        g.fillText(kn(v), x + w / 2, y0 - h - 14);
        g.fillStyle = C.mu; g.font = '500 28px "Pretendard Variable", Pretendard, sans-serif';
        g.fillText(name.length > 7 ? name.slice(0, 6) + '…' : name, x + w / 2, y0 + 42); g.textAlign = 'left';
      });
      if (d.unit) { g.fillStyle = C.mu; g.font = '500 30px "Pretendard Variable", Pretendard, sans-serif'; g.fillText(d.unit, 52, 206); }
    } else if (mview.kind === 'doc' && d.lines) {
      const shown = Math.ceil(d.lines.length * Math.min(1, mview.t / 1.4));
      g.font = '500 40px "Pretendard Variable", Pretendard, sans-serif';
      d.lines.slice(0, shown).forEach((s, i) => {
        g.fillStyle = i === 0 ? C.main : C.tx; g.fillText((i === 0 ? '' : '· ') + s, 56, 236 + i * 76);
      });
    } else if (mview.kind === 'image' && d.dots) {
      const k = ease(Math.min(1, mview.t / 1.0)), max = Math.max(...d.dots.map(p => p.v), 1);
      d.dots.slice(0, 6).forEach((p, i) => {
        const cx = 150 + (i % 3) * 330 + (Math.floor(i / 3) % 2) * 120, cy = 300 + Math.floor(i / 3) * 230, r = (28 + 78 * Math.sqrt(p.v / max)) * k;
        const gr = g.createRadialGradient(cx - r * .3, cy - r * .3, 2, cx, cy, r); gr.addColorStop(0, '#cfe7ff'); gr.addColorStop(1, p.hot ? C.main : '#a9c9f5');
        g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, Math.max(r, 1), 0, 7); g.fill();
        g.fillStyle = C.tx; g.font = '700 30px "Pretendard Variable", Pretendard, sans-serif'; g.textAlign = 'center';
        g.fillText(p.name.length > 8 ? p.name.slice(0, 7) + '…' : p.name, cx, cy + r + 38); g.textAlign = 'left';
      });
    }
  }
  drawMonitor(); mtex.needsUpdate = true;

  // ---------- 상태·작업 흐름 (비용 0: 저장된 데이터로 계산)
  let DATA = null;
  const loadData = async () => {
    if (DATA) return DATA;
    try { const r = await fetch('steam_games.json?t=' + Date.now(), { cache: 'no-store' }); DATA = await r.json(); } catch { DATA = { games: [], groups: [], events: [] }; }
    return DATA;
  };
  const setStatus = s => {
    me.state = s; me.u.status = s;
    tagS.textContent = STATUS[s]; tagEl.dataset.s = s;
  };
  setStatus('idle');

  function plan(q, D) {
    const games = (D.games || []).filter(g => g.status !== 'dropped');
    const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');
    const nq = norm(q);
    const hit = games.filter(g => [g.name, g.name_en].some(n => n && norm(n).length >= 3 && (nq.includes(norm(n)) || (nq.length >= 3 && norm(n).includes(nq))))).sort((a, b) => (b.ccu_now || 0) - (a.ccu_now || 0))[0];
    const top = (arr, k = 6) => [...arr].sort((a, b) => (b.ccu_now || 0) - (a.ccu_now || 0)).slice(0, k);
    const today = D.today || (D.events || [])[0]?.date;
    if (hit) {
      const grp = games.filter(g => g.group === hit.group), rank = top(grp, 999).indexOf(hit) + 1;
      return {
        title: hit.name + ' 분석', steps: ['데이터 불러오기', '동접 흐름 분석', '리뷰·업적 확인', '장르 안 위치 비교', '요약 정리'],
        chart: { title: hit.group + ' 동접 비교', unit: '지금 동접 (명)', bars: top(grp, 6).map(g => [g.name, g.ccu_now || 0]) },
        doc: { title: hit.name, lines: ['핵심 지표', `지금 동접 ${kn(hit.ccu_now)}명 · 7일 평균 ${kn(hit.avg7)}명`, `리뷰 긍정 ${hit.reviews?.pos ?? '–'}% (${kn(hit.reviews?.total)}개)`, `업적 깊이 ${hit.ach?.depth != null ? Math.round(hit.ach.depth * 100) : '–'} · 중앙 달성률 ${hit.ach?.median ?? '–'}%`, `${hit.group} ${grp.length}개 중 동접 ${rank}위`] },
        image: { title: '장르 안 위치', dots: top(grp, 8).map(g => ({ name: g.name.slice(0, 10), v: g.ccu_now || 0, hot: g === hit })) },
        summary: [`지금 동접 <b>${kn(hit.ccu_now)}</b>명, 7일 평균 ${kn(hit.avg7)}명`, `리뷰 긍정률 <b>${hit.reviews?.pos ?? '–'}%</b>`, `${esc(hit.group)} ${grp.length}개 중 동접 <b>${rank}위</b>`],
        open: { tab: 'list', sel: hit.appid },
      };
    }
    if (/한국|국내|kr/i.test(q)) {
      const kr = games.filter(g => (g.tiers || []).includes('kr'));
      const t = top(kr, 6), soon = kr.filter(g => g.soon).length, nw = kr.filter(g => g.kr_new).length;
      return {
        title: '한국 회사 게임 현황', steps: ['데이터 불러오기', '한국 회사 게임 추리기', '동접 순위 정리', '신작·출시 예정 확인', '요약 정리'],
        chart: { title: '한국 회사 게임 동접 상위', unit: '지금 동접 (명)', bars: t.map(g => [g.name, g.ccu_now || 0]) },
        doc: { title: '한국 회사 게임', lines: ['요약', `추적 중 ${kr.length}개`, `동접 1위 ${t[0]?.name || '–'} (${kn(t[0]?.ccu_now)}명)`, `신작 ${nw}개 · 출시 예정 ${soon}개`] },
        image: { title: '장르별 분포', dots: Object.entries(kr.reduce((m, g) => (m[g.group] = (m[g.group] || 0) + (g.ccu_now || 0), m), {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v], i) => ({ name: k, v, hot: i === 0 })) },
        summary: [`한국 회사 게임 <b>${kr.length}</b>개 추적 중`, `동접 1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`, `신작 ${nw}개 · 출시 예정 ${soon}개`],
        open: { tab: 'list', f: 'kr' },
      };
    }
    if (/장르|genre/i.test(q)) {
      const G = [...(D.groups || [])].sort((a, b) => (b.ccu_total || 0) - (a.ccu_total || 0));
      return {
        title: '장르 비교', steps: ['데이터 불러오기', '장르 묶음 계산', '동접·평가 비교', '요약 정리'],
        chart: { title: '장르별 동접 합계', unit: '추적 게임 동접 합 (명)', bars: G.slice(0, 6).map(g => [g.group, g.ccu_total || 0]) },
        doc: { title: '장르 비교', lines: ['요약', ...G.slice(0, 4).map(g => `${g.group}: 게임 ${g.games}개 · 긍정 중앙 ${g.pos_median ?? '–'}%`)] },
        image: { title: '장르 지도', dots: G.slice(0, 8).map((g, i) => ({ name: g.group, v: g.ccu_total || 0, hot: i === 0 })) },
        summary: [`동접이 가장 큰 장르 <b>${esc(G[0]?.group || '–')}</b>`, `리뷰 긍정 중앙값이 가장 높은 장르 <b>${esc([...G].sort((a, b) => (b.pos_median || 0) - (a.pos_median || 0))[0]?.group || '–')}</b>`, `장르 묶음 ${G.length}개 비교`],
        open: { tab: 'genre' },
      };
    }
    if (/신작|새로|new/i.test(q)) {
      const nw = games.filter(g => (g.tiers || []).includes('new')), t = top(nw, 6);
      return {
        title: '인기 신작', steps: ['데이터 불러오기', '출시 90일 이내 추리기', '동접 순위 정리', '요약 정리'],
        chart: { title: '인기 신작 동접', unit: '지금 동접 (명)', bars: t.map(g => [g.name, g.ccu_now || 0]) },
        doc: { title: '인기 신작', lines: ['요약', `추적 중 ${nw.length}개`, ...t.slice(0, 3).map(g => `${g.name} · ${kn(g.ccu_now)}명 · 긍정 ${g.reviews?.pos ?? '–'}%`)] },
        image: { title: '신작 지도', dots: t.map((g, i) => ({ name: g.name.slice(0, 10), v: g.ccu_now || 0, hot: i === 0 })) },
        summary: [`인기 신작 <b>${nw.length}</b>개 추적 중`, `1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`],
        open: { tab: 'list', f: 'new' },
      };
    }
    if (/순위|변동|진입|이탈|바뀐/i.test(q)) {
      const ev = (D.events || []).filter(e => e.date === today), by = ev.reduce((m, e) => (m[e.event] = (m[e.event] || 0) + 1, m), {});
      return {
        title: '오늘 순위 변동', steps: ['데이터 불러오기', '변동 기록 모으기', '종류별 정리', '요약 정리'],
        chart: { title: '오늘 변동 종류', unit: '건', bars: Object.entries(by).slice(0, 6) },
        doc: { title: '오늘 변동', lines: ['요약', `변동 ${ev.length}건`, ...ev.slice(0, 3).map(e => `${e.event} · ${e.name}`)] },
        image: { title: '변동 지도', dots: Object.entries(by).map(([k, v], i) => ({ name: k, v, hot: i === 0 })) },
        summary: [`오늘 변동 <b>${ev.length}</b>건`, ...Object.entries(by).slice(0, 2).map(([k, v]) => `${esc(k)} ${v}건`)],
        open: { tab: 'rank' },
      };
    }
    const t = top(games, 6);
    return {
      title: '오늘 Steam 동향', steps: ['데이터 불러오기', '동접 상위 정리', '장르 흐름 보기', '요약 정리'],
      chart: { title: '지금 동접 상위', unit: '지금 동접 (명)', bars: t.map(g => [g.name, g.ccu_now || 0]) },
      doc: { title: '오늘 Steam 동향', lines: ['요약', `추적 중 ${games.length}개`, `동접 1위 ${t[0]?.name || '–'} (${kn(t[0]?.ccu_now)}명)`, `오늘 변동 ${(D.events || []).filter(e => e.date === today).length}건`] },
      image: { title: '장르 지도', dots: [...(D.groups || [])].sort((a, b) => (b.ccu_total || 0) - (a.ccu_total || 0)).slice(0, 8).map((g, i) => ({ name: g.group, v: g.ccu_total || 0, hot: i === 0 })) },
      summary: [`추적 중 <b>${games.length}</b>개 게임`, `동접 1위 <b>${esc(t[0]?.name || '–')}</b> ${kn(t[0]?.ccu_now)}명`, `오늘 순위 변동 ${(D.events || []).filter(e => e.date === today).length}건`],
      open: { tab: 'list' },
    };
  }

  // 오른쪽 패널 그리기
  const taskEl = $('motask'), sumEl = $('mosum'), btnD = $('modetail'), btnA = $('moapprove');
  let job = null;
  const ico = s => s === 'done' ? `<i class="ok">${svg('check', 14)}</i>` : s === 'run' ? '<i class="run"></i>' : '<i></i>';
  function drawTask() {
    if (!job) return;
    const done = job.st.filter(s => s === 'done').length, p = Math.round(done / job.st.length * 100);
    taskEl.innerHTML = `<div class="moth"><b>${esc(job.title)}</b><span>${p}%</span></div><div class="mobar"><i style="width:${p}%"></i></div>
      <ol class="mosteps">${job.steps.map((s, i) => `<li class="${job.st[i]}">${ico(job.st[i])}<span>${esc(s)}</span></li>`).join('')}</ol>`;
  }
  const sleep = ms => new Promise(r => setTimeout(r, reduce ? ms * 0.4 : ms));
  let running = false;
  async function run(q) {
    if (running) return; running = true;
    const D = await loadData(), P = plan(q, D);
    job = { ...P, st: P.steps.map(() => 'wait'), q }; drawTask();
    sumEl.innerHTML = '<p class="moempty">분석하고 있어요…</p>'; btnD.disabled = btnA.disabled = true; btnA.textContent = '승인';
    // 1) 요청을 들으며 사용자를 바라봄
    setStatus('analyze'); me.mode = 'user'; await sleep(900);
    // 2) 모니터 켜고 분석 (차트)
    me.mode = 'monitor'; monOn = 1;
    const step = async (i, ms) => { job.st[i] = 'run'; drawTask(); await sleep(ms); job.st[i] = 'done'; drawTask(); };
    await step(0, 700);
    mview = { kind: 'chart', data: P.chart, t: 0, at: performance.now() };
    await step(1, 1500);
    // 3) 작업 (문서 → 지도), 모니터 조작
    setStatus('work'); me.tap = 1;
    mview = { kind: 'doc', data: P.doc, t: 0, at: performance.now() };
    for (let i = 2; i < P.steps.length - 1; i++) await step(i, 1300);
    mview = { kind: 'image', data: P.image, t: 0, at: performance.now() };
    await step(P.steps.length - 1, 1300);
    me.tap = 0;
    // 4) 완료: 사용자를 보며 인사, 결과를 패널에
    setStatus('done'); me.mode = 'user'; me.wave = 1;
    sumEl.innerHTML = `<ul class="mosumul">${P.summary.map(s => `<li>${s}</li>`).join('')}</ul><p class="mosrc">출처: steam_games.json (${esc(D.built || D.today || '')})</p>`;
    sumEl.classList.remove('in'); void sumEl.offsetWidth; sumEl.classList.add('in');
    btnD.disabled = btnA.disabled = false;
    await sleep(2600); me.wave = 0;
    await sleep(1800); monOn = 0.35; me.mode = 'mouse'; setStatus('idle'); running = false;
  }
  btnD.addEventListener('click', () => { if (job?.open) window.dispatchEvent(new CustomEvent('me:open', { detail: job.open })); });
  btnA.addEventListener('click', () => { btnA.textContent = '승인됨'; btnA.disabled = true; });
  const form = $('mochat'), inp = $('moin');
  form.addEventListener('submit', e => { e.preventDefault(); const q = inp.value.trim() || '오늘 Steam 동향'; inp.value = ''; run(q); });
  const panel = $('mopanel'), fold = $('mofold');
  const setFold = f => { panel.classList.toggle('folded', f); setTimeout(resize, 460); fold.setAttribute('aria-expanded', String(!f)); fold.setAttribute('aria-label', f ? '작업 패널 펼치기' : '작업 패널 접기'); };
  fold.addEventListener('click', () => setFold(!panel.classList.contains('folded')));
  if (innerWidth < 820) setFold(true);
  if (innerWidth < 560) inp.placeholder = '루다에게 요청하기';

  // ---------- 입력: 마우스 → 시선·카메라 패럴랙스
  const mouse = new THREE.Vector2(0, 0), cam = { x: 0, y: 0 };
  box.addEventListener('pointermove', e => {
    const r = box.getBoundingClientRect();
    mouse.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1));
  });
  box.addEventListener('pointerleave', () => mouse.set(0, 0));

  // ---------- 크기·카메라 (사용자 수에 따라 거리 조절, 패널 폭만큼 화면 중심을 왼쪽으로)
  const camBase = new THREE.Vector3(1.6, 4.1, 10.6 + (n - 1) * 2.2), camLook = new THREE.Vector3(-0.15, 1.15, 0.2);
  const CAM = { wide: [camBase.clone(), camLook.clone()], tall: [new THREE.Vector3(0.6, 4.4, 15.5 + (n - 1) * 2.2), new THREE.Vector3(-0.05, 1.45, 0.4)] };
  function resize() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    renderer.setSize(w, h, false);
    const pw = w >= 820 && !panel.classList.contains('folded') ? panel.offsetWidth + 22 : 0;  // 패널이 가리는 폭
    const tall = w / h < 1; camBase.copy(CAM[tall ? 'tall' : 'wide'][0]); camLook.copy(CAM[tall ? 'tall' : 'wide'][1]);
    camera.aspect = (w + pw) / h; camera.fov = tall ? 40 : 30;  // 세로 화면: 로봇과 모니터가 다 들어오게 멀리·넓게
    camera.setViewOffset(w + pw, h, pw, 0, w, h);                       // 장면 중심을 패널 왼쪽 빈 공간의 가운데로
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(box);

  // ---------- 애니메이션
  let monOn = 0.35, monK = 0, last = performance.now(), T = 0, raf = 0;
  me.mode = 'mouse'; me.tap = 0; me.wave = 0;
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), q0 = new THREE.Quaternion();
  const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt; mview.t = (now - mview.at) / 1000;  // 화면 전환 애니메이션은 실제 시간 기준
    // 카메라 패럴랙스
    cam.x = damp(cam.x, mouse.x, 2.2, dt); cam.y = damp(cam.y, mouse.y, 2.2, dt);
    camera.position.set(camBase.x + cam.x * 0.45, camBase.y + cam.y * 0.25, camBase.z);
    camera.lookAt(camLook);
    // 로봇: 부유 + 시선/몸 방향
    bots.forEach(b => {
      const R = b.R, amp = reduce ? 0.03 : 0.09;
      R.bob.position.y = 1.32 + Math.sin(T * 1.3) * amp;
      R.bob.rotation.z = Math.sin(T * 0.9) * 0.025;
      // 바라볼 목표
      const head = new THREE.Vector3(); R.head.getWorldPosition(head);
      if (b.mode === 'user') b.look.copy(camera.position);
      else if (b.mode === 'monitor') b.look.copy(monTarget);
      else { tmp.set(mouse.x, mouse.y, 0.5).unproject(camera).sub(camera.position).normalize(); b.look.copy(camera.position).addScaledVector(tmp, camera.position.distanceTo(head)); }
      const bodyYawT = b.mode === 'monitor' ? yawTo(R.root.position, monTarget) * 0.75 : b.mode === 'user' ? yawTo(R.root.position, camera.position) : yawTo(R.root.position, camera.position) * 0.6;
      R.body.rotation.y = damp(R.body.rotation.y, bodyYawT, 3, dt);
      // 머리는 몸 기준 남은 각도만큼, 위아래도 살짝
      const hy = THREE.MathUtils.clamp(yawTo(head, b.look) - R.body.rotation.y, -0.6, 0.6);
      const hp = THREE.MathUtils.clamp(-Math.atan2(b.look.y - head.y, Math.hypot(b.look.x - head.x, b.look.z - head.z)), -0.35, 0.3);
      R.head.rotation.y = damp(R.head.rotation.y, hy, 5, dt);
      R.head.rotation.x = damp(R.head.rotation.x, hp, 5, dt);
      // 팔: 기본은 환영 자세로 살랑, 작업 중엔 모니터를 번갈아 두드림, 완료 땐 오른팔로 인사
      [R.armL, R.armR].forEach((a, i) => {
        const s = a.userData.s;
        let rz = s * (0.42 + Math.sin(T * 1.3 + i) * 0.04), rx = 0;
        if (b.tap) { rx = -0.9 - Math.max(0, Math.sin(T * 7 + i * Math.PI)) * 0.35; rz = s * 0.25; }
        if (b.wave && s < 0) { rz = -2.3 + Math.sin(T * 8) * 0.35; rx = -0.2; }
        a.rotation.z = damp(a.rotation.z, rz, 7, dt); a.rotation.x = damp(a.rotation.x, rx, 7, dt);
      });
      // 눈 깜빡임
      const blink = (T % 4.2) > 4.05 ? 0.25 : 1;
      R.eyes.forEach(e => { e.scale.y = damp(e.scale.y, b.state === 'done' ? 1.15 : blink, 18, dt); });
      // 반사용 거울 로봇: 같은 자세를 그대로 복사
      [['bob', 'position'], ['bob', 'rotation'], ['body', 'rotation'], ['head', 'rotation'], ['armL', 'rotation'], ['armR', 'rotation']].forEach(([k, p]) => b.G[k][p].copy(R[k][p]));
      b.G.eyes.forEach((e, i) => e.scale.copy(R.eyes[i].scale));
      // 그림자·반사광은 높이에 따라
      const hgt = R.bob.position.y; b.sh.material.opacity = 0.55 - (hgt - 1.32) * 1.4; b.sh.scale.setScalar(1 + (hgt - 1.32) * 0.8);
      b.pool.material.opacity = 0.26 + monK * 0.12 + Math.sin(T * 1.3) * 0.03;
      b.ring.material.opacity = 0.75 + Math.sin(T * 2) * 0.12;
    });
    // 모니터 켜짐/꺼짐
    monK = damp(monK, monOn, 3, dt);
    mon.scale.setScalar(0.92 + monK * 0.08); mon.position.y = 1.5 + Math.sin(T * 1.1 + 1) * 0.025;
    content.material.opacity = 0.35 + monK * 0.65; glass.material.opacity = 0.12 + monK * 0.12;
    monGlow.material.opacity = monK * 0.22; monPool.material.opacity = monK * 0.2;
    if (mview.kind !== 'idle' && mview.t < 1.6) { drawMonitor(); mtex.needsUpdate = true; }
    else if (mview.kind !== mview._drawn) { drawMonitor(); mtex.needsUpdate = true; mview._drawn = mview.kind; }
    renderer.render(scene, camera);
    // 이름표: 로봇 머리 위 화면 좌표
    tmp2.set(0, 1.05, 0); me.R.head.localToWorld(tmp2); tmp2.project(camera);
    const r = box.getBoundingClientRect();
    tagEl.style.transform = `translate(${(tmp2.x * 0.5 + 0.5) * r.width}px, ${(-tmp2.y * 0.5 + 0.5) * r.height}px) translate(-50%, -100%)`;
  }

  // 보이는 동안만 그린다
  const visible = () => !view.hidden && !pane.hidden && document.visibilityState === 'visible';
  const sync = () => {
    if (visible()) { if (!raf) { resize(); last = performance.now(); raf = requestAnimationFrame(frame); } }
    else if (raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  window.addEventListener('me:tab', sync);
  window.addEventListener('hashchange', () => setTimeout(sync, 60));
  document.addEventListener('visibilitychange', sync);
  setTimeout(sync, 80);
  window.__meOffice = { run, users: USERS };  // 확인용
}

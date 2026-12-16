// 오피스 탭: 3D 사무실에서 PM 에이전트 한 명이 책상에 앉아 타자 치는 장면 (three.js, 모양만)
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

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      if (view.hidden) return;
      const t = clock.getElapsedTime();
      arms.forEach(({ el }, i) => { el.rotation.x = 0.05 + Math.max(0, Math.sin(t * 14 + i * 1.7)) * 0.12; });
      head.rotation.x = 0.12 + Math.sin(t * 1.3) * 0.03; head.rotation.y = Math.sin(t * 0.6) * 0.1;
      P.position.y = 0.75 + Math.sin(t * 2.6) * 0.008;
      glow.material.emissiveIntensity = 0.5 + Math.sin(t * 2) * 0.06;
      renderer.render(scene, cam);
    });
  }
}

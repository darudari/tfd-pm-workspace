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
    add(rbox(6.6, 0.5, 6.6, 0.22), white, 0, -0.25, 0);
    const set = new THREE.Group(); scene.add(set); set.rotation.y = 0.32; set.position.set(0.1, 0, -0.1); // 책상·의자·사람: 화면과 사람 옆모습이 같이 보이게 살짝 돌림
    add(rbox(3.2, 0.04, 2.6, 0.02), mat(0xe8ebf1), 0.2, 0.02, 0.1, set); // 러그

    // 책상
    const desk = new THREE.Group(); set.add(desk); desk.position.set(-0.7, 0, 0);
    add(rbox(1.3, 0.1, 2.6, 0.04), white, 0, 1.15, 0, desk);
    add(rbox(1.2, 1.1, 0.08, 0.03), light, 0, 0.55, -1.2, desk);
    add(rbox(1.2, 1.1, 0.08, 0.03), light, 0, 0.55, 1.2, desk);
    // 모니터
    const scr = mat(0x26324a, { roughness: 0.3 });
    add(rbox(0.08, 0.85, 1.4, 0.03), mat(0x2b2f36), -0.35, 1.78, 0, desk);
    const glow = add(new THREE.PlaneGeometry(1.28, 0.74), mat(0x9cc4ff, { emissive: 0x6fa3ff, emissiveIntensity: 0.55, roughness: 0.2 }), -0.305, 1.78, 0, desk);
    glow.rotation.y = Math.PI / 2;
    // 화면 속 막대그래프
    [0.25, 0.42, 0.33, 0.55, 0.47].forEach((h, i) => add(new THREE.BoxGeometry(0.01, h, 0.12), mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 }), -0.298, 1.5 + h / 2, -0.42 + i * 0.21, desk));
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 16), mat(0x9aa1ad), -0.4, 1.35, 0, desk);
    add(rbox(0.35, 0.03, 0.45, 0.01), mat(0x9aa1ad), -0.4, 1.21, 0, desk);
    // 키보드 · 마우스 · 컵
    add(rbox(0.32, 0.04, 0.95, 0.015), mat(0xffffff), 0.25, 1.22, 0, desk);
    add(rbox(0.16, 0.04, 0.1, 0.03), mat(0xffffff), 0.28, 1.22, 0.75, desk);
    add(new THREE.CylinderGeometry(0.09, 0.08, 0.2, 20), mat(0xffb27a), 0.05, 1.3, -0.95, desk);

    // 의자
    const chair = new THREE.Group(); set.add(chair); chair.position.set(0.85, 0, 0);
    add(rbox(0.85, 0.14, 0.9, 0.06), mat(0xe9ecf1), 0, 0.72, 0, chair);
    add(rbox(0.14, 0.75, 0.8, 0.06), mat(0xe9ecf1), 0.42, 1.15, 0, chair);
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 12), mid, 0, 0.38, 0, chair);
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24), mid, 0, 0.08, 0, chair);

    // 화분
    add(new THREE.CylinderGeometry(0.32, 0.25, 0.55, 24), mat(0xf1f2f4), 1.9, 0.28, -2.2);
    const leaf = mat(0x7fc77a);
    [[0, 0.85, 0, 0.32], [0.18, 1.1, 0.1, 0.24], [-0.15, 1.05, -0.12, 0.26], [0.05, 1.32, -0.05, 0.2]].forEach(([x, y, z, r]) => add(sph(r), leaf, 1.9 + x, y, -2.2 + z));
    // 서랍장
    add(rbox(0.6, 0.8, 1.0, 0.05), white, -2.5, 0.4, 1.6);
    add(rbox(0.5, 0.02, 0.9, 0.01), light, -2.19, 0.55, 1.6);

    // ---------- 사람 (장난감 느낌)
    const skin = mat(0xffd9bf), hairM = mat(0xff9b55, { roughness: 0.7 }), shirt = mat(0x7da7ff), pants = mat(0x3f4b63), shoe = mat(0xffffff);
    const P = new THREE.Group(); set.add(P); P.position.set(0.7, 0.8, 0); P.rotation.y = Math.PI / 2; // 책상(-x)을 바라봄
    // 몸통
    add(cap(0.3, 0.35), shirt, 0, 0.42, 0.05, P);
    // 다리 (앉은 자세)
    [-0.15, 0.15].forEach(x => {
      const th = add(cap(0.12, 0.4), pants, x, 0.05, -0.25, P); th.rotation.x = Math.PI / 2;
      add(cap(0.11, 0.35), pants, x, -0.3, -0.5, P);
      add(rbox(0.18, 0.1, 0.3, 0.04), shoe, x, -0.6, -0.58, P);
    });
    // 머리
    const head = new THREE.Group(); P.add(head); head.position.set(0, 1.05, 0.05);
    add(sph(0.36), skin, 0, 0, 0, head);
    const hair = add(new THREE.SphereGeometry(0.39, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM, 0, 0.02, 0.02, head);
    hair.rotation.x = 0.55; // 앞머리를 뒤로 넘겨 얼굴이 보이게
    add(sph(0.17), hairM, 0, 0.36, 0.2, head); // 머리 묶음
    [-0.12, 0.12].forEach(x => add(sph(0.035), mat(0x2b2f36), x, 0.0, -0.33, head)); // 눈
    add(sph(0.06), mat(0xffb3a7), -0.2, -0.1, -0.27, head); add(sph(0.06), mat(0xffb3a7), 0.2, -0.1, -0.27, head); // 볼
    // 팔 (어깨에서 키보드로)
    const arms = [-1, 1].map(s => {
      const sh = new THREE.Group(); P.add(sh); sh.position.set(0.3 * s, 0.68, 0.05);
      const up = add(cap(0.085, 0.3), shirt, 0, -0.2, 0, sh); up.rotation.x = 0.25;
      const el = new THREE.Group(); sh.add(el); el.position.set(0, -0.36, -0.08);
      const fo = add(cap(0.075, 0.3), skin, 0, 0, -0.2, el); fo.rotation.x = Math.PI / 2;
      add(sph(0.09), skin, 0, 0, -0.42, el);
      sh.rotation.z = 0.12 * s; el.rotation.x = 0.15;
      return { sh, el, s };
    });

    // ---------- 크기 맞춤 · 그리기
    const fit = () => {
      const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false);
      const a = w / h, hw = Math.max(3.1 * a, 4.7), hh = hw / a; // 바닥 판이 잘리지 않게 가로 기준으로 맞춤
      Object.assign(cam, { left: -hw, right: hw, top: hh + 0.3, bottom: -hh + 0.3 });
      cam.updateProjectionMatrix();
    };
    new ResizeObserver(fit).observe(stage); fit();

    const clock = new THREE.Clock();
    renderer.setAnimationLoop(() => {
      if (view.hidden) return;
      const t = clock.getElapsedTime();
      arms.forEach(({ el, s }, i) => { el.rotation.x = 0.15 + Math.max(0, Math.sin(t * 14 + i * 1.7)) * 0.12; });
      head.rotation.x = Math.sin(t * 1.3) * 0.04; head.rotation.y = Math.sin(t * 0.6) * 0.08;
      P.position.y = 0.8 + Math.sin(t * 2.6) * 0.008;
      glow.material.emissiveIntensity = 0.5 + Math.sin(t * 2) * 0.06;
      renderer.render(scene, cam);
    });
  }
}

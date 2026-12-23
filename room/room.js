import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';


const BASE = new URL('.', import.meta.url).href;       // every asset sits next to this file
const $ = (id) => document.getElementById(id);
const P = {
  room: { t: 'חדר ילדים לדוגמה', d: 'ארון שולחן 160 ומיטת ילדים אופל, במידות מהקטלוג, בחדר לדוגמה של 4.7 על 4 מטר.', spec: [], links: [] },
  bed: { t: 'מיטת ילדים, דגם אופל', d: 'עם מיטה נגררת, שתי מגירות אחסון ומגן בטיחות.', spec: [['רוחב', '90 ס"מ'], ['אורך', '200 ס"מ'], ['גובה', '76 ס"מ']], links: 'x' },
  closet: { t: 'ארון שולחן 160', d: 'ארונות עליונים, נישת מדפים ושולחן עם מגירה. החלוקה הפנימית מוערכת מהתמונה.', spec: [['רוחב', '160 ס"מ'], ['גובה', '240 ס"מ'], ['עומק', '60 ס"מ']], links: 'x' },
};
const LINKS = window.ROOM_LINKS;
// position and target in room metres: x east, y north, z up
const STOPS = [
  { p: 'room', from: [.6, .45, 1.55], to: [3.0, 3.0, .9] },
  { p: 'closet', from: [1.7, 1.55, 1.45], to: [4.3, 1.8, 1.15] },
  { p: 'bed', from: [2.6, 1.2, 1.45], to: [1.15, 3.55, .45] },
  { p: 'room', from: [3.3, .7, 1.5], to: [1.9, 3.5, .8], eve: 1, t: 'אותו חדר בערב', d: 'כאן רואים איך הגימור נראה באור חם.' },
];
// best sellers first; only the finishes each model declares in catalog.json
const FINS = { body: [['3207', 'שמנת'], ['3199', 'שחור'], ['7903', 'בטון מולבן'], ['7904', 'בטון אפור']], front: [['3207', 'שמנת'], ['3199', 'שחור'], ['white-german', 'לבן']] };
const pick = { body: '3207', front: 'white-german' };
const RECT = { bed: [.25, 3.085, 2.25, 3.985], closet: [4.085, 1.0, 4.685, 2.6], pouf: [.5, .74, 1.06, 1.3] };
const W = 4.7, D = 4;
const v3 = (a) => new THREE.Vector3(a[0], a[2], -a[1]);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = Math.min(innerWidth, innerHeight) < 600;

let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('lt').textContent = 'הדפדפן הזה לא תומך בתצוגת תלת-ממד. נסו בדפדפן אחר או במכשיר אחר.'; $('bar').remove(); throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2));
renderer.toneMapping = THREE.AgXToneMapping;
$('view').append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, .03, 40);
cam.rotation.order = 'YXZ';

// ---------- loading ----------
let done = 0, total = 0;
const tick = (p) => { total++; return p.then((r) => { done++; $('bar').firstChild.style.width = 100 * done / total + '%'; return r; }); };
const TL = new THREE.TextureLoader(), aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const cache = {};
function tex(name, rep = 0, mirror = false) {
  const key = name + rep;
  return cache[key] ||= TL.loadAsync(BASE + `tex/${name}.webp`).then((t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = aniso;
    if (rep) { t.wrapS = t.wrapT = mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping; t.repeat.set(rep, rep); }
    return t;
  });
}
const light = (n) => TL.loadAsync(BASE + `tex/${n}.webp`).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.channel = 1; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; });

// ---------- materials: baked light in two moods, blended in the shader; the environment only adds reflections ----------
const U = { mixv: { value: 0 }, sDay: { value: 1 }, sEve: { value: 1 } };
const chunk = THREE.ShaderChunk.lights_fragment_maps
  .replace('vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );', 'vec3 lmD = texture2D( lightMap, vLightMapUv ).rgb * sDay, lmE = texture2D( lmEve, vLightMapUv ).rgb * sEve;')
  .replace('lightMapTexel.rgb * lightMapIntensity', 'mix( lmD, lmE, mixv ) * PI')
  .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
const SPEC = {
  floor: { r: .42, map: ['floor', 1 / 3] }, wall: { c: '#EDE7DC', r: .95 }, accent: { c: '#3F6A66', r: .93 }, ceiling: { c: '#F6F3EE', r: 1 }, trim: { c: '#F2EFE9', r: .5 },
  body: { r: .55 }, front: { r: .42 }, wbody: { r: .5 }, wfront: { r: .4 }, inner: { c: '#F1F0EE', r: .6 }, alu: { c: '#C3C4C5', r: .32, m: .85 }, handle: { c: '#BFC0C1', r: .28, m: .9 },
  linen: { c: '#F3EEE5', r: 1 }, duvet: { c: '#E6DFD2', r: 1 }, throw: { c: '#B5553C', r: 1 }, rug: { r: 1, map: ['rug', 0] }, curtain: { c: '#EFE9DD', r: 1, two: 1 }, black: { c: '#262423', r: .5 },
  ceramic: { c: '#DDD5C8', r: .35 }, teal: { c: '#2F6F6B', r: .45 }, leaf: { c: '#4F7446', r: .5, two: 1 }, soil: { c: '#3a2e26', r: 1 }, art1: { r: .7, map: ['art1', 0], two: 1 }, art2: { r: .7, map: ['art2', 0], two: 1 }, paper: { c: '#EEE9DF', r: .9 },
  shade: { c: '#EFE2C9', r: 1, two: 1, glow: 1 }, cloth1: { c: '#C9C8C4', r: 1 }, cloth2: { c: '#5B7480', r: 1 }, cloth3: { c: '#CFA597', r: 1 }, cloth4: { c: '#E3DACA', r: 1 }, box: { c: '#E6DFD0', r: .8 }, pouf: { c: '#fff', r: 1, map: ['f-1416', 3] },
};
const groups = {}, parts = {}, glow = [], pending = [];
function material(name, lm) {
  const s = SPEC[name] || { c: '#ccc', r: .8 };
  const m = new THREE.MeshStandardMaterial({ color: s.c || '#fff', roughness: s.r, metalness: s.m || 0, side: s.two ? THREE.DoubleSide : THREE.FrontSide, lightMap: lm[0] });
  if (s.glow) { m.emissive.set('#FFB46A'); m.emissiveIntensity = 0; glow.push(m); }
  if (s.map) pending.push(tex(s.map[0], s.map[1], true).then((t) => { m.map = t; }));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, { lmEve: { value: lm[1] } });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D lmEve; uniform float mixv, sDay, sEve;').replace('#include <lights_fragment_maps>', chunk);
  };
  return m;
}

// ---------- mirrors ----------
const mirrors = [];
function mirror(w, h, pos, rotY, parent) {
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: small ? 2 : 4 });
  const mat = new THREE.ShaderMaterial({
    uniforms: { t: { value: rt.texture }, m: { value: new THREE.Matrix4() } },
    vertexShader: 'uniform mat4 m; varying vec4 q; void main(){ vec4 w = modelMatrix*vec4(position,1.); q = m*w; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: 'uniform sampler2D t; varying vec4 q; void main(){ gl_FragColor = vec4(texture2DProj(t,q).rgb*vec3(.90,.92,.92),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); o.rotation.y = rotY; parent.add(o); o.position.copy(pos); mirrors.push({ o, rt, mat, c: new THREE.PerspectiveCamera() });
}
const N = new THREE.Vector3(), Q = new THREE.Vector3(), tmp = new THREE.Vector3(), fr = new THREE.Frustum(), pm = new THREE.Matrix4(), refl = new THREE.Matrix4(), plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4();
function drawMirrors() {
  pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
  for (const { o, rt, mat, c } of mirrors) {
    o.updateWorldMatrix(true, false); N.set(0, 0, 1).transformDirection(o.matrixWorld); Q.setFromMatrixPosition(o.matrixWorld);
    if (tmp.subVectors(cam.position, Q).dot(N) <= 0 || !fr.intersectsObject(o)) continue;
    const d = -Q.dot(N), { x, y, z } = N;
    refl.set(1 - 2 * x * x, -2 * x * y, -2 * x * z, -2 * x * d, -2 * x * y, 1 - 2 * y * y, -2 * y * z, -2 * y * d, -2 * x * z, -2 * y * z, 1 - 2 * z * z, -2 * z * d, 0, 0, 0, 1);
    // reflect the camera, then flip its x axis so triangle winding stays valid
    c.matrixAutoUpdate = false; c.matrix.multiplyMatrices(refl, cam.matrixWorld).multiply(pm.makeScale(-1, 1, 1)); c.matrixWorld.copy(c.matrix); c.matrixWorldAutoUpdate = false; c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.projectionMatrix.copy(cam.projectionMatrix); const e = c.projectionMatrix.elements;
    mat.uniforms.m.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    plane.setFromNormalAndCoplanarPoint(N, Q).applyMatrix4(c.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    qv.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); clip.multiplyScalar(2 / clip.dot(qv));
    e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    for (const k of mirrors) k.o.visible = false;
    renderer.setRenderTarget(rt); renderer.render(scene, c); renderer.setRenderTarget(null);
    for (const k of mirrors) k.o.visible = true;
  }
}

// ---------- view outside the window ----------
const outside = [0, 1].map((eve) => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 512); (eve ? ['#0c1626', '#22314a', '#4a4658'] : ['#cfe2ee', '#e9f0f2', '#f7f4ec']).forEach((k, i) => sky.addColorStop(i / 2, k)); g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  g.filter = 'blur(7px)';
  for (let k = 0; k < 420; k++) { const y = 330 + rnd() * 190, l = (eve ? 7 : 62) + rnd() * (eve ? 6 : 16) - (y - 330) * (eve ? .01 : .06); g.fillStyle = `hsl(${88 + rnd() * 34} ${eve ? 18 : 17}% ${l}%)`; g.beginPath(); g.ellipse(rnd() * 1024, y - 60 * Math.pow(Math.sin(k * .37), 2), 22 + rnd() * 46, 16 + rnd() * 34, 0, 0, 7); g.fill(); }
  if (eve) { g.filter = 'blur(3px)'; for (let k = 0; k < 22; k++) { g.fillStyle = `rgba(255,${190 + rnd() * 40 | 0},120,.75)`; g.fillRect(rnd() * 1024, 340 + rnd() * 90, 5, 7); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: eve ? 0 : 1, toneMapped: false }); if (!eve) m.color.setScalar(1.05);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(26, 13), m); o.rotation.y = Math.PI / 2; o.position.set(-7 + eve * .02, 1.6, -1.9); o.renderOrder = eve; scene.add(o); return m;
});

// ---------- build ----------
let env = [], ready = false, dirty = true, VW = 0, VH = 0;
async function start() {
  const names = ['shell', 'furn', 'closet'];
  const [gltf, meta, ...lms] = await Promise.all([tick(import('./room-model.js').then((m) => new GLTFLoader().parseAsync(Uint8Array.from(atob(m.default), (c) => c.charCodeAt(0)).buffer, ''))), tick(fetch(BASE + 'tex/light.json').then((r) => r.json())), ...names.flatMap((n) => [tick(light(`lm-${n}-day`)), tick(light(`lm-${n}-eve`))])]);
  U.sDay.value = meta.day * 1.0; U.sEve.value = meta.eve * 1.0;
  const LM = {}; names.forEach((n, i) => { LM[n] = [lms[i * 2], lms[i * 2 + 1]]; });
  const made = {}; const nodes = [...gltf.scene.children];
  for (const n of nodes) {
    const set = n.name.startsWith('door') ? 'closet' : n.name; groups[n.name] = n; scene.add(n);
    n.traverse((o) => {
      if (!o.isMesh) return; const k = o.material.name.split('.')[0];
      if (k === 'mirror') { o.visible = false; return; }
      o.material = made[set + k] ||= material(k, LM[set]); (parts[k] ||= new Set()).add(o.material); o.userData.g = n.name;
    });
  }
  await Promise.all([...pending, ...Object.keys(pick).map((k) => finish(k, pick[k]))].map(tick));
  VW = 0; resize(); makeEnv(); setStop(0, true); ready = true;
  $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 650);
}
function makeEnv() {
  const gen = new THREE.PMREMGenerator(renderer), keep = U.mixv.value, vis = mirrors.map((m) => m.o.visible);
  mirrors.forEach((m) => { m.o.visible = false; }); env.forEach((e) => e.dispose()); env = [];
  for (const k of [0, 1]) {
    setMix(k, false); scene.environment = null; const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }); const cc = new THREE.CubeCamera(.05, 40, rt); cc.position.copy(v3([2.4, 1.5, 1.4])); scene.add(cc); cc.update(renderer, scene); scene.remove(cc);
    env.push(gen.fromCubemap(rt.texture)); rt.dispose();
  }
  gen.dispose(); mirrors.forEach((m, i) => { m.o.visible = vis[i]; }); setMix(keep);
}
function setMix(v, e = true) {
  U.mixv.value = v; outside[1].opacity = v; glow.forEach((m) => { m.emissiveIntensity = 1.15 * v; });
  renderer.toneMappingExposure = EXP[0] + (EXP[1] - EXP[0]) * v; if (e && env.length) scene.environment = env[v > .5 ? 1 : 0].texture; dirty = true;
}
const EXP = [1.35, 2.3];
async function finish(k, code) {
  pick[k] = code; const t = await tex('f-' + code, 1 / .6, true); if (pick[k] !== code) return;
  parts[k].forEach((m) => { m.map = t; m.needsUpdate = true; });
  dirty = true;
}

// ---------- movement ----------
let yaw = 0, pitch = 0, fov = 60, stop = 0, cur = 'room', playing = false, playT = 0, fly = null, mixTo = 0;
const keys = new Set(), doorX = { door1: 0, door2: 0, door3: 0 }, doorTo = { ...doorX }; const SLIDE = .578;
function look(from, to) { const d = v3(to).sub(v3(from)); return [Math.atan2(-d.x, -d.z), Math.atan2(d.y, Math.hypot(d.x, d.z))]; }
function free(x, y) {
  if (x < .3 || x > W - .3 || y < .3 || y > D - .3) return false;
  return !Object.entries(RECT).some(([k, r]) => { const g = k === 'closet' ? .32 : .16; return x > r[0] - g && x < r[2] + g && y > r[1] - g && y < r[3] + g; }) && !(x > 3.8 && y < .5);
}
function flyTo(from, to, now) {
  let [y, p] = to ? look(from, to) : [yaw, pitch]; while (y - yaw > Math.PI) y -= 2 * Math.PI; while (y - yaw < -Math.PI) y += 2 * Math.PI;
  const a = cam.position.clone(), b = v3(from);
  if (now || calm) { cam.position.copy(b); yaw = y; pitch = p; fly = null; dirty = true; return; }
  fly = { a, b, y0: yaw, p0: pitch, y, p, t: 0, dur: Math.min(3.2, .7 + a.distanceTo(b) * .55 + Math.abs(y - yaw) * .45) };
}
function show(k, s = {}) {
  cur = k; const p = P[k]; $('t').textContent = s.t || p.t; $('d').textContent = s.d || p.d;
  $('spec').innerHTML = (s.t ? [] : p.spec).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
  const l = LINKS[p.links]; $('links').innerHTML = ''; buildDims(); dirty = true;
}
function setStop(i, now) {
  stop = (i + STOPS.length) % STOPS.length; const s = STOPS[stop];   flyTo(s.from, s.to, now); show(s.p, s); evening(!!s.eve);
}
function openDoor(n) {
  doorTo.door1 = doorTo.door2 = doorTo.door3 = 0;
  if (n === 1) doorTo.door1 = SLIDE; if (n === 2) doorTo.door2 = SLIDE; if (n === 3) doorTo.door3 = -SLIDE;
  $('door').setAttribute('aria-pressed', !!n); $('door').textContent = n ? 'סגירת הארון' : 'פתיחת הארון'; openDoor.n = n; dirty = true;
}
function evening(on) { mixTo = on ? 1 : 0; $('eve').setAttribute('aria-pressed', on); dirty = true; }
function setPlay(on) { playing = on; playT = 0; $('play').textContent = on ? 'עצירת הסיור' : 'סיור מודרך'; }

// ---------- pointer ----------
const el = $('view'), ptr = new Map(); let moved = 0, pinch = 0;
const hideHint = () => { $('hint').style.opacity = 0; };
el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) moved = 0; pinch = 0; el.classList.add('drag'); });
el.addEventListener('pointermove', (e) => {
  const o = ptr.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) { zoom = THREE.MathUtils.clamp(zoom * pinch / d, .5, 1.15); lens(); } pinch = d; return; }
  if (moved < 7) return; fly = null; setPlay(false); hideHint();
  const k = cam.fov / VH * Math.PI / 180; yaw += dx * k; pitch = THREE.MathUtils.clamp(pitch + dy * k, -1.2, 1.1); dirty = true;
});
const up = (e) => { if (!ptr.delete(e.pointerId)) return; if (!ptr.size) el.classList.remove('drag'); if (e.type === 'pointerup' && moved < 7 && !ptr.size) click(e); };
el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
el.addEventListener('wheel', (e) => { e.preventDefault(); zoom = THREE.MathUtils.clamp(zoom * (1 + Math.sign(e.deltaY) * .06), .5, 1.15); lens(); }, { passive: false });
const ray = new THREE.Raycaster();
function click(e) {
  if (!ready) return; ray.setFromCamera(new THREE.Vector2(e.clientX / VW * 2 - 1, 1 - e.clientY / VH * 2), cam);
  const h = ray.intersectObjects([...Object.values(groups), ...mirrors.map((m) => m.o)], true).find((x) => x.object.visible); if (!h) return; hideHint(); setPlay(false);
  const x = h.point.x, y = -h.point.z, z = h.point.y; let g = h.object.userData.g || 'furn';
  if (g.startsWith('door')) { const n = +g.slice(4); show('closet'); openDoor(openDoor.n ? 0 : n); return; }
  if (g === 'closet') { show('closet'); return; }
  if (z < .03) { walkTo(x, y); return; }
  if (x > .15 && x < 2.35 && y > 2.9 && z < .8) show('bed');
}
function walkTo(x, y) {
  if (!free(x, y)) { let best = null; for (let i = 0; i < 40; i++) for (let j = 0; j < 34; j++) { const a = .3 + i * .105, b = .3 + j * .105, d = (a - x) ** 2 + (b - y) ** 2; if ((!best || d < best[2]) && free(a, b)) best = [a, b, d]; } [x, y] = best; }
  flyTo([x, y, 1.5]);
}
const MOVE = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
addEventListener('keydown', (e) => { if (!MOVE[e.code] || e.ctrlKey || e.metaKey || e.altKey) return; if (document.activeElement !== el && document.activeElement !== document.body) return; e.preventDefault(); keys.add(e.code); fly = null; setPlay(false); hideHint(); });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());

// ---------- dimension lines ----------
const dimG = new THREE.Group(); scene.add(dimG); let labels = [], dimsOn = false;
const DIM = {
  bed: [['90', [2.3, 3.085, .02], [2.3, 3.985, .02]], ['200', [.25, 3.04, .02], [2.25, 3.04, .02]], ['76', [.21, 3.08, 0], [.21, 3.08, .76]]],
  closet: [['160', [4.05, 1.0, 2.45], [4.05, 2.6, 2.45]], ['240', [4.05, .95, 0], [4.05, .95, 2.4]], ['60', [4.085, .95, 2.45], [4.685, .95, 2.45]]],
};
DIM.room = [DIM.bed[1], DIM.bed[0], DIM.closet[0], DIM.closet[1]];
function buildDims() {
  dimG.clear(); $('dims').innerHTML = ''; labels = []; if (!dimsOn) return;
  for (const [txt, a, b] of DIM[cur]) {
    const A = v3(a), B = v3(b), dir = B.clone().sub(A), len = dir.length(), mt = new THREE.MeshBasicMaterial({ color: '#D9573B', toneMapped: false });
    const bar = (p, d, l) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.005, .005, l, 6), mt); m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); dimG.add(m); };
    dir.normalize(); const mid = A.clone().lerp(B, .5), side = Math.abs(dir.y) > .5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); bar(mid, dir, len); bar(A, side, .07); bar(B, side, .07);
    const s = document.createElement('span'); s.className = 'dim'; s.textContent = txt + ' ס"מ'; $('dims').append(s); labels.push([s, mid]);
  }
}
function placeDims() { for (const [s, p] of labels) { tmp.copy(p).project(cam); const ok = tmp.z < 1 && Math.abs(tmp.x) < 1 && Math.abs(tmp.y) < 1; s.style.visibility = ok ? 'visible' : 'hidden'; if (ok) s.style.transform = `translate(${(tmp.x + 1) / 2 * VW}px,${(1 - tmp.y) / 2 * VH}px) translate(-50%,-50%)`; } }

// ---------- floor plan ----------
{
  const S = 100, r = ([a, b, c, d], f) => `<rect x="${a * S}" y="${(D - d) * S}" width="${(c - a) * S}" height="${(d - b) * S}" fill="${f}" stroke="#1F2E2D" stroke-width="2"/>`;
  $('map').innerHTML = `<svg viewBox="-34 -14 538 462" role="img" aria-label="תוכנית קומה: חדר של 4.7 על 4 מטר. לחיצה מעבירה אתכם לנקודה בחדר"><rect x="-6" y="-6" width="482" height="412" fill="#fff" stroke="#1F2E2D" stroke-width="12"/>
  <path d="M-6 95V325" stroke="#fff" stroke-width="7"/><path d="M295 406H380" stroke="#fff" stroke-width="13"/><path d="M295 400V315A85 85 0 0 1 380 400" fill="none" stroke="#1F2E2D" stroke-width="1.5"/>
  ${r(RECT.bed, '#C9DAD7')}${r(RECT.closet, '#C9DAD7')}<circle cx="78" cy="298" r="28" fill="#DDD6C9"/>
  <g font-size="19" font-family="Heebo,Arial" fill="#1F2E2D" text-anchor="middle"><text x="125" y="55">מיטה 90/200</text><text transform="translate(445 220) rotate(-90)">ארון 160/60</text><text x="235" y="440">4.7 מ'</text><text transform="translate(-19 210) rotate(-90)">4 מ'</text></g>
  <g id="me"><path d="M0 0L-34 -62A71 71 0 0 1 34 -62Z" fill="#B5452D" opacity=".32"/><circle r="10" fill="#B5452D" stroke="#fff" stroke-width="3"/></g></svg>`;
}
const svg = $('map').firstChild;
svg.addEventListener('click', (e) => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); setPlay(false); hideHint(); walkTo(q.x / 100, D - q.y / 100); });

// ---------- controls ----------
let tab = 'body';
function swatches() {
  $('sw').innerHTML = FINS[tab].map(([c, n]) => `<button data-c="${c}" aria-pressed="${pick[tab] === c}" aria-label="${n}${/\d/.test(c) ? ' ' + c : ''}" style="background-image:url(${BASE}tex/f-${c}.webp)"></button>`).join('');
  const f = FINS[tab].find(([c]) => c === pick[tab]); $('swn').textContent = f[1] + (/\d/.test(f[0]) ? ', גימור ' + f[0] : '');
}
swatches();
$('sw').addEventListener('click', (e) => { const c = e.target.dataset.c; if (!c || !ready) return; finish(tab, c).then(() => { clearTimeout(finish.t); finish.t = setTimeout(makeEnv, 250); }); swatches(); $('sw').querySelector(`[data-c="${c}"]`).focus({ preventScroll: true }); });
document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.k; document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', x === b)); swatches(); }));
document.querySelectorAll('#mtabs button').forEach((b) => b.addEventListener('click', () => { document.body.dataset.tab = b.dataset.t; document.querySelectorAll('#mtabs button').forEach((x) => x.setAttribute('aria-selected', x === b)); resize(); }));
$('eve').onclick = () => evening(!mixTo);
$('dim').onclick = () => { dimsOn = !dimsOn; $('dim').setAttribute('aria-pressed', dimsOn); buildDims(); dirty = true; };
$('next').onclick = () => { setPlay(false); hideHint(); setStop(stop + 1); }; $('prev').onclick = () => { setPlay(false); hideHint(); setStop(stop - 1); };
$('play').onclick = () => { hideHint(); if (playing) return setPlay(false); setPlay(true); setStop(0); };

// ---------- frame ----------
let zoom = 1;
function lens() {
  // a tall phone screen sees less to the sides, so the lens widens there
  const a = VW / VH; cam.aspect = a; fov = a >= 1.3 ? 58 : Math.min(78, 2 * Math.atan(Math.tan(32 * Math.PI / 180) / Math.max(a, .62)) * 180 / Math.PI); cam.fov = fov * zoom; cam.updateProjectionMatrix(); dirty = true;
}
// on phones the picture ends where the bottom panel begins
function resize() {
  const h = innerWidth <= 900 ? Math.max($('info').offsetHeight, $('fin').offsetHeight) + $('mtabs').offsetHeight : 0;
  const w = innerWidth, v = Math.max(160, innerHeight - h); if (w === VW && v === VH) return; VW = w; VH = v; $('view').style.height = VH + 'px';
  renderer.setSize(VW, VH); const k = Math.min(devicePixelRatio, 2) * (small ? .7 : .8); mirrors.forEach((m) => m.rt.setSize(VW * k | 0, VH * k | 0)); lens(); if (ready) draw();
}
new ResizeObserver(resize).observe($('info')); new ResizeObserver(resize).observe($('fin'));
addEventListener('resize', resize);
let last = 0;
function step(dt) {
  if (fly) { fly.t = Math.min(1, fly.t + dt / fly.dur); const e = fly.t < .5 ? 4 * fly.t ** 3 : 1 - (-2 * fly.t + 2) ** 3 / 2; cam.position.lerpVectors(fly.a, fly.b, e); yaw = fly.y0 + (fly.y - fly.y0) * e; pitch = fly.p0 + (fly.p - fly.p0) * e; if (fly.t === 1) fly = null; dirty = true; }
  if (keys.size) {
    let sx = 0, sy = 0; keys.forEach((k) => { sx += MOVE[k][0]; sy += MOVE[k][1]; }); const l = Math.hypot(sx, sy) || 1, v = 1.5 * dt / l;
    const nx = cam.position.x + (-Math.sin(yaw) * sy + Math.cos(yaw) * sx) * v, ny = -cam.position.z + (Math.cos(yaw) * sy + Math.sin(yaw) * sx) * v;
    if (free(nx, -cam.position.z)) cam.position.x = nx; if (free(cam.position.x, ny)) cam.position.z = -ny; dirty = true;
  }
  for (const k in {}) { const d = doorTo[k] - doorX[k]; if (d) { doorX[k] = calm || Math.abs(d) < .002 ? doorTo[k] : doorX[k] + d * Math.min(1, dt * 4.5); groups[k].position.z = doorX[k]; dirty = true; } }
  if (U.mixv.value !== mixTo) { const d = mixTo - U.mixv.value; setMix(calm || Math.abs(d) < .02 ? mixTo : U.mixv.value + Math.sign(d) * Math.min(Math.abs(d), dt * 1.1)); }
  if (playing && !fly) { playT += dt; if (playT > 4.5) { playT = 0; if (stop === STOPS.length - 1) setPlay(false); else setStop(stop + 1); } }
}
function draw() {
  dirty = false; cam.rotation.set(pitch, yaw, 0); cam.updateMatrixWorld(); drawMirrors(); renderer.render(scene, cam); placeDims();
  $('me').setAttribute('transform', `translate(${cam.position.x * 100} ${(D + cam.position.z) * 100}) rotate(${-yaw * 180 / Math.PI})`);
}
function frame(t) { const dt = Math.min(.05, (t - last) / 1000); last = t; if (ready) { step(dt); if (dirty) draw(); } if (!window.__hold) requestAnimationFrame(frame); }
window.__room = { setStop: (i) => { setStop(i, true); setMix(mixTo); }, step, draw, flyTo, cam, renderer, EXP, setMix, ready: () => ready };
start().then(() => requestAnimationFrame(frame)).catch((e) => { console.error(e); $('lt').textContent = 'טעינת החדר נכשלה. רעננו את הדף ונסו שוב.'; });

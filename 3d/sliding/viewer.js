// One piece of furniture in 3D: turn it, open its doors and drawers, change its finish. Settings come from window.MODEL3D (see <model>.json).
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
const M = window.MODEL3D, BASE = new URL('.', import.meta.url).href, $ = (id) => document.getElementById(id);
const NAMES = { 'white-german': 'לבן', 3207: 'שמנת', 5600: 'מולבן', 3199: 'שחור', 5728: 'שיטה', 7903: 'בטון בהיר', 7904: 'בטון כהה', 8003: 'שיש לבן', 8005: 'שיש שחור', ...Object.fromEntries(Object.entries(M.finishes || {}).map(([k, f]) => [k, f[0]])) };
const EMBED = new URLSearchParams(location.search).has('embed'); document.documentElement.classList.toggle('embed', EMBED);   // inside the home page: the model and the finishes only
const TINT = { 'white-german': '#fffdf5' };                       // the photo of the white board is slightly violet
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, small = Math.min(innerWidth, innerHeight) < 600;
const want = new URLSearchParams(location.search).get('f'); M.tabs.forEach((t) => { if (t.codes.includes(want)) t.start = want; });      // a finish chosen in the brand's materials library
const [W, H, D] = M.size, pick = {}; M.tabs.forEach((t) => { pick[t.name] = t.start; });

$('t').textContent = M.title; $('d').textContent = M.text; $('spec').innerHTML = M.spec.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
$('links').innerHTML = `<a href="${M.page}" target="_top">לדף הדגם</a>`;

let renderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('lt').textContent = 'הדפדפן הזה לא תומך בתצוגת תלת-ממד. נסו בדפדפן אחר או במכשיר אחר.'; $('bar').remove(); throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.75 : 2)); renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = M.exposure || .86; $('view').append(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, .05, 40); scene.background = new THREE.Color(M.wall).multiplyScalar(.75);

// ---------- loading ----------
let done = 0, total = 0; const tick = (p) => { total++; return p.then((r) => { done++; $('bar').firstChild.style.width = 100 * done / total + '%'; return r; }); };
const TL = new THREE.TextureLoader(), cache = {}, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
const tex = (n, rep) => cache[n] ||= TL.loadAsync(BASE + n + '.webp').then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = aniso; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.repeat.set(rep, rep); return t; });
const light = (n) => TL.loadAsync(BASE + n + '.webp').then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.channel = 1; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; });
const chunk = THREE.ShaderChunk.lights_fragment_maps.replace('lightMapTexel.rgb * lightMapIntensity', 'lightMapTexel.rgb * lightMapIntensity * PI').replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
const SPEC = {
  floor: { c: '#efe6d9', r: .5 }, wall: { c: M.wall, r: .95 }, body: { r: .55, e: .45 }, front: { r: .55, e: .45 }, inner: { c: '#F3F2F0', r: .6 }, trim: { c: '#F2EFE9', r: .55 }, black: { c: '#242323', r: .45 }, metal: { c: '#6d6660', r: .36, m: .9 }, silver: { c: '#efeeea', r: .16, m: 1, e: 2.6, g: '#45443f' }, gold: { c: '#c9a24e', r: .4, m: .6 }, brass: { c: '#c49a6c', r: .32, m: .85 },
  leaf: { c: '#5c8a45', r: .6, two: 1 }, linen: { c: '#f1ede6', r: 1, two: 1 }, paper: { c: '#e3e1dc', r: .95, two: 1 }, sand: { c: '#c7b299', r: 1, two: 1 }, grey: { c: '#b4b4b4', r: .9, two: 1 }, b1: { c: '#481518', r: .6 }, b2: { c: '#16213a', r: .6 }, b3: { c: '#1b2d22', r: .6 }, b4: { c: '#1c1817', r: .6 }, b5: { c: '#c9bb9d', r: .7 },
  oak: { c: '#8f6a48', r: .6 }, rose: { c: '#c99a98', r: 1, two: 1 }, blue: { c: '#2c3a50', r: 1, two: 1 }, sky: { flat: '#f3f7f8' }, glow: { flat: '#ffe9c4' },
};
SPEC.frame = { ...SPEC.silver };
const groups = {}, parts = {}, pending = [];
function material(name, lm, top) {
  if (name === 'glass') return new THREE.MeshStandardMaterial({ color: '#000', roughness: .05, metalness: 0, transparent: true, blending: THREE.AdditiveBlending, envMapIntensity: 1.6, depthWrite: false });
  if (SPEC[name]?.flat) return new THREE.MeshBasicMaterial({ color: SPEC[name].flat });
  const s = SPEC[name] || { c: '#ccc', r: .8 }, m = new THREE.MeshStandardMaterial({ color: s.c || '#fff', roughness: s.r, metalness: s.m || 0, side: s.two ? THREE.DoubleSide : THREE.FrontSide, lightMap: lm, lightMapIntensity: top, envMapIntensity: s.e ?? .8, emissive: s.g || '#000' });
  if (name === 'floor') pending.push(tex('floor', 1 / 3).then((t) => { m.map = t; }));
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_maps>', chunk); }; return m;
}
function studioLight() {                                       // what the metal and the glass reflect
  const s = new THREE.Scene(), add = (g, c, k, p) => { const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); o.position.set(...p); o.lookAt(0, 0, 0); s.add(o); };
  add(new THREE.SphereGeometry(9, 24, 12), '#8b857d', .55, [0, 0, .001]); add(new THREE.PlaneGeometry(3, 4), '#fff4e4', 7, [-5, 3, 4]); add(new THREE.PlaneGeometry(5, 2.4), '#eef4ff', 2.5, [5, 2, 4]); add(new THREE.PlaneGeometry(9, 9), '#8a6a4a', .6, [0, -4, 0]);
  const g = new THREE.PMREMGenerator(renderer); scene.environment = g.fromScene(s, .03).texture; g.dispose();
}

// ---------- build ----------
let moves = {}, ready = false, dirty = true, VW = 0, VH = 0; const at = {}, to = {};
async function start() {
  const [gltf, info, shell, piece] = await Promise.all([tick(import('./model.js').then((m) => new GLTFLoader().parseAsync(Uint8Array.from(atob(m.default), (c) => c.charCodeAt(0)).buffer, ''))), tick(fetch(BASE + 'scene.json').then((r) => r.json())), tick(light('lm-shell')), tick(light('lm-piece'))]);
  const far = info.room && await light('lm-room');                // the other side of the room, seen only in the mirror
  moves = info.moves; const made = {};
  for (const n of [...gltf.scene.children]) {
    const set = ['shell', 'room'].includes(n.name) ? n.name : 'piece'; groups[n.name] = n; scene.add(n);
    n.traverse((o) => { if (!o.isMesh) return; const k = o.material.name.split('.')[0]; o.material = made[set + k] ||= material(k, { shell, piece, room: far }[set], info.top); (parts[k] ||= new Set()).add(o.material); o.userData.g = n.name.replace('glass_', ''); });
  }
  if (parts.mirror) await mirrors();
  for (const k in moves) at[k] = to[k] = 0;
  studioLight(); await Promise.all([...pending, ...M.tabs.map((t) => finish(t, t.start))].map(tick)); resize(); ready = true; $('load').style.opacity = 0; setTimeout(() => $('load').remove(), 650);
}
async function mirrors() {                                      // a real reflection of the room and of whatever stands before the wardrobe
  const { Reflector } = await import('./vendor/Reflector.js'), list = []; scene.traverse((o) => { if (o.isMesh && parts.mirror.has(o.material)) list.push(o); }); if (groups.room) groups.room.visible = false;
  for (const o of list) {
    o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox, s = b.getSize(new THREE.Vector3()), r = new Reflector(new THREE.PlaneGeometry(s.x, s.y), { textureWidth: small ? 768 : 1024, textureHeight: small ? 1536 : 2048, color: '#bbbdbc', multisample: 4 });
    b.getCenter(r.position); r.userData.g = o.userData.g; const own = r.onBeforeRender.bind(r); r.onBeforeRender = (...a) => { if (groups.room) groups.room.visible = true; own(...a); if (groups.room) groups.room.visible = false; };
    o.parent.add(r); o.removeFromParent();
  }
}
async function finish(tab, code) { pick[tab.name] = code; const t = await tex('f-' + code, 1 / .6); if (pick[tab.name] !== code) return; for (const k of tab.parts) parts[k].forEach((m) => { m.map = t; m.color.set(TINT[code] || '#fff'); m.needsUpdate = true; }); parts.frame?.forEach((m) => { const f = M.frame?.[code]; m.color.set(f || SPEC.silver.c); m.emissive.set(f ? '#000' : SPEC.silver.g); }); dirty = true; }
function place(k) {                                            // blender x, y, z is x, -z, y here
  const m = moves[k], v = at[k];
  for (const g of [groups[k], groups['glass_' + k]]) { if (!g) continue; if (m.s) g.position.x = m.s * v; else if (m.d) g.position.z = m.d * v; else { const a = m.a * v * Math.PI / 180, cx = m.x, cz = -m.y; g.rotation.y = a; g.position.set(cx - (Math.cos(a) * cx + Math.sin(a) * cz), 0, cz - (-Math.sin(a) * cx + Math.cos(a) * cz)); } }
}
const SLIDE = M.slide, opened = () => (SLIDE ? bare : Object.values(to).some(Boolean)); let bare = false;      // sliding doors share their tracks, so they are never all open: the button takes them off instead
function sync() { const o = opened(); $('all').setAttribute('aria-pressed', o); $('all').textContent = SLIDE ? (o ? 'החזרת הדלתות' : 'בלי דלתות') : o ? 'סגירת הכול' : 'פתיחת הכול'; dirty = true; }
function allDoors(on) { if (SLIDE) { bare = on; for (const k in moves) { to[k] = 0; groups[k].visible = !on; } return sync(); } for (const k in to) to[k] = on ? (M.partly?.[k] ?? 1) : 0; sync(); }

// ---------- turning ----------
const V0 = { az: M.view?.az ?? .52, el: M.view?.el ?? .06, z: 1 }; const v = { ...V0 }, C = new THREE.Vector3(0, H * .485, -D / 2); let dist = 5;
function aim() { const r = dist * v.z; cam.position.set(C.x + r * Math.sin(v.az) * Math.cos(v.el), C.y + r * Math.sin(v.el), C.z + r * Math.cos(v.az) * Math.cos(v.el)); if (cam.position.y < .15) cam.position.y = .15; cam.lookAt(C); dirty = true; }
function turn(dx, dy) { const side = cam.aspect > 1.3 ? .95 : 1.25; v.az = THREE.MathUtils.clamp(v.az - dx, -side, side); v.el = THREE.MathUtils.clamp(v.el + dy, -.16, .75); aim(); }
function zoom(k) { v.z = THREE.MathUtils.clamp(v.z * k, .38, 1.15); aim(); }
const el = $('view'), ptr = new Map(); let moved = 0, pinch = 0; const hideHint = () => { $('hint').style.opacity = 0; };
el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) moved = 0; pinch = 0; el.classList.add('drag'); });
el.addEventListener('pointermove', (e) => {
  const o = ptr.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; ptr.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; return; }
  if (moved > 6) { hideHint(); turn(dx * .006, dy * .005); }
});
const up = (e) => { if (!ptr.delete(e.pointerId)) return; if (!ptr.size) el.classList.remove('drag'); if (e.type === 'pointerup' && moved < 7 && !ptr.size) click(e); };
el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', (e) => { e.preventDefault(); zoom(1 + Math.sign(e.deltaY) * .07); }, { passive: false });
el.addEventListener('keydown', (e) => { const s = { ArrowLeft: [-.1, 0], ArrowRight: [.1, 0], ArrowUp: [0, .07], ArrowDown: [0, -.07] }[e.key]; if (s) { e.preventDefault(); turn(...s); } else if (e.key === '+' || e.key === '=') zoom(.9); else if (e.key === '-') zoom(1.1); });
const ray = new THREE.Raycaster();
function click(e) {
  if (!ready) return; const b = el.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / VW * 2 - 1, 1 - (e.clientY - b.top) / VH * 2), cam);
  const h = ray.intersectObjects(Object.values(groups).filter((g) => g.visible), true).find((x) => x.object.userData.g !== 'chair'), k = h && h.object.userData.g; if (!(k in moves)) return; hideHint(); const o = to[k] ? 0 : 1; if (SLIDE) for (const j in to) to[j] = 0; to[k] = o; sync();
}

// ---------- measurements ----------
const dimG = new THREE.Group(); scene.add(dimG); let labels = [], dimsOn = false;
function dims() {
  dimG.clear(); $('dims').innerHTML = ''; labels = []; if (!dimsOn) return; const cm = (x) => Math.round(x * 100), y = H + .07, f = .05, s = M.split, L = [[cm(H), [-W / 2 - .09, 0, f], [-W / 2 - .09, H, f]], [cm(W), [-W / 2, y, f], [W / 2, y, f]], [cm(D), [W / 2 + .07, y, 0], [W / 2 + .07, y, -D]]];
  if (s) for (let i = 1; i < s.length; i++) L.push([cm(s[i] - s[i - 1]), [s[i - 1], .03, f + .1], [s[i], .03, f + .1]]);
  const mt = new THREE.MeshBasicMaterial({ color: M.accent, toneMapped: false });
  for (const [txt, a, b] of L) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), len = d.length(), bar = (p, u, l) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, l, 6), mt); m.position.copy(p); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), u); dimG.add(m); };
    d.normalize(); const mid = A.clone().lerp(B, .5), side = Math.abs(d.y) > .5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); bar(mid, d, len); bar(A, side, .06); bar(B, side, .06);
    const t = document.createElement('span'); t.className = 'dim'; t.textContent = txt + ' ס"מ'; $('dims').append(t); labels.push([t, mid]);
  }
}
const q = new THREE.Vector3();
function draw() { dirty = false; renderer.render(scene, cam); for (const [t, p] of labels) { q.copy(p).project(cam); t.style.transform = `translate(${(q.x + 1) / 2 * VW}px,${(1 - q.y) / 2 * VH}px) translate(-50%,-50%)`; } }

// ---------- controls ----------
let tab = M.tabs[0]; const tabsEl = document.querySelector('.tabs'); if (M.tabs.length === 1) tabsEl.classList.add('one');
tabsEl.innerHTML = M.tabs.map((t, i) => `<button role="tab" data-i="${i}">${t.name}</button>`).join('');
function swatches() {
  tabsEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', M.tabs[b.dataset.i] === tab));
  $('sw').innerHTML = tab.codes.map((c) => `<button data-c="${c}" aria-pressed="${pick[tab.name] === c}" aria-label="${NAMES[c]}" title="${NAMES[c]}" style="background-image:url(${BASE}f-${c}.webp)"></button>`).join(''); $('swn').textContent = NAMES[pick[tab.name]];
}
swatches(); tabsEl.addEventListener('click', (e) => { if (e.target.dataset.i) { tab = M.tabs[e.target.dataset.i]; swatches(); } });
$('sw').addEventListener('click', (e) => { const c = e.target.dataset.c; if (!c || !ready) return; finish(tab, c); swatches(); $('sw').querySelector(`[data-c="${c}"]`).focus({ preventScroll: true }); });
$('all').onclick = () => { hideHint(); allDoors(!opened()); }; $('dim').onclick = () => { dimsOn = !dimsOn; $('dim').setAttribute('aria-pressed', dimsOn); dims(); dirty = true; };
function resize() {
  const b = $('stage').getBoundingClientRect(); if (b.width === VW && b.height === VH) return; VW = b.width; VH = b.height; renderer.setSize(VW, VH); cam.aspect = VW / VH; cam.updateProjectionMatrix();
  const k = Math.tan(cam.fov * Math.PI / 360); dist = Math.max((H * .5 + .24) / k, (W * .5 + .3) / k / cam.aspect) + D / 2; aim(); if (ready) draw();
}
new ResizeObserver(resize).observe($('stage'));
let last = 0;
function step(dt) { for (const k in at) { const d = to[k] - at[k]; if (d) { at[k] = calm || Math.abs(d) < .003 ? to[k] : at[k] + d * Math.min(1, dt * 5); place(k); dirty = true; } } }
function frame(t) { const dt = Math.min(.05, (t - last) / 1000); last = t; if (ready) { step(dt); if (dirty) draw(); } if (!window.__hold) requestAnimationFrame(frame); }
window.__m = { ready: () => ready, v, aim, draw, allDoors, step, to, at, place, renderer, cam, H };
if (SLIDE) { $('all').textContent = 'בלי דלתות'; $('hint').textContent = 'גוררים כדי לסובב, לוחצים על דלת כדי להזיז'; }
start().then(() => requestAnimationFrame(frame)).catch((e) => { console.error(e); $('lt').textContent = 'טעינת הדגם נכשלה. רעננו את הדף ונסו שוב.'; });

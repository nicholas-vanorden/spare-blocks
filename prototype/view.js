// Draws a game state and animates moves. Knows nothing about winning or losing.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.min.js';
import { cells, rolled } from './rules.js';

const col = { tile: 0xfff3d6, tile2: 0xf7e3b5, side: 0x9c5a3c, pit: 0x7a3f4a, pitDeep: 0x43203a, block: 0xd3224a, loose: 0xff8fa6,
  sunk: 0xa81c40, wall: 0x5b2a4a, steel: 0xeaf2f7, blue: 0x1c63d6, goal: 0x2a1430, ring: 0xd3224a };
const mats = {}, mat = (c, o = {}) => mats[c + JSON.stringify(o)] ||= new THREE.MeshStandardMaterial({ color: c, roughness: .62, ...o });

function cubeGeo() {
  const r = .4, s = new THREE.Shape(); s.moveTo(-r, -r); s.lineTo(r, -r); s.lineTo(r, r); s.lineTo(-r, r); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: .8, bevelEnabled: true, bevelSize: .085, bevelThickness: .085, bevelSegments: 3 });
  g.translate(0, 0, -.4); return g;
}

export class View {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(28, 1, .1, 200);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xe0a060, 1.7));
    const sun = this.sun = new THREE.DirectionalLight(0xfff4e0, 2.5);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .02;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, far: 40 });
    this.scene.add(sun, sun.target);
    this.board = new THREE.Group(); this.live = new THREE.Group(); this.scene.add(this.board, this.live);
    this.cube = cubeGeo(); this.unit = new THREE.BoxGeometry(1, 1, 1);
    this.still = matchMedia('(prefers-reduced-motion:reduce)');
    // Phones can drop the graphics context; the scene is rebuilt from state when it returns.
    canvas.addEventListener('webglcontextlost', e => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => this.s && this.build(this.s));
  }
  box(g, c, x, y, z, w, h, d, o) {
    const m = new THREE.Mesh(this.unit, mat(c, o)); m.position.set(x, y, z); m.scale.set(w, h, d);
    m.castShadow = !o?.transparent; m.receiveShadow = true; g.add(m); return m;
  }
  load(lv) {
    this.lv = lv;
    this.sun.position.set(lv.w / 2 - 5, 13, lv.h / 2 + 4); this.sun.target.position.set(lv.w / 2, 0, lv.h / 2);
    const t = document.createElement('canvas'); t.width = t.height = 128;
    const c = t.getContext('2d'); c.fillStyle = '#d3224a'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#fff3d6';
    const n = lv.goal, h = 22, y0 = 64 - (n * h + (n - 1) * 8) / 2;
    for (let i = 0; i < n; i++) c.fillRect(38, y0 + i * (h + 8), 52, h);
    this.lid?.map.dispose(); this.lid?.dispose();
    const map = new THREE.CanvasTexture(t); map.colorSpace = THREE.SRGBColorSpace;
    this.lid = new THREE.MeshStandardMaterial({ map, roughness: .6 });
    this.fit();
  }
  fit() {
    const { lv, cam, r } = this, el = r.domElement, W = el.clientWidth, H = el.clientHeight;
    if (!lv || !W || !H) return;
    r.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix();
    const dir = new THREE.Vector3(.26, 1.25, 1).normalize(), mid = new THREE.Vector3(lv.w / 2, 0, lv.h / 2), p = new THREE.Vector3();
    for (let d = 6; d < 90; d += .4) {
      cam.position.copy(mid).addScaledVector(dir, d); cam.lookAt(mid); cam.updateMatrixWorld();
      let ok = true;
      for (const x of [0, lv.w]) for (const z of [0, lv.h]) for (const y of [-.6, 1.6]) {
        p.set(x, y, z).project(cam); if (Math.abs(p.x) > .95 || Math.abs(p.y) > .93) ok = false;
      }
      if (ok) break;
    }
    this.draw();
  }
  draw() { this.r.render(this.scene, this.cam); }

  piece(b, c = col.block, y = 0) {
    const g = new THREE.Group();
    for (let k = 0; k < b.L; k++) {
      const m = new THREE.Mesh(this.cube, mat(c, { roughness: .42 })), up = b.o === 'S' ? k : 0;
      m.position.set(b.x + .5 + (b.o === 'X' ? k : 0), y + .5 + up, b.y + .5 + (b.o === 'Y' ? k : 0));
      m.castShadow = m.receiveShadow = true; g.add(m);
    }
    return g;
  }

  build(s, hideBlock) {
    this.s = s; this.board.clear(); this.live.clear();
    const { lv, board: g } = this, pitAt = (x, y) => /[1-9]/.test(lv.grid[y * lv.w + x] || '.') && x >= 0 && x < lv.w;
    const down = new Set(s.loose); if (s.b && !hideBlock) for (const [x, y] of cells(s.b)) down.add(y * lv.w + x);
    for (let y = 0; y < lv.h; y++) for (let x = 0; x < lv.w; x++) {
      const i = y * lv.w + x, c = lv.grid[i], X = x + .5, Z = y + .5;
      if (c === '.') continue;
      if (/[1-9]/.test(c) || c === 'G') {
        const goal = c === 'G', d = goal ? lv.goal : +c, wallC = goal ? col.goal : col.pit;
        this.box(g, goal ? col.goal : d > 1 ? col.pitDeep : 0x64303f, X, -d - .05, Z, 1, .1, 1);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (goal || !pitAt(x + dx, y + dy)) {
          this.box(g, wallC, X + dx * .47, -d / 2 - .02, Z + dy * .47, dx ? .06 : 1, d, dy ? .06 : 1);
          this.box(g, goal ? col.ring : col.side, X + dx * .46, .005, Z + dy * .46, dx ? .08 : 1, .05, dy ? .08 : 1);
        }
        if (goal && s.b?.L !== lv.goal && s.status !== 'won') {
          const m = new THREE.Mesh(this.unit, this.lid); m.scale.set(.86, .08, .86); m.position.set(X, -.05, Z); m.receiveShadow = true; g.add(m);
        }
        if (!goal) for (let k = -d; k < s.pits[i]; k++) g.add(this.piece({ x, y, o: 'S', L: 1 }, col.sunk, k));
        continue;
      }
      if (c === 'W') { const h = lv.grid.includes('T') ? 1.4 : .8; this.box(g, col.wall, X, h / 2 - .22, Z, 1, h + .44, 1); continue; }
      this.box(g, (x + y) % 2 ? col.tile : col.tile2, X, -.06, Z, .97, .12, .97);
      this.box(g, col.side, X, -.28, Z, .97, .32, .97);
      if (c === 'T') this.box(g, col.wall, X, 1.27, Z, 1, .26, 1, { transparent: true, opacity: .62, depthWrite: false });
      const grp = c.toLowerCase();
      if (c === 'a' || c === 'b') {
        const on = down.has(i) || s.open.includes(grp);
        this.box(g, col.blue, X, on ? .01 : .035, Z, .7, on ? .03 : .08, .7);
        this.box(g, 0xffffff, X, on ? .03 : .08, Z, .3, .02, .3);
      }
      if (c === 'A' || c === 'B') {
        if (s.open.includes(grp)) this.box(g, col.blue, X, .01, Z, .3, .03, .97);
        else for (const k of [-.32, 0, .32]) this.box(g, col.blue, X, .55, Z + k, .2, 1.1, .2);
      }
    }
    for (const id of lv.blade) {
      const [x, y, k] = id.split(',').map((v, n) => n < 2 ? +v : v), v = k === 'v';
      const sh = new THREE.Shape([new THREE.Vector2(-.07, 0), new THREE.Vector2(.07, 0), new THREE.Vector2(0, .72)]);
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .96, bevelEnabled: false }), mat(col.steel, { roughness: .3, emissive: 0x8fa3b0, emissiveIntensity: .45 }));
      if (v) m.position.set(x + 1, 0, y + .02); else { m.rotation.y = Math.PI / 2; m.position.set(x + .02, 0, y + 1); }
      m.castShadow = true; g.add(m);
      this.box(g, 0x2a1430, v ? x + 1 : x + .5, .02, v ? y + .5 : y + 1, v ? .24 : .98, .05, v ? .98 : .24);
    }
    for (const i of s.loose) g.add(this.piece({ x: i % lv.w, y: Math.floor(i / lv.w), o: 'S', L: 1 }, col.loose));
    if (s.b && !hideBlock) this.live.add(this.piece(s.b));
    this.draw();
  }

  tween(ms, fn) {
    if (this.still.matches) { fn(1); this.draw(); return Promise.resolve(); }
    return new Promise(done => {
      const t0 = performance.now();
      const step = () => { const t = Math.min(1, (performance.now() - t0) / ms); fn(t); this.draw(); t < 1 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    });
  }

  // Swing the block around its bottom edge. amount < 1 is the nudge of a refused move.
  async roll(b, dir, amount = 1) {
    const w = b.o === 'X' ? b.L : 1, h = b.o === 'Y' ? b.L : 1, piv = new THREE.Group(), m = this.piece(b);
    piv.position.set(dir === 'R' ? b.x + w : b.x, 0, dir === 'D' ? b.y + h : b.y);
    m.position.copy(piv.position).negate(); piv.add(m); this.live.clear(); this.live.add(piv);
    const ax = dir === 'L' || dir === 'R' ? 'z' : 'x', sign = dir === 'R' || dir === 'U' ? -1 : 1;
    if (amount < 1) await this.tween(130, t => { piv.rotation[ax] = sign * amount * Math.sin(t * Math.PI); });
    else await this.tween(170, t => { piv.rotation[ax] = sign * Math.PI / 2 * t * t * (3 - 2 * t); });
  }

  async play(s0, res, dir) {
    const { state: s, events } = res, has = t => events.some(e => e.t === t);
    if (dir !== 'swap') await this.roll(s0.b, dir);
    const drops = events.filter(e => ['sunk', 'lost', 'won'].includes(e.t));
    if (drops.length) {
      const gone = drops.some(e => e.b === s.b) || has('spawn') || !s.b;
      this.build({ ...s, pits: s0.pits }, gone);
      const ms = drops.map(e => {
        const m = this.piece(e.b); this.live.add(m);
        const dist = e.t === 'lost' ? 14 : e.t === 'won' ? this.lv.goal : Math.min(...cells(e.b).map(([x, y]) => -s0.pits[y * this.lv.w + x]));
        return [m, dist];
      });
      await this.tween(has('lost') ? 420 : 300, t => ms.forEach(([m, d]) => { m.position.y = -d * t * t; }));
      if (s.status === 'won') return;
    }
    this.build(s);
    if (has('spawn')) { const m = this.live.children[0]; await this.tween(280, t => { m.position.y = 6 * (1 - t) ** 2; }); }
    else if (has('stick') || has('cut') || has('swap')) {
      const m = this.live.children[0]; await this.tween(160, t => { m.position.y = .22 * Math.sin(t * Math.PI); });
    }
  }
}

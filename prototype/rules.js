// Game rules. No rendering, no DOM: every move is an exact state change.
//
// Map characters
//   .  empty space (blocks that touch it are lost)     #  floor
//   S  start            G  goal hole (needs level.goal length)
//   1 2 3  pit of that depth                           W  wall
//   T  floor under a low ceiling (nothing may stand)   c  loose sticky cube
//   a b  switches (a group latches open when ALL its switches are down at once)
//   A B  gate of that group
// level.blades: [x, y, 'v'] sits between (x,y) and (x+1,y)
//               [x, y, 'h'] sits between (x,y) and (x,y+1)
//
// Block: {x, y, o, L}. x,y = lowest cell; o = 'S' standing, 'X' or 'Y' lying; L = length.

export const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };

export function parse(def) {
  const w = Math.max(...def.map.map(r => r.length)), h = def.map.length;
  const lv = { ...def, w, h, grid: [], blade: new Set(), groups: {} };
  const pits = {}, loose = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = def.map[y][x] || '.', i = y * w + x;
    lv.grid[i] = c;
    if (c === 'S') lv.start = { x, y };
    if (c === 'c') { loose.push(i); lv.grid[i] = '#'; }
    if (c >= '1' && c <= '9') pits[i] = -c;
    if (c === 'a' || c === 'b') (lv.groups[c] ||= []).push(i);
  }
  for (const [x, y, k] of def.blades || []) lv.blade.add(`${x},${y},${k}`);
  // level: height per pit cell. Negative = still open, 0 = flush, positive = sticks up as a wall.
  lv.initial = { b: { ...lv.start, o: 'S', L: 2 }, left: def.blocks, pits, loose, open: [], alt: [], status: 'play' };
  return lv;
}

export const cells = b => Array.from({ length: b.o === 'S' ? 1 : b.L }, (_, k) =>
  b.o === 'Y' ? [b.x, b.y + k] : [b.x + k, b.y]);

export function rolled(b, dir) {
  const { x, y, o, L } = b, n = o === 'X' ? L : 1, m = o === 'Y' ? L : 1;
  if (dir === 'L' || dir === 'R') {
    const no = o === 'S' ? 'X' : o === 'X' ? 'S' : 'Y', len = no === 'X' ? L : 1;
    return { x: dir === 'R' ? x + n : x - len, y, o: L === 1 ? 'S' : no, L };
  }
  const no = o === 'S' ? 'Y' : o === 'Y' ? 'S' : 'X', len = no === 'Y' ? L : 1;
  return { x, y: dir === 'D' ? y + m : y - len, o: L === 1 ? 'S' : no, L };
}

const at = (lv, x, y) => x < 0 || y < 0 || x >= lv.w || y >= lv.h ? '.' : lv.grid[y * lv.w + x];
const bladeBetween = (lv, x, y, dx, dy) =>
  dx ? lv.blade.has(`${dx > 0 ? x : x - 1},${y},v`) : lv.blade.has(`${x},${dy > 0 ? y : y - 1},h`);

function solid(lv, s, x, y) {
  const c = at(lv, x, y), i = y * lv.w + x;
  return c === 'W' || (c >= 'A' && c <= 'B' && !s.open.includes(c.toLowerCase())) ||
    (c !== '.' && (s.pits[i] > 0 || s.loose.includes(i)));
}

// Why a roll is refused, or null if it is allowed.
export function blocked(lv, s, dir) {
  const [dx, dy] = DIRS[dir], b = s.b, t = rolled(b, dir), from = cells(b), to = cells(t);
  for (const [x, y] of from)
    if (!from.some(c => c[0] === x + dx && c[1] === y + dy) && bladeBetween(lv, x, y, dx, dy)) return 'blade';
  if (to.some(([x, y]) => solid(lv, s, x, y))) return 'solid';
  if (b.L > 1 && (b.o === 'S' || t.o === 'S') && [...from, ...to].some(([x, y]) => at(lv, x, y) === 'T')) return 'ceiling';
  return null;
}

// Does a piece rest, sink into a pit, or fall off? Sinking changes s.pits.
function settle(lv, s, b) {
  const cs = cells(b), idx = cs.map(([x, y]) => y * lv.w + x);
  if (cs.some(([x, y]) => at(lv, x, y) === '.')) return 'lost';
  if (!idx.every(i => s.pits[i] < 0)) return 'rest';
  s.pits = { ...s.pits };
  if (b.o === 'S') s.pits[idx[0]] += b.L;
  else { const top = Math.max(...idx.map(i => s.pits[i])) + 1; for (const i of idx) s.pits[i] = top; }
  return 'sunk';
}

function attach(lv, s, ev) {
  for (let again = true; again;) {
    again = false;
    const b = s.b, cs = cells(b), first = cs[0], last = cs.at(-1), tries = [];
    if (b.o === 'X' || b.L === 1) tries.push([...last, 1, 0, 'X'], [...first, -1, 0, 'X']);
    if (b.o === 'Y' || b.L === 1) tries.push([...last, 0, 1, 'Y'], [...first, 0, -1, 'Y']);
    if (b.o === 'S' && b.L > 1) return;
    for (const [x, y, dx, dy, o] of tries) {
      const nx = x + dx, ny = y + dy, i = ny * lv.w + nx;
      if (nx < 0 || nx >= lv.w || !s.loose.includes(i) || bladeBetween(lv, x, y, dx, dy)) continue;
      s.loose = s.loose.filter(j => j !== i);
      s.b = { x: Math.min(b.x, nx), y: Math.min(b.y, ny), o, L: b.L + 1 };
      ev.push({ t: 'stick', cell: [nx, ny] });
      again = true; break;
    }
  }
}

function finish(lv, s, ev) {
  const down = new Set(s.loose);
  if (s.b) for (const [x, y] of cells(s.b)) down.add(y * lv.w + x);
  for (const g in lv.groups) if (!s.open.includes(g) && lv.groups[g].every(i => down.has(i))) {
    s.open = [...s.open, g].sort(); ev.push({ t: 'open', g });
  }
}

function lose(lv, s, ev) {
  s.left--; s.alt = [];
  if (s.left > 0 && !solid(lv, s, lv.start.x, lv.start.y)) { s.b = { ...lv.start, o: 'S', L: 2 }; ev.push({ t: 'spawn' }); }
  else { s.b = null; s.status = 'out'; }
}

// Returns {state, events} or null when the move is refused.
export function move(lv, s0, dir) {
  if (s0.status !== 'play') return null;
  if (dir === 'swap') return swap(lv, s0);
  if (blocked(lv, s0, dir)) return null;
  const s = { ...s0, loose: [...s0.loose], alt: [] }, ev = [], t = rolled(s.b, dir);

  // Cut wherever the landed block lies across a blade.
  const cs = cells(t), parts = [[cs[0]]];
  for (let k = 1; k < cs.length; k++) {
    const [px, py] = cs[k - 1], [x, y] = cs[k];
    if (bladeBetween(lv, px, py, x - px, y - py)) parts.push([]);
    parts.at(-1).push(cs[k]);
  }
  s.b = t;
  if (parts.length > 1) {
    const pcs = parts.map(p => ({ x: p[0][0], y: p[0][1], o: p.length === 1 ? 'S' : t.o, L: p.length }));
    s.b = pcs.reduce((a, p) => p.L > a.L ? p : a);
    ev.push({ t: 'cut' });
    for (const p of pcs) if (p !== s.b) {
      const r = settle(lv, s, p);
      if (r === 'rest') { for (const [x, y] of cells(p)) s.loose.push(y * lv.w + x); s.alt.push(p); }
      else ev.push({ t: r, b: p });
    }
    s.loose.sort((a, b) => a - b);
  }

  if (s.b.o === 'S' && s.b.L === lv.goal && at(lv, s.b.x, s.b.y) === 'G') {
    s.status = 'won'; ev.push({ t: 'won', b: s.b });
    return { state: s, events: ev, landed: t };
  }
  const r = settle(lv, s, s.b);
  if (r === 'rest') { attach(lv, s, ev); finish(lv, s, ev); }
  else { ev.push({ t: r, b: s.b }); lose(lv, s, ev); finish(lv, s, ev); }
  return { state: s, events: ev, landed: t };
}

// Right after a cut you may take control of the other piece instead.
function swap(lv, s0) {
  if (!s0.alt.length) return null;
  const s = { ...s0 }, ev = [{ t: 'swap' }], p = s.alt[0], id = c => c[1] * lv.w + c[0], take = cells(p).map(id);
  s.loose = [...s.loose.filter(i => !take.includes(i)), ...cells(s.b).map(id)].sort((a, b) => a - b);
  s.alt = [...s.alt.slice(1), s.b]; s.b = p;
  const L = p.L; attach(lv, s, ev); if (s.b.L !== L) s.alt = [];
  finish(lv, s, ev);
  return { state: s, events: ev };
}

export const key = s => JSON.stringify([s.b && [s.b.x, s.b.y, s.b.o, s.b.L], s.left, s.pits, s.loose, s.open, s.alt.map(p => [p.x, p.y, p.L]), s.status]);

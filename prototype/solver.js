// Breadth-first search over game states: shortest solution, or proof that none exists.
import { move, key } from './rules.js';

// Returns {path, seen}. path = list of moves, null = unsolvable, undefined = gave up at the cap.
export function solve(lv, from = lv.initial, cap = 200000) {
  if (from.status === 'won') return { path: [], seen: 1 };
  const seen = new Set([key(from)]);
  let layer = [{ s: from, p: null, d: '' }];
  while (layer.length) {
    const next = [];
    for (const n of layer) for (const d of ['U', 'D', 'L', 'R', 'swap']) {
      const r = move(lv, n.s, d);
      if (!r || r.state.status === 'out') continue;
      const m = { s: r.state, p: n, d };
      if (r.state.status === 'won') {
        const path = []; for (let q = m; q.p; q = q.p) path.unshift(q.d);
        return { path, seen: seen.size };
      }
      const k = key(r.state);
      if (!seen.has(k)) { seen.add(k); next.push(m); }
    }
    if (seen.size > cap) return { path: undefined, seen: seen.size };
    layer = next;
  }
  return { path: null, seen: seen.size };
}

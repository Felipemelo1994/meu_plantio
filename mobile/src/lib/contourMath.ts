// Cópia de web/src/lib/contourMath.ts (mesma matemática das curvas de nível do painel web).
/**
 * Curvas de nível a partir de uma grade de altitudes (marching squares).
 * Puro, sem DOM: no app roda em lib/contours.ts.
 *
 * As coordenadas de saída ficam em "pixels da grade": x de 0 a w-1, y de 0 a h-1.
 */

export interface ContourLine {
  /** Altitude da curva, em metros. */
  ele: number;
  /** Curva mestra (mais grossa, a cada `majorEvery` intervalos). */
  major: boolean;
  /** Pontos em sequência: [x0, y0, x1, y1, ...]. */
  points: number[];
}

/** Desfoque de caixa separável. Duas passadas dão quase um gaussiano: tira o serrilhado do modelo de terreno. */
export function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  if (r < 1) return src;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const norm = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * norm;
      acc += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc * norm;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/*
 * Segmentos de cada caso. Bits dos cantos acima da curva: sup. esq. 8, sup. dir. 4, inf. dir. 2, inf. esq. 1.
 * Lados da célula: 0 topo, 1 direita, 2 base, 3 esquerda. Os casos 5 e 10 (sela) dependem do centro.
 */
const CASES: number[][] = [[], [3, 2], [2, 1], [3, 1], [0, 1], [], [0, 2], [0, 3], [0, 3], [0, 2], [], [0, 1], [3, 1], [2, 1], [3, 2], []];
const SADDLE_CUT_TL_BR = [3, 0, 2, 1]; // separa os cantos sup. esq. e inf. dir.
const SADDLE_CUT_TR_BL = [0, 1, 3, 2]; // separa os cantos sup. dir. e inf. esq.

/**
 * Traça as curvas de `interval` em `interval` metros. `valid` (opcional) marca os pontos com dado:
 * células que tocam um ponto sem dado ficam de fora.
 */
export function contourLines(
  g: Float32Array,
  w: number,
  h: number,
  interval: number,
  majorEvery: number,
  valid?: Uint8Array,
): ContourLine[] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < g.length; i++) {
    const v = g[i];
    if (valid && !valid[i]) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const kMin = Math.floor(lo / interval) + 1;
  const kMax = Math.floor(hi / interval);
  if (!(kMax >= kMin)) return [];

  // Cada cruzamento de curva com um lado de célula vira um nó: (nível, lado). Lados vizinhos se ligam.
  const E = w * h * 2;
  const adj = new Map<number, number[]>();
  const link = (a: number, b: number) => {
    const na = adj.get(a);
    if (na) na.push(b);
    else adj.set(a, [b]);
    const nb = adj.get(b);
    if (nb) nb.push(a);
    else adj.set(b, [a]);
  };
  const edges = [0, 0, 0, 0];

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const i = y * w + x;
      if (valid && !(valid[i] && valid[i + 1] && valid[i + w] && valid[i + w + 1])) continue;
      const tl = g[i];
      const tr = g[i + 1];
      const br = g[i + w + 1];
      const bl = g[i + w];
      const cmin = Math.min(tl, tr, br, bl);
      const cmax = Math.max(tl, tr, br, bl);
      const k0 = Math.floor(cmin / interval) + 1;
      const k1 = Math.floor(cmax / interval);
      if (k1 < k0) continue;
      edges[0] = i * 2; // topo: lado horizontal (x, y)
      edges[1] = (i + 1) * 2 + 1; // direita: lado vertical (x + 1, y)
      edges[2] = (i + w) * 2; // base: lado horizontal (x, y + 1)
      edges[3] = i * 2 + 1; // esquerda: lado vertical (x, y)
      for (let k = k0; k <= k1; k++) {
        const t = k * interval;
        const c = (tl >= t ? 8 : 0) | (tr >= t ? 4 : 0) | (br >= t ? 2 : 0) | (bl >= t ? 1 : 0);
        const base = (k - kMin) * E;
        let segs = CASES[c];
        if (c === 5 || c === 10) {
          const centerAbove = (tl + tr + br + bl) / 4 >= t;
          segs = (c === 5) === centerAbove ? SADDLE_CUT_TL_BR : SADDLE_CUT_TR_BL;
        }
        for (let s = 0; s < segs.length; s += 2) link(base + edges[segs[s]], base + edges[segs[s + 1]]);
      }
    }
  }

  const point = (key: number, out: number[]) => {
    const level = Math.floor(key / E);
    const e = key - level * E;
    const t = (level + kMin) * interval;
    const i = e >> 1;
    const x = i % w;
    const y = (i - x) / w;
    if ((e & 1) === 0) out.push(x + (t - g[i]) / (g[i + 1] - g[i]), y);
    else out.push(x, y + (t - g[i]) / (g[i + w] - g[i]));
  };

  const visited = new Set<number>();
  const lines: ContourLine[] = [];
  const walk = (start: number) => {
    const keys = [start];
    visited.add(start);
    let cur = start;
    for (;;) {
      let next = -1;
      for (const n of adj.get(cur)!) {
        if (!visited.has(n)) {
          next = n;
          break;
        }
      }
      if (next === -1) {
        if (keys.length > 2 && adj.get(cur)!.includes(start)) keys.push(start); // anel fechado
        break;
      }
      visited.add(next);
      keys.push(next);
      cur = next;
    }
    if (keys.length < 2) return;
    const raw: number[] = [];
    for (const k of keys) point(k, raw);
    const k = Math.floor(start / E) + kMin;
    lines.push({ ele: k * interval, major: k % majorEvery === 0, points: raw });
  };
  // Primeiro as linhas abertas (que saem pela borda da grade), depois os anéis.
  for (const [key, nb] of adj) if (nb.length === 1 && !visited.has(key)) walk(key);
  for (const key of adj.keys()) if (!visited.has(key)) walk(key);
  return lines;
}

/** Comprimento de uma linha em pixels da grade. */
export function lineLength(points: number[]) {
  let len = 0;
  for (let i = 2; i < points.length; i += 2) len += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  return len;
}

/** Douglas-Peucker: tira pontos que não mudam o desenho (tolerância em pixels da grade). */
export function simplify(points: number[], tolerance: number): number[] {
  const n = points.length / 2;
  if (n <= 2) return points;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  const tol2 = tolerance * tolerance;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = points[a * 2];
    const ay = points[a * 2 + 1];
    const dx = points[b * 2] - ax;
    const dy = points[b * 2 + 1] - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let worstD = tol2;
    for (let i = a + 1; i < b; i++) {
      const px = points[i * 2] - ax;
      const py = points[i * 2 + 1] - ay;
      let d: number;
      if (len2 === 0) d = px * px + py * py;
      else {
        const cross = px * dy - py * dx;
        d = (cross * cross) / len2;
      }
      if (d > worstD) {
        worst = i;
        worstD = d;
      }
    }
    if (worst !== -1) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1]);
  return out;
}

/** Uma passada de Chaikin: arredonda os cantos. Linhas abertas mantêm as pontas. */
export function smooth(points: number[]): number[] {
  const n = points.length / 2;
  if (n < 3) return points;
  const closed = points[0] === points[points.length - 2] && points[1] === points[points.length - 1];
  const out: number[] = closed ? [] : [points[0], points[1]];
  for (let i = 0; i < n - 1; i++) {
    const x0 = points[i * 2];
    const y0 = points[i * 2 + 1];
    const x1 = points[i * 2 + 2];
    const y1 = points[i * 2 + 3];
    out.push(0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1, 0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1);
  }
  if (closed) out.push(out[0], out[1]);
  else out.push(points[points.length - 2], points[points.length - 1]);
  return out;
}

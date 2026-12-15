import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/*
 * Base das animações dos gráficos: um tween por requestAnimationFrame (easing cúbico de saída)
 * que parte do zero ao montar e, depois, sai do valor atual para o novo quando os dados mudam
 * (ex.: troca de período). Respeita "reduzir movimento" do sistema.
 */

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3);

/**
 * Anima uma lista de números até `target`.
 * `stagger` atrasa cada item em relação ao anterior (ms), para as entradas em cascata.
 */
export function useTween(target: number[], { duration = 1100, delay = 0, stagger = 0 } = {}): number[] {
  const key = target.join('|');
  const [vals, setVals] = useState<number[]>(() => target.map(() => 0));
  const current = useRef<number[]>(vals);

  useEffect(() => {
    const from = current.current;
    const to = key ? key.split('|').map(Number) : [];
    if (prefersReducedMotion()) {
      current.current = to;
      setVals(to);
      return;
    }
    let raf = 0;
    let t0 = 0;
    const step = (t: number) => {
      if (!t0) t0 = t;
      let done = true;
      const v = to.map((x, i) => {
        const k = Math.min(1, Math.max(0, (t - t0 - delay - i * stagger) / duration));
        if (k < 1) done = false;
        const f = from[i] ?? 0;
        return f + (x - f) * easeOutCubic(k);
      });
      current.current = v;
      setVals(v);
      if (!done) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [key, duration, delay, stagger]);

  return target.map((_, i) => vals[i] ?? 0);
}

/** Largura do elemento, acompanhando redimensionamentos (os gráficos desenham em pixels reais). */
export function useWidth<T extends HTMLElement>(initial = 480) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.round(el.getBoundingClientRect().width));
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Curva suave que não passa do valor dos pontos (monotônica, Fritsch–Carlson). */
export function smoothPath(pts: [number, number][]) {
  const n = pts.length;
  if (!n) return '';
  if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0] || 1;
    m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i];
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      t[i] = tau * a * m[i];
      t[i + 1] = tau * b * m[i];
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = dx[i] / 3;
    d += ` C${x0 + h},${y0 + t[i] * h} ${x1 - h},${y1 - t[i + 1] * h} ${x1},${y1}`;
  }
  return d;
}

/** Escala "redonda" para o eixo: [0, passo, 2·passo, …] até cobrir `max`. */
export function niceTicks(max: number, count = 4) {
  const raw = Math.max(max, 1) / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? raw;
  const top = Math.max(step, Math.ceil(Math.max(max, 1) / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return { ticks, top };
}

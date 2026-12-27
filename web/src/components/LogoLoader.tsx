import type { CSSProperties } from 'react';
import bodySrc from '../assets/splash/logo-body.png';
import { ART, BRUSH, BRUSH_LENGTH, LEAVES, SPIRAL_CENTER } from './splash/logoArt';

/*
 * O indicador de carregamento do site, a mesma flor do app (mobile/src/components/LogoRefresh.tsx): ao aparecer, o
 * logo se forma do miolo para fora (o pincel desenha a espiral e as folhas brotam quando ele passa por elas) já
 * girando, e segue girando enquanto carrega. Sai numa cor só: a do texto em volta (`currentColor`), verde por
 * padrão. É só CSS: os tempos de cada trecho do pincel e de cada folha saem da mesma conta do app.
 */

/** Tempo para a flor se formar (ms). */
const FORM_MS = 900;
/** Parte da formação em que o pincel desenha o corpo; no resto, as últimas folhas terminam de brotar. */
const DRAW = 0.85;

/** Inverso da curva da formação (sai rápido e assenta): em que instante (ms) ela chega a `p` (0 a 1). */
function timeAt(p: number) {
  const x = 1 - Math.sqrt(1 - Math.min(1, Math.max(0, p)));
  return Math.round(x * FORM_MS);
}
/** Atraso e duração de um trecho da formação, de `from` a `to` (0 a 1). */
function timing(from: number, to: number): CSSProperties {
  const start = timeAt(from);
  return { animationDelay: `${start}ms`, animationDuration: `${Math.max(1, timeAt(to) - start)}ms` };
}

const STROKES = BRUSH.map((seg) => ({
  seg,
  style: timing((DRAW * seg.start) / BRUSH_LENGTH, (DRAW * (seg.start + seg.len)) / BRUSH_LENGTH),
}));
const FILL = timing(DRAW, DRAW + 0.05);
const LEAF_TIMING = LEAVES.map((leaf) => timing(DRAW * leaf.at, DRAW * leaf.at + (1 - DRAW)));

export function LogoLoader({ size = 44, color, className = '' }: { size?: number; color?: string; className?: string }) {
  const u = size / ART;
  return (
    <span className={`logo-loader ${className}`} style={{ width: size, height: size, color }} aria-hidden="true">
      <span className="logo-loader-turn">
        {/* O pincel pinta na cor; o formato do corpo do logo (a transparência da imagem) recorta a pintura */}
        <svg className="logo-loader-body" viewBox={`0 0 ${ART} ${ART}`} style={{ maskImage: `url(${bodySrc})`, WebkitMaskImage: `url(${bodySrc})` }}>
          {STROKES.map(({ seg, style }) => (
            <path
              key={seg.start}
              className="logo-loader-stroke"
              d={seg.d}
              pathLength={100}
              strokeWidth={seg.w}
              style={style}
            />
          ))}
          <rect className="logo-loader-fill" width={ART} height={ART} style={FILL} />
        </svg>
        {LEAVES.map((leaf, i) => {
          // A folha brota vindo de perto do centro da espiral
          const fx = (SPIRAL_CENTER.x - (leaf.x + leaf.w / 2)) * 0.3 * u;
          const fy = (SPIRAL_CENTER.y - (leaf.y + leaf.h / 2)) * 0.3 * u;
          return (
            <span
              key={leaf.src}
              className="logo-loader-leaf"
              style={
                {
                  left: leaf.x * u,
                  top: leaf.y * u,
                  width: leaf.w * u,
                  height: leaf.h * u,
                  maskImage: `url(${leaf.src})`,
                  WebkitMaskImage: `url(${leaf.src})`,
                  '--fx': `${fx}px`,
                  '--fy': `${fy}px`,
                  ...LEAF_TIMING[i],
                } as CSSProperties
              }
            />
          );
        })}
      </span>
    </span>
  );
}

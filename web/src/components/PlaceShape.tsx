import { useMemo } from 'react';
import { drawPlaces, placeNames } from '../lib/places';
import { StateShape } from './StateShape';

/**
 * Países e continentes de uma região fora do Brasil, como o StateShape faz com os estados; se desenha ao aparecer.
 * Lugares distantes ficam em quadros separados; com `context`, os vizinhos aparecem bem claros para situar.
 */
export function PlaceShape({
  places,
  size = 56,
  context = false,
  className = '',
}: {
  places: string[];
  size?: number;
  context?: boolean;
  className?: string;
}) {
  const key = places.join(',');
  const drawing = useMemo(() => drawPlaces(key ? key.split(',') : [], size, { context }), [key, size, context]);
  if (!drawing) return null;
  return (
    <svg
      className={`state-shape place-shape ${className}`}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={placeNames(places)}
    >
      {drawing.context ? <path d={drawing.context} className="place-shape-context" /> : null}
      {drawing.dividers ? <path d={drawing.dividers} className="place-shape-divider" /> : null}
      {drawing.chosen.map((c) => (
        <g key={c.code}>
          <path d={c.d} className="state-shape-fill" />
          <path d={c.d} pathLength={1} className="state-shape-line" />
        </g>
      ))}
    </svg>
  );
}

/** Forma da região: os estados no Brasil; os países e continentes fora dele. */
export function RegionShape({
  region,
  size = 56,
  context = false,
}: {
  region: { ufs: string[]; places?: string[] };
  size?: number;
  context?: boolean;
}) {
  return region.ufs.length ? (
    <StateShape ufs={region.ufs} size={size} />
  ) : (
    <PlaceShape places={region.places ?? []} size={size} context={context} />
  );
}

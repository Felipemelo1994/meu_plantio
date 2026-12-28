import { useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { drawPlaces, placeNames } from '@/lib/places';
import { useColors } from '@/theme/ThemeProvider';
import { StateShape } from './StateShape';

/**
 * Países e continentes de uma região fora do Brasil, como o StateShape faz com os estados. Lugares distantes ficam
 * em quadros separados; com `context`, os vizinhos aparecem bem claros para situar.
 */
export function PlaceShape({
  places,
  size = 52,
  color: colorProp,
  context = false,
}: {
  places: string[];
  size?: number;
  color?: string;
  context?: boolean;
}) {
  const colors = useColors();
  const color = colorProp ?? colors.accentInk;
  const key = places.join(',');
  const drawing = useMemo(() => drawPlaces(key ? key.split(',') : [], size, { context }), [key, size, context]);
  if (!drawing) return null;
  return (
    <Svg width={size} height={size} accessibilityLabel={placeNames(places)}>
      {drawing.context ? (
        <Path d={drawing.context} fill={colors.ink(0.06)} stroke={colors.ink(0.16)} strokeWidth={0.5} strokeLinejoin="round" />
      ) : null}
      {drawing.dividers ? <Path d={drawing.dividers} stroke={colors.ink(0.22)} strokeWidth={1} /> : null}
      {drawing.chosen.map((c) => (
        <Path key={c.code} d={c.d} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

/** Forma da região: os estados no Brasil; os países e continentes fora dele. */
export function RegionShape({
  region,
  size = 52,
  color,
  context = false,
}: {
  region: { ufs: string[]; places?: string[] };
  size?: number;
  color?: string;
  context?: boolean;
}) {
  return region.ufs.length ? (
    <StateShape ufs={region.ufs} size={size} color={color} />
  ) : (
    <PlaceShape places={region.places ?? []} size={size} color={color} context={context} />
  );
}

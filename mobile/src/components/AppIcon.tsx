import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { FertilizerStamp } from './FertilizerStamp';
import { LeafStamp } from './LeafStamp';
import { MaririStamp } from './MaririStamp';

/** Ícone do QR Code do app: cantos de leitura com o código dentro (Material "qr-code-scanner"). */
export const QR_ICON = 'qr-scan';

/** Nome de ícone do app: qualquer Ionicon, o QR Code (`QR_ICON`) ou o mariri (`MARIRI_ICON`). */
/** Corte do cipó mariri em estilo carimbo, no mesmo desenho da folha do logo. */
export const MARIRI_ICON = 'mariri';

/** Saco de adubo com a folha na frente (carimbo): ícone de adubar. */
export const FERTILIZER_ICON = 'fertilizer';

export type AppIconName = keyof typeof Ionicons.glyphMap | typeof QR_ICON | typeof MARIRI_ICON | typeof FERTILIZER_ICON;

/** Os ícones de folha viram a folha do logo em estilo carimbo. */
const LEAVES = new Set<AppIconName>(['leaf', 'leaf-outline', 'leaf-sharp']);

/** Ícone único do app: QR Code do Material Icons, folha do logo em carimbo e os demais do Ionicons. */
export function AppIcon({ name, size, color, style }: { name: AppIconName; size: number; color: string; style?: StyleProp<TextStyle> }) {
  if (name === QR_ICON) return <MaterialIcons name="qr-code-scanner" size={size} color={color} style={style} />;
  if (name === MARIRI_ICON) return <MaririStamp size={size} color={color} style={style as StyleProp<ViewStyle>} />;
  if (name === FERTILIZER_ICON) return <FertilizerStamp size={size} color={color} style={style as StyleProp<ViewStyle>} />;
  if (LEAVES.has(name)) return <LeafStamp size={size} color={color} style={style as StyleProp<ViewStyle>} />;
  return <Ionicons name={name} size={size} color={color} style={style} />;
}

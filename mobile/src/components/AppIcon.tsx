import { Pressable, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useColors } from '@/theme/ThemeProvider';
// Ícones Unicons (linha), da Iconscout (https://iconscout.com/unicons/free-line-icons), licença Apache 2.0.
// Importados um por um: só os usados entram no app.
import UilAngleDown from '@iconscout/react-native-unicons/icons/uil-angle-down';
import UilAngleLeft from '@iconscout/react-native-unicons/icons/uil-angle-left';
import UilAngleRight from '@iconscout/react-native-unicons/icons/uil-angle-right';
import UilArchive from '@iconscout/react-native-unicons/icons/uil-archive';
import UilArrowRight from '@iconscout/react-native-unicons/icons/uil-arrow-right';
import UilAward from '@iconscout/react-native-unicons/icons/uil-award';
import UilBug from '@iconscout/react-native-unicons/icons/uil-bug';
import UilBuilding from '@iconscout/react-native-unicons/icons/uil-building';
import UilCalendarAlt from '@iconscout/react-native-unicons/icons/uil-calendar-alt';
import UilCamera from '@iconscout/react-native-unicons/icons/uil-camera';
import UilCheckCircle from '@iconscout/react-native-unicons/icons/uil-check-circle';
import UilCircle from '@iconscout/react-native-unicons/icons/uil-circle';
import UilCompass from '@iconscout/react-native-unicons/icons/uil-compass';
import UilClock from '@iconscout/react-native-unicons/icons/uil-clock';
import UilCloudCheck from '@iconscout/react-native-unicons/icons/uil-cloud-check';
import UilCloudExclamation from '@iconscout/react-native-unicons/icons/uil-cloud-exclamation';
import UilCloudSlash from '@iconscout/react-native-unicons/icons/uil-cloud-slash';
import UilCloudUpload from '@iconscout/react-native-unicons/icons/uil-cloud-upload';
import UilCornerUpLeft from '@iconscout/react-native-unicons/icons/uil-corner-up-left';
import UilCrosshair from '@iconscout/react-native-unicons/icons/uil-crosshair';
import UilEdit from '@iconscout/react-native-unicons/icons/uil-edit';
import UilEnvelope from '@iconscout/react-native-unicons/icons/uil-envelope';
import UilExclamationCircle from '@iconscout/react-native-unicons/icons/uil-exclamation-circle';
import UilExpandArrowsAlt from '@iconscout/react-native-unicons/icons/uil-expand-arrows-alt';
import UilEye from '@iconscout/react-native-unicons/icons/uil-eye';
import UilEyeSlash from '@iconscout/react-native-unicons/icons/uil-eye-slash';
import UilFocusTarget from '@iconscout/react-native-unicons/icons/uil-focus-target';
import UilGlobe from '@iconscout/react-native-unicons/icons/uil-globe';
import UilHome from '@iconscout/react-native-unicons/icons/uil-home';
import UilImage from '@iconscout/react-native-unicons/icons/uil-image';
import UilImages from '@iconscout/react-native-unicons/icons/uil-images';
import UilKeySkeleton from '@iconscout/react-native-unicons/icons/uil-key-skeleton';
import UilLayerGroup from '@iconscout/react-native-unicons/icons/uil-layer-group';
import UilListUl from '@iconscout/react-native-unicons/icons/uil-list-ul';
import UilLocationPoint from '@iconscout/react-native-unicons/icons/uil-location-point';
import UilLock from '@iconscout/react-native-unicons/icons/uil-lock';
import UilMap from '@iconscout/react-native-unicons/icons/uil-map';
import UilMapMarker from '@iconscout/react-native-unicons/icons/uil-map-marker';
import UilMinus from '@iconscout/react-native-unicons/icons/uil-minus';
import UilMountainsSun from '@iconscout/react-native-unicons/icons/uil-mountains-sun';
import UilNavigator from '@iconscout/react-native-unicons/icons/uil-navigator';
import UilPen from '@iconscout/react-native-unicons/icons/uil-pen';
import UilPlus from '@iconscout/react-native-unicons/icons/uil-plus';
import UilPlusCircle from '@iconscout/react-native-unicons/icons/uil-plus-circle';
import UilPolygon from '@iconscout/react-native-unicons/icons/uil-polygon';
import UilQrcodeScan from '@iconscout/react-native-unicons/icons/uil-qrcode-scan';
import UilQuestionCircle from '@iconscout/react-native-unicons/icons/uil-question-circle';
import UilRepeat from '@iconscout/react-native-unicons/icons/uil-repeat';
import UilSearch from '@iconscout/react-native-unicons/icons/uil-search';
import UilSetting from '@iconscout/react-native-unicons/icons/uil-setting';
import UilSignalAlt3 from '@iconscout/react-native-unicons/icons/uil-signal-alt-3';
import UilSignout from '@iconscout/react-native-unicons/icons/uil-signout';
import UilSync from '@iconscout/react-native-unicons/icons/uil-sync';
import UilTimes from '@iconscout/react-native-unicons/icons/uil-times';
import UilTimesCircle from '@iconscout/react-native-unicons/icons/uil-times-circle';
import UilTrashAlt from '@iconscout/react-native-unicons/icons/uil-trash-alt';
import UilUser from '@iconscout/react-native-unicons/icons/uil-user';
import UilUserPlus from '@iconscout/react-native-unicons/icons/uil-user-plus';
import UilUsersAlt from '@iconscout/react-native-unicons/icons/uil-users-alt';
import { FertilizerStamp } from './FertilizerStamp';
import { LeafStamp } from './LeafStamp';
import { MaririStamp } from './MaririStamp';
import { NucleoIcon } from './NucleoIcon';

/** Ícone do QR Code do app: cantos de leitura com o código dentro. */
export const QR_ICON = 'qr-scan';

/** Corte do cipó mariri em estilo carimbo, no mesmo desenho da folha do logo. */
export const MARIRI_ICON = 'mariri';

/** Saco de adubo com a folha na frente (carimbo): ícone de adubar. */
export const FERTILIZER_ICON = 'fertilizer';

/** Núcleo: três arcos, com a estrela, o sol e a lua (desenho próprio, no traço dos Unicons). */
export const NUCLEO_ICON = 'nucleo';

/**
 * Nomes dos ícones do app → Unicons. Os nomes são os de sempre (no padrão do Ionicons, que o app usava antes); as
 * variantes cheia e de contorno viram o mesmo ícone de linha.
 */
const ICONS = {
  add: UilPlus,
  'add-circle': UilPlusCircle,
  'alert-circle': UilExclamationCircle,
  'alert-circle-outline': UilExclamationCircle,
  'arrow-forward': UilArrowRight,
  'arrow-undo': UilCornerUpLeft,
  bug: UilBug,
  // Modos do mapa: 3D (prédios em pé), relevo e topográfico; e o botão das camadas
  building: UilBuilding,
  compass: UilCompass,
  layers: UilLayerGroup,
  mountains: UilMountainsSun,
  calendar: UilCalendarAlt,
  'calendar-outline': UilCalendarAlt,
  camera: UilCamera,
  'camera-outline': UilCamera,
  cellular: UilSignalAlt3,
  'checkmark-circle': UilCheckCircle,
  'chevron-back': UilAngleLeft,
  'chevron-down': UilAngleDown,
  'chevron-forward': UilAngleRight,
  close: UilTimes,
  'cloud-check': UilCloudCheck,
  'cloud-exclamation': UilCloudExclamation,
  'cloud-slash': UilCloudSlash,
  'cloud-upload': UilCloudUpload,
  'close-circle': UilTimesCircle,
  'close-circle-outline': UilTimesCircle,
  'create-outline': UilEdit,
  earth: UilGlobe,
  ellipse: UilCircle,
  'ellipse-outline': UilCircle,
  'expand-outline': UilExpandArrowsAlt,
  eye: UilEye,
  'eye-outline': UilEye,
  'eye-off-outline': UilEyeSlash,
  // Finalizar a planta: ela sai da lista ativa, mas o histórico fica guardado (arquivada)
  flag: UilArchive,
  'flag-outline': UilArchive,
  'hand-left-outline': UilLocationPoint,
  'help-circle': UilQuestionCircle,
  'help-circle-outline': UilQuestionCircle,
  home: UilHome,
  'home-outline': UilHome,
  image: UilImage,
  images: UilImages,
  key: UilKeySkeleton,
  list: UilListUl,
  locate: UilCrosshair,
  'locate-outline': UilCrosshair,
  location: UilMapMarker,
  'location-outline': UilMapMarker,
  'lock-closed-outline': UilLock,
  'log-out': UilSignout,
  mail: UilEnvelope,
  'mail-outline': UilEnvelope,
  map: UilMap,
  'map-outline': UilMap,
  navigate: UilNavigator,
  'navigate-outline': UilNavigator,
  pencil: UilPen,
  people: UilUsersAlt,
  'people-outline': UilUsersAlt,
  person: UilUser,
  'person-outline': UilUser,
  'person-add': UilUserPlus,
  'person-add-outline': UilUserPlus,
  'qr-code': UilQrcodeScan,
  [QR_ICON]: UilQrcodeScan,
  remove: UilMinus,
  repeat: UilRepeat,
  ribbon: UilAward,
  scan: UilFocusTarget,
  search: UilSearch,
  settings: UilSetting,
  'settings-outline': UilSetting,
  shapes: UilPolygon,
  'shapes-outline': UilPolygon,
  sync: UilSync,
  time: UilClock,
  trash: UilTrashAlt,
  'trash-outline': UilTrashAlt,
} as const;

/** Os ícones de folha viram a folha do logo em estilo carimbo. */
const LEAVES = ['leaf', 'leaf-outline', 'leaf-sharp'] as const;

/**
 * Nome de ícone do app: um dos Unicons acima, a folha do logo, o mariri (`MARIRI_ICON`), o adubo (`FERTILIZER_ICON`) ou o
 * núcleo (`NUCLEO_ICON`).
 */
export type AppIconName =
  | keyof typeof ICONS
  | (typeof LEAVES)[number]
  | typeof MARIRI_ICON
  | typeof FERTILIZER_ICON
  | typeof NUCLEO_ICON;

/**
 * Ícone único do app: Unicons de linha, e os carimbos da marca (folha do logo, adubo e mariri). Com `onPress`, o
 * próprio ícone vira botão.
 */
export function AppIcon({
  name,
  size,
  color,
  style,
  onPress,
  accessibilityLabel,
}: {
  name: AppIconName;
  size: number;
  color: string;
  style?: StyleProp<TextStyle>;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  // Cores vivas fixas (verde-claro, laranja, vermelho-claro...) ganham a versão mais fechada no tema claro
  const { vivid } = useColors();
  const tone = vivid(color);
  const viewStyle = style as StyleProp<ViewStyle>;
  let icon;
  if (name === MARIRI_ICON) icon = <MaririStamp size={size} color={tone} style={viewStyle} />;
  else if (name === FERTILIZER_ICON) icon = <FertilizerStamp size={size} color={tone} style={viewStyle} />;
  else if (name === NUCLEO_ICON) icon = <NucleoIcon size={size} color={tone} style={viewStyle} />;
  else if ((LEAVES as readonly string[]).includes(name)) icon = <LeafStamp size={size} color={tone} style={viewStyle} />;
  else {
    const Icon = ICONS[name as keyof typeof ICONS];
    icon = <Icon size={size} color={tone} style={viewStyle} />;
  }
  if (!onPress) return icon;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} hitSlop={8}>
      {icon}
    </Pressable>
  );
}

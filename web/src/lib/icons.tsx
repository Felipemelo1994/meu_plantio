// Ícones do painel: Unicons (linha), da Iconscout (https://iconscout.com/unicons/free-line-icons), licença Apache 2.0.
// Importados um por um (só os usados entram no build) e exportados com nomes curtos, pelo que mostram.
// Os carimbos da marca (a folha das plantas) continuam vindo de `components/icons`.
import type { Unicon } from '@iconscout/react-unicons/unicon';
import UilAngleDown from '@iconscout/react-unicons/icons/uil-angle-down';
import UilAngleLeft from '@iconscout/react-unicons/icons/uil-angle-left';
import UilAngleRight from '@iconscout/react-unicons/icons/uil-angle-right';
import UilArchive from '@iconscout/react-unicons/icons/uil-archive';
import UilArrowDownRight from '@iconscout/react-unicons/icons/uil-arrow-down-right';
import UilArrowUpRight from '@iconscout/react-unicons/icons/uil-arrow-up-right';
import UilCalendarAlt from '@iconscout/react-unicons/icons/uil-calendar-alt';
import UilCamera from '@iconscout/react-unicons/icons/uil-camera';
import UilChartBar from '@iconscout/react-unicons/icons/uil-chart-bar';
import UilChartBarAlt from '@iconscout/react-unicons/icons/uil-chart-bar-alt';
import UilCheck from '@iconscout/react-unicons/icons/uil-check';
import UilCheckCircle from '@iconscout/react-unicons/icons/uil-check-circle';
import UilClock from '@iconscout/react-unicons/icons/uil-clock';
import UilCompressArrows from '@iconscout/react-unicons/icons/uil-compress-arrows';
import UilCopy from '@iconscout/react-unicons/icons/uil-copy';
import UilCornerUpLeft from '@iconscout/react-unicons/icons/uil-corner-up-left';
import UilCrosshair from '@iconscout/react-unicons/icons/uil-crosshair';
import UilEnvelope from '@iconscout/react-unicons/icons/uil-envelope';
import UilExclamationCircle from '@iconscout/react-unicons/icons/uil-exclamation-circle';
import UilExpandArrowsAlt from '@iconscout/react-unicons/icons/uil-expand-arrows-alt';
import UilExternalLinkAlt from '@iconscout/react-unicons/icons/uil-external-link-alt';
import UilFocusTarget from '@iconscout/react-unicons/icons/uil-focus-target';
import UilLocationArrow from '@iconscout/react-unicons/icons/uil-location-arrow';
import UilGlobe from '@iconscout/react-unicons/icons/uil-globe';
import UilHistory from '@iconscout/react-unicons/icons/uil-history';
import UilLayerGroup from '@iconscout/react-unicons/icons/uil-layer-group';
import UilMap from '@iconscout/react-unicons/icons/uil-map';
import UilMapMarker from '@iconscout/react-unicons/icons/uil-map-marker';
import UilMapPinAlt from '@iconscout/react-unicons/icons/uil-map-pin-alt';
import UilMinus from '@iconscout/react-unicons/icons/uil-minus';
import UilPen from '@iconscout/react-unicons/icons/uil-pen';
import UilPlus from '@iconscout/react-unicons/icons/uil-plus';
import UilSearch from '@iconscout/react-unicons/icons/uil-search';
import UilShieldCheck from '@iconscout/react-unicons/icons/uil-shield-check';
import UilSignout from '@iconscout/react-unicons/icons/uil-signout';
import UilStopwatch from '@iconscout/react-unicons/icons/uil-stopwatch';
import UilSync from '@iconscout/react-unicons/icons/uil-sync';
import UilTable from '@iconscout/react-unicons/icons/uil-table';
import UilTagAlt from '@iconscout/react-unicons/icons/uil-tag-alt';
import UilTimes from '@iconscout/react-unicons/icons/uil-times';
import UilTimesCircle from '@iconscout/react-unicons/icons/uil-times-circle';
import UilTrashAlt from '@iconscout/react-unicons/icons/uil-trash-alt';
import UilTrees from '@iconscout/react-unicons/icons/uil-trees';
import UilUsersAlt from '@iconscout/react-unicons/icons/uil-users-alt';
import { NucleoIcon, PlantIcon } from '../components/icons';

/** Um ícone do painel (componente SVG com `size` e `color`). */
export type IconComponent = Unicon;

export const ArrowDownRight = UilArrowDownRight;
export const ArrowUpRight = UilArrowUpRight;
export const Calendar = UilCalendarAlt;
export const Camera = UilCamera;
export const ChartBar = UilChartBar;
export const ChartBarAlt = UilChartBarAlt;
export const Check = UilCheck;
export const CheckCircle = UilCheckCircle;
export const ChevronDown = UilAngleDown;
export const ChevronLeft = UilAngleLeft;
export const ChevronRight = UilAngleRight;
export const Clock = UilClock;
export const Close = UilTimes;
/** "Limpar" (o desenho todo): o mesmo do app. */
export const Clear = UilTimesCircle;
export const Copy = UilCopy;
export const Crosshair = UilCrosshair;
export const Expand = UilExpandArrowsAlt;
export const ExternalLink = UilExternalLinkAlt;
/** Enquadrar as áreas desenhadas (editor de áreas do núcleo). */
export const Fit = UilFocusTarget;
/** Ir para a localização de quem está usando. */
export const Locate = UilLocationArrow;
/** Planta finalizada: sai da lista ativa, mas o histórico fica guardado (arquivada), como no app. */
export const Finished = UilArchive;
export const History = UilHistory;
export const Layers = UilLayerGroup;
export const Logout = UilSignout;
export const Mail = UilEnvelope;
export const MapIcon = UilMap;
export const MapPin = UilMapMarker;
export const MapPinned = UilMapPinAlt;
export const Minus = UilMinus;
/** Núcleos: os três arcos com a estrela, o sol e a lua (desenho próprio, no traço dos Unicons). */
export const Nucleo: Unicon = ({ size = 24, color, ...props }) => (
  <NucleoIcon size={Number(size)} {...props} style={{ ...props.style, ...(color ? { color } : null) }} />
);
/** Lua dos temas: crescente contornado, o mesmo desenho do app (components/ThemeIcons). */
export const Moon: Unicon = ({ size = 24, color = 'currentColor', ...props }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <path d="M14.2 4.7A8 8 0 1 0 20 12.5A5.7 5.7 0 1 1 14.2 4.7Z" />
  </svg>
);
export const Pencil = UilPen;
export const Plus = UilPlus;
export const Refresh = UilSync;
/** Vista de satélite (o globo, como no app). */
export const Satellite = UilGlobe;
export const Search = UilSearch;
export const ShieldCheck = UilShieldCheck;
export const Shrink = UilCompressArrows;
/** Sol dos temas: círculo com dez raios em "V", o mesmo desenho do app. */
const SUN_RAYS = Array.from({ length: 10 }, (_, k) => {
  const a = ((-90 + 36 * k) * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const bx = 12 + 8.6 * cos;
  const by = 12 + 8.6 * sin;
  const f = (n: number) => n.toFixed(2);
  return `M${f(bx - 1.15 * sin)} ${f(by + 1.15 * cos)}L${f(12 + 11 * cos)} ${f(12 + 11 * sin)}L${f(bx + 1.15 * sin)} ${f(by - 1.15 * cos)}`;
}).join('');
export const Sun: Unicon = ({ size = 24, color = 'currentColor', ...props }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    <circle cx="12" cy="12" r="6.5" />
    <path d={SUN_RAYS} strokeWidth={1.2} />
  </svg>
);
export const Table = UilTable;
export const Tag = UilTagAlt;
export const Timer = UilStopwatch;
export const Trash = UilTrashAlt;
export const Trees = UilTrees;
export const Undo = UilCornerUpLeft;
export const Users = UilUsersAlt;
export const Warning = UilExclamationCircle;

/** Plantas e espécies: a folha da marca (o Unicons não tem folha), no mesmo tamanho dos outros ícones. */
export const Leaf: Unicon = ({ size = 24, color, ...props }) => (
  <PlantIcon size={Number(size)} {...props} style={{ ...props.style, ...(color ? { color } : null) }} />
);

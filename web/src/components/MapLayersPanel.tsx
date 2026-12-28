import { useRef, type ReactNode, type RefObject } from 'react';
import { Check, Layers, Tag, Trees } from '../lib/icons';
import { useMapSettings, type MapMode } from '../lib/mapSettings';
import { mapPalette, type MapPalette } from '../lib/mapStyle';
import { useTheme } from '../lib/theme';
import { SideRow, Switch, useSidePanelDismiss } from './SidePanel';
import { NotchClose } from './Notch';

export const MAP_LAYERS_PANEL_ID = 'map-layers-panel';

const MODES: { mode: MapMode; label: string; hint: string; art: (p: MapPalette) => ReactNode }[] = [
  { mode: '2d', label: '2D', hint: 'Visto de cima', art: FlatArt },
  { mode: 'satelite', label: 'Satélite', hint: 'Foto real, vista de cima', art: SatelliteArt },
  { mode: '3d', label: '3D', hint: 'Prédios em pé', art: BlocksArt },
  { mode: 'relevo', label: 'Relevo', hint: 'Morros e altura', art: ReliefArt },
  { mode: 'topo', label: 'Topográfico', hint: 'Satélite e curvas de nível', art: TopoArt },
];

const FOOTNOTES: Record<MapMode, string> = {
  '2d': 'Use o botão 3D ao lado do mapa para trocar rápido.',
  satelite: 'Com "Nomes no mapa" ligado, ruas, bairros e rios aparecem por cima da foto.',
  '3d': 'Arraste com o botão direito (ou dois dedos) para girar e inclinar.',
  relevo: 'O relevo exagera a altura do terreno para os morros aparecerem.',
  topo: 'As curvas mostram a altitude em metros: de perto, uma a cada 5 m; de longe, mais espaçadas.',
};

/** Painel "Camadas do mapa": como o mapa é desenhado (2D, satélite, 3D, relevo ou topográfico) e o que aparece nele. */
export function MapLayersPanel({ anchorRef, onClose }: { anchorRef: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const [settings, set] = useMapSettings();
  const { mode: theme } = useTheme();
  const palette = mapPalette(theme);
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useSidePanelDismiss(panelRef, anchorRef, closeRef, onClose);
  // Na foto de satélite as matas já aparecem: as árvores desenhadas não se aplicam.
  const photo = settings.mode === 'topo' || settings.mode === 'satelite';

  return (
    <section ref={panelRef} id={MAP_LAYERS_PANEL_ID} className="side-shell notched" role="dialog" aria-labelledby="layers-title">
      <NotchClose label="Fechar camadas do mapa" onClose={onClose} buttonRef={closeRef} />
      <div className="side-panel layers-panel notch-card">
        <header className="side-head">
          <span className="layers-head-icon" aria-hidden="true">
            <Layers size={20} />
          </span>
          <div className="side-head-text">
            <h2 id="layers-title">Camadas do mapa</h2>
            <p className="layers-sub">Escolha como ver o plantio</p>
          </div>
        </header>

        <div className="side-block">
          <p className="side-label" id="layers-mode-label">
            Visualização
          </p>
          <div className="mode-cards" role="radiogroup" aria-labelledby="layers-mode-label">
            {MODES.map((m) => {
              const active = settings.mode === m.mode;
              return (
                <button
                  key={m.mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`mode-card${active ? ' is-active' : ''}`}
                  onClick={() => set({ mode: m.mode })}
                >
                  <span className="mode-card-art" aria-hidden="true">
                    {m.art(palette)}
                    {active ? (
                      <span className="mode-card-check">
                        <Check size={13} />
                      </span>
                    ) : null}
                  </span>
                  <strong>{m.label}</strong>
                  <small>{m.hint}</small>
                </button>
              );
            })}
          </div>
        </div>

        <div className="side-block">
          <p className="side-label">No mapa</p>
          <div className="side-group">
            <SideRow
              icon={<Tag size={18} />}
              value="Nomes no mapa"
              sub="Ruas, bairros e rios"
              action={<Switch checked={settings.labels} onChange={(labels) => set({ labels })} label="Nomes no mapa" />}
            />
            <SideRow
              icon={<Trees size={18} />}
              value="Árvores ilustradas"
              sub={photo ? 'Só nos mapas desenhados' : 'Matas e parques desenhados'}
              action={<Switch checked={settings.trees && !photo} disabled={photo} onChange={(trees) => set({ trees })} label="Árvores ilustradas" />}
            />
          </div>
        </div>

        <p className="side-foot">{FOOTNOTES[settings.mode]}</p>
      </div>
    </section>
  );
}

/* ---------- Miniaturas (desenhadas com as cores do próprio mapa) ---------- */

function Tree({ x, y, r, p }: { x: number; y: number; r: number; p: MapPalette }) {
  return (
    <g>
      <rect x={x - r * 0.18} y={y + r * 0.3} width={r * 0.36} height={r * 0.9} fill={p.tree.trunk} />
      <circle cx={x} cy={y} r={r} fill={p.tree.canopy} stroke={p.tree.outline} strokeWidth={1.2} />
      <circle cx={x - r * 0.32} cy={y - r * 0.35} r={r * 0.32} fill={p.tree.light} />
    </g>
  );
}

function FlatArt(p: MapPalette) {
  return (
    <svg viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="64" fill={p.residential} />
      <path d="M0 50 C18 44 32 58 56 53 S84 44 96 47 V64 H0Z" fill={p.water} stroke={p.waterLine} strokeWidth="1.2" />
      <rect x="5" y="5" width="34" height="23" rx="6" fill={p.park} stroke={p.parkLine} strokeWidth="1.2" />
      <Tree x={13} y={13} r={4.2} p={p} />
      <Tree x={26} y={11} r={4.6} p={p} />
      <Tree x={21} y={21} r={4} p={p} />
      <path d="M0 37 H96 M47 0 V48" stroke={p.casing} strokeWidth="8" strokeLinecap="round" />
      <path d="M0 37 H96 M47 0 V48" stroke={p.roadMajor} strokeWidth="5" strokeLinecap="round" />
      {[
        [56, 7, 13, 9],
        [73, 7, 17, 9],
        [56, 21, 10, 9],
        [70, 21, 20, 9],
        [8, 42, 14, 7],
        [26, 42, 12, 7],
      ].map(([x, y, w, h]) => (
        <g key={`${x}-${y}`}>
          <rect x={x + 1.6} y={y + 1.6} width={w} height={h} rx="1.5" fill={p.buildingSide} />
          <rect x={x} y={y} width={w} height={h} rx="1.5" fill={p.building} stroke={p.buildingLine} strokeWidth="0.8" />
        </g>
      ))}
    </svg>
  );
}

/** Foto aérea em cores reais: mata densa, um rio barrento, clareiras, telhados e uma estrada de terra. */
function SatelliteArt() {
  return (
    <svg viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="64" fill="#2f4a2a" />
      {/* copas da mata em tons variados */}
      {[
        [8, 8, 9, '#3b5d31'],
        [24, 5, 8, '#284423'],
        [40, 12, 10, '#456b37'],
        [62, 6, 9, '#30502b'],
        [84, 12, 11, '#3e6233'],
        [14, 26, 8, '#4a7039'],
        [78, 30, 9, '#2b4826'],
      ].map(([cx, cy, r, c]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill={c as string} />
      ))}
      <path d="M-2 46 C14 38 30 50 48 44 S80 34 98 40 V54 C80 48 62 58 46 56 S14 52 -2 58Z" fill="#8a7550" />
      <path d="M-2 49 C14 42 30 53 48 47 S80 38 98 44" fill="none" stroke="#a08b62" strokeWidth="1.2" opacity="0.6" />
      {/* clareira com telhados */}
      <path d="M50 18 C58 14 72 16 74 24 S66 36 56 34 S46 24 50 18Z" fill="#9c8f6a" />
      {[
        [55, 21, 5, 4, '#c9c2b4'],
        [62, 20, 6, 4, '#b5543c'],
        [58, 27, 5, 4, '#d8d2c4'],
        [66, 27, 5, 4, '#a9503a'],
      ].map(([x, y, w, h, c]) => (
        <rect key={`${x}-${y}`} x={x as number} y={y as number} width={w as number} height={h as number} rx="0.6" fill={c as string} />
      ))}
      <path d="M0 34 C20 30 36 36 52 30" fill="none" stroke="#b79d6e" strokeWidth="1.6" strokeLinecap="round" />
      <rect y="56" width="96" height="8" fill="#2b4626" />
    </svg>
  );
}

/** Caixa em perspectiva isométrica: topo claro, lados em dois tons. */
function Box({ x, y, w, d, h, p }: { x: number; y: number; w: number; d: number; h: number; p: MapPalette }) {
  const cx = 0.87;
  const cy = 0.5;
  const pt = (X: number, Y: number, Z: number) => `${x + (X - Y) * cx},${y + (X + Y) * cy - Z}`;
  const top = [pt(0, 0, h), pt(w, 0, h), pt(w, d, h), pt(0, d, h)].join(' ');
  const left = [pt(0, d, 0), pt(w, d, 0), pt(w, d, h), pt(0, d, h)].join(' ');
  const right = [pt(w, 0, 0), pt(w, d, 0), pt(w, d, h), pt(w, 0, h)].join(' ');
  return (
    <g stroke={p.buildingLine} strokeWidth="0.6" strokeLinejoin="round">
      <polygon points={left} fill={p.buildingSide} />
      <polygon points={right} fill={p.building} />
      <polygon points={top} fill={p.extrusion} />
    </g>
  );
}

function BlocksArt(p: MapPalette) {
  return (
    <svg viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="64" fill={p.sky.horizon} />
      <rect y="14" width="96" height="50" fill={p.residential} />
      <path d="M-4 64 L40 20 H58 L30 64Z" fill={p.casing} />
      <path d="M2 64 L42 22 H55 L24 64Z" fill={p.roadMajor} />
      <path d="M60 64 C66 52 80 50 96 52 V64Z" fill={p.park} stroke={p.parkLine} strokeWidth="1" />
      <Box x={58} y={22} w={12} d={10} h={22} p={p} />
      <Box x={76} y={30} w={10} d={9} h={13} p={p} />
      <Box x={14} y={26} w={11} d={9} h={15} p={p} />
      <Box x={30} y={38} w={9} d={7} h={8} p={p} />
      <Tree x={70} y={56} r={4} p={p} />
      <Tree x={82} y={54} r={4.4} p={p} />
      <Tree x={9} y={50} r={3.8} p={p} />
    </svg>
  );
}

function ReliefArt(p: MapPalette) {
  const band = (i: number) => p.relief[Math.min(i, p.relief.length - 1)][1];
  return (
    <svg viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="64" fill={band(0)} />
      <path d="M-2 40 C14 18 34 10 52 16 S86 26 98 20 V66 H-2Z" fill={band(2)} />
      <path d="M8 46 C18 26 34 20 46 24 S64 36 70 50 Z" fill={band(4)} />
      <path d="M18 44 C24 32 34 28 42 31 S54 40 56 46 Z" fill={band(6)} />
      <path d="M28 42 C31 36 36 34 40 36 S46 41 46 43 Z" fill={band(8)} />
      <path d="M60 30 C70 20 84 18 98 24 V40 C86 34 72 34 60 30Z" fill={band(4)} />
      <path d="M72 27 C78 22 88 22 96 25 V31 C88 28 80 28 72 27Z" fill={band(6)} />
      {/* sombra do lado oposto à luz, como no relevo sombreado */}
      <path d="M46 24 S64 36 70 50 L56 46 S52 38 42 31Z" fill={p.shade.shadow} opacity="0.35" />
      <path d="M0 58 C16 52 30 60 46 56 S70 54 96 60 V64 H0Z" fill={p.water} stroke={p.waterLine} strokeWidth="1" />
    </svg>
  );
}

/** Foto de satélite em verde-água com curvas de nível claras e a altitude escrita, como no modo de verdade. */
function TopoArt(p: MapPalette) {
  const t = p.topo;
  const rings = [
    'M14 44 C14 26 34 14 52 18 S82 30 78 46 S48 60 30 56 S14 52 14 44Z',
    'M22 42 C23 30 37 22 50 25 S72 33 69 44 S47 53 34 51 S22 48 22 42Z',
    'M30 40 C31 33 40 29 48 31 S61 36 59 42 S46 47 39 46 S30 44 30 40Z',
    'M37 39 C38 35 43 34 47 35 S53 38 52 40 S45 43 41 42 S37 41 37 39Z',
  ];
  return (
    <svg viewBox="0 0 96 64" preserveAspectRatio="xMidYMid slice">
      <rect width="96" height="64" fill={t.background} />
      {/* manchas de mata e clareiras, como numa foto aérea */}
      <path d="M0 0 H60 C50 10 30 6 18 14 S0 18 0 24Z" fill="#1d5a3e" opacity="0.7" />
      <path d="M58 64 C62 50 80 46 96 50 V64Z" fill="#1d5a3e" opacity="0.7" />
      <path d="M66 0 H96 V22 C86 18 76 12 66 0Z" fill="#2c7a58" opacity="0.6" />
      <rect width="96" height="64" fill={t.tint} opacity={t.tintOpacity} />
      <path d="M0 52 C10 48 18 56 30 60 L28 64 H0Z" fill={t.water} opacity="0.85" />
      {rings.map((d, i) => (
        <path key={d} d={d} fill="none" stroke={i % 2 ? t.contour : t.contourMajor} strokeWidth={i % 2 ? 0.8 : 1.3} />
      ))}
      <text x="70" y="38" fill={t.contourLabel} fontSize="6.5" fontWeight="600" transform="rotate(-62 70 38)">
        50 m
      </text>
    </svg>
  );
}

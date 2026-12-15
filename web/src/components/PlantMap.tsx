import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { LngLatBounds, Map as MapLibre, Marker, setWorkerUrl, type LngLatLike, type PaddingOptions } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Expand, Layers, LocateFixed, Minus, Plus, Shrink } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';
import { regionBounds } from '../lib/brStates';
import { createContours } from '../lib/contours';
import { useScene, useMapApi, type MapPin } from '../lib/mapScene';
import { useMapSettings, type MapMode } from '../lib/mapSettings';
import { buildMapStyle, CONTOUR_SOURCE, MODE_PITCH, patternForId } from '../lib/mapStyle';
import { STATUS_ORDER, statusMeta } from '../lib/status';
import { useTheme } from '../lib/theme';
import { PlantIcon, plantIconMarkup } from './icons';
import { MAP_LAYERS_PANEL_ID } from './MapLayersPanel';

// O worker do MapLibre vai como arquivo próprio: o empacotador não consegue achá-lo sozinho.
setWorkerUrl(workerUrl);

/** Manaus: usado só se o usuário não tiver região com estados conhecidos. */
const DEFAULT_CENTER: LngLatLike = [-60.02, -3.07];
const MOBILE = '(max-width: 900px)';
/** Giro inicial ao sair do 2D: de lado, os prédios e o relevo aparecem melhor. */
const TILTED_BEARING = -20;

function toneOf(pin: MapPin) {
  return pin.status ? statusMeta[pin.status].color : 'var(--text-muted)';
}

function labelOf(pin: MapPin) {
  return pin.status ? statusMeta[pin.status].label : 'Finalizada';
}

/** Cartão flutuante do marcador. Montado com textContent: espécie e núcleo vêm de usuários. */
function pinCard(pin: MapPin) {
  const card = document.createElement('div');
  card.className = 'pin-card';
  card.setAttribute('aria-hidden', 'true'); // o botão do marcador já diz o mesmo
  card.style.setProperty('--tone', toneOf(pin));

  const thumb = document.createElement('span');
  thumb.className = 'pin-card-thumb';
  if (pin.photoUrl) {
    const img = document.createElement('img');
    img.alt = '';
    img.src = pin.photoUrl;
    thumb.append(img);
  } else {
    thumb.innerHTML = plantIconMarkup; // SVG fixo, sem dados do usuário
  }

  const body = document.createElement('span');
  body.className = 'pin-card-body';
  const title = document.createElement('strong');
  title.textContent = pin.title;
  const sub = document.createElement('span');
  sub.className = 'pin-card-sub';
  sub.textContent = pin.subtitle;
  const badge = document.createElement('span');
  badge.className = 'pin-card-badge';
  badge.textContent = labelOf(pin);
  body.append(title, sub, badge);

  card.append(thumb, body);
  return card;
}

/** Marcador: botão redondo com a folha na cor do status, e o cartão logo acima (aparece no hover/foco). */
function markerElement(pin: MapPin, selected: boolean, onOpen: () => void) {
  const el = document.createElement('div');
  el.className = `map-marker${selected ? ' is-selected' : ''}`;
  el.style.setProperty('--tone', toneOf(pin));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'map-pin';
  button.setAttribute('aria-label', `${pin.title}, ${labelOf(pin)}: abrir planta`);
  button.innerHTML = plantIconMarkup;
  button.addEventListener('click', onOpen);
  el.append(button, pinCard(pin));
  return el;
}

/**
 * Espaço que os painéis de vidro ocupam sobre o mapa: o enquadramento deixa as plantas
 * na parte livre (à direita do painel; no celular, acima da folha de baixo).
 * Vira o "padding" do mapa, então o zoom e a perspectiva do 3D também se centram ali.
 */
function fitPadding(map: MapLibre): PaddingOptions {
  const rect = map.getContainer().getBoundingClientRect();
  const panel = document.querySelector('.panel-column')?.getBoundingClientRect();
  const top = 96;
  if (window.matchMedia(MOBILE).matches) {
    const bottom = panel ? Math.max(40, rect.bottom - panel.top + 24) : 40;
    return { top, left: 32, right: 32, bottom: Math.min(bottom, rect.height - top - 120) };
  }
  let left = 48;
  if (panel && rect.width - (panel.right - rect.left) > 360) left = panel.right - rect.left + 48;
  return { top, left, right: 110, bottom: 56 };
}

function setRotation(map: MapLibre, mode: MapMode) {
  // No 2D o mapa fica sempre com o norte para cima e sem inclinação.
  const free = mode !== '2d';
  for (const handler of [map.dragRotate, map.touchPitch]) {
    if (free) handler.enable();
    else handler.disable();
  }
  for (const handler of [map.touchZoomRotate, map.keyboard]) {
    if (free) handler.enableRotation();
    else handler.disableRotation();
  }
}

interface PlantMapProps {
  layersOpen: boolean;
  onToggleLayers: () => void;
  layersButtonRef: RefObject<HTMLButtonElement | null>;
}

/**
 * O mapa que fica no fundo de todas as telas (veja lib/mapStyle): ilustrado e plano (2D), com prédios
 * em pé (3D) ou com o terreno e as faixas de altitude (relevo); ou foto de satélite com o terreno e as
 * curvas de nível calculadas no navegador (topográfico, veja lib/contours).
 * Marcadores redondos com a folha, na cor do status de adubamento (como a Home do app).
 * Passar o mouse mostra o cartão da planta; clicar abre a planta no painel.
 */
export function PlantMap({ layersOpen, onToggleLayers, layersButtonRef }: PlantMapProps) {
  const scene = useScene();
  const { controls } = useMapApi();
  const { user } = useAuth();
  // Região do usuário: o mapa começa nela e volta para ela quando não há plantas para enquadrar
  const area = regionBounds(user?.nucleo.region?.ufs);
  const areaRef = useRef(area);
  const { mode: theme } = useTheme();
  const [settings, setSettings] = useMapSettings();
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibre | null>(null);
  const contoursRef = useRef<ReturnType<typeof createContours> | null>(null);
  const markersRef = useRef(new Map<string, { marker: Marker; el: HTMLElement }>());
  const sceneRef = useRef(scene);
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  const optionsRef = useRef({ theme, settings });
  const appliedRef = useRef('');
  const [fullscreen, setFullscreen] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    sceneRef.current = scene;
    navigateRef.current = navigate;
    optionsRef.current = { theme, settings };
    areaRef.current = area;
  });

  // Cria o mapa uma vez e registra os comandos usados pelas páginas.
  useEffect(() => {
    const { theme: initialTheme, settings: initial } = optionsRef.current;
    let map: MapLibre;
    try {
      map = new MapLibre({
        container: elRef.current!,
        style: buildMapStyle(initialTheme, initial),
        ...(areaRef.current ? { bounds: areaRef.current, fitBoundsOptions: { padding: 40 } } : { center: DEFAULT_CENTER, zoom: 12 }),
        pitch: MODE_PITCH[initial.mode],
        bearing: initial.mode === '2d' ? 0 : TILTED_BEARING,
        maxPitch: 70,
        attributionControl: { compact: false },
        cancelPendingTileRequestsWhileZooming: true,
      });
    } catch {
      // Sem WebGL (desligado no navegador ou máquina muito antiga): os painéis seguem funcionando.
      setFailed(true);
      return;
    }
    appliedRef.current = styleKey(initialTheme, initial);
    mapRef.current = map;
    const contours = createContours(map);
    contoursRef.current = contours;
    setRotation(map, initial.mode);

    // Padrões de árvores: desenhados na hora, quando o estilo pede.
    map.setMissingStyleImageResolver((id) => {
      if (map.hasImage(id)) return;
      const image = patternForId(id);
      if (image) map.addImage(id, image, { pixelRatio: 2 });
    });

    map.on('rotate', () => setBearing(map.getBearing()));

    const focusOn = (center: LngLatLike) => {
      map.flyTo({ center, zoom: 16, padding: fitPadding(map), duration: 700 });
    };
    const fitAll = (animate: boolean) => {
      const pins = sceneRef.current?.pins ?? [];
      if (!pins.length) {
        // Sem plantas com local: mostra a região do usuário
        const region = areaRef.current;
        if (region) map.fitBounds(region, { padding: fitPadding(map), absolutePadding: true, duration: animate ? 700 : 0 });
        return;
      }
      if (pins.length === 1) return focusOn([pins[0].longitude, pins[0].latitude]);
      const bounds = new LngLatBounds();
      for (const p of pins) bounds.extend([p.longitude, p.latitude]);
      map.fitBounds(bounds, { padding: fitPadding(map), absolutePadding: true, maxZoom: 16, duration: animate ? 700 : 0 });
    };

    let highlighted: string | null = null;
    controls.current = {
      focus: (id) => {
        const entry = markersRef.current.get(id);
        if (entry) focusOn(entry.marker.getLngLat());
      },
      fit: () => fitAll(true),
      highlight: (id) => {
        if (highlighted) markersRef.current.get(highlighted)?.el.classList.remove('is-highlighted');
        highlighted = id;
        if (id) markersRef.current.get(id)?.el.classList.add('is-highlighted');
      },
    };

    // Ao entrar e sair da tela cheia o mapa se ajusta sozinho (observa o tamanho do container).
    const onFullscreen = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onFullscreen);

    const markers = markersRef.current;
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      controls.current = null;
      markers.clear();
      contours.dispose();
      contoursRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [controls]);

  // Tema e opções do painel de camadas: troca o estilo aplicando só a diferença.
  const { mode, labels, trees } = settings;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const key = styleKey(theme, { mode, labels, trees });
    if (key === appliedRef.current) return;
    const previousMode = appliedRef.current.split('|')[1];
    appliedRef.current = key;
    map.setStyle(buildMapStyle(theme, { mode, labels, trees }), {
      diff: true,
      // As curvas de nível já calculadas continuam ao trocar de tema ou de nomes (o estilo novo traz a fonte vazia).
      transformStyle: (previous, next) => {
        const kept = previous?.sources[CONTOUR_SOURCE];
        return kept && next.sources[CONTOUR_SOURCE] ? { ...next, sources: { ...next.sources, [CONTOUR_SOURCE]: kept } } : next;
      },
    });
    if (previousMode !== mode) {
      setRotation(map, mode);
      const tilted = mode !== '2d';
      map.easeTo({
        pitch: MODE_PITCH[mode],
        bearing: tilted ? map.getBearing() || TILTED_BEARING : 0,
        duration: 900,
      });
    }
  }, [theme, mode, labels, trees]);

  // Modo topográfico: as curvas acompanham o mapa. A cor de base do vidro também muda (veja global.css).
  useEffect(() => {
    const root = document.documentElement;
    if (mode !== 'topo') {
      delete root.dataset.mapStyle;
      return;
    }
    root.dataset.mapStyle = 'topo';
    contoursRef.current?.start();
    return () => {
      contoursRef.current?.stop();
      delete root.dataset.mapStyle;
    };
  }, [mode]);

  // Marcadores: redesenha quando as plantas, os status ou a seleção mudam.
  const pins = scene?.pins ?? [];
  const selectedId = scene?.selectedId ?? null;
  const signature =
    pins.map((p) => [p.id, p.status, p.latitude, p.longitude, p.title, p.subtitle, p.photoUrl ?? ''].join(':')).join('|') +
    `#${selectedId ?? ''}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const current = sceneRef.current;
    for (const pin of current?.pins ?? []) {
      const el = markerElement(pin, pin.id === current?.selectedId, () => navigateRef.current(`/plantas/${pin.id}`));
      const marker = new Marker({ element: el, anchor: 'center' }).setLngLat([pin.longitude, pin.latitude]).addTo(map);
      markers.set(pin.id, { marker, el });
    }
    return () => {
      for (const { marker } of markers.values()) marker.remove();
      markers.clear();
    };
  }, [signature]);

  // Enquadramento: só quando a página pede (fitKey), não a cada recarga dos dados.
  const fitKey = scene?.fitKey ?? '';
  useEffect(() => {
    const current = sceneRef.current;
    if (!mapRef.current || !current) return;
    // Espera o painel da página nova estar na tela para medir o espaço livre.
    const frame = requestAnimationFrame(() => {
      if (current.selectedId) controls.current?.focus(current.selectedId);
      else controls.current?.fit();
    });
    return () => cancelAnimationFrame(frame);
  }, [fitKey, controls]);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.();
  };

  const tilted = mode !== '2d';
  const showCompass = tilted || Math.abs(bearing) > 0.5;

  return (
    <div className="map-root">
      <div ref={elRef} className="map-canvas" role="region" aria-label="Mapa das plantas" />

      {failed ? (
        <p className="map-notice" role="status">
          Não foi possível abrir o mapa neste navegador (o WebGL está desligado). As listas e estatísticas continuam funcionando.
        </p>
      ) : null}

      <div className="map-rail">
        <div className="map-rail-group" role="group" aria-label="Visualização do mapa">
          <button
            ref={layersButtonRef}
            type="button"
            onClick={onToggleLayers}
            aria-haspopup="dialog"
            aria-expanded={layersOpen}
            aria-controls={layersOpen ? MAP_LAYERS_PANEL_ID : undefined}
            aria-label="Camadas do mapa"
            title="Camadas do mapa"
          >
            <Layers size={20} />
          </button>
          <span aria-hidden="true" />
          <button
            type="button"
            className="map-mode-toggle"
            onClick={() => setSettings({ mode: tilted ? '2d' : '3d' })}
            aria-label={tilted ? 'Ver o mapa em 2D' : 'Ver o mapa em 3D'}
            title={tilted ? 'Ver em 2D' : 'Ver em 3D'}
          >
            {tilted ? '2D' : '3D'}
          </button>
        </div>

        <div className="map-rail-group" role="group" aria-label="Enquadramento">
          <button
            type="button"
            onClick={() => controls.current?.fit()}
            aria-label="Enquadrar todas as plantas"
            title="Enquadrar todas as plantas"
          >
            <LocateFixed size={20} />
          </button>
          <span aria-hidden="true" />
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
            title={fullscreen ? 'Sair da tela cheia' : 'Tela cheia'}
          >
            {fullscreen ? <Shrink size={20} /> : <Expand size={20} />}
          </button>
        </div>

        {showCompass ? (
          <button
            type="button"
            className="map-compass"
            onClick={() => mapRef.current?.easeTo({ bearing: 0, duration: 500 })}
            aria-label="Apontar para o norte"
            title="Apontar para o norte"
          >
            <svg viewBox="0 0 24 24" width="26" height="26" style={{ transform: `rotate(${-bearing}deg)` }} aria-hidden="true">
              <path d="M12 2.5 16 12h-8z" fill="var(--status-critical)" />
              <path d="M12 21.5 8 12h8z" fill="currentColor" opacity="0.55" />
              <circle cx="12" cy="12" r="1.6" fill="var(--glass-strong)" />
            </svg>
          </button>
        ) : null}
      </div>

      <div className="map-zoom" role="group" aria-label="Zoom do mapa">
        <button type="button" aria-label="Aproximar" title="Aproximar" onClick={() => mapRef.current?.zoomIn()}>
          <Plus size={22} />
        </button>
        <span aria-hidden="true" />
        <button type="button" aria-label="Afastar" title="Afastar" onClick={() => mapRef.current?.zoomOut()}>
          <Minus size={22} />
        </button>
      </div>

      {/* A legenda repete o desenho dos marcadores: a mesma folha, na cor de cada status. */}
      <ul className="map-legend" aria-label="Legenda dos marcadores">
        {STATUS_ORDER.map((s) => (
          <li key={s}>
            <PlantIcon size={15} style={{ color: statusMeta[s].color }} />
            {statusMeta[s].plural}
          </li>
        ))}
      </ul>
    </div>
  );
}

function styleKey(theme: string, s: { mode: MapMode; labels: boolean; trees: boolean }) {
  return [theme, s.mode, s.labels, s.trees].join('|');
}

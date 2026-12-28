import { lazy, Suspense, useCallback, useRef, useState, type RefObject } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { ChartBarAlt, MapIcon, MapPinned, Moon, Sun } from '../lib/icons';
import { useAuth } from '../lib/auth';
import { MapSceneProvider, useScene } from '../lib/mapScene';
import { centerOf, useTheme } from '../lib/theme';
import { BrandLogo } from './Brand';
import { ScopeSlotContext, scopePath, usePeriodQuery } from './Panel';
import { MapLayersPanel } from './MapLayersPanel';
import { PROFILE_PANEL_ID, ProfilePanel } from './ProfilePanel';
import { Avatar } from './ui';

// O MapLibre é a maior biblioteca do app: carrega à parte, e os painéis aparecem antes do mapa.
const PlantMap = lazy(() => import('./PlantMap').then((m) => ({ default: m.PlantMap })));

type SidePanel = 'profile' | 'layers';

/**
 * Estrutura das telas logadas: o mapa ocupa a moldura inteira e tudo o mais flutua
 * por cima em vidro escuro (barra do topo, painel da esquerda, controles do mapa).
 */
export function Layout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  // Um painel à direita por vez (perfil ou camadas do mapa). Guarda em que tela foi aberto:
  // ao navegar (ex.: "abrir no mapa") ele fecha sozinho.
  const [side, setSide] = useState<{ panel: SidePanel; at: string } | null>(null);
  const openPanel = side?.at === pathname ? side.panel : null;
  const avatarRef = useRef<HTMLButtonElement>(null);
  const layersRef = useRef<HTMLButtonElement>(null);
  // Lugar do seletor de núcleo na barra do topo (guardado em estado: as telas só o enxergam depois de montado)
  const [scopeSlot, setScopeSlot] = useState<HTMLElement | null>(null);
  const closePanel = useCallback(() => setSide(null), []);
  const toggle = useCallback(
    (panel: SidePanel) => setSide((cur) => (cur?.at === pathname && cur.panel === panel ? null : { panel, at: pathname })),
    [pathname],
  );
  const toggleProfile = useCallback(() => toggle('profile'), [toggle]);
  const toggleLayers = useCallback(() => toggle('layers'), [toggle]);

  if (!user) return null;
  return (
    <MapSceneProvider>
      <div className="app-frame" data-view={pathname.endsWith('/estatisticas') ? 'estatisticas' : 'mapa'}>
        <Suspense fallback={<div className="map-root" aria-hidden="true" />}>
          <PlantMap layersOpen={openPanel === 'layers'} onToggleLayers={toggleLayers} layersButtonRef={layersRef} />
        </Suspense>
        <TopBar profileOpen={openPanel === 'profile'} onToggleProfile={toggleProfile} avatarRef={avatarRef} scopeSlotRef={setScopeSlot} />
        {/* As telas desenham o seletor de núcleo na barra do topo (ver PanelColumn) */}
        <ScopeSlotContext value={scopeSlot}>
          <Outlet />
        </ScopeSlotContext>
        {/* Fora dos grupos de botões: vidro dentro de vidro não desfoca o mapa por trás. */}
        {openPanel === 'profile' ? <ProfilePanel anchorRef={avatarRef} onClose={closePanel} /> : null}
        {openPanel === 'layers' ? <MapLayersPanel anchorRef={layersRef} onClose={closePanel} /> : null}
      </div>
    </MapSceneProvider>
  );
}

interface TopBarProps {
  profileOpen: boolean;
  onToggleProfile: () => void;
  avatarRef: RefObject<HTMLButtonElement | null>;
  scopeSlotRef: (el: HTMLDivElement | null) => void;
}

function TopBar({ profileOpen, onToggleProfile, avatarRef, scopeSlotRef }: TopBarProps) {
  const scene = useScene();
  const { pathname } = useLocation();
  const { user, isCoordinator } = useAuth();
  const { mode, toggle } = useTheme();
  const query = usePeriodQuery();

  const nucleoId = scene?.nucleoId ?? (isCoordinator ? null : (user?.nucleoId ?? null));
  const isStats = pathname.endsWith('/estatisticas');
  const isRegions = pathname.startsWith('/regioes');
  const tabs = [
    { key: 'mapa', label: 'Mapa', icon: <MapIcon size={18} />, to: scopePath(nucleoId, 'mapa') + query, active: !isStats && !isRegions },
    {
      key: 'estatisticas',
      label: 'Estatísticas',
      icon: <ChartBarAlt size={18} />,
      to: scopePath(nucleoId, 'estatisticas') + query,
      active: isStats,
    },
    // Regiões e núcleos: só para coordenadores (o Geral cria regiões; o Regional, núcleos da região dele)
    ...(isCoordinator ? [{ key: 'regioes', label: 'Regiões', icon: <MapPinned size={18} />, to: '/regioes', active: isRegions }] : []),
  ];

  return (
    <header className="topbar">
      <div className="topbar-start">
        <Link to={scopePath(isCoordinator ? null : nucleoId, 'mapa')} className="topbar-brand" aria-label="Meu Plantio, início">
          <BrandLogo size={40} />
          <span>Meu Plantio</span>
        </Link>
        {/* O seletor de núcleo da tela aberta entra aqui (portal da PanelColumn) */}
        <div className="topbar-scope" ref={scopeSlotRef} />
      </div>

      <nav className="segmented" aria-label="Visualização">
        {tabs.map((t) => (
          <Link
            key={t.key}
            to={t.to}
            className={`segmented-item${t.active ? ' is-active' : ''}`}
            aria-current={t.active ? 'page' : undefined}
          >
            {t.icon}
            <span>{t.label}</span>
          </Link>
        ))}
      </nav>

      <div className="action-group">
        <button
          type="button"
          className="action-button"
          // O tema novo se espalha a partir do centro do botão.
          onClick={(e) => toggle(centerOf(e.currentTarget))}
          aria-label={mode === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}
          title={mode === 'dark' ? 'Tema claro' : 'Tema escuro'}
        >
          <span key={mode} className="theme-icon">
            {mode === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
          </span>
        </button>
        {user ? (
          <button
            ref={avatarRef}
            type="button"
            className="avatar-button"
            aria-haspopup="dialog"
            aria-expanded={profileOpen}
            aria-controls={profileOpen ? PROFILE_PANEL_ID : undefined}
            aria-label={`Perfil de ${user.name}`}
            title="Perfil"
            onClick={onToggleProfile}
          >
            <Avatar name={user.name} uri={user.avatarUrl} size={40} />
          </button>
        ) : null}
      </div>
    </header>
  );
}

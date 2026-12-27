import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from 'react-native';
import { useNavigation } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useKeyboardState } from 'react-native-keyboard-controller';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FrostGlass, PressableScale } from '@/components/glass';
import { BackgroundBlurTarget } from '@/components/glass/BlurTargets';
import { TAB_BAR_SPACE } from '@/components/glass/GlassTabBar';
import { plantPoints, PlantsExploreMap, type MapHandle } from '@/components/PlantLocationMap';
import { PlantQuickCard } from '@/components/PlantQuickCard';
import { LogoRefreshScrollView, type SheetLink } from '@/components/LogoRefresh';
import { PlantDetailPanel } from '@/components/PlantDetailPanel';
import { AddPlantPanel } from '@/components/AddPlantPanel';
import { EditPlantPanel } from '@/components/panels/EditPlantPanel';
import { NewUserPanel } from '@/components/panels/NewUserPanel';
import { ScanPanel } from '@/components/panels/ScanPanel';
import { RegionsPanel } from '@/components/panels/RegionsPanel';
import { SettingsPanel } from '@/components/panels/SettingsPanel';
import { StatsPanel } from '@/components/panels/StatsPanel';
import { UserPanel } from '@/components/panels/UserPanel';
import { UsersPanel } from '@/components/panels/UsersPanel';
import { onPanelRequest, setPanelTab, setTabBarHidden, type Panel } from '@/lib/homeEvents';
import { RoundButton, SHEET_RADIUS } from '@/components/sheet';
import { SectionTitle } from '@/components/profile/ProfileView';
import { AppIcon, NUCLEO_ICON, QR_ICON, type AppIconName } from '@/components/AppIcon';
import { MapModeSheet } from '@/components/MapModeSheet';
import { ScopeSheet } from '@/components/ScopeSheet';
import { SyncBadge } from '@/components/SyncStatus';
import { Avatar, EmptyState, Loading, StatusBadge, statusMeta } from '@/components/ui';
import { api, type Dashboard, type FertilizationStatus, type Plant } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { regionCorners } from '@/lib/brStates';
import { ringsBounds } from '@/lib/geo';
import { useBottomInset } from '@/lib/insets';
import { formatDate, formatPercent } from '@/lib/format';
import { scopeKey, useScope } from '@/lib/scope';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme, useColors, useStyles } from '@/theme/ThemeProvider';
import { brand, fadeOut, fonts, spacing, type as t, type Palette } from '@/theme/tokens';

const logo = require('../../../../assets/images/logo.png');

/** Blocos escuros no estilo do perfil (atalhos, busca, filtros e plantas da lista). */
const tile = (colors: Palette) =>
  ({
    borderRadius: 18,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  }) as const;
/** Mola das posições da folha: firme, sem quicar demais. */
const SNAP_SPRING = { damping: 22, stiffness: 210, mass: 0.9 };
const STATUSES: FertilizationStatus[] = ['ADUBADA', 'PROXIMA', 'NAO_ADUBADA'];
// Filtro da lista e do mapa: um status ou "A adubar" (não adubadas + próximas, o que pede atenção)
type ListFilter = FertilizationStatus | 'A_ADUBAR';
const FILTER_LABEL: Record<ListFilter, string> = {
  A_ADUBAR: 'A adubar',
  ADUBADA: 'Adubadas',
  PROXIMA: 'Próximas',
  NAO_ADUBADA: 'Não adubadas',
};
const matches = (f: ListFilter | null, s: FertilizationStatus) => !f || f === s || (f === 'A_ADUBAR' && s !== 'ADUBADA');

const heroShadow = (colors: Palette) => ({ textShadowColor: colors.textShadow, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 10 });

type Snap = 'full' | 'mid' | 'collapsed';

/** Texto sem acentos e em minúsculas, para a busca achar "jatoba" em "Jatobá". */
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Tela principal: o mapa das plantas em tela cheia e uma folha que se arrasta pelo traço do topo, com três
 * posições: embaixo (só os atalhos, o mapa todo à mostra), no meio (resumo sobre o mapa, busca e o começo da
 * lista) e em cima (a folha inteira, com a lista de todas as plantas). A busca por nome e os filtros por status
 * valem para a lista e para o mapa ao mesmo tempo (os filtros ao lado do zoom são os mesmos dos chips).
 * Tocar numa planta, no mapa ou na lista, abre o cartão rápido embaixo (a folha desce para dar lugar a ele).
 */
export default function HomeScreen() {
  const styles = useStyles(makeStyles);
  const { user, isCoordinator } = useAuth();
  const insets = useSafeAreaInsets();
  const bottomInset = useBottomInset(); // sem o teclado: a folha não pula quando ele abre
  // Altura do teclado aberto: a lista ganha esse espaço embaixo e rola até acima dele
  const keyboard = useKeyboardState((s) => (s.isVisible ? s.height : 0));
  const window = useWindowDimensions();
  // Altura real da tela (medida): no Android com a tela de ponta a ponta, a da janela não conta a barra de navegação
  const [height, setHeight] = useState(window.height);
  const { colors } = useTheme();
  // Coordenadores escolhem o que ver (todas as regiões, uma região ou um núcleo), como no painel web
  const scope = useScope(user?.id);
  const { data, error, refreshing, reload } = useFocusQuery(async () => {
    const [dashboard, plants, areas, regions] = await Promise.all([
      api.dashboard(scope),
      api.plants('', scope),
      api.areas(scope),
      isCoordinator ? api.regions() : Promise.resolve(null),
    ]);
    return { dashboard, plants, areas, regions };
  }, scopeKey(scope));
  const [modeOpen, setModeOpen] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const dash = data?.dashboard;
  const mapRef = useRef<MapHandle>(null);
  const navigation = useNavigation();
  const searchRef = useRef<TextInputInstance>(null);

  // Busca por nome, filtro por status (um por vez; tocar de novo limpa) e planta aberta no cartão rápido
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<ListFilter | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Painéis abertos por cima do mapa, no lugar de outras telas (detalhes, formulários, Usuários, Ajustes...).
  // Ficam empilhados: só o de cima aparece, e voltar mostra o anterior (ex.: Usuários → um usuário).
  const [panels, setPanels] = useState<Panel[]>([]);
  const panel = panels.length ? panels[panels.length - 1] : null;
  const panelOpen = !!panel;
  const detailId = panel?.kind === 'detail' ? panel.id : null;
  const showPanel = (p: Panel) => {
    Keyboard.dismiss();
    setSelectedId(null);
    setPanels([p]);
  };
  const pushPanel = (p: Panel) => {
    Keyboard.dismiss();
    setPanels((s) => [...s, p]);
  };
  const popPanel = () => {
    Keyboard.dismiss();
    setPanels((s) => s.slice(0, -1));
  };
  // Formulários cobrem a tela toda: a barra de abas some
  const formOpen = panel?.kind === 'add' || panel?.kind === 'edit' || panel?.kind === 'newUser';
  useEffect(() => {
    setTabBarHidden(formOpen);
    return () => setTabBarHidden(false);
  }, [formOpen]);
  // Aba acesa na barra: a do painel de baixo da pilha (Usuários continua acesa com um usuário aberto por cima)
  const rootKind = panels[0]?.kind;
  const panelTab = rootKind === 'scan' || rootKind === 'users' || rootKind === 'settings' ? rootKind : null;
  useEffect(() => {
    setPanelTab(panelTab);
    return () => setPanelTab(null);
  }, [panelTab]);
  const found = useMemo(() => {
    const term = fold(q.trim());
    const all = data?.plants ?? [];
    return term ? all.filter((p) => fold(`${p.species} ${p.planterName}`).includes(term)) : all;
  }, [data?.plants, q]);
  const plants = useMemo(() => found.filter((p) => matches(filter, p.fertilizationStatus)), [found, filter]);
  const counts = useMemo(() => {
    const c: Record<FertilizationStatus, number> = { ADUBADA: 0, PROXIMA: 0, NAO_ADUBADA: 0 };
    for (const p of found) c[p.fertilizationStatus]++;
    return c;
  }, [found]);
  const points = useMemo(() => plantPoints(plants), [plants]);
  // Sem plantas com local, o mapa mostra a área do núcleo e dos plantios; sem elas, a região em foco
  const shapes = data?.areas;
  const regions = data?.regions;
  const ownUfs = user?.nucleo?.region?.ufs;
  // Estados da região em foco (tracejados no mapa): a do núcleo escolhido, a região escolhida ou todas com núcleos
  const scopeUfs = useMemo(() => {
    const own = ownUfs ?? [];
    if (!scope || !regions) return own;
    if (scope.kind === 'all') return [...new Set(regions.filter((r) => r.nucleos.length).flatMap((r) => r.ufs))];
    if (scope.kind === 'region') return regions.find((r) => r.id === scope.id)?.ufs ?? own;
    return regions.find((r) => r.nucleos.some((n) => n.id === scope.id))?.ufs ?? own;
  }, [scope, regions, ownUfs]);
  const regionUfs = scopeUfs.join(',');
  const area = useMemo(() => {
    const b = ringsBounds((shapes ?? []).map((s) => s.area));
    return b
      ? [
          { latitude: b[1], longitude: b[0] },
          { latitude: b[3], longitude: b[2] },
        ]
      : regionCorners(regionUfs ? regionUfs.split(',') : []);
  }, [shapes, regionUfs]);
  // Plantas que pedem adubamento (contador do atalho "A adubar")
  const toFertilize = useMemo(() => (data?.plants ?? []).filter((p) => p.fertilizationStatus !== 'ADUBADA').length, [data?.plants]);
  const toggleFilter = (s: ListFilter | null) => {
    setSelectedId(null);
    setFilter((f) => (s === null || f === s ? null : s));
  };
  const selected = selectedId ? (data?.plants.find((p) => p.id === selectedId) ?? null) : null;
  // Deslizando o cartão rápido: percorre as plantas do mapa na ordem da lista (com a busca e o filtro)
  const swipeList = useMemo(() => plants.filter((p) => p.latitude != null && p.longitude != null), [plants]);
  const swipeAt = selected ? swipeList.findIndex((p) => p.id === selected.id) : -1;

  // Posições da folha (topo da folha, em px a partir do alto da tela)
  const tabTop = Math.max(bottomInset, 10) + 4 + 66; // espaço que a barra de abas ocupa na base
  const [peek, setPeek] = useState(128); // traço + atalhos
  const FULL = insets.top + 58;
  const MID = Math.round(height * 0.58) - SHEET_RADIUS;
  const COLLAPSED = height - tabTop - peek - 8;
  const HIDDEN = height + 24;
  const snapY: Record<Snap, number> = { full: FULL, mid: MID, collapsed: COLLAPSED };
  const [snap, setSnap] = useState<Snap>('mid');

  const y = useSharedValue(MID);
  const start = useSharedValue(MID);
  const kbClosed = useSharedValue(false); // o teclado já foi fechado neste arrasto
  const selP = useSharedValue(0); // 0 → folha; 1 → cartão rápido
  const cardH = useSharedValue(330);
  const colH = useSharedValue(240);
  const heroH = useSharedValue(130);
  const statsH = useSharedValue(120);
  const navP = useSharedValue(0); // 0 → parado; 1 → usuário navegando o mapa com o dedo
  const NAV_REST_MS = 3000; // depois de soltar o mapa, o cartão de adubamento espera isto para voltar
  const [navHidden, setNavHidden] = useState(false);
  const navTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(navTimer.current), []);
  const cardBottom = tabTop + 10;
  const detP = useSharedValue(0); // 0 → normal; 1 → painel de detalhes aberto
  const panelTop = Math.round(height * 0.4); // onde começa o painel de detalhes (o mapa fica acima)

  // Leva a folha para a posição atual (ou para fora da tela, com o cartão ou os detalhes abertos)
  const target = selected || panelOpen ? HIDDEN : snapY[snap];
  useEffect(() => {
    y.set(withSpring(target, SNAP_SPRING));
    selP.set(withTiming(selected || panelOpen ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) }));
    detP.set(withTiming(panelOpen ? 1 : 0, { duration: 260, easing: Easing.out(Easing.cubic) }));
  }, [target, selected, panelOpen, y, selP, detP]);

  // Voltar do Android fecha o painel de cima (dos detalhes, volta ao cartão) ou o cartão rápido
  useEffect(() => {
    if (!selectedId && !panelOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (panelOpen) setPanels((s) => s.slice(0, -1));
      else setSelectedId(null);
      return true;
    });
    return () => sub.remove();
  }, [selectedId, panelOpen]);

  // Folha saiu do alto (arrastada, pelo atalho ou pelo botão): o teclado da busca fecha junto
  useEffect(() => {
    if (snap !== 'full') Keyboard.dismiss();
  }, [snap]);
  const hideKeyboard = () => Keyboard.dismiss();

  // Solta a folha arrastada (pelo traço do topo ou pela lista): vai para a posição mais próxima de onde o embalo
  // do dedo a levaria
  const settleSheet = (velocityY: number) => {
    'worklet';
    const projected = y.value + velocityY * 0.18;
    const options: [Snap, number][] = [
      ['full', FULL],
      ['mid', MID],
      ['collapsed', COLLAPSED],
    ];
    let best = options[0];
    for (const o of options) if (Math.abs(o[1] - projected) < Math.abs(best[1] - projected)) best = o;
    y.set(withSpring(best[1], { ...SNAP_SPRING, velocity: velocityY }));
    scheduleOnRN(setSnap, best[0]);
  };

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-20, 20],
    onActivate: () => {
      'worklet';
      start.set(y.value);
      kbClosed.set(false);
    },
    onUpdate: (e) => {
      'worklet';
      // Baixando a folha, de qualquer altura: fecha o teclado na hora, sem esperar soltar
      if (e.translationY > 0 && !kbClosed.value) {
        kbClosed.set(true);
        scheduleOnRN(hideKeyboard);
      }
      let v = start.value + e.translationY;
      // Passou dos limites: resiste (como um elástico)
      if (v < FULL) v = FULL - (FULL - v) * 0.2;
      if (v > COLLAPSED) v = COLLAPSED + (v - COLLAPSED) * 0.2;
      y.set(v);
    },
    onDeactivate: (e) => {
      'worklet';
      settleSheet(e.velocityY);
    },
  });
  // A lista também move a folha: com ela abaixo do topo, arrastar a lista leva a folha junto (ver SheetLink)
  const sheetLink: SheetLink = { y, top: FULL, bottom: COLLAPSED, open: snap === 'full', settle: settleSheet };

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  // Borda de cima do que está embaixo (folha ou cartão): os botões do mapa e o resumo acompanham
  const controlsStyle = useAnimatedStyle(() => {
    const cardTop = height - cardBottom - cardH.value;
    const edge = y.value * (1 - selP.value) + cardTop * selP.value;
    return {
      opacity: Math.max(selP.value, interpolate(y.value, [FULL + 120, FULL + 260], [0, 1], 'clamp')) * (1 - detP.value),
      transform: [{ translateY: edge - colH.value - 14 }],
    };
  });
  const heroStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [MID - 140, MID, MID + 120], [0, 1, 0], 'clamp') * (1 - selP.value),
    transform: [{ translateY: y.value - heroH.value - 14 }],
  }));
  // Véu escuro sobre o mapa enquanto a saudação está na tela; baixando a folha, o mapa vai clareando
  const dimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [MID, COLLAPSED], [1, 0], 'clamp') * (1 - selP.value),
  }));
  // Estatísticas de adubamento: aparecem sobre o mapa quando ele está estendido (folha embaixo)
  // Navegando pelo mapa, o cartão desce um pouco e some; 3 s depois de soltar o mapa, volta
  const statsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [MID + 60, COLLAPSED], [0, 1], 'clamp') * (1 - selP.value) * (1 - navP.value),
    transform: [{ translateY: y.value - statsH.value - 14 + navP.value * 22 }, { scale: 1 - navP.value * 0.04 }],
  }));
  // Descendo até só os atalhos, o resto da folha some (a barra de abas é translúcida e deixaria ver o conteúdo)
  const bodyStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [MID, COLLAPSED - 20], [1, 0], 'clamp') }));
  const barBgStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [FULL + 90, FULL], [0, 1], 'clamp') }));

  const toggleSheet = () => setSnap((s) => (s === 'collapsed' ? 'mid' : 'collapsed'));
  // Mexer no mapa com o resumo das espécies na tela: a folha desce e o mapa fica livre
  const freeMap = () => {
    if (snap === 'mid' && !selected && !panelOpen) setSnap('collapsed');
  };
  const onNavigate = (active: boolean) => {
    navP.set(
      active
        ? withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) })
        : // Mexer de novo antes disso troca a animação: a espera recomeça na próxima vez que soltar
          withDelay(NAV_REST_MS, withTiming(0, { duration: 320, easing: Easing.out(Easing.cubic) })),
    );
    if (active) freeMap();
    // Escondido, o cartão não pega toques (o toque vai para o mapa); volta a pegar quando reaparece
    clearTimeout(navTimer.current);
    if (active) setNavHidden(true);
    else navTimer.current = setTimeout(() => setNavHidden(false), NAV_REST_MS);
  };
  // Abre a lista inteira (e, pela lupa do topo, já com o teclado na busca)
  const openList = (focus = false, only?: ListFilter) => {
    setSelectedId(null);
    if (only) {
      setQ('');
      setFilter(only);
    }
    setSnap('full');
    if (focus) searchRef.current?.focus();
  };
  // Planta tocada na lista: com local, o mapa vai até ela e abre o cartão; sem local, abre os detalhes
  const openFromList = (p: Plant) => {
    Keyboard.dismiss();
    if (p.latitude == null || p.longitude == null) showPanel({ kind: 'detail', id: p.id });
    else void select(p.id);
  };

  // Planta tocada (ou que chegou deslizando o cartão): abre o cartão e leva o ponto para o meio da área livre acima dele
  const select = async (id: string | null) => {
    // Com os detalhes abertos, tocar noutra planta troca os detalhes; com outro painel, o toque não faz nada
    if (panel && !detailId) return;
    if (detailId) return id ? openDetail(id, undefined, 'replace') : undefined;
    setSelectedId(id);
    const p = id ? data?.plants.find((x) => x.id === id) : null;
    if (p) await centerOn(p, height - cardBottom - cardH.value);
  };

  // Detalhes no painel que sobe de baixo; o mapa leva a planta para o meio do espaço acima dele.
  // `mode`: sozinho na pilha, por cima do painel atual (ex.: do Escanear) ou no lugar dele (outra planta)
  const openDetail = async (id: string, plant?: Plant, mode: 'root' | 'push' | 'replace' = 'root') => {
    Keyboard.dismiss();
    // Trocando de planta pelo mapa, o painel novo continua baixo: dá para seguir tocando nas plantas
    const next: Panel = { kind: 'detail', id, peek: mode === 'replace' };
    setPanels((s) => (mode === 'push' ? [...s, next] : mode === 'replace' ? [...s.slice(0, -1), next] : [next]));
    const p = plant ?? data?.plants.find((x) => x.id === id);
    if (p && p.latitude != null) setSelectedId(id);
    if (p) await centerOn(p, panelTop);
  };

  // Move o mapa para a planta ficar no meio da área livre entre a barra do topo e `bottomY`
  const centerOn = async (p: Plant, bottomY: number) => {
    if (p.latitude == null || p.longitude == null) return;
    mapRef.current?.centerOn(
      { latitude: p.latitude, longitude: p.longitude },
      { top: insets.top + 70, bottom: Math.max(0, height - bottomY), left: 0, right: 0 },
    );
  };

  // Pedido vindo de fora (barra de abas, link direto para uma planta): abre o painel no lugar dos abertos
  const handleRequest = (p: Panel) => (p.kind === 'detail' ? void openDetail(p.id) : showPanel(p));
  const handleRequestRef = useRef(handleRequest);
  useEffect(() => {
    handleRequestRef.current = handleRequest;
  });
  useEffect(() => onPanelRequest((p) => handleRequestRef.current(p)), []);

  // Tocar em Início já estando nele: fecha detalhes e cartão, baixa a folha e enquadra todas as plantas
  const showWholeMap = () => {
    Keyboard.dismiss();
    setPanels([]);
    setSelectedId(null);
    setSnap('collapsed');
    // Com a folha embaixo, o cartão de adubamento fica sobre o mapa: as plantas aparecem acima dele
    mapRef.current?.fit(points.length ? points : area, {
      top: insets.top + 90,
      right: 70,
      bottom: height - COLLAPSED + statsH.get() + 40,
      left: 40,
    });
  };
  const showWholeMapRef = useRef(showWholeMap);
  useEffect(() => {
    showWholeMapRef.current = showWholeMap;
  });
  useEffect(() => {
    // O evento só chega com a aba já em foco quando ela é tocada de novo
    const unsub = navigation.addListener('tabPress' as never, () => {
      if (navigation.isFocused()) showWholeMapRef.current();
    });
    return unsub;
  }, [navigation]);

  // Cada painel: o que abre por cima dele e o que acontece ao salvar
  const sheet = { top: panelTop, fullTop: FULL };
  const renderPanel = (p: Panel) => {
    const key = p.kind + ('id' in p ? `:${p.id}` : '');
    switch (p.kind) {
      case 'detail':
        return (
          <PlantDetailPanel
            key={key}
            plantId={p.id}
            {...sheet}
            expanded={!p.peek}
            onClose={popPanel}
            onChanged={() => void reload()}
            onEdit={() => pushPanel({ kind: 'edit', id: p.id })}
          />
        );
      case 'edit':
        return (
          <EditPlantPanel
            key={key}
            plantId={p.id}
            {...sheet}
            onClose={popPanel}
            onSaved={() => {
              void reload();
              popPanel();
            }}
          />
        );
      case 'add':
        // Ao salvar, abre os detalhes da planta nova
        return (
          <AddPlantPanel
            key={key}
            {...sheet}
            onClose={popPanel}
            onCreated={(np) => {
              void reload();
              void openDetail(np.id, np);
            }}
          />
        );
      case 'scan':
        return <ScanPanel key={key} {...sheet} onClose={popPanel} onFound={(id) => void openDetail(id, undefined, 'push')} />;
      case 'users':
        return (
          <UsersPanel
            key={key}
            {...sheet}
            onClose={popPanel}
            onOpen={(id) => pushPanel({ kind: 'user', id })}
            onNew={() => pushPanel({ kind: 'newUser' })}
          />
        );
      case 'user':
        return <UserPanel key={key} userId={p.id} {...sheet} onClose={popPanel} onDeleted={popPanel} />;
      case 'newUser':
        return <NewUserPanel key={key} {...sheet} onClose={popPanel} onCreated={popPanel} />;
      case 'profile':
        return user ? <UserPanel key={key} userId={user.id} self {...sheet} onClose={popPanel} /> : null;
      case 'stats':
        return (
          <StatsPanel key={key} {...sheet} scope={scope} onClose={popPanel} onOpenPlant={(id) => void openDetail(id, undefined, 'push')} />
        );
      case 'settings':
        return (
          <SettingsPanel
            key={key}
            {...sheet}
            onClose={popPanel}
            onProfile={() => pushPanel({ kind: 'profile' })}
            onRegions={() => pushPanel({ kind: 'regions' })}
          />
        );
      case 'regions':
        return <RegionsPanel key={key} {...sheet} onClose={popPanel} />;
    }
  };

  const zoom = async (delta: number) => {
    await mapRef.current?.zoomBy(delta);
  };

  return (
    <View style={styles.root} onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}>
      {/* Mapa em tela cheia, dentro do alvo de desfoque: os botões e cartões de vidro por cima mostram o mapa desfocado */}
      <BackgroundBlurTarget
        interactive
        background={
          <>
      <PlantsExploreMap
        points={points}
        mapRef={mapRef}
        area={area}
        shapes={shapes}
        regionUfs={scopeUfs}
        showControls={false}
        selectedId={selectedId}
        onSelect={select}
        padding={{ top: insets.top + 90, right: 70, bottom: height - MID + 30, left: 40 }}
        onOpen={(id) => void openDetail(id)}
        onMapPress={freeMap}
        onNavigate={onNavigate}
      />
      <LinearGradient
        pointerEvents="none"
        {...fadeOut(colors.veil, 0.75)}
        style={[styles.shade, { height: insets.top + 150 }]}
      />
          </>
        }
      >

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />

      {/* Resumo sobre o mapa (só com a folha no meio) */}
      <Animated.View pointerEvents="none" style={[styles.hero, heroStyle]} onLayout={(e) => heroH.set(e.nativeEvent.layout.height)}>
        {/* Saudação numa cápsula escura: legível sobre qualquer parte do mapa */}
        {/* A nuvem aparece só com alterações aguardando envio ou sem conexão */}
        <View style={styles.heroGreeting}>
          <SyncBadge />
          <Text style={styles.heroLabel} numberOfLines={1}>
            Olá, <Text style={styles.heroName}>{user?.name?.split(' ')[0]}</Text> ·{' '}
            {dash ? (dash.scope === 'nucleo' ? `Núcleo ${dash.nucleo.name}` : dash.nucleo.name) : user?.nucleo ? `Núcleo ${user.nucleo.name}` : 'Coordenação geral'}
          </Text>
        </View>
        <View style={styles.heroRow}>
          <CountUp value={dash?.speciesCount ?? 0} />
          <Text style={styles.heroUnit}>espécies</Text>
        </View>
        <View style={styles.heroPill}>
          <AppIcon name="location" size={13} color={colors.accentInk} />
          <Text style={styles.heroPillText}>{dash?.totalPlants ?? 0} plantas ativas no mapa</Text>
        </View>
      </Animated.View>

      {/* Estatísticas de adubamento (só com o mapa estendido): tocar abre o painel de estatísticas do núcleo */}
      <Animated.View
        pointerEvents={snap === 'collapsed' && !selected && !panelOpen && !navHidden ? 'box-none' : 'none'}
        style={[styles.stats, statsStyle]}
        onLayout={(e) => statsH.set(e.nativeEvent.layout.height)}
      >
        <StatusCard dash={dash} onPress={() => showPanel({ kind: 'stats' })} />
      </Animated.View>

      {/* Zoom e, abaixo dele, os filtros por status */}
      <Animated.View
        // Com um painel aberto os botões somem: não podem continuar pegando os toques no mapa
        pointerEvents={panelOpen ? 'none' : 'box-none'}
        style={[styles.controls, controlsStyle]}
        onLayout={(e) => colH.set(e.nativeEvent.layout.height)}
      >
        {/* Modo do mapa: plano, satélite, 3D, relevo ou topográfico */}
        <View style={styles.pill}>
          <FrostGlass radius={22} />
          <Pressable
            onPress={() => setModeOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Modo do mapa"
            style={styles.pillBtn}
            hitSlop={4}
          >
            <AppIcon name="layers" size={20} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.pill}>
          <FrostGlass radius={22} />
          <Pressable onPress={() => zoom(1)} accessibilityRole="button" accessibilityLabel="Aproximar" style={styles.pillBtn} hitSlop={4}>
            <AppIcon name="add" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.pillDivider} />
          <Pressable onPress={() => zoom(-1)} accessibilityRole="button" accessibilityLabel="Afastar" style={styles.pillBtn} hitSlop={4}>
            <AppIcon name="remove" size={22} color={colors.text} />
          </Pressable>
        </View>
        <View style={styles.pill}>
          <FrostGlass radius={22} />
          {STATUSES.map((s, i) => {
            const m = statusMeta[s];
            const active = filter !== null && matches(filter, s);
            return (
              <View key={s}>
                {i > 0 ? <View style={styles.pillDivider} /> : null}
                <Pressable
                  onPress={() => toggleFilter(s)}
                  accessibilityRole="button"
                  accessibilityLabel={`Mostrar só: ${m.label}`}
                  accessibilityState={{ selected: active }}
                  style={styles.pillBtn}
                  hitSlop={4}
                >
                  {/* Só o ícone: na cor do status; com outro filtro ativo, apagado */}
                  <AppIcon name={m.icon} size={18} color={filter && !active ? colors.ink(0.35) : m.color} />
                </Pressable>
              </View>
            );
          })}
        </View>
      </Animated.View>

      {/* Folha arrastável */}
      <Animated.View style={[styles.sheet, { height: height - FULL }, sheetStyle]}>
        {/* Vidro fosco: o mapa aparece desfocado através da folha (os cantos de baixo ficam fora da tela) */}
        <View pointerEvents="none" style={styles.sheetGlass}>
          <FrostGlass radius={SHEET_RADIUS} />
        </View>
        <GestureDetector gesture={pan}>
          <View style={styles.handleArea} onLayout={(e) => setPeek(Math.round(e.nativeEvent.layout.height))}>
            <Pressable
              onPress={toggleSheet}
              accessibilityRole="button"
              accessibilityLabel={snap === 'collapsed' ? 'Mostrar o resumo' : 'Mostrar o mapa todo'}
              hitSlop={{ top: 10, bottom: 10, left: 60, right: 60 }}
              style={styles.grabberHit}
            >
              <View style={styles.grabber} />
            </Pressable>
            <View style={styles.tiles}>
              {/* Adicionar já está no + da navbar: no lugar, o atalho para o que precisa de adubamento */}
              <HomeTile
                icon="time"
                color={brand.warning}
                label="A adubar"
                badge={toFertilize}
                onPress={() => openList(false, 'A_ADUBAR')}
              />
              <HomeTile icon="list" color={brand.sage} label="Plantas" onPress={() => openList()} />
              {/* Escanear já está na navbar; coordenadores ganham atalho para Regiões no lugar */}
              {isCoordinator ? (
                <HomeTile icon="map" color={colors.accentInk} label="Regiões" onPress={() => showPanel({ kind: 'regions' })} />
              ) : (
                <HomeTile icon={QR_ICON} color={colors.accentInk} label="Escanear" onPress={() => showPanel({ kind: 'scan' })} />
              )}
              {isCoordinator ? (
                <HomeTile icon="person-add" color={brand.greenLight} label="Novo usuário" onPress={() => showPanel({ kind: 'newUser' })} />
              ) : (
                <HomeTile icon="people" color={brand.greenLight} label="Usuários" onPress={() => showPanel({ kind: 'users' })} />
              )}
            </View>
          </View>
        </GestureDetector>
        <Animated.View style={[styles.body, bodyStyle]}>
          {/* Busca por nome e filtros por status (fixos no alto; a lista rola embaixo) */}
          <View style={styles.searchWrap}>
            <View style={styles.search}>
              <AppIcon name="search" size={18} color={colors.textMuted} />
              <TextInput
                ref={searchRef}
                value={q}
                onChangeText={(v) => {
                  setQ(v);
                  setSelectedId(null);
                }}
                onFocus={() => setSnap('full')}
                placeholder="Buscar planta pelo nome"
                placeholderTextColor={colors.placeholder}
                selectionColor={brand.accent}
                cursorColor={brand.accent}
                returnKeyType="search"
                autoCorrect={false}
                style={[styles.searchInput, { color: colors.text }]}
                accessibilityLabel="Buscar planta pelo nome"
              />
              {q ? (
                <Pressable onPress={() => setQ('')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Limpar busca">
                  <AppIcon name="close-circle" size={18} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
              keyboardShouldPersistTaps="handled"
            >
              <FilterPill label="Todas" count={found.length} active={!filter} onPress={() => toggleFilter(null)} />
              <FilterPill
                label={FILTER_LABEL.A_ADUBAR}
                count={counts.PROXIMA + counts.NAO_ADUBADA}
                color={brand.warning}
                active={filter === 'A_ADUBAR'}
                onPress={() => toggleFilter('A_ADUBAR')}
              />
              {STATUSES.map((s) => (
                <FilterPill
                  key={s}
                  label={FILTER_LABEL[s]}
                  count={counts[s]}
                  color={statusMeta[s].color}
                  active={filter === s}
                  onPress={() => toggleFilter(s)}
                />
              ))}
            </ScrollView>
          </View>

          {/* Lista de plantas (as mesmas que aparecem no mapa). Arrastá-la com a folha abaixo do topo move a folha;
              com a folha no topo, puxar para baixo no começo dela atualiza, com o logo se formando */}
          <LogoRefreshScrollView
            refreshing={refreshing}
            onRefresh={reload}
            sheet={sheetLink}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={[
              styles.sheetContent,
              { paddingBottom: (snap === 'full' ? 0 : snapY[snap] - FULL) + TAB_BAR_SPACE + keyboard },
            ]}
          >
            {!data && !error ? (
              <Loading />
            ) : plants.length ? (
              <>
                {/* Título da seção (como no perfil), com quantas plantas aparecem */}
                <View style={styles.listHead}>
                  <SectionTitle>{filter ? FILTER_LABEL[filter] : q ? 'Resultados' : 'Todas as plantas'}</SectionTitle>
                  <Text style={styles.listCount}>
                    {plants.length} {plants.length === 1 ? 'planta' : 'plantas'}
                  </Text>
                </View>
                {plants.map((p) => (
                  <PlantRow key={p.id} plant={p} onPress={() => openFromList(p)} />
                ))}
              </>
            ) : (
              <EmptyState
                icon="leaf-outline"
                title={error ? 'Erro ao carregar' : q || filter ? 'Nenhuma planta encontrada' : 'Nenhuma planta ainda'}
                message={error ?? (q || filter ? 'Tente outro nome ou outro filtro.' : 'Cadastre a primeira planta pelo botão + da barra.')}
              />
            )}
            {error && plants.length ? <Text style={[t.caption, styles.error]}>{error}</Text> : null}
          </LogoRefreshScrollView>
        </Animated.View>
      </Animated.View>

      {/* Barra do topo (com os detalhes abertos, o painel traz a dele) */}
      {!panelOpen ? (
        <View pointerEvents="box-none" style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, barBgStyle]}>
            <LinearGradient
              {...fadeOut(colors.veil, 1, 0.45)}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <RoundButton label="Mostrar o mapa todo" onPress={() => setSnap('collapsed')}>
            <Image source={logo} style={styles.logo} />
          </RoundButton>
          {isCoordinator ? (
            // Coordenadores: o que a tela mostra, como o seletor do painel web (tocar troca de região ou de núcleo)
            <View style={styles.barCenter}>
              <PressableScale
                onPress={() => setScopeOpen(true)}
                scaleTo={0.95}
                accessibilityRole="button"
                accessibilityLabel={`Mostrando ${dash?.nucleo.name ?? user?.nucleo?.name ?? ''}. Trocar de região ou núcleo`}
              >
                <View style={styles.scopePill}>
                  <FrostGlass radius={23} />
                  <AppIcon name={dash?.scope === 'all' ? 'earth' : dash?.scope === 'region' ? 'map' : NUCLEO_ICON} size={18} color={colors.accentInk} />
                  <View style={styles.scopeText}>
                    <Text style={styles.scopeCaption}>
                      {dash?.scope === 'all' ? 'Regiões' : dash?.scope === 'region' ? 'Região' : 'Núcleo'}
                    </Text>
                    <Text style={styles.scopeName} numberOfLines={1}>
                      {dash?.nucleo.name ?? user?.nucleo?.name ?? ''}
                    </Text>
                  </View>
                  <AppIcon name="chevron-down" size={16} color={colors.ink(0.7)} />
                </View>
              </PressableScale>
            </View>
          ) : (
            <Animated.Text style={[styles.barTitle, barBgStyle]} numberOfLines={1}>
              Meu Plantio
            </Animated.Text>
          )}
          <View style={styles.barRight}>
            <RoundButton icon="search" label="Buscar plantas" onPress={() => openList(true)} />
            <PressableScale
              onPress={() => showPanel({ kind: 'profile' })}
              scaleTo={0.9}
              accessibilityRole="button"
              accessibilityLabel="Ver perfil"
            >
              <Avatar name={user?.name ?? ''} uri={user?.avatarUrl} size={46} />
            </PressableScale>
          </View>
        </View>
      ) : null}

      {/* Cartão rápido da planta tocada */}
      {selected && !panelOpen ? (
        // Sem `key` por planta: deslizando, a vizinha vira a atual no mesmo cartão (sem subir de novo)
        <PlantQuickCard
          plant={selected}
          list={swipeList}
          bottom={cardBottom}
          onHeight={(h) => cardH.set(h)}
          onClose={() => setSelectedId(null)}
          onOpen={() => void openDetail(selected.id)}
          onSwipe={(dir) => {
            const to = swipeList[swipeAt + dir];
            if (to) void select(to.id);
          }}
        />
      ) : null}

      {/* Painel de cima da pilha (sobe de baixo, na própria tela principal) */}
      {panel ? renderPanel(panel) : null}

      <MapModeSheet visible={modeOpen} onClose={() => setModeOpen(false)} />
      {isCoordinator ? <ScopeSheet visible={scopeOpen} onClose={() => setScopeOpen(false)} /> : null}
      </BackgroundBlurTarget>
    </View>
  );
}

/** Número que "conta" até o valor ao carregar. */
function CountUp({ value }: { value: number }) {
  const styles = useStyles(makeStyles);
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = 0;
    progress.value = withDelay(150, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [value, progress]);
  const style = useAnimatedStyle(() => ({ opacity: 0.3 + progress.value * 0.7, transform: [{ translateY: (1 - progress.value) * 10 }] }));
  return <Animated.Text style={[styles.heroValue, style]}>{value}</Animated.Text>;
}

/** Cartão com a barra segmentada e as porcentagens de cada status de adubamento. Tocar nele abre as estatísticas do núcleo. */
function StatusCard({ dash, onPress }: { dash?: Dashboard; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const stats = [
    { label: 'Adubadas', value: dash?.fertilized.percent ?? 0, color: colors.vivid(brand.greenLight) },
    { label: 'Próximas', value: dash?.near.percent ?? 0, color: colors.vivid(brand.warning) },
    { label: 'Não adubadas', value: dash?.notFertilized.percent ?? 0, color: colors.vivid(brand.danger) },
  ];
  return (
    <PressableScale onPress={onPress} scaleTo={0.97} accessibilityRole="button" accessibilityLabel="Ver estatísticas do núcleo">
      <View style={styles.statusCard}>
        <FrostGlass radius={24} />
        {/* Cabeçalho como as seções do perfil: ícone em círculo, título, o total e a seta (abre as estatísticas) */}
        <View style={styles.statusHead}>
          <View style={styles.statusIcon}>
            <AppIcon name="leaf" size={15} color={colors.accentInk} />
          </View>
          <Text style={styles.statusTitle}>Adubamento</Text>
          <Text style={styles.statusTotal}>{dash?.totalPlants ?? 0} plantas</Text>
          <AppIcon name="chevron-forward" size={16} color={colors.ink(0.55)} />
        </View>
        <View style={styles.bar}>
          {stats.map((st, i) => (
            <Segment key={st.label} percent={st.value} color={st.color} delay={250 + i * 120} />
          ))}
        </View>
        <View style={styles.statsRow}>
          {stats.map((st) => (
            <View key={st.label} style={[styles.stat, { borderColor: st.color + '55' }]}>
              <View style={styles.statLabelRow}>
                <View style={[styles.dot, { backgroundColor: st.color }]} />
                <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {st.label}
                </Text>
              </View>
              <Text style={styles.statValue}>{formatPercent(st.value)}</Text>
            </View>
          ))}
        </View>
      </View>
    </PressableScale>
  );
}

/** Pedaço da barra segmentada que cresce até a porcentagem. */
function Segment({ percent, color, delay }: { percent: number; color: string; delay: number }) {
  const styles = useStyles(makeStyles);
  const grow = useSharedValue(0);
  useEffect(() => {
    grow.set(0);
    grow.set(withDelay(delay, withTiming(percent, { duration: 700, easing: Easing.out(Easing.cubic) })));
  }, [percent, delay, grow]);
  const style = useAnimatedStyle(() => ({ flexGrow: Math.max(grow.value, 0.001) }));
  if (percent <= 0) return null;
  return <Animated.View style={[styles.segment, { backgroundColor: color }, style]} />;
}

/** Atalho da folha no estilo do perfil: bloco escuro com o ícone colorido num círculo e o nome embaixo. */
function HomeTile({
  icon,
  color,
  label,
  badge,
  onPress,
}: {
  icon: AppIconName;
  color: string;
  label: string;
  /** Número no canto do ícone (some quando é 0) */
  badge?: number;
  onPress: () => void;
}) {
  const styles = useStyles(makeStyles);
  const a11y = badge ? `${label}: ${badge} ${badge === 1 ? 'planta' : 'plantas'}` : label;
  return (
    <PressableScale onPress={onPress} style={styles.flex} scaleTo={0.94} accessibilityRole="button" accessibilityLabel={a11y}>
      <View style={styles.homeTile}>
        <View style={[styles.tileIcon, { backgroundColor: `${color}22` }]}>
          <AppIcon name={icon} size={20} color={color} />
          {badge ? (
            <View style={[styles.tileBadge, { backgroundColor: color }]}>
              <Text style={styles.tileBadgeText}>{badge > 99 ? '99+' : badge}</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}

/** Filtro por status: pílula escura com o ponto da cor do status; a escolhida acende com a borda nessa cor. */
function FilterPill({
  label,
  count,
  color,
  active,
  onPress,
}: {
  label: string;
  count: number;
  color?: string;
  active: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <PressableScale onPress={onPress} scaleTo={0.94} accessibilityRole="button" accessibilityState={{ selected: active }}>
      <View style={[styles.filter, active && { backgroundColor: colors.ink(0.14), borderColor: color ?? colors.ink(0.5) }]}>
        {color ? <View style={[styles.filterDot, { backgroundColor: color }]} /> : null}
        <Text style={[styles.filterText, active && styles.filterTextActive]}>{label}</Text>
        <Text style={styles.filterCount}>{count}</Text>
      </View>
    </PressableScale>
  );
}

/** Planta da lista num bloco escuro: foto ou folha, espécie, quem plantou, status e data (ou a etiqueta "sem local"). */
function PlantRow({ plant, onPress }: { plant: Plant; onPress: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const noPlace = plant.latitude == null || plant.longitude == null;
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${plant.species}, ${statusMeta[plant.fertilizationStatus].label}`}
    >
      <View style={styles.row}>
        {plant.photoUrl ? (
          <Image source={{ uri: plant.photoUrl }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <AppIcon name="leaf" size={20} color={colors.accentInk} />
          </View>
        )}
        <View style={styles.flex}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {plant.species}
          </Text>
          <Text style={styles.rowSub} numberOfLines={1}>
            {plant.planterName}
          </Text>
        </View>
        <View style={styles.trailing}>
          <StatusBadge status={plant.fertilizationStatus} compact />
          {noPlace ? (
            <View style={styles.noPlace}>
              <AppIcon name="location-outline" size={10} color={colors.ink(0.55)} />
              <Text style={styles.noPlaceText}>sem local</Text>
            </View>
          ) : (
            <Text style={styles.rowDate}>{formatDate(plant.plantedAt)}</Text>
          )}
        </View>
      </View>
    </PressableScale>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  stats: { position: 'absolute', top: 0, left: spacing.md, right: spacing.md + 44 + spacing.sm },
  statusCard: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.16),
  },
  statusHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,167,99,0.18)',
  },
  statusTitle: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
  statusTotal: { fontFamily: fonts.medium, fontSize: 12, color: colors.ink(0.6) },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 3, backgroundColor: colors.ink(0.08) },
  segment: { height: '100%', borderRadius: 4, flexBasis: 0 },
  statsRow: { flexDirection: 'row', gap: spacing.sm },
  // Cada status num bloco, como os cartões de "Últimas 8 semanas" do perfil
  stat: {
    flex: 1,
    gap: 2,
    paddingVertical: spacing.sm,
    paddingHorizontal: 8,
    borderRadius: 16,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  statLabel: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 11, color: colors.ink(0.65) },
  statValue: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23, color: colors.text },
  root: { flex: 1, backgroundColor: colors.sheet[3] },
  dim: { backgroundColor: colors.veil(0.3) },
  shade: { position: 'absolute', top: 0, left: 0, right: 0 },
  logo: { width: 30, height: 30, resizeMode: 'contain' },
  hero: { position: 'absolute', top: 0, left: 72, right: 72, alignItems: 'center', gap: 2 },
  controls: { position: 'absolute', top: 0, right: spacing.md, gap: spacing.sm },
  pill: { width: 44, borderRadius: 22, overflow: 'hidden', alignItems: 'center' },
  pillBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pillDivider: { alignSelf: 'center', width: 22, height: StyleSheet.hairlineWidth, backgroundColor: colors.ink(0.3) },
  sheet: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: 'hidden',
  },
  sheetGlass: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -SHEET_RADIUS },
  handleArea: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  grabberHit: { alignSelf: 'stretch', alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.md },
  grabber: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.ink(0.28) },
  body: { flex: 1 },
  searchWrap: { paddingHorizontal: spacing.lg, gap: spacing.sm, paddingBottom: spacing.sm },
  search: {
    ...tile(colors),
    height: 50,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 0 },
  chips: { gap: spacing.sm },
  sheetContent: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  flex: { flex: 1 },
  homeTile: { ...tile(colors), alignItems: 'center', gap: 6, paddingVertical: spacing.md, paddingHorizontal: 4 },
  tileIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { color: colors.ink(0.85), fontFamily: fonts.medium, fontSize: 12 },
  tileBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.base,
  },
  tileBadgeText: { color: '#1a1200', fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14 },
  filter: {
    ...tile(colors),
    height: 38,
    borderRadius: 19,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  filterDot: { width: 8, height: 8, borderRadius: 4 },
  filterText: { color: colors.ink(0.75), fontFamily: fonts.medium, fontSize: 13 },
  filterTextActive: { color: colors.text, fontFamily: fonts.semibold },
  filterCount: { color: colors.ink(0.5), fontFamily: fonts.medium, fontSize: 12 },
  listHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.xs },
  listCount: { color: colors.ink(0.5), fontFamily: fonts.medium, fontSize: 12 },
  row: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(75,227,143,0.13)' },
  rowTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  rowSub: { color: colors.ink(0.55), fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
  rowDate: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 11 },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  barTitle: { flex: 1, textAlign: 'center', color: colors.text, fontFamily: fonts.semibold, fontSize: 17 },
  barCenter: { flex: 1, alignItems: 'center', paddingHorizontal: spacing.sm },
  scopePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    maxWidth: '100%',
    paddingLeft: 14,
    paddingRight: 12,
    borderRadius: 23,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.16),
  },
  scopeText: { flexShrink: 1 },
  scopeCaption: { color: colors.ink(0.55), fontFamily: fonts.medium, fontSize: 10, lineHeight: 13 },
  scopeName: { color: colors.text, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 17 },
  barRight: { flexDirection: 'row', gap: spacing.sm },
  heroGreeting: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.veil(0.82),
    borderWidth: 1,
    borderColor: colors.ink(0.12),
  },
  heroLabel: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 13, color: colors.ink(0.85) },
  heroName: { fontFamily: fonts.semibold, color: colors.text },
  heroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: colors.veil(0.7),
    borderWidth: 1,
    borderColor: 'rgba(120,230,160,0.25)',
  },
  heroPillText: { color: colors.text, fontFamily: fonts.medium, fontSize: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  // Sombra escura em volta do número: destaca do mapa sem precisar de fundo
  heroValue: { fontFamily: fonts.semibold, fontSize: 56, lineHeight: 66, color: colors.text, letterSpacing: -1, ...heroShadow(colors) },
  heroUnit: { fontFamily: fonts.semibold, fontSize: 18, color: colors.text, ...heroShadow(colors) },
  tiles: { flexDirection: 'row', gap: spacing.sm },
  thumb: { width: 44, height: 44, borderRadius: 22 },
  trailing: { alignItems: 'flex-end', gap: 4 },
  noPlace: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.25),
  },
  noPlaceText: { fontFamily: fonts.medium, fontSize: 10, color: colors.ink(0.55) },
  error: { color: colors.vivid(brand.danger), marginTop: spacing.sm },
});

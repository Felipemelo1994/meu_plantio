import { useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import { AppIcon } from '@/components/AppIcon';
import { Camera, GeoJSONSource, Layer, Map, Marker, NativeUserLocation, ViewAnnotation, type CameraRef } from '@maplibre/maplibre-react-native';
import type { FeatureCollection, LineString } from 'geojson';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AddressSearch, type AddressSearchHandle } from './AddressSearch';
import { AreaLayers, type AreaShape } from './AreaLayers';
import { RegionOutline } from './MapModeLayers';
import { PlacePicker, type PlaceFocus } from './PlacePicker';
import { StateShape } from './StateShape';
import { FrostGlass, GlassButton } from './glass';
import { BackgroundBlurTarget } from './glass/BlurTargets';
import { interactiveProps } from './PlantLocationMap';
import { bairroOutline, type Bairro } from '@/lib/bairros';
import { regionBounds, stateByUf } from '@/lib/brStates';
import type { FoundPlace } from '@/lib/geocode';
import { areasGeoJSON, formatArea, ringsBounds, type Ring } from '@/lib/geo';
import { cityShape, type City, type CityShape } from '@/lib/ibge';
import { mapStyleFor, SATELLITE_STYLE } from '@/lib/mapStyle';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';
import { LogoSpinner } from '@/components/LogoRefresh';

/** Sem área nem referência: começa em Manaus. */
const FALLBACK: [number, number] = [-60.02, -3.07];
const round = (n: number) => Math.round(n * 1e7) / 1e7;
/** Cartão de baixo com o raio da folha dos modais. */
const CARD_RADIUS = 28;
/** Altura da busca de endereço no topo, com o espaço até a linha de cima. */
const SEARCH_H = 46 + spacing.sm;

/**
 * "Minha localização" em três toques: `on` mostra a posição com a seta que gira com o celular (o sensor de rotação,
 * que junta giroscópio, acelerômetro e bússola); `compass` faz o mapa seguir a pessoa e girar junto com o celular;
 * o terceiro toque volta o norte para cima.
 */
type GpsMode = 'off' | 'on' | 'compass';

/** Linha aberta (ainda sem 3 pontos) ou polígono fechado. */
function drawData(ring: Ring): GeoJSON.FeatureCollection {
  if (ring.length >= 3) return areasGeoJSON([{ id: 'draw', kind: 'draw', name: '', area: ring }]);
  return {
    type: 'FeatureCollection',
    features: ring.length === 2 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } }] : [],
  };
}

/**
 * Desenhar uma área em tela cheia (núcleo ou plantio): cada toque no mapa marca um canto; segurar um ponto e
 * arrastar move o ponto; "Desfazer" tira o último. Para achar o terreno: busca de endereço no topo, "Ir para"
 * (estado, cidade e bairro), satélite e "minha localização" com a direção do celular.
 * Para plantios, o nome fica no topo e há o botão de remover.
 */
export function AreaPicker({
  visible,
  title,
  initial,
  initialName,
  nameLabel,
  context = [],
  fallback,
  regionUfs,
  startOnRegion = false,
  color: colorProp,
  onClose,
  onConfirm,
  onRemove,
}: {
  visible: boolean;
  title: string;
  initial: Ring;
  /** Com `nameLabel`, pede o nome (plantios). */
  initialName?: string;
  nameLabel?: string;
  /** Outras áreas mostradas de leve como referência. */
  context?: AreaShape[];
  /** Onde começar sem área nem referência: [oeste, sul, leste, norte] (a região do usuário). */
  fallback?: [number, number, number, number] | null;
  /** Estados da região: aparecem com o contorno tracejado, para mostrar onde a área pode ficar. */
  regionUfs?: string[];
  /** Sem área ainda, abre mostrando a região inteira (`fallback`) em vez das áreas de referência (núcleo novo). */
  startOnRegion?: boolean;
  color?: string;
  onClose: () => void;
  onConfirm: (result: { area: Ring; name: string }) => void;
  onRemove?: () => void;
}) {
  const colors = useColors();
  const color = colorProp ?? colors.accentInk;
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraRef>(null);
  const [ring, setRing] = useState<Ring>(initial);
  const [name, setName] = useState(initialName ?? '');
  const [satellite, setSatellite] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gps, setGps] = useState<GpsMode>('off');
  const [error, setError] = useState<string | null>(null);
  const searchRef = useRef<AddressSearchHandle>(null);
  // Lugar achado pela busca (ou bairro marcado só como ponto): um pino com o nome, para saber onde fica
  const [spot, setSpot] = useState<{ center: [number, number]; label: string } | null>(null);
  // Contorno do bairro escolhido em "Ir para"
  const [bairroLine, setBairroLine] = useState<FeatureCollection<LineString> | null>(null);
  // Bairro cujo contorno está chegando (o cartão avisa)
  const [outlining, setOutlining] = useState<string | null>(null);
  // Topo: título, nome (plantios) e a busca; o resto da tela começa abaixo dele
  const topH = insets.top + (nameLabel ? 124 : 70) + SEARCH_H;
  // O toque num ponto também chega ao mapa: ignora o toque do mapa logo depois
  const pointTap = useRef(false);
  // Cartão de baixo: a coluna de botões da lateral fica acima dele, com folga
  const [cardH, setCardH] = useState(330);
  const sideBottom = insets.bottom + spacing.md + cardH + 28;
  // "Ir para": estados da região e as cidades de cada um (lista do IBGE); leva o mapa até o lugar escolhido
  const { height: winH } = useWindowDimensions();
  const regionStates = useMemo(() => (regionUfs ?? []).map(stateByUf).filter((s) => !!s), [regionUfs]);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [place, setPlace] = useState<PlaceFocus>({ uf: null, city: null, bairro: null });
  const [city, setCity] = useState<CityShape | null>(null);
  // Leva o mapa até um lugar. Seguindo a pessoa (bússola), para de seguir antes: senão a câmera volta para ela
  const moveCamera = (move: () => void) => {
    Haptics.selectionAsync().catch(() => {});
    if (gps === 'compass') {
      setGps('on');
      setTimeout(move, 80);
    } else move();
  };
  const fit = (b: [number, number, number, number]) =>
    moveCamera(() =>
      cameraRef.current?.fitBounds(b, {
        padding: { top: topH + 26, bottom: insets.bottom + cardH + 40, left: 28, right: 84 },
        bearing: 0,
        duration: 700,
      }),
    );
  const goTo = (center: [number, number], zoom: number) => moveCamera(() => cameraRef.current?.easeTo({ center, zoom, bearing: 0, duration: 600 }));
  const goToRegion = () => {
    setPlaceOpen(false);
    setPlace({ uf: null, city: null, bairro: null });
    setCity(null);
    setBairroLine(null);
    const b = regionBounds(regionUfs);
    if (b) fit(b);
  };
  const goToState = (uf: string, done = false) => {
    if (done) setPlaceOpen(false);
    setPlace({ uf, city: null, bairro: null });
    setCity(null);
    setBairroLine(null);
    const b = regionBounds([uf]);
    if (b) fit(b);
  };
  /** Contorno da cidade (e enquadra nela, com `frame`). */
  const showCity = (c: City, frame: boolean) =>
    cityShape(c.id)
      .then((shape) => {
        setCity(shape);
        if (frame) fit(shape.bounds);
      })
      .catch(() => setError(`Sem conexão: não deu para achar ${c.name} no mapa.`));
  // Escolhida a cidade, o cartão segue aberto com os bairros dela ("Toda a cidade" fecha)
  const goToCity = (uf: string, c: City, done = false) => {
    if (done) setPlaceOpen(false);
    setPlace({ uf, city: c, bairro: null });
    setBairroLine(null);
    void showCity(c, true);
  };
  const goToBairro = (uf: string, c: City, b: Bairro) => {
    setPlaceOpen(false);
    setPlace({ uf, city: c, bairro: b });
    setBairroLine(null);
    if (!city) void showCity(c, false);
    if (b.bounds) {
      setSpot(null);
      fit(b.bounds);
      setOutlining(b.name);
      bairroOutline(b.id)
        .then(setBairroLine)
        .catch(() => setError(`Sem conexão: não deu para desenhar o contorno de ${b.name}.`))
        .finally(() => setOutlining((n) => (n === b.name ? null : n)));
    } else {
      // Marcado só como ponto: o pino com o nome mostra onde fica
      setSpot({ center: b.center, label: b.name });
      goTo(b.center, 15);
    }
  };
  const goToFound = (r: FoundPlace) => {
    setPlaceOpen(false);
    setSpot({ center: [r.longitude, r.latitude], label: r.title });
    goTo([r.longitude, r.latitude], 16.5);
  };
  // A busca começa pela cidade (ou estado) escolhida em "Ir para"; com um estado só na região, por ele
  const near = place.city
    ? `${place.city.name}, ${stateByUf(place.uf ?? '')?.name ?? place.uf}`
    : place.uf
      ? stateByUf(place.uf)?.name
      : regionStates.length === 1
        ? regionStates[0].name
        : undefined;

  const start = useMemo(
    () =>
      (initial.length ? ringsBounds([initial]) : null) ??
      (startOnRegion ? fallback : null) ??
      ringsBounds(context.map((a) => a.area)) ??
      fallback ??
      null,
    // Só na abertura (o componente é remontado a cada uma)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const draw = useMemo(() => drawData(ring), [ring]);

  const add = (lngLat: [number, number]) => {
    if (pointTap.current) return;
    Haptics.selectionAsync().catch(() => {});
    setRing((r) => [...r, [round(lngLat[0]), round(lngLat[1])]]);
  };

  const locate = async () => {
    Haptics.selectionAsync().catch(() => {});
    // Já mostrando a posição: o segundo toque liga a bússola; o terceiro desliga e volta o norte para cima
    if (gps === 'on') return setGps('compass');
    if (gps === 'compass') {
      setGps('on');
      setTimeout(() => cameraRef.current?.setStop({ bearing: 0, duration: 450 }), 80);
      return;
    }
    setLocating(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('Permita o acesso à localização para usar o GPS.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setGps('on');
      cameraRef.current?.easeTo({ center: [pos.coords.longitude, pos.coords.latitude], zoom: 16.5, duration: 600 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível obter a localização');
    } finally {
      setLocating(false);
    }
  };

  const confirm = () => {
    if (nameLabel && name.trim().length < 2) return setError('Informe o nome do plantio');
    if (ring.length < 3) return setError('Marque pelo menos 3 pontos no mapa');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onConfirm({ area: ring, name: name.trim() });
  };

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        {/* O mapa fica no alvo de desfoque: os botões e o cartão de vidro por cima mostram o mapa desfocado */}
        <BackgroundBlurTarget
          interactive
          background={
            Platform.OS === 'web' ? null : (
              <Map
                {...interactiveProps}
                mapStyle={satellite ? SATELLITE_STYLE : mapStyleFor(colors.scheme)}
                attributionPosition={{ top: topH, left: 12 }}
                onPress={(e) => {
                  // Com a lista de estados ou os resultados da busca abertos, o toque no mapa só fecha
                  if (searchRef.current?.dismiss()) return;
                  if (placeOpen) return setPlaceOpen(false);
                  add(e.nativeEvent.lngLat as [number, number]);
                }}
              >
                <Camera
                  ref={cameraRef}
                  initialViewState={
                    start
                      ? { bounds: start, padding: { top: topH + 16, bottom: 300, left: 40, right: 40 } }
                      : { center: FALLBACK, zoom: 12 }
                  }
                  trackUserLocation={gps === 'compass' ? 'heading' : undefined}
                  // Arrastar o mapa para de seguir a pessoa (a seta continua no ponto dela)
                  onTrackUserLocationChange={(e) => {
                    if (!e.nativeEvent.trackUserLocation) setGps((g) => (g === 'compass' ? 'on' : g));
                  }}
                />
                {/* A posição com a seta da direção do celular */}
                {gps !== 'off' ? <NativeUserLocation mode="heading" /> : null}
                {/* Região tracejada por baixo de tudo: o núcleo é desenhado dentro dela */}
                {regionUfs?.length ? <RegionOutline ufs={regionUfs} mode={satellite ? 'topo' : '2d'} /> : null}
                {/* Cidade escolhida em "Ir para": contorno claro, para achar onde fica o núcleo */}
                {city ? (
                  <GeoJSONSource id="city-outline" data={city.outline}>
                    {/* Abaixo do desenho (a camada aparece depois dele, iria por cima) */}
                    <Layer id="city-fill" type="fill" beforeId="draw-fill" paint={{ 'fill-color': colors.text, 'fill-opacity': 0.05 }} />
                    <Layer id="city-line" type="line" beforeId="draw-fill" paint={{ 'line-color': colors.text, 'line-width': 2, 'line-opacity': 0.8, 'line-dasharray': [3, 2] }} />
                  </GeoJSONSource>
                ) : null}
                {/* Bairro escolhido em "Ir para": contorno tracejado na cor de destaque */}
                {bairroLine ? (
                  <GeoJSONSource id="bairro-outline" data={bairroLine}>
                    <Layer
                      id="bairro-line"
                      type="line"
                      beforeId="draw-fill"
                      layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                      paint={{ 'line-color': colors.accentInk, 'line-width': 3, 'line-opacity': 0.9, 'line-dasharray': [2, 1.5] }}
                    />
                  </GeoJSONSource>
                ) : null}
                <AreaLayers id="context" areas={context} faint />
                <GeoJSONSource id="draw" data={draw}>
                  <Layer id="draw-fill" type="fill" filter={['==', '$type', 'Polygon']} paint={{ 'fill-color': color, 'fill-opacity': 0.25 }} />
                  <Layer id="draw-line" type="line" paint={{ 'line-color': color, 'line-width': 3 }} />
                </GeoJSONSource>
                {ring.map((p, i) => (
                  <ViewAnnotation
                    key={`${i}:${p[0]}:${p[1]}`}
                    id={`v${i}`}
                    lngLat={p}
                    anchor="center"
                    draggable
                    onPress={() => {
                      pointTap.current = true;
                      setTimeout(() => {
                        pointTap.current = false;
                      }, 400);
                    }}
                    onDragEnd={(e) => {
                      const [lon, lat] = e.nativeEvent.lngLat;
                      setRing((r) => r.map((q, j) => (j === i ? [round(lon), round(lat)] : q)));
                    }}
                  >
                    <View style={[styles.vertex, { backgroundColor: color }, i === 0 && styles.vertexFirst]} />
                  </ViewAnnotation>
                ))}
                {/* Lugar achado pela busca: pino com o nome */}
                {spot ? (
                  <Marker id="spot" lngLat={spot.center} anchor="bottom">
                    <View pointerEvents="none" style={styles.spot}>
                      <View style={styles.spotLabel}>
                        <Text style={styles.spotText} numberOfLines={1}>
                          {spot.label}
                        </Text>
                      </View>
                      <View style={styles.spotPin}>
                        <AppIcon name="location" size={16} color={colors.onAccent} />
                      </View>
                    </View>
                  </Marker>
                ) : null}
              </Map>
            )
          }
        >
          {/* Topo: fechar, título e (plantio) nome */}
          <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
            <View style={styles.titleRow}>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={6} style={styles.roundBtn}>
                <FrostGlass radius={23} />
                <AppIcon name="close" size={22} color={colors.text} />
              </Pressable>
              <View style={styles.titlePill}>
                <FrostGlass radius={23} />
                <Text style={styles.title} numberOfLines={1}>
                  {title}
                </Text>
              </View>
              {onRemove ? (
                <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remover plantio" style={styles.roundBtn}>
                  <FrostGlass radius={23} />
                  <AppIcon name="trash-outline" size={20} color={brand.danger} />
                </Pressable>
              ) : null}
            </View>
            {nameLabel ? (
              <View style={styles.nameBox}>
                <FrostGlass radius={20} />
                <Text style={styles.nameLabel}>{nameLabel}</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Ex.: Sítio da Ponte"
                  placeholderTextColor="#A3ABA6"
                  selectionColor={brand.accent}
                  style={styles.nameInput}
                  returnKeyType="done"
                />
              </View>
            ) : null}
            <AddressSearch ref={searchRef} near={near} onPick={goToFound} onFocus={() => setPlaceOpen(false)} />
          </View>

          {/* "Ir para": estados da região e cidades, aberto pelo botão da lateral */}
          {placeOpen && regionUfs?.length ? (
            <PlacePicker
              regionUfs={regionUfs}
              focus={place}
              style={{ bottom: sideBottom, right: spacing.md + 46 + spacing.sm, maxHeight: winH - sideBottom - topH - 6 }}
              onRegion={goToRegion}
              onState={goToState}
              onCity={goToCity}
              onBairro={goToBairro}
            />
          ) : null}

          {/* Lateral: estados da região, satélite e minha localização */}
          <View style={[styles.side, { bottom: sideBottom }]}>
            {regionStates.length ? (
              <Pressable
                onPress={() => setPlaceOpen((o) => !o)}
                accessibilityRole="button"
                accessibilityState={{ expanded: placeOpen }}
                accessibilityLabel="Escolher o estado ou a cidade no mapa"
                style={styles.roundBtn}
              >
                <FrostGlass radius={23} />
                <StateShape ufs={place.uf ? [place.uf] : (regionUfs ?? [])} size={24} color={placeOpen ? colors.accentInk : colors.text} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setSatellite((s) => !s)}
              accessibilityRole="button"
              accessibilityState={{ selected: satellite }}
              accessibilityLabel={satellite ? 'Ver o mapa' : 'Ver o satélite'}
              style={styles.roundBtn}
            >
              <FrostGlass radius={23} />
              <AppIcon name={satellite ? 'map-outline' : 'earth'} size={20} color={satellite ? colors.accentInk : colors.text} />
            </Pressable>
            <Pressable
              onPress={locate}
              accessibilityRole="button"
              accessibilityState={{ selected: gps !== 'off' }}
              accessibilityLabel={
                gps === 'off' ? 'Ir para minha localização' : gps === 'on' ? 'Girar o mapa com o celular' : 'Voltar o norte para cima'
              }
              style={styles.roundBtn}
            >
              <FrostGlass radius={23} />
              {locating ? (
                <LogoSpinner size={20} />
              ) : (
                <AppIcon
                  name={gps === 'compass' ? 'compass' : gps === 'on' ? 'navigate' : 'navigate-outline'}
                  size={20}
                  color={gps === 'off' ? colors.text : colors.accentInk}
                />
              )}
            </Pressable>
          </View>

          {/* Cartão de baixo: tamanho da área, dica e ações */}
          <Animated.View
            entering={FadeInDown.duration(380).delay(120)}
            style={[styles.card, { marginBottom: insets.bottom + spacing.md }]}
            onLayout={(e) => setCardH(Math.round(e.nativeEvent.layout.height))}
          >
            {/* O mesmo vidro da barra de abas e dos modais, com o mapa desfocado aparecendo através dele */}
            <FrostGlass radius={CARD_RADIUS} />
            <View style={styles.cardHead}>
              <View style={[styles.cardIcon, { backgroundColor: `${color}22` }]}>
                <AppIcon name="shapes-outline" size={19} color={color} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>{ring.length >= 3 ? formatArea(ring) : 'Área ainda aberta'}</Text>
                <Text style={styles.cardSub}>
                  {ring.length >= 3
                    ? `${ring.length} pontos`
                    : ring.length
                      ? `Faltam ${3 - ring.length} ${3 - ring.length === 1 ? 'ponto' : 'pontos'} para fechar`
                      : 'Nenhum ponto marcado'}
                </Text>
              </View>
            </View>
            {error ? (
              <Text style={styles.error}>{error}</Text>
            ) : outlining ? (
              <Text style={styles.hint}>Buscando o contorno de {outlining}…</Text>
            ) : (
              <Text style={styles.hint}>
                {startOnRegion && !ring.length
                  ? 'A linha tracejada é a região. Aproxime onde fica o núcleo e toque no mapa para marcar os cantos.'
                  : 'Toque no mapa para marcar os cantos. Segure um ponto e arraste para mover.'}
              </Text>
            )}
            <View style={styles.row}>
              <GlassButton
                style={styles.flex}
                variant="secondary"
                size="sm"
                title="Desfazer"
                icon={<AppIcon name="arrow-undo" size={16} color={colors.text} />}
                onPress={() => setRing((r) => r.slice(0, -1))}
                disabled={!ring.length}
              />
              <GlassButton
                style={styles.flex}
                variant="secondary"
                size="sm"
                title="Limpar"
                icon={<AppIcon name="close-circle-outline" size={16} color={colors.text} />}
                onPress={() => setRing([])}
                disabled={!ring.length}
              />
            </View>
            <GlassButton
              title="Usar esta área"
              icon={<AppIcon name="checkmark-circle" size={20} color={colors.onAccent} />}
              onPress={confirm}
              disabled={ring.length < 3}
            />
          </Animated.View>
        </BackgroundBlurTarget>
      </View>
    </Modal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.mapLand },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.sm },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: spacing.md, gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titlePill: { flex: 1, height: 46, borderRadius: 23, justifyContent: 'center', paddingHorizontal: 18 },
  title: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  roundBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  nameBox: { borderRadius: 20, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  nameLabel: { color: colors.accentInk, fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase' },
  nameInput: { color: colors.text, fontFamily: fonts.medium, fontSize: 16, paddingVertical: 6 },
  side: { position: 'absolute', right: spacing.md, gap: spacing.sm, alignItems: 'center' },
  vertex: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: colors.text },
  // Pino do lugar achado: o nome numa etiqueta e a ponta no lugar
  spot: { alignItems: 'center', maxWidth: 220 },
  spotLabel: {
    backgroundColor: colors.base,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.2),
  },
  spotText: { color: colors.text, fontFamily: fonts.semibold, fontSize: 12 },
  spotPin: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accentInk,
    borderWidth: 2.5,
    borderColor: '#F3F6F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vertexFirst: { width: 22, height: 22, borderRadius: 11 },
  // Mesma folha, cabeçalho e textos dos modais (GlassModal)
  card: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: 0,
    borderRadius: CARD_RADIUS,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.16),
    padding: spacing.lg,
    gap: spacing.md,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 20, lineHeight: 27 },
  cardSub: { color: colors.ink(0.65), fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
  hint: { color: colors.ink(0.65), fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, marginTop: -4 },
  error: { color: colors.vivid(brand.danger), fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, marginTop: -4 },
});

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { Camera, Map, Marker, NativeUserLocation, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassButton, GlassLayer } from './glass';
import { LeafStamp } from './LeafStamp';
import { interactiveProps, plantPoints, type MapPoint } from './PlantLocationMap';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { regionBounds } from '@/lib/brStates';
import { brand, fonts, motion, spacing } from '@/theme/tokens';
import * as Haptics from 'expo-haptics';

export interface Coords {
  latitude: number;
  longitude: number;
}

/** Local escolhido: coordenadas, endereço legível e a precisão do GPS (quando veio do GPS e não foi ajustado). */
export interface PickedLocation {
  coords: Coords;
  address: string;
  accuracy: number | null;
}

/** Endereço em duas linhas: rua e número em cima; bairro, cidade e estado embaixo. */
interface Place {
  title: string;
  subtitle: string;
}

/** Sem local, sem GPS e sem região conhecida: começa em Manaus. */
const FALLBACK: Coords = { latitude: -3.1019, longitude: -60.025 };
/** Zoom ao ir para um local (rua e quadra visíveis). */
const NEAR_ZOOM = 16.5;
const CARD_GLASS = ['rgba(12,26,18,0.92)', 'rgba(6,14,9,0.96)'] as const;

type Bounds = [number, number, number, number];
const inside = (b: Bounds, c: Coords) => c.longitude >= b[0] && c.longitude <= b[2] && c.latitude >= b[1] && c.latitude <= b[3];

function toPlace(a: Location.LocationGeocodedAddress | undefined): Place | null {
  if (!a) return null;
  const street = [a.street, a.streetNumber].filter(Boolean).join(', ');
  const title = street || a.name || a.district || a.city || 'Local sem nome';
  const subtitle = [a.district !== title ? a.district : null, a.city ?? a.subregion, a.region].filter(Boolean).join(' · ');
  return { title, subtitle };
}

async function reverse(c: Coords): Promise<Place | null> {
  try {
    const [a] = await Location.reverseGeocodeAsync(c);
    return toPlace(a);
  } catch {
    return null;
  }
}

/** Distância em metros entre dois pontos (aproximação plana, boa para distâncias curtas). */
function meters(a: Coords, b: Coords) {
  const k = 111_320;
  const dx = (a.longitude - b.longitude) * k * Math.cos((a.latitude * Math.PI) / 180);
  const dy = (a.latitude - b.latitude) * k;
  return Math.hypot(dx, dy);
}

/**
 * Escolher o local do plantio em tela cheia: o mapa inteiro com um pino fixo no centro (arrasta o mapa para
 * ajustar; o pino levanta enquanto o mapa se move e assenta com mola), busca de endereço no alto, botões de
 * localização e zoom na lateral e um cartão de vidro embaixo com o endereço, as coordenadas e a precisão do GPS.
 * As outras plantas aparecem como pontos para dar referência.
 */
export function LocationPicker({
  visible,
  initial,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  initial: Coords | null;
  onClose: () => void;
  onConfirm: (picked: PickedLocation) => void;
}) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  // Região do usuário: sem local escolhido, o mapa abre mostrando ela
  const area = regionBounds(user?.nucleo.region?.ufs);
  const home: Coords = area ? { latitude: (area[1] + area[3]) / 2, longitude: (area[0] + area[2]) / 2 } : FALLBACK;
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [center, setCenter] = useState<Coords>(initial ?? home);
  const [place, setPlace] = useState<Place | null>(null);
  const [resolving, setResolving] = useState(true);
  // Posição do GPS e a precisão dela: some quando o pino é arrastado para longe
  const [gps, setGps] = useState<{ coords: Coords; accuracy: number | null } | null>(null);
  // Sem local escolhido, já abre buscando o GPS
  const [locating, setLocating] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [points, setPoints] = useState<MapPoint[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<(Place & Coords)[] | null>(null);
  const [searching, setSearching] = useState(false);
  const lookup = useRef(0);

  // Pino: levanta enquanto o mapa se move
  const lift = useSharedValue(0);
  const pinStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -14 * lift.value }, { scale: 1 + 0.06 * lift.value }] }));
  const shadowStyle = useAnimatedStyle(() => ({ opacity: 0.55 - 0.3 * lift.value, transform: [{ scale: 1 - 0.35 * lift.value }] }));

  // O mapa ainda não estava pronto quando chegou um destino: vai para ele assim que ficar
  const ready = useRef(false);
  const pending = useRef<Coords | null>(null);
  // A pessoa já arrastou o mapa: o GPS automático da abertura não puxa o mapa de volta
  const touched = useRef(false);

  const moveTo = (c: Coords) => {
    if (!ready.current) {
      pending.current = c;
      return;
    }
    cameraRef.current?.easeTo({ center: [c.longitude, c.latitude], zoom: NEAR_ZOOM, duration: 450 });
  };

  const resolve = (c: Coords) => {
    const id = ++lookup.current;
    setResolving(true);
    void reverse(c).then((p) => {
      if (id !== lookup.current) return; // chegou depois de outra busca
      setPlace(p);
      setResolving(false);
    });
  };

  // Busca o GPS e centraliza o mapa (só mexe no estado depois de esperar algo: pode rodar no efeito de abertura)
  const fetchGps = async (auto = false) => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('Permita o acesso à localização para usar o GPS.');
      // Mostra logo a última posição conhecida e refina com a atual
      // Na abertura, o GPS só leva o mapa até a pessoa se ela estiver dentro da região dela
      const follow = (c: Coords) => !auto || (!touched.current && (!area || inside(area, c)));
      const last = await Location.getLastKnownPositionAsync();
      const lastC = last ? { latitude: last.coords.latitude, longitude: last.coords.longitude } : null;
      if (lastC && follow(lastC)) moveTo(lastC);
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const c = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setGps({ coords: c, accuracy: pos.coords.accuracy ?? null });
      if (follow(c)) moveTo(c);
      Haptics.selectionAsync().catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível obter a localização');
    } finally {
      setLocating(false);
    }
  };

  const locate = () => {
    setLocating(true);
    setError(null);
    void fetchGps();
  };

  // Ao abrir: centraliza no local já escolhido ou busca o GPS; carrega as outras plantas como referência
  // O componente é remontado a cada abertura (`key` no pai): o estado começa limpo e aqui só busca dados
  useEffect(() => {
    if (!visible) return;
    const start = initial ?? home;
    const id = ++lookup.current;
    void reverse(start).then((p) => {
      if (id !== lookup.current) return;
      setPlace(p);
      setResolving(false);
    });
    // Fora do corpo do efeito: o GPS responde depois e só então atualiza o estado
    if (!initial) void Promise.resolve().then(() => fetchGps(true));
    api
      .plants()
      .then((all) => setPoints(plantPoints(all)))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const search = async () => {
    const q = query.trim();
    if (q.length < 3) return;
    Keyboard.dismiss();
    setSearching(true);
    try {
      const found = (await Location.geocodeAsync(q)).slice(0, 4);
      const named = await Promise.all(
        found.map(async (f) => {
          const c = { latitude: f.latitude, longitude: f.longitude };
          const p = (await reverse(c)) ?? { title: q, subtitle: `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}` };
          return { ...p, ...c };
        }),
      );
      setResults(named);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const pickResult = (r: Place & Coords) => {
    setResults(null);
    setQuery(r.title);
    moveTo(r);
  };

  const confirm = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const address = place ? [place.title, place.subtitle].filter(Boolean).join(' - ') : '';
    onConfirm({ coords: center, address, accuracy: onGps ? (gps?.accuracy ?? null) : null });
  };

  const zoom = async (delta: number) => {
    try {
      const z = await mapRef.current?.getZoom();
      if (z != null) cameraRef.current?.zoomTo(z + delta, { duration: 250 });
    } catch {
      /* mapa ainda não está pronto */
    }
  };

  // O pino ainda está sobre o ponto do GPS? (dentro da precisão, ou a 10 m)
  const onGps = !!gps && meters(gps.coords, center) <= Math.max(gps.accuracy ?? 0, 10);

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        {Platform.OS === 'web' ? null : (
          <Map
            ref={mapRef}
            {...interactiveProps}
            attributionPosition={{ top: insets.top + 64, left: 12 }}
            onDidFinishLoadingMap={() => {
              ready.current = true;
              if (pending.current) moveTo(pending.current);
              pending.current = null;
            }}
            onRegionWillChange={(e) => {
              // Arrastado pela pessoa: o GPS automático da abertura não puxa o mapa de volta
              if (e.nativeEvent.userInteraction) touched.current = true;
              lift.set(withSpring(1, motion.press));
            }}
            onRegionDidChange={(e) => {
              lift.set(withSpring(0, motion.spring));
              const [longitude, latitude] = e.nativeEvent.center;
              const c = { latitude, longitude };
              setCenter(c);
              resolve(c);
            }}
          >
            <Camera
              ref={cameraRef}
              initialViewState={
                initial
                  ? { center: [initial.longitude, initial.latitude], zoom: NEAR_ZOOM }
                  : area
                    ? { bounds: area, padding: { top: insets.top + 80, bottom: 320, left: 24, right: 24 } }
                    : { center: [FALLBACK.longitude, FALLBACK.latitude], zoom: 12 }
              }
            />
            {gps ? <NativeUserLocation /> : null}
            {points.map((p) => (
              <Marker key={p.id} id={p.id} lngLat={[p.longitude, p.latitude]} anchor="center">
                <View style={[styles.point, { backgroundColor: p.color }]} accessibilityLabel={p.label} />
              </Marker>
            ))}
          </Map>
        )}

        {/* Pino fixo no centro do mapa: a ponta marca o local */}
        <View pointerEvents="none" style={styles.pinWrap}>
          <Animated.View style={[styles.pinShadow, shadowStyle]} />
          <Animated.View style={[styles.pin, pinStyle]}>
            <View style={styles.pinHead}>
              <LeafStamp size={22} color="#06110A" />
            </View>
            <View style={styles.pinTail} />
          </Animated.View>
        </View>

        {/* Topo: fechar + busca de endereço */}
        <View style={[styles.top, { paddingTop: insets.top + spacing.sm }]}>
          <View style={styles.searchRow}>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Fechar" hitSlop={6} style={styles.roundBtn}>
              <GlassLayer radius={23} fill={CARD_GLASS} />
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
            <View style={styles.search}>
              <GlassLayer radius={23} fill={CARD_GLASS} />
              <Ionicons name="search" size={18} color="rgba(255,255,255,0.7)" />
              <TextInput
                value={query}
                onChangeText={(v) => {
                  setQuery(v);
                  if (!v) setResults(null);
                }}
                onSubmitEditing={search}
                placeholder="Buscar endereço ou lugar"
                placeholderTextColor="#A3ABA6"
                returnKeyType="search"
                selectionColor={brand.accent}
                style={styles.searchInput}
              />
              {searching ? <ActivityIndicator size="small" color={brand.accentBright} /> : null}
              {query && !searching ? (
                <Pressable
                  onPress={() => {
                    setQuery('');
                    setResults(null);
                  }}
                  hitSlop={8}
                  accessibilityLabel="Limpar busca"
                >
                  <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.6)" />
                </Pressable>
              ) : null}
            </View>
          </View>
          {results ? (
            <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOut.duration(150)} style={styles.results}>
              <GlassLayer radius={22} fill={CARD_GLASS} />
              {results.length === 0 ? (
                <Text style={styles.empty}>Nenhum lugar encontrado. Tente rua, bairro ou cidade.</Text>
              ) : (
                results.map((r, i) => (
                  <Pressable
                    key={`${r.latitude},${r.longitude}`}
                    onPress={() => pickResult(r)}
                    style={[styles.result, i > 0 && styles.resultDivider]}
                    accessibilityRole="button"
                  >
                    <View style={styles.resultIcon}>
                      <Ionicons name="location" size={16} color={brand.accentBright} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.resultTitle} numberOfLines={1}>
                        {r.title}
                      </Text>
                      {r.subtitle ? (
                        <Text style={styles.resultSub} numberOfLines={1}>
                          {r.subtitle}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                ))
              )}
            </Animated.View>
          ) : null}
        </View>

        {/* Lateral: minha localização e zoom */}
        <View style={[styles.side, { bottom: insets.bottom + 262 }]}>
          <Pressable onPress={locate} accessibilityRole="button" accessibilityLabel="Ir para minha localização" style={styles.roundBtn}>
            <GlassLayer radius={23} fill={CARD_GLASS} />
            {locating ? (
              <ActivityIndicator size="small" color={brand.accentBright} />
            ) : (
              <Ionicons name={onGps ? 'navigate' : 'navigate-outline'} size={20} color={onGps ? brand.accentBright : '#fff'} />
            )}
          </Pressable>
          <View style={styles.zoom}>
            <GlassLayer radius={23} fill={CARD_GLASS} />
            <Pressable onPress={() => zoom(1)} accessibilityRole="button" accessibilityLabel="Aproximar" style={styles.zoomBtn}>
              <Ionicons name="add" size={22} color="#fff" />
            </Pressable>
            <View style={styles.zoomDivider} />
            <Pressable onPress={() => zoom(-1)} accessibilityRole="button" accessibilityLabel="Afastar" style={styles.zoomBtn}>
              <Ionicons name="remove" size={22} color="#fff" />
            </Pressable>
          </View>
        </View>

        {/* Cartão do local escolhido */}
        <Animated.View entering={FadeInDown.duration(380).delay(120)} style={[styles.card, { marginBottom: insets.bottom + spacing.md }]}>
          <GlassLayer radius={28} fill={CARD_GLASS} />
          <View style={styles.cardHead}>
            <View style={styles.cardIcon}>
              <Ionicons name="location" size={22} color={brand.accentBright} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.eyebrow}>Local do plantio</Text>
              {resolving && !place ? (
                <Text style={styles.cardTitle}>Buscando endereço…</Text>
              ) : (
                <Animated.Text key={place?.title ?? 'none'} entering={FadeIn.duration(200)} style={styles.cardTitle} numberOfLines={1}>
                  {place?.title ?? 'Local selecionado'}
                </Animated.Text>
              )}
              {place?.subtitle ? (
                <Text style={styles.cardSub} numberOfLines={1}>
                  {place.subtitle}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.chips}>
            <Chip icon="locate-outline" text={`${center.latitude.toFixed(5)}, ${center.longitude.toFixed(5)}`} />
            {onGps ? (
              <Chip
                icon="cellular"
                text={gps?.accuracy != null ? `GPS ± ${Math.round(gps.accuracy)} m` : 'GPS'}
                color={gps?.accuracy != null && gps.accuracy > 30 ? brand.warning : brand.accentBright}
              />
            ) : (
              <Chip icon="hand-left-outline" text="Ajustado no mapa" />
            )}
          </View>

          {error ? (
            <Text style={styles.error}>{error}</Text>
          ) : (
            <Text style={styles.hint}>Arraste o mapa para pôr o pino no lugar exato da muda.</Text>
          )}

          <GlassButton
            title="Confirmar local"
            icon={<Ionicons name="checkmark-circle" size={20} color="#fff" />}
            onPress={confirm}
            disabled={resolving && !place}
          />
        </Animated.View>
      </View>
    </Modal>
  );
}

function Chip({ icon, text, color = 'rgba(255,255,255,0.75)' }: { icon: keyof typeof Ionicons.glyphMap; text: string; color?: string }) {
  return (
    <View style={styles.chip}>
      <Ionicons name={icon} size={13} color={color} />
      <Text style={[styles.chipText, { color }]}>{text}</Text>
    </View>
  );
}

const PIN = 44;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0d1a13' },
  flex: { flex: 1 },
  pinWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  // A ponta do pino fica exatamente no centro do mapa
  pin: { position: 'absolute', top: '50%', marginTop: -(PIN + 12), alignItems: 'center' },
  pinHead: {
    width: PIN,
    height: PIN,
    borderRadius: PIN / 2,
    backgroundColor: brand.accentBright,
    borderWidth: 3,
    borderColor: '#F3F6F1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinTail: { width: 3, height: 14, marginTop: -2, borderRadius: 2, backgroundColor: '#F3F6F1' },
  pinShadow: { position: 'absolute', top: '50%', marginTop: -3, width: 16, height: 6, borderRadius: 4, backgroundColor: '#000' },
  top: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: spacing.md, gap: spacing.sm },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  roundBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  search: { flex: 1, height: 46, borderRadius: 23, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  searchInput: { flex: 1, color: '#fff', fontFamily: fonts.regular, fontSize: 14, paddingVertical: 0 },
  results: { borderRadius: 22, overflow: 'hidden', paddingVertical: 4 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  resultDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)' },
  resultIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(35,167,99,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitle: { color: '#fff', fontFamily: fonts.semibold, fontSize: 14 },
  resultSub: { color: 'rgba(255,255,255,0.6)', fontFamily: fonts.regular, fontSize: 12 },
  empty: { color: 'rgba(255,255,255,0.7)', fontFamily: fonts.regular, fontSize: 13, padding: 14 },
  side: { position: 'absolute', right: spacing.md, gap: spacing.sm, alignItems: 'center' },
  zoom: { width: 46, borderRadius: 23, overflow: 'hidden', alignItems: 'center' },
  zoomBtn: { width: 46, height: 44, alignItems: 'center', justifyContent: 'center' },
  zoomDivider: { width: 22, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.3)' },
  point: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: '#08140D' },
  card: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: 0, borderRadius: 28, padding: spacing.lg, gap: spacing.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(35,167,99,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: { color: brand.accentBright, fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase' },
  cardTitle: { color: '#fff', fontFamily: fonts.semibold, fontSize: 17, lineHeight: 24 },
  cardSub: { color: 'rgba(255,255,255,0.62)', fontFamily: fonts.regular, fontSize: 13 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  chipText: { fontFamily: fonts.medium, fontSize: 12 },
  hint: { color: 'rgba(255,255,255,0.55)', fontFamily: fonts.regular, fontSize: 12, marginTop: -4 },
  error: { color: brand.danger, fontFamily: fonts.medium, fontSize: 12, marginTop: -4 },
});

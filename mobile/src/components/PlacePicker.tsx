import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputInstance, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeInRight, FadeOutRight } from 'react-native-reanimated';
import { AppIcon } from '@/components/AppIcon';
import { FrostGlass } from './glass';
import { StateShape } from './StateShape';
import { bairrosOf, type Bairro } from '@/lib/bairros';
import { stateByUf } from '@/lib/brStates';
import { citiesOf, fold, type City } from '@/lib/ibge';
import { brand, fonts, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';
import { LogoSpinner } from '@/components/LogoRefresh';

/** Altura fixa de cada cidade: a lista sabe onde cada uma está e reabre já rolada até a escolhida. */
const CITY_H = 44;

/**
 * Escolher numa lista com a busca aberta: tira o foco da busca (o teclado fecha) e só depois segue. Trocando a lista
 * na hora, o campo sai da tela antes de o teclado fechar e o Android passa o foco para o mapa com o teclado aberto
 * (o Keyboard.dismiss também não resolve dentro do Modal).
 */
function pickAfterBlur(input: TextInputInstance | null, go: () => void) {
  if (!input?.isFocused()) return go();
  input.blur();
  setTimeout(go, 60);
}

/** Onde o mapa está: a região inteira (`uf` nulo), um estado, uma cidade dele ou um bairro da cidade. */
export type PlaceFocus = { uf: string | null; city: City | null; bairro: Bairro | null };

/**
 * Cartão "Ir para" ao lado dos botões do mapa: primeiro os estados da região, depois as cidades do estado escolhido
 * e, escolhida a cidade, os bairros dela (cidades e bairros com busca). Com um estado só na região, abre direto nas
 * cidades dele; reabrindo, volta ao último passo.
 */
export function PlacePicker({
  regionUfs,
  focus,
  style,
  onRegion,
  onState,
  onCity,
  onBairro,
}: {
  regionUfs: string[];
  focus: PlaceFocus;
  style?: StyleProp<ViewStyle>;
  onRegion: () => void;
  /** `done`: o estado é o destino ("Todo o estado"), o cartão pode fechar; sem ele, seguem as cidades. */
  onState: (uf: string, done?: boolean) => void;
  /** `done`: a cidade é o destino ("Toda a cidade"), o cartão pode fechar; sem ele, seguem os bairros. */
  onCity: (uf: string, city: City, done?: boolean) => void;
  onBairro: (uf: string, city: City, bairro: Bairro) => void;
}) {
  const styles = useStyles(makeStyles);
  const states = useMemo(() => regionUfs.map(stateByUf).filter((s) => !!s), [regionUfs]);
  const single = states.length === 1 ? states[0].uf : null;
  // Estado cujas cidades estão na lista (nulo: lista de estados). Reabrindo, volta ao estado já escolhido
  const [uf, setUf] = useState<string | null>(single ?? focus.uf);
  // Cidade cujos bairros estão na lista (nula: lista de cidades)
  const [city, setCity] = useState<City | null>(focus.uf === uf ? focus.city : null);

  return (
    <Animated.View entering={FadeInRight.duration(220)} exiting={FadeOutRight.duration(160)} style={[styles.card, uf && styles.cardTall, style]}>
      <FrostGlass radius={22} />
      {uf && city ? (
        <BairroList
          key={city.id}
          city={city}
          focus={focus}
          onBack={() => setCity(null)}
          onCity={() => onCity(uf, city, true)}
          onBairro={(b) => onBairro(uf, city, b)}
        />
      ) : uf ? (
        <CityList
          key={uf}
          uf={uf}
          focus={focus}
          onBack={single ? undefined : () => setUf(null)}
          onState={() => onState(uf, true)}
          onCity={(c) => {
            onCity(uf, c);
            setCity(c);
          }}
        />
      ) : (
        <Animated.View entering={FadeIn.duration(180)}>
          <Text style={styles.title}>Ir para</Text>
          {states.length > 1 ? (
            <Row
              shape={regionUfs}
              label="Região inteira"
              sub={`${states.length} estados`}
              active={!focus.uf}
              onPress={onRegion}
            />
          ) : null}
          {states.map((s) => (
            <Row
              key={s.uf}
              shape={[s.uf]}
              label={s.name}
              sub={`${s.uf} · ver as cidades`}
              active={focus.uf === s.uf && !focus.city}
              chevron
              onPress={() => {
                onState(s.uf);
                setUf(s.uf);
              }}
            />
          ))}
        </Animated.View>
      )}
    </Animated.View>
  );
}

/** Cidades de um estado, com busca; "Todo o estado" volta a enquadrar o estado. */
function CityList({
  uf,
  focus,
  onBack,
  onState,
  onCity,
}: {
  uf: string;
  focus: PlaceFocus;
  onBack?: () => void;
  onState: () => void;
  onCity: (c: City) => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const state = stateByUf(uf);
  const [cities, setCities] = useState<City[] | null>(null);
  const input = useRef<TextInputInstance>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    citiesOf(uf)
      .then((list) => alive && setCities(list))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [uf, attempt]);

  const shown = useMemo(() => {
    const needle = fold(q.trim());
    return needle ? (cities ?? []).filter((c) => fold(c.name).includes(needle)) : (cities ?? []);
  }, [cities, q]);
  // Cidade já escolhida: a lista abre rolada até ela, com duas cidades acima para dar contexto
  const chosenAt = focus.city && focus.uf === uf ? (cities ?? []).findIndex((c) => c.id === focus.city!.id) : -1;

  return (
    <Animated.View entering={FadeIn.duration(180)} style={styles.flex}>
      <View style={styles.head}>
        {onBack ? (
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Voltar aos estados" hitSlop={8} style={styles.back}>
            <AppIcon name="chevron-back" size={18} color={colors.text} />
          </Pressable>
        ) : null}
        <Text style={[styles.title, styles.flex]} numberOfLines={1}>
          Cidades {state ? `de ${state.name}` : ''}
        </Text>
      </View>

      <View style={styles.search}>
        <AppIcon name="search" size={16} color={colors.ink(0.55)} />
        <TextInput
          ref={input}
          value={q}
          onChangeText={setQ}
          placeholder="Buscar cidade"
          placeholderTextColor={colors.ink(0.4)}
          selectionColor={brand.accent}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Limpar busca">
            <AppIcon name="close-circle-outline" size={16} color={colors.ink(0.55)} />
          </Pressable>
        ) : null}
      </View>

      {!q ? <Row shape={[uf]} label="Todo o estado" sub={state?.name ?? uf} active={focus.uf === uf && !focus.city} onPress={onState} /> : null}

      {failed ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Sem conexão: não deu para carregar as cidades.</Text>
          <Pressable
            onPress={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.retry}>Tentar de novo</Text>
          </Pressable>
        </View>
      ) : !cities ? (
        <LogoSpinner size={24} style={styles.loading} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(c) => String(c.id)}
          keyboardShouldPersistTaps="handled"
          style={styles.flex}
          initialNumToRender={14}
          getItemLayout={(_, index) => ({ length: CITY_H, offset: CITY_H * index, index })}
          initialScrollIndex={chosenAt > 2 ? chosenAt - 2 : undefined}
          ListEmptyComponent={<Text style={styles.emptyText}>Nenhuma cidade com “{q.trim()}”.</Text>}
          renderItem={({ item }) => {
            const active = focus.city?.id === item.id;
            return (
              <Pressable
                onPress={() => pickAfterBlur(input.current, () => onCity(item))}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Ir para ${item.name}`}
                style={({ pressed }) => [styles.city, active && styles.rowActive, pressed && styles.rowPressed]}
              >
                <AppIcon name="location" size={15} color={active ? colors.accentInk : colors.ink(0.45)} />
                <Text style={[styles.cityName, active && styles.cityNameActive]} numberOfLines={1}>
                  {item.name}
                </Text>
                <AppIcon name="chevron-forward" size={15} color={active ? colors.accentInk : colors.ink(0.35)} />
              </Pressable>
            );
          }}
        />
      )}
    </Animated.View>
  );
}

/**
 * Bairros de uma cidade (do OpenStreetMap), com busca; "Toda a cidade" volta a enquadrar a cidade. Os bairros com
 * contorno levam o ícone de área; os marcados só como ponto (conjuntos, comunidades), o de local.
 */
function BairroList({
  city,
  focus,
  onBack,
  onCity,
  onBairro,
}: {
  city: City;
  focus: PlaceFocus;
  onBack: () => void;
  onCity: () => void;
  onBairro: (b: Bairro) => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [bairros, setBairros] = useState<Bairro[] | null>(null);
  const input = useRef<TextInputInstance>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    bairrosOf(city.id)
      .then((list) => alive && setBairros(list))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [city.id, attempt]);

  const shown = useMemo(() => {
    const needle = fold(q.trim());
    return needle ? (bairros ?? []).filter((b) => fold(b.name).includes(needle)) : (bairros ?? []);
  }, [bairros, q]);
  const chosenAt = focus.bairro && focus.city?.id === city.id ? (bairros ?? []).findIndex((b) => b.id === focus.bairro!.id) : -1;
  const wholeCity = focus.city?.id === city.id && !focus.bairro;

  return (
    <Animated.View entering={FadeIn.duration(180)} style={styles.flex}>
      <View style={styles.head}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Voltar às cidades" hitSlop={8} style={styles.back}>
          <AppIcon name="chevron-back" size={18} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, styles.flex]} numberOfLines={1}>
          Bairros de {city.name}
        </Text>
      </View>

      <View style={styles.search}>
        <AppIcon name="search" size={16} color={colors.ink(0.55)} />
        <TextInput
          ref={input}
          value={q}
          onChangeText={setQ}
          placeholder="Buscar bairro"
          placeholderTextColor={colors.ink(0.4)}
          selectionColor={brand.accent}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Limpar busca">
            <AppIcon name="close-circle-outline" size={16} color={colors.ink(0.55)} />
          </Pressable>
        ) : null}
      </View>

      {!q ? (
        <Pressable
          onPress={onCity}
          accessibilityRole="button"
          accessibilityState={{ selected: wholeCity }}
          accessibilityLabel={`Ir para toda a cidade de ${city.name}`}
          style={({ pressed }) => [styles.city, wholeCity && styles.rowActive, pressed && styles.rowPressed]}
        >
          <AppIcon name="map-outline" size={15} color={wholeCity ? colors.accentInk : colors.ink(0.6)} />
          <Text style={[styles.cityName, styles.cityNameActive]} numberOfLines={1}>
            Toda a cidade
          </Text>
          {wholeCity ? <AppIcon name="checkmark-circle" size={16} color={colors.accentInk} /> : null}
        </Pressable>
      ) : null}

      {failed ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Sem conexão: não deu para carregar os bairros.</Text>
          <Pressable
            onPress={() => {
              setFailed(false);
              setAttempt((n) => n + 1);
            }}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.retry}>Tentar de novo</Text>
          </Pressable>
        </View>
      ) : !bairros ? (
        <LogoSpinner size={24} style={styles.loading} />
      ) : (
        <FlatList
          data={shown}
          keyExtractor={(b) => b.id}
          keyboardShouldPersistTaps="handled"
          style={styles.flex}
          initialNumToRender={14}
          getItemLayout={(_, index) => ({ length: CITY_H, offset: CITY_H * index, index })}
          initialScrollIndex={chosenAt > 2 ? chosenAt - 2 : undefined}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {q ? `Nenhum bairro com “${q.trim()}”.` : `O mapa aberto (OpenStreetMap) ainda não tem os bairros de ${city.name}.`}
            </Text>
          }
          renderItem={({ item }) => {
            const active = focus.bairro?.id === item.id;
            return (
              <Pressable
                onPress={() => pickAfterBlur(input.current, () => onBairro(item))}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Ir para o bairro ${item.name}`}
                style={({ pressed }) => [styles.city, active && styles.rowActive, pressed && styles.rowPressed]}
              >
                <AppIcon
                  name={item.bounds ? 'shapes-outline' : 'location'}
                  size={15}
                  color={active ? colors.accentInk : colors.ink(0.45)}
                />
                <Text style={[styles.cityName, active && styles.cityNameActive]} numberOfLines={1}>
                  {item.name}
                </Text>
                {active ? <AppIcon name="checkmark-circle" size={16} color={colors.accentInk} /> : null}
              </Pressable>
            );
          }}
        />
      )}
    </Animated.View>
  );
}

/** Linha de estado (ou da região): contorno, nome e detalhe. */
function Row({
  shape,
  label,
  sub,
  active,
  chevron,
  onPress,
}: {
  shape: string[];
  label: string;
  sub: string;
  active: boolean;
  chevron?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`Ir para ${label}`}
      style={({ pressed }) => [styles.row, active && styles.rowActive, pressed && styles.rowPressed]}
    >
      <StateShape ufs={shape} size={30} color={active ? colors.accentInk : colors.ink(0.8)} />
      <View style={styles.flex}>
        <Text style={styles.rowName} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.rowSub}>{sub}</Text>
      </View>
      {chevron ? (
        <AppIcon name="chevron-forward" size={16} color={colors.ink(0.45)} />
      ) : active ? (
        <AppIcon name="checkmark-circle" size={18} color={colors.accentInk} />
      ) : null}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  card: { position: 'absolute', width: 260, borderRadius: 22, padding: 8, overflow: 'hidden' },
  // Com as cidades, o cartão ocupa a altura toda que tem (a lista rola dentro)
  cardTall: { height: 420 },
  title: {
    color: colors.ink(0.5),
    fontFamily: fonts.semibold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    paddingTop: 4,
    paddingBottom: 4,
  },
  head: { flexDirection: 'row', alignItems: 'center' },
  back: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginLeft: 2 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 4,
    marginBottom: 4,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.ink(0.07),
    borderWidth: 1,
    borderColor: colors.ink(0.08),
  },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 14, paddingVertical: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16 },
  rowActive: { backgroundColor: 'rgba(120,230,160,0.12)' },
  rowPressed: { backgroundColor: colors.ink(0.08) },
  rowName: { color: colors.text, fontFamily: fonts.medium, fontSize: 14 },
  rowSub: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 11 },
  city: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, height: CITY_H, borderRadius: 14 },
  cityName: { flex: 1, color: colors.ink(0.9), fontFamily: fonts.regular, fontSize: 14 },
  cityNameActive: { color: colors.text, fontFamily: fonts.semibold },
  loading: { marginTop: 24, alignSelf: 'center' },
  empty: { padding: 12, gap: 8 },
  emptyText: { color: colors.ink(0.55), fontFamily: fonts.regular, fontSize: 12, padding: 12 },
  retry: { color: colors.accentInk, fontFamily: fonts.semibold, fontSize: 13, paddingHorizontal: 12 },
});

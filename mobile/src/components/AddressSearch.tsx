import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { AppIcon } from '@/components/AppIcon';
import { LogoSpinner } from '@/components/LogoRefresh';
import { searchPlaces, type FoundPlace } from '@/lib/geocode';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';
import { FrostGlass } from './glass';

export interface AddressSearchHandle {
  /** Fecha os resultados e o teclado; diz se havia algo aberto (o toque no mapa então só fecha). */
  dismiss: () => boolean;
}

/**
 * Busca de endereço sobre um mapa: a pílula de vidro com o campo e, embaixo, até 4 lugares achados. `leading` vai
 * na mesma linha, antes da pílula (ex.: o botão de fechar). Com `near` (ex.: "Manaus, Amazonas"), procura primeiro
 * naquela cidade ou estado.
 */
export function AddressSearch({
  leading,
  near,
  placeholder = 'Buscar endereço ou lugar',
  onPick,
  onFocus,
  ref,
}: {
  leading?: ReactNode;
  near?: string;
  placeholder?: string;
  onPick: (place: FoundPlace) => void;
  onFocus?: () => void;
  ref?: Ref<AddressSearchHandle>;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FoundPlace[] | null>(null);
  const [searching, setSearching] = useState(false);
  // Fechar o teclado tirando o foco do campo: o Keyboard.dismiss não fecha dentro de um Modal
  const input = useRef<TextInputInstance>(null);

  useImperativeHandle(ref, () => ({
    dismiss: () => {
      input.current?.blur();
      if (!results) return false;
      setResults(null);
      return true;
    },
  }));

  const search = async () => {
    const q = query.trim();
    if (q.length < 3) return;
    input.current?.blur();
    setSearching(true);
    try {
      setResults(await searchPlaces(q, near));
    } finally {
      setSearching(false);
    }
  };

  const pick = (r: FoundPlace) => {
    setResults(null);
    setQuery(r.title);
    onPick(r);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {leading}
        <View style={styles.search}>
          <FrostGlass radius={23} />
          <AppIcon name="search" size={18} color={colors.ink(0.7)} />
          <TextInput
            ref={input}
            value={query}
            onChangeText={(v) => {
              setQuery(v);
              if (!v) setResults(null);
            }}
            onFocus={onFocus}
            onSubmitEditing={search}
            placeholder={placeholder}
            placeholderTextColor="#A3ABA6"
            returnKeyType="search"
            selectionColor={brand.accent}
            style={styles.input}
          />
          {searching ? <LogoSpinner size={20} /> : null}
          {query && !searching ? (
            <Pressable
              onPress={() => {
                setQuery('');
                setResults(null);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Limpar busca"
            >
              <AppIcon name="close-circle" size={18} color={colors.ink(0.6)} />
            </Pressable>
          ) : null}
        </View>
      </View>
      {results ? (
        <Animated.View entering={FadeInDown.duration(220)} exiting={FadeOut.duration(150)} style={styles.results}>
          <FrostGlass radius={22} />
          {results.length === 0 ? (
            <Text style={styles.empty}>Nenhum lugar encontrado. Tente rua, bairro ou cidade.</Text>
          ) : (
            results.map((r, i) => (
              <Pressable
                key={`${r.latitude},${r.longitude}`}
                onPress={() => pick(r)}
                style={[styles.result, i > 0 && styles.divider]}
                accessibilityRole="button"
              >
                <View style={styles.icon}>
                  <AppIcon name="location" size={16} color={colors.accentInk} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.title} numberOfLines={1}>
                    {r.title}
                  </Text>
                  {r.subtitle ? (
                    <Text style={styles.sub} numberOfLines={1}>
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
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  search: { flex: 1, height: 46, borderRadius: 23, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  input: { flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 14, paddingVertical: 0 },
  results: { borderRadius: 22, overflow: 'hidden', paddingVertical: 4 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.ink(0.12) },
  icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(35,167,99,0.2)', alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14 },
  sub: { color: colors.ink(0.6), fontFamily: fonts.regular, fontSize: 12 },
  empty: { color: colors.ink(0.7), fontFamily: fonts.regular, fontSize: 13, padding: 14 },
});

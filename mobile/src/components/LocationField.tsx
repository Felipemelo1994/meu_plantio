import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { FrostGlass, GlassButton, GlassInput, GlassLayer, GlassSurface } from './glass';
import { BackgroundBlurTarget } from './glass/BlurTargets';
import { LocationPicker, type Coords, type PickedLocation } from './LocationPicker';
import { PlantMap } from './PlantMap';
import { useTheme, useStyles } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type Palette } from '@/theme/tokens';

/**
 * Campo "Local do plantio" do formulário: sem local, um cartão convidando a registrar (abre o seletor em tela
 * cheia, que já busca o GPS); com local, a prévia do mapa com o pino, o endereço, as coordenadas e a precisão,
 * e os botões para ajustar no mapa ou remover. O endereço continua editável (ex.: um ponto de referência).
 */
/** Altura da miniatura do mapa. */
const MAP_HEIGHT = 150;

export function LocationField({
  coords,
  address,
  onChange,
  onAddressChange,
  onClear,
}: {
  coords: Coords | null;
  address: string;
  onChange: (picked: PickedLocation) => void;
  onAddressChange: (address: string) => void;
  onClear: () => void;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  // Muda a cada abertura: o seletor remonta e começa sempre do zero
  const [session, setSession] = useState(0);
  const openPicker = () => {
    setSession((n) => n + 1);
    setOpen(true);
  };
  // Precisão do GPS do último registro (só para mostrar; não é salva)
  const [accuracy, setAccuracy] = useState<number | null>(null);

  return (
    <Animated.View layout={LinearTransition.duration(260)} style={styles.wrap}>
      {/* O título ("Localização") fica no formulário */}
      {coords ? (
        <Animated.View entering={FadeIn.duration(260)}>
          <GlassSurface radius={radius.xl} style={styles.card}>
            <Pressable onPress={openPicker} accessibilityRole="button" accessibilityLabel="Ajustar o local no mapa">
              {/* A miniatura do mapa é o alvo do desfoque: o selo de vidro por cima mostra o mapa desfocado */}
              <View pointerEvents="none" style={styles.preview}>
                <BackgroundBlurTarget background={<PlantMap {...coords} height={MAP_HEIGHT} />}>
                  <View style={styles.mapChip}>
                    <FrostGlass radius={14} />
                    <AppIcon name="expand-outline" size={13} color={colors.text} />
                    <Text style={styles.mapChipText}>Toque para ajustar</Text>
                  </View>
                </BackgroundBlurTarget>
              </View>
            </Pressable>

            <View style={styles.info}>
              <View style={styles.iconCircle}>
                <AppIcon name="location" size={20} color={colors.accentInk} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                  {address || 'Local registrado'}
                </Text>
                <Text style={[styles.coords, { color: colors.textMuted }]}>
                  {coords.latitude.toFixed(6)}, {coords.longitude.toFixed(6)}
                </Text>
              </View>
              {accuracy != null ? (
                <View style={styles.badge}>
                  <AppIcon name="cellular" size={12} color={accuracy > 30 ? brand.warning : colors.accentInk} />
                  <Text style={[styles.badgeText, { color: accuracy > 30 ? brand.warning : colors.accentInk }]}>
                    ± {Math.round(accuracy)} m
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.actions}>
              <GlassButton
                style={styles.flex}
                size="sm"
                variant="secondary"
                title="Ajustar no mapa"
                icon={<AppIcon name="map-outline" size={17} color={colors.text} />}
                onPress={openPicker}
              />
              <Pressable
                onPress={() => {
                  setAccuracy(null);
                  onClear();
                }}
                accessibilityRole="button"
                accessibilityLabel="Remover local"
                style={styles.remove}
              >
                <GlassLayer radius={21} fill={['rgba(255,107,107,0.16)', 'rgba(255,107,107,0.08)']} rim="rgba(255,107,107,0.35)" />
                <AppIcon name="trash-outline" size={18} color={brand.danger} />
              </Pressable>
            </View>
          </GlassSurface>
        </Animated.View>
      ) : (
        <Animated.View entering={FadeIn.duration(260)}>
          <GlassSurface radius={radius.xl} style={[styles.card, styles.emptyCard]}>
            <View style={styles.info}>
              <View style={[styles.iconCircle, styles.iconBig]}>
                <AppIcon name="navigate" size={22} color={colors.accentInk} />
              </View>
              <View style={styles.flex}>
                <Text style={[styles.title, { color: colors.text }]}>Onde a muda foi plantada?</Text>
                <Text style={[styles.sub, { color: colors.textMuted }]}>Use o GPS do celular ou marque o ponto no mapa.</Text>
              </View>
            </View>
            <GlassButton title="Registrar local" icon={<AppIcon name="locate" size={19} color={colors.onAccent} />} onPress={openPicker} />
          </GlassSurface>
        </Animated.View>
      )}

      {coords ? (
        <GlassInput label="Endereço ou referência" placeholder="Ex.: ao lado da escola" value={address} onChangeText={onAddressChange} />
      ) : null}

      <LocationPicker
        key={session}
        visible={open}
        initial={coords}
        onClose={() => setOpen(false)}
        onConfirm={(picked) => {
          setOpen(false);
          setAccuracy(picked.accuracy);
          onChange(picked);
        }}
      />
    </Animated.View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: { gap: spacing.sm },
  flex: { flex: 1 },
  card: { padding: spacing.sm, gap: spacing.md },
  emptyCard: { padding: spacing.lg },
  preview: { height: MAP_HEIGHT },
  mapChip: {
    position: 'absolute',
    left: spacing.md,
    bottom: spacing.md,
    height: 28,
    borderRadius: 14,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    overflow: 'hidden',
  },
  mapChipText: { color: colors.text, fontFamily: fonts.medium, fontSize: 12 },
  info: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xs },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(35,167,99,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBig: { width: 48, height: 48, borderRadius: 24 },
  title: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  sub: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, marginTop: 2 },
  coords: { fontFamily: fonts.regular, fontSize: 12, marginTop: 2 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.ink(0.08),
  },
  badgeText: { fontFamily: fonts.semibold, fontSize: 11 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs, paddingBottom: spacing.xs },
  remove: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});

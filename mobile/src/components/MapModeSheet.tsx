import { StyleSheet, Text, View } from 'react-native';
import { GlassModal, PressableScale } from '@/components/glass';
import { AppIcon, type AppIconName } from '@/components/AppIcon';
import { isFlatMode, MAP_MODES, setMapMode, useMapMode, type MapMode } from '@/lib/mapSettings';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

const MODES: Record<MapMode, { label: string; hint: string; icon: AppIconName; color: string }> = {
  '2d': { label: 'Plano', hint: 'O mapa de sempre, visto de cima', icon: 'map', color: '#4BE38F' },
  satelite: { label: 'Satélite', hint: 'Foto real, vista de cima', icon: 'earth', color: '#8CC4FF' },
  '3d': { label: '3D', hint: 'Inclinado, com os prédios em pé', icon: 'building', color: brand.sage },
  relevo: { label: 'Relevo', hint: 'Cores pela altitude e sombra das encostas', icon: 'mountains', color: brand.warning },
  topo: { label: 'Topográfico', hint: 'Satélite com as curvas de nível', icon: 'compass', color: '#6FE3D8' },
};

/** Escolha do modo do mapa (como o painel de camadas da web): vale para o mapa da tela principal. */
export function MapModeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const mode = useMapMode();
  return (
    <GlassModal visible={visible} onClose={onClose} title="Modo do mapa" icon="layers" iconColor={colors.accentInk}>
      <View style={styles.grid}>
        {MAP_MODES.map((m) => {
          const meta = MODES[m];
          const active = m === mode;
          return (
            <PressableScale
              key={m}
              style={styles.cell}
              scaleTo={0.95}
              onPress={() => {
                setMapMode(m);
                onClose();
              }}
              accessibilityRole="button"
              accessibilityLabel={`${meta.label}: ${meta.hint}`}
              accessibilityState={{ selected: active }}
            >
              <View style={[styles.card, active && { borderColor: meta.color, backgroundColor: meta.color + '1f' }]}>
                <View style={styles.cardHead}>
                  <View style={[styles.icon, { backgroundColor: meta.color + '26' }]}>
                    <AppIcon name={meta.icon} size={22} color={meta.color} />
                  </View>
                  {active ? <AppIcon name="checkmark-circle" size={20} color={meta.color} /> : null}
                </View>
                <Text style={styles.label}>{meta.label}</Text>
                <Text style={styles.hint}>{meta.hint}</Text>
              </View>
            </PressableScale>
          );
        })}
      </View>
      <Text style={styles.foot}>
        {isFlatMode(mode)
          ? 'Nos outros modos, arraste com dois dedos para cima ou para baixo para inclinar o mapa.'
          : 'Arraste com dois dedos para cima ou para baixo para inclinar o mapa.'}
      </Text>
    </GlassModal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cell: { width: '48.5%', flexGrow: 1 },
  card: {
    gap: 4,
    padding: spacing.md,
    borderRadius: 20,
    backgroundColor: colors.pane,
    borderWidth: 1,
    borderColor: colors.paneRim,
    minHeight: 132,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  label: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15 },
  hint: { color: colors.ink(0.6), fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
  foot: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 12, marginTop: spacing.md, textAlign: 'center' },
});

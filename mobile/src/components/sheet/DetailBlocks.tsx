import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon, type AppIconName } from '../AppIcon';
import { GlassLayer } from '../glass/GlassLayer';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

export interface SideTile {
  /** Ícone no alto (opcional). */
  icon?: AppIconName;
  caption?: string;
  value: string;
  sub?: string;
}

/**
 * Destaque das telas de detalhe: a imagem principal ao centro com dois cartões inclinados ao lado
 * e um selo (avatar) sobreposto à base da imagem.
 */
export function DetailStack({ center, left, right, badge }: { center: ReactNode; left?: SideTile; right?: SideTile; badge?: ReactNode }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.stack}>
      {left ? <Tile tile={left} style={styles.left} /> : null}
      {right ? <Tile tile={right} style={styles.right} /> : null}
      <View style={styles.frame}>{center}</View>
      {badge ? <View style={styles.badge}>{badge}</View> : null}
    </View>
  );
}

function Tile({ tile, style }: { tile: SideTile; style: object }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={[styles.tile, style]}>
      <GlassLayer radius={24} tone="regular" />
      {tile.icon ? <AppIcon name={tile.icon} size={18} color={colors.accentInk} /> : null}
      {tile.caption ? <Text style={styles.caption}>{tile.caption}</Text> : null}
      {/* Números ficam grandes; palavras (ex.: "Coord.", "Jardim") usam um tamanho menor para caber inteiras */}
      <Text style={[styles.value, tile.value.length > 3 && styles.valueWord]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {tile.value}
      </Text>
      {tile.sub ? (
        <Text style={styles.caption} numberOfLines={1}>
          {tile.sub}
        </Text>
      ) : null}
    </View>
  );
}

/** Título centralizado com selo colorido, linha de detalhes e chips de ação. */
export function DetailTitle({
  title,
  seal,
  line,
  chips,
}: {
  title: string;
  seal?: { icon: AppIconName; color: string; label: string };
  line?: string;
  chips?: ReactNode;
}) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.titleBlock}>
      <View style={styles.titleRow}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {seal ? (
          <View style={[styles.seal, { backgroundColor: seal.color }]} accessibilityLabel={seal.label}>
            <AppIcon name={seal.icon} size={12} color="#06110A" />
          </View>
        ) : null}
      </View>
      {line ? <Text style={styles.line}>{line}</Text> : null}
      {chips ? <View style={styles.chips}>{chips}</View> : null}
    </View>
  );
}

/** Tamanho da imagem central do `DetailStack`. */
export const DETAIL_IMAGE = 160;

const makeStyles = (colors: Palette) => StyleSheet.create({
  stack: { height: 196, alignItems: 'center', paddingTop: spacing.xs },
  /*
   * Cartões ao lado da imagem (170 de largura, de -85 a +85 do centro): cada um entra 17 por baixo dela.
   * O recuo do lado da imagem compensa essa parte escondida, para o texto ficar no meio da parte visível.
   */
  tile: {
    position: 'absolute',
    top: 34,
    width: 112,
    height: 116,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  left: { left: '50%', marginLeft: -180, transform: [{ rotate: '-9deg' }], paddingLeft: 8, paddingRight: 25 },
  right: { left: '50%', marginLeft: 68, transform: [{ rotate: '9deg' }], paddingLeft: 25, paddingRight: 8 },
  caption: { color: colors.vivid(brand.sage), fontFamily: fonts.medium, fontSize: 11, lineHeight: 15, textAlign: 'center' },
  value: { color: colors.text, fontFamily: fonts.semibold, fontSize: 26, lineHeight: 32, textAlign: 'center', alignSelf: 'stretch' },
  valueWord: { fontSize: 18, lineHeight: 26 },
  frame: {
    padding: 4,
    borderRadius: 36,
    backgroundColor: colors.ink(0.08),
    borderWidth: 1,
    borderColor: colors.ink(0.16),
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  badge: { position: 'absolute', top: 146, padding: 3, borderRadius: 26, backgroundColor: colors.base, elevation: 14 },
  titleBlock: { alignItems: 'center', gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
  title: { color: colors.text, fontFamily: fonts.semibold, fontSize: 24, lineHeight: 32, textAlign: 'center', flexShrink: 1 },
  seal: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  line: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center', paddingHorizontal: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.sm },
});

import { Children, isValidElement, type ReactNode } from 'react';
import { RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { AppIcon, type AppIconName } from '../AppIcon';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassLayer } from '../glass/GlassLayer';
import { PressableScale } from '../glass/PressableScale';
import { TAB_BAR_SPACE } from '../glass/GlassTabBar';
import { Appear } from '../ui';
import { HeroArt } from './HeroArt';
import { brand, fonts, spacing } from '@/theme/tokens';

export const SHEET_RADIUS = 34;
const SHEET_BG = '#050A07';
/** Cor do alto do cartão (e da borda redesenhada sobre o topo interativo). */
const SHEET_TOP = '#0E2016';
const BAR_HEIGHT = 46;

export interface SheetScreenProps {
  /** Fundo do topo (mapa, câmera, arte). Padrão: `HeroArt`. */
  hero?: ReactNode;
  /** Altura do topo, em fração da altura da tela. */
  heroHeight?: number;
  /** Conteúdo por cima do topo (rola junto), alinhado embaixo, logo acima do cartão. */
  heroContent?: ReactNode;
  /** Título que aparece na barra quando o cartão sobe até o topo. */
  title?: string;
  /** Mostra o botão de voltar à esquerda (padrão: sim). */
  back?: boolean;
  left?: ReactNode;
  right?: ReactNode;
  withTabBar?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Conteúdo do cartão; cada filho entra em cascata. */
  children: ReactNode;
  /** Fora do cartão (modais). */
  overlay?: ReactNode;
  /**
   * Topo que recebe toques (mapa navegável): fica por cima da lista, recortado na borda do cartão,
   * em vez de atrás dela.
   */
  interactiveHero?: boolean;
}

/**
 * Layout padrão do app: um "topo" visual em tela cheia (mapa, câmera ou arte) com botões redondos
 * flutuando, e um cartão arredondado que sobe por cima dele ao rolar (parallax + escurecimento).
 */
export function SheetScreen({
  hero,
  heroHeight = 0.42,
  heroContent,
  title,
  back = true,
  left,
  right,
  withTabBar,
  refreshing,
  onRefresh,
  children,
  overlay,
  interactiveHero,
}: SheetScreenProps) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const heroH = Math.round(height * heroHeight);
  const top = heroH - SHEET_RADIUS;

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const heroStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(scrollY.value, [-200, 0, heroH], [60, 0, -heroH * 0.45], Extrapolation.CLAMP) },
      { scale: interpolate(scrollY.value, [-200, 0], [1.25, 1], Extrapolation.CLAMP) },
    ],
  }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [0, heroH * 0.7], [0, 0.75], Extrapolation.CLAMP) }));
  const contentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, top * 0.45], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(scrollY.value, [0, top], [0, top * 0.25], Extrapolation.CLAMP) }],
  }));
  // Topo interativo: recorte que acompanha a borda do cartão, e o conteúdo do topo rolando junto
  const clipStyle = useAnimatedStyle(() => ({ height: Math.max(0, top - scrollY.value + SHEET_RADIUS) }));
  // Borda redesenhada fora do recorte e um pouco mais comprida: no Android o mapa (superfície nativa) fura
  // a tela até 1px além do recorte, e a borda desenhada por cima cobre essa linha
  const capStyle = useAnimatedStyle(() => ({ transform: [{ translateY: top - scrollY.value }] }));
  const floatingContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, top * 0.45], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: -scrollY.value + interpolate(scrollY.value, [0, top], [0, top * 0.25], Extrapolation.CLAMP) }],
  }));
  // Barra compacta: fundo e título aparecem quando o cartão chega ao topo
  const barStart = top - insets.top - BAR_HEIGHT - spacing.xl;
  const barStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [barStart - 60, barStart], [0, 1], Extrapolation.CLAMP),
  }));

  const items = Children.toArray(children).map((child, i) => (
    <Appear key={isValidElement(child) && child.key != null ? child.key : i} index={i}>
      {child}
    </Appear>
  ));

  const leftNode =
    left ??
    (back ? (
      <RoundButton icon="chevron-back" label="Voltar" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    ) : null);
  const bottom = withTabBar ? TAB_BAR_SPACE : insets.bottom + spacing.xxl;

  const heroLayer = (
    <Animated.View style={[styles.hero, { height: heroH + SHEET_RADIUS }, heroStyle]}>
      {hero ?? <HeroArt />}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(4,10,6,0.7)', 'rgba(4,10,6,0)']}
        style={[styles.shade, { height: insets.top + 100 }]}
      />
      {heroContent ? (
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(5,10,7,0)', 'rgba(5,10,7,0.55)', 'rgba(5,10,7,0.85)']}
          style={[styles.shadeBottom, { height: heroH * (interactiveHero ? 0.32 : 0.55) }]}
        />
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, dimStyle]} />
    </Animated.View>
  );

  return (
    <View style={styles.root}>
      {/* Topo visual (atrás do cartão) */}
      {!interactiveHero ? heroLayer : null}

      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={onRefresh}
              tintColor="#fff"
              colors={[brand.accent]}
              progressBackgroundColor="#1E1E21"
              progressViewOffset={interactiveHero ? top + SHEET_RADIUS : insets.top + BAR_HEIGHT}
            />
          ) : undefined
        }
      >
        <Animated.View
          pointerEvents="box-none"
          style={[styles.heroContent, { height: top, paddingTop: insets.top + BAR_HEIGHT + spacing.lg }, contentStyle]}
        >
          {interactiveHero ? null : heroContent}
        </Animated.View>
        <View style={[styles.sheet, { minHeight: height - top, paddingBottom: bottom }]}>
          {/* Altura fixa e topo sólido: a cor no alto do cartão é sempre a mesma da borda redesenhada no topo interativo */}
          <LinearGradient
            colors={[SHEET_TOP, SHEET_TOP, '#070F0A', SHEET_BG]}
            locations={[0, (SHEET_RADIUS + spacing.lg) / (height - top), 0.35, 1]}
            style={[styles.sheetBg, { height: height - top }]}
          />
          {interactiveHero ? <View style={styles.grabberSpace} /> : <View style={styles.grabber} />}
          {items}
        </View>
      </Animated.ScrollView>

      {/* Topo interativo por cima da lista, recortado na borda do cartão (que é redesenhada no recorte) */}
      {interactiveHero ? (
        <Animated.View pointerEvents="box-none" style={[styles.clip, clipStyle]}>
          {heroLayer}
          {heroContent ? (
            <Animated.View
              pointerEvents="box-none"
              style={[
                styles.heroContent,
                styles.floatingContent,
                { height: top, paddingTop: insets.top + BAR_HEIGHT + spacing.lg },
                floatingContentStyle,
              ]}
            >
              {heroContent}
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}
      {interactiveHero ? (
        <Animated.View pointerEvents="none" style={[styles.cap, capStyle]}>
          <View style={styles.grabber} />
        </Animated.View>
      ) : null}

      {/* Barra flutuante */}
      <View pointerEvents="box-none" style={[styles.bar, { paddingTop: insets.top + spacing.sm }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, barStyle]}>
          <LinearGradient
            colors={['rgba(5,10,7,1)', 'rgba(5,10,7,0.97)', 'rgba(5,10,7,0)']}
            locations={[0, 0.78, 1]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <View style={styles.side}>{leftNode}</View>
        <Animated.Text numberOfLines={1} style={[styles.barTitle, barStyle]}>
          {title}
        </Animated.Text>
        <View style={[styles.side, styles.sideRight]}>{right}</View>
      </View>

      {overlay}
    </View>
  );
}

/** Botão redondo de vidro escuro (flutua sobre o topo). */
export function RoundButton({
  icon,
  label,
  onPress,
  accent,
  children,
}: {
  icon?: AppIconName;
  label: string;
  onPress: () => void;
  accent?: boolean;
  children?: ReactNode;
}) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={6} scaleTo={0.88}>
      <View style={styles.roundBtn}>
        {accent ? <GlassLayer radius={23} tone="accent" /> : <GlassLayer radius={23} fill={['rgba(10,22,15,0.82)', 'rgba(6,14,9,0.9)']} />}
        {children ?? (icon ? <AppIcon name={icon} size={20} color="#fff" /> : null)}
      </View>
    </PressableScale>
  );
}

/** Chip em pílula (ações rápidas e filtros). */
export function SheetChip({
  icon,
  label,
  onPress,
  accent,
  active,
  color,
}: {
  icon?: AppIconName;
  label: string;
  onPress: () => void;
  /** Chip de ação principal (vidro verde). */
  accent?: boolean;
  /** Filtro selecionado. */
  active?: boolean;
  /** Cor do ícone / ponto. */
  color?: string;
}) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!active }} scaleTo={0.94}>
      {/* Bloco escuro com borda fina, como no perfil; o de ação principal tingido de verde */}
      <View style={[styles.chip, accent && styles.chipAccent, active && styles.chipActive]}>
        {icon ? (
          <AppIcon name={icon} size={15} color={color ?? '#fff'} />
        ) : color ? (
          <View style={[styles.chipDot, { backgroundColor: color }]} />
        ) : null}
        <Text style={styles.chipText}>{label}</Text>
      </View>
    </PressableScale>
  );
}

/** Título grande sobre o topo (telas de lista e formulário). */
export function HeroTitle({
  eyebrow,
  title,
  subtitle,
  center,
}: {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: string;
  center?: boolean;
}) {
  return (
    <View style={[styles.heroTitle, center && styles.heroTitleCenter]}>
      {eyebrow ? <Text style={[styles.eyebrow, center && styles.textCenter]}>{eyebrow}</Text> : null}
      {typeof title === 'string' ? <Text style={[styles.heroTitleText, center && styles.textCenter]}>{title}</Text> : title}
      {subtitle ? <Text style={[styles.heroSubtitle, center && styles.textCenter]}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: SHEET_BG },
  hero: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  shade: { position: 'absolute', top: 0, left: 0, right: 0 },
  shadeBottom: { position: 'absolute', left: 0, right: 0, bottom: SHEET_RADIUS },
  dim: { backgroundColor: SHEET_BG },
  heroContent: { justifyContent: 'flex-end', paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  sheet: {
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    overflow: 'hidden',
    backgroundColor: SHEET_BG,
  },
  sheetBg: { position: 'absolute', top: 0, left: 0, right: 0, borderTopLeftRadius: SHEET_RADIUS, borderTopRightRadius: SHEET_RADIUS },
  clip: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  floatingContent: { position: 'absolute', top: 0, left: 0, right: 0 },
  cap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: SHEET_RADIUS + 3,
    backgroundColor: SHEET_TOP,
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
  },
  // Topo interativo: a borda redesenhada por cima cobre SHEET_RADIUS do cartão, então o conteúdo começa abaixo dela
  grabberSpace: { height: SHEET_RADIUS - spacing.lg + 3, marginTop: spacing.sm, marginBottom: -spacing.xs },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginTop: spacing.sm,
    marginBottom: -spacing.xs,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  side: { width: 100, flexDirection: 'row', gap: spacing.sm },
  sideRight: { justifyContent: 'flex-end' },
  barTitle: { flex: 1, textAlign: 'center', color: '#fff', fontFamily: fonts.semibold, fontSize: 17 },
  roundBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: spacing.lg,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  chipAccent: { backgroundColor: 'rgba(35,167,99,0.22)', borderColor: 'rgba(75,227,143,0.45)' },
  chipActive: { backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.3)' },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 13 },
  heroTitle: { gap: 2 },
  heroTitleCenter: { alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  eyebrow: { color: brand.sage, fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  heroTitleText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 32, lineHeight: 40, letterSpacing: -0.4 },
  heroSubtitle: { color: 'rgba(255,255,255,0.72)', fontFamily: fonts.regular, fontSize: 13, lineHeight: 19 },
});

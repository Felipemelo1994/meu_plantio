import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AppIcon, FERTILIZER_ICON, type AppIconName } from '@/components/AppIcon';
import { PressableScale } from '@/components/glass';
import { HeroArt } from '@/components/sheet';
import { Avatar } from '@/components/ui';
import { api, roleLabel, type User, type UserStats } from '@/lib/api';
import { useFocusQuery } from '@/lib/useAsync';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { ArcGauge, GAUGE, TickDial, WaveGauge } from './Gauges';
import { useColors, useStyles } from '@/theme/ThemeProvider';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const PLANTED = '35,167,99';
const FERTILIZED = '239,160,0';
type Tab = 'stats' | 'data';

/**
 * Perfil (do usuário logado ou de outro): capa, foto com anel, nome, núcleo e desde quando participa; abaixo,
 * as abas Estatísticas (quantas plantas ele plantou e adubou, quantas estão em dia e a atividade das últimas
 * 8 semanas) e Dados pessoais. `footer` vai no fim dos dados (ex.: remover usuário).
 */
export function ProfileView({ user, footer }: { user: User; footer?: ReactNode }) {
  const styles = useStyles(makeStyles);
  const [tab, setTab] = useState<Tab>('stats');
  const { data: stats } = useFocusQuery(() => api.userStats(user.id), user.id);
  const joined = stats ? new Date(stats.joinedAt) : null;

  return (
    <>
      <ProfileHeader user={user} joined={joined} />

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          ['stats', 'Estatísticas'],
          ['data', 'Dados pessoais'],
        ]}
      />

      {tab === 'stats' ? (
        <Animated.View key="stats" entering={FadeIn.duration(220)} style={styles.section}>
          <Stats stats={stats} />
        </Animated.View>
      ) : (
        <Animated.View key="data" entering={FadeIn.duration(220)} style={styles.section}>
          <PersonalData user={user} joined={joined} />
          {footer}
        </Animated.View>
      )}
    </>
  );
}

export type MetaItem = { icon: AppIconName; color: string; text: string };

/**
 * Topo no estilo do perfil: capa, imagem redonda com anel sobreposta à base dela, título, itens com ícone
 * (ex.: núcleo, data) e uma linha de apoio. `action` vai logo abaixo (ex.: "Ver perfil", "Adubar").
 */
export function CoverHeader({
  image,
  title,
  meta,
  about,
  action,
}: {
  /** Conteúdo do círculo (até 112 de diâmetro). */
  image: ReactNode;
  /** Texto (nome) ou um título desenhado (ex.: o nome MeuPlantio em carimbo, no login). */
  title: ReactNode;
  meta: MetaItem[];
  about?: string;
  action?: ReactNode;
}) {
  const styles = useStyles(makeStyles);
  return (
    <>
      {/* Capa com a imagem sobreposta à base */}
      <View style={styles.header}>
        <View style={styles.cover}>
          <HeroArt />
        </View>
        <View style={styles.ring}>{image}</View>
      </View>

      <View style={styles.identity}>
        {typeof title === 'string' ? (
          <Text style={styles.name} numberOfLines={2}>
            {title}
          </Text>
        ) : (
          title
        )}
        {meta.length ? (
          <View style={styles.meta}>
            {meta.map((m) => (
              <View key={m.text} style={styles.metaItem}>
                <AppIcon name={m.icon} size={15} color={m.color} />
                <Text style={styles.metaText} numberOfLines={1}>
                  {m.text}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {about ? <Text style={styles.about}>{about}</Text> : null}
      </View>
      {action}
    </>
  );
}

/** Topo do perfil: foto, nome, núcleo, desde quando participa, cargo e e-mail (em linhas separadas, sem quebrar o e-mail). */
export function ProfileHeader({ user, joined, action }: { user: User; joined?: Date | null; action?: ReactNode }) {
  const colors = useColors();
  const meta: MetaItem[] = [{ icon: 'location', color: colors.accentInk, text: user.nucleo ? `Núcleo ${user.nucleo.name}` : 'Coordenação geral' }];
  if (joined) meta.push({ icon: 'calendar', color: colors.vivid(brand.warning), text: `Desde ${MONTHS[joined.getMonth()]} ${joined.getFullYear()}` });
  return (
    <CoverHeader
      image={<Avatar name={user.name} uri={user.avatarUrl} size={112} />}
      title={user.name}
      meta={meta}
      about={`${roleLabel[user.role]} do Meu Plantio\n${user.email}`}
      action={action}
    />
  );
}

/** Três medidores (plantadas, adubadas, em dia) e a atividade das últimas semanas. */
function Stats({ stats }: { stats?: UserStats | null }) {
  const styles = useStyles(makeStyles);
  const s = stats;
  const upToDate = s && s.active ? s.upToDate / s.active : 0;
  const weeks = s?.weeks ?? [];
  const max = Math.max(1, ...weeks.map((w) => Math.max(w.planted, w.fertilized)));
  const first = weeks[0] ? new Date(weeks[0].start) : null;

  return (
    <>
      <View style={styles.gauges}>
        <GaugeItem icon="leaf" label="Plantadas">
          <TickDial value={String(s?.planted ?? 0)} fraction={s && s.nucleoPlants ? s.active / s.nucleoPlants : 0} />
        </GaugeItem>
        <GaugeItem icon={FERTILIZER_ICON} label="Adubadas">
          <WaveGauge value={String(s?.fertilizedPlants ?? 0)} fraction={s && s.planted ? s.fertilizedPlants / s.planted : 0} />
        </GaugeItem>
        <GaugeItem icon="checkmark-circle" label="Em dia">
          <ArcGauge value={String(Math.round(upToDate * 100))} unit="%" fraction={upToDate} />
        </GaugeItem>
      </View>
      {s ? (
        <Text style={styles.note}>
          {s.fertilizations} {s.fertilizations === 1 ? 'adubação registrada' : 'adubações registradas'} · {s.species}{' '}
          {s.species === 1 ? 'espécie' : 'espécies'}
        </Text>
      ) : null}

      <View style={styles.divider} />

      <Text style={styles.sectionTitle}>Últimas 8 semanas</Text>
      <View style={styles.cards}>
        <MiniCard label="Mais plantada" value={s?.topSpecies ?? '—'} />
        <MiniCard label="Melhor dia" value={s?.bestWeekday != null ? WEEKDAYS[s.bestWeekday] : '—'} />
        <MiniCard label="Por semana" value={s ? `${String(s.perWeek).replace('.', ',')} ações` : '—'} />
      </View>

      {/* Mapa de calor: uma coluna por semana; em cima os plantios, embaixo as adubações */}
      <View style={styles.heat}>
        <HeatRow icon="leaf" color={PLANTED} values={weeks.map((w) => w.planted)} max={max} />
        <HeatRow icon={FERTILIZER_ICON} color={FERTILIZED} values={weeks.map((w) => w.fertilized)} max={max} />
        <View style={styles.heatFoot}>
          <Text style={styles.heatCaption}>{first ? `${first.getUTCDate()} ${MONTHS[first.getUTCMonth()]}` : ''}</Text>
          <View style={styles.legend}>
            <View style={[styles.legendDot, { backgroundColor: `rgb(${PLANTED})` }]} />
            <Text style={styles.heatCaption}>Plantios</Text>
            <View style={[styles.legendDot, { backgroundColor: `rgb(${FERTILIZED})` }]} />
            <Text style={styles.heatCaption}>Adubações</Text>
          </View>
          <Text style={styles.heatCaption}>Esta semana</Text>
        </View>
      </View>
    </>
  );
}

/** Dados pessoais no mesmo estilo das estatísticas: blocos escuros com ícone colorido, rótulo e valor. */
export function SectionTitle({ children }: { children: ReactNode }) {
  const styles = useStyles(makeStyles);
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

function PersonalData({ user, joined }: { user: User; joined: Date | null }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const coordinator = user.role !== 'MONITOR';
  return (
    <>
      <SectionTitle>Informações pessoais</SectionTitle>
      <View style={styles.infoList}>
        <InfoTile icon="person" color={colors.accentInk} label="Nome" value={user.name} />
        <InfoTile icon="mail" color={brand.sage} label="E-mail" value={user.email} />
        <View style={styles.cards}>
          <InfoTile icon={coordinator ? 'ribbon' : 'leaf'} color={brand.greenLight} label="Cargo" value={roleLabel[user.role]} half />
          <InfoTile icon="location" color={colors.accentInk} label="Núcleo" value={user.nucleo?.name ?? 'Coordenação geral'} half />
        </View>
        <InfoTile
          icon="calendar"
          color={brand.warning}
          label="Participa desde"
          value={joined ? `${joined.getDate()} de ${MONTHS[joined.getMonth()]} de ${joined.getFullYear()}` : '—'}
        />
      </View>
    </>
  );
}

/**
 * Bloco escuro com ícone colorido num círculo, rótulo pequeno e valor. Com `onPress` vira botão (com a seta);
 * `danger` pinta o valor de vermelho (ex.: Sair).
 */
export function InfoTile({
  icon,
  color,
  label,
  value,
  half,
  onPress,
  danger,
}: {
  icon: AppIconName;
  color: string;
  label: string;
  value: string;
  half?: boolean;
  onPress?: () => void;
  danger?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const content = (
    <View style={[styles.infoTile, half && styles.flex]}>
      <View style={[styles.infoIcon, { backgroundColor: `${color}22` }]}>
        <AppIcon name={icon} size={18} color={color} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.miniLabel}>{label}</Text>
        <Text style={[styles.infoValue, danger && { color: colors.vivid(brand.danger) }]} numberOfLines={2}>
          {value}
        </Text>
      </View>
      {onPress ? <AppIcon name="chevron-forward" size={18} color={colors.ink(0.45)} /> : null}
    </View>
  );
  if (!onPress) return content;
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={label} style={half && styles.flex}>
      {content}
    </PressableScale>
  );
}

export function GaugeItem({ icon, label, children }: { icon: AppIconName; label: string; children: ReactNode }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.gaugeItem}>
      {children}
      <View style={styles.gaugeLabel}>
        <AppIcon name={icon} size={16} color={colors.ink(0.75)} />
        <Text style={styles.gaugeText}>{label}</Text>
      </View>
    </View>
  );
}

export function MiniCard({ label, value }: { label: string; value: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.mini}>
      <Text style={styles.miniLabel}>{label}</Text>
      {/* Números curtos (ex.: totais) ficam grandes, como nos medidores */}
      <Text style={[styles.miniValue, /^\d{1,4}$/.test(value) && styles.miniBig]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function HeatRow({ icon, color, values, max }: { icon: AppIconName; color: string; values: number[]; max: number }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.heatRow}>
      <AppIcon name={icon} size={15} color={`rgb(${color})`} />
      {values.map((v, i) => (
        <View
          key={i}
          style={[styles.cell, { backgroundColor: v ? `rgba(${color},${0.35 + 0.65 * (v / max)})` : colors.ink(0.07) }]}
        />
      ))}
    </View>
  );
}

/** Abas em pílula com um destaque que desliza até a escolhida. */
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  const styles = useStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    options.findIndex(([v]) => v === value),
  );
  const slot = width ? (width - 8) / options.length : 0;
  const x = useSharedValue(0);
  useEffect(() => {
    x.set(withTiming(index * slot, { duration: 260, easing: Easing.out(Easing.cubic) }));
  }, [index, slot, x]);
  const thumbStyle = useAnimatedStyle(() => ({ width: slot, transform: [{ translateX: x.value }] }));

  return (
    <View style={styles.segmented} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {slot ? <Animated.View style={[styles.thumb, thumbStyle]} /> : null}
      {options.map(([v, label]) => (
        <Pressable
          key={v}
          onPress={() => onChange(v)}
          style={styles.segment}
          accessibilityRole="tab"
          accessibilityState={{ selected: v === value }}
        >
          <Text style={[styles.segmentText, v === value && styles.segmentActive]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const RING = 128;
const makeStyles = (colors: Palette) => StyleSheet.create({
  header: { alignItems: 'center' },
  cover: { alignSelf: 'stretch', height: 150, borderRadius: 28, overflow: 'hidden' },
  ring: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    marginTop: -RING / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.base,
    borderWidth: 2,
    borderColor: colors.ink(0.35),
  },
  identity: { alignItems: 'center', gap: spacing.sm, marginTop: -spacing.sm },
  name: { color: colors.text, fontFamily: fonts.semibold, fontSize: 26, lineHeight: 34, textAlign: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: spacing.lg, rowGap: 4 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  metaText: { color: colors.ink(0.85), fontFamily: fonts.medium, fontSize: 13, flexShrink: 1 },
  about: { color: colors.ink(0.6), fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  segmented: {
    height: 48,
    borderRadius: 24,
    padding: 4,
    flexDirection: 'row',
    backgroundColor: colors.ink(0.06),
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.14),
  },
  thumb: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 20,
    backgroundColor: colors.ink(0.13),
    borderWidth: 1,
    borderColor: colors.ink(0.16),
  },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  segmentText: { color: colors.ink(0.6), fontFamily: fonts.medium, fontSize: 14 },
  segmentActive: { color: colors.text, fontFamily: fonts.semibold },
  section: { gap: spacing.lg },
  gauges: { flexDirection: 'row', justifyContent: 'space-between' },
  gaugeItem: { width: GAUGE, alignItems: 'center', gap: spacing.sm },
  gaugeLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  gaugeText: { color: colors.ink(0.8), fontFamily: fonts.medium, fontSize: 13 },
  note: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 12, textAlign: 'center', marginTop: -spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink(0.14) },
  sectionTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, marginBottom: -spacing.xs },
  cards: { flexDirection: 'row', gap: spacing.sm },
  mini: {
    flex: 1,
    minHeight: 78,
    padding: spacing.md,
    gap: 4,
    borderRadius: 18,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  },
  miniLabel: { color: colors.ink(0.55), fontFamily: fonts.medium, fontSize: 11 },
  miniValue: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19 },
  miniBig: { fontSize: 24, lineHeight: 30 },
  flex: { flex: 1 },
  infoList: { gap: spacing.sm },
  infoTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 18,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  },
  infoIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  infoValue: { color: colors.text, fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  heat: {
    padding: spacing.md,
    gap: 6,
    borderRadius: 20,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.ink(0.1),
  },
  heatRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cell: { flex: 1, height: 24, borderRadius: 8 },
  heatFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, paddingLeft: 20 },
  heatCaption: { color: colors.ink(0.45), fontFamily: fonts.regular, fontSize: 10 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 6, height: 6, borderRadius: 3, marginLeft: 4 },
});

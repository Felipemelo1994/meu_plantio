import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { AppIcon, FERTILIZER_ICON, type AppIconName } from '@/components/AppIcon';
import { PressableScale } from '@/components/glass';
import { LeafStamp } from '@/components/LeafStamp';
import { NucleoIcon } from '@/components/NucleoIcon';
import { MapSheet } from '@/components/MapSheet';
import { ArcGauge, TickDial, WaveGauge } from '@/components/profile/Gauges';
import { CoverHeader, GaugeItem, InfoTile, MiniCard, Segmented, SectionTitle } from '@/components/profile/ProfileView';
import { Avatar, Loading } from '@/components/ui';
import { api, type NucleoStats, type ScopeSel } from '@/lib/api';
import { scopeKey } from '@/lib/scope';
import { useFocusQuery } from '@/lib/useAsync';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { useColors, useStyles } from '@/theme/ThemeProvider';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const PLANTED = brand.greenLight;
const FERTILIZED = '#EFA000';
type Tab = 'fert' | 'plant';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Idade média em dias → "12 dias", "7 meses", "2 anos". */
function ageLabel(days: number) {
  if (days < 60) return plural(days, 'dia', 'dias');
  if (days < 730) return plural(Math.round(days / 30.4), 'mês', 'meses');
  return plural(Math.round(days / 365), 'ano', 'anos');
}

/**
 * Estatísticas do plantio do núcleo, no estilo do perfil (abre ao tocar no cartão de adubamento sobre o mapa).
 * Com um Coordenador olhando uma região ou todas (`scope`), somam os núcleos dela.
 * Aba Adubamento: medidores, status, as plantas que precisam de adubo, as que vencem logo e quem mais adubou.
 * Aba Plantio: os últimos 6 meses, espécies, idade média, cobertura de foto e local, quem mais plantou.
 */
export function StatsPanel({
  top,
  fullTop,
  onClose,
  onOpenPlant,
  scope = null,
}: {
  top: number;
  fullTop: number;
  onClose: () => void;
  onOpenPlant: (id: string) => void;
  /** O que a tela principal está mostrando (`null` = o núcleo do usuário). */
  scope?: ScopeSel | null;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [tab, setTab] = useState<Tab>('fert');
  const { data: s, loading } = useFocusQuery(() => api.nucleoStats(scope), scopeKey(scope));
  const single = s?.scope === 'nucleo';

  return (
    <MapSheet title="Estatísticas" top={top} fullTop={fullTop} onClose={onClose} initialExpanded>
      <CoverHeader
        image={
          <View style={styles.seal}>
            <NucleoIcon size={50} color={colors.accentInk} />
          </View>
        }
        title={s ? (single ? `Núcleo ${s.nucleo.name}` : s.nucleo.name) : 'Estatísticas'}
        meta={
          s
            ? [
                { icon: 'leaf', color: colors.accentInk, text: plural(s.active, 'planta ativa', 'plantas ativas') },
                { icon: 'people', color: brand.sage, text: plural(s.members, 'pessoa', 'pessoas') },
                single
                  ? { icon: 'calendar', color: brand.warning, text: `Adubo a cada ${s.nucleo.periodMonths} meses` }
                  : { icon: 'nucleo', color: brand.warning, text: plural(s.nucleoCount, 'núcleo', 'núcleos') },
              ]
            : []
        }
        about={`Como está o plantio ${single || !s ? 'do núcleo' : 'dos núcleos'}: o adubamento em dia, o que precisa de atenção e quem está cuidando`}
      />

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          ['fert', 'Adubamento'],
          ['plant', 'Plantio'],
        ]}
      />

      {!s ? (
        loading ? (
          <Loading />
        ) : null
      ) : tab === 'fert' ? (
        <Animated.View key="fert" entering={FadeIn.duration(220)} style={styles.section}>
          <Fertilization s={s} onOpenPlant={onOpenPlant} />
        </Animated.View>
      ) : (
        <Animated.View key="plant" entering={FadeIn.duration(220)} style={styles.section}>
          <Planting s={s} />
        </Animated.View>
      )}
    </MapSheet>
  );
}

function Fertilization({ s, onOpenPlant }: { s: NucleoStats; onOpenPlant: (id: string) => void }) {
  const styles = useStyles(makeStyles);
  const everFertilized = s.active - s.neverFertilized;
  const status = [
    { label: 'Adubadas', icon: 'checkmark-circle' as const, color: brand.greenLight, ...s.fertilized },
    { label: 'Próximas', icon: 'time' as const, color: brand.warning, ...s.near },
    { label: 'Não adubadas', icon: 'alert-circle' as const, color: brand.danger, ...s.notFertilized },
  ];
  return (
    <>
      <View style={styles.gauges}>
        <GaugeItem icon="leaf" label="Ativas">
          <TickDial value={String(s.active)} fraction={s.total ? s.active / s.total : 0} />
        </GaugeItem>
        <GaugeItem icon={FERTILIZER_ICON} label="Já adubadas">
          <WaveGauge value={String(everFertilized)} fraction={s.active ? everFertilized / s.active : 0} />
        </GaugeItem>
        <GaugeItem icon="checkmark-circle" label="Em dia">
          <ArcGauge value={String(Math.round(s.fertilized.percent))} unit="%" fraction={s.fertilized.percent / 100} />
        </GaugeItem>
      </View>
      <Text style={styles.note}>
        {plural(s.fertilizations, 'adubação registrada', 'adubações registradas')} · {s.last30} nos últimos 30 dias
      </Text>

      <View style={styles.divider} />

      <SectionTitle>Situação das plantas</SectionTitle>
      {/* Barra com a parte de cada status (2px de folga entre eles) e um bloco por status */}
      <View style={styles.bar}>
        {status.map((st) =>
          st.count ? <View key={st.label} style={{ flex: st.count, backgroundColor: st.color, borderRadius: 4 }} /> : null,
        )}
      </View>
      <View style={styles.cards}>
        {status.map((st) => (
          <View key={st.label} style={styles.statusTile}>
            <View style={styles.statusLabelRow}>
              <AppIcon name={st.icon} size={13} color={st.color} />
              <Text style={styles.miniLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {st.label}
              </Text>
            </View>
            <Text style={styles.bigValue}>{st.count}</Text>
            <Text style={styles.small}>{String(st.percent).replace('.', ',')}%</Text>
          </View>
        ))}
      </View>

      <SectionTitle>Precisam de adubo</SectionTitle>
      {s.overdue.length ? (
        <View style={styles.list}>
          {s.overdue.map((p) => (
            <PlantRow
              key={p.id}
              photoUrl={p.photoUrl}
              species={p.species}
              detail={p.days == null ? 'Nunca adubada' : p.days === 0 ? 'Venceu hoje' : `Atrasada há ${plural(p.days, 'dia', 'dias')}`}
              color={brand.danger}
              onPress={() => onOpenPlant(p.id)}
            />
          ))}
          {s.overdueTotal > s.overdue.length ? <Text style={styles.more}>e mais {s.overdueTotal - s.overdue.length}</Text> : null}
        </View>
      ) : (
        <InfoTile icon="checkmark-circle" color={brand.greenLight} label="Tudo certo" value="Nenhuma planta atrasada" />
      )}

      <SectionTitle>Vencem nos próximos 30 dias</SectionTitle>
      {s.upcoming.length ? (
        <View style={styles.list}>
          {s.upcoming.map((p) => (
            <PlantRow
              key={p.id}
              photoUrl={p.photoUrl}
              species={p.species}
              detail={p.days <= 0 ? 'Vence hoje' : p.days === 1 ? 'Vence amanhã' : `Vence em ${p.days} dias`}
              color={brand.warning}
              onPress={() => onOpenPlant(p.id)}
            />
          ))}
          {s.upcomingTotal > s.upcoming.length ? <Text style={styles.more}>e mais {s.upcomingTotal - s.upcoming.length}</Text> : null}
        </View>
      ) : (
        <InfoTile icon="calendar" color={brand.sage} label="Próximo mês" value="Nenhum adubo vencendo" />
      )}

      {s.topMonitors.length ? (
        <>
          <SectionTitle>Quem mais adubou</SectionTitle>
          <Ranking
            items={s.topMonitors.map((m) => ({
              key: m.id,
              name: m.name,
              value: plural(m.count, 'adubação', 'adubações'),
              count: m.count,
              image: <Avatar name={m.name} uri={m.avatarUrl} size={38} />,
            }))}
            color={FERTILIZED}
          />
        </>
      ) : null}
    </>
  );
}

function Planting({ s }: { s: NucleoStats }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const repeated = s.topSpecies.filter((sp) => sp.count > 1);
  return (
    <>
      <View style={styles.cards}>
        <MiniCard label="Espécies" value={String(s.species)} />
        <MiniCard label="Idade média" value={ageLabel(s.avgAgeDays)} />
        <MiniCard label="Finalizadas" value={String(s.finished)} />
      </View>

      <SectionTitle>Últimos 6 meses</SectionTitle>
      <MonthChart months={s.months} />

      <SectionTitle>Cadastro das plantas</SectionTitle>
      <View style={styles.list}>
        <Coverage icon="location" color={brand.danger} label="Com local no mapa" value={s.withLocation} total={s.active} />
        <Coverage icon="camera" color={brand.sage} label="Com foto" value={s.withPhoto} total={s.active} />
        {s.finishReasons.length ? (
          <InfoTile
            icon="flag"
            color={brand.warning}
            label="Motivos de finalização"
            value={s.finishReasons.map((r) => `${r.name} (${r.count})`).join(' · ')}
          />
        ) : null}
      </View>

      {s.topPlanters.length ? (
        <>
          <SectionTitle>Quem mais plantou</SectionTitle>
          <Ranking
            items={s.topPlanters.map((p) => ({
              key: p.name,
              name: p.name,
              value: plural(p.count, 'planta', 'plantas'),
              count: p.count,
              image: <Avatar name={p.name} size={38} />,
            }))}
            color={PLANTED}
          />
        </>
      ) : null}

      {repeated.length ? (
        <>
          <SectionTitle>Espécies mais plantadas</SectionTitle>
          <Ranking
            items={repeated.map((sp) => ({
              key: sp.name,
              name: sp.name,
              value: plural(sp.count, 'planta', 'plantas'),
              count: sp.count,
              image: (
                <View style={[styles.thumb, styles.thumbLeaf]}>
                  <LeafStamp size={18} color={colors.accentInk} />
                </View>
              ),
            }))}
            color={PLANTED}
          />
        </>
      ) : null}
    </>
  );
}

/** Planta numa linha: foto ou folha, nome e o prazo (na cor do status). */
function PlantRow({
  photoUrl,
  species,
  detail,
  color,
  onPress,
}: {
  photoUrl: string | null;
  species: string;
  detail: string;
  color: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <PressableScale onPress={onPress} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={`${species}, ${detail}`}>
      <View style={styles.row}>
        {photoUrl ? (
          <Image source={{ uri: photoUrl }} style={styles.thumb} />
        ) : (
          <View style={[styles.thumb, styles.thumbLeaf]}>
            <LeafStamp size={18} color={colors.accentInk} />
          </View>
        )}
        <View style={styles.flex}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {species}
          </Text>
          <Text style={[styles.rowDetail, { color: colors.vivid(color) }]} numberOfLines={1}>
            {detail}
          </Text>
        </View>
        <AppIcon name="chevron-forward" size={18} color={colors.ink(0.45)} />
      </View>
    </PressableScale>
  );
}

type RankItem = { key: string; name: string; value: string; count: number; image: ReactNode };

/** Ranking em blocos: posição, imagem, nome, total e uma barrinha proporcional ao primeiro. */
function Ranking({ items, color }: { items: RankItem[]; color: string }) {
  const styles = useStyles(makeStyles);
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <View style={styles.list}>
      {items.map((it, i) => (
        <View key={it.key} style={styles.row}>
          <Text style={styles.rank}>{i + 1}</Text>
          {it.image}
          <View style={styles.flex}>
            <View style={styles.rankHead}>
              <Text style={[styles.rowTitle, styles.flex]} numberOfLines={1}>
                {it.name}
              </Text>
              <Text style={styles.small}>{it.value}</Text>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${(it.count / max) * 100}%`, backgroundColor: color }]} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

function Coverage({ icon, color, label, value, total }: { icon: AppIconName; color: string; label: string; value: number; total: number }) {
  const styles = useStyles(makeStyles);
  const pct = total ? Math.round((value / total) * 100) : 0;
  return (
    <View style={styles.row}>
      <View style={[styles.icon, { backgroundColor: `${color}22` }]}>
        <AppIcon name={icon} size={18} color={color} />
      </View>
      <View style={styles.flex}>
        <View style={styles.rankHead}>
          <Text style={[styles.miniLabel, styles.flex]}>{label}</Text>
          <Text style={styles.small}>{pct}%</Text>
        </View>
        <Text style={styles.rowTitle}>
          {value} de {total}
        </Text>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct}%`, backgroundColor: color }]} />
        </View>
      </View>
    </View>
  );
}

const CHART_H = 120;

/**
 * Colunas por mês (plantios em verde, adubações em laranja, lado a lado com 2px de folga). Tocar num mês mostra
 * os números dele embaixo; começa no mês atual.
 */
function MonthChart({ months }: { months: NucleoStats['months'] }) {
  const styles = useStyles(makeStyles);
  const [sel, setSel] = useState(months.length - 1);
  const max = Math.max(1, ...months.map((m) => Math.max(m.planted, m.fertilized)));
  const cur = months[sel];
  const curDate = cur ? new Date(cur.start) : null;

  return (
    <View style={styles.chart}>
      <View style={styles.legend}>
        <View style={[styles.legendDot, { backgroundColor: PLANTED }]} />
        <Text style={styles.small}>Plantios</Text>
        <View style={[styles.legendDot, { backgroundColor: FERTILIZED }]} />
        <Text style={styles.small}>Adubações</Text>
      </View>
      <View style={styles.columns}>
        {months.map((m, i) => {
          const d = new Date(m.start);
          const active = i === sel;
          return (
            <Pressable
              key={m.start}
              onPress={() => setSel(i)}
              style={[styles.month, active && styles.monthActive]}
              accessibilityRole="button"
              accessibilityLabel={`${MONTHS[d.getUTCMonth()]}: ${m.planted} plantios, ${m.fertilized} adubações`}
            >
              <View style={styles.pair}>
                <Bar value={m.planted} max={max} color={PLANTED} delay={i * 60} />
                <Bar value={m.fertilized} max={max} color={FERTILIZED} delay={i * 60 + 30} />
              </View>
              <Text style={[styles.monthLabel, active && styles.monthLabelActive]}>{MONTHS[d.getUTCMonth()]}</Text>
            </Pressable>
          );
        })}
      </View>
      {cur && curDate ? (
        <Text style={styles.chartCaption}>
          <Text style={styles.chartCaptionStrong}>
            {MONTHS[curDate.getUTCMonth()]} {curDate.getUTCFullYear()}
          </Text>
          {'  '}
          {plural(cur.planted, 'plantio', 'plantios')} · {plural(cur.fertilized, 'adubação', 'adubações')}
        </Text>
      ) : null}
    </View>
  );
}

/** Coluna que cresce da base até o valor; vazia, fica só um traço. */
function Bar({ value, max, color, delay }: { value: number; max: number; color: string; delay: number }) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const h = useSharedValue(0);
  useEffect(() => {
    h.set(withDelay(delay, withTiming((value / max) * CHART_H, { duration: 700, easing: Easing.out(Easing.cubic) })));
  }, [value, max, delay, h]);
  const style = useAnimatedStyle(() => ({ height: Math.max(h.value, 3) }));
  return <Animated.View style={[styles.col, { backgroundColor: value ? color : colors.ink(0.12) }, style]} />;
}

const tile = (colors: Palette) =>
  ({
    borderRadius: 18,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  }) as const;

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  seal: {
    width: 112,
    height: 112,
    borderRadius: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(35,167,99,0.16)',
  },
  section: { gap: spacing.lg },
  gauges: { flexDirection: 'row', justifyContent: 'space-between' },
  note: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 12, textAlign: 'center', marginTop: -spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink(0.14) },
  bar: { flexDirection: 'row', height: 10, gap: 2, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.ink(0.08) },
  cards: { flexDirection: 'row', gap: spacing.sm },
  statusTile: { ...tile(colors), flex: 1, padding: spacing.md, gap: 2 },
  statusLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniLabel: { flexShrink: 1, color: colors.ink(0.55), fontFamily: fonts.medium, fontSize: 11 },
  bigValue: { color: colors.text, fontFamily: fonts.semibold, fontSize: 24, lineHeight: 30 },
  small: { color: colors.ink(0.55), fontFamily: fonts.regular, fontSize: 11 },
  list: { gap: spacing.sm },
  row: { ...tile(colors), flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.sm, paddingRight: spacing.md },
  thumb: { width: 42, height: 42, borderRadius: 21 },
  thumbLeaf: { backgroundColor: 'rgba(35,167,99,0.16)', alignItems: 'center', justifyContent: 'center' },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { color: colors.text, fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
  rowDetail: { fontFamily: fonts.medium, fontSize: 12 },
  more: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 12, textAlign: 'center' },
  rank: { width: 16, textAlign: 'center', color: colors.ink(0.5), fontFamily: fonts.semibold, fontSize: 13 },
  rankHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  track: { height: 5, borderRadius: 3, marginTop: 5, backgroundColor: colors.ink(0.08), overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  chart: { ...tile(colors), borderRadius: 20, padding: spacing.md, gap: spacing.sm },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end' },
  legendDot: { width: 8, height: 8, borderRadius: 4, marginLeft: 6 },
  columns: { flexDirection: 'row', gap: 4 },
  month: { flex: 1, alignItems: 'center', gap: 6, paddingTop: 6, paddingBottom: 4, borderRadius: 12 },
  monthActive: { backgroundColor: colors.ink(0.07) },
  pair: { height: CHART_H, flexDirection: 'row', alignItems: 'flex-end', gap: 2 },
  col: { width: 12, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  monthLabel: { color: colors.ink(0.5), fontFamily: fonts.medium, fontSize: 11 },
  monthLabelActive: { color: colors.text },
  chartCaption: { color: colors.ink(0.7), fontFamily: fonts.regular, fontSize: 12, textAlign: 'center' },
  chartCaptionStrong: { color: colors.text, fontFamily: fonts.semibold },
});

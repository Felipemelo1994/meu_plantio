import { useState } from 'react';
import { Image, Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import Animated, { FadeIn } from 'react-native-reanimated';
import { DateField, GlassButton, GlassInput, GlassModal } from '@/components/glass';
import { SheetChip } from '@/components/sheet';
import { ArcGauge, TickDial, WaveGauge } from '@/components/profile/Gauges';
import { CoverHeader, GaugeItem, InfoTile, SectionTitle, Segmented } from '@/components/profile/ProfileView';
import { FERTILIZER_ICON, NUCLEO_ICON, AppIcon, type AppIconName } from '@/components/AppIcon';
import { LeafStamp } from '@/components/LeafStamp';
import { statusMeta } from '@/components/ui';
import { api, plantQrValue, type Plant } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useTheme, useColors, useStyles } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t, type Palette } from '@/theme/tokens';

export type ModalKind = 'fertilize' | 'finish' | 'qr' | null;

const DAY = 86_400_000;
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** "12 mar 2025" */
function shortDate(value: string) {
  const d = new Date(value);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Idade da planta: "18 dias", "7 meses", "2 anos". */
function ageLabel(plantedAt: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(plantedAt).getTime()) / DAY));
  if (days < 45) return `${days} ${days === 1 ? 'dia' : 'dias'}`;
  const months = Math.floor(days / 30.44);
  if (months < 24) return `${months} meses`;
  const years = Math.floor(months / 12);
  return `${years} anos`;
}

/** Título do cartão de adubamento conforme o prazo. */
function fertilizationHeadline(plant: Plant) {
  if (plant.status === 'FINALIZADA') return 'Planta finalizada';
  if (!plant.nextFertilizationAt) return 'Adubar agora';
  const days = Math.ceil((new Date(plant.nextFertilizationAt).getTime() - Date.now()) / DAY);
  if (days < 0) return `Adubamento atrasado há ${-days} ${days === -1 ? 'dia' : 'dias'}`;
  if (days === 0) return 'Adubar hoje';
  return `${days} ${days === 1 ? 'dia' : 'dias'} para adubar`;
}

/** Abre o ponto no app de mapas do aparelho. */
export function openInMaps(plant: Plant) {
  if (plant.latitude == null || plant.longitude == null) return;
  const { latitude: lat, longitude: lng } = plant;
  const label = encodeURIComponent(plant.species);
  const url = Platform.OS === 'ios' ? `maps:?q=${label}&ll=${lat},${lng}` : `geo:${lat},${lng}?q=${lat},${lng}(${label})`;
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`));
}

/** Idade curta para o medidor: dias até 99, depois meses e anos. */
function ageShort(plantedAt: string): [string, string] {
  const days = Math.max(0, Math.floor((Date.now() - new Date(plantedAt).getTime()) / DAY));
  if (days < 100) return [String(days), 'd'];
  const months = Math.floor(days / 30.44);
  if (months < 24) return [String(months), 'm'];
  return [String(Math.floor(months / 12)), 'a'];
}

type Tab = 'fert' | 'info';

/** Números dos medidores: idade (no primeiro ano), adubações feitas x esperadas até hoje e dias até o próximo. */
function gaugeData(plant: Plant) {
  const now = Date.now();
  const ageDays = Math.max(0, (now - new Date(plant.plantedAt).getTime()) / DAY);
  const [age, ageUnit] = ageShort(plant.plantedAt);
  const periodDays = plant.fertilizationPeriodMonths * 30.44;
  const expected = Math.floor(ageDays / periodDays) + 1;
  const count = plant.fertilizations.length;
  const daysLeft = plant.nextFertilizationAt ? Math.ceil((new Date(plant.nextFertilizationAt).getTime() - now) / DAY) : 0;
  return { ageDays, age, ageUnit, periodDays, expected, count, daysLeft, left: Math.max(0, daysLeft) };
}

/**
 * Conteúdo dos detalhes da planta no estilo do perfil: capa com a foto, nome, status e data do plantio, e
 * "Adubar"; abaixo, as abas Adubamento (medidores de idade, adubações e prazo do próximo, o histórico e
 * finalizar) e Informações. `onAction` abre o modal de adubar ou finalizar.
 */
/**
 * Conteúdo dos detalhes da planta. `readOnly`: planta de outro núcleo, aberta por um Coordenador só para ver
 * (adubar e finalizar ficam com quem é do núcleo, como no servidor).
 */
export function PlantDetailContent({
  plant,
  onAction,
  readOnly = false,
}: {
  plant: Plant;
  onAction: (kind: 'fertilize' | 'finish') => void;
  readOnly?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [tab, setTab] = useState<Tab>('fert');
  const hasLocation = plant.latitude != null && plant.longitude != null;
  const finished = plant.status === 'FINALIZADA';
  const status = statusMeta[plant.fertilizationStatus];

  const { ageDays, age, ageUnit, periodDays, expected, count, daysLeft, left } = gaugeData(plant);

  return (
    <>
      <CoverHeader
        image={
          plant.photoUrl ? (
            <Image source={{ uri: plant.photoUrl }} style={styles.photo} accessibilityLabel={plant.species} />
          ) : (
            <LinearGradient colors={['#1F5A37', '#0B2617']} style={[styles.photo, styles.photoEmpty]}>
              <LeafStamp size={64} color={colors.vivid(brand.mint)} />
            </LinearGradient>
          )
        }
        title={plant.species}
        meta={[
          { icon: status.icon, color: status.color, text: finished ? 'Finalizada' : status.label },
          { icon: 'calendar', color: colors.vivid(brand.warning), text: `Plantada em ${shortDate(plant.plantedAt)}` },
          ...(readOnly ? [{ icon: NUCLEO_ICON as AppIconName, color: colors.accentInk, text: `Núcleo ${plant.nucleo.name}` }] : []),
        ]}
        about={`Plantada por ${plant.planterName}${plant.monitor ? `\nAcompanhada por ${plant.monitor.name}` : ''}${
          readOnly ? '\nSó quem é deste núcleo registra adubações e finaliza a planta.' : ''
        }`}
        action={
          !finished && !readOnly ? (
            <View style={styles.center}>
              <SheetChip icon={FERTILIZER_ICON} label="Adubar" accent onPress={() => onAction('fertilize')} />
            </View>
          ) : undefined
        }
      />

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          ['fert', 'Adubamento'],
          ['info', 'Informações'],
        ]}
      />

      {tab === 'fert' ? (
        <Animated.View key="fert" entering={FadeIn.duration(220)} style={styles.section}>
          <View style={styles.gauges}>
            <GaugeItem icon="leaf" label="Idade">
              <TickDial value={age} unit={ageUnit} fraction={ageDays / 365} />
            </GaugeItem>
            <GaugeItem icon={FERTILIZER_ICON} label="Adubações">
              <WaveGauge value={String(count)} fraction={count / expected} />
            </GaugeItem>
            <GaugeItem icon="time" label="Próximo">
              <ArcGauge
                value={finished ? '—' : String(left)}
                unit={finished ? undefined : 'd'}
                fraction={finished ? 0 : left / periodDays}
              />
            </GaugeItem>
          </View>
          <Text
            style={[
              styles.note,
              { color: finished ? brand.danger : daysLeft < 0 || !plant.nextFertilizationAt ? brand.danger : status.color },
            ]}
          >
            {fertilizationHeadline(plant)}
          </Text>

          <View style={styles.divider} />

          <View style={styles.list}>
            <SectionTitle>Histórico de adubamento</SectionTitle>
            {plant.fertilizations.length ? (
              plant.fertilizations.map((f) => (
                <InfoTile key={f.id} icon={FERTILIZER_ICON} color={brand.warning} label={formatDate(f.date)} value={f.type} />
              ))
            ) : (
              <Text style={styles.empty}>Nenhum adubamento registrado.</Text>
            )}
          </View>

          {!finished && !readOnly ? (
            <GlassButton
              variant="secondary"
              title="Finalizar planta"
              icon={<AppIcon name="flag-outline" size={18} color={brand.danger} />}
              onPress={() => onAction('finish')}
            />
          ) : null}
        </Animated.View>
      ) : (
        <Animated.View key="info" entering={FadeIn.duration(220)} style={styles.section}>
          <View style={styles.list}>
            <SectionTitle>Informações da planta</SectionTitle>
            <InfoTile icon="leaf" color={colors.accentInk} label="Espécie" value={plant.species} />
            <View style={styles.row}>
              <InfoTile icon="person" color={brand.sage} label="Plantada por" value={plant.planterName} half />
              <InfoTile icon="eye" color={brand.greenLight} label="Monitor" value={plant.monitor?.name ?? '—'} half />
            </View>
            <InfoTile
              icon="calendar"
              color={brand.warning}
              label="Data do plantio"
              value={`${shortDate(plant.plantedAt)} · ${ageLabel(plant.plantedAt)}`}
            />
            <InfoTile
              icon="shapes"
              color="#F5B83D"
              label="Plantio"
              value={plant.plantio?.name ?? (hasLocation ? 'Fora dos plantios do núcleo' : 'Sem local marcado')}
            />
            <InfoTile
              icon="location"
              color={brand.danger}
              label={hasLocation ? 'Local (abrir no mapa)' : 'Local'}
              value={plant.address || (hasLocation ? `${plant.latitude!.toFixed(5)}, ${plant.longitude!.toFixed(5)}` : 'Sem localização')}
              onPress={hasLocation ? () => openInMaps(plant) : undefined}
            />
          </View>
          <View style={styles.list}>
            <SectionTitle>Adubamento</SectionTitle>
            <InfoTile icon="repeat" color={colors.accentInk} label="Período" value={`A cada ${plant.fertilizationPeriodMonths} meses`} />
            <View style={styles.row}>
              <InfoTile
                icon={FERTILIZER_ICON}
                color={brand.warning}
                label="Último"
                value={plant.lastFertilizationAt ? formatDate(plant.lastFertilizationAt) : 'Nenhum'}
                half
              />
              <InfoTile
                icon="time"
                color={status.color}
                label="Próximo"
                value={!finished && plant.nextFertilizationAt ? formatDate(plant.nextFertilizationAt) : '—'}
                half
              />
            </View>
            {finished ? <InfoTile icon="flag" color={brand.danger} label="Finalizada" value={plant.finishReason ?? 'Finalizada'} /> : null}
          </View>
        </Animated.View>
      )}
    </>
  );
}

/** Modais da planta: registrar adubamento, finalizar e QR Code. */
export function PlantDetailModals({
  plant,
  modal,
  onClose,
  onChange,
}: {
  plant: Plant;
  modal: ModalKind;
  onClose: () => void;
  onChange: (p: Plant) => void;
}) {
  return (
    <>
      <FertilizeModal visible={modal === 'fertilize'} plant={plant} onClose={onClose} onDone={onChange} />
      <FinishModal visible={modal === 'finish'} plant={plant} onClose={onClose} onDone={onChange} />
      <QrModal visible={modal === 'qr'} plant={plant} onClose={onClose} />
    </>
  );
}

/** "Registrar adubamento": tipo do adubo + data (vazia = hoje). */
function FertilizeModal({
  visible,
  plant,
  onClose,
  onDone,
}: {
  visible: boolean;
  plant: Plant;
  onClose: () => void;
  onDone: (p: Plant) => void;
}) {
  const styles = useStyles(makeStyles);
  const colors = useColors();
  const [type, setType] = useState('');
  const [date, setDate] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (!type.trim()) return setError('Informe o tipo do adubo');
    setBusy(true);
    try {
      onDone(await api.fertilize(plant.id, type.trim(), date?.toISOString()));
      setType('');
      setDate(null);
      setError(null);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao salvar');
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      title="Registrar adubamento"
      icon={FERTILIZER_ICON}
      iconColor={brand.warning}
      actions={
        <>
          <GlassButton style={styles.flex} variant="secondary" title="Cancelar" onPress={onClose} />
          <GlassButton style={styles.flex} title="Salvar" onPress={save} loading={busy} />
        </>
      }
    >
      <GlassInput label="Tipo do adubo" placeholder="Ex.: Esterco de galinha, Terra preta" value={type} onChangeText={setType} />
      <DateField label="Data do adubamento" value={date} onChange={setDate} placeholder="Hoje" />
      <Text style={[t.caption, { color: colors.vivid(brand.sage) }]}>
        Se não preencher a data de adubamento, esse campo será preenchido com a data atual.
      </Text>
      {error ? <Text style={[t.caption, { color: colors.vivid(brand.danger) }]}>{error}</Text> : null}
    </GlassModal>
  );
}

/** "Finalizar planta": motivo + descrição opcional. */
function FinishModal({
  visible,
  plant,
  onClose,
  onDone,
}: {
  visible: boolean;
  plant: Plant;
  onClose: () => void;
  onDone: (p: Plant) => void;
}) {
  const styles = useStyles(makeStyles);
  const colors = useColors();
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (reason.trim().length < 2) return setError('Informe o motivo');
    setBusy(true);
    try {
      onDone(await api.finishPlant(plant.id, reason.trim(), description.trim() || undefined));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao finalizar');
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      title="Finalizar planta"
      icon="flag"
      iconColor={brand.danger}
      description="A planta sai da lista ativa do plantio, mas o histórico é mantido."
      actions={
        <>
          <GlassButton style={styles.flex} variant="secondary" title="Cancelar" onPress={onClose} />
          <GlassButton style={styles.flex} variant="danger" title="Salvar" onPress={save} loading={busy} />
        </>
      }
    >
      <GlassInput label="Motivo" placeholder="Ex.: Colheita, planta morreu…" value={reason} onChangeText={setReason} />
      <GlassInput label="Descrição (opcional)" value={description} onChangeText={setDescription} multiline />
      {error ? <Text style={[t.caption, { color: colors.vivid(brand.danger) }]}>{error}</Text> : null}
    </GlassModal>
  );
}

function QrModal({ visible, plant, onClose }: { visible: boolean; plant: Plant; onClose: () => void }) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      title="QR Code da planta"
      icon="qr-code"
      iconColor={colors.accentInk}
      description="Cole este QR Code na plaquinha da planta. Ao escanear, o app abre as informações dela."
      actions={
        <>
          <GlassButton
            style={styles.flex}
            variant="secondary"
            title="Compartilhar"
            onPress={() => Share.share({ message: `${plant.species} — ${plantQrValue(plant.id)}` })}
          />
          <GlassButton style={styles.flex} title="Fechar" onPress={onClose} />
        </>
      }
    >
      <View style={styles.qrWrap}>
        <View style={styles.qrBg}>
          <QRCode value={plantQrValue(plant.id)} size={200} color={brand.greenDark} backgroundColor="#FFFFFF" />
        </View>
        <Text style={[styles.qrName, { color: colors.text }]}>{plant.species}</Text>
      </View>
    </GlassModal>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  photo: { width: 112, height: 112, borderRadius: 56 },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center' },
  section: { gap: spacing.lg },
  gauges: { flexDirection: 'row', justifyContent: 'space-between' },
  note: { fontFamily: fonts.medium, fontSize: 13, textAlign: 'center', marginTop: -spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.ink(0.14) },
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  empty: { color: colors.ink(0.5), fontFamily: fonts.regular, fontSize: 13 },
  qrWrap: { alignItems: 'center', gap: spacing.sm },
  qrBg: { padding: spacing.lg, backgroundColor: '#FFFFFF', borderRadius: radius.lg },
  qrName: { fontFamily: fonts.semibold, fontSize: 16 },
});

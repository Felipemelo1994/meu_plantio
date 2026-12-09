import { useState } from 'react';
import { Image, Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import { DateField, GlassButton, GlassInput, GlassModal, GlassSurface, IconButton, PressableScale } from '@/components/glass';
import { PlantLocationMap } from '@/components/PlantLocationMap';
import { DetailStack, DetailTitle, HeroArt, RoundButton, SheetChip, SheetScreen } from '@/components/sheet';
import { Avatar, EmptyState, IconCircle, ListRow, Loading, SectionHeader, statusMeta } from '@/components/ui';
import { api, plantQrValue, type Plant } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

type ModalKind = 'fertilize' | 'finish' | 'qr' | null;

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
function openInMaps(plant: Plant) {
  if (plant.latitude == null || plant.longitude == null) return;
  const { latitude: lat, longitude: lng } = plant;
  const label = encodeURIComponent(plant.species);
  const url = Platform.OS === 'ios' ? `maps:?q=${label}&ll=${lat},${lng}` : `geo:${lat},${lng}?q=${lat},${lng}(${label})`;
  Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`));
}

/** Info da planta: mapa de onde foi plantada no topo e um cartão que sobe por cima dele. */
export default function PlantDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: plant, setData, loading, error } = useFocusQuery(() => api.plant(id), id);

  if (loading) {
    return (
      <SheetScreen title="Planta">
        <Loading />
      </SheetScreen>
    );
  }
  if (!plant) {
    return (
      <SheetScreen title="Planta">
        <EmptyState icon="alert-circle-outline" title="Planta não encontrada" message={error ?? undefined} />
      </SheetScreen>
    );
  }
  return <PlantDetail plant={plant} onChange={setData} />;
}

function PlantDetail({ plant, onChange }: { plant: Plant; onChange: (p: Plant) => void }) {
  const { colors } = useTheme();
  const [modal, setModal] = useState<ModalKind>(null);

  const hasLocation = plant.latitude != null && plant.longitude != null;
  const finished = plant.status === 'FINALIZADA';
  const status = statusMeta[plant.fertilizationStatus];
  const planted = new Date(plant.plantedAt);
  const edit = () => router.push({ pathname: '/plant/[id]/edit', params: { id: plant.id } });

  return (
    <SheetScreen
      heroHeight={0.44}
      title={plant.species}
      hero={
        hasLocation ? (
          <PlantLocationMap latitude={plant.latitude!} longitude={plant.longitude!} label={plant.species} />
        ) : (
          <NoLocation />
        )
      }
      heroContent={
        hasLocation ? (
          <View style={styles.mapActions}>
            <RoundButton icon="navigate" label="Abrir no app de mapas" onPress={() => openInMaps(plant)} />
          </View>
        ) : undefined
      }
      right={
        <>
          <RoundButton icon="qr-code-outline" label="Ver QR Code" onPress={() => setModal('qr')} />
          {!finished ? <RoundButton icon="create-outline" label="Editar planta" onPress={edit} /> : null}
        </>
      }
      overlay={
        <>
          <FertilizeModal visible={modal === 'fertilize'} plant={plant} onClose={() => setModal(null)} onDone={onChange} />
          <FinishModal visible={modal === 'finish'} plant={plant} onClose={() => setModal(null)} onDone={onChange} />
          <QrModal visible={modal === 'qr'} plant={plant} onClose={() => setModal(null)} />
        </>
      }
    >
      {/* Foto ao centro com dois cartões inclinados ao lado (dia do plantio e adubações) */}
      <DetailStack
        left={{ caption: 'Plantada', value: String(planted.getDate()), sub: `${MONTHS[planted.getMonth()]} ${planted.getFullYear()}` }}
        right={{
          icon: 'water',
          value: String(plant.fertilizations.length),
          sub: plant.fertilizations.length === 1 ? 'adubação' : 'adubações',
        }}
        center={
          plant.photoUrl ? (
            <Image source={{ uri: plant.photoUrl }} style={styles.photo} />
          ) : (
            <LinearGradient colors={['#1F5A37', '#0B2617']} style={[styles.photo, styles.photoEmpty]}>
              <Ionicons name="leaf" size={56} color={brand.mint} />
            </LinearGradient>
          )
        }
        badge={<Avatar name={plant.planterName} size={40} />}
      />

      <DetailTitle
        title={plant.species}
        seal={{ icon: status.icon, color: status.color, label: status.label }}
        line={`${shortDate(plant.plantedAt)} · ${ageLabel(plant.plantedAt)} · por ${plant.planterName}`}
        chips={
          !finished ? (
            <>
              <SheetChip icon="water" label="Adubar" accent onPress={() => setModal('fertilize')} />
              <SheetChip icon="qr-code" label="QR Code" onPress={() => setModal('qr')} />
            </>
          ) : undefined
        }
      />

      {/* Cartão de adubamento + local */}
      <GlassSurface radius={radius.xl} style={styles.card}>
        <View style={styles.cardHead}>
          <IconCircle icon={status.icon} color={status.color} tint={status.color + '26'} size={46} />
          <View style={styles.flex}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{fertilizationHeadline(plant)}</Text>
            <Text style={[t.caption, { color: status.color }]}>{finished ? plant.finishReason ?? 'Finalizada' : status.label}</Text>
          </View>
          {!finished ? <IconButton icon="create-outline" label="Editar planta" onPress={edit} size={38} /> : null}
        </View>

        <PressableScale disabled={!hasLocation} onPress={() => openInMaps(plant)} scaleTo={0.98} accessibilityRole="link">
          <View style={styles.placeRow}>
            <Ionicons name="location" size={16} color={brand.danger} />
            <Text style={[t.bodyMedium, styles.flex, { color: colors.text }]} numberOfLines={2}>
              {plant.address || (hasLocation ? `${plant.latitude!.toFixed(5)}, ${plant.longitude!.toFixed(5)}` : 'Sem localização')}
            </Text>
            {hasLocation ? <Ionicons name="open-outline" size={15} color={colors.textMuted} /> : null}
          </View>
        </PressableScale>

        <Text style={[t.body, { color: colors.textSecondary }]}>
          Adubar a cada {plant.fertilizationPeriodMonths} meses.{' '}
          {plant.lastFertilizationAt ? `Último adubamento em ${formatDate(plant.lastFertilizationAt)}` : 'Ainda sem adubamento'}
          {plant.nextFertilizationAt && !finished ? `, próximo em ${formatDate(plant.nextFertilizationAt)}.` : '.'}
          {plant.monitor ? ` Acompanhada por ${plant.monitor.name}.` : ''}
        </Text>
      </GlassSurface>

      {/* Histórico */}
      <View style={styles.block}>
        <SectionHeader title="Histórico de adubamento" />
        {plant.fertilizations.length ? (
          plant.fertilizations.map((f, i) => (
            <ListRow
              key={f.id}
              separator={i > 0}
              title={f.type}
              subtitle="Adubamento"
              leading={<IconCircle icon="water-outline" color={brand.accent} />}
              trailing={<Text style={[t.caption, { color: colors.textSecondary }]}>{formatDate(f.date)}</Text>}
            />
          ))
        ) : (
          <Text style={[t.body, { color: colors.textMuted }]}>Nenhum adubamento registrado.</Text>
        )}
      </View>

      {!finished ? (
        <GlassButton
          variant="secondary"
          title="Finalizar planta"
          icon={<Ionicons name="flag-outline" size={18} color={brand.danger} />}
          onPress={() => setModal('finish')}
        />
      ) : null}
    </SheetScreen>
  );
}

/** Topo quando a planta não tem coordenadas. */
function NoLocation() {
  return (
    <View style={StyleSheet.absoluteFill}>
      <HeroArt icon="location-outline" />
      <View style={[StyleSheet.absoluteFill, styles.noMap]}>
        <Ionicons name="location-outline" size={30} color={brand.sage} />
        <Text style={[t.body, { color: brand.sage }]}>Local do plantio não registrado</Text>
      </View>
    </View>
  );
}

/** "Registrar adubamento": tipo do adubo + data (vazia = hoje). */
function FertilizeModal({ visible, plant, onClose, onDone }: { visible: boolean; plant: Plant; onClose: () => void; onDone: (p: Plant) => void }) {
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
      actions={
        <>
          <GlassButton style={styles.flex} variant="secondary" title="Cancelar" onPress={onClose} />
          <GlassButton style={styles.flex} title="Salvar" onPress={save} loading={busy} />
        </>
      }
    >
      <GlassInput label="Tipo do adubo" placeholder="Ex.: Esterco de galinha, Terra preta" value={type} onChangeText={setType} />
      <DateField label="Data do adubamento" value={date} onChange={setDate} placeholder="Hoje" />
      <Text style={[t.caption, { color: brand.sage }]}>
        Se não preencher a data de adubamento, esse campo será preenchido com a data atual.
      </Text>
      {error ? <Text style={[t.caption, { color: brand.danger }]}>{error}</Text> : null}
    </GlassModal>
  );
}

/** "Finalizar planta": motivo + descrição opcional. */
function FinishModal({ visible, plant, onClose, onDone }: { visible: boolean; plant: Plant; onClose: () => void; onDone: (p: Plant) => void }) {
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
      {error ? <Text style={[t.caption, { color: brand.danger }]}>{error}</Text> : null}
    </GlassModal>
  );
}

function QrModal({ visible, plant, onClose }: { visible: boolean; plant: Plant; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      title="QR Code da planta"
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  noMap: { alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingBottom: 60 },
  mapActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  photo: { width: 160, height: 160, borderRadius: 32 },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  card: { padding: spacing.lg, gap: spacing.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  block: { gap: spacing.xs },
  qrWrap: { alignItems: 'center', gap: spacing.sm },
  qrBg: { padding: spacing.lg, backgroundColor: '#fff', borderRadius: radius.lg },
  qrName: { fontFamily: fonts.semibold, fontSize: 16 },
});

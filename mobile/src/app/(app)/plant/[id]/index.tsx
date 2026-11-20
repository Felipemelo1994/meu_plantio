import { useState } from 'react';
import { Image, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { DateField, GlassButton, GlassHeader, GlassInput, GlassModal, GlassSurface } from '@/components/glass';
import { PlantMap } from '@/components/PlantMap';
import { EmptyState, InfoCard, Loading, Screen, SectionTitle, StatusBadge } from '@/components/ui';
import { api, plantQrValue, type Plant } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useFocusQuery } from '@/lib/useAsync';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

type ModalKind = 'fertilize' | 'finish' | 'qr' | null;

/** Info da planta (V1.0 "Android Small - 14/15/16/17/32") no visual da V2.0. */
export default function PlantDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { data: plant, setData, loading, error } = useFocusQuery(() => api.plant(id), id);
  const [modal, setModal] = useState<ModalKind>(null);

  if (loading) return <Screen header={<GlassHeader title="Planta" />}><Loading /></Screen>;
  if (!plant) {
    return (
      <Screen header={<GlassHeader title="Planta" />}>
        <EmptyState icon="alert-circle-outline" title="Planta não encontrada" message={error ?? undefined} />
      </Screen>
    );
  }

  const finished = plant.status === 'FINALIZADA';

  return (
    <Screen
      header={
        <GlassHeader
          title={plant.species}
          right={
            !finished ? (
              <Ionicons
                name="pencil"
                size={22}
                color={brand.green}
                accessibilityLabel="Editar planta"
                onPress={() => router.push({ pathname: '/plant/[id]/edit', params: { id: plant.id } })}
              />
            ) : undefined
          }
        />
      }
      footer={
        !finished ? (
          <>
            <GlassButton style={styles.flex} title="Adubar" icon={<Ionicons name="water" size={18} color="#fff" />} onPress={() => setModal('fertilize')} />
            <GlassButton style={styles.flex} variant="secondary" title="QR Code" icon={<Ionicons name="qr-code" size={18} color={brand.green} />} onPress={() => setModal('qr')} />
          </>
        ) : undefined
      }
    >
      <View style={styles.photoWrap}>
        <GlassSurface radius={80} style={styles.photo}>
          {plant.photoUrl ? (
            <Image source={{ uri: plant.photoUrl }} style={styles.photoImg} />
          ) : (
            <Ionicons name="leaf" size={60} color={brand.green} />
          )}
        </GlassSurface>
        <StatusBadge status={plant.fertilizationStatus} />
      </View>

      <InfoCard
        title="Informações da Planta"
        right={<Ionicons name="qr-code-outline" size={24} color={brand.danger} onPress={() => setModal('qr')} accessibilityLabel="Ver QR Code" />}
        rows={[
          ['Plantado em:', formatDate(plant.plantedAt)],
          ['Espécie:', plant.species],
          ['Plantador:', plant.planterName],
          ['Monitor:', plant.monitor?.name],
          ['Próximo adubamento:', plant.nextFertilizationAt ? formatDate(plant.nextFertilizationAt) : 'Adubar agora'],
          ...(finished ? ([['Finalizada:', plant.finishReason]] as [string, string | null][]) : []),
        ]}
      />

      <Pressable onPress={() => router.push('/settings')} accessibilityRole="button">
        <GlassSurface radius={radius.md} style={styles.period}>
          <Ionicons name="notifications-outline" size={22} color={colors.text} />
          <View style={styles.flex}>
            <Text style={[t.label, { color: colors.text }]}>
              Período de adubamento a cada: <Text style={{ color: brand.green }}>{plant.fertilizationPeriodMonths}</Text> meses
            </Text>
            <Text style={[t.caption, { color: colors.textMuted }]}>Clique para definir um novo período</Text>
          </View>
        </GlassSurface>
      </Pressable>

      {plant.latitude != null && plant.longitude != null ? (
        <>
          <SectionTitle>Localização da planta</SectionTitle>
          <PlantMap latitude={plant.latitude} longitude={plant.longitude} />
          {plant.address ? <Text style={[t.caption, { color: colors.textMuted, textAlign: 'center' }]}>{plant.address}</Text> : null}
        </>
      ) : null}

      <SectionTitle>Histórico de adubamento</SectionTitle>
      {plant.fertilizations.length ? (
        plant.fertilizations.map((f) => (
          <InfoCard
            key={f.id}
            rows={[
              ['Adubado em:', formatDate(f.date)],
              ['Tipo do adubo:', f.type],
            ]}
          />
        ))
      ) : (
        <Text style={[t.body, { color: colors.textMuted, textAlign: 'center' }]}>Nenhum adubamento registrado.</Text>
      )}

      {!finished ? (
        <GlassButton variant="danger" title="Finalizar planta" onPress={() => setModal('finish')} style={{ marginTop: spacing.sm }} />
      ) : null}

      <FertilizeModal visible={modal === 'fertilize'} plant={plant} onClose={() => setModal(null)} onDone={setData} />
      <FinishModal visible={modal === 'finish'} plant={plant} onClose={() => setModal(null)} onDone={setData} />
      <QrModal visible={modal === 'qr'} plant={plant} onClose={() => setModal(null)} />
    </Screen>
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
      <Text style={[t.caption, { color: brand.sageDark }]}>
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
  photoWrap: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  photo: { width: 160, height: 160, alignItems: 'center', justifyContent: 'center' },
  photoImg: { width: 150, height: 150, borderRadius: 75 },
  period: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  qrWrap: { alignItems: 'center', gap: spacing.sm },
  qrBg: { padding: spacing.lg, backgroundColor: '#fff', borderRadius: radius.lg },
  qrName: { fontFamily: fonts.semibold, fontSize: 16 },
});

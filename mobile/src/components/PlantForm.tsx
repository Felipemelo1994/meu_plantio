import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppIcon } from './AppIcon';
import { DateField, GlassButton, GlassInput, GlassModal, GlassSelect } from './glass';
import { LocationField } from './LocationField';
import { PhotoPicker } from './PhotoPicker';
import { CoverHeader, SectionTitle } from './profile/ProfileView';
import { statusMeta } from './ui';
import { api, type Plant, type PlantInput, type User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, spacing, type as t } from '@/theme/tokens';

type Fert = 'SIM' | 'NAO';

/**
 * Formulário "Adicionar planta" / "Editar planta" no estilo do perfil: topo com a foto no anel sobre a capa e
 * os campos em seções (Planta, Adubamento e Localização).
 */
export function PlantForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Plant;
  submitLabel: string;
  onSubmit: (data: PlantInput) => Promise<void>;
}) {
  const { user } = useAuth();
  const { colors } = useTheme();
  const isEdit = !!initial;

  const [species, setSpecies] = useState(initial?.species ?? '');
  const [planterName, setPlanterName] = useState(initial?.planterName ?? user?.name ?? '');
  const [monitorId, setMonitorId] = useState<string | null>(initial?.monitorId ?? null);
  const [plantedAt, setPlantedAt] = useState<Date>(initial ? new Date(initial.plantedAt) : new Date());
  const [fertilized, setFertilized] = useState<Fert>('SIM');
  const [fertType, setFertType] = useState('');
  const [fertDate, setFertDate] = useState<Date | null>(null);
  const [photo, setPhoto] = useState<string | null>(initial?.photoUrl ?? null);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(
    initial?.latitude != null && initial.longitude != null ? { latitude: initial.latitude, longitude: initial.longitude } : null,
  );
  const [address, setAddress] = useState(initial?.address ?? '');
  const [monitors, setMonitors] = useState<User[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    api
      .users()
      .then((all) => setMonitors(all.filter((u) => u.nucleoId === user?.nucleoId)))
      .catch(() => {});
  }, [user?.nucleoId]);

  const submit = async () => {
    if (species.trim().length < 2) return setError('Informe o nome da espécie');
    if (planterName.trim().length < 2) return setError('Informe o nome do plantador');
    setSaving(true);
    setError(null);
    try {
      let photoUrl = photo;
      if (photo && !photo.startsWith('http')) photoUrl = (await api.upload(photo)).url;
      await onSubmit({
        species: species.trim(),
        planterName: planterName.trim(),
        monitorId,
        plantedAt: plantedAt.toISOString(),
        photoUrl,
        address: address || null,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        ...(!isEdit && fertilized === 'SIM'
          ? { initialFertilization: { type: fertType.trim() || 'Não informado', date: (fertDate ?? new Date()).toISOString() } }
          : {}),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.wrap}>
      {/* Topo no estilo do perfil: a foto (toque para escolher) no anel sobre a capa, e o nome que vai sendo digitado */}
      <CoverHeader
        image={<PhotoPicker uri={photo} onPick={setPhoto} size={112} />}
        title={species.trim() || (isEdit ? 'Editar planta' : 'Nova planta')}
        meta={[
          { icon: 'calendar', color: brand.warning, text: `Plantada em ${formatDate(plantedAt.toISOString())}` },
          // Na edição, o status atual da planta; ao adicionar, o escolhido no formulário
          initial
            ? {
                icon: statusMeta[initial.fertilizationStatus].icon,
                color: statusMeta[initial.fertilizationStatus].color,
                text: statusMeta[initial.fertilizationStatus].label,
              }
            : fertilized === 'SIM'
              ? { icon: statusMeta.ADUBADA.icon, color: statusMeta.ADUBADA.color, text: 'Adubada' }
              : { icon: statusMeta.NAO_ADUBADA.icon, color: statusMeta.NAO_ADUBADA.color, text: 'Não adubada' },
        ]}
        about={photo ? 'Toque na foto para trocar' : 'Toque no círculo para escolher uma foto'}
      />

      <SectionTitle>Planta</SectionTitle>
      <GlassInput label="Nome da espécie" placeholder="Ex.: Mariri Pajezinho" value={species} onChangeText={setSpecies} />
      <GlassInput label="Nome do plantador" value={planterName} onChangeText={setPlanterName} />
      <GlassSelect
        label="Nome do monitor"
        value={monitorId}
        onChange={setMonitorId}
        placeholder="Selecione o monitor"
        options={monitors.map((m) => ({ value: m.id, label: m.name }))}
      />
      <DateField label="Plantado em" value={plantedAt} onChange={setPlantedAt} />

      {!isEdit ? (
        <>
          <View style={styles.labelRow}>
            <SectionTitle>Adubamento</SectionTitle>
            <Pressable onPress={() => setHelpOpen(true)} hitSlop={10} accessibilityLabel="O que é o status de adubamento?">
              <Ionicons name="help-circle-outline" size={22} color={brand.green} />
            </Pressable>
          </View>
          <GlassSelect<Fert>
            label="Status de adubamento"
            value={fertilized}
            onChange={setFertilized}
            options={[
              { value: 'SIM', label: 'Adubada', description: 'Já recebeu adubo no plantio' },
              { value: 'NAO', label: 'Não adubada', description: 'Ainda precisa ser adubada' },
            ]}
          />
          {fertilized === 'SIM' ? (
            <>
              <GlassInput label="Tipo do adubo" placeholder="Ex.: Esterco de galinha" value={fertType} onChangeText={setFertType} />
              <DateField label="Data do adubamento" value={fertDate} onChange={setFertDate} placeholder="Hoje" />
            </>
          ) : null}
        </>
      ) : null}

      <SectionTitle>Localização</SectionTitle>
      <LocationField
        coords={coords}
        address={address}
        onChange={(picked) => {
          setCoords(picked.coords);
          setAddress(picked.address);
        }}
        onAddressChange={setAddress}
        onClear={() => {
          setCoords(null);
          setAddress('');
        }}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <GlassButton title={submitLabel} onPress={submit} loading={saving} style={{ marginTop: spacing.sm }} />

      <GlassModal
        visible={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Status de adubamento"
        icon="help-circle"
        iconColor={brand.accentBright}
        actions={<GlassButton style={{ flex: 1 }} title="Fechar" onPress={() => setHelpOpen(false)} />}
      >
        <Text style={[t.body, { color: colors.textSecondary }]}>
          O status indica se a planta está adubada, se está perto do próximo adubamento ou se precisa ser adubada, conforme o período
          definido em Preferências.
        </Text>
        {Object.values(statusMeta).map((m) => (
          <View key={m.label} style={styles.legend}>
            <AppIcon name={m.icon} size={18} color={m.color} />
            <Text style={[t.body, { color: colors.text }]}>{m.label}</Text>
          </View>
        ))}
      </GlassModal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  error: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

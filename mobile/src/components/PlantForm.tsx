import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { DateField, GlassButton, GlassInput, GlassModal, GlassSelect } from './glass';
import { PhotoPicker } from './PhotoPicker';
import { PlantMap } from './PlantMap';
import { statusMeta } from './ui';
import { api, type Plant, type PlantInput, type User } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

type Fert = 'SIM' | 'NAO';

/** Formulário "Adicionar planta" / "Editar planta" (V2.0 "Android Small - 31" + V1.0 18/20/29). */
export function PlantForm({ initial, submitLabel, onSubmit }: { initial?: Plant; submitLabel: string; onSubmit: (data: PlantInput) => Promise<void> }) {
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
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    api
      .users()
      .then((all) => setMonitors(all.filter((u) => u.nucleoId === user?.nucleoId)))
      .catch(() => {});
  }, [user?.nucleoId]);

  const registerLocation = async () => {
    setLocating(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) throw new Error('Permita o acesso à localização para registrar o local.');
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const c = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      setCoords(c);
      await fillAddress(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível obter a localização');
    } finally {
      setLocating(false);
    }
  };

  const fillAddress = async (c: { latitude: number; longitude: number }) => {
    try {
      const [place] = await Location.reverseGeocodeAsync(c);
      if (place) setAddress([place.street, place.streetNumber, place.district, place.city].filter(Boolean).join(', '));
    } catch {
      /* geocodificação reversa é opcional */
    }
  };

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
      <PhotoPicker uri={photo} onPick={setPhoto} />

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
            <Text style={[t.label, { color: colors.textSecondary }]}>Status de adubamento</Text>
            <Pressable onPress={() => setHelpOpen(true)} hitSlop={10} accessibilityLabel="O que é o status de adubamento?">
              <Ionicons name="help-circle-outline" size={20} color={brand.green} />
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

      <GlassInput
        label="Localização"
        placeholder="Endereço do local"
        value={address}
        onChangeText={setAddress}
        trailing={
          <Pressable onPress={registerLocation} disabled={locating} accessibilityRole="button" style={styles.locBtnWrap}>
            <LinearGradient colors={[brand.greenLight, brand.greenDark]} style={styles.locBtn}>
              <Text style={styles.locText}>{locating ? 'Buscando…' : 'Registrar local'}</Text>
            </LinearGradient>
          </Pressable>
        }
      />
      {coords ? (
        <>
          <PlantMap
            {...coords}
            onChange={(c) => {
              setCoords(c);
              void fillAddress(c);
            }}
          />
          <Text style={[t.caption, { color: colors.textMuted }]}>
            Latitude: {coords.latitude.toFixed(6)} · Longitude: {coords.longitude.toFixed(6)} — toque no mapa para ajustar.
          </Text>
        </>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <GlassButton title={submitLabel} onPress={submit} loading={saving} style={{ marginTop: spacing.sm }} />

      <GlassModal
        visible={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Status de adubamento"
        actions={<GlassButton style={{ flex: 1 }} title="Fechar" onPress={() => setHelpOpen(false)} />}
      >
        <Text style={[t.body, { color: colors.textSecondary }]}>
          O status indica se a planta está adubada, se está perto do próximo adubamento ou se precisa ser adubada, conforme o
          período definido em Preferências.
        </Text>
        {Object.values(statusMeta).map((m) => (
          <View key={m.label} style={styles.legend}>
            <Ionicons name={m.icon} size={18} color={m.color} />
            <Text style={[t.body, { color: colors.text }]}>{m.label}</Text>
          </View>
        ))}
      </GlassModal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs, marginBottom: -4, paddingHorizontal: 4 },
  locBtnWrap: { marginVertical: 6 },
  locBtn: { paddingHorizontal: 14, height: 44, borderRadius: radius.lg - 4, alignItems: 'center', justifyContent: 'center' },
  locText: { color: '#fff', fontFamily: fonts.semibold, fontSize: 12 },
  error: { color: brand.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: 'center' },
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});

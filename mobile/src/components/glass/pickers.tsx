import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { GlassField } from './GlassInput';
import { GlassModal, GlassModalScroll } from './GlassModal';
import { GlassButton } from './GlassButton';
import { useTheme, useStyles } from '@/theme/ThemeProvider';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { formatDate } from '@/lib/format';

export interface Option<T extends string> {
  value: T;
  label: string;
  description?: string;
}

/** Select em modal de vidro (substitui o dropdown nativo, mantendo o visual). */
export function GlassSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder,
  error,
  renderField,
}: {
  label: string;
  value?: T | null;
  options: Option<T>[];
  onChange: (v: T) => void;
  placeholder?: string;
  error?: string;
  /** Campo próprio no lugar do padrão (ex.: o campo em pílula das telas de entrada). */
  renderField?: (field: { selectedLabel?: string; open: () => void }) => ReactNode;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <>
      {renderField ? (
        renderField({ selectedLabel: selected?.label, open: () => setOpen(true) })
      ) : (
        <GlassField label={label} value={selected?.label} placeholder={placeholder} onPress={() => setOpen(true)} error={error} />
      )}
      <GlassModal visible={open} onClose={() => setOpen(false)} title={label} presentation="sheet" scroll={false}>
        {/* Listas longas (ex.: os 27 estados) rolam dentro do modal */}
        <GlassModalScroll
          style={options.length > 7 ? styles.scroll : undefined}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
        >
          {options.map((o) => {
            const active = o.value === value;
            return (
              <Pressable
                key={o.value}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={[styles.option, active && styles.optionActive]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <View style={styles.flex}>
                  <Text style={[styles.optLabel, { color: active ? brand.green : colors.text }]}>{o.label}</Text>
                  {o.description ? <Text style={[styles.optDesc, { color: colors.textMuted }]}>{o.description}</Text> : null}
                </View>
                {active ? <AppIcon name="checkmark-circle" size={22} color={brand.green} /> : null}
              </Pressable>
            );
          })}
        </GlassModalScroll>
      </GlassModal>
    </>
  );
}

/** Campo de data: diálogo nativo no Android, calendário em modal de vidro no iOS. */
export function DateField({
  label,
  value,
  onChange,
  placeholder = 'dd/mm/aaaa',
  maximumDate = new Date(),
}: {
  label: string;
  value?: Date | null;
  onChange: (d: Date) => void;
  placeholder?: string;
  maximumDate?: Date;
}) {
  const styles = useStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(value ?? new Date());

  const openPicker = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: value ?? new Date(),
        mode: 'date',
        maximumDate,
        onChange: (event, d) => event.type === 'set' && d && onChange(d),
      });
    } else {
      setDraft(value ?? new Date());
      setOpen(true);
    }
  };

  return (
    <>
      <GlassField
        label={label}
        value={value ? formatDate(value, '/') : undefined}
        placeholder={placeholder}
        onPress={openPicker}
        icon="calendar-outline"
      />
      {Platform.OS === 'ios' ? (
        <GlassModal
          visible={open}
          onClose={() => setOpen(false)}
          title={label}
          actions={
            <>
              <GlassButton style={styles.flex} variant="secondary" title="Cancelar" onPress={() => setOpen(false)} />
              <GlassButton
                style={styles.flex}
                title="Confirmar"
                onPress={() => {
                  onChange(draft);
                  setOpen(false);
                }}
              />
            </>
          }
        >
          <DateTimePicker
            value={draft}
            mode="date"
            display="inline"
            maximumDate={maximumDate}
            accentColor={brand.green}
            locale="pt-BR"
            onChange={(_, d) => d && setDraft(d)}
          />
        </GlassModal>
      ) : null}
    </>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: spacing.sm },
  scroll: { maxHeight: 440 },
  // Cada opção é um bloco como os do perfil; a escolhida fica tingida de verde
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: 18,
    gap: spacing.md,
    backgroundColor: colors.pane,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.paneRim,
  },
  optionActive: { backgroundColor: 'rgba(35,167,99,0.18)', borderColor: 'rgba(75,227,143,0.45)' },
  optLabel: { fontFamily: fonts.medium, fontSize: 15 },
  optDesc: { fontFamily: fonts.regular, fontSize: 12 },
});

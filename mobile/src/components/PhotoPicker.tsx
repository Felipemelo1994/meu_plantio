import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AppIcon, type AppIconName } from './AppIcon';
import { GlassButton, GlassLayer, GlassModal, GlassSurface } from './glass';
import { brand, spacing } from '@/theme/tokens';
import { useColors } from '@/theme/ThemeProvider';

/** Foto circular com lápis e o modal "Escolher imagem" (Abrir galeria / Abrir câmera). */
export function PhotoPicker({
  uri,
  onPick,
  size = 140,
  placeholder = 'leaf',
}: {
  uri?: string | null;
  onPick: (localUri: string) => void;
  size?: number;
  placeholder?: AppIconName;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);

  const pick = async (source: 'camera' | 'library') => {
    setOpen(false);
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 };
    if (source === 'camera') {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return;
    }
    const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled && result.assets[0]) onPick(result.assets[0].uri);
  };

  return (
    <View style={styles.center}>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="Escolher imagem">
        <GlassSurface radius={size / 2} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          {uri ? (
            <Image source={{ uri }} style={{ width: size - 8, height: size - 8, borderRadius: (size - 8) / 2 }} />
          ) : (
            <AppIcon name={placeholder} size={size * 0.42} color={brand.green} />
          )}
        </GlassSurface>
        <View style={styles.pencil}>
          <GlassLayer radius={18} tone="accent" />
          <AppIcon name="pencil" size={16} color={colors.onAccent} />
        </View>
      </Pressable>
      <GlassModal
        visible={open}
        onClose={() => setOpen(false)}
        title="Escolher imagem"
        icon="image"
        iconColor={brand.sage}
        presentation="sheet"
      >
        <View style={styles.actions}>
          <GlassButton
            style={styles.flex}
            variant="secondary"
            title="Abrir galeria"
            icon={<AppIcon name="images" size={18} color={brand.green} />}
            onPress={() => pick('library')}
          />
          <GlassButton
            style={styles.flex}
            title="Abrir câmera"
            icon={<AppIcon name="camera" size={18} color={colors.onAccent} />}
            onPress={() => pick('camera')}
          />
        </View>
      </GlassModal>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', paddingVertical: spacing.sm },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', gap: spacing.md },
  pencil: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { AmbientBackground, GlassButton, GlassHeader, GlassSurface, TAB_BAR_SPACE } from '@/components/glass';
import { parsePlantQr } from '@/lib/api';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, radius, spacing, type as t } from '@/theme/tokens';

/** Escanear QR Code (V2.0 "Android Small - 23"): abre a planta correspondente. */
export default function ScanScreen() {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [active, setActive] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const handled = useRef(false);

  // Liga a câmera só com a aba em foco (economiza bateria e libera a câmera para outras telas).
  useFocusEffect(
    useCallback(() => {
      handled.current = false;
      setMessage(null);
      setActive(true);
      return () => setActive(false);
    }, []),
  );

  const onScan = ({ data }: { data: string }) => {
    if (handled.current) return;
    const id = parsePlantQr(data);
    if (!id) {
      setMessage('Este QR Code não é de uma planta do Meu Plantio.');
      return;
    }
    handled.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    router.push({ pathname: '/plant/[id]', params: { id } });
  };

  return (
    <AmbientBackground>
      <GlassHeader title="Escanear QR Code" back={false} />
      <View style={[styles.body, { paddingBottom: TAB_BAR_SPACE }]}>
        <Text style={[t.body, styles.hint, { color: colors.textSecondary }]}>
          Aponte a câmera para o QR Code para visualizar as informações da planta
        </Text>
        <GlassSurface radius={radius.xl} style={styles.frame}>
          {permission?.granted ? (
            active ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={onScan}
              />
            ) : null
          ) : (
            <View style={styles.permission}>
              <Ionicons name="camera-outline" size={44} color={brand.green} />
              <Text style={[t.body, { color: colors.textSecondary, textAlign: 'center' }]}>
                Precisamos da câmera para ler o QR Code.
              </Text>
              <GlassButton title="Permitir câmera" onPress={requestPermission} />
            </View>
          )}
          <View pointerEvents="none" style={styles.reticle} />
        </GlassSurface>
        {message ? <Text style={[t.body, { color: brand.danger, textAlign: 'center' }]}>{message}</Text> : null}
      </View>
    </AmbientBackground>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: spacing.lg, gap: spacing.lg, justifyContent: 'center' },
  hint: { textAlign: 'center', paddingHorizontal: spacing.lg },
  frame: { aspectRatio: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  permission: { padding: spacing.xl, gap: spacing.md, alignItems: 'center' },
  reticle: { position: 'absolute', width: '62%', aspectRatio: 1, borderRadius: 24, borderWidth: 3, borderColor: 'rgba(255,255,255,0.9)' },
});

import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { GlassButton, GlassSurface } from '@/components/glass';
import { HeroArt, SheetScreen } from '@/components/sheet';
import { IconCircle } from '@/components/ui';
import { parsePlantQr } from '@/lib/api';
import { useTheme } from '@/theme/ThemeProvider';
import { brand, fonts, radius, spacing, type as t } from '@/theme/tokens';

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

  const granted = !!permission?.granted;

  return (
    <SheetScreen
      withTabBar
      back={false}
      heroHeight={0.6}
      title="Escanear QR Code"
      hero={
        granted ? (
          active ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={onScan}
            />
          ) : (
            <View style={[StyleSheet.absoluteFill, styles.cameraOff]} />
          )
        ) : (
          <HeroArt icon="camera-outline" />
        )
      }
      heroContent={
        <View style={styles.aim}>
          {granted ? (
            <>
              <View pointerEvents="none" style={styles.reticle}>
                <View style={[styles.corner, styles.tl]} />
                <View style={[styles.corner, styles.tr]} />
                <View style={[styles.corner, styles.bl]} />
                <View style={[styles.corner, styles.br]} />
              </View>
              <View style={styles.pill}>
                <Ionicons name="scan" size={14} color={brand.accentBright} />
                <Text style={styles.pillText}>Procurando QR Code…</Text>
              </View>
            </>
          ) : (
            <View style={styles.pill}>
              <Ionicons name="camera-outline" size={14} color={brand.accentBright} />
              <Text style={styles.pillText}>Câmera desligada</Text>
            </View>
          )}
        </View>
      }
    >
      <GlassSurface radius={radius.xl} style={styles.card}>
        <View style={styles.cardHead}>
          <IconCircle icon="qr-code" color={brand.accentBright} tint="rgba(35,167,99,0.2)" size={46} />
          <View style={styles.flex}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Escanear plaquinha</Text>
            <Text style={[t.caption, { color: colors.textMuted }]}>QR Code da planta</Text>
          </View>
        </View>
        <Text style={[t.body, { color: colors.textSecondary }]}>
          Aponte a câmera para o QR Code da plaquinha para abrir as informações da planta.
        </Text>
        {!granted ? <GlassButton title="Permitir câmera" onPress={requestPermission} /> : null}
      </GlassSurface>
      {message ? <Text style={[t.body, { color: brand.danger, textAlign: 'center' }]}>{message}</Text> : null}
    </SheetScreen>
  );
}

const C = 34;
const styles = StyleSheet.create({
  flex: { flex: 1 },
  cameraOff: { backgroundColor: '#050A07' },
  aim: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  reticle: { width: 220, height: 220 },
  corner: { position: 'absolute', width: C, height: C, borderColor: '#fff' },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 22 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 22 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 22 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 22 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(5,12,8,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(120,230,160,0.25)',
  },
  pillText: { color: '#fff', fontFamily: fonts.medium, fontSize: 12 },
  card: { padding: spacing.lg, gap: spacing.md },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  cardTitle: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 23 },
});

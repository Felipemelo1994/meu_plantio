import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { GlassButton } from '@/components/glass';
import { MapSheet } from '@/components/MapSheet';
import { parsePlantQr } from '@/lib/api';
import { brand, fonts, spacing, type Palette } from '@/theme/tokens';
import { AppIcon, FERTILIZER_ICON, QR_ICON } from '@/components/AppIcon';
import { InfoTile, SectionTitle } from '@/components/profile/ProfileView';
import { useColors, useStyles } from '@/theme/ThemeProvider';

/**
 * Escanear QR Code num painel que cobre a tela: a câmera fica ligada só enquanto o painel está aberto e, ao ler
 * a plaquinha de uma planta, `onFound` abre os detalhes dela.
 */
export function ScanPanel({
  top,
  fullTop,
  onClose,
  onFound,
}: {
  top: number;
  fullTop: number;
  onClose: () => void;
  onFound: (plantId: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState<string | null>(null);
  const handled = useRef(false);
  const granted = !!permission?.granted;

  const onScan = ({ data }: { data: string }) => {
    if (handled.current) return;
    const id = parsePlantQr(data);
    if (!id) {
      setMessage('Este QR Code não é de uma planta do Meu Plantio.');
      return;
    }
    handled.current = true;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onFound(id);
  };

  return (
    <MapSheet title="Escanear QR Code" top={top} fullTop={fullTop} onClose={onClose} initialExpanded>
      <View style={styles.camera}>
        {granted ? (
          <>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={onScan}
            />
            <View pointerEvents="none" style={styles.reticle}>
              <View style={[styles.corner, styles.tl]} />
              <View style={[styles.corner, styles.tr]} />
              <View style={[styles.corner, styles.bl]} />
              <View style={[styles.corner, styles.br]} />
            </View>
            <View style={styles.pill}>
              <AppIcon name="scan" size={14} color={colors.accentInk} />
              <Text style={styles.pillText}>Procurando QR Code…</Text>
            </View>
          </>
        ) : (
          <View style={styles.off}>
            <AppIcon name="camera-outline" size={44} color={colors.ink(0.5)} />
            <Text style={styles.pillText}>Câmera desligada</Text>
          </View>
        )}
      </View>
      {/* Título e linha de apoio, como no perfil */}
      <View style={styles.identity}>
        <Text style={styles.title}>Escanear plaquinha</Text>
        <View style={styles.metaItem}>
          <AppIcon name={QR_ICON} size={15} color={colors.accentInk} />
          <Text style={styles.metaText}>QR Code da planta</Text>
        </View>
        <Text style={styles.about}>Aponte a câmera para o QR Code da plaquinha para abrir as informações da planta.</Text>
      </View>

      {!granted ? <GlassButton title="Permitir câmera" onPress={requestPermission} /> : null}
      {message ? <InfoTile icon="alert-circle" color={brand.danger} label="QR Code não reconhecido" value={message} /> : null}

      <View style={styles.list}>
        <SectionTitle>Como funciona</SectionTitle>
        <InfoTile icon="scan" color={colors.accentInk} label="1. Aponte" value="Enquadre o QR Code da plaquinha na mira" />
        <InfoTile icon="leaf" color={brand.sage} label="2. Abra" value="Os detalhes da planta abrem na hora" />
        <InfoTile icon={FERTILIZER_ICON} color={brand.warning} label="3. Adube" value="Registre a adubação pelos detalhes" />
      </View>
    </MapSheet>
  );
}

const C = 34;
const makeStyles = (colors: Palette) => StyleSheet.create({
  camera: {
    aspectRatio: 1,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#020503',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.ink(0.1),
  },
  off: { alignItems: 'center', gap: spacing.sm },
  reticle: { width: 200, height: 200 },
  corner: { position: 'absolute', width: C, height: C, borderColor: '#FFFFFF' },
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 22 },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 22 },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 22 },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 22 },
  pill: {
    position: 'absolute',
    bottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.veil(0.75),
    borderWidth: 1,
    borderColor: 'rgba(120,230,160,0.25)',
  },
  pillText: { color: colors.text, fontFamily: fonts.medium, fontSize: 12 },
  identity: { alignItems: 'center', gap: spacing.sm },
  title: { color: colors.text, fontFamily: fonts.semibold, fontSize: 26, lineHeight: 34, textAlign: 'center' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { color: colors.ink(0.85), fontFamily: fonts.medium, fontSize: 13 },
  about: { color: colors.ink(0.6), fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  list: { gap: spacing.sm },
});

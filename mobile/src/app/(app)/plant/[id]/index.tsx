import { useLocalSearchParams } from 'expo-router';
import { PanelRoute } from '@/components/panels/PanelRoute';

/** Link direto para uma planta (ex.: QR Code lido pela câmera do celular): abre os detalhes no painel do Início. */
export default function PlantLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PanelRoute panel={{ kind: 'detail', id }} />;
}

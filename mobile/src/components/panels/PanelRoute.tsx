import { useEffect } from 'react';
import { Redirect } from 'expo-router';
import { openPanel, type Panel } from '@/lib/homeEvents';

/** Rota que só abre um painel no Início (ex.: aba Usuários, link direto para uma planta) e leva até ele. */
export function PanelRoute({ panel }: { panel: Panel }) {
  const key = JSON.stringify(panel);
  useEffect(() => {
    openPanel(JSON.parse(key) as Panel);
  }, [key]);
  return <Redirect href="/" />;
}

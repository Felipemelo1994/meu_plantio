import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useDataVersion } from './dataVersion';
import { syncNow } from './sync';

/** "Puxar para atualizar" espera a sincronização até este tempo; depois a tela se atualiza sozinha quando ela terminar. */
const SYNC_WAIT_MS = 4000;

/** Carrega dados e recarrega sempre que a tela volta ao foco (ex.: depois de editar). */
export function useFocusQuery<T>(fn: () => Promise<T>, key = '') {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
      // Puxar para atualizar também envia e busca as novidades do servidor
      await Promise.race([syncNow().catch(() => {}), new Promise((r) => setTimeout(r, SYNC_WAIT_MS))]);
    }
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao carregar');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // `key` muda quando os parâmetros mudam (ex.: texto da busca) e força um novo carregamento.
  useFocusEffect(
    useCallback(() => {
      void load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, key]),
  );

  // Chegaram dados do servidor (sincronização): recarrega sem mostrar o carregamento de novo
  const version = useDataVersion();
  const seen = useRef(version);
  useEffect(() => {
    if (version === seen.current) return;
    seen.current = version;
    void load();
  }, [version, load]);

  return { data, setData, error, loading, refreshing, reload: () => load(true) };
}

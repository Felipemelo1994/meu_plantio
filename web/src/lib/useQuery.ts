import { useCallback, useEffect, useRef, useState } from 'react';

interface Stored<T> {
  key: string;
  resource: string;
  value: T;
}

/**
 * Última resposta de cada consulta, em memória. Trocar de aba (Mapa ↔ Estatísticas) ou voltar
 * para um núcleo mostra os dados na hora e recarrega por trás. Limpo ao sair da conta.
 */
const cache = new Map<string, unknown>();

export function clearQueryCache() {
  cache.clear();
}

/**
 * Busca dados e mantém o último resultado enquanto recarrega.
 *
 * - `resource` identifica O QUE é exibido (ex.: o núcleo). Mudou → os dados antigos somem
 *   (a não ser que o novo recurso já esteja no cache).
 * - `params` são filtros do mesmo recurso (ex.: período). Mudou → os dados antigos ficam na
 *   tela, esmaecidos, até a resposta nova chegar (sem esqueleto piscando).
 */
export function useQuery<T>(fn: () => Promise<T>, resource: string, params = '') {
  const key = `${resource}|${params}`;
  const [stored, setStored] = useState<Stored<T> | null>(null);
  const [error, setError] = useState<{ resource: string; message: string } | null>(null);
  const [fetching, setFetching] = useState(true);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);

  useEffect(() => {
    fnRef.current = fn;
  });

  useEffect(() => {
    let cancelled = false;
    setFetching(true);
    fnRef
      .current()
      .then((value) => {
        if (cancelled) return;
        cache.set(key, value);
        setStored({ key, resource, value });
        setError(null);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError({ resource, message: e instanceof Error ? e.message : 'Erro ao carregar' });
      })
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key, resource, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  let data: T | null = null;
  if (stored?.key === key) data = stored.value;
  else if (cache.has(key)) data = cache.get(key) as T;
  else if (stored?.resource === resource) data = stored.value;
  const errorMessage = error?.resource === resource ? error.message : null;

  return { data, error: errorMessage, loading: data === null && errorMessage === null, fetching, reload };
}

/** Largura de um elemento, atualizada quando ele muda de tamanho (gráficos responsivos). */
export function useElementWidth<E extends HTMLElement>() {
  const ref = useRef<E | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

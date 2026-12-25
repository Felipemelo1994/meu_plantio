import { createContext, useCallback, useContext, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, type View } from 'react-native';
import { BlurTargetView } from 'expo-blur';

/** Ref de um alvo de desfoque (o tipo que `BlurView.blurTarget` espera). */
export type BlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

/**
 * No Android, o desfoque real do `BlurView` precisa de um `BlurTargetView` com o conteúdo a desfocar, e o
 * `BlurView` não pode estar dentro dele. Por isso cada tela das abas fica dentro de um alvo (via `screenLayout`)
 * e a barra, que é irmã das telas, desfoca o alvo da aba ativa. No iOS o `BlurTargetView` é uma `View` comum.
 *
 * O `BlurView` só lê o alvo ao montar (ou quando recebe outro objeto de ref). Como a tela pode montar depois da
 * barra, cada alvo avisa quando fica pronto (`version`), e a barra usa isso para remontar o desfoque.
 */
interface TabBlurContextValue {
  get: (routeKey: string) => BlurTargetRef;
  version: number;
  bump: () => void;
}

const TabBlurContext = createContext<TabBlurContextValue | null>(null);

export function TabBlurProvider({ children }: { children: ReactNode }) {
  const [get] = useState(() => {
    const refs = new Map<string, BlurTargetRef>();
    return (key: string): BlurTargetRef => {
      let ref = refs.get(key);
      if (!ref) {
        ref = { current: null };
        refs.set(key, ref);
      }
      return ref;
    };
  });
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const value = useMemo(() => ({ get, version, bump }), [get, version, bump]);
  return <TabBlurContext.Provider value={value}>{children}</TabBlurContext.Provider>;
}

/** Envolve uma tela das abas: ela vira a fonte do desfoque da barra quando estiver ativa. */
export function TabBlurTarget({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const ctx = useContext(TabBlurContext);
  const get = ctx?.get;
  const bump = ctx?.bump;
  const setRef = useCallback(
    (node: ComponentRef<typeof View> | null) => {
      if (!get || !bump) return;
      const ref = get(routeKey);
      if (ref.current !== node) {
        ref.current = node;
        bump();
      }
    },
    [get, bump, routeKey],
  );
  if (!ctx) return children;
  return (
    <BlurTargetView ref={setRef} style={styles.fill}>
      {children}
    </BlurTargetView>
  );
}

/** Alvo de desfoque da aba e uma chave que muda quando algum alvo fica pronto (para remontar o `BlurView`). */
export function useTabBlurTarget(routeKey: string | undefined) {
  const ctx = useContext(TabBlurContext);
  if (!ctx || !routeKey) return { target: undefined, key: undefined };
  return { target: ctx.get(routeKey), key: `${routeKey}:${ctx.version}` };
}

/* ---------- Alvo da raiz: o app inteiro, para o vidro dos modais desfocar a tela por trás ---------- */

const RootBlurContext = createContext<{ target: BlurTargetRef; key: string } | null>(null);

/** Envolve todas as telas; os modais (que ficam fora dele, numa janela própria) desfocam esse conteúdo. */
export function RootBlurTarget({ children }: { children: ReactNode }) {
  const targetRef = useRef<ComponentRef<typeof View> | null>(null);
  const [version, setVersion] = useState(0);
  const setRef = useCallback((node: ComponentRef<typeof View> | null) => {
    if (targetRef.current !== node) {
      targetRef.current = node;
      setVersion((v) => v + 1);
    }
  }, []);
  const value = useMemo(() => ({ target: targetRef, key: `root:${version}` }), [version]);
  return (
    <RootBlurContext.Provider value={value}>
      <BlurTargetView ref={setRef} style={styles.fill}>
        {children}
      </BlurTargetView>
    </RootBlurContext.Provider>
  );
}

/** Alvo de desfoque da raiz (ou `undefined` fora dele). */
export function useRootBlurTarget() {
  return useContext(RootBlurContext) ?? undefined;
}

/* ---------- Alvo do fundo: só o gradiente, para o vidro dos botões desfocar o que está atrás deles ---------- */

export type BlurTargetValue = { target: BlurTargetRef; key: string };

const BackgroundBlurContext = createContext<BlurTargetValue | null>(null);

/**
 * Desenha o fundo (`background`) dentro de um alvo de desfoque e expõe esse alvo para os botões de vidro.
 * O conteúdo (`children`) fica fora do alvo: um `BlurView` não pode desfocar o alvo em que está.
 * Com `interactive`, o fundo recebe toques (ex.: um mapa em tela cheia, com os botões de vidro por cima).
 */
export function BackgroundBlurTarget({
  background,
  interactive = false,
  children,
}: {
  background: ReactNode;
  interactive?: boolean;
  children: ReactNode;
}) {
  const targetRef = useRef<ComponentRef<typeof View> | null>(null);
  const [version, setVersion] = useState(0);
  const setRef = useCallback((node: ComponentRef<typeof View> | null) => {
    if (targetRef.current !== node) {
      targetRef.current = node;
      setVersion((v) => v + 1);
    }
  }, []);
  const value = useMemo(() => ({ target: targetRef, key: `bg:${version}` }), [version]);
  return (
    <BackgroundBlurContext.Provider value={value}>
      <BlurTargetView ref={setRef} pointerEvents={interactive ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
        {background}
      </BlurTargetView>
      {children}
    </BackgroundBlurContext.Provider>
  );
}

/** Desliga o alvo do fundo para o que está dentro (ex.: botões de um modal, que ficam sobre o vidro do modal). */
export function NoBackgroundBlur({ children }: { children: ReactNode }) {
  return <BackgroundBlurContext.Provider value={null}>{children}</BackgroundBlurContext.Provider>;
}

/** Alvo do fundo (ou `undefined` fora dele). */
export function useBackgroundBlurTarget() {
  return useContext(BackgroundBlurContext) ?? undefined;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Storage from 'expo-sqlite/kv-store';
import { canReveal, cancelFreeze, freezeScreen, revealScreen } from '../../modules/screen-capture';
import { palette, type ColorScheme, type Palette } from './tokens';

const STORAGE_KEY = 'meuplantio.theme';

/** Ponto da tela (em dp, relativo à janela) de onde a troca de tema se espalha. */
export interface ThemeOrigin {
  x: number;
  y: number;
}

interface ThemeValue {
  scheme: ColorScheme;
  colors: Palette;
  /** Troca o tema. Com `origin`, o tema novo se espalha num círculo a partir desse ponto (como no painel web). */
  setScheme: (next: ColorScheme, origin?: ThemeOrigin) => void;
  /**
   * O tema que aparece na tela. Na troca animada, continua o antigo até a foto da tela antiga sair (a barra de
   * status, que fica por cima da foto, usa este para os ícones não sumirem durante a animação).
   */
  shownScheme: ColorScheme;
}

function loadScheme(): ColorScheme {
  try {
    return Storage.getItemSync(STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

const ThemeContext = createContext<ThemeValue>({
  scheme: 'dark',
  colors: palette.dark,
  setScheme: () => {},
  shownScheme: 'dark',
});

/** Se o React não confirmar a troca nesse tempo, a animação segue mesmo assim (a foto não pode ficar presa). */
const COMMIT_TIMEOUT_MS = 1200;

/**
 * Tema do app (escuro por padrão), guardado no aparelho. A troca anima como no painel web, toda no nativo: a tela
 * antiga é fotografada e fica por cima, o tema muda por baixo e, quando a tela nova termina de desenhar, um furo de
 * borda esfumada cresce na foto a partir do toque, revelando o tema novo. Sem o módulo nativo (iOS, ou app de
 * desenvolvimento sem ele), troca na hora.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [scheme, setSchemeState] = useState<ColorScheme>(loadScheme);
  const [shownScheme, setShownScheme] = useState(scheme);
  const current = useRef(scheme);
  const busy = useRef(false);
  // Avisado quando o tema novo foi aplicado (depois do commit do React)
  const committed = useRef<(() => void) | null>(null);

  const apply = useCallback((next: ColorScheme) => {
    current.current = next;
    setSchemeState(next);
    try {
      Storage.setItemSync(STORAGE_KEY, next);
    } catch {
      /* sem armazenamento: vale até fechar o app */
    }
  }, []);

  useEffect(() => {
    const done = committed.current;
    committed.current = null;
    done?.();
  }, [scheme]);

  const setScheme = useCallback(
    (next: ColorScheme, origin?: ThemeOrigin) => {
      if (busy.current || next === current.current) return;
      if (!origin || !canReveal) {
        apply(next);
        setShownScheme(next);
        return;
      }
      busy.current = true;
      freezeScreen()
        .then(
          () =>
            // Troca o tema por baixo da foto e espera o React confirmar
            new Promise<void>((resolve) => {
              const timer = setTimeout(resolve, COMMIT_TIMEOUT_MS);
              committed.current = () => {
                clearTimeout(timer);
                resolve();
              };
              apply(next);
            }),
          () => {
            // Sem captura: troca na hora, sem animação
            apply(next);
            return Promise.reject(new Error('sem captura'));
          },
        )
        // O nativo espera a tela nova terminar de desenhar antes de abrir o círculo
        .then(() => revealScreen(origin.x, origin.y))
        .catch(() => {
          cancelFreeze();
          if (current.current !== next) apply(next);
        })
        .finally(() => {
          committed.current = null;
          busy.current = false;
          setShownScheme(current.current);
        });
    },
    [apply],
  );

  const value = useMemo(
    () => ({ scheme, colors: palette[scheme], setScheme, shownScheme }),
    [scheme, setScheme, shownScheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

/** Só as cores do tema atual. */
export function useColors() {
  return useContext(ThemeContext).colors;
}

const styleCache = new WeakMap<object, Partial<Record<ColorScheme, unknown>>>();

/**
 * Estilos que dependem do tema: `makeStyles` recebe as cores e roda uma vez por tema (fica em cache).
 * O componente que usa o hook redesenha quando o tema muda.
 */
export function useStyles<T>(makeStyles: (colors: Palette) => T): T {
  const { scheme, colors } = useContext(ThemeContext);
  let entry = styleCache.get(makeStyles);
  if (!entry) styleCache.set(makeStyles, (entry = {}));
  if (!(scheme in entry)) entry[scheme] = makeStyles(colors);
  return entry[scheme] as T;
}

/** Força um tema num trecho do app (as telas de entrada são sempre escuras, com a arte do logo). */
export function ForceScheme({ scheme, children }: { scheme: ColorScheme; children: ReactNode }) {
  const ctx = useContext(ThemeContext);
  const value = useMemo(() => ({ ...ctx, scheme, colors: palette[scheme] }), [ctx, scheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

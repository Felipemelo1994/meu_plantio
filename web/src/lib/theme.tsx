import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

export type ThemeMode = 'dark' | 'light';
const STORAGE_KEY = 'meuplantio.web.theme';

/** Ponto da tela (em px, relativo à janela) de onde a troca de tema se espalha. */
export interface ThemeOrigin {
  x: number;
  y: number;
}

interface ThemeValue {
  mode: ThemeMode;
  toggle: (origin?: ThemeOrigin) => void;
}

/** Centro de um elemento na janela: origem da troca de tema quando ela parte de um botão. */
export function centerOf(el: Element): ThemeOrigin {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

const ThemeContext = createContext<ThemeValue | null>(null);

/** Duração e curva da revelação do tema novo: começa devagar, acelera e pousa suave. */
const REVEAL_MS = 820;
const REVEAL_EASING = 'cubic-bezier(0.55, 0, 0.2, 1)';
/**
 * O círculo do tema novo tem borda esfumada: a máscara é sólida até 80% do raio e some até a borda.
 * Como a borda é proporcional, ela começa fina perto do botão e vai ficando larga ao se espalhar.
 */
const SOLID_FRACTION = 0.8;

function applyTheme(mode: ThemeMode) {
  document.documentElement.dataset.theme = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#050807' : '#F2F4F1');
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignora */
  }
}

/**
 * Troca o tema com uma View Transition: a tela antiga fica parada e o tema novo cresce num círculo
 * de borda suave a partir do botão até cobrir a janela. A captura nova é ao vivo, então o mapa
 * redesenha no estilo novo durante a animação. Estilos em global.css (html.theme-switching).
 */
function revealTheme(commit: () => void, origin: ThemeOrigin | undefined) {
  const root = document.documentElement;
  const w = window.innerWidth;
  const h = window.innerHeight;
  const x = origin?.x ?? w - 48;
  const y = origin?.y ?? 40;
  // Raio até o canto mais distante, compensando a parte esfumada da borda.
  const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
  const size = (reach / SOLID_FRACTION) * 2;

  root.classList.add('theme-switching');
  const transition = document.startViewTransition(commit);
  transition.ready
    .then(() => {
      root.animate(
        [
          { maskSize: '0px 0px', maskPosition: `${x}px ${y}px` },
          { maskSize: `${size}px ${size}px`, maskPosition: `${x - size / 2}px ${y - size / 2}px` },
        ],
        { duration: REVEAL_MS, easing: REVEAL_EASING, fill: 'both', pseudoElement: '::view-transition-new(root)' },
      );
      // A tela antiga escurece de leve enquanto o tema novo avança por cima (sem escala: o texto das
      // duas capturas ficaria desalinhado dentro da borda esfumada).
      root.animate(
        [
          { filter: 'brightness(1)' },
          { filter: 'brightness(0.9)' },
        ],
        { duration: REVEAL_MS, easing: REVEAL_EASING, fill: 'both', pseudoElement: '::view-transition-old(root)' },
      );
    })
    .catch(() => {
      /* transição pulada (outra começou por cima): o tema já foi aplicado */
    });
  const done = () => root.classList.remove('theme-switching');
  transition.finished.then(done, done);
}

/** Tema escuro por padrão (como o app); a escolha fica salva neste navegador. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(() =>
    document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
  );
  const modeRef = useRef(mode);

  const toggle = useCallback((origin?: ThemeOrigin) => {
    const next: ThemeMode = modeRef.current === 'dark' ? 'light' : 'dark';
    modeRef.current = next;
    const commit = () => {
      applyTheme(next);
      flushSync(() => setMode(next));
    };
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof document.startViewTransition !== 'function' || reduceMotion) {
      commit();
      return;
    }
    revealTheme(commit, origin);
  }, []);

  const value = useMemo(() => ({ mode, toggle }), [mode, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme precisa estar dentro de <ThemeProvider>');
  return ctx;
}

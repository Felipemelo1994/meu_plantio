import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';

/** Acima disso a margem de baixo é o teclado, não a barra de navegação do sistema (que fica em até ~60). */
const KEYBOARD_THRESHOLD = 120;

/**
 * Margem de baixo da tela sem contar o teclado. No Android de ponta a ponta, com o teclado aberto, a margem de
 * baixo passa a ser a altura do teclado: o que se posiciona pela base (barra de abas, folha do Início) pularia
 * para cima dele. Aqui ela continua sendo só a da barra de navegação.
 */
/** Folga entre o campo em foco e o teclado: a caixa do campo inteira fica à vista, não só o cursor. */
export const KEYBOARD_OFFSET = 32;

export function useBottomInset() {
  const { bottom } = useSafeAreaInsets();
  if (bottom <= KEYBOARD_THRESHOLD) return bottom;
  const initial = initialWindowMetrics?.insets.bottom ?? 0;
  return initial <= KEYBOARD_THRESHOLD ? initial : 0;
}

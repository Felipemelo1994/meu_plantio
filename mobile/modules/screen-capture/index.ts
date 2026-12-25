import { requireOptionalNativeModule } from 'expo-modules-core';

interface ScreenCaptureModule {
  freezeAsync(): Promise<void>;
  revealAsync(x: number, y: number): Promise<void>;
  cancel(): void;
}

/** Módulo nativo local (só Android). Ausente (iOS, web ou app de desenvolvimento antigo): `null`. */
const native = requireOptionalNativeModule<ScreenCaptureModule>('ScreenCapture');

/** Se a troca animada de tema existe neste aparelho. */
export const canReveal = !!native?.freezeAsync;

/** Fotografa a tela e deixa a foto por cima de tudo (responde quando ela já está desenhada). */
export async function freezeScreen(): Promise<void> {
  if (!native) throw new Error('ScreenCapture indisponível');
  return native.freezeAsync();
}

/**
 * Espera a tela por baixo da foto terminar de desenhar e abre na foto um círculo de borda esfumada a partir de
 * (x, y), em dp. Responde quando a foto já saiu.
 */
export async function revealScreen(x: number, y: number): Promise<void> {
  if (!native) return;
  return native.revealAsync(x, y);
}

/** Tira a foto da frente na hora (falha no meio da troca). */
export function cancelFreeze() {
  native?.cancel();
}

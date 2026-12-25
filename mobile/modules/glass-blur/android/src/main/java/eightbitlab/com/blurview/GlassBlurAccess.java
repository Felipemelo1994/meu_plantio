package eightbitlab.com.blurview;

import android.graphics.RenderNode;
import android.view.View;

/**
 * Acesso ao conteúdo que o alvo do desfoque (o BlurTarget do expo-blur) já grava a cada quadro. Fica neste pacote
 * porque o campo é visível só dentro dele.
 */
public final class GlassBlurAccess {
  private GlassBlurAccess() {}

  /** O RenderNode com o conteúdo do alvo, ou null se `view` não for um alvo ou não houver aceleração de hardware. */
  public static RenderNode contentNode(View view) {
    if (!(view instanceof BlurTarget) || !BlurTarget.canUseHardwareRendering) return null;
    return ((BlurTarget) view).renderNode;
  }
}

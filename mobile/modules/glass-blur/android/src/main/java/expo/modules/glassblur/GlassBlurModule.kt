package expo.modules.glassblur

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class GlassBlurModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GlassBlur")

    View(GlassBlurView::class) {
      /** Tag do `BlurTargetView` do expo-blur cujo conteúdo é desfocado. */
      Prop("targetId") { view: GlassBlurView, id: Int? -> view.setTargetId(id) }
      /** Raio do desfoque, em dp. */
      Prop("radius") { view: GlassBlurView, radius: Float -> view.setRadius(radius) }
      /** Saturação das cores desfocadas (1 = igual; acima de 1 = mais vivas, como o vidro do iOS). */
      Prop("saturation") { view: GlassBlurView, saturation: Float? -> view.setSaturation(saturation ?: 1f) }
      /** Cor por cima do desfoque (ARGB, já processada no JS). */
      Prop("overlayColor") { view: GlassBlurView, color: Int? -> view.setOverlayColor(color ?: 0) }
      /** Cor no lugar do desfoque quando ele não existe (sem alvo, Android < 12). */
      Prop("fallbackColor") { view: GlassBlurView, color: Int? -> view.setFallbackColor(color ?: 0) }
    }
  }
}

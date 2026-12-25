package expo.modules.glassblur

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.Shader
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import androidx.annotation.RequiresApi
import eightbitlab.com.blurview.GlassBlurAccess
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import java.util.WeakHashMap
import kotlin.math.ceil
import kotlin.math.max

/**
 * Vidro desfocado barato. O BlurView do Dimezis desfoca o alvo INTEIRO (a tela toda, em resolução cheia) para cada
 * elemento e depois recorta o pedaço dele: com vários botões e painéis de vidro, eram vários desfoques de tela
 * inteira por quadro.
 *
 * Aqui o desfoque de cada alvo é feito UMA vez por quadro, numa imagem reduzida (até 4×, sem serrilhar o mapa em
 * movimento), e compartilhado: cada elemento de vidro só desenha o seu pedaço dela, ampliado. Num desfoque forte a
 * ampliação não aparece. O conteúdo vem do RenderNode que o alvo do expo-blur já grava a cada quadro: quando o mapa
 * se mexe, a imagem desfocada se refaz sozinha, sem redesenhar as views.
 */
@SuppressLint("ViewConstructor")
class GlassBlurView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var targetId: Int? = null
  private var targetView: View? = null
  private var radiusDp = 40f
  private var saturation = 1f
  private var overlayColor = 0
  private var fallbackColor = 0

  private val selfLocation = IntArray(2)
  private val targetLocation = IntArray(2)
  private var lastDx = Int.MIN_VALUE
  private var lastDy = Int.MIN_VALUE
  private var lastTargetW = -1
  private var lastTargetH = -1

  /** O alvo do último desenho com desfoque (se ele for trocado por outro, o recorte gravado não vale mais). */
  private var drawnTarget: View? = null

  /**
   * Antes de cada quadro: se a view andou em relação ao alvo (folha subindo, rolagem) ou se o alvo foi trocado
   * (tela recriada), redesenha o recorte.
   */
  private val preDraw = ViewTreeObserver.OnPreDrawListener {
    val target = resolveTarget()
    // Alvo sem tamanho (ex.: aba escondida) não tem o que desfocar: pedir desenho a cada quadro só gastaria quadros
    if (target != null && width > 0 && height > 0 && target.width > 0 && target.height > 0) {
      getLocationOnScreen(selfLocation)
      target.getLocationOnScreen(targetLocation)
      val dx = selfLocation[0] - targetLocation[0]
      val dy = selfLocation[1] - targetLocation[1]
      val moved = dx != lastDx || dy != lastDy || target.width != lastTargetW || target.height != lastTargetH
      if (moved || target !== drawnTarget) invalidate()
    }
    true
  }

  private fun radiusPx() = radiusDp * resources.displayMetrics.density

  init {
    setWillNotDraw(false)
  }

  fun setTargetId(id: Int?) {
    if (id == targetId) return
    targetId = id
    targetView = null
    invalidate()
  }

  fun setRadius(radius: Float) {
    radiusDp = radius
    invalidate()
  }

  fun setSaturation(value: Float) {
    saturation = value
    invalidate()
  }

  fun setOverlayColor(color: Int) {
    overlayColor = color
    invalidate()
  }

  fun setFallbackColor(color: Int) {
    fallbackColor = color
    invalidate()
  }

  /**
   * O alvo de verdade: o `BlurTargetView` do expo-blur repassa os filhos a um BlurTarget interno, que é o pai deles
   * (e é quem grava o conteúdo).
   */
  private fun resolveTarget(): View? {
    targetView?.let { if (it.isAttachedToWindow) return it }
    val id = targetId ?: return null
    val host = runCatching { appContext.findView<View>(id) }.getOrNull() ?: return null
    val inner = if (GlassBlurAccess.contentNode(host) != null) {
      host
    } else {
      ((host as? ViewGroup)?.takeIf { it.childCount > 0 }?.getChildAt(0)?.parent as? View)
    }
    targetView = inner?.takeIf { GlassBlurAccess.contentNode(it) != null }
    return targetView
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    viewTreeObserver.addOnPreDrawListener(preDraw)
  }

  override fun onDetachedFromWindow() {
    viewTreeObserver.removeOnPreDrawListener(preDraw)
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    val w = width
    val h = height
    if (w == 0 || h == 0) return
    canvas.save()
    canvas.clipRect(0, 0, w, h)
    val blurred = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && canvas.isHardwareAccelerated && drawBlur(canvas)
    if (!blurred) {
      // Sem desfoque neste desenho: o próximo, com o alvo de volta, tem que acontecer mesmo na mesma posição
      drawnTarget = null
      lastDx = Int.MIN_VALUE
      if (fallbackColor != 0) canvas.drawColor(fallbackColor)
    } else if (overlayColor != 0) {
      canvas.drawColor(overlayColor)
    }
    canvas.restore()
  }

  @RequiresApi(Build.VERSION_CODES.S)
  private fun drawBlur(canvas: Canvas): Boolean {
    val target = resolveTarget() ?: return false
    val content = GlassBlurAccess.contentNode(target) ?: return false
    val tw = target.width
    val th = target.height
    if (tw == 0 || th == 0) return false
    val radius = radiusPx()
    if (radius < 0.5f) return false

    getLocationOnScreen(selfLocation)
    target.getLocationOnScreen(targetLocation)
    val dx = selfLocation[0] - targetLocation[0]
    val dy = selfLocation[1] - targetLocation[1]
    lastDx = dx
    lastDy = dy
    lastTargetW = tw
    lastTargetH = th
    drawnTarget = target

    // Uma imagem desfocada por alvo, por janela (um modal é outra janela), por raio e por saturação
    val shared = SharedBlur.of(target, rootView, content, radius, saturation)
    shared.update(tw, th)

    canvas.save()
    canvas.translate(-dx.toFloat(), -dy.toFloat())
    canvas.scale(shared.upX, shared.upY)
    canvas.drawRenderNode(shared.node)
    canvas.restore()
    return true
  }
}

/** O alvo desfocado em resolução reduzida, desenhado (por referência) por todos os vidros que o usam. */
@RequiresApi(Build.VERSION_CODES.S)
private class SharedBlur(private val content: RenderNode, private val radius: Float, saturation: Float) {
  /** O alvo reduzido, com o desfoque. */
  private val blurred = RenderNode("GlassBlurFilter")

  /**
   * Camada de composição (do mesmo tamanho pequeno) onde o desfoque é "assado": o filtro de um RenderNode roda sob
   * a transformação de quem o desenha, então desenhar `blurred` ampliado desfocaria em resolução cheia (com o raio
   * ampliado junto) e de novo em cada vidro. Dentro desta camada ele roda 1:1, uma vez por quadro, e os vidros só
   * ampliam a imagem já pronta.
   */
  val node = RenderNode("GlassBlurShared")

  /** Ampliação de volta ao tamanho do alvo. */
  var upX = 1f
    private set
  var upY = 1f
    private set
  private var targetW = -1
  private var targetH = -1

  init {
    // Reduzida no máximo 4× (ver `MAX_DOWNSCALE`); o resto da redução o próprio desfoque do Skia faz, filtrando
    val small = radius / downscaleFor(radius)
    val blur = RenderEffect.createBlurEffect(small, small, Shader.TileMode.CLAMP)
    // Cores mais vivas depois do desfoque (o "vibrancy" do vidro do iOS), na mesma imagem pequena: custa quase nada
    val effect = if (saturation == 1f) {
      blur
    } else {
      val matrix = ColorMatrix().apply { setSaturation(saturation) }
      RenderEffect.createChainEffect(RenderEffect.createColorFilterEffect(ColorMatrixColorFilter(matrix)), blur)
    }
    blurred.setRenderEffect(effect)
    node.setUseCompositingLayer(true, null)
  }

  /**
   * Regrava quando o alvo muda de tamanho (o conteúdo dele entra por referência e se atualiza sozinho) ou quando a
   * gravação se perdeu: um RenderNode que nenhuma view desenha mais (ex.: todos os botões de vidro saíram da tela
   * ao abrir um painel) tem o conteúdo descartado pelo Android. Sem regravar, os vidros que voltassem desenhariam
   * um nó vazio, sem desfoque, até o alvo mudar de tamanho. O Android faz a mesma checagem com as views.
   */
  fun update(tw: Int, th: Int) {
    if (tw == targetW && th == targetH && blurred.hasDisplayList() && node.hasDisplayList()) return
    targetW = tw
    targetH = th
    val down = downscaleFor(radius)
    val nw = max(1, ceil(tw / down).toInt())
    val nh = max(1, ceil(th / down).toInt())
    // Escala exata em cada eixo: a imagem pequena cobre o alvo inteiro, sem sobra transparente na borda
    val sx = nw.toFloat() / tw
    val sy = nh.toFloat() / th
    upX = 1f / sx
    upY = 1f / sy
    blurred.setPosition(0, 0, nw, nh)
    val recording = blurred.beginRecording()
    recording.scale(sx, sy)
    recording.drawRenderNode(content)
    blurred.endRecording()

    node.setPosition(0, 0, nw, nh)
    val layer = node.beginRecording()
    layer.drawRenderNode(blurred)
    node.endRecording()
  }

  companion object {
    private const val SMALL_RADIUS = 6f

    /**
     * Quanto o alvo pode ser reduzido ao ser gravado na imagem pequena. A redução é feita de uma vez, sem filtro:
     * cada pixel pequeno pega só uma amostra do bloco que representa. Com 32× (bloco de 32×32), rótulos, linhas e
     * manchas claras do mapa entravam e saíam das amostras a cada quadro do arrasto, e o vidro da barra piscava.
     * Com 4×, a amostra cobre boa parte do bloco; o resto da redução fica com o desfoque do Skia, que reduz em
     * passos de 2× filtrando (sem serrilhar) antes de desfocar, e o custo continua pequeno.
     */
    private const val MAX_DOWNSCALE = 4f

    /**
     * Por alvo, por janela (um modal é outra janela) e por raio/saturação. As chaves são fracas: o alvo de uma tela
     * desmontada e a janela de um modal fechado saem sozinhos, sem apagar as entradas que ainda estão em uso.
     */
    private val cache = WeakHashMap<View, WeakHashMap<View, HashMap<String, SharedBlur>>>()

    fun downscaleFor(radius: Float) = (radius / SMALL_RADIUS).coerceIn(1f, MAX_DOWNSCALE)

    fun of(target: View, window: View, content: RenderNode, radius: Float, saturation: Float): SharedBlur {
      val byKey = cache.getOrPut(target) { WeakHashMap() }.getOrPut(window) { HashMap() }
      val key = "${Math.round(radius * 10)}:${Math.round(saturation * 100)}"
      val existing = byKey[key]
      if (existing != null && existing.content === content) return existing
      return SharedBlur(content, radius, saturation).also { byKey[key] = it }
    }
  }
}

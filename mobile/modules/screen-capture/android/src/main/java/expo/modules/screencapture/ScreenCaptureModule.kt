package expo.modules.screencapture

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.ValueAnimator
import android.app.Activity
import android.graphics.Bitmap
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Choreographer
import android.view.PixelCopy
import android.view.ViewGroup
import android.view.animation.PathInterpolator
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.hypot
import kotlin.math.max

/**
 * Troca de tema animada, toda no nativo (só Android):
 * 1. `freezeAsync`: fotografa a janela (PixelCopy, que inclui o mapa) e põe a foto por cima de tudo.
 * 2. O JS troca o tema por baixo da foto.
 * 3. `revealAsync`: espera o tema novo terminar de desenhar (quadros voltando ao ritmo normal) e abre na foto um
 *    furo de borda esfumada que cresce a partir do toque. O furo é desenhado na GPU, quadro a quadro, sem passar
 *    pelo JS, então a animação não trava mesmo se o JS estiver ocupado.
 */
class ScreenCaptureModule : Module() {
  private companion object {
    /** Mesma duração e curva da troca de tema do painel web. */
    const val REVEAL_MS = 820L
    /** Quadros seguidos no ritmo normal para considerar que o tema novo já desenhou. */
    const val CALM_FRAMES = 4
    /** Mesmo que os quadros não acalmem, o círculo começa depois disso. */
    const val SETTLE_MAX_MS = 650L
    /** Se o JS não pedir a revelação (erro), a foto sai sozinha depois disso. */
    const val FAILSAFE_MS = 4000L
  }

  private val main = Handler(Looper.getMainLooper())
  private var overlay: RevealView? = null
  private var animator: ValueAnimator? = null
  private val failsafe = Runnable { overlay?.let { startReveal(it, null, null, null) } }

  override fun definition() = ModuleDefinition {
    Name("ScreenCapture")

    AsyncFunction("freezeAsync") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "Sem tela ativa para capturar", null)
        return@AsyncFunction
      }
      freeze(activity, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("revealAsync") { x: Double, y: Double, promise: Promise ->
      val view = overlay
      if (view == null || animator != null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      main.removeCallbacks(failsafe)
      waitUntilCalm(view) {
        // A foto pode ter saído enquanto esperava (cancelamento)
        if (overlay === view) startReveal(view, x, y, promise) else promise.resolve(null)
      }
    }.runOnQueue(Queues.MAIN)

    Function("cancel") {
      main.post { removeOverlay() }
      Unit
    }

    OnDestroy {
      main.post { removeOverlay() }
    }
  }

  private fun freeze(activity: Activity, promise: Promise) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      promise.reject("E_UNSUPPORTED", "Captura da janela exige Android 8+", null)
      return
    }
    removeOverlay()
    val window = activity.window
    val decor = window.decorView as? ViewGroup
    if (decor == null || decor.width <= 0 || decor.height <= 0) {
      promise.reject("E_NO_SIZE", "A janela ainda não tem tamanho", null)
      return
    }
    val bitmap = Bitmap.createBitmap(decor.width, decor.height, Bitmap.Config.ARGB_8888)
    PixelCopy.request(window, bitmap, { result ->
      if (result != PixelCopy.SUCCESS) {
        promise.reject("E_PIXEL_COPY", "PixelCopy falhou ($result)", null)
        return@request
      }
      if (activity.isFinishing || decor.windowToken == null) {
        promise.reject("E_GONE", "A tela fechou durante a captura", null)
        return@request
      }
      val view = RevealView(activity, bitmap)
      overlay = view
      // Só responde depois que a foto foi desenhada: aí o tema pode mudar por baixo sem piscar
      view.onFirstDraw = { promise.resolve(null) }
      decor.addView(view, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
      main.postDelayed(failsafe, FAILSAFE_MS)
    }, main)
  }

  /**
   * Chama `done` quando a thread de interface volta a entregar quadros no ritmo da tela (o tema novo terminou de
   * ser montado e desenhado), ou depois de `SETTLE_MAX_MS`.
   */
  private fun waitUntilCalm(view: RevealView, done: () -> Unit) {
    val choreographer = Choreographer.getInstance()
    val start = System.nanoTime()
    val refresh = view.display?.refreshRate?.takeIf { it > 1f } ?: 60f
    val budget = (1_000_000_000L / refresh * 1.6f).toLong()
    var last = 0L
    var calm = 0
    val callback = object : Choreographer.FrameCallback {
      override fun doFrame(frameTimeNanos: Long) {
        if (last != 0L) calm = if (frameTimeNanos - last <= budget) calm + 1 else 0
        last = frameTimeNanos
        if (calm >= CALM_FRAMES || System.nanoTime() - start > SETTLE_MAX_MS * 1_000_000L) done()
        else choreographer.postFrameCallback(this)
      }
    }
    choreographer.postFrameCallback(callback)
  }

  /** Abre o furo a partir de (x, y) em dp, relativo ao conteúdo do app (sem ponto: do centro da tela). */
  private fun startReveal(view: RevealView, x: Double?, y: Double?, promise: Promise?) {
    main.removeCallbacks(failsafe)
    // Já está abrindo (ex.: a segurança disparou antes): não começa outra por cima
    if (animator != null) {
      promise?.resolve(null)
      return
    }
    val density = view.resources.displayMetrics.density
    // O conteúdo do React fica em android.R.id.content; o furo é desenhado em coordenadas da janela
    val offset = IntArray(2)
    (view.parent as? ViewGroup)?.findViewById<android.view.View>(android.R.id.content)?.getLocationInWindow(offset)
    val w = view.width.toFloat()
    val h = view.height.toFloat()
    val cx = if (x != null) (x * density).toFloat() + offset[0] else w / 2
    val cy = if (y != null) (y * density).toFloat() + offset[1] else h / 2
    view.cx = cx
    view.cy = cy
    // Raio até o canto mais distante, compensando a parte esfumada da borda
    val reach = hypot(max(cx, w - cx), max(cy, h - cy)) / RevealView.SOLID_FRACTION

    val anim = ValueAnimator.ofFloat(0f, 1f).apply {
      duration = REVEAL_MS
      interpolator = PathInterpolator(0.55f, 0f, 0.2f, 1f)
      addUpdateListener { a ->
        val f = a.animatedValue as Float
        view.dim = 0.1f * f
        view.radius = reach * f
      }
      addListener(object : AnimatorListenerAdapter() {
        override fun onAnimationEnd(a: Animator) {
          if (animator === a) animator = null
          if (overlay === view) removeOverlay()
          promise?.resolve(null)
        }
      })
    }
    animator = anim
    anim.start()
  }

  private fun removeOverlay() {
    main.removeCallbacks(failsafe)
    // Solta as referências antes de cancelar: o fim da animação cancelada só resolve a promessa pendente
    val view = overlay
    overlay = null
    val anim = animator
    animator = null
    anim?.cancel()
    if (view == null) return
    // Se saiu antes de ser desenhada, a promessa de freezeAsync ainda espera: responde para o JS seguir
    val pending = view.onFirstDraw
    view.onFirstDraw = null
    pending?.invoke()
    (view.parent as? ViewGroup)?.removeView(view)
  }
}

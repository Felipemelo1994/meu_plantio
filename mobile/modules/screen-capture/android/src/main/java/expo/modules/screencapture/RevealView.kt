package expo.modules.screencapture

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.Shader
import android.view.MotionEvent
import android.view.View

/**
 * Foto da tela antiga, por cima de tudo, com um furo redondo de borda esfumada que revela o tema novo por baixo.
 * Desenhada numa camada de GPU: a cada quadro só o raio muda (a foto fica na memória da placa e o furo é um
 * degradê radial que apaga a camada).
 */
@SuppressLint("ViewConstructor")
internal class RevealView(context: Context, private val bitmap: Bitmap) : View(context) {
  companion object {
    /** O furo é sólido até 80% do raio e esfuma até a borda (a borda cresce junto com o círculo). */
    const val SOLID_FRACTION = 0.8f
  }

  var cx = 0f
  var cy = 0f
  var radius = 0f
    set(value) {
      field = value
      invalidate()
    }
  /** Escurecimento da tela antiga (0 a 1), como no web, enquanto o tema novo avança. */
  var dim = 0f
  var onFirstDraw: (() -> Unit)? = null

  private val bitmapPaint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val dst = Rect()
  // Degradê de raio 1 na origem; a matriz leva para o ponto e o raio de cada quadro (sem criar objetos por quadro)
  private val hole = RadialGradient(
    0f,
    0f,
    1f,
    intArrayOf(Color.BLACK, Color.BLACK, Color.TRANSPARENT),
    floatArrayOf(0f, SOLID_FRACTION, 1f),
    Shader.TileMode.CLAMP,
  )
  private val holeMatrix = Matrix()
  private val holePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
    xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT)
  }
  private var drawn = false

  init {
    // Camada própria: o modo DST_OUT apaga só a foto, não o que está por baixo dela
    setLayerType(LAYER_TYPE_HARDWARE, null)
    importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
  }

  override fun onDraw(canvas: Canvas) {
    dst.set(0, 0, width, height)
    canvas.drawBitmap(bitmap, null, dst, bitmapPaint)
    if (dim > 0f) canvas.drawColor(Color.argb((dim * 255).toInt().coerceIn(0, 255), 0, 0, 0))
    if (radius >= 1f) {
      holeMatrix.setScale(radius, radius)
      holeMatrix.postTranslate(cx, cy)
      hole.setLocalMatrix(holeMatrix)
      holePaint.shader = hole
      canvas.drawCircle(cx, cy, radius, holePaint)
    }
    if (!drawn) {
      drawn = true
      // Avisa depois que este quadro saiu
      post {
        val callback = onFirstDraw
        onFirstDraw = null
        callback?.invoke()
      }
    }
  }

  // Bloqueia toques durante a troca
  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(event: MotionEvent): Boolean = true
}

package com.pocketpal.antichat

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.annotations.ReactModule
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.File
import kotlin.concurrent.thread

/**
 * On-device text recognition (ML Kit, bundled Latin model: no Play services
 * download) for photos of text and for PDF pages without a text layer.
 * JS side: `src/antichat/engine/files/native.ts`.
 */
@ReactModule(name = OcrModule.NAME)
class OcrModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  private fun recognise(image: InputImage, promise: Promise, after: () -> Unit = {}) {
    TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        .process(image)
        .addOnSuccessListener { text ->
          val lines = text.textBlocks.flatMap { it.lines }
          val result = Arguments.createMap()
          result.putString("text", text.textBlocks.joinToString("\n") { it.text })
          result.putInt("lines", lines.size)
          result.putDouble(
              "confidence",
              if (lines.isEmpty()) 0.0 else lines.map { it.confidence.toDouble() }.average(),
          )
          after()
          promise.resolve(result)
        }
        .addOnFailureListener { error ->
          after()
          promise.reject("OCR_ERROR", error.message, error)
        }
  }

  @ReactMethod
  fun image(path: String, promise: Promise) {
    try {
      val uri =
          if (path.startsWith("content://") || path.startsWith("file://")) Uri.parse(path)
          else Uri.fromFile(File(path))
      recognise(InputImage.fromFilePath(reactApplicationContext, uri), promise)
    } catch (e: Exception) {
      promise.reject("OCR_ERROR", e.message, e)
    }
  }

  /** Renders one PDF page (0-based) at about 200 dpi and reads it. */
  @ReactMethod
  fun pdfPage(path: String, index: Double, promise: Promise) {
    thread {
      try {
        val file = File(path.removePrefix("file://"))
        val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        val renderer = PdfRenderer(fd)
        val page = renderer.openPage(index.toInt())
        val scale = minOf(200f / 72f, 2600f / maxOf(page.width, page.height))
        val bitmap =
            Bitmap.createBitmap(
                (page.width * scale).toInt(),
                (page.height * scale).toInt(),
                Bitmap.Config.ARGB_8888,
            )
        bitmap.eraseColor(Color.WHITE)
        page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
        page.close()
        renderer.close()
        fd.close()
        recognise(InputImage.fromBitmap(bitmap, 0), promise) { bitmap.recycle() }
      } catch (e: Exception) {
        promise.reject("OCR_ERROR", e.message, e)
      }
    }
  }

  companion object {
    const val NAME = "AntiChatOcr"
  }
}

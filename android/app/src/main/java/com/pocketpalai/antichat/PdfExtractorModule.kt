package com.pocketpal.antichat

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.print.HtmlPrinter
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.module.annotations.ReactModule
import io.legere.pdfiumandroid.PdfiumCore
import java.io.File
import java.io.FileOutputStream
import kotlin.concurrent.thread

/**
 * PDF text by page (PDFium). JS side: `src/antichat/engine/files/native.ts`.
 * Ported from Off Grid's `PDFExtractorModule` (MIT): pages stay separate so
 * answers can cite them.
 */
@ReactModule(name = PdfExtractorModule.NAME)
class PdfExtractorModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = NAME

  /** `{pageCount, pages: [String]}` for `count` pages from `start` (0-based). */
  @ReactMethod
  fun pages(path: String, start: Double, count: Double, promise: Promise) {
    thread {
      try {
        val file = File(path.removePrefix("file://"))
        if (!file.exists()) {
          promise.reject("NOT_FOUND", "File not found")
          return@thread
        }
        val fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
        val doc =
            try {
              PdfiumCore(reactApplicationContext).newDocument(fd)
            } catch (e: Exception) {
              fd.close()
              val encrypted = (e.message ?: "").contains("password", ignoreCase = true)
              promise.reject(if (encrypted) "ENCRYPTED" else "PDF_ERROR", e.message, e)
              return@thread
            }
        val pageCount = doc.getPageCount()
        val first = maxOf(0, start.toInt())
        val last = minOf(pageCount, first + maxOf(0, count.toInt()))
        val pages = Arguments.createArray()
        for (index in first until last) {
          var text = ""
          try {
            val page = doc.openPage(index)
            val textPage = page.openTextPage()
            val chars = textPage.textPageCountChars()
            if (chars > 0) {
              text = textPage.textPageGetText(0, chars) ?: ""
            }
            textPage.close()
            page.close()
          } catch (_: Exception) {
            // One unreadable page must not lose the rest.
          }
          pages.pushString(text)
        }
        doc.close()
        fd.close()
        val result = Arguments.createMap()
        result.putInt("pageCount", pageCount)
        result.putArray("pages", pages)
        promise.resolve(result)
      } catch (e: Exception) {
        promise.reject("PDF_ERROR", e.message, e)
      }
    }
  }

  /** Draws one page (0-based) into a PNG at `out`, `width` pixels wide. */
  @ReactMethod
  fun render(path: String, index: Double, width: Double, out: String, promise: Promise) {
    thread {
      try {
        val file = File(path.removePrefix("file://"))
        ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { fd ->
          PdfRenderer(fd).use { pdf ->
            val page = pdf.openPage(index.toInt())
            val w = width.toInt()
            val h = (width * page.height / maxOf(page.width, 1)).toInt()
            val bitmap = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            bitmap.eraseColor(Color.WHITE)
            page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
            page.close()
            FileOutputStream(out.removePrefix("file://")).use {
              bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
            }
            bitmap.recycle()
            val result = Arguments.createMap()
            result.putInt("width", w)
            result.putInt("height", h)
            result.putInt("pageCount", pdf.pageCount)
            promise.resolve(result)
          }
        }
      } catch (e: Throwable) {
        promise.reject("PDF_ERROR", e.message, e)
      }
    }
  }

  /**
   * Prints HTML to a PDF file with the system's own layout, so every script
   * and font the phone knows comes out right. Sizes are in points.
   */
  @ReactMethod
  fun print(
      html: String,
      out: String,
      pageWidth: Double,
      pageHeight: Double,
      margin: Double,
      promise: Promise
  ) {
    HtmlPrinter.print(
        reactApplicationContext,
        html,
        File(out.removePrefix("file://")),
        pageWidth,
        pageHeight,
        margin,
        { pages ->
          val result = Arguments.createMap()
          result.putInt("pageCount", pages)
          promise.resolve(result)
        },
        { message -> promise.reject("PRINT_ERROR", message) })
  }

  companion object {
    const val NAME = "AntiChatPdf"
  }
}

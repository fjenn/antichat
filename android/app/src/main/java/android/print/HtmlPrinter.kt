package android.print

import android.content.Context
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.File

/**
 * HTML to a PDF file without the print dialog. The print callbacks have
 * package-private constructors, hence this package (the approach of
 * react-native-html-to-pdf, MIT, without its PDFBox dependency).
 */
object HtmlPrinter {
  private const val TIMEOUT_MS = 30_000L
  /** Views being printed; a WebView nobody holds is collected half way. */
  private val running = mutableSetOf<WebView>()

  fun print(
      context: Context,
      html: String,
      out: File,
      pageWidth: Double,
      pageHeight: Double,
      margin: Double,
      onDone: (Int) -> Unit,
      onError: (String) -> Unit
  ) {
    val main = Handler(Looper.getMainLooper())
    main.post {
      val view =
          try {
            WebView(context)
          } catch (e: Exception) {
            onError(e.message ?: "No WebView on this phone")
            return@post
          }
      running.add(view)
      val finish = { result: () -> Unit ->
        main.post {
          if (running.remove(view)) {
            view.destroy()
            result()
          }
        }
      }
      var stage = "loading"
      main.postDelayed({ finish { onError("Printing took too long ($stage)") } }, TIMEOUT_MS)
      view.settings.javaScriptEnabled = false
      view.settings.blockNetworkLoads = true
      view.settings.allowFileAccess = false
      view.settings.textZoom = 100
      val mils = { points: Double -> (points * 1000 / 72).toInt() }
      val attributes =
          PrintAttributes.Builder()
              .setMediaSize(
                  PrintAttributes.MediaSize("page", "page", mils(pageWidth), mils(pageHeight)))
              // At 600 WebView 145 (Android 17) never finishes writing. Text and
              // lines are drawn as shapes, so this says nothing about sharpness.
              .setResolution(PrintAttributes.Resolution("pdf", "pdf", 300, 300))
              .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
              .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
              .build()
      view.webViewClient =
          object : WebViewClient() {
            private var started = false

            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest) = true

            override fun onPageFinished(v: WebView, url: String?) {
              if (started) return
              started = true
              stage = "layout"
              val adapter = v.createPrintDocumentAdapter("document")
              adapter.onLayout(
                  null,
                  attributes,
                  CancellationSignal(),
                  object : PrintDocumentAdapter.LayoutResultCallback() {
                    override fun onLayoutFinished(info: PrintDocumentInfo?, changed: Boolean) =
                        write(adapter, info?.pageCount ?: 0)

                    override fun onLayoutFailed(error: CharSequence?) {
                      finish { onError(error?.toString() ?: "The page could not be laid out") }
                    }
                  },
                  null)
            }

            private fun write(adapter: PrintDocumentAdapter, pages: Int) {
              stage = "writing"
              val fd =
                  try {
                    ParcelFileDescriptor.open(
                        out,
                        ParcelFileDescriptor.MODE_CREATE or
                            ParcelFileDescriptor.MODE_TRUNCATE or
                            ParcelFileDescriptor.MODE_READ_WRITE)
                  } catch (e: Exception) {
                    finish { onError(e.message ?: "The file could not be written") }
                    return
                  }
              adapter.onWrite(
                  arrayOf(PageRange.ALL_PAGES),
                  fd,
                  CancellationSignal(),
                  object : PrintDocumentAdapter.WriteResultCallback() {
                    override fun onWriteFinished(ranges: Array<out PageRange>?) {
                      fd.close()
                      finish { onDone(pages) }
                    }

                    override fun onWriteFailed(error: CharSequence?) {
                      fd.close()
                      finish { onError(error?.toString() ?: "The file could not be written") }
                    }

                    override fun onWriteCancelled() {
                      fd.close()
                      finish { onError("Printing was cancelled") }
                    }
                  })
            }
          }
      // WebView 145 takes printer margins for dots (3.3 times too wide at 300 dpi),
      // so the page sets its own.
      val page = html.replaceFirst("<style>", "<style>@page{margin:${margin}pt}")
      view.loadDataWithBaseURL(null, page, "text/html", "utf-8", null)
    }
  }
}

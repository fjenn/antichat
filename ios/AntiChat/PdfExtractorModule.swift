import Foundation
import PDFKit
import React
import UIKit
import WebKit

/// PDF text by page (PDFKit). JS side: `src/antichat/engine/files/native.ts`.
/// Ported from Off Grid's `PDFExtractorModule` (MIT): pages are read in
/// batches the caller chooses, and stay separate so answers can cite them.
@objc(AntiChatPdf)
class PdfExtractorModule: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  static func fileURL(_ path: String) -> URL {
    if path.hasPrefix("file://"), let url = URL(string: path) { return url }
    return URL(fileURLWithPath: path)
  }

  /// Opens a document, with security-scoped access for files handed over by
  /// the document picker. The caller runs `body` and access ends afterwards.
  static func withDocument<T>(_ path: String, _ body: (PDFDocument) throws -> T) throws -> T {
    let url = fileURL(path)
    let scoped = url.startAccessingSecurityScopedResource()
    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
    guard FileManager.default.fileExists(atPath: url.path) else {
      throw NSError(domain: "AntiChatPdf", code: 1,
                    userInfo: [NSLocalizedDescriptionKey: "File not found"])
    }
    guard let document = PDFDocument(url: url) else {
      throw NSError(domain: "AntiChatPdf", code: 2,
                    userInfo: [NSLocalizedDescriptionKey: "Not a readable PDF"])
    }
    if document.isLocked {
      throw NSError(domain: "AntiChatPdf", code: 3,
                    userInfo: [NSLocalizedDescriptionKey: "The PDF is password protected"])
    }
    return try body(document)
  }

  static func code(_ error: Error) -> String {
    switch (error as NSError).code {
    case 1: return "NOT_FOUND"
    case 3: return "ENCRYPTED"
    default: return "PDF_ERROR"
    }
  }

  /// `{pageCount, pages: [String]}` for `count` pages from `start` (0-based).
  @objc func pages(_ path: String, start: Double, count: Double,
                   resolver resolve: @escaping RCTPromiseResolveBlock,
                   rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let result: [String: Any] = try Self.withDocument(path) { document in
          let first = max(0, Int(start))
          let last = min(document.pageCount, first + max(0, Int(count)))
          var texts: [String] = []
          if first < last {
            for index in first..<last {
              autoreleasepool {
                texts.append(document.page(at: index)?.string ?? "")
              }
            }
          }
          return ["pageCount": document.pageCount, "pages": texts]
        }
        resolve(result)
      } catch {
        reject(Self.code(error), error.localizedDescription, error)
      }
    }
  }

  /// Draws one page (0-based) into a PNG at `out`, `width` pixels wide.
  @objc func render(_ path: String, index: Double, width: Double, out: String,
                    resolver resolve: @escaping RCTPromiseResolveBlock,
                    rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let result: [String: Any] = try Self.withDocument(path) { document in
          guard let page = document.page(at: Int(index)) else {
            throw NSError(domain: "AntiChatPdf", code: 4,
                          userInfo: [NSLocalizedDescriptionKey: "No such page"])
          }
          // thumbnail() honours the page's rotation.
          let box = page.bounds(for: .cropBox)
          let turned = page.rotation % 180 != 0
          let ratio = turned ? box.width / max(box.height, 1) : box.height / max(box.width, 1)
          let size = CGSize(width: width, height: (width * ratio).rounded())
          let image = page.thumbnail(of: size, for: .cropBox)
          guard let data = image.pngData() else {
            throw NSError(domain: "AntiChatPdf", code: 5,
                          userInfo: [NSLocalizedDescriptionKey: "The page could not be drawn"])
          }
          try data.write(to: Self.fileURL(out), options: .atomic)
          return ["width": size.width, "height": size.height, "pageCount": document.pageCount]
        }
        resolve(result)
      } catch {
        reject(Self.code(error), error.localizedDescription, error)
      }
    }
  }

  /// Prints HTML to a PDF file with the system's own layout, so every script
  /// and font the phone knows comes out right. Sizes are in points.
  @objc func print(_ html: String, out: String, pageWidth: Double, pageHeight: Double,
                   margin: Double,
                   resolver resolve: @escaping RCTPromiseResolveBlock,
                   rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.main.async {
      let job = HtmlPrintJob(html: html, out: Self.fileURL(out),
                             paper: CGRect(x: 0, y: 0, width: pageWidth, height: pageHeight),
                             margin: margin) { result in
        switch result {
        case .success(let pages): resolve(["pageCount": pages])
        case .failure(let error): reject("PRINT_ERROR", error.localizedDescription, error)
        }
      }
      job.start()
    }
  }
}

/// One HTML page on its way to a PDF. Keeps itself alive until it is done.
private final class HtmlPrintJob: NSObject, WKNavigationDelegate {
  private let html: String
  private let out: URL
  private let paper: CGRect
  private let margin: Double
  private let done: (Result<Int, Error>) -> Void
  private var webView: WKWebView?
  private var own: HtmlPrintJob?

  init(html: String, out: URL, paper: CGRect, margin: Double,
       done: @escaping (Result<Int, Error>) -> Void) {
    self.html = html
    self.out = out
    self.paper = paper
    self.margin = margin
    self.done = done
  }

  func start() {
    own = self
    let configuration = WKWebViewConfiguration()
    configuration.defaultWebpagePreferences.allowsContentJavaScript = false
    let view = WKWebView(frame: paper, configuration: configuration)
    view.navigationDelegate = self
    webView = view
    view.loadHTMLString(html, baseURL: nil)
    DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
      self?.finish(.failure(NSError(domain: "AntiChatPdf", code: 6,
                                    userInfo: [NSLocalizedDescriptionKey: "Printing took too long"])))
    }
  }

  /// The page is ours and complete: nothing may be loaded from elsewhere.
  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    let scheme = action.request.url?.scheme ?? "about"
    decisionHandler(scheme == "about" ? .allow : .cancel)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    let renderer = UIPrintPageRenderer()
    renderer.addPrintFormatter(webView.viewPrintFormatter(), startingAtPageAt: 0)
    renderer.setValue(NSValue(cgRect: paper), forKey: "paperRect")
    renderer.setValue(NSValue(cgRect: paper.insetBy(dx: margin, dy: margin)), forKey: "printableRect")
    let data = NSMutableData()
    UIGraphicsBeginPDFContextToData(data, paper, nil)
    let pages = renderer.numberOfPages
    renderer.prepare(forDrawingPages: NSRange(location: 0, length: pages))
    for index in 0..<pages {
      UIGraphicsBeginPDFPage()
      renderer.drawPage(at: index, in: UIGraphicsGetPDFContextBounds())
    }
    UIGraphicsEndPDFContext()
    do {
      try data.write(to: out, options: .atomic)
      finish(.success(pages))
    } catch {
      finish(.failure(error))
    }
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    finish(.failure(error))
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
               withError error: Error) {
    finish(.failure(error))
  }

  private func finish(_ result: Result<Int, Error>) {
    guard own != nil else { return }
    own = nil
    webView?.navigationDelegate = nil
    webView = nil
    done(result)
  }
}

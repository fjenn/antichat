import Foundation
import PDFKit
import React
import UIKit
import Vision

/// On-device text recognition (Apple Vision) for photos of text and for PDF
/// pages without a text layer. JS side: `src/antichat/engine/files/native.ts`.
@objc(AntiChatOcr)
class OcrModule: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool { false }

  /// Lines top to bottom, joined with newlines, and the mean confidence.
  static func recognise(_ image: CGImage, orientation: CGImagePropertyOrientation = .up)
    throws -> [String: Any] {
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = true
    if #available(iOS 16.0, *) {
      request.automaticallyDetectsLanguage = true
    }
    try VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:])
      .perform([request])
    let observations = (request.results ?? []).sorted {
      // Vision's origin is bottom-left; a line is "the same" within 1.5% of the height.
      abs($0.boundingBox.midY - $1.boundingBox.midY) > 0.015
        ? $0.boundingBox.midY > $1.boundingBox.midY
        : $0.boundingBox.minX < $1.boundingBox.minX
    }
    var lines: [String] = []
    var confidence: Float = 0
    for observation in observations {
      guard let best = observation.topCandidates(1).first else { continue }
      lines.append(best.string)
      confidence += best.confidence
    }
    return [
      "text": lines.joined(separator: "\n"),
      "lines": lines.count,
      "confidence": lines.isEmpty ? 0 : confidence / Float(lines.count),
    ]
  }

  @objc func image(_ path: String,
                   resolver resolve: @escaping RCTPromiseResolveBlock,
                   rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      let url = PdfExtractorModule.fileURL(path)
      let scoped = url.startAccessingSecurityScopedResource()
      defer { if scoped { url.stopAccessingSecurityScopedResource() } }
      guard let image = UIImage(contentsOfFile: url.path), let cgImage = image.cgImage else {
        reject("OCR_ERROR", "The image could not be read", nil)
        return
      }
      do {
        let orientation = CGImagePropertyOrientation(image.imageOrientation)
        resolve(try Self.recognise(cgImage, orientation: orientation))
      } catch {
        reject("OCR_ERROR", error.localizedDescription, error)
      }
    }
  }

  /// Renders one PDF page (0-based) at about 200 dpi and reads it.
  @objc func pdfPage(_ path: String, index: Double,
                     resolver resolve: @escaping RCTPromiseResolveBlock,
                     rejecter reject: @escaping RCTPromiseRejectBlock) {
    DispatchQueue.global(qos: .userInitiated).async {
      do {
        let result: [String: Any] = try PdfExtractorModule.withDocument(path) { document in
          guard let page = document.page(at: Int(index)) else {
            throw NSError(domain: "AntiChatOcr", code: 4,
                          userInfo: [NSLocalizedDescriptionKey: "No such page"])
          }
          let bounds = page.bounds(for: .mediaBox)
          let scale = min(200.0 / 72.0, 2600.0 / max(bounds.width, bounds.height))
          let size = CGSize(width: bounds.width * scale, height: bounds.height * scale)
          let format = UIGraphicsImageRendererFormat()
          format.scale = 1
          format.opaque = true
          let image = UIGraphicsImageRenderer(size: size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            context.cgContext.translateBy(x: 0, y: size.height)
            context.cgContext.scaleBy(x: scale, y: -scale)
            page.draw(with: .mediaBox, to: context.cgContext)
          }
          guard let cgImage = image.cgImage else {
            throw NSError(domain: "AntiChatOcr", code: 5,
                          userInfo: [NSLocalizedDescriptionKey: "The page could not be drawn"])
          }
          return try Self.recognise(cgImage)
        }
        resolve(result)
      } catch {
        reject("OCR_ERROR", error.localizedDescription, error)
      }
    }
  }
}

private extension CGImagePropertyOrientation {
  init(_ orientation: UIImage.Orientation) {
    switch orientation {
    case .up: self = .up
    case .down: self = .down
    case .left: self = .left
    case .right: self = .right
    case .upMirrored: self = .upMirrored
    case .downMirrored: self = .downMirrored
    case .leftMirrored: self = .leftMirrored
    case .rightMirrored: self = .rightMirrored
    @unknown default: self = .up
    }
  }
}

import PDFKit
import AppKit
let a = CommandLine.arguments
let d = PDFDocument(url: URL(fileURLWithPath: a[1]))!
print("pages", d.pageCount, d.page(at: 0)!.bounds(for: .mediaBox))
let w = 420.0, n = min(d.pageCount, 4)
let im = NSImage(size: NSSize(width: w * Double(n), height: 600)); im.lockFocus(); NSColor.white.set(); NSRect(x:0,y:0,width:w*Double(n),height:600).fill()
for i in 0..<n { let t = d.page(at: i)!.thumbnail(of: NSSize(width: w-8, height: 592), for: .mediaBox); t.draw(at: NSPoint(x: w*Double(i)+4, y: 4), from: .zero, operation: .sourceOver, fraction: 1); NSColor.gray.set(); NSBezierPath.stroke(NSRect(x: w*Double(i)+4, y: 4, width: t.size.width, height: t.size.height)) }
im.unlockFocus()
try! NSBitmapImageRep(data: im.tiffRepresentation!)!.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[2]))

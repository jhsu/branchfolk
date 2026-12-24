// Run from branding/ with swift mac-icon.swift.
import AppKit

let source = NSImage(contentsOfFile: "branchfolk/icon-master.png")!
let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".iconset")
try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
func draw(_ size: Int, _ file: URL) throws {
    let pixels = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let graphics = NSGraphicsContext(bitmapImageRep: pixels)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = graphics
    let ctx = graphics.cgContext
    let scale = CGFloat(size)/1024
    ctx.scaleBy(x: scale, y: scale)
    let tile = CGRect(x: 100,y: 100,width: 824,height: 824)
    // Smooth corners at the standard macOS icon inset.
    let path = CGMutablePath()
    for quadrant in 0..<4 {
        let transform = CGAffineTransform(translationX:512,y:512).rotated(by:-CGFloat(quadrant) * .pi/2)
        func pt(_ x: CGFloat,_ y: CGFloat) -> CGPoint { CGPoint(x:x,y:y).applying(transform) }
        if quadrant == 0 { path.move(to:pt(0,412)) }
        path.addLine(to:pt(140,412))
        path.addCurve(to:pt(358,358),control1:pt(276,412),control2:pt(314,402))
        path.addCurve(to:pt(412,140),control1:pt(402,314),control2:pt(412,276))
        path.addLine(to:pt(412,0))
    }
    path.closeSubpath()
    ctx.saveGState()
    ctx.setShadow(offset:CGSize(width:0,height:-11*scale),blur:18*scale,color:NSColor.black.withAlphaComponent(0.34).cgColor)
    ctx.addPath(path)
    ctx.fillPath()
    ctx.restoreGState()
    ctx.addPath(path)
    ctx.clip()
    graphics.imageInterpolation = .high
    source.draw(in:tile,from:.zero,operation:.copy,fraction:1)
    ctx.addPath(path)
    ctx.setLineWidth(6)
    ctx.setStrokeColor(NSColor.white.withAlphaComponent(0.26).cgColor)
    ctx.strokePath()
    NSGraphicsContext.restoreGraphicsState()
    try pixels.representation(using:.png,properties:[:])!.write(to:file)
}
for size in [16,32,128,256,512] {
    try draw(size,url.appendingPathComponent("icon_\(size)x\(size).png"))
    try draw(2*size,url.appendingPathComponent("icon_\(size)x\(size)@2x.png"))
}
let tool = Process()
tool.executableURL = URL(fileURLWithPath:"/usr/bin/iconutil")
tool.arguments = ["-c","icns",url.path,"-o","family-blood.icns"]
try tool.run()
tool.waitUntilExit()
precondition(tool.terminationStatus == 0)
try draw(1024,URL(fileURLWithPath:"family-blood-mac.png"))
// Browser icons use the whole tile: the macOS shadow and inset would
// cost several pixels of usable space at favicon sizes.
func webIcon(_ size: Int, rounded: Bool = true) -> Data {
    let pixels = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    let graphics = NSGraphicsContext(bitmapImageRep: pixels)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = graphics
    let width = CGFloat(size)
    let rect = NSRect(x: 0, y: 0, width: width, height: width)
    if rounded {
        NSBezierPath(roundedRect: rect, xRadius: width * 0.23, yRadius: width * 0.23).addClip()
    }
    graphics.imageInterpolation = .high
    source.draw(in:rect,from:.zero,operation:.copy,fraction:1)
    NSGraphicsContext.restoreGraphicsState()
    return pixels.representation(using:.png,properties:[:])!
}
for (size, name) in [(16,"branchfolk/favicon-16"),(32,"favicon"),(192,"family-blood-192"),
                     (512,"family-blood-512"),(1024,"family-blood-icon")] {
    try webIcon(size).write(to:URL(fileURLWithPath:"\(name).png"))
}
try webIcon(180,rounded:false).write(to:URL(fileURLWithPath:"apple-touch-icon.png"))

let sizes = [16,32,64]
var ico = Data([0,0,1,0,UInt8(sizes.count),0])
var payload = Data()
for size in sizes {
    let png = webIcon(size)
    let offset = 6 + 16 * sizes.count + payload.count
    ico.append(contentsOf:[UInt8(size),UInt8(size),0,0,1,0,32,0])
    for value in [png.count,offset] {
        withUnsafeBytes(of:UInt32(value).littleEndian) { ico.append(contentsOf:$0) }
    }
    payload.append(png)
}
ico.append(payload)
try ico.write(to:URL(fileURLWithPath:"favicon.ico"))
try FileManager.default.removeItem(at:url)

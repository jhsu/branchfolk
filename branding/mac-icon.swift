// Run from branding/ with swift mac-icon.swift.
import AppKit

let source = NSImage(contentsOfFile: "branchfolk/icon-master.png")!
let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString+".iconset")
try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
// Extract the two foreground materials from the opaque brand master.
func materialMasks() -> [CGImage] {
    let n = 1024
    let rgb = CGContext(data:nil,width:n,height:n,bitsPerComponent:8,bytesPerRow:n*4,
        space:CGColorSpace(name:CGColorSpace.sRGB)!,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
    rgb.draw(source.cgImage(forProposedRect:nil,context:nil,hints:nil)!,in:CGRect(x:0,y:0,width:n,height:n))
    let pixels = rgb.data!.assumingMemoryBound(to:UInt8.self)
    return [true,false].map { leaf in
        var mask = [UInt8](repeating:255,count:n*n)
        for i in mask.indices {
            let r = Double(pixels[i*4])
            let g = Double(pixels[i*4+1])
            // The two shapes never touch. Separate sage from cream by hue,
            // then recover antialiased coverage from the red channel.
            let isLeaf = g > 73 + r*0.72
            let coverage = leaf == isLeaf ? r/(leaf ? 146 : 252) : 0
            mask[i] = UInt8(255*(1-min(1,max(0,(coverage-0.04)/0.94))))
        }
        return CGImage(maskWidth:n,height:n,bitsPerComponent:8,bitsPerPixel:8,bytesPerRow:n,
            provider:CGDataProvider(data:Data(mask) as CFData)!,decode:nil,shouldInterpolate:true)!
    }
}
let masks = materialMasks()
func glass(_ ctx: CGContext, _ tile: CGRect, _ path: CGPath, _ scale: CGFloat) {
    func color(_ rgb: Int, _ alpha: CGFloat = 1) -> CGColor {
        CGColor(srgbRed:CGFloat(rgb >> 16)/255,green:CGFloat(rgb >> 8 & 255)/255,
                blue:CGFloat(rgb & 255)/255,alpha:alpha)
    }
    func gradient(_ colors: [CGColor]) -> CGGradient {
        CGGradient(colorsSpace:CGColorSpace(name:CGColorSpace.sRGB)!,colors:colors as CFArray,locations:nil)!
    }
    func wash(_ colors: [CGColor]) {
        ctx.drawLinearGradient(gradient(colors),start:CGPoint(x:350,y:924),end:CGPoint(x:675,y:100),
                               options:[.drawsBeforeStartLocation,.drawsAfterEndLocation])
    }
    func glow(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat, _ rgb: Int, _ strength: CGFloat) {
        let center = CGPoint(x:x,y:y)
        ctx.drawRadialGradient(gradient([color(rgb,strength),color(rgb,0)]),
            startCenter:center,startRadius:0,endCenter:center,endRadius:radius,options:[])
    }
    // Light refracted around the inside of the glass tile.
    func rim(_ dy: CGFloat, _ blur: CGFloat, _ tint: CGColor) {
        ctx.saveGState()
        ctx.setShadow(offset:CGSize(width:0,height:dy*scale),blur:blur*scale,color:tint)
        ctx.addRect(tile.insetBy(dx:-200,dy:-200))
        ctx.addPath(path)
        ctx.setFillColor(color(0))
        ctx.fillPath(using:.evenOdd)
        ctx.restoreGState()
    }
    wash([color(0x16a78d),color(0x006b60),color(0x004338)])
    glow(205,900,565,0xb8ffdb,0.58)
    glow(780,175,510,0x00e8ab,0.46)
    glow(265,188,330,0x002730,0.47)
    // A broad curved reflection sweeps across the upper glass.
    ctx.saveGState()
    ctx.move(to:CGPoint(x:85,y:400))
    ctx.addCurve(to:CGPoint(x:955,y:856),control1:CGPoint(x:380,y:769),control2:CGPoint(x:666,y:503))
    ctx.addLine(to:CGPoint(x:955,y:950))
    ctx.addLine(to:CGPoint(x:85,y:950))
    ctx.clip()
    glow(315,600,540,0xe7fffa,0.18)
    ctx.restoreGState()
    rim(-16,40,color(0xecfff7,0.52))
    rim(12,22,color(0x46ffd2,0.55))
    rim(0,10,color(0x002c27,0.46))
    ctx.saveGState()
    ctx.addPath(path)
    ctx.setLineWidth(10)
    ctx.replacePathWithStrokedPath()
    ctx.clip()
    wash([color(0xffffff,0.95),color(0xeaffff,0.18),color(0xafffea,0.85)])
    ctx.restoreGState()

    let face = tile.insetBy(dx:14,dy:14).offsetBy(dx:0,dy:-11)
    for (i,mask) in masks.enumerated() {
        ctx.saveGState()
        ctx.setShadow(offset:CGSize(width:2*scale,height:-14*scale),blur:24*scale,color:color(0x001f1d,0.55))
        ctx.setFillColor(color(0xffffff))
        ctx.draw(mask,in:face)
        ctx.restoreGState()
        ctx.saveGState()
        ctx.clip(to:face,mask:mask)
        let palette = i == 0 ? [0xf3ffb7,0xa6ed66,0x40bb80] : [0xffffff,0xfffae7,0xdff6ed,0xfffbe8]
        wash(palette.map { color($0,0.96) })
        // Offset copies leave a fine lit edge above and a teal bevel below.
        for (offset,tint) in [(CGFloat(-5),color(0xffffff,0.84)),(6,color(0x007364,0.33))] {
            ctx.beginTransparencyLayer(auxiliaryInfo:nil)
            ctx.setFillColor(tint)
            ctx.fill(face)
            ctx.setBlendMode(.destinationOut)
            ctx.draw(mask,in:face.offsetBy(dx:offset*0.45,dy:offset))
            ctx.endTransparencyLayer()
        }
        ctx.restoreGState()
    }
}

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
    glass(ctx,tile,path,scale)
    NSGraphicsContext.restoreGraphicsState()
    try pixels.representation(using:.png,properties:[:])!.write(to:file)
}
for size in [16,32,128,256,512] {
    try draw(size,url.appendingPathComponent("icon_\(size)x\(size).png"))
    try draw(2*size,url.appendingPathComponent("icon_\(size)x\(size)@2x.png"))
}
let tool = Process()
tool.executableURL = URL(fileURLWithPath:"/usr/bin/iconutil")
tool.arguments = ["-c","icns",url.path,"-o","branchfolk.icns"]
try tool.run()
tool.waitUntilExit()
precondition(tool.terminationStatus == 0)
try draw(1024,URL(fileURLWithPath:"branchfolk-mac.png"))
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
for (size, name) in [(16,"branchfolk/favicon-16"),(32,"favicon"),(192,"branchfolk-192"),
                     (512,"branchfolk-512"),(1024,"branchfolk-icon")] {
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

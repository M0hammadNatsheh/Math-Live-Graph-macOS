// Run with "swift AppIcon.swift" to regenerate the bundled icon.
// An optional second argument after the output path keeps PNG previews.
import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers

let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
func color(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: rgb, components: [CGFloat(hex >> 16) / 255,
        CGFloat((hex >> 8) & 255) / 255, CGFloat(hex & 255) / 255, alpha])!
}

func icon(_ pixels: Int) -> CGImage {
    let context = CGContext(data: nil, width: pixels, height: pixels, bitsPerComponent: 8,
        bytesPerRow: 0, space: rgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    let scale = CGFloat(pixels)/1024
    context.translateBy(x: 0, y: CGFloat(pixels))
    context.scaleBy(x: scale, y: -scale)
    let small = pixels <= 32

    func linear(_ colors: [CGColor], _ from: CGPoint, _ to: CGPoint) {
        let gradient = CGGradient(colorsSpace: rgb, colors: colors as CFArray, locations: nil)!
        context.drawLinearGradient(gradient, start: from, end: to,
            options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    }
    func light(_ hex: Int, _ opacity: CGFloat, _ x: CGFloat, _ y: CGFloat, _ radius: CGFloat) {
        let colors = [color(hex, opacity), color(hex, opacity*0.37), color(hex, 0)]
        let gradient = CGGradient(colorsSpace: rgb, colors: colors as CFArray, locations: nil)!
        let point = CGPoint(x:x,y:y)
        context.drawRadialGradient(gradient, startCenter:point, startRadius:0,
                                    endCenter:point, endRadius:radius, options:[])
    }

    // Continuous corners with progressively changing curvature at each edge.
    let tile = CGMutablePath()
    tile.move(to: CGPoint(x:512,y:100))
    var turn = CGAffineTransform.identity
    for _ in 0..<4 {
        func point(_ x:CGFloat, _ y:CGFloat) -> CGPoint { CGPoint(x:x,y:y).applying(turn) }
        tile.addLine(to:point(612,100))
        tile.addCurve(to:point(859,165),control1:point(761,100),control2:point(803,109))
        tile.addCurve(to:point(924,412),control1:point(915,221),control2:point(924,263))
        tile.addLine(to:point(924,512))
        turn = turn.concatenating(CGAffineTransform(a:0,b:1,c:-1,d:0,tx:1024,ty:0))
    }
    tile.closeSubpath()

    context.saveGState()
    context.setShadow(offset:CGSize(width:0,height:-14*scale), blur:21*scale, color:color(0x020515,0.4))
    context.setFillColor(color(0x080C1D))
    context.addPath(tile)
    context.fillPath()
    context.restoreGState()
    context.addPath(tile)
    context.clip()
    linear([color(0x222F4C),color(0x0D1327),color(0x060816)],CGPoint(x:466,y:100),CGPoint(x:538,y:924))
    light(0x58A6FF,0.16,228,48,592)
    light(0x00C4FF,0.13,235,560,361)
    light(0xE751FF,0.13,776,510,376)

    context.saveGState()
    context.addPath(tile)
    context.setLineWidth(9)
    context.replacePathWithStrokedPath()
    context.clip()
    linear([color(0xB9DFFF,0.5),color(0xA392EE,0.065),color(0x070813,0.48)],
          CGPoint(x:512,y:102),CGPoint(x:512,y:922))
    context.restoreGState()

    func wave(_ echo: CGFloat) -> CGPath {
        let path = CGMutablePath()
        let tip = 561-echo*4
        let peak = 313+echo*100
        let valley = 545+echo*90
        let side = 618+echo*44
        let start = CGPoint(x:183+echo*3,y:tip)
        path.move(to:start)
        path.addCurve(to:CGPoint(x:240+echo*4,y:side),
            control1:CGPoint(x:198,y:tip+39),control2:CGPoint(x:206,y:side))
        path.addCurve(to:CGPoint(x:367,y:peak),
            control1:CGPoint(x:301,y:side),control2:CGPoint(x:304,y:peak))
        path.addCurve(to:CGPoint(x:512,y:valley),
            control1:CGPoint(x:432,y:peak),control2:CGPoint(x:439,y:valley))
        path.addCurve(to:CGPoint(x:657,y:peak),
            control1:CGPoint(x:585,y:valley),control2:CGPoint(x:592,y:peak))
        path.addCurve(to:CGPoint(x:784-echo*4,y:side),
            control1:CGPoint(x:720,y:peak),control2:CGPoint(x:723,y:side))
        path.addCurve(to:CGPoint(x:1024-start.x,y:tip),
            control1:CGPoint(x:818,y:side),control2:CGPoint(x:826,y:tip+39))
        return path
    }

    func ribbon(_ path: CGPath, width: CGFloat, colors: [Int], opacity: CGFloat) {
        context.saveGState()
        context.addPath(path)
        context.setLineCap(.round)
        context.setLineWidth(width)
        context.replacePathWithStrokedPath()
        context.clip()
        linear(colors.map{color($0,opacity)}, CGPoint(x:174,y:512), CGPoint(x:850,y:512))
        context.restoreGState()
    }
    let primary = wave(0)
    if !small {
        context.saveGState()
        context.addPath(primary)
        context.setLineWidth(45)
        context.setShadow(offset:.zero,blur:48*scale,color:color(0x8870FF,0.52))
        context.setStrokeColor(color(0x7772FE,0.45))
        context.strokePath()
        context.restoreGState()
        ribbon(wave(2),width:21,colors:[0x33DBF3,0x666CFF,0xAE76FD,0xFF409F],opacity:0.60)
    }
    ribbon(wave(small ? 1.5 : 1),width:small ? 43:33,
           colors:[0x18F1FA,0x568CFF,0xA386FF,0xFA5CB4],opacity:0.83)
    ribbon(primary,width:small ? 81:60,
           colors:[0x47FDF5,0x58CEFF,0xB799FF,0xE589FF,0xFF65B1],opacity:1)
    if !small {
        context.saveGState()
        context.addPath(primary)
        context.setLineWidth(60)
        context.replacePathWithStrokedPath()
        context.clip()
        linear([color(0xFFFFFF,0.27),color(0xFFFFFF,0),color(0x2B0058,0.11)],
               CGPoint(x:512,y:280),CGPoint(x:512,y:660))
        context.restoreGState()
    }
    return context.makeImage()!
}

let args = CommandLine.arguments
let output = URL(fileURLWithPath:args.count>1 ? args[1] : "AppIcon.icns")
let fm = FileManager.default
let folder = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString+".iconset")
try fm.createDirectory(at:folder,withIntermediateDirectories:true)
defer { try? fm.removeItem(at:folder) }
let sizes = [16,32,128,256,512]
let types = ["icp4","ic11","icp5","ic12","ic07","ic13","ic08","ic14","ic09","ic10"]
var pngs: [URL] = []
for points in sizes {
    for ratio in 1...2 {
        let file = "icon_\(points)x\(points)" + (ratio==2 ? "@2x" : "") + ".png"
        let url = folder.appendingPathComponent(file)
        pngs.append(url)
        let dst = CGImageDestinationCreateWithURL(url as CFURL,UTType.png.identifier as CFString,1,nil)!
        let dpi = [kCGImagePropertyDPIWidth:72*ratio,kCGImagePropertyDPIHeight:72*ratio]
        CGImageDestinationAddImage(dst,icon(points*ratio),dpi as CFDictionary)
        guard CGImageDestinationFinalize(dst) else { throw CocoaError(.fileWriteUnknown) }
    }
}
if args.count>2 { try fm.copyItem(at:folder,to:URL(fileURLWithPath:args[2])) }
let tool = Process()
tool.executableURL = URL(fileURLWithPath:"/usr/bin/iconutil")
tool.arguments = ["--convert","icns","--output",output.path,folder.path]
try tool.run()
tool.waitUntilExit()
if tool.terminationStatus != 0 {
    // Some non-interactive macOS sessions can decode ICNS but cannot encode
    // iconsets with iconutil. Frame the same PNGs as standard ICNS chunks.
    func chunk(_ type: String, _ data: Data) -> Data {
        var length = UInt32(data.count+8).bigEndian
        return Data(type.utf8) + withUnsafeBytes(of:&length){Data($0)} + data
    }
    var body = Data()
    for (type,url) in zip(types,pngs) {
        // The two small 1x slots use planar data on older Icon Services.
        guard type=="icp4" || type=="icp5" else {
            body.append(chunk(type,try Data(contentsOf:url)))
            continue
        }
        let n = type=="icp4" ? 16:32
        let bitmap = CGContext(data:nil,width:n,height:n,bitsPerComponent:8,
                bytesPerRow:n*4,space:rgb,bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
        bitmap.draw(icon(n),in:CGRect(x:0,y:0,width:n,height:n))
        let bytes = bitmap.data!.assumingMemoryBound(to:UInt8.self)
        var channels=Data(), alpha=Data()
        for i in 0..<(n*n) { alpha.append(bytes[i*4+3]) }
        for c in 0..<3 {
            for i in 0..<(n*n) {
                if i%128==0 { channels.append(127) } // literal packet of 128 bytes
                let v = Int(bytes[i*4+c])*255/max(1,Int(alpha[i]))
                channels.append(UInt8(clamping:v))
            }
        }
        body.append(chunk(n==16 ? "is32":"il32",channels))
        body.append(chunk(n==16 ? "s8mk":"l8mk",alpha))
    }
    try chunk("icns",body).write(to:output,options:.atomic)
    print("Wrote \(output.lastPathComponent) with the native PNG fallback.")
}

import Foundation
import CoreGraphics
import ImageIO
import UniformTypeIdentifiers
// Code-native wardrobe outline, matching assets/icons/wardrobe-tab.svg.
// Keep separate density assets so UIKit decodes at the device's pixel scale.
for scale in 1...3 {
 let pixels = 25 * scale
 let context = CGContext(data:nil,width:pixels,height:pixels,bitsPerComponent:8,bytesPerRow:0,space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
 context.scaleBy(x:CGFloat(scale),y:CGFloat(scale))
 context.translateBy(x:0,y:25);context.scaleBy(x:1,y:-1)
 context.setStrokeColor(CGColor(red:17/255,green:24/255,blue:39/255,alpha:1))
 context.setLineWidth(1.6);context.setLineCap(.round);context.setLineJoin(.round)
 context.addPath(CGPath(roundedRect:CGRect(x:4,y:3.5,width:17,height:18),cornerWidth:1.5,cornerHeight:1.5,transform:nil));context.strokePath()
 for points: [CGPoint] in [
  [CGPoint(x:12.5,y:3.5),CGPoint(x:12.5,y:21.5)],
  [CGPoint(x:6,y:21.5),CGPoint(x:6,y:23)],
  [CGPoint(x:19,y:21.5),CGPoint(x:19,y:23)],
  [CGPoint(x:10,y:11),CGPoint(x:10,y:14)],
  [CGPoint(x:15,y:11),CGPoint(x:15,y:14)]] {
   context.addLines(between:points);context.strokePath()
 }
 let suffix=scale==1 ? "" : "@\(scale)x"
 let url=URL(fileURLWithPath:"assets/icons/wardrobe-tab\(suffix).png")
 let dest=CGImageDestinationCreateWithURL(url as CFURL,UTType.png.identifier as CFString,1,nil)!
 CGImageDestinationAddImage(dest,context.makeImage()!,nil);CGImageDestinationFinalize(dest)
}

import Foundation
import CoreImage
import AppKit

// The address is public to Wi-Fi peers. Never include the pairing secret.
guard let filter = CIFilter(name: "CIQRCodeGenerator") else { exit(1) }
filter.setValue(Data(CommandLine.arguments[1].utf8), forKey: "inputMessage")
filter.setValue("M", forKey: "inputCorrectionLevel")
guard let image = filter.outputImage else { exit(1) }
let expanded = image.extent.insetBy(dx: -4, dy: -4)
let qr = image.composited(over: CIImage(color: .white).cropped(to: expanded)).transformed(by: CGAffineTransform(scaleX: 10, y: 10))
let context = CIContext(options: [.useSoftwareRenderer: true])
try context.writePNGRepresentation(of: qr, to: URL(fileURLWithPath:"address.png"), format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())

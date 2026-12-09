// macOS 13+, build with swiftc -parse-as-library -O Desktop.swift -o desktop-helper
import AppKit
import ScreenCaptureKit
import CoreImage
import CoreMedia
import ImageIO
import ApplicationServices

struct Failure: LocalizedError { let errorDescription: String?; init(_ s: String) { errorDescription = s } }
@available(macOS 13.0, *)
final class Sink: NSObject, SCStreamOutput, SCStreamDelegate {
    let ci = CIContext(options: [.cacheIntermediates: false])
    let color = CGColorSpaceCreateDeviceRGB()
    func stream(_ stream: SCStream, didStopWithError error: Error) {
        FileHandle.standardError.write(Data(error.localizedDescription.utf8)); exit(2)
    }
    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, sample.isValid,
              let meta = (CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first,
              meta[.status] as? Int == SCFrameStatus.complete.rawValue,
              let buffer = sample.imageBuffer else { return }
        autoreleasepool {
            guard let data = ci.jpegRepresentation(of: CIImage(cvPixelBuffer: buffer), colorSpace: color,
                options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.64]) else { return }
            let out = FileHandle.standardOutput
            do {
                try out.write(contentsOf: Data("--ffmpeg\r\nContent-type: image/jpeg\r\nContent-length: \(data.count)\r\n\r\n".utf8))
                try out.write(contentsOf: data); try out.write(contentsOf: Data("\r\n".utf8))
            } catch { exit(0) }
        }
    }
}
@available(macOS 13.0, *)
@main struct Desktop {
    static func main() async {
        do { try await run(Array(CommandLine.arguments.dropFirst())) }
        catch { FileHandle.standardError.write(Data((error.localizedDescription + "\n").utf8)); exit(1) }
    }
    static func run(_ a: [String]) async throws {
        guard CGPreflightScreenCaptureAccess() else { throw Failure("Grant Screen Recording to the helper on the Mac first") }
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        if a == ["list"] {
            let json = content.displays.map { ["id": Int($0.displayID), "width": $0.width, "height": $0.height] }
            FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: json)); return
        }
        guard a.count >= 2, let id = UInt32(a[1]), let display = content.displays.first(where: { $0.displayID == id }) else { throw Failure("Display unavailable") }
        if a[0] == "gesture" {
            let n = a.dropFirst(2).compactMap { Double($0) }; guard n.count == 4, n.allSatisfy({ (0...1).contains($0) }), AXIsProcessTrusted() else { throw Failure("Invalid gesture or Accessibility not authorized") }
            let r = CGDisplayBounds(id)
            func point(_ i: Int) -> CGPoint { CGPoint(x: r.minX + n[i] * (r.width-1), y: r.minY + n[i+1] * (r.height-1)) }
            let p = point(0), q = point(2)
            func post(_ t: CGEventType, _ pos: CGPoint) { CGEvent(mouseEventSource:nil, mouseType:t, mouseCursorPosition:pos, mouseButton:.left)?.post(tap:.cghidEventTap) }
            post(.mouseMoved,p); post(.leftMouseDown,p); if p != q { post(.leftMouseDragged,q) }; post(.leftMouseUp,q); return
        }
        guard a[0] == "stream" else { throw Failure("Unknown action") }
        let cfg = SCStreamConfiguration(); cfg.width = min(1280,display.width); cfg.height = max(2, display.height * cfg.width / display.width)
        cfg.minimumFrameInterval = CMTime(value:1,timescale:10); cfg.queueDepth = 3; cfg.showsCursor = true
        let sink = Sink(), stream = SCStream(filter: SCContentFilter(display:display, excludingWindows:[]), configuration:cfg, delegate:sink)
        try stream.addStreamOutput(sink,type:.screen,sampleHandlerQueue:DispatchQueue(label:"desktop.jpeg")); try await stream.startCapture()
        while true { try await Task.sleep(nanoseconds:60_000_000_000); withExtendedLifetime((sink,stream)) {} }
    }
}

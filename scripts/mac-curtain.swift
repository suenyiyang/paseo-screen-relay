import AppKit
import CoreGraphics
import Darwin

// Accessory process in the signed-in user's Aqua session. Never activate or take focus.
func fail(_ reason: String) -> Never {
    FileHandle.standardError.write(Data((reason + "\n").utf8)); exit(1)
}
func unlocked() -> Bool {
    guard let s = CGSessionCopyCurrentDictionary() as? [String: Any],
          s["kCGSSessionOnConsoleKey"] as? Bool == true else { return false }
    return s["CGSSessionScreenIsLocked"] as? Bool != true
}
// Use the system Lock Screen shortcut; never send authentication data. Confirm the
// session state rather than assuming that posting the shortcut succeeded.
if CommandLine.arguments.dropFirst().elementsEqual(["--lock"]) {
    if !unlocked() { exit(0) }
    guard AXIsProcessTrusted(), let source = CGEventSource(stateID: .hidSystemState) else { fail("Grant Accessibility to the curtain helper for lock on disconnect") }
    for down in [true, false] {
        guard let e = CGEvent(keyboardEventSource: source, virtualKey: 12, keyDown: down) else { fail("Cannot request Lock Screen") }
        e.flags = [.maskControl, .maskCommand]; e.post(tap: .cghidEventTap)
    }
    for _ in 0..<50 { usleep(100000); if !unlocked() { exit(0) } }
    fail("macOS did not confirm Lock Screen")
}
// Inventory only: no windows, display wake, capture, input or TCC prompt.
if CommandLine.arguments.dropFirst().elementsEqual(["--list-displays"]) {
    let records: [[String: String]] = NSScreen.screens.compactMap { screen in
        guard let id = (screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value,
              CGDisplayIsActive(id) != 0 else { return nil }
        return ["id": String(id), "name": screen.localizedName]
    }
    guard let data = try? JSONSerialization.data(withJSONObject: records) else { fail("Cannot enumerate displays") }
    FileHandle.standardOutput.write(data); exit(0)
}
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let args = Array(CommandLine.arguments.dropFirst())
guard args.count == 2 else { fail("Invalid curtain arguments") }
func requestDisplayWake() throws {
    let wake = Process()
    wake.executableURL = URL(fileURLWithPath: "/usr/bin/caffeinate")
    wake.arguments = ["-u", "-t", "5"]
    try wake.run()
}
// A locked console is still the same user's session. Let the native stream
// attempt normal OS authentication; never fall back to unfiltered capture.
func consoleLockState() -> Bool? {
    guard let s = CGSessionCopyCurrentDictionary() as? [String: Any],
          let uid = s[kCGSessionUserIDKey as String] as? NSNumber,
          uid.uint32Value == getuid(), s[kCGSessionOnConsoleKey as String] as? Bool == true else { return nil }
    return s["CGSSessionScreenIsLocked"] as? Bool ?? false
}
guard let initiallyLocked = consoleLockState() else { fail("No active console session for the capture user") }
if initiallyLocked {
    do { try requestDisplayWake() } catch { fail("Cannot request display wake on the locked Mac: \(error)") }
}
if ProcessInfo.processInfo.environment["PASEO_LOCK_AFTER_CONTROL"] == "1" && !AXIsProcessTrusted() {
    fail("Grant Accessibility to the curtain helper before using automatic Lock Screen")
}
var image: NSImage?
if !args[1].isEmpty {
    guard let loaded = NSImage(contentsOfFile: args[1]), loaded.isValid else { fail("Cannot load local curtain image") }
    image = loaded
}
let screens = NSScreen.screens
guard !screens.isEmpty else { fail("No active screen. Open the lid or attach an active external display") }
let target = args[0] == "main" ? CGMainDisplayID() : UInt32(args[0]) ?? 0
func screenID(_ s: NSScreen) -> UInt32? { (s.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value }
guard screens.contains(where: { screenID($0) == target }), CGDisplayIsActive(target) != 0 else { fail("Selected physical display is inactive") }
let preset = ProcessInfo.processInfo.environment["PASEO_CURTAIN_PRESET"] ?? "night"
var windows = [NSWindow]()
for screen in screens {
    let w = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
    w.setFrame(screen.frame, display: false)
    w.backgroundColor = preset == "ocean" ? NSColor(calibratedRed: 0.04, green: 0.18, blue: 0.24, alpha: 1) : .black
    w.isOpaque = true; w.hasShadow = false; w.ignoresMouseEvents = true
    w.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
    w.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.screenSaverWindow)))
    if let im = image, let content = w.contentView {
        let v = NSImageView(frame: content.bounds); v.image = im; v.imageScaling = .scaleProportionallyUpOrDown
        v.autoresizingMask = [.width, .height]; content.addSubview(v)
    } else if preset != "black", let content = w.contentView {
        let label = NSTextField(labelWithString: "Paseo · 远程使用中")
        label.textColor = .white; label.font = .systemFont(ofSize: 32); label.sizeToFit()
        label.setFrameOrigin(NSPoint(x: (content.bounds.width-label.frame.width)/2, y: (content.bounds.height-label.frame.height)/2)); content.addSubview(label)
    }
    w.orderFrontRegardless(); w.displayIfNeeded(); windows.append(w)
}
// Abort rather than silently moving input or leaving an added screen uncovered.
for name in [NSWorkspace.willSleepNotification, NSWorkspace.sessionDidResignActiveNotification] {
    NSWorkspace.shared.notificationCenter.addObserver(forName: name, object: nil, queue: .main) { _ in fail("Mac sleeping or login session changed") }
}
DistributedNotificationCenter.default().addObserver(forName: Notification.Name("com.apple.screenIsLocked"), object: nil, queue: .main) { _ in fail("Mac locked during capture; reconnect to start another session") }
NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { _ in fail("Display configuration changed; reconnect") }
FileHandle.standardInput.readabilityHandler = { h in if h.availableData.isEmpty { exit(0) } }
// Local emergency exit: Control + Option + Escape (Accessibility permission may be required).
let monitor = NSEvent.addGlobalMonitorForEvents(matching: .keyDown) { e in
    if e.keyCode == 53 && e.modifierFlags.contains([.control, .option]) { fail("Curtain dismissed locally") }
}
var announced = false
var wakeDeadline: Date?
let started = Date()
Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { _ in
    guard consoleLockState() != nil, CGDisplayIsActive(target) != 0, windows.allSatisfy({ $0.isVisible }) else { fail("Curtain lost or console session changed") }
    if !announced {
        let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
        let ids = Set(list.compactMap { ($0[kCGWindowNumber as String] as? NSNumber)?.intValue })
        guard windows.allSatisfy({ ids.contains($0.windowNumber) }) else {
            if initiallyLocked && Date().timeIntervalSince(started) > 6 { fail("macOS did not expose the privacy curtain on the locked console; capture was not started") }
            return
        }
        // Display-only wake request; never store a password or synthesize login input.
        if wakeDeadline == nil {
            do { try requestDisplayWake() } catch { fail("Cannot request display wake: \(error)") }
            wakeDeadline = Date().addingTimeInterval(5)
            return
        }
        if CGDisplayIsAsleep(target) != 0 {
            if let deadline = wakeDeadline, Date() >= deadline { fail("Target display is still asleep. Open the lid or activate that display before reconnecting.") }
            return
        }
        print(target); fflush(stdout); announced = true
    }
}
app.run()

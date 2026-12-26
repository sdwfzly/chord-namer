import AppKit

if CommandLine.arguments.contains("--selftest") {
    let failures = runCoreSelfTests(verbose: true)
    print(failures == 0 ? "ALL TESTS PASSED" : "FAILURES: \(failures)")
    exit(failures == 0 ? 0 : 1)
}
if let iconPath = LaunchArgs.value(prefix: "--render-icon=") {
    _ = NSApplication.shared
    NSApp.appearance = NSAppearance(named: .aqua)
    let ok = MainActor.assumeIsolated { SynthIconRenderer.writePNG(to: iconPath, size: 1024) }
    if ok {
        print("ICON_OK \(iconPath)")
        exit(0)
    } else {
        print("ICON_FAIL")
        exit(1)
    }
}
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.appearance = NSAppearance(named: .aqua)
app.run()

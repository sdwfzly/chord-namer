import AppKit
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    private let model = AppModel()
    private var window: NSWindow!
    private var hostingView: NSHostingView<ContentView>!
    private var userResized = false
    private var lastFitHeight: CGFloat = 0

    func applicationDidFinishLaunching(_ notification: Notification) {
        if let demo = LaunchArgs.demoNotes {
            model.setUI(demo)
        }
        // Optional second chord shown shortly after launch (exercise live staff updates).
        if let demo2 = LaunchArgs.demoNotes2 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
                self?.model.setUI(demo2)
            }
        }
        let width = ContentView.contentWidth
        hostingView = NSHostingView(rootView: ContentView(model: model, revision: model.revision))
        hostingView.frame = NSRect(x: 0, y: 0, width: width, height: 600)
        let height = ContentView.fittedHeight(model: model, revision: model.revision, width: width)
        lastFitHeight = height

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: width, height: height),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Chord Namer"
        window.appearance = NSAppearance(named: .aqua)
        window.contentMinSize = NSSize(width: width, height: 0)
        window.delegate = self
        window.backgroundColor = NSColor(srgbRed: 242.0 / 255.0, green: 242.0 / 255.0, blue: 242.0 / 255.0, alpha: 1.0)
        window.contentView = hostingView
        window.center()
        window.makeKeyAndOrderFront(nil)

        model.onChange = { [weak self] in
            guard let self = self else { return }
            self.hostingView.rootView = ContentView(model: self.model, revision: self.model.revision)
            self.refitHeightIfNeeded()
        }
        setupMainMenu()
        model.startMidi()
        NSApp.activate(ignoringOtherApps: true)

        if let path = LaunchArgs.capturePath {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak self] in
                self?.captureAndExit(path: path)
            }
        }
    }

    /// Keep the window exactly as tall as its content until the user resizes it himself.
    private func refitHeightIfNeeded() {
        guard !userResized, let window = window else { return }
        let width = window.contentLayoutRect.width
        let height = ContentView.fittedHeight(model: model, revision: model.revision, width: width)
        guard abs(height - lastFitHeight) > 0.5 else { return }
        lastFitHeight = height
        window.setContentSize(NSSize(width: width, height: height))
    }

    func windowDidEndLiveResize(_ notification: Notification) {
        userResized = true
    }

    private func setupMainMenu() {
        let mainMenu = NSMenu()
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 Chord Namer", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "隐藏 Chord Namer", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "退出 Chord Namer", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu
        NSApp.mainMenu = mainMenu
    }

    private func captureAndExit(path: String) {
        guard let view = window.contentView else {
            print("CAPTURE_FAIL no view")
            NSApp.terminate(nil)
            return
        }
        view.layoutSubtreeIfNeeded()
        view.displayIfNeeded()
        let bounds = view.bounds
        guard let rep = view.bitmapImageRepForCachingDisplay(in: bounds) else {
            print("CAPTURE_FAIL no bitmap")
            NSApp.terminate(nil)
            return
        }
        view.cacheDisplay(in: bounds, to: rep)
        if let data = rep.representation(using: .png, properties: [:]) {
            let url = URL(fileURLWithPath: path)
            try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            do {
                try data.write(to: url)
                print("CAPTURE_OK \(path)")
            } catch {
                print("CAPTURE_FAIL \(error)")
            }
        }
        NSApp.terminate(nil)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

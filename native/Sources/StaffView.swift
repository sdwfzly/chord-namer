import SwiftUI
import WebKit
import Foundation

/// Grand staff rendered by the bundled VexFlow build inside a small WKWebView
/// (same drawing code as the web app: brace, clefs, shared stem, ledger lines,
/// accidentals, displaced seconds, blue lowest notehead).
struct StaffView: NSViewRepresentable {
    let result: Recognition

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeNSView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = context.coordinator
        webView.setValue(false, forKey: "drawsBackground")
        webView.allowsBackForwardNavigationGestures = false
        context.coordinator.webView = webView
        context.coordinator.load()
        context.coordinator.setPayload(payloadJSON(), in: webView)
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        context.coordinator.setPayload(payloadJSON(), in: webView)
    }

    /// Notes for VexFlow: midi, spelled name, accidental count, clef, lowest-note flag.
    private func payloadJSON() -> String {
        let midis = result.midiNotes
        var notes: [[String: Any]] = []
        for midi in midis {
            let info = ChordCore.spelledInfo(midi: midi, result: result)
            guard let pos = ChordCore.staffPosition(midi: midi, spelling: info.name) else { continue }
            notes.append([
                "midi": midi,
                "name": info.name,
                "acc": pos.acc,
                "clef": pos.clef,
                "isBassNote": midi == midis[0]
            ])
        }
        let payload: [String: Any] = ["notes": notes]
        if let data = try? JSONSerialization.data(withJSONObject: payload, options: []),
           let json = String(data: data, encoding: .utf8) {
            return json
        }
        return "{\"notes\":[]}"
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        weak var webView: WKWebView?
        private var loaded = false
        private var pending: String?
        private var lastApplied: String?

        func load() {
            guard let webView = webView else { return }
            guard let url = Bundle.main.url(forResource: "staff", withExtension: "html") else {
                print("STAFF_FAIL staff.html missing in bundle")
                return
            }
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }

        func setPayload(_ json: String, in webView: WKWebView) {
            webView.navigationDelegate = self
            self.webView = webView
            pending = json
            applyIfReady()
        }

        /// Render after the page finished loading; SwiftUI may push payloads before that.
        private func applyIfReady() {
            guard loaded, let webView = webView, let json = pending, json != lastApplied else { return }
            lastApplied = json
            let js = "window.renderChord(\(json));"
            webView.evaluateJavaScript(js) { _, error in
                if let error = error {
                    print("STAFF_JS_ERROR \(error)")
                }
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            loaded = true
            lastApplied = nil
            applyIfReady()
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            print("STAFF_LOAD_FAIL \(error)")
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            print("STAFF_LOAD_FAIL \(error)")
        }
    }
}

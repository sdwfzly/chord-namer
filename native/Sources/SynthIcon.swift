import SwiftUI
import AppKit

/// Light-blue rounded-square app/header icon with a clean vector synthesizer:
/// white chassis, dark screen with an oscillator wave, three knobs and a mini keyboard.
/// Everything is drawn with Canvas/Path so it stays sharp at any size (46 pt header, 1024 px icon).
struct SynthIconView: View {
    /// When true, leaves the same white margin around the rounded square as the app icon PNG.
    var padded: Bool = false

    var body: some View {
        Canvas { context, size in
            draw(context: &context, size: size)
        }
    }

    private func draw(context: inout GraphicsContext, size: CGSize) {
        let side = min(size.width, size.height)
        let outer = CGPoint(x: (size.width - side) / 2, y: (size.height - side) / 2)
        let inset = padded ? side * 0.074 : 0
        let boxSide = side - inset * 2
        let boxOrigin = CGPoint(x: outer.x + inset, y: outer.y + inset)
        let k = boxSide / 100

        func P(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: boxOrigin.x + x * k, y: boxOrigin.y + y * k)
        }
        func R(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> CGRect {
            CGRect(x: boxOrigin.x + x * k, y: boxOrigin.y + y * k, width: w * k, height: h * k)
        }

        // Rounded light-blue tile (Chordie palette).
        let bgRect = CGRect(origin: boxOrigin, size: CGSize(width: boxSide, height: boxSide))
        let bgPath = Path(roundedRect: bgRect, cornerRadius: boxSide * (padded ? 0.215 : 0.23))
        context.fill(
            bgPath,
            with: .linearGradient(
                Gradient(colors: [Color(hex: 0xA8C3F6), Color(hex: 0x7DA2EA)]),
                startPoint: CGPoint(x: boxOrigin.x, y: boxOrigin.y),
                endPoint: CGPoint(x: boxOrigin.x + boxSide, y: boxOrigin.y + boxSide)
            )
        )
        context.stroke(bgPath, with: .color(Color.white.opacity(0.22)), lineWidth: max(0.5, 0.8 * k))

        // Synth chassis with a soft shadow.
        let chassis = Path(roundedRect: R(15, 27, 70, 48), cornerRadius: 9 * k)
        var shadowCtx = context
        shadowCtx.addFilter(.shadow(color: Color.black.opacity(0.18), radius: 1.3 * k, x: 0, y: 1.1 * k))
        shadowCtx.fill(chassis, with: .color(.white))
        context.stroke(chassis, with: .color(Color(hex: 0xE4ECFB)), lineWidth: max(0.4, 0.7 * k))

        // Dark screen with oscillator wave.
        context.fill(Path(roundedRect: R(20, 32.5, 24, 13), cornerRadius: 2.2 * k), with: .color(Color(hex: 0x1E2C47)))
        var wave = Path()
        let steps = 48
        for i in 0...steps {
            let t = CGFloat(i) / CGFloat(steps)
            let x: CGFloat = 22.8 + t * 18.4
            let y: CGFloat = 39 + sin(t * .pi * 4) * 3.0
            if i == 0 { wave.move(to: P(x, y)) } else { wave.addLine(to: P(x, y)) }
        }
        context.stroke(
            wave,
            with: .color(Color(hex: 0x8CC2FF)),
            style: StrokeStyle(lineWidth: max(0.85, 1.5 * k), lineCap: .round, lineJoin: .round)
        )

        // Three knobs with white indicator ticks.
        let knobs: [(CGFloat, CGFloat, CGFloat)] = [(57.2, 39, -55), (67.4, 39, 5), (77.6, 39, 62)]
        for (cx, cy, deg) in knobs {
            let r: CGFloat = 4.9
            let c = P(cx, cy)
            let circle = Path(ellipseIn: CGRect(x: c.x - r * k, y: c.y - r * k, width: 2 * r * k, height: 2 * r * k))
            context.fill(circle, with: .color(Color(hex: 0x26344F)))
            let rad = deg * .pi / 180
            var tick = Path()
            tick.move(to: CGPoint(x: c.x + cos(rad) * 1.0 * k, y: c.y + sin(rad) * 1.0 * k))
            tick.addLine(to: CGPoint(x: c.x + cos(rad) * 3.5 * k, y: c.y + sin(rad) * 3.5 * k))
            context.stroke(
                tick,
                with: .color(.white),
                style: StrokeStyle(lineWidth: max(0.75, 1.3 * k), lineCap: .round)
            )
        }

        // Mini keyboard: dark groove, 8 white keys and 5 black keys (C–C octave).
        let keyboard = SideSize.whiteKeys
        let compact = k < 0.62
        let keysX0: CGFloat = 22
        let keysW: CGFloat = 56
        let whiteCount = keyboard.count
        let ww = keysW / CGFloat(whiteCount)
        let gap: CGFloat = compact ? 1.1 : 0.8
        let keyGap: CGFloat = compact ? 0.45 : 0.8

        context.fill(Path(roundedRect: R(20, 52, 60, 17), cornerRadius: 2.8 * k), with: .color(Color(hex: 0x1E2C47)))
        if compact {
            // At tiny sizes draw fewer, chunkier keys so the keyboard still reads clearly.
            let compactKeys: [Int] = [0, 1, 2, 3, 4]
            let cww = keysW / CGFloat(compactKeys.count)
            for i in 0..<compactKeys.count {
                let key = R(keysX0 + CGFloat(i) * cww + gap / 2, 53.5, cww - gap, 14)
                context.fill(Path(roundedRect: key, cornerRadius: 0.9 * k), with: .color(Color(hex: 0xFBFCFE)))
            }
            for i in [0, 1, 3] {
                let cx = keysX0 + CGFloat(i + 1) * cww
                let bw: CGFloat = cww * 0.56
                let black = R(cx - bw / 2, 53.5, bw, 8.4)
                context.fill(Path(roundedRect: black, cornerRadius: 0.9 * k), with: .color(Color(hex: 0x0E1728)))
            }
        } else {
            for i in 0..<whiteCount {
                let key = R(keysX0 + CGFloat(i) * ww + keyGap / 2, 53.5, ww - keyGap, 14)
                context.fill(Path(roundedRect: key, cornerRadius: 0.8 * k), with: .color(Color(hex: 0xFBFCFE)))
            }
            for i in [0, 1, 3, 4, 5] {
                let cx = keysX0 + CGFloat(i + 1) * ww
                let bw: CGFloat = 3.8
                let black = R(cx - bw / 2, 53.5, bw, 8.6)
                context.fill(Path(roundedRect: black, cornerRadius: 0.8 * k), with: .color(Color(hex: 0x0E1728)))
            }
        }
    }

    private enum SideSize {
        static let whiteKeys: [Int] = Array(0..<8)
    }
}

/// Renders the icon at 1024 px (PNG) for the app bundle icon pipeline.
enum SynthIconRenderer {
    @MainActor
    static func writePNG(to path: String, size: CGFloat = 1024) -> Bool {
        let content = SynthIconView(padded: true)
            .frame(width: size, height: size)
            .background(Color.white)
        let renderer = ImageRenderer(content: content)
        renderer.scale = 1
        renderer.proposedSize = ProposedViewSize(width: size, height: size)
        guard let cg = renderer.cgImage else { return false }
        let rep = NSBitmapImageRep(cgImage: cg)
        guard let data = rep.representation(using: .png, properties: [:]) else { return false }
        let url = URL(fileURLWithPath: path)
        do {
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            try data.write(to: url)
            return true
        } catch {
            return false
        }
    }
}

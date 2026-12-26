import SwiftUI
import AppKit

extension Color {
    init(hex: UInt, alpha: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255.0,
            green: Double((hex >> 8) & 0xFF) / 255.0,
            blue: Double(hex & 0xFF) / 255.0,
            opacity: alpha
        )
    }
}

enum Theme {
    static let bg = Color(hex: 0xF2F2F2)
    static let panel = Color.white
    static let line = Color(hex: 0xD7D7D7)
    static let text = Color(hex: 0x111111)
    static let muted = Color(hex: 0x555555)
    static let muted2 = Color(hex: 0x666666)
    static let accent = Color(hex: 0x3F7FE8)
    static let accentSoft = Color(hex: 0xDBE8FF)
    static let accentBorder = Color(hex: 0x9FBBEB)
    static let keyBlue = Color(hex: 0xA9C7F5)
    static let keyBlueBorder = Color(hex: 0x6F96D8)
    static let ok = Color(hex: 0x2E9D63)
    static let danger = Color(hex: 0xC0392B)
    static let warn = Color(hex: 0xE08A00)
    static let chipBg = Color(hex: 0xF7F7F7)
    static let chipBorder = Color(hex: 0xD4D4D4)
    static let noteChipBg = Color(hex: 0xE4EFFF)
    static let noteChipBorder = Color(hex: 0xB3CBF0)
    static let noteChipText = Color(hex: 0x0B2A5B)
    static let scaleChipBg = Color(hex: 0xEEF4FF)
    static let scaleChipBorder = Color(hex: 0xB9CFF2)
    static let scaleChipText = Color(hex: 0x123A75)
}

struct LightButtonStyle: ButtonStyle {
    var small: Bool = false
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: small ? 13 : 14, weight: .regular))
            .foregroundColor(Theme.text)
            .padding(.horizontal, small ? 11 : 14)
            .padding(.vertical, small ? 6 : 8)
            .background(
                RoundedRectangle(cornerRadius: small ? 7 : 8)
                    .fill(configuration.isPressed ? Theme.accentSoft : Color.white)
            )
            .overlay(
                RoundedRectangle(cornerRadius: small ? 7 : 8)
                    .stroke(Color(hex: 0xC9C9C9), lineWidth: 1)
            )
    }
}

struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? 800
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0 && x + size.width > maxWidth {
                x = 0
                y += rowHeight + spacing
                rowHeight = 0
            }
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
        return CGSize(width: maxWidth, height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX && x - bounds.minX + size.width > bounds.width {
                x = bounds.minX
                y += rowHeight + spacing
                rowHeight = 0
            }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            rowHeight = max(rowHeight, size.height)
        }
    }
}

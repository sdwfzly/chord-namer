import SwiftUI
import AppKit

// MARK: - Chord name (rich typography)

struct ChordNameView: View {
    let result: Recognition

    var body: some View {
        GeometryReader { geo in
            let size = fitFontSize(name: result.name, maxWidth: geo.size.width)
            let parts = ChordCore.splitChordName(result.name)
            HStack(alignment: .lastTextBaseline, spacing: 0) {
                if result.kind == .chord && !parts.segments.isEmpty {
                    ForEach(Array(parts.segments.enumerated()), id: \.offset) { _, seg in
                        if seg.role == "tensions" {
                            Text(seg.text)
                                .font(.system(size: size * 0.6, weight: .bold))
                                .baselineOffset(size * 0.26)
                                .foregroundColor(.black)
                        } else {
                            Text(seg.text)
                                .font(.system(size: size, weight: .heavy))
                                .foregroundColor(.black)
                        }
                    }
                } else if !result.name.isEmpty {
                    Text(result.name)
                        .font(.system(size: size, weight: .heavy))
                        .foregroundColor(.black)
                }
            }
            .lineLimit(1)
            .fixedSize(horizontal: true, vertical: false)
            .frame(width: geo.size.width, alignment: .center)
        }
        .frame(height: 126)
    }

    private func fitFontSize(name: String, maxWidth: CGFloat) -> CGFloat {
        guard !name.isEmpty else { return 108 }
        let target = max(60, maxWidth)
        var size: CGFloat = 108
        while size > 32 {
            let font = NSFont.systemFont(ofSize: size, weight: .heavy)
            let width = (name as NSString).size(withAttributes: [.font: font]).width
            if width <= target { break }
            size -= 2
        }
        return size
    }
}

// MARK: - Piano keyboard

struct PianoView: View {
    let downNotes: Set<Int>
    let onTap: (Int) -> Void

    private let lowMidi = 21   // A0
    private let highMidi = 108 // C8
    private let whitePcs: Set<Int> = [0, 2, 4, 5, 7, 9, 11]
    private let blackPcs: Set<Int> = [1, 3, 6, 8, 10]

    private var whiteMidis: [Int] {
        (lowMidi...highMidi).filter { whitePcs.contains(ChordCore.pcOf($0)) }
    }

    var body: some View {
        GeometryReader { geo in
            let width = geo.size.width
            let height = geo.size.height
            let whites = whiteMidis
            let whiteW = width / CGFloat(whites.count)
            let blackW = whiteW * 0.62
            let blackH = height * 0.61
            let labelSize = max(6.5, min(10.5, whiteW * 0.42))
            let labelY = height - max(8, labelSize * 0.85)
            let blacks = computeBlackKeys(whites: whites, whiteW: whiteW, blackW: blackW, blackH: blackH)
            Canvas { context, _ in
                for (i, midi) in whites.enumerated() {
                    let rect = CGRect(x: CGFloat(i) * whiteW, y: 0, width: whiteW, height: height)
                    let isDown = downNotes.contains(midi)
                    let path = whiteKeyPath(rect: rect)
                    context.fill(path, with: .color(isDown ? Theme.keyBlue : .white))
                    context.stroke(path, with: .color(Color(hex: 0xB9B9B9)), lineWidth: 1)
                    let pc = ChordCore.pcOf(midi)
                    var label = ChordCore.noteName(pc, spelling: "sharp")
                    if pc == 0 { label += String(midi / 12 - 1) }
                    let text = Text(label)
                        .font(.system(size: labelSize, weight: .semibold))
                        .foregroundColor(isDown ? Color(hex: 0x0B2A5B) : Color(hex: 0x444444))
                    context.draw(context.resolve(text), at: CGPoint(x: rect.midX, y: labelY), anchor: .center)
                }
                for item in blacks {
                    let rect = item.frame
                    let isDown = downNotes.contains(item.midi)
                    let path = Path(roundedRect: rect, cornerRadius: min(4, blackW * 0.16))
                    context.fill(path, with: .color(isDown ? Color(hex: 0x4A86E8) : Color(hex: 0x222222)))
                    context.stroke(path, with: .color(.black), lineWidth: 0.8)
                }
            }
            .contentShape(Rectangle())
            .gesture(SpatialTapGesture().onEnded { value in
                let pt = value.location
                for item in blacks where item.frame.contains(pt) {
                    onTap(item.midi)
                    return
                }
                let idx = Int(pt.x / whiteW)
                if idx >= 0 && idx < whites.count { onTap(whites[idx]) }
            })
        }
    }

    private func whiteKeyPath(rect: CGRect) -> Path {
        let r: CGFloat = min(6, rect.width * 0.18)
        var p = Path()
        p.move(to: CGPoint(x: rect.minX, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        p.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - r))
        p.addQuadCurve(to: CGPoint(x: rect.maxX - r, y: rect.maxY), control: CGPoint(x: rect.maxX, y: rect.maxY))
        p.addLine(to: CGPoint(x: rect.minX + r, y: rect.maxY))
        p.addQuadCurve(to: CGPoint(x: rect.minX, y: rect.maxY - r), control: CGPoint(x: rect.minX, y: rect.maxY))
        p.closeSubpath()
        return p
    }

    private func computeBlackKeys(whites: [Int], whiteW: CGFloat, blackW: CGFloat, blackH: CGFloat) -> [(midi: Int, frame: CGRect)] {
        var result: [(midi: Int, frame: CGRect)] = []
        for midi in lowMidi...highMidi where blackPcs.contains(ChordCore.pcOf(midi)) {
            var prev = midi - 1
            while prev >= lowMidi && !whitePcs.contains(ChordCore.pcOf(prev)) { prev -= 1 }
            guard let idx = whites.firstIndex(of: prev) else { continue }
            let centerX = CGFloat(idx + 1) * whiteW
            let rect = CGRect(x: centerX - blackW / 2, y: 0, width: blackW, height: blackH)
            result.append((midi, rect))
        }
        return result
    }
}

// MARK: - Main content

struct ContentView: View {
    let model: AppModel
    let revision: Int

    /// 88 键 = 52 个白键，每键理想宽 22pt；再加上两侧内边距（卡片 18×2 + 页面 20×2）。
    static let keyboardWidth: CGFloat = 52 * 22
    static let contentWidth: CGFloat = keyboardWidth + 36 + 40

    /// 窗口内容紧贴控件所需的高度（按给定宽度排版后取理想高度）。
    static func fittedHeight(model: AppModel, revision: Int, width: CGFloat) -> CGFloat {
        let probe = NSHostingView(
            rootView: ContentView(model: model, revision: revision)
                .fixedSize(horizontal: false, vertical: true)
        )
        probe.frame = NSRect(x: 0, y: 0, width: width, height: 100)
        probe.layoutSubtreeIfNeeded()
        return ceil(probe.fittingSize.height)
    }

    var body: some View {
        let res = model.recognized()
        ZStack(alignment: .topLeading) {
            Theme.bg
            VStack(alignment: .leading, spacing: 14) {
                header
                if let msg = model.statusMessage {
                    statusRow(msg)
                }
                heroCard(res)
                keyboardCard(res)
            }
            .padding(.horizontal, 20)
            .padding(.top, 18)
            .padding(.bottom, 20)
        }
        .frame(minWidth: Self.contentWidth, maxWidth: .infinity, alignment: .topLeading)
        .background(Theme.bg)
    }

    private var header: some View {
        HStack(alignment: .center, spacing: 12) {
            SynthIconView()
                .frame(width: 46, height: 46)
                .accessibilityHidden(true)
            Text("Chord Namer")
                .font(.system(size: 20, weight: .bold))
                .foregroundColor(Theme.text)
            Spacer(minLength: 8)
            Button(action: { model.startMidi() }) {
                Text(model.connected ? "MIDI 已连接" : "连接 MIDI 键盘")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundColor(.white)
                    .padding(.horizontal, 15)
                    .padding(.vertical, 9)
                    .background(
                        RoundedRectangle(cornerRadius: 8)
                            .fill(model.connected ? Theme.ok : Theme.accent)
                    )
            }
            .buttonStyle(.plain)
            if !model.inputs.isEmpty {
                Picker("", selection: Binding<Int32?>(
                    get: { model.selectedInputID },
                    set: { model.selectedInputID = $0 }
                )) {
                    Text("全部输入设备（\(model.inputs.count)）").tag(Optional<Int32>.none)
                    ForEach(model.inputs) { input in
                        Text(input.name).tag(Optional<Int32>(input.id))
                    }
                }
                .labelsHidden()
                .pickerStyle(.menu)
                .frame(width: 210)
            }
        }
    }

    private func statusRow(_ msg: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Circle().fill(Theme.warn).frame(width: 8, height: 8).padding(.top, 5)
            Text(msg)
                .font(.system(size: 13))
                .foregroundColor(Theme.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func heroCard(_ res: Recognition) -> some View {
        GeometryReader { geo in
            // Three columns: staff (left 1/4), chord name (3/8), details/chips (3/8).
            let gap: CGFloat = 22
            let staffH: CGFloat = 210
            let staffW = min(max(220, geo.size.width * 0.25), floor(staffH * 300 / 212))
            let halfW = max(180, floor((geo.size.width - staffW - gap * 2) / 2))
            HStack(alignment: .center, spacing: gap) {
                StaffView(result: res)
                    .frame(width: staffW, height: staffH)
                    .accessibilityLabel(res.midiNotes.isEmpty ? "空五线谱" : "五线谱：" + res.midiNotes.map { ChordCore.spelledInfo(midi: $0, result: res).label }.joined(separator: " "))
                if res.isEmpty {
                    Color.clear.frame(width: halfW, height: staffH)
                    Color.clear.frame(width: halfW, height: staffH)
                } else {
                    ChordNameView(result: res)
                        .frame(width: halfW, height: staffH, alignment: .center)
                    VStack(alignment: .leading, spacing: 10) {
                        Text(res.displayDetail)
                            .font(.system(size: 14))
                            .foregroundColor(Theme.muted)
                        altChips(res)
                        notesRow(res)
                    }
                    .frame(width: halfW, height: staffH, alignment: .center)
                }
            }
            .frame(width: geo.size.width, height: staffH, alignment: .leading)
        }
        .frame(height: 210)
        .padding(.horizontal, 22)
        .padding(.vertical, 18)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Theme.panel)
                .shadow(color: Color.black.opacity(0.07), radius: 8, x: 0, y: 2)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14).stroke(Theme.line, lineWidth: 1)
        )
    }

    @ViewBuilder
    private func altChips(_ res: Recognition) -> some View {
        if !res.candidates.isEmpty {
            HStack(alignment: .top, spacing: 8) {
                Text("也可看作")
                    .font(.system(size: 12.5))
                    .foregroundColor(Theme.muted2)
                    .padding(.top, 5)
                FlowLayout(spacing: 8) {
                    ForEach(Array(res.candidates.enumerated()), id: \.offset) { _, cand in
                        let isScale = cand.kind == "scale"
                        Text(isScale ? "音阶：" + cand.name : cand.name)
                            .font(.system(size: 13.5))
                            .foregroundColor(isScale ? Theme.scaleChipText : Color(hex: 0x222222))
                            .padding(.horizontal, 11)
                            .padding(.vertical, 5)
                            .background(
                                Capsule().fill(isScale ? Theme.scaleChipBg : Theme.chipBg)
                            )
                            .overlay(
                                Capsule().stroke(isScale ? Theme.scaleChipBorder : Theme.chipBorder, lineWidth: 1)
                            )
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func notesRow(_ res: Recognition) -> some View {
        let midis = res.midiNotes
        if !midis.isEmpty {
            HStack(alignment: .center, spacing: 8) {
                Text("按下的音")
                    .font(.system(size: 12.5))
                    .foregroundColor(Theme.muted2)
                FlowLayout(spacing: 6) {
                    ForEach(Array(midis.enumerated()), id: \.offset) { index, midi in
                        let info = ChordCore.spelledInfo(midi: midi, result: res)
                        let isBass = index == 0
                        Text(info.label)
                            .font(.system(size: 13, weight: isBass ? .bold : .regular))
                            .foregroundColor(isBass ? Color(hex: 0x08224F) : Theme.noteChipText)
                            .frame(minWidth: 38)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 4)
                            .background(
                                RoundedRectangle(cornerRadius: 7)
                                    .fill(isBass ? Theme.keyBlue : Theme.noteChipBg)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 7)
                                    .stroke(isBass ? Theme.keyBlueBorder : Theme.noteChipBorder, lineWidth: 1)
                            )
                    }
                }
            }
        }
    }

    private func keyboardCard(_ res: Recognition) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 14) {
                Toggle("多选模式", isOn: Binding<Bool>(
                    get: { model.chordMode },
                    set: { model.chordMode = $0 }
                ))
                .toggleStyle(.checkbox)
                .font(.system(size: 13.5))
                .foregroundColor(Color(hex: 0x222222))
                .tint(Theme.accent)
                Toggle("显示 no5", isOn: Binding<Bool>(
                    get: { model.showNo5 },
                    set: { model.showNo5 = $0 }
                ))
                .toggleStyle(.checkbox)
                .font(.system(size: 13.5))
                .foregroundColor(Color(hex: 0x222222))
                .tint(Theme.accent)
                Spacer()
                Button("清空") { model.clearAll() }
                    .buttonStyle(LightButtonStyle(small: true))
                Button("演示和弦") { model.playDemo() }
                    .buttonStyle(LightButtonStyle(small: true))
            }
            PianoView(downNotes: Set(model.activeMidi), onTap: { midi in model.handlePianoTap(midi) })
                .frame(height: 146)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Theme.panel)
                .shadow(color: Color.black.opacity(0.06), radius: 8, x: 0, y: 2)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14).stroke(Theme.line, lineWidth: 1)
        )
    }
}

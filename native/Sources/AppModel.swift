import Foundation
import CoreMIDI
import AppKit

enum LaunchArgs {
    static func value(prefix: String) -> String? {
        for arg in CommandLine.arguments where arg.hasPrefix(prefix) {
            return String(arg.dropFirst(prefix.count))
        }
        return nil
    }

    static var capturePath: String? { value(prefix: "--capture=") }

    static var demoNotes: [Int]? {
        guard let raw = value(prefix: "--demo=") else { return nil }
        return parseDemoNotes(raw)
    }

    static var demoNotes2: [Int]? {
        guard let raw = value(prefix: "--demo2=") else { return nil }
        return parseDemoNotes(raw)
    }

    private static func parseDemoNotes(_ raw: String) -> [Int]? {
        let pcs = ChordCore.parseNotes(raw)
        guard !pcs.isEmpty else { return nil }
        var midis: [Int] = []
        var prev: Int? = nil
        for v in pcs {
            var m = v > 11 ? v : 48 + v
            if let p = prev, v <= 11 { while m <= p { m += 12 } }
            midis.append(m)
            prev = m
        }
        return midis
    }

    static var selftest: Bool { CommandLine.arguments.contains("--selftest") }
}

struct MidiInputInfo: Identifiable, Hashable {
    let id: Int32
    let name: String
}

/// Combined UI + CoreMIDI state. Re-rendered into NSHostingView via onChange.
final class AppModel: NSObject {
    var onChange: (() -> Void)?
    private(set) var revision: Int = 0

    private(set) var uiDown: Set<Int> = []
    private(set) var held: Set<Int> = []
    private(set) var sustained: Set<Int> = []
    private(set) var sustainOn: Bool = false
    private(set) var inputs: [MidiInputInfo] = []
    private(set) var statusMessage: String? = nil
    private(set) var connected: Bool = false

    var selectedInputID: Int32? = nil {
        didSet { if selectedInputID != oldValue { notify() } }
    }
    var chordMode: Bool = false {
        didSet { if chordMode != oldValue { notify() } }
    }
    var showNo5: Bool = false {
        didSet { if showNo5 != oldValue { notify() } }
    }

    private let demos: [[Int]] = [
        [0, 4, 7], [0, 4, 7, 9], [0, 4, 7, 11], [0, 4, 7, 10, 2],
        [0, 4, 7, 10, 2, 5], [0, 4, 7, 10, 2, 5, 9], [0, 4, 7, 10, 3],
        [0, 4, 7, 10, 1, 8], [0, 4, 7, 11, 2, 6], [0, 3, 6, 10], [4, 7, 0], [0, 4, 11]
    ]
    private var demoIndex = 0

    private var client = MIDIClientRef()
    private var inputPort = MIDIPortRef()
    private var connectedSources: [MIDIEndpointRef] = []
    private var midiStarted = false

    var activeMidi: [Int] {
        Array(uiDown.union(held).union(sustained)).sorted()
    }

    func recognized() -> Recognition {
        ChordCore.recognizeMidi(activeMidi, spelling: "auto", showNo5: showNo5, maxCandidates: 8)
    }

    private func notify() {
        revision += 1
        DispatchQueue.main.async { [weak self] in self?.onChange?() }
    }

    // MARK: UI actions

    func handlePianoTap(_ midi: Int) {
        let flags = NSEvent.modifierFlags
        let additive = chordMode || flags.contains(.control) || flags.contains(.shift) || flags.contains(.command)
        if additive {
            if uiDown.contains(midi) { uiDown.remove(midi) } else { uiDown.insert(midi) }
        } else {
            if uiDown.count == 1 && uiDown.contains(midi) {
                uiDown.remove(midi)
            } else {
                uiDown = [midi]
            }
        }
        notify()
    }

    func setUI(_ notes: [Int]) {
        uiDown = Set(notes)
        notify()
    }

    func clearAll() {
        uiDown.removeAll()
        held.removeAll()
        sustained.removeAll()
        notify()
    }

    func playDemo() {
        let pcs = demos[demoIndex % demos.count]
        demoIndex += 1
        var midis: [Int] = []
        var prev: Int? = nil
        for pc in pcs {
            var m = 48 + pc
            if let p = prev { while m <= p { m += 12 } }
            midis.append(m)
            prev = m
        }
        uiDown = Set(midis)
        notify()
    }

    // MARK: CoreMIDI

    func startMidi() {
        if !midiStarted {
            midiStarted = true
            var status = MIDIClientCreateWithBlock("Chord Namer MIDI" as CFString, &client) { [weak self] notification in
                let msg = notification.pointee.messageID
                if msg == .msgSetupChanged || msg == .msgObjectAdded || msg == .msgObjectRemoved {
                    DispatchQueue.main.async { self?.refreshSources() }
                }
            }
            if status != noErr {
                statusMessage = "MIDI 客户端创建失败（\(status)）"
                notify()
                return
            }
            status = MIDIInputPortCreateWithBlock(client, "Chord Namer Input" as CFString, &inputPort) { [weak self] packetList, srcConnRefCon in
                self?.handlePacketList(packetList, srcConnRefCon: srcConnRefCon)
            }
            if status != noErr {
                statusMessage = "MIDI 输入端口创建失败（\(status)）"
                notify()
                return
            }
        }
        refreshSources()
    }

    func refreshSources() {
        guard inputPort != 0 else { return }
        let count = MIDIGetNumberOfSources()
        var infos: [MidiInputInfo] = []
        var endpoints: [MIDIEndpointRef] = []
        for i in 0..<count {
            let ep = MIDIGetSource(i)
            guard ep != 0 else { continue }
            let uid = uniqueID(of: ep)
            let name = displayName(of: ep) ?? "MIDI 输入设备"
            infos.append(MidiInputInfo(id: uid, name: name))
            endpoints.append(ep)
        }
        for src in connectedSources {
            MIDIPortDisconnectSource(inputPort, src)
        }
        connectedSources = []
        for ep in endpoints {
            let uid = uniqueID(of: ep)
            let refCon = uid > 0 ? UnsafeMutableRawPointer(bitPattern: Int(uid)) : nil
            MIDIPortConnectSource(inputPort, ep, refCon)
            connectedSources.append(ep)
        }
        inputs = infos
        connected = !infos.isEmpty
        if let sel = selectedInputID, !infos.contains(where: { $0.id == sel }) {
            selectedInputID = nil
        }
        if infos.isEmpty {
            statusMessage = "未检测到 MIDI 输入设备。把 MODX M 用 USB 连上并开机后会自动识别；也可以直接用鼠标点琴键。"
        } else if statusMessage != nil && statusMessage!.hasPrefix("未检测到") {
            statusMessage = nil
        }
        notify()
    }

    private func uniqueID(of endpoint: MIDIEndpointRef) -> Int32 {
        var uid: MIDIUniqueID = 0
        if MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &uid) == noErr {
            return uid
        }
        return 0
    }

    private func displayName(of endpoint: MIDIEndpointRef) -> String? {
        for key in [kMIDIPropertyDisplayName, kMIDIPropertyName] {
            var unmanaged: Unmanaged<CFString>?
            if MIDIObjectGetStringProperty(endpoint, key, &unmanaged) == noErr, let value = unmanaged {
                return value.takeRetainedValue() as String
            }
        }
        return nil
    }

    private func handlePacketList(_ packetList: UnsafePointer<MIDIPacketList>, srcConnRefCon: UnsafeMutableRawPointer?) {
        if let selected = selectedInputID {
            let srcUID = srcConnRefCon.map { Int32(truncatingIfNeeded: Int(bitPattern: $0)) } ?? 0
            if srcUID != selected { return }
        }
        let numPackets = Int(packetList.pointee.numPackets)
        var packet = packetList.pointee.packet
        var packets: [[UInt8]] = []
        for _ in 0..<numPackets {
            let length = Int(packet.length)
            let bytes: [UInt8] = withUnsafeBytes(of: &packet.data) { raw in
                Array(raw.prefix(min(length, raw.count)))
            }
            if !bytes.isEmpty { packets.append(bytes) }
            packet = MIDIPacketNext(&packet).pointee
        }
        guard !packets.isEmpty else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            var h = self.held
            var s = self.sustained
            var on = self.sustainOn
            var changed = false
            for bytes in packets {
                guard bytes.count >= 2, (bytes[0] & 0x80) != 0 else { continue }
                let kind = bytes[0] & 0xF0
                let slice: [UInt8] = (kind == 0xC0 || kind == 0xD0) ? Array(bytes.prefix(2)) : Array(bytes.prefix(3))
                if ChordCore.applyMidiState(held: &h, sustained: &s, sustainOn: &on, data: slice) {
                    changed = true
                }
            }
            if changed {
                self.held = h
                self.sustained = s
                self.sustainOn = on
                self.notify()
            }
        }
    }
}

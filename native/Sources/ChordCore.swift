import Foundation

// MARK: - Data models

struct ChordTemplate {
    let display: String
    var aliases: [String] = []
    var alt: String? = nil
    let intervals: [Int]
    let score: Double
    let essential: [Int]
    var omit: [Int: Double] = [:]
}

struct ScaleTemplate {
    let id: String
    let name: String
    let intervals: [Int]
    var family: String? = nil
    var symmetric: Bool = false
}

struct NameSegment: Hashable {
    let text: String
    let role: String
}

struct SplitName {
    var root: String = ""
    var quality: String = ""
    var tensions: String = ""
    var bass: String? = nil
    var segments: [NameSegment] = []
}

struct Candidate: Hashable {
    let name: String
    let score: Double?
    let rootName: String
    let rootPc: Int
    let kind: String
}

struct ScaleMatch: Hashable {
    let name: String
    let rootName: String
    let rootPc: Int
    let template: String
    let id: String
    let isPrimary: Bool
}

enum ResultKind: String {
    case empty, single, two, chord, unknown
}

struct Recognition {
    var name: String = "—"
    var detail: String = ""
    var kind: ResultKind = .empty
    var rootName: String = ""
    var rootPc: Int = 0
    var bassName: String = ""
    var bassPc: Int = 0
    var quality: String = ""
    var baseQuality: String = ""
    var intervals: [Int] = []
    var inversionText: String = ""
    var inverted: Bool = false
    var spellingUsed: String = "auto"
    var aliases: [String] = []
    var candidates: [Candidate] = []
    var scales: [ScaleMatch] = []
    var pcs: [Int] = []
    var midiNotes: [Int] = []
    var intervalSemitones: Int = 0
    var score: Double = 0
    var missing: [Int] = []

    var isEmpty: Bool { kind == .empty }

    /// Detail line shown under the big chord name.
    var displayDetail: String {
        switch kind {
        case .empty:
            return ""
        case .single:
            return "单音 · 再按一个音开始识别"
        case .two:
            return detail
        case .chord:
            if !inversionText.isEmpty {
                if inversionText.hasPrefix("斜线") { return inversionText }
                return "\(inversionText)（低音 \(bassName)）"
            }
            return "原位（根音 \(rootName)）"
        case .unknown:
            return detail
        }
    }
}

struct StaffPosition: Equatable {
    let midi: Int
    let clef: String
    let letter: String
    let acc: Int
    let octave: Int
    let name: String
    let step: Int
    let ledgerSteps: [Int]
    let diatonic: Int
}

struct SpelledNote {
    let name: String
    let acc: Int
    let label: String
}

struct TestResult {
    let label: String
    let passed: Bool
    let detail: String
}

// MARK: - Core

enum ChordCore {

    static let noteNamesSharp = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    static let noteNamesFlat  = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    static let noteNamesAuto  = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]

    static let letters = ["C", "D", "E", "F", "G", "A", "B"]
    static let letterPc = [0, 2, 4, 5, 7, 9, 11]

    static let intervalNamesCN: [Int: String] = [
        0: "纯一度", 1: "小二度", 2: "大二度", 3: "小三度", 4: "大三度",
        5: "纯四度", 6: "三全音", 7: "纯五度", 8: "小六度", 9: "大六度",
        10: "小七度", 11: "大七度", 12: "纯八度"
    ]

    static let pcByName: [String: Int] = [
        "C": 0, "B#": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3,
        "E": 4, "Fb": 4, "F": 5, "E#": 5, "F#": 6, "Gb": 6, "G": 7,
        "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11, "Cb": 11
    ]

    static let extraPenalty: Double = 6
    static let inversionPenalty: Double = 4

    static let chordTemplates: [ChordTemplate] = [
        ChordTemplate(display: "", intervals: [0, 4, 7], score: 100, essential: [0, 4]),
        ChordTemplate(display: "m", intervals: [0, 3, 7], score: 100, essential: [0, 3]),
        ChordTemplate(display: "dim", aliases: ["°"], intervals: [0, 3, 6], score: 92, essential: [0, 3]),
        ChordTemplate(display: "aug", aliases: ["+"], intervals: [0, 4, 8], score: 92, essential: [0, 4]),
        ChordTemplate(display: "sus2", intervals: [0, 2, 7], score: 90, essential: [0, 2]),
        ChordTemplate(display: "sus4", intervals: [0, 5, 7], score: 92, essential: [0, 5]),
        ChordTemplate(display: "5", intervals: [0, 7], score: 55, essential: [0, 7]),
        ChordTemplate(display: "6", intervals: [0, 4, 7, 9], score: 97, essential: [0, 4]),
        ChordTemplate(display: "m6", intervals: [0, 3, 7, 9], score: 97, essential: [0, 3]),
        ChordTemplate(display: "6/9", aliases: ["69"], intervals: [0, 4, 7, 9, 2], score: 96, essential: [0, 4], omit: [9: 3]),
        ChordTemplate(display: "m6/9", intervals: [0, 3, 7, 9, 2], score: 96, essential: [0, 3], omit: [9: 3]),
        ChordTemplate(display: "7", intervals: [0, 4, 7, 10], score: 100, essential: [0, 4]),
        ChordTemplate(display: "maj7", aliases: ["Δ7", "M7"], intervals: [0, 4, 7, 11], score: 100, essential: [0, 4]),
        ChordTemplate(display: "m7", intervals: [0, 3, 7, 10], score: 100, essential: [0, 3]),
        ChordTemplate(display: "mM7", aliases: ["m(maj7)"], intervals: [0, 3, 7, 11], score: 97, essential: [0, 3]),
        ChordTemplate(display: "dim7", aliases: ["°7"], intervals: [0, 3, 6, 9], score: 96, essential: [0, 3]),
        ChordTemplate(display: "m7b5", aliases: ["ø7"], intervals: [0, 3, 6, 10], score: 96, essential: [0, 3]),
        ChordTemplate(display: "aug7", aliases: ["7#5"], intervals: [0, 4, 8, 10], score: 96, essential: [0, 4]),
        ChordTemplate(display: "7b5", intervals: [0, 4, 6, 10], score: 96, essential: [0, 4]),
        ChordTemplate(display: "maj7#5", intervals: [0, 4, 8, 11], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7sus4", intervals: [0, 5, 7, 10], score: 94, essential: [0, 5]),
        ChordTemplate(display: "dimM7", intervals: [0, 3, 6, 11], score: 90, essential: [0, 3]),
        ChordTemplate(display: "9", intervals: [0, 4, 7, 10, 2], score: 100, essential: [0, 4]),
        ChordTemplate(display: "maj9", aliases: ["Δ9", "M9"], intervals: [0, 4, 7, 11, 2], score: 100, essential: [0, 4]),
        ChordTemplate(display: "m9", intervals: [0, 3, 7, 10, 2], score: 100, essential: [0, 3]),
        ChordTemplate(display: "mM9", intervals: [0, 3, 7, 11, 2], score: 95, essential: [0, 3]),
        ChordTemplate(display: "7b9", intervals: [0, 4, 7, 10, 1], score: 98, essential: [0, 4]),
        ChordTemplate(display: "7#9", intervals: [0, 4, 7, 10, 3], score: 98, essential: [0, 4]),
        ChordTemplate(display: "7#11", intervals: [0, 4, 7, 10, 6], score: 96, essential: [0, 4]),
        ChordTemplate(display: "7b5b9", intervals: [0, 4, 6, 10, 1], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7b9#11", intervals: [0, 4, 7, 10, 1, 6], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7b9b13", intervals: [0, 4, 7, 10, 1, 8], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7#9b13", intervals: [0, 4, 7, 10, 3, 8], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7b13", intervals: [0, 4, 7, 10, 8], score: 95, essential: [0, 4], omit: [7: 2.5]),
        ChordTemplate(display: "7#5b9", intervals: [0, 4, 8, 10, 1], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7#5#9", intervals: [0, 4, 8, 10, 3], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7b5#9", intervals: [0, 4, 6, 10, 3], score: 94, essential: [0, 4]),
        ChordTemplate(display: "7#9#11", intervals: [0, 4, 7, 10, 3, 6], score: 94, essential: [0, 4]),
        ChordTemplate(display: "9#11", intervals: [0, 4, 7, 10, 2, 6], score: 97, essential: [0, 4]),
        ChordTemplate(display: "9sus4", intervals: [0, 5, 7, 10, 2], score: 95, essential: [0, 5]),
        ChordTemplate(display: "add9", intervals: [0, 4, 7, 2], score: 96, essential: [0, 4]),
        ChordTemplate(display: "madd9", intervals: [0, 3, 7, 2], score: 96, essential: [0, 3]),
        ChordTemplate(display: "maj7#11", intervals: [0, 4, 7, 11, 6], score: 96, essential: [0, 4]),
        ChordTemplate(display: "maj9#11", intervals: [0, 4, 7, 11, 2, 6], score: 97, essential: [0, 4]),
        ChordTemplate(display: "11", intervals: [0, 4, 7, 10, 2, 5], score: 98, essential: [0, 4], omit: [2: 2]),
        ChordTemplate(display: "m11", intervals: [0, 3, 7, 10, 2, 5], score: 98, essential: [0, 3], omit: [2: 2]),
        ChordTemplate(display: "maj11", aliases: ["Δ11", "M11"], intervals: [0, 4, 7, 11, 2, 5], score: 98, essential: [0, 4], omit: [2: 2]),
        ChordTemplate(display: "mM11", intervals: [0, 3, 7, 11, 2, 5], score: 94, essential: [0, 3], omit: [2: 2]),
        ChordTemplate(display: "7add11", intervals: [0, 4, 7, 10, 5], score: 93, essential: [0, 4]),
        ChordTemplate(display: "m7add11", intervals: [0, 3, 7, 10, 5], score: 93, essential: [0, 3]),
        ChordTemplate(display: "maj7add11", intervals: [0, 4, 7, 11, 5], score: 93, essential: [0, 4]),
        ChordTemplate(display: "add11", intervals: [0, 4, 7, 5], score: 96, essential: [0, 4]),
        ChordTemplate(display: "madd11", intervals: [0, 3, 7, 5], score: 96, essential: [0, 3]),
        ChordTemplate(display: "add#11", intervals: [0, 4, 7, 6], score: 97, essential: [0, 4]),
        ChordTemplate(display: "13", intervals: [0, 4, 7, 10, 2, 5, 9], score: 100, essential: [0, 4], omit: [2: 1.2, 5: 0.6]),
        ChordTemplate(display: "maj13", aliases: ["Δ13", "M13"], intervals: [0, 4, 7, 11, 2, 5, 9], score: 100, essential: [0, 4], omit: [2: 1.2, 5: 0.6]),
        ChordTemplate(display: "m13", intervals: [0, 3, 7, 10, 2, 5, 9], score: 100, essential: [0, 3], omit: [2: 1.2, 5: 0.6]),
        ChordTemplate(display: "13sus4", intervals: [0, 5, 7, 10, 2, 9], score: 96, essential: [0, 5], omit: [2: 1]),
    ]

    static let scaleTemplates: [ScaleTemplate] = [
        ScaleTemplate(id: "ionian", name: "伊奥尼亚 Ionian", intervals: [0, 2, 4, 5, 7, 9, 11], family: "diatonic"),
        ScaleTemplate(id: "dorian", name: "多利亚 Dorian", intervals: [0, 2, 3, 5, 7, 9, 10], family: "diatonic"),
        ScaleTemplate(id: "phrygian", name: "弗里吉亚 Phrygian", intervals: [0, 1, 3, 5, 7, 8, 10], family: "diatonic"),
        ScaleTemplate(id: "lydian", name: "利底亚 Lydian", intervals: [0, 2, 4, 6, 7, 9, 11], family: "diatonic"),
        ScaleTemplate(id: "mixolydian", name: "混合利底亚 Mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10], family: "diatonic"),
        ScaleTemplate(id: "aeolian", name: "爱奥利亚 Aeolian", intervals: [0, 2, 3, 5, 7, 8, 10], family: "diatonic"),
        ScaleTemplate(id: "locrian", name: "洛克里亚 Locrian", intervals: [0, 1, 3, 5, 6, 8, 10], family: "diatonic"),
        ScaleTemplate(id: "melodic_minor", name: "旋律小调", intervals: [0, 2, 3, 5, 7, 9, 11], family: "melodic_minor"),
        ScaleTemplate(id: "dorian_b2", name: "Dorian b2", intervals: [0, 1, 3, 5, 7, 9, 10], family: "melodic_minor"),
        ScaleTemplate(id: "lydian_augmented", name: "Lydian augmented", intervals: [0, 2, 4, 6, 8, 9, 11], family: "melodic_minor"),
        ScaleTemplate(id: "lydian_dominant", name: "Lydian dominant（利底亚属）", intervals: [0, 2, 4, 6, 7, 9, 10], family: "melodic_minor"),
        ScaleTemplate(id: "mixolydian_b6", name: "Mixolydian b6", intervals: [0, 2, 4, 5, 7, 8, 10], family: "melodic_minor"),
        ScaleTemplate(id: "locrian_nat2", name: "Locrian ♮2", intervals: [0, 2, 3, 5, 6, 8, 10], family: "melodic_minor"),
        ScaleTemplate(id: "alt", name: "Alt 变化音阶", intervals: [0, 1, 3, 4, 6, 8, 10], family: "melodic_minor"),
        ScaleTemplate(id: "harmonic_minor", name: "和声小调", intervals: [0, 2, 3, 5, 7, 8, 11], family: "harmonic_minor"),
        ScaleTemplate(id: "phrygian_dominant", name: "弗里吉亚属 Phrygian dominant", intervals: [0, 1, 4, 5, 7, 8, 10], family: "harmonic_minor"),
        ScaleTemplate(id: "harmonic_major", name: "和声大调", intervals: [0, 2, 4, 5, 7, 8, 11]),
        ScaleTemplate(id: "bebop_dominant", name: "Bebop dominant", intervals: [0, 2, 4, 5, 7, 9, 10, 11]),
        ScaleTemplate(id: "bebop_major", name: "Bebop major", intervals: [0, 2, 4, 5, 7, 8, 9, 11]),
        ScaleTemplate(id: "major_pentatonic", name: "大调五声音阶", intervals: [0, 2, 4, 7, 9], family: "pentatonic"),
        ScaleTemplate(id: "minor_pentatonic", name: "小调五声音阶", intervals: [0, 3, 5, 7, 10], family: "pentatonic"),
        ScaleTemplate(id: "minor_blues", name: "小调布鲁斯音阶", intervals: [0, 3, 5, 6, 7, 10], family: "blues"),
        ScaleTemplate(id: "major_blues", name: "大调布鲁斯音阶", intervals: [0, 2, 3, 4, 7, 9], family: "blues"),
        ScaleTemplate(id: "whole_tone", name: "全音音阶", intervals: [0, 2, 4, 6, 8, 10], symmetric: true),
        ScaleTemplate(id: "dim_hw", name: "减音阶（半-全）", intervals: [0, 1, 3, 4, 6, 7, 9, 10], symmetric: true),
        ScaleTemplate(id: "dim_wh", name: "减音阶（全-半）", intervals: [0, 2, 3, 5, 6, 8, 9, 11], symmetric: true),
        ScaleTemplate(id: "chromatic", name: "半音阶", intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], symmetric: true),
    ]

    // MARK: Note helpers

    static func pcOf(_ midi: Int) -> Int { ((midi % 12) + 12) % 12 }

    static func noteName(_ pc: Int, spelling: String = "auto") -> String {
        let p = ((pc % 12) + 12) % 12
        switch spelling {
        case "sharp": return noteNamesSharp[p]
        case "flat": return noteNamesFlat[p]
        default: return noteNamesAuto[p]
        }
    }

    static func noteNameFromMidi(_ midi: Int, spelling: String = "auto") -> String {
        let octave = Int(floor(Double(midi) / 12.0)) - 1
        return noteName(pcOf(midi), spelling: spelling) + String(octave)
    }

    /// Returns MIDI number when an octave is given (e.g. "C4" -> 60); otherwise pitch class 0...11.
    static func parseNoteName(_ raw: String) -> Int? {
        let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let first = s.first, "ABCDEFGabcdefg".contains(first) else { return nil }
        let letter = String(first).uppercased()
        var idx = s.index(after: s.startIndex)
        var acc = ""
        while idx < s.endIndex {
            let c = s[idx]
            if c == "#" || c == "b" || c == "♯" || c == "♭" {
                acc += (c == "♯") ? "#" : (c == "♭") ? "b" : String(c)
                idx = s.index(after: idx)
            } else { break }
        }
        let rest = String(s[idx...])
        guard let pc = pcByName[letter + acc] else { return nil }
        if rest.isEmpty { return pc }
        guard let oct = Int(rest) else { return nil }
        return (oct + 1) * 12 + pc
    }

    static func parseNotes(_ input: String) -> [Int] {
        let separators = CharacterSet(charactersIn: " \t\n,，;")
        let parts = input.components(separatedBy: separators).filter { !$0.isEmpty }
        return parts.compactMap { parseNoteName($0) }
    }

    static func parseRootName(_ name: String) -> (letterIdx: Int, acc: Int) {
        let chars = Array(name)
        guard let first = chars.first, let idx = letters.firstIndex(of: String(first)) else { return (0, 0) }
        var acc = 0
        for c in chars.dropFirst() {
            if c == "#" { acc += 1 } else if c == "b" { acc -= 1 }
        }
        return (idx, acc)
    }

    // MARK: Scoring helpers

    static func fifthInterval(_ tpl: ChordTemplate) -> Int {
        if tpl.intervals.contains(7) { return 7 }
        if tpl.intervals.contains(8) { return 8 }
        if tpl.intervals.contains(6) { return 6 }
        return -1
    }

    static func missingCost(_ tpl: ChordTemplate, _ iv: Int) -> Double {
        if let custom = tpl.omit[iv] { return custom }
        if iv == 0 { return .infinity }
        if tpl.essential.contains(iv) { return 9 }
        let fifthIv = fifthInterval(tpl)
        if iv == fifthIv && iv != -1 {
            return tpl.intervals.count >= 4 ? 1.5 : 3
        }
        if iv == 10 || iv == 11 { return 5 }
        return 3.5
    }

    static func inversionLabel(rootPc: Int, bassPc: Int, tpl: ChordTemplate) -> (inverted: Bool, text: String) {
        if bassPc == rootPc { return (false, "") }
        let rel = (bassPc - rootPc + 12) % 12
        if !tpl.intervals.contains(rel) {
            return (true, "斜线和弦（低音 \(noteName(bassPc)) 不是和弦音）")
        }
        let order = tpl.intervals.sorted()
        let idx = order.firstIndex(of: rel) ?? 0
        let cn = ["", "第一转位", "第二转位", "第三转位", "第四转位", "第五转位"]
        return (true, idx < cn.count ? cn[idx] : "转位")
    }

    static func isAltDominant(_ intervals: [Int]) -> Bool {
        guard intervals.contains(4), intervals.contains(10) else { return false }
        var altered = 0
        if intervals.contains(1) { altered += 1 }
        if intervals.contains(3) { altered += 1 }
        if intervals.contains(6) { altered += 1 }
        if intervals.contains(8) { altered += 1 }
        if altered >= 2 { return true }
        if intervals.contains(3) && !intervals.contains(2) { return true }
        return false
    }

    static func rootSpellingFor(_ requested: String) -> String {
        (requested == "sharp" || requested == "flat") ? requested : "auto"
    }

    static func pickDisplaySpelling(_ tpl: ChordTemplate, _ requested: String, _ rootName: String) -> String {
        if requested == "sharp" || requested == "flat" { return requested }
        if rootName.contains("b") { return "flat" }
        if rootName.contains("#") { return "sharp" }
        let q = tpl.display
        if q.range(of: "#(5|9|11)", options: .regularExpression) != nil { return "sharp" }
        if q.range(of: "b(5|9|13)", options: .regularExpression) != nil && q != "m7b5" { return "flat" }
        return "auto"
    }

    static func intervalRole(_ iv: Int, quality: String) -> (degree: Int, semis: Int)? {
        let hasSharp9 = quality.contains("#9")
        let hasSharp11 = quality.contains("#11")
        let hasFlat13 = quality.contains("b13")
        let isDim = quality.hasPrefix("dim")
        switch iv {
        case 0: return (0, 0)
        case 1: return (1, 1)
        case 2: return (1, 2)
        case 3: return hasSharp9 ? (1, 3) : (2, 3)
        case 4: return (2, 4)
        case 5: return (3, 5)
        case 6: return hasSharp11 ? (3, 6) : (4, 6)
        case 7: return (4, 7)
        case 8: return hasFlat13 ? (5, 8) : (4, 8)
        case 9: return isDim ? (6, 9) : (5, 9)
        case 10: return (6, 10)
        case 11: return (6, 11)
        default: return nil
        }
    }

    static func spellChordTone(pc: Int, rootPc: Int, rootName: String, quality: String, fallbackSpelling: String) -> SpelledNote {
        let fb = fallbackSpelling.isEmpty ? "auto" : fallbackSpelling
        let iv = ((pc - rootPc) % 12 + 12) % 12
        if let role = intervalRole(iv, quality: quality) {
            let root = parseRootName(rootName)
            let letterIdx = (root.letterIdx + role.degree) % 7
            let naturalPc = letterPc[letterIdx]
            let targetPc = (rootPc + iv) % 12
            var diff = targetPc - naturalPc
            while diff > 6 { diff -= 12 }
            while diff < -6 { diff += 12 }
            if abs(diff) <= 1 {
                let suffix = diff == 1 ? "#" : (diff == -1 ? "b" : "")
                return SpelledNote(name: letters[letterIdx] + suffix, acc: diff, label: letters[letterIdx] + suffix)
            }
        }
        let fallback = noteName(pc, spelling: fb)
        let acc = fallback.count > 1 ? (fallback.contains("#") ? 1 : -1) : 0
        return SpelledNote(name: fallback, acc: acc, label: fallback)
    }

    static func spellOctave(midi: Int, acc: Int) -> Int {
        Int(floor(Double(midi - acc) / 12.0)) - 1
    }

    // MARK: Result construction

    static func compareResults(_ a: Recognition, _ b: Recognition) -> Bool {
        if b.score != a.score { return b.score < a.score }
        if a.inverted != b.inverted { return !a.inverted }
        if a.intervals.count != b.intervals.count { return a.intervals.count < b.intervals.count }
        return a.name < b.name
    }

    static func makeResult(rootPc: Int, bassPc: Int, tpl: ChordTemplate, score: Double, missing: [Int], extra: [Int], requested: String, showNo5: Bool) -> Recognition {
        let rootSpelling = rootSpellingFor(requested)
        let rootName = noteName(rootPc, spelling: rootSpelling)
        let bassName = noteName(bassPc, spelling: rootSpelling)
        let spellingUsed = pickDisplaySpelling(tpl, requested, rootName)
        let inv = inversionLabel(rootPc: rootPc, bassPc: bassPc, tpl: tpl)
        var suffix = ""
        let fifthIv = fifthInterval(tpl)
        if showNo5 && tpl.intervals.count >= 4 && fifthIv != -1 && missing.contains(fifthIv) {
            suffix += "(no5)"
        }
        for e in tpl.essential where e != 0 && missing.contains(e) {
            suffix += (e == 3 || e == 4) ? "(no3)" : "(no\(e))"
        }
        let slash = (inv.inverted && bassPc != rootPc) ? "/" + bassName : ""
        let name = rootName + tpl.display + suffix + slash

        var aliases: [String] = []
        func addAlias(_ a: String) {
            if a.isEmpty || a == name || aliases.contains(a) { return }
            aliases.append(a)
        }
        for aq in tpl.aliases { addAlias(rootName + aq + suffix + slash) }
        if isAltDominant(tpl.intervals) { addAlias(rootName + "7alt" + slash) }

        return Recognition(
            name: name,
            kind: .chord,
            rootName: rootName,
            rootPc: rootPc,
            bassName: bassName,
            bassPc: bassPc,
            quality: tpl.display + suffix,
            baseQuality: tpl.display,
            intervals: tpl.intervals,
            inversionText: inv.text,
            inverted: inv.inverted,
            spellingUsed: spellingUsed,
            aliases: aliases,
            score: (score * 100).rounded() / 100
        )
    }

    static func twoNoteResult(pcs: [Int], bassPc: Int, spellingUsed: String) -> Recognition {
        let other = pcs[0] == bassPc ? pcs[1] : pcs[0]
        let rel = (other - bassPc + 12) % 12
        let rn = noteName(bassPc, spelling: spellingUsed)
        let on = noteName(other, spelling: spellingUsed)
        let ivName = intervalNamesCN[rel] ?? "\(rel) 半音"
        var main = ""
        var detail = ""
        if rel == 7 {
            main = rn + "5"
            detail = "强力和弦（\(rn) + \(on)，\(ivName)）"
        } else if rel == 5 {
            main = rn + "–" + on
            detail = "强力和弦（\(rn) + \(on)，\(ivName)）"
        } else if rel == 0 {
            main = rn
            detail = "同音重复"
        } else {
            main = rn + "–" + on
            detail = "\(ivName) · 暂不判定和弦性质"
        }
        return Recognition(
            name: main,
            detail: detail,
            kind: .two,
            rootName: rn,
            rootPc: bassPc,
            bassName: rn,
            bassPc: bassPc,
            spellingUsed: spellingUsed,
            pcs: pcs,
            intervalSemitones: rel
        )
    }

    // MARK: Chord name typography split

    static func splitChordName(_ name: String) -> SplitName {
        var result = SplitName()
        let raw = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if raw.isEmpty { return result }
        var main = raw
        var bassName: String? = nil
        // slash bass: last "/" followed by A-G[#b]*
        if let slashIdx = raw.lastIndex(of: "/") {
            let suffix = String(raw[raw.index(after: slashIdx)...])
            if isValidBassSuffix(suffix) {
                bassName = suffix
                main = String(raw[..<slashIdx])
            }
        }
        // root: A-G followed by #/b
        let chars = Array(main)
        guard let first = chars.first, "ABCDEFG".contains(first) else {
            result.segments = [NameSegment(text: raw, role: "plain")]
            return result
        }
        var rootEnd = 1
        while rootEnd < chars.count && (chars[rootEnd] == "#" || chars[rootEnd] == "b") { rootEnd += 1 }
        let root = String(chars[0..<rootEnd])
        result.root = root
        let rest = String(chars[rootEnd...])

        // tensions: [#b]\d+ and (no\d+); everything else is quality (baseline group)
        var tokens: [NameSegment] = []
        let restChars = Array(rest)
        var i = 0
        var currentQuality = ""
        func flushQuality() {
            if !currentQuality.isEmpty {
                tokens.append(NameSegment(text: currentQuality, role: "quality"))
                currentQuality = ""
            }
        }
        while i < restChars.count {
            let c = restChars[i]
            if (c == "#" || c == "b"), i + 1 < restChars.count, restChars[i + 1].isNumber {
                flushQuality()
                var j = i + 1
                var digits = ""
                while j < restChars.count && restChars[j].isNumber { digits.append(restChars[j]); j += 1 }
                tokens.append(NameSegment(text: String(c) + digits, role: "tensions"))
                i = j
            } else if c == "(", i + 2 < restChars.count, restChars[i + 1] == "n", restChars[i + 2] == "o" {
                if let close = restChars[i...].firstIndex(of: ")") {
                    let text = String(restChars[i...close])
                    if text.dropFirst(3).dropLast().allSatisfy({ $0.isNumber }) && text.count > 4 {
                        flushQuality()
                        tokens.append(NameSegment(text: text, role: "tensions"))
                        i = close + 1
                        continue
                    }
                }
                currentQuality.append(c)
                i += 1
            } else {
                currentQuality.append(c)
                i += 1
            }
        }
        flushQuality()

        // merge adjacent same-role tokens
        var merged: [NameSegment] = []
        for t in tokens {
            if t.text.isEmpty { continue }
            if let last = merged.last, last.role == t.role {
                merged[merged.count - 1] = NameSegment(text: last.text + t.text, role: last.role)
            } else {
                merged.append(t)
            }
        }
        var quality = ""
        var tensions = ""
        for t in merged {
            if t.role == "quality" { quality += t.text }
            else if t.role == "tensions" { tensions += t.text }
        }
        result.quality = quality
        result.tensions = tensions
        var segs: [NameSegment] = [NameSegment(text: root, role: "root")]
        segs.append(contentsOf: merged)
        if let b = bassName {
            result.bass = b
            segs.append(NameSegment(text: "/" + b, role: "bass"))
        }
        result.segments = segs
        return result
    }

    static func isValidBassSuffix(_ s: String) -> Bool {
        let chars = Array(s)
        guard let first = chars.first, "ABCDEFG".contains(first) else { return false }
        for c in chars.dropFirst() {
            if c != "#" && c != "b" { return false }
        }
        return true
    }

    // MARK: Scale matching

    static let scaleAliasPref = [
        "ionian", "aeolian", "melodic_minor", "harmonic_minor", "major_pentatonic", "minor_pentatonic",
        "minor_blues", "major_blues", "dorian", "mixolydian", "lydian", "phrygian", "locrian",
        "phrygian_dominant", "harmonic_major", "bebop_dominant", "bebop_major", "whole_tone",
        "dim_hw", "dim_wh", "chromatic"
    ]

    static func matchScales(pcs: [Int], bassPc: Int, spelling: String = "auto") -> (primary: ScaleMatch?, aliases: [ScaleMatch], all: [ScaleMatch]) {
        let sp = (spelling == "sharp" || spelling == "flat") ? spelling : "auto"
        var uniq: [Int] = []
        for p in pcs {
            let v = ((p % 12) + 12) % 12
            if !uniq.contains(v) { uniq.append(v) }
        }
        uniq.sort()
        let n = uniq.count
        if n < 5 { return (nil, [], []) }
        let bass = ((bassPc % 12) + 12) % 12
        var matches: [ScaleMatch] = []
        for tpl in scaleTemplates {
            guard tpl.intervals.count == n else { continue }
            let target = tpl.intervals.sorted()
            for root in uniq {
                let rel = uniq.map { (($0 - root) % 12 + 12) % 12 }.sorted()
                if rel != target { continue }
                let rootName = noteName(root, spelling: sp)
                matches.append(ScaleMatch(
                    name: "\(rootName) \(tpl.name)",
                    rootName: rootName,
                    rootPc: root,
                    template: tpl.name,
                    id: tpl.id,
                    isPrimary: root == bass
                ))
            }
        }
        if matches.isEmpty { return (nil, [], []) }
        var primary: ScaleMatch? = matches.first(where: { $0.isPrimary })
        if primary == nil {
            matches.sort { a, b in
                let ia = scaleAliasPref.firstIndex(of: a.id) ?? 999
                let ib = scaleAliasPref.firstIndex(of: b.id) ?? 999
                if ia != ib { return ia < ib }
                return a.rootPc < b.rootPc
            }
            primary = matches.first
        }
        guard let prim = primary else { return (nil, [], []) }
        var byId: [String: ScaleMatch] = [:]
        for m in matches {
            if byId[m.id] == nil || m.isPrimary { byId[m.id] = m }
        }
        var aliases: [ScaleMatch] = []
        func addAlias(_ m: ScaleMatch?) {
            guard let m = m, m.name != prim.name else { return }
            if !aliases.contains(where: { $0.name == m.name }) { aliases.append(m) }
        }
        let family: String? = scaleTemplates.first(where: { $0.id == prim.id })?.family
        switch family {
        case "diatonic":
            if let io = byId["ionian"] {
                addAlias(ScaleMatch(name: "\(io.rootName) 大调音阶", rootName: io.rootName, rootPc: io.rootPc, template: "大调音阶", id: "ionian_plain", isPrimary: false))
            }
            if let ae = byId["aeolian"] {
                addAlias(ScaleMatch(name: "\(ae.rootName) 自然小调", rootName: ae.rootName, rootPc: ae.rootPc, template: "自然小调", id: "aeolian_plain", isPrimary: false))
            }
        case "melodic_minor":
            if prim.id != "melodic_minor" { addAlias(byId["melodic_minor"]) }
        case "harmonic_minor":
            if prim.id != "harmonic_minor" { addAlias(byId["harmonic_minor"]) }
        case "pentatonic":
            let other = prim.id == "major_pentatonic" ? "minor_pentatonic" : "major_pentatonic"
            addAlias(byId[other])
        case "blues":
            let other = prim.id == "minor_blues" ? "major_blues" : "minor_blues"
            addAlias(byId[other])
        default:
            break
        }
        if aliases.count > 2 { aliases = Array(aliases.prefix(2)) }
        return (prim, aliases, matches)
    }

    // MARK: Recognize

    static func recognize(pcs rawPcs: [Int], bassPc: Int?, spelling requestedIn: String = "auto", showNo5: Bool = true, maxCandidates: Int = 8) -> Recognition {
        let requested = (requestedIn == "sharp" || requestedIn == "flat") ? requestedIn : "auto"
        var uniq: [Int] = []
        for p in rawPcs {
            let v = ((p % 12) + 12) % 12
            if !uniq.contains(v) { uniq.append(v) }
        }
        uniq.sort()
        let bass = bassPc.map { (($0 % 12) + 12) % 12 } ?? (uniq.first ?? 0)
        let simpleSpelling = (requested == "sharp" || requested == "flat") ? requested : "auto"

        if uniq.isEmpty {
            return Recognition(name: "", detail: "", kind: .empty, spellingUsed: requested, pcs: [])
        }
        if uniq.count == 1 {
            let n = noteName(uniq[0], spelling: simpleSpelling)
            return Recognition(name: n, detail: "单音", kind: .single, rootName: n, rootPc: uniq[0], bassName: n, bassPc: uniq[0], spellingUsed: simpleSpelling, pcs: uniq)
        }
        if uniq.count == 2 {
            var r = twoNoteResult(pcs: uniq, bassPc: bass, spellingUsed: simpleSpelling)
            r.pcs = uniq
            return r
        }

        var results: [Recognition] = []
        for root in uniq {
            var rel = Set<Int>()
            for p in uniq { rel.insert(((p - root) % 12 + 12) % 12) }
            for tpl in chordTemplates {
                var score = tpl.score
                var missing: [Int] = []
                var impossible = false
                for iv in tpl.intervals where !rel.contains(iv) {
                    let c = missingCost(tpl, iv)
                    if c.isInfinite { impossible = true; break }
                    score -= c
                    missing.append(iv)
                }
                if impossible { continue }
                var extra: [Int] = []
                for k in rel where !tpl.intervals.contains(k) {
                    score -= extraPenalty
                    extra.append(k)
                }
                if root != bass { score -= inversionPenalty }
                let matchedCount = tpl.intervals.count - missing.count
                if matchedCount < 3 { continue }
                var res = makeResult(rootPc: root, bassPc: bass, tpl: tpl, score: score, missing: missing, extra: extra, requested: requested, showNo5: showNo5)
                res.missing = missing
                results.append(res)
            }
        }

        results.sort(by: compareResults)
        var unique: [Recognition] = []
        var seenNames = Set<String>()
        for r in results where !seenNames.contains(r.name) {
            seenNames.insert(r.name)
            unique.append(r)
        }

        let scaleInfo = matchScales(pcs: uniq, bassPc: bass, spelling: requested)

        guard let primary = unique.first else {
            var scales: [ScaleMatch] = []
            if let sp = scaleInfo.primary {
                scales = [sp] + scaleInfo.aliases
            }
            return Recognition(name: "?", detail: "无法识别", kind: .unknown, spellingUsed: simpleSpelling, scales: scales, pcs: uniq)
        }

        var candidates: [Candidate] = []
        var seenCand = Set<String>()
        func addCand(_ name: String, _ score: Double?, _ rootName: String, _ rootPc: Int, _ kind: String) {
            if name.isEmpty || name == primary.name || seenCand.contains(name) { return }
            seenCand.insert(name)
            candidates.append(Candidate(name: name, score: score, rootName: rootName, rootPc: rootPc, kind: kind))
        }
        for a in primary.aliases {
            addCand(a, primary.score, primary.rootName, primary.rootPc, "alias")
        }
        var scales: [ScaleMatch] = []
        if let sp = scaleInfo.primary {
            scales = [sp] + scaleInfo.aliases
            for sc in scales {
                addCand(sc.name, nil, sc.rootName, sc.rootPc, "scale")
            }
        }
        var ci = 1
        while ci < unique.count && candidates.count < maxCandidates {
            let cand = unique[ci]
            ci += 1
            if cand.rootPc == primary.rootPc { continue }
            if !cand.missing.isEmpty { continue }
            if primary.score - cand.score > 4.5 { continue }
            addCand(cand.name, cand.score, cand.rootName, cand.rootPc, "alt-root")
        }

        var out = primary
        out.candidates = candidates
        out.scales = scales
        out.aliases = primary.aliases
        out.pcs = uniq
        out.spellingUsed = primary.spellingUsed
        return out
    }

    static func recognizeMidi(_ midiNotesIn: [Int], spelling: String = "auto", showNo5: Bool = true, maxCandidates: Int = 8) -> Recognition {
        let notes = midiNotesIn.sorted()
        let pcs = notes.map { pcOf($0) }
        let bassPc = notes.first.map { pcOf($0) } ?? 0
        var res = recognize(pcs: pcs, bassPc: bassPc, spelling: spelling, showNo5: showNo5, maxCandidates: maxCandidates)
        res.midiNotes = notes
        return res
    }

    // MARK: Note spelling for chips / staff

    static func spelledInfo(midi: Int, result: Recognition?) -> SpelledNote {
        let pc = pcOf(midi)
        if let r = result, r.kind == .chord, !r.intervals.isEmpty {
            let iv = ((pc - r.rootPc) % 12 + 12) % 12
            if r.intervals.contains(iv) {
                let sp = spellChordTone(pc: pc, rootPc: r.rootPc, rootName: r.rootName, quality: r.quality, fallbackSpelling: r.spellingUsed)
                let oct = spellOctave(midi: midi, acc: sp.acc)
                return SpelledNote(name: sp.name, acc: sp.acc, label: sp.name + String(oct))
            }
        }
        let fallback = (result?.spellingUsed).flatMap { $0.isEmpty ? nil : $0 } ?? "auto"
        let nm = noteName(pc, spelling: fallback)
        let acc = nm.count > 1 ? (nm.contains("#") ? 1 : -1) : 0
        let oct = Int(floor(Double(midi) / 12.0)) - 1
        return SpelledNote(name: nm, acc: acc, label: nm + String(oct))
    }

    // MARK: Staff placement helpers

    static func parseSpelledName(_ name: String) -> (letterIdx: Int, acc: Int)? {
        var s = name.trimmingCharacters(in: .whitespacesAndNewlines)
        while let last = s.last, last.isNumber || last == "-" { s.removeLast() }
        let chars = Array(s)
        guard let first = chars.first, let li = letters.firstIndex(of: String(first)) else { return nil }
        var acc = 0
        for c in chars.dropFirst() {
            if c == "#" { acc += 1 } else if c == "b" { acc -= 1 } else { return nil }
        }
        return (li, acc)
    }

    static func staffPosition(midi: Int, spelling: String) -> StaffPosition? {
        let pc = pcOf(midi)
        var sp: (letterIdx: Int, acc: Int)? = nil
        if let first = spelling.first, "ABCDEFG".contains(first) {
            if let parsed = parseSpelledName(spelling) {
                let naturalPc = letterPc[parsed.letterIdx]
                if ((naturalPc + parsed.acc) % 12 + 12) % 12 == pc { sp = parsed }
            }
        }
        if sp == nil {
            let mode = (spelling == "sharp" || spelling == "flat") ? spelling : "auto"
            let nm = noteName(pc, spelling: mode)
            sp = parseSpelledName(nm) ?? (0, 0)
        }
        guard let s = sp else { return nil }
        let octave = Int(floor(Double(midi - s.acc) / 12.0)) - 1
        let diatonic = octave * 7 + s.letterIdx
        let clef = midi >= 60 ? "treble" : "bass"
        let ref = clef == "treble" ? (4 * 7 + 2) : (2 * 7 + 4)
        let step = diatonic - ref
        var ledgers: [Int] = []
        if step < 0 {
            var s2 = -2
            while s2 >= step { ledgers.append(s2); s2 -= 2 }
        } else if step > 8 {
            var s2 = 10
            while s2 <= step { ledgers.append(s2); s2 += 2 }
        }
        var accStr = ""
        if s.acc > 0 { accStr = String(repeating: "#", count: s.acc) }
        else if s.acc < 0 { accStr = String(repeating: "b", count: -s.acc) }
        return StaffPosition(
            midi: midi, clef: clef, letter: letters[s.letterIdx], acc: s.acc, octave: octave,
            name: letters[s.letterIdx] + accStr, step: step, ledgerSteps: ledgers, diatonic: diatonic
        )
    }

    static func staffStemDirection(_ positions: [StaffPosition]) -> String {
        if positions.isEmpty { return "up" }
        var maxAbs = -1
        var farD = 0
        var farTie = false
        var sumD = 0
        for p in positions {
            let d = p.step - 4
            sumD += d
            let ad = abs(d)
            if ad > maxAbs { maxAbs = ad; farD = d; farTie = false }
            else if ad == maxAbs && d != farD && farD != 0 { farTie = true }
        }
        if !farTie {
            if farD > 0 { return "down" }
            if farD < 0 { return "up" }
        }
        return sumD > 0 ? "down" : "up"
    }

    // MARK: MIDI sustain pedal reducer (CC64)

    /// Returns true when sounding notes or pedal state changed.
    static func applyMidiState(held: inout Set<Int>, sustained: inout Set<Int>, sustainOn: inout Bool, data: [UInt8]) -> Bool {
        guard data.count >= 2 else { return false }
        let status = data[0] & 0xF0
        let d1 = Int(data[1])
        let d2 = data.count > 2 ? Int(data[2]) : 0
        var changed = false
        if status == 0x90 && d2 > 0 {
            if !held.contains(d1) { held.insert(d1); changed = true }
            if sustained.remove(d1) != nil { changed = true }
        } else if status == 0x80 || (status == 0x90 && d2 == 0) {
            if sustainOn {
                if held.remove(d1) != nil { sustained.insert(d1); changed = true }
            } else {
                if held.remove(d1) != nil { changed = true }
                if sustained.remove(d1) != nil { changed = true }
            }
        } else if status == 0xB0 && d1 == 64 {
            let down = d2 >= 64
            if down != sustainOn { sustainOn = down; changed = true }
            if !down && !sustained.isEmpty { sustained.removeAll(); changed = true }
        } else if status == 0xB0 && (d1 == 120 || d1 == 123) {
            if !held.isEmpty || !sustained.isEmpty {
                held.removeAll(); sustained.removeAll(); changed = true
            }
        }
        return changed
    }

    static func staffOffsets(_ positions: [StaffPosition], offset: Double = 12) -> [Double] {
        let off = offset > 0 ? offset : 12
        let list = positions
        var result = Array(repeating: 0.0, count: list.count)
        if list.isEmpty { return result }
        let dir = staffStemDirection(list)
        let displaced = dir == "up" ? off : -off
        var order = Array(0..<list.count)
        order.sort { a, b in
            if list[a].diatonic != list[b].diatonic { return list[a].diatonic < list[b].diatonic }
            return a < b
        }
        var i = 0
        while i < order.count {
            var j = i
            while j + 1 < order.count && list[order[j + 1]].diatonic - list[order[j]].diatonic == 1 { j += 1 }
            if j - i + 1 >= 2 {
                for k in i...j {
                    result[order[k]] = ((k - i) % 2 == 1) ? displaced : 0
                }
            }
            i = j + 1
        }
        return result
    }
}

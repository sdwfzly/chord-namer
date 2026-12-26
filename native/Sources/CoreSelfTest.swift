import Foundation

// MARK: - Self tests (ported from the web core test suite)

private func toMidi(_ names: String) -> [Int] {
    let vals = ChordCore.parseNotes(names)
    var midis: [Int] = []
    var prev: Int? = nil
    for v in vals {
        var m: Int
        if v > 11 {
            m = v
        } else {
            m = 48 + v
            if let p = prev {
                while m <= p { m += 12 }
            }
        }
        midis.append(m)
        prev = m
    }
    return midis
}

private func rec(_ names: String, spelling: String = "auto", showNo5: Bool = true) -> Recognition {
    ChordCore.recognizeMidi(toMidi(names), spelling: spelling, showNo5: showNo5)
}

private func candidateNames(_ r: Recognition, kind: String? = nil) -> [String] {
    r.candidates.filter { kind == nil || $0.kind == kind }.map { $0.name }
}

private func scaleNames(_ r: Recognition) -> [String] { r.scales.map { $0.name } }

private func spellNames(_ r: Recognition) -> [String] {
    r.midiNotes.map { m in
        let pc = ChordCore.pcOf(m)
        if r.kind == .chord {
            let iv = ((pc - r.rootPc) % 12 + 12) % 12
            if r.intervals.contains(iv) {
                return ChordCore.spellChordTone(pc: pc, rootPc: r.rootPc, rootName: r.rootName, quality: r.quality, fallbackSpelling: r.spellingUsed).name
            }
        }
        return ChordCore.noteName(pc, spelling: r.spellingUsed)
    }
}

func runCoreSelfTests(verbose: Bool = false) -> Int {
    var results: [TestResult] = []
    func check(_ label: String, _ cond: Bool, _ detail: @autoclosure () -> String = "") {
        results.append(TestResult(label: label, passed: cond, detail: detail()))
    }

    // ---- required chords ----
    let required: [(String, String)] = [
        ("C E G", "C"), ("C E G Bb", "C7"), ("C E G B", "Cmaj7"), ("C E G B D", "Cmaj9"),
        ("C E G Bb D", "C9"), ("C E G Bb D F", "C11"), ("C E G Bb D F A", "C13"),
        ("C Eb G Bb D", "Cm9"), ("C E G A", "C6"), ("E G B D", "Em7"),
        ("C E G F#", "Cadd#11"), ("A C E G", "Am7"), ("C Eb G", "Cm"), ("C E G Bb Db", "C7b9"),
        ("C E G Bb D F#", "C9#11"), ("C E G B D F#", "Cmaj9#11"), ("C Eb G B", "CmM7"),
        ("C Eb Gb Bb", "Cm7b5"), ("C Eb Gb A", "Cdim7"), ("C E G# Bb", "Caug7"),
        ("C E Gb Bb", "C7b5"), ("C E G# B", "Cmaj7#5"), ("C F G Bb", "C7sus4"),
        ("C D G", "Csus2"), ("C F G", "Csus4"), ("C E G D", "Cadd9"), ("C E G F", "Cadd11"),
        ("C E G Bb D A", "C13"), ("C E G Bb F", "C11"), ("C F G Bb D", "C9sus4"),
        ("C Eb G Bb D F", "Cm11"), ("C E G B D F", "Cmaj11"), ("C Eb G Bb D F A", "Cm13"),
        ("C E G B D F A", "Cmaj13"), ("C E B", "Cmaj7(no5)"), ("C Eb Bb", "Cm7(no5)"),
        ("C E Bb", "C7(no5)"), ("C E G Bb Eb", "C7#9"), ("C E G Bb Db Ab", "C7b9b13"),
        ("C E Gb Bb Db", "C7b5b9"), ("E G C", "C/E"), ("G C E", "C/G"),
        ("G B D E", "G6"), ("C E G A D", "C6/9"), ("C G", "C5")
    ]
    for (input, expected) in required {
        let r = rec(input)
        check("和弦 \(input) → \(expected)", r.name == expected, "got \(r.name)")
    }

    // ---- auto root spelling & chips spelling ----
    check("自动记谱 Bb7b9", rec("Bb D F Ab Cb").name == "Bb7b9", rec("Bb D F Ab Cb").name)
    check("自动记谱 Bb7#9（不是 A#7#9）", rec("Bb D F Ab C#").name == "Bb7#9", rec("Bb D F Ab C#").name)
    check("自动记谱 C#7#9（不是 Db7#9）", rec("C# F G# B E").name == "C#7#9", rec("C# F G# B E").name)
    check("自动记谱 F#7#11", rec("F# A# C# E C").name == "F#7#11", rec("F# A# C# E C").name)
    check("自动记谱 F#m7b5", rec("F# A C E").name == "F#m7b5", rec("F# A C E").name)
    check("自动记谱 Bbmaj9", rec("Bb D F A C").name == "Bbmaj9", rec("Bb D F A C").name)
    check("组成音拼写 C7#9", spellNames(rec("C E G Bb D#")).joined(separator: " ") == "C E G Bb D#", spellNames(rec("C E G Bb D#")).joined(separator: " "))
    check("组成音拼写 Bb7b9", spellNames(rec("Bb D F Ab Cb")).joined(separator: " ") == "Bb D F Ab Cb", spellNames(rec("Bb D F Ab Cb")).joined(separator: " "))
    check("组成音拼写 Bb7#9", spellNames(rec("Bb D F Ab C#")).joined(separator: " ") == "Bb D F Ab C#", spellNames(rec("Bb D F Ab C#")).joined(separator: " "))
    check("组成音拼写 C#7#9", spellNames(rec("C# F G# B E")).joined(separator: " ") == "C# E# G# B E", spellNames(rec("C# F G# B E")).joined(separator: " "))
    check("组成音拼写 C7b9b13", spellNames(rec("C E G Bb Db Ab")).joined(separator: " ") == "C E G Bb Db Ab", spellNames(rec("C E G Bb Db Ab")).joined(separator: " "))
    check("手动升号 Bb D F A C → A#maj9", ChordCore.recognizeMidi(toMidi("Bb D F A C"), spelling: "sharp").name == "A#maj9")
    check("手动降号 C#7#9 → Db7#9", ChordCore.recognizeMidi(toMidi("C# F G# B E"), spelling: "flat").name == "Db7#9")

    // ---- aliases & no5 ----
    let c7s9 = rec("C E G Bb D#")
    check("C7#9 也可看作 C7alt", candidateNames(c7s9).contains("C7alt"), candidateNames(c7s9).joined(separator: ","))
    check("C7b9b13 也可看作 C7alt", candidateNames(rec("C E G Bb Db Ab")).contains("C7alt"))
    check("C7b5b9 也可看作 C7alt", candidateNames(rec("C E Gb Bb Db")).contains("C7alt"))
    check("C7b9 不列 C7alt", !candidateNames(rec("C E G Bb Db")).contains("C7alt"))
    check("C9#11 不列 C7alt", !candidateNames(rec("C E G Bb D F#")).contains("C7alt"))
    check("Cm7b5 也可看作 Cø7", candidateNames(rec("C Eb Gb Bb")).contains("Cø7"))
    check("Cmaj7 也可看作 CΔ7 / CM7", candidateNames(rec("C E G B")).contains("CΔ7") && candidateNames(rec("C E G B")).contains("CM7"))
    check("Cdim7 也可看作 C°7", candidateNames(rec("C Eb Gb A")).contains("C°7"))
    check("C6/9 也可看作 C69", candidateNames(rec("C E G A D")).contains("C69"))
    check("C6 也可看作 Am7/C", candidateNames(rec("C E G A")).contains("Am7/C"))
    check("C13 保留 Fmaj13/C、Gm13/C", candidateNames(rec("C E G Bb D F A")).contains("Fmaj13/C") && candidateNames(rec("C E G Bb D F A")).contains("Gm13/C"))
    let slash = rec("E G B C")
    check("Cmaj7/E 别名带斜线", slash.name == "Cmaj7/E" && candidateNames(slash).contains("CΔ7/E") && candidateNames(slash).contains("CM7/E"), slash.name + " " + candidateNames(slash).joined(separator: ","))
    let shellOff = rec("C E B", showNo5: false)
    check("关闭 no5：C E B → Cmaj7，候选不带 (no5)", shellOff.name == "Cmaj7" && !shellOff.candidates.contains(where: { $0.name.contains("(no5)") }), shellOff.name)

    // ---- detail line / two-note intervals ----
    check("详情 C6 → 原位（根音 C）", rec("C E G A").displayDetail == "原位（根音 C）", rec("C E G A").displayDetail)
    check("详情 Cmaj7/E → 第一转位（低音 E）", rec("E G B C").displayDetail == "第一转位（低音 E）", rec("E G B C").displayDetail)
    let twoBB = rec("C Bb")
    check("两音 C–Bb → C–Bb，小七度 · 暂不判定和弦性质", twoBB.name == "C–Bb" && twoBB.detail == "小七度 · 暂不判定和弦性质", twoBB.name + " / " + twoBB.detail)
    let twoGC = rec("G C")
    check("两音 G–C → G–C，强力和弦（G + C，纯四度）", twoGC.name == "G–C" && twoGC.detail == "强力和弦（G + C，纯四度）", twoGC.name + " / " + twoGC.detail)
    let twoCG = rec("C G")
    check("两音 C–G → C5，强力和弦（C + G，纯五度）", twoCG.name == "C5" && twoCG.detail == "强力和弦（C + G，纯五度）", twoCG.name + " / " + twoCG.detail)
    check("两音 E–C → 小六度且无转位", rec("E C").detail.contains("小六度") && !rec("E C").detail.contains("转位"), rec("E C").detail)
    check("单音/空输入", rec("E").kind == .single && rec("E").name == "E" && ChordCore.recognizeMidi([]).kind == .empty)

    // ---- splitChordName typography ----
    let splits: [(String, String, String, String, String?)] = [
        ("C6", "C", "6", "", nil), ("C7", "C", "7", "", nil), ("C9", "C", "9", "", nil),
        ("C11", "C", "11", "", nil), ("C13", "C", "13", "", nil), ("Cmaj7", "C", "maj7", "", nil),
        ("Cm7", "C", "m7", "", nil), ("Csus4", "C", "sus4", "", nil), ("Cdim7", "C", "dim7", "", nil),
        ("C6/9", "C", "6/9", "", nil), ("Cadd9", "C", "add9", "", nil), ("C7alt", "C", "7alt", "", nil),
        ("C7b9b13", "C", "7", "b9b13", nil), ("C9#11", "C", "9", "#11", nil),
        ("Cm7b5", "C", "m7", "b5", nil), ("Cmaj7(no5)/E", "C", "maj7", "(no5)", "E"),
        ("Cmaj7#11", "C", "maj7", "#11", nil), ("Bb7#9", "Bb", "7", "#9", nil),
        ("C#7#9", "C#", "7", "#9", nil), ("C7sus4", "C", "7sus4", "", nil)
    ]
    for (name, root, quality, tensions, bass) in splits {
        let p = ChordCore.splitChordName(name)
        let joined = p.segments.map { $0.text }.joined()
        let ok = p.root == root && p.quality == quality && p.tensions == tensions && p.bass == bass && joined == name
        check("排版拆解 \(name)", ok, "root=\(p.root) quality=\(p.quality) tensions=\(p.tensions) bass=\(p.bass ?? "nil")")
    }
    let segAlt = ChordCore.splitChordName("C7alt")
    check("排版 segments 保持顺序 C7alt", segAlt.segments.map { "\($0.role):\($0.text)" }.joined(separator: " ") == "root:C quality:7alt", segAlt.segments.map { "\($0.role):\($0.text)" }.joined(separator: " "))
    let segSlash = ChordCore.splitChordName("Cmaj7(no5)/E")
    check("排版 segments Cmaj7(no5)/E", segSlash.segments.map { "\($0.role):\($0.text)" }.joined(separator: " ") == "root:C quality:maj7 tensions:(no5) bass:/E")

    // ---- scales ----
    let scMajor = rec("C D E F G A B")
    check("音阶 C 伊奥尼亚 Ionian + 别名", scaleNames(scMajor).joined(separator: " | ") == "C 伊奥尼亚 Ionian | C 大调音阶 | A 自然小调", scaleNames(scMajor).joined(separator: " | "))
    check("音阶 D 多利亚 Dorian", rec("D E F G A B C").scales.first?.name == "D 多利亚 Dorian", scaleNames(rec("D E F G A B C")).joined(separator: " | "))
    check("音阶 E 弗里吉亚 Phrygian", rec("E F G A B C D").scales.first?.name == "E 弗里吉亚 Phrygian")
    check("音阶 F 利底亚 Lydian", rec("F G A B C D E").scales.first?.name == "F 利底亚 Lydian")
    check("音阶 G 混合利底亚 Mixolydian", rec("G A B C D E F").scales.first?.name == "G 混合利底亚 Mixolydian")
    check("音阶 A 爱奥利亚 Aeolian", rec("A B C D E F G").scales.first?.name == "A 爱奥利亚 Aeolian" && scaleNames(rec("A B C D E F G")).joined(separator: " | ") == "A 爱奥利亚 Aeolian | C 大调音阶 | A 自然小调", scaleNames(rec("A B C D E F G")).joined(separator: " | "))
    check("音阶 B 洛克里亚 Locrian", rec("B C D E F G A").scales.first?.name == "B 洛克里亚 Locrian")
    check("音阶 C 旋律小调", rec("C D Eb F G A B").scales.first?.name == "C 旋律小调")
    check("音阶 D Dorian b2", rec("D Eb F G A B C").scales.first?.name == "D Dorian b2" && scaleNames(rec("D Eb F G A B C")).joined(separator: " | ") == "D Dorian b2 | C 旋律小调", scaleNames(rec("D Eb F G A B C")).joined(separator: " | "))
    check("音阶 Eb Lydian augmented", rec("Eb F G A B C D").scales.first?.name == "Eb Lydian augmented")
    check("音阶 F Lydian dominant（利底亚属）", rec("F G A B C D Eb").scales.first?.name == "F Lydian dominant（利底亚属）", rec("F G A B C D Eb").scales.first?.name ?? "nil")
    check("音阶 G Mixolydian b6", rec("G A B C D Eb F").scales.first?.name == "G Mixolydian b6")
    check("音阶 A Locrian ♮2", rec("A B C D Eb F G").scales.first?.name == "A Locrian ♮2")
    check("音阶 B Alt 变化音阶", rec("B C D Eb F G A").scales.first?.name == "B Alt 变化音阶")
    check("音阶 C Alt 变化音阶", rec("C Db Eb E F# Ab Bb").scales.first?.name == "C Alt 变化音阶")
    check("音阶 C 小调布鲁斯音阶 + 别名", scaleNames(rec("C Eb F F# G Bb")).joined(separator: " | ") == "C 小调布鲁斯音阶 | Eb 大调布鲁斯音阶", scaleNames(rec("C Eb F F# G Bb")).joined(separator: " | "))
    check("音阶 C 大调布鲁斯音阶 + 别名", scaleNames(rec("C D Eb E G A")).joined(separator: " | ") == "C 大调布鲁斯音阶 | A 小调布鲁斯音阶", scaleNames(rec("C D Eb E G A")).joined(separator: " | "))
    check("音阶 C D E G A → C 大调五声音阶", scaleNames(rec("C D E G A")).joined(separator: " | ") == "C 大调五声音阶 | A 小调五声音阶", scaleNames(rec("C D E G A")).joined(separator: " | "))
    check("音阶 A C D E G → A 小调五声音阶", scaleNames(rec("A C D E G")).joined(separator: " | ") == "A 小调五声音阶 | C 大调五声音阶", scaleNames(rec("A C D E G")).joined(separator: " | "))
    check("音阶 C 全音音阶", scaleNames(rec("C D E F# G# A#")).joined(separator: " | ") == "C 全音音阶", scaleNames(rec("C D E F# G# A#")).joined(separator: " | "))
    check("音阶 C 减音阶（半-全）", rec("C Db Eb E F# G A Bb").scales.first?.name == "C 减音阶（半-全）")
    check("音阶 C 减音阶（全-半）", rec("C D Eb F Gb Ab A B").scales.first?.name == "C 减音阶（全-半）")
    check("音阶 非标准集合不报", rec("C D Eb F G Ab A B").scales.isEmpty)
    check("音阶 C 半音阶", scaleNames(rec("C C# D D# E F F# G G# A A# B")).joined(separator: " | ") == "C 半音阶")
    check("音阶 G 弗里吉亚属 Phrygian dominant", scaleNames(rec("G Ab B C D Eb F")).joined(separator: " | ") == "G 弗里吉亚属 Phrygian dominant | C 和声小调", scaleNames(rec("G Ab B C D Eb F")).joined(separator: " | "))
    check("音阶 C 和声大调", rec("C D E F G Ab B").scales.first?.name == "C 和声大调")
    check("音阶 C Bebop dominant", rec("C D E F G A Bb B").scales.first?.name == "C Bebop dominant")
    check("音阶 C Bebop major", rec("C D E F G Ab A B").scales.first?.name == "C Bebop major")
    check("音阶 普通和弦 C E G 不报", rec("C E G").scales.isEmpty)
    check("音阶 4 音 C E G A 不报", rec("C E G A").scales.isEmpty)
    check("音阶 C D E F G A B 音阶也进候选", candidateNames(scMajor, kind: "scale").joined(separator: " | ") == "C 伊奥尼亚 Ionian | C 大调音阶 | A 自然小调", candidateNames(scMajor, kind: "scale").joined(separator: " | "))

    // ---- sustain pedal state machine ----
    var held = Set<Int>(), sustained = Set<Int>(), sustainOn = false
    func apply(_ bytes: [UInt8]) -> Bool { ChordCore.applyMidiState(held: &held, sustained: &sustained, sustainOn: &sustainOn, data: bytes) }
    _ = apply([0xB0, 64, 63]); check("踏板 CC64=63 松", sustainOn == false)
    _ = apply([0xB0, 64, 64]); check("踏板 CC64=64 踩", sustainOn == true)
    for n in [60, 64, 67] { _ = apply([0x90, UInt8(n), 100]) }
    for n in [60, 64, 67] { _ = apply([0x80, UInt8(n), 0]) }
    func activeName() -> String {
        let all = Array(Set(held).union(sustained)).sorted()
        return ChordCore.recognizeMidi(all).name
    }
    check("延音：踩踏板松键仍为 C，音进入 sustained", activeName() == "C" && held.isEmpty && sustained == Set([60, 64, 67]), "held=\(held) sust=\(sustained)")
    _ = apply([0x90, 60, 100]); check("延音：重新按下 C4 移出 sustained", held.contains(60) && !sustained.contains(60))
    _ = apply([0xB0, 64, 0]); check("延音：松踏板清 sustained、保留仍按着的 C4", sustainOn == false && sustained.isEmpty && activeName() == "C")
    _ = apply([0xB0, 64, 127])
    for n in [60, 64, 67] { _ = apply([0x90, UInt8(n), 100]); _ = apply([0x80, UInt8(n), 0]) }
    _ = apply([0x90, 62, 100]); _ = apply([0x80, 62, 0])
    check("延音：踩踏板后新按 D4 松开保留 → Cadd9", sustained.contains(62) && activeName() == "Cadd9", activeName())
    _ = apply([0xB0, 123, 0]); check("延音：CC123 清空 held 与 sustained", held.isEmpty && sustained.isEmpty && activeName() == "")
    _ = apply([0xB0, 64, 127])
    for n in [60, 64, 67] { _ = apply([0x90, UInt8(n), 100]); _ = apply([0x80, UInt8(n), 0]) }
    let firstChord = activeName()
    _ = apply([0xB0, 64, 0])
    let afterRelease = activeName()
    _ = apply([0xB0, 64, 127])
    for n in [65, 69, 72] { _ = apply([0x90, UInt8(n), 100]); _ = apply([0x80, UInt8(n), 0]) }
    let secondChord = activeName()
    _ = apply([0xB0, 64, 0])
    check("延音：连续两轮 C → 空 → F → 空", firstChord == "C" && afterRelease == "" && secondChord == "F" && activeName() == "", "\(firstChord) → \(afterRelease) → \(secondChord) → \(activeName())")
    _ = apply([0xB0, 64, 127])
    for n in [60, 64, 67] { _ = apply([0x90, UInt8(n), 100]) }
    _ = apply([0x80, 60, 0]); _ = apply([0x80, 64, 0]); _ = apply([0xB0, 64, 0])
    check("延音：松踏板时仍按着的 G4 保留 → G", held == Set([67]) && sustained.isEmpty && activeName() == "G", activeName())
    _ = apply([0xB0, 120, 0]); check("延音：CC120 清空", held.isEmpty && sustained.isEmpty)

    // ---- staff placement / second offset / stem direction ----
    let c4 = ChordCore.staffPosition(midi: 60, spelling: "C")
    check("staff C4 高音谱表 下加一线", c4?.clef == "treble" && c4?.step == -2 && c4?.ledgerSteps == [-2], "\(String(describing: c4))")
    let g4 = ChordCore.staffPosition(midi: 67, spelling: "G")
    check("staff G4 高音谱表 step 2", g4?.clef == "treble" && g4?.step == 2)
    let bb3 = ChordCore.staffPosition(midi: 58, spelling: "Bb")
    check("staff Bb3 低音谱表 降号 step 9", bb3?.clef == "bass" && bb3?.acc == -1 && bb3?.step == 9)
    let cb5 = ChordCore.staffPosition(midi: 71, spelling: "Cb")
    check("staff Cb5 高音谱表 降号 octave5 step5", cb5?.clef == "treble" && cb5?.acc == -1 && cb5?.octave == 5 && cb5?.step == 5)
    let cs5 = ChordCore.staffPosition(midi: 73, spelling: "C#")
    check("staff C#5 高音谱表 升号 octave5 step5", cs5?.clef == "treble" && cs5?.acc == 1 && cs5?.octave == 5 && cs5?.step == 5)
    let es3 = ChordCore.staffPosition(midi: 53, spelling: "E#")
    check("staff E#3 低音谱表 升号 octave3 step5", es3?.clef == "bass" && es3?.acc == 1 && es3?.octave == 3 && es3?.step == 5)
    check("staff 高低音分界 59/60", ChordCore.staffPosition(midi: 59, spelling: "B")?.clef == "bass" && ChordCore.staffPosition(midi: 60, spelling: "C")?.clef == "treble")
    check("staff C2 两条加线", ChordCore.staffPosition(midi: 36, spelling: "C")?.ledgerSteps.count == 2)
    check("staff C6 两条加线", ChordCore.staffPosition(midi: 84, spelling: "C")?.ledgerSteps.count == 2)
    check("staff Dbb4 重降", ChordCore.staffPosition(midi: 60, spelling: "Dbb")?.acc == -2)
    check("staff B##4 重升", ChordCore.staffPosition(midi: 73, spelling: "B##")?.acc == 2)

    let posCEGA = [60, 64, 67, 69].map { ChordCore.staffPosition(midi: $0, spelling: ChordCore.noteName(ChordCore.pcOf($0)))! }
    let offCEGA = ChordCore.staffOffsets(posCEGA)
    check("staffOffsets C4+E4+G4+A4 → 仅 A 偏旁", offCEGA == [0, 0, 0, 12], "\(offCEGA)")
    let posCD = [60, 62].map { ChordCore.staffPosition(midi: $0, spelling: ChordCore.noteName(ChordCore.pcOf($0)))! }
    check("staffOffsets C4+D4 → [0, +12]", ChordCore.staffOffsets(posCD) == [0, 12], "\(ChordCore.staffOffsets(posCD))")
    let posCDE = [60, 62, 64].map { ChordCore.staffPosition(midi: $0, spelling: ChordCore.noteName(ChordCore.pcOf($0)))! }
    check("staffOffsets C4+D4+E4 → [0, +12, 0]", ChordCore.staffOffsets(posCDE) == [0, 12, 0], "\(ChordCore.staffOffsets(posCDE))")
    let posCEG = [60, 64, 67].map { ChordCore.staffPosition(midi: $0, spelling: ChordCore.noteName(ChordCore.pcOf($0)))! }
    check("staffStemDirection C4+E4+G4 → up", ChordCore.staffStemDirection(posCEG) == "up")
    let lowCEGA = [48, 52, 55, 57].map { ChordCore.staffPosition(midi: $0, spelling: ChordCore.noteName(ChordCore.pcOf($0)))! }
    check("staffStemDirection C3+E3+G3+A3 → down", ChordCore.staffStemDirection(lowCEGA) == "down")

    let failed = results.filter { !$0.passed }
    if verbose {
        for r in results where !r.passed {
            print("  ✗ \(r.label)  [\(r.detail)]")
        }
    }
    print("Swift core tests: \(results.count - failed.count) / \(results.count) passed")
    return failed.count
}

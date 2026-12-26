#!/usr/bin/env node
/* Zero-dependency naming test: extracts the chord core from index.html and verifies results. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const htmlPath = path.join(__dirname, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const m = /<script id="chord-core">([\s\S]*?)<\/script>/.exec(html);
if (!m) {
  console.error('无法在 index.html 中找到 <script id="chord-core"> 核心代码块');
  process.exit(2);
}
const sandbox = { console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox, { filename: 'index.html#chord-core' });
const core = sandbox.ChordCore;
if (!core) {
  console.error('核心代码未暴露 ChordCore');
  process.exit(2);
}

// Build ascending MIDI notes so the first listed note is the bass.
function toMidi(nameList) {
  const pcs = core.parseNotes(nameList);
  const midis = [];
  let prev = null;
  for (const v of pcs) {
    let midi;
    if (v > 11) midi = v;
    else {
      midi = 48 + v;
      if (prev !== null && midi <= prev) midi += Math.ceil((prev - midi + 1) / 12) * 12;
    }
    midis.push(midi);
    prev = midi;
  }
  return midis;
}
function rec(nameList, opts = {}) {
  return core.recognizeMidi(toMidi(nameList), Object.assign({ spelling: 'auto' }, opts));
}
function spellNames(res) {
  return res.midiNotes.map(midi => {
    const pc = core.pcOf(midi);
    if (res.kind === 'chord' && res.mode === 'auto' && res.intervals) {
      const iv = ((pc - res.rootPc) % 12 + 12) % 12;
      if (res.intervals.indexOf(iv) !== -1) {
        return core.spellChordTone(pc, res.rootPc, res.rootName, res.quality, res.spellingUsed).name;
      }
    }
    return core.noteName(pc, res.spellingUsed);
  });
}

const required = [
  ['C E G', 'C'],
  ['C E G Bb', 'C7'],
  ['C E G B', 'Cmaj7'],
  ['C E G B D', 'Cmaj9'],
  ['C E G Bb D', 'C9'],
  ['C E G Bb D F', 'C11'],
  ['C E G Bb D F A', 'C13'],
  ['C Eb G Bb D', 'Cm9'],
  ['C E G A', 'C6'],
  ['E G B D', 'Em7'],
  ['C E G F#', 'Cadd#11'],
  ['A C E G', 'Am7'],
  ['C Eb G', 'Cm'],
  ['C E G Bb Db', 'C7b9']
];

let pass = 0;
let fail = 0;
const failures = [];
const allCases = [...required, ...core.TEST_CASES];

// Deduplicate required + built-in coverage
const seen = new Set();
const cases = allCases.filter(([inp, exp]) => {
  const key = inp + '=>' + exp;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

for (const [input, expected] of cases) {
  const res = rec(input);
  if (res.name === expected) {
    pass++;
  } else {
    fail++;
    failures.push({ input, expected, actual: res.name, candidates: res.candidates.map(c => c.name) });
  }
}

const extra = [];
function check(label, cond, detail) {
  extra.push({ label, pass: !!cond, detail: detail || '' });
}
function hasCand(res, name) {
  return res.candidates.some(c => c.name === name);
}

// ---- slash chords / shell / power / basic ----
const slash = rec('E G C');
check('斜线和弦 E G C → C/E', slash.name === 'C/E', slash.name);
const gInv = rec('G C E');
check('第二转位 G C E → C/G', gInv.name === 'C/G', gInv.name);
const shell = rec('C E B');
check('无五度 shell C E B → Cmaj7(no5)', shell.name === 'Cmaj7(no5)', shell.name);
const power = rec('C G');
check('两音 C G → C5', power.name === 'C5', power.name);
const single = core.recognizeMidi([60], { spelling: 'auto' });
check('单音 C4', single.name === 'C' && single.kind === 'single', single.name);
const empty = core.recognizeMidi([], { spelling: 'auto' });
check('空输入', empty.kind === 'empty' && empty.name === '—', empty.name);

// ---- requirement 1: industry notation ----
const autoBb = rec('Bb D F Ab Cb');
check('自动记谱 Bb7b9 → Bb7b9（不是 A#7b9）', autoBb.name === 'Bb7b9', autoBb.name);
const autoBbAltInput = rec('A# D F G# B');
check('同一音组用升号输入仍识别为 Bb7b9', autoBbAltInput.name === 'Bb7b9', autoBbAltInput.name);
const autoBbSharp = rec('Bb D F Ab C#');
check('常用根音优先：Bb7#9 → Bb7#9（不是 A#7#9）', autoBbSharp.name === 'Bb7#9', autoBbSharp.name);
const autoBbSharpAltInput = rec('A# D F G# C#');
check('同一音组用升号输入仍识别为 Bb7#9', autoBbSharpAltInput.name === 'Bb7#9', autoBbSharpAltInput.name);
const autoCs = rec('C# F G# B E');
check('常用根音优先：C#7#9 → C#7#9（不是 Db7#9）', autoCs.name === 'C#7#9', autoCs.name);
const autoCsAltInput = rec('Db F Ab B E');
check('同一音组用降号输入仍识别为 C#7#9', autoCsAltInput.name === 'C#7#9', autoCsAltInput.name);
check('常用根音优先：F#7#11 → F#7#11', rec('F# A# C# E C').name === 'F#7#11', rec('F# A# C# E C').name);
check('自动记谱 F#m7b5 → F#m7b5', rec('F# A C E').name === 'F#m7b5', rec('F# A C E').name);
check('自动记谱 Bbmaj9 → Bbmaj9', rec('Bb D F A C').name === 'Bbmaj9', rec('Bb D F A C').name);
check('自动记谱 C#maj7#11 → C#maj7#11', rec('C# F G# C G').name === 'C#maj7#11', rec('C# F G# C G').name);

// seventh is written "7" in chord names (never "b7")
check('属七写法：C E G Bb → C7', rec('C E G Bb').name === 'C7', rec('C E G Bb').name);
check('属七写法：Bb D F Ab → Bb7', rec('Bb D F Ab').name === 'Bb7', rec('Bb D F Ab').name);
check('属七写法：C# F G# B → C#7', rec('C# F G# B').name === 'C#7', rec('C# F G# B').name);
const badQuality = core.TEMPLATES.filter(t => /b7/.test(t.display) || (t.aliases || []).some(a => /b7/.test(a)));
check('模板与别名中不出现 b7 七度写法', badQuality.length === 0, badQuality.map(t => t.display).join(', '));
const seventhNames = [rec('C E G Bb'), rec('Bb D F Ab'), rec('C# F G# B'), rec('A C E G'), rec('C E G B'), rec('C E G Bb D')];
check('生成的和弦名/候选名不含 b7 七度写法', seventhNames.every(r => !/b7/.test(r.baseQuality || r.quality || '') && !r.candidates.some(c => /7b7|mb7/.test(c.name))), seventhNames.map(r => r.name).join(', '));

// alteration spellings are fixed
const c7s9 = rec('C E G Bb D#');
check('7#9 写成 #9（不出现 b3）', /#9/.test(c7s9.name) && !/b3/.test(c7s9.name), c7s9.name);
const c7b13 = rec('C E G Bb Db Ab');
check('7b9b13 写成 b13（不出现 #5/#6）', /b13/.test(c7b13.name) && !/#5|#6/.test(c7b13.name), c7b13.name);
check('7#11 写成 #11', /#11/.test(rec('C E G Bb F#').name), rec('C E G Bb F#').name);
check('7b5 写成 b5', /b5/.test(rec('C E Gb Bb').name), rec('C E Gb Bb').name);
check('7b9 写成 b9', /b9/.test(rec('C E G Bb Db').name), rec('C E G Bb Db').name);
const c7sharp5flat9 = rec('C E G# Bb Db');
check('7#5b9 写成 #5 与 b9', c7sharp5flat9.name === 'C7#5b9', c7sharp5flat9.name);

// manual sharp / flat override still available
check('手动升号 Bb D F A C → A#maj9', core.recognizeMidi(toMidi('Bb D F A C'), { spelling: 'sharp' }).name === 'A#maj9');
check('手动降号 Bb D F A C → Bbmaj9', core.recognizeMidi(toMidi('Bb D F A C'), { spelling: 'flat' }).name === 'Bbmaj9');
check('手动降号 C#7#9 → Db7#9', core.recognizeMidi(toMidi('C# F G# B E'), { spelling: 'flat' }).name === 'Db7#9');

// ---- note spelling (chips / staff; core spelling param kept internally) ----
check('C7#9 组成音拼写：C E G Bb D#', spellNames(c7s9).join(' ') === 'C E G Bb D#', spellNames(c7s9).join(' '));
check('Bb7b9 组成音拼写：Bb D F Ab Cb', spellNames(autoBb).join(' ') === 'Bb D F Ab Cb', spellNames(autoBb).join(' '));
check('Bb7#9 组成音拼写：Bb D F Ab C#', spellNames(autoBbSharp).join(' ') === 'Bb D F Ab C#', spellNames(autoBbSharp).join(' '));
check('C#7#9 组成音拼写：C# E# G# B E', spellNames(autoCs).join(' ') === 'C# E# G# B E', spellNames(autoCs).join(' '));
check('C7b9b13 组成音拼写：C E G Bb Db Ab', spellNames(c7b13).join(' ') === 'C E G Bb Db Ab', spellNames(c7b13).join(' '));
check('Cm7b5 组成音拼写：C Eb Gb Bb', spellNames(rec('C Eb Gb Bb')).join(' ') === 'C Eb Gb Bb', spellNames(rec('C Eb Gb Bb')).join(' '));
check('自动记谱 Bb7b9 根音 Bb、回退拼写类为 flat', autoBb.name === 'Bb7b9' && autoBb.rootName === 'Bb' && autoBb.spellingUsed === 'flat', `${autoBb.name} / ${autoBb.rootName} / ${autoBb.spellingUsed}`);
check('自动记谱 Bb7#9 根音仍为 Bb（回退拼写类 flat），#9 写作 C#', autoBbSharp.rootName === 'Bb' && autoBbSharp.spellingUsed === 'flat' && spellNames(autoBbSharp)[4] === 'C#', `${autoBbSharp.rootName} / ${spellNames(autoBbSharp).join(' ')}`);
check('自动记谱 C#7#9 根音 C#、回退拼写类为 sharp', autoCs.name.startsWith('C#') && autoCs.rootName === 'C#' && autoCs.spellingUsed === 'sharp', `${autoCs.name} / ${autoCs.rootName} / ${autoCs.spellingUsed}`);

// ---- requirement 2: aliases & multiple names ----
check('C7#9 也可看作 C7alt', hasCand(c7s9, 'C7alt'), c7s9.candidates.map(c => c.name).join(', '));
check('C7b9b13 也可看作 C7alt', hasCand(c7b13, 'C7alt'), c7b13.candidates.map(c => c.name).join(', '));
const c7b5b9 = rec('C E Gb Bb Db');
check('C7b5b9 主名正确且也可看作 C7alt', c7b5b9.name === 'C7b5b9' && hasCand(c7b5b9, 'C7alt'), `${c7b5b9.name} / ${c7b5b9.candidates.map(c => c.name).join(', ')}`);
const cm7b5 = rec('C Eb Gb Bb');
check('Cm7b5 也可看作 Cø7', cm7b5.name === 'Cm7b5' && hasCand(cm7b5, 'Cø7'), cm7b5.candidates.map(c => c.name).join(', '));
const cmaj7 = rec('C E G B');
check('Cmaj7 也可看作 CΔ7 / CM7', cmaj7.name === 'Cmaj7' && hasCand(cmaj7, 'CΔ7') && hasCand(cmaj7, 'CM7'), cmaj7.candidates.map(c => c.name).join(', '));
const cdim7 = rec('C Eb Gb A');
check('Cdim7 也可看作 C°7', cdim7.name === 'Cdim7' && hasCand(cdim7, 'C°7'), cdim7.candidates.map(c => c.name).join(', '));
const c69 = rec('C E G A D');
check('C6/9 也可看作 C69', c69.name === 'C6/9' && hasCand(c69, 'C69'), c69.candidates.map(c => c.name).join(', '));
const c6 = rec('C E G A');
check('C6 也可看作 Am7/C', c6.name === 'C6' && hasCand(c6, 'Am7/C'), c6.candidates.map(c => c.name).join(', '));
check('C7b9（单一变化音）不列 C7alt', !hasCand(rec('C E G Bb Db'), 'C7alt'));
check('C9#11（单一变化音）不列 C7alt', !hasCand(rec('C E G Bb D F#'), 'C7alt'));
check('C9 不列 C7alt', !hasCand(rec('C E G Bb D'), 'C7alt'));
check('C7b9b13 仍保留不同根音候选', rec('C E G Bb Db Ab').candidates.length >= 1);
const c13 = rec('C E G Bb D F A');
check('C13 保留不同根音候选 Fmaj13/C、Gm13/C', hasCand(c13, 'Fmaj13/C') && hasCand(c13, 'Gm13/C'), c13.candidates.map(c => c.name).join(', '));
const maj7Slash = rec('E G B C');
check('斜线 Cmaj7/E 别名带斜线 CΔ7/E、CM7/E', maj7Slash.name === 'Cmaj7/E' && hasCand(maj7Slash, 'CΔ7/E') && hasCand(maj7Slash, 'CM7/E'), `${maj7Slash.name} / ${maj7Slash.candidates.map(c => c.name).join(', ')}`);

// ---- requirement 3: show no5 toggle ----
const shellOff = rec('C E B', { showNo5: false });
check('关闭 no5：C E B → Cmaj7（无 (no5)）', shellOff.name === 'Cmaj7', shellOff.name);
check('关闭 no5：备选名也不带 (no5)', !shellOff.candidates.some(c => c.name.includes('(no5)')) && hasCand(shellOff, 'CΔ7'), shellOff.candidates.map(c => c.name).join(', '));
check('开启 no5：备选名带 (no5)', shell.candidates.some(c => c.name.includes('(no5)')), shell.candidates.map(c => c.name).join(', '));
const c7shellOff = rec('C E Bb', { showNo5: false });
check('关闭 no5：C E Bb → C7', c7shellOff.name === 'C7', c7shellOff.name);
check('showNo5 不影响完整和弦 Cmaj7', rec('C E G B', { showNo5: false }).name === 'Cmaj7');

// ---- staffPosition pure function (clef/acc for VexFlow rendering + placement helpers) ----
// NOTE: 主页面五线谱已改用 VexFlow；staffPosition 仍用于谱号/升降号判定，staffOffsets/staffStemDirection 保留供测试与对比原型。
const spC4 = core.staffPosition(60, 'C');
check('staffPosition C4 → 高音谱表、下加一线(step -2)、1 条加线、octave 4',
  spC4.clef === 'treble' && spC4.step === -2 && spC4.ledgerSteps.join(',') === '-2' && spC4.octave === 4,
  JSON.stringify({ clef: spC4.clef, step: spC4.step, ledgers: spC4.ledgerSteps, octave: spC4.octave }));
const spG4 = core.staffPosition(67, 'G');
check('staffPosition G4 → 高音谱表第二线(step 2)、无加线',
  spG4.clef === 'treble' && spG4.step === 2 && spG4.ledgerSteps.length === 0,
  JSON.stringify({ clef: spG4.clef, step: spG4.step }));
const spBb3 = core.staffPosition(58, 'Bb');
check('staffPosition Bb3 → 低音谱表、降号、step 9、无加线、octave 3',
  spBb3.clef === 'bass' && spBb3.acc === -1 && spBb3.step === 9 && spBb3.ledgerSteps.length === 0 && spBb3.octave === 3,
  JSON.stringify({ clef: spBb3.clef, acc: spBb3.acc, step: spBb3.step, octave: spBb3.octave }));
const spCb5 = core.staffPosition(71, 'Cb');
check('staffPosition Cb5 → 高音谱表、降号、octave 5、step 5',
  spCb5.clef === 'treble' && spCb5.acc === -1 && spCb5.octave === 5 && spCb5.step === 5 && spCb5.name === 'Cb',
  JSON.stringify({ clef: spCb5.clef, acc: spCb5.acc, octave: spCb5.octave, step: spCb5.step }));
const spCs5 = core.staffPosition(73, 'C#');
check('staffPosition C#5 → 高音谱表、升号、octave 5、step 5',
  spCs5.clef === 'treble' && spCs5.acc === 1 && spCs5.octave === 5 && spCs5.step === 5 && spCs5.name === 'C#',
  JSON.stringify({ clef: spCs5.clef, acc: spCs5.acc, octave: spCs5.octave, step: spCs5.step }));
const spEs3 = core.staffPosition(53, 'E#');
check('staffPosition E#3 → 低音谱表、升号、octave 3、step 5',
  spEs3.clef === 'bass' && spEs3.acc === 1 && spEs3.octave === 3 && spEs3.step === 5 && spEs3.name === 'E#',
  JSON.stringify({ clef: spEs3.clef, acc: spEs3.acc, octave: spEs3.octave, step: spEs3.step }));
check('staffPosition 高低音分界：B3(59)→低音谱表，C4(60)→高音谱表',
  core.staffPosition(59, 'B').clef === 'bass' && core.staffPosition(60, 'C').clef === 'treble');
const spC2 = core.staffPosition(36, 'C');
check('staffPosition C2 → 低音谱表、下加二线（2 条加线）',
  spC2.clef === 'bass' && spC2.step === -4 && spC2.ledgerSteps.length === 2,
  JSON.stringify({ step: spC2.step, ledgers: spC2.ledgerSteps }));
const spC6 = core.staffPosition(84, 'C');
check('staffPosition C6 → 高音谱表、上加二线（2 条加线）',
  spC6.clef === 'treble' && spC6.step === 12 && spC6.ledgerSteps.length === 2,
  JSON.stringify({ step: spC6.step, ledgers: spC6.ledgerSteps }));
const spDbb = core.staffPosition(60, 'Dbb');
check('staffPosition 重降 Dbb4 → acc -2、step -1（D 位）',
  spDbb.acc === -2 && spDbb.step === -1 && spDbb.name === 'Dbb', JSON.stringify({ acc: spDbb.acc, step: spDbb.step, name: spDbb.name }));
const spBxx = core.staffPosition(73, 'B##');
check('staffPosition 重升 B##4 → acc 2、step 4（B 位）',
  spBxx.acc === 2 && spBxx.step === 4 && spBxx.name === 'B##', JSON.stringify({ acc: spBxx.acc, step: spBxx.step, name: spBxx.name }));
const spCs4 = core.staffPosition(61, 'C#');
check('staffPosition C#4 → 高音谱表下加一线 + 升号',
  spCs4.clef === 'treble' && spCs4.step === -2 && spCs4.ledgerSteps.length === 1 && spCs4.acc === 1, JSON.stringify(spCs4));
check('staffPosition 支持记谱模式参数：70 flat→Bb4，sharp→A#4',
  core.staffPosition(70, 'flat').name === 'Bb' && core.staffPosition(70, 'sharp').name === 'A#');
const spChordBb = rec('Bb D F Ab C#');
const spChordBbPos = spChordBb.midiNotes.map(m => {
  const info = spellNames(spChordBb);
  return core.staffPosition(m, info[spChordBb.midiNotes.indexOf(m)]);
});
check('staffPosition 配合 Bb7#9 拼写：Bb3 低音谱表、C#5 高音谱表',
  spChordBbPos[0].clef === 'bass' && spChordBbPos[0].name === 'Bb' && spChordBbPos[4].clef === 'treble' && spChordBbPos[4].name === 'C#' && spChordBbPos[4].acc === 1,
  spChordBbPos.map(p => p.name + ':' + p.clef).join(', '));

// ---- staffStemDirection + staffOffsets (standard engraving: main column + displaced seconds) ----
const offPos = list => list.map(([m, name]) => core.staffPosition(m, name));
const posCEGA = offPos([[60, 'C'], [64, 'E'], [67, 'G'], [69, 'A']]);
const posCEGAlow = offPos([[48, 'C'], [52, 'E'], [55, 'G'], [57, 'A']]);
const posACG = offPos([[57, 'A'], [60, 'C'], [67, 'G']]);
const posCD = offPos([[60, 'C'], [62, 'D']]);
const posCDE = offPos([[60, 'C'], [62, 'D'], [64, 'E']]);
const posCEG = offPos([[60, 'C'], [64, 'E'], [67, 'G']]);
const posBb9 = offPos([[58, 'Bb'], [62, 'D'], [65, 'F'], [68, 'Ab'], [73, 'C#']]);

check('staffStemDirection：C4+E4+G4（偏下）→ stem up', core.staffStemDirection(posCEG) === 'up', core.staffStemDirection(posCEG));
check('staffStemDirection：C4+E4+G4+A4 → stem up', core.staffStemDirection(posCEGA) === 'up', core.staffStemDirection(posCEGA));
check('staffStemDirection：C3+E3+G3+A3（偏上）→ stem down', core.staffStemDirection(posCEGAlow) === 'down', core.staffStemDirection(posCEGAlow));
check('staffStemDirection：单音 C4 → up，C6 → down', core.staffStemDirection(offPos([[60, 'C']])) === 'up' && core.staffStemDirection(offPos([[84, 'C']])) === 'down');
check('staffStemDirection：Bb7#9（跨谱表平局取平均）→ up', core.staffStemDirection(posBb9) === 'up', core.staffStemDirection(posBb9));

const offCEGA = core.staffOffsets(posCEGA, 12);
check('staffOffsets C4+E4+G4+A4 → [0,0,0,+12]：只有 A 偏旁，C/E/G 保持主列', offCEGA.join(',') === '0,0,0,12', offCEGA.join(','));
const offCEGAlow = core.staffOffsets(posCEGAlow, 12);
check('staffOffsets C3+E3+G3+A3（stem down）→ [0,0,0,-12]：C/E/G 主列，A 偏左', offCEGAlow.join(',') === '0,0,0,-12', offCEGAlow.join(','));
check('staffOffsets A3+C4+G4（无二度）→ [0,0,0] 全列对齐', core.staffOffsets(posACG, 12).join(',') === '0,0,0', core.staffOffsets(posACG, 12).join(','));
const offCD = core.staffOffsets(posCD, 12);
check('staffOffsets C4+D4（二度，stem up）→ [0,+12]：C 主列、D 在符干右侧', offCD.join(',') === '0,12', offCD.join(','));
const offCDE = core.staffOffsets(posCDE, 12);
check('staffOffsets C4+D4+E4（连续二度）→ [0,+12,0]：C/E 同主列、D 偏旁', offCDE.join(',') === '0,12,0', offCDE.join(','));
const offCDG = core.staffOffsets(offPos([[60, 'C'], [62, 'D'], [67, 'G']]), 12);
check('staffOffsets C4+D4+G4 → [0,+12,0]：G 不被带偏', offCDG.join(',') === '0,12,0', offCDG.join(','));
check('staffOffsets C4+E4+G4（仅三度）→ [0,0,0]', core.staffOffsets(posCEG, 12).join(',') === '0,0,0', core.staffOffsets(posCEG, 12).join(','));
check('staffOffsets C4+F4（纯四度）→ [0,0]', core.staffOffsets(offPos([[60, 'C'], [65, 'F']]), 12).join(',') === '0,0');
const offBC = core.staffOffsets(offPos([[59, 'B'], [60, 'C']]), 12);
check('staffOffsets B3+C4（跨谱表二度）→ [0,+12]', offBC.join(',') === '0,12', offBC.join(','));
const offUnsorted = core.staffOffsets(offPos([[67, 'G'], [60, 'C'], [62, 'D']]), 12);
check('staffOffsets 乱序输入 [G4,C4,D4] → [0,0,+12]（按输入下标返回）', offUnsorted.join(',') === '0,0,12', offUnsorted.join(','));
check('staffOffsets Bb7#9（无谱面二度）→ 全 0', core.staffOffsets(posBb9, 12).join(',') === '0,0,0,0,0', core.staffOffsets(posBb9, 12).join(','));
const offCompound = core.staffOffsets(offPos([[60, 'C'], [62, 'D'], [64, 'E'], [67, 'G'], [71, 'B']]), 12);
check('staffOffsets 复合和弦 C4+D4+E4+G4+B4 → [0,+12,0,0,0]', offCompound.join(',') === '0,12,0,0,0', offCompound.join(','));
const offDiatonic = core.staffOffsets(offPos([[59, 'B'], [61, 'C#']]), 12);
check('staffOffsets 按 diatonic 判断：B3+C#4（音高差 2 半音仍是二度）→ [0,+12]', offDiatonic.join(',') === '0,12', offDiatonic.join(','));
const offEnharmonic = core.staffOffsets(offPos([[60, 'C'], [60, 'Dbb']]), 12);
check('staffOffsets 按 diatonic 判断：C4+Dbb4（同音高但 D 位相邻）→ [0,+12]', offEnharmonic.join(',') === '0,12', offEnharmonic.join(','));
check('staffOffsets 同字母变化音 C4+C#4（diatonic 相同）→ [0,0]', core.staffOffsets(offPos([[60, 'C'], [61, 'C#']]), 12).join(',') === '0,0');
check('staffOffsets 支持自定义错位距离（C4+D4, 15）→ [0,15]', core.staffOffsets(posCD, 15).join(',') === '0,15');

// ---- two-note intervals: low → high only, no inversion wording / slash ----
const twoCBb = rec('C Bb');
check('两音 C–Bb → C–Bb，小七度 · 暂不判定和弦性质（无“转位”、无数量词）', twoCBb.name === 'C–Bb' && twoCBb.detail === '小七度 · 暂不判定和弦性质' && !/转位|两音|个不同音/.test(twoCBb.detail), twoCBb.name + ' / ' + twoCBb.detail);
const twoGC = rec('G C');
check('两音 G–C → G–C，强力和弦（G + C，纯四度），无 / 与“转位”', twoGC.name === 'G–C' && twoGC.detail === '强力和弦（G + C，纯四度）' && !/转位/.test(twoGC.detail) && !twoGC.name.includes('/'), twoGC.name + ' / ' + twoGC.detail);
const twoCG = rec('C G');
check('两音 C–G → C5，强力和弦（C + G，纯五度）', twoCG.name === 'C5' && twoCG.detail === '强力和弦（C + G，纯五度）', twoCG.name + ' / ' + twoCG.detail);
check('两音 E–C → 小六度（不显示大三度/转位）', /小六度/.test(rec('E C').detail) && !/转位/.test(rec('E C').detail), rec('E C').detail);
check('两音 C–F# → 三全音', /三全音/.test(rec('C F#').detail) && !/转位/.test(rec('C F#').detail), rec('C F#').detail);
check('两音 detail 均不含“转位”/数量词（两音、个不同音），主名均不含 /',
  ['C Bb', 'G C', 'C G', 'C E', 'E C', 'C F#', 'A G', 'C Eb'].every(function (x) {
    const r = rec(x);
    return !/转位|两音|个不同音/.test(r.detail) && !r.name.includes('/');
  }));

// ---- splitChordName: rich typography parts ----
function splitEquals(name, exp) {
  const p = core.splitChordName(name);
  const ok = p.root === exp.root && p.quality === exp.quality && p.tensions === exp.tensions && p.bass === exp.bass;
  const joined = (p.segments || []).map(s => s.text).join('');
  return { ok: ok && joined === name, p, joined };
}
const splitCases = [
  // baseline (same size as root): quality + extensions; superscript (smaller): accidental alterations & (noN) notes
  ['C6', { root: 'C', quality: '6', tensions: '', bass: null }],
  ['C7', { root: 'C', quality: '7', tensions: '', bass: null }],
  ['C9', { root: 'C', quality: '9', tensions: '', bass: null }],
  ['C11', { root: 'C', quality: '11', tensions: '', bass: null }],
  ['C13', { root: 'C', quality: '13', tensions: '', bass: null }],
  ['Cmaj7', { root: 'C', quality: 'maj7', tensions: '', bass: null }],
  ['Cm7', { root: 'C', quality: 'm7', tensions: '', bass: null }],
  ['Csus4', { root: 'C', quality: 'sus4', tensions: '', bass: null }],
  ['Cdim7', { root: 'C', quality: 'dim7', tensions: '', bass: null }],
  ['C6/9', { root: 'C', quality: '6/9', tensions: '', bass: null }],
  ['Cadd9', { root: 'C', quality: 'add9', tensions: '', bass: null }],
  ['C7alt', { root: 'C', quality: '7alt', tensions: '', bass: null }],
  ['C7b9b13', { root: 'C', quality: '7', tensions: 'b9b13', bass: null }],
  ['C9#11', { root: 'C', quality: '9', tensions: '#11', bass: null }],
  ['Cm7b5', { root: 'C', quality: 'm7', tensions: 'b5', bass: null }],
  ['Cmaj7(no5)/E', { root: 'C', quality: 'maj7', tensions: '(no5)', bass: 'E' }],
  ['Cmaj7#11', { root: 'C', quality: 'maj7', tensions: '#11', bass: null }],
  ['Bb7#9', { root: 'Bb', quality: '7', tensions: '#9', bass: null }],
  ['C#7#9', { root: 'C#', quality: '7', tensions: '#9', bass: null }],
  ['C7#9b13', { root: 'C', quality: '7', tensions: '#9b13', bass: null }],
  ['C7b5b9', { root: 'C', quality: '7', tensions: 'b5b9', bass: null }],
  ['Cmaj7#5', { root: 'C', quality: 'maj7', tensions: '#5', bass: null }],
  ['Cadd#11', { root: 'C', quality: 'add', tensions: '#11', bass: null }],
  ['Cmaj7add11', { root: 'C', quality: 'maj7add11', tensions: '', bass: null }],
  ['C7add11', { root: 'C', quality: '7add11', tensions: '', bass: null }],
  ['C7sus4', { root: 'C', quality: '7sus4', tensions: '', bass: null }],
  ['C9sus4', { root: 'C', quality: '9sus4', tensions: '', bass: null }],
  ['C13sus4', { root: 'C', quality: '13sus4', tensions: '', bass: null }],
  ['Cdim7', { root: 'C', quality: 'dim7', tensions: '', bass: null }],
  ['Caug7', { root: 'C', quality: 'aug7', tensions: '', bass: null }],
  ['CmM7', { root: 'C', quality: 'mM7', tensions: '', bass: null }],
  ['CdimM7', { root: 'C', quality: 'dimM7', tensions: '', bass: null }],
  ['Cm6', { root: 'C', quality: 'm6', tensions: '', bass: null }],
  ['Cm6/9', { root: 'C', quality: 'm6/9', tensions: '', bass: null }],
  ['Cmadd9', { root: 'C', quality: 'madd9', tensions: '', bass: null }],
  ['C6/9/E', { root: 'C', quality: '6/9', tensions: '', bass: 'E' }],
  ['C/E', { root: 'C', quality: '', tensions: '', bass: 'E' }],
  ['C', { root: 'C', quality: '', tensions: '', bass: null }],
  ['Cm', { root: 'C', quality: 'm', tensions: '', bass: null }],
  ['C5', { root: 'C', quality: '5', tensions: '', bass: null }]
];
for (const [n, exp] of splitCases) {
  const r = splitEquals(n, exp);
  check(`splitChordName ${n} → root=${exp.root || "''"}, quality=${exp.quality || "''"}, tensions=${exp.tensions || "''"}, bass=${exp.bass || 'null'}`,
    r.ok, JSON.stringify({ root: r.p.root, quality: r.p.quality, tensions: r.p.tensions, bass: r.p.bass, joined: r.joined }));
}
const splitC7alt = core.splitChordName('C7alt');
check('splitChordName C7alt 的 segments：root:C quality:7alt（全部基线同号）',
  splitC7alt.segments.map(s => s.role + ':' + s.text).join(' ') === 'root:C quality:7alt',
  splitC7alt.segments.map(s => s.role + ':' + s.text).join(' '));
const splitSlash = core.splitChordName('Cmaj7(no5)/E');
check('splitChordName Cmaj7(no5)/E 的 segments：root C → quality maj7 → tensions (no5) → bass /E',
  splitSlash.segments.map(s => s.role + ':' + s.text).join(' ') === 'root:C quality:maj7 tensions:(no5) bass:/E',
  splitSlash.segments.map(s => s.role + ':' + s.text).join(' '));
const splitC7b9 = core.splitChordName('C7b9b13');
check('splitChordName C7b9b13 的 segments：root:C quality:7 tensions:b9b13（7 基线、b9b13 上标）',
  splitC7b9.segments.map(s => s.role + ':' + s.text).join(' ') === 'root:C quality:7 tensions:b9b13',
  splitC7b9.segments.map(s => s.role + ':' + s.text).join(' '));
const splitCadd11 = core.splitChordName('Cadd#11');
check('splitChordName Cadd#11 的 segments：root:C quality:add tensions:#11',
  splitCadd11.segments.map(s => s.role + ':' + s.text).join(' ') === 'root:C quality:add tensions:#11',
  splitCadd11.segments.map(s => s.role + ':' + s.text).join(' '));
const splitC69 = core.splitChordName('C6/9');
check('splitChordName C6/9 的 segments：root:C quality:6/9（无 tensions）',
  splitC69.segments.map(s => s.role + ':' + s.text).join(' ') === 'root:C quality:6/9',
  splitC69.segments.map(s => s.role + ':' + s.text).join(' '));
check('splitChordName 非和弦文本（—）返回 plain 片段',
  core.splitChordName('—').segments.length === 1 && core.splitChordName('—').segments[0].role === 'plain');

// ---- MIDI sustain pedal (CC64) reducer ----
function mkMidiState() { return { held: new Set(), sustained: new Set(), sustainOn: false }; }
function activeFromState(st) {
  return Array.from(new Set([...st.held, ...st.sustained])).sort(function (a, b) { return a - b; });
}
function chordOfState(st) { return core.recognizeMidi(activeFromState(st), { spelling: 'auto' }).name; }

const pedalState = mkMidiState();
core.applyMidiState(pedalState, [0xB0, 64, 63]);
check('CC64 值 63（<64）算松踏板', pedalState.sustainOn === false);
core.applyMidiState(pedalState, [0xB0, 64, 64]);
check('CC64 值 64（>=64）算踩下踏板', pedalState.sustainOn === true);
[60, 64, 67].forEach(n => core.applyMidiState(pedalState, [0x90, n, 100]));
[60, 64, 67].forEach(n => core.applyMidiState(pedalState, [0x80, n, 0]));
check('踩踏板后松开 C4/E4/G4 → held 空、三音进入 sustained、和弦仍是 C',
  pedalState.held.size === 0 && Array.from(pedalState.sustained).sort((a, b) => a - b).join(',') === '60,64,67' && chordOfState(pedalState) === 'C',
  chordOfState(pedalState) + ' / sustained=' + Array.from(pedalState.sustained).sort((a, b) => a - b).join(','));
core.applyMidiState(pedalState, [0x90, 60, 100]);
check('踩踏板时重新按下 C4 → 从 sustained 移除、进入 held',
  pedalState.held.has(60) && !pedalState.sustained.has(60) && pedalState.sustained.size === 2,
  'held=' + Array.from(pedalState.held) + ' sust=' + Array.from(pedalState.sustained));
core.applyMidiState(pedalState, [0xB0, 64, 0]);
check('松踏板 → 清空 sustained，仍按着的 C4 保留（和弦变为 C 单音）',
  pedalState.sustained.size === 0 && pedalState.held.has(60) && pedalState.sustainOn === false && chordOfState(pedalState) === 'C',
  'held=' + Array.from(pedalState.held) + ' sust=' + Array.from(pedalState.sustained) + ' chord=' + chordOfState(pedalState));

// new notes released while pedal down stay; re-press removes; CC123/CC120 clear both
const pedalState2 = mkMidiState();
core.applyMidiState(pedalState2, [0xB0, 64, 127]);
[60, 64, 67].forEach(n => { core.applyMidiState(pedalState2, [0x90, n, 100]); core.applyMidiState(pedalState2, [0x80, n, 0]); });
core.applyMidiState(pedalState2, [0x90, 62, 100]);
core.applyMidiState(pedalState2, [0x80, 62, 0]);
check('踩踏板后新按的 D4 松开也保留 → Cadd9',
  pedalState2.sustained.has(62) && chordOfState(pedalState2) === 'Cadd9', chordOfState(pedalState2));
core.applyMidiState(pedalState2, [0x90, 67, 100]);
check('重新按下已在 sustained 的 G4 → 从 sustained 移除进入 held',
  pedalState2.held.has(67) && !pedalState2.sustained.has(67), 'held=' + Array.from(pedalState2.held) + ' sust=' + Array.from(pedalState2.sustained));
core.applyMidiState(pedalState2, [0xB0, 123, 0]);
check('CC123 All Notes Off 同时清空 held 与 sustained（空状态）',
  pedalState2.held.size === 0 && pedalState2.sustained.size === 0 && chordOfState(pedalState2) === '—', chordOfState(pedalState2));

const pedalState3 = mkMidiState();
core.applyMidiState(pedalState3, [0xB0, 64, 127]);
[60, 64].forEach(n => { core.applyMidiState(pedalState3, [0x90, n, 100]); core.applyMidiState(pedalState3, [0x80, n, 0]); });
core.applyMidiState(pedalState3, [0xB0, 120, 0]);
check('CC120 All Sound Off 同时清空 held 与 sustained',
  pedalState3.held.size === 0 && pedalState3.sustained.size === 0, 'held=' + pedalState3.held.size + ' sust=' + pedalState3.sustained.size);

// two pedal presses in a row: release clears first chord, new press sustains a different chord
const pedalState4 = mkMidiState();
core.applyMidiState(pedalState4, [0xB0, 64, 127]);
[60, 64, 67].forEach(n => { core.applyMidiState(pedalState4, [0x90, n, 100]); core.applyMidiState(pedalState4, [0x80, n, 0]); });
const firstChord = chordOfState(pedalState4);
core.applyMidiState(pedalState4, [0xB0, 64, 0]);
const afterRelease = chordOfState(pedalState4);
core.applyMidiState(pedalState4, [0xB0, 64, 127]);
[65, 69, 72].forEach(n => { core.applyMidiState(pedalState4, [0x90, n, 100]); core.applyMidiState(pedalState4, [0x80, n, 0]); });
const secondChord = chordOfState(pedalState4);
core.applyMidiState(pedalState4, [0xB0, 64, 0]);
check('连续两次踩踏板：第一次 C → 松踏板清空 → 再踩踏板 F → 松踏板清空',
  firstChord === 'C' && afterRelease === '—' && secondChord === 'F' && chordOfState(pedalState4) === '—',
  [firstChord, afterRelease, secondChord, chordOfState(pedalState4)].join(' → '));

// pedal up while other notes still physically held
const pedalState5 = mkMidiState();
core.applyMidiState(pedalState5, [0xB0, 64, 127]);
[60, 64, 67].forEach(n => core.applyMidiState(pedalState5, [0x90, n, 100]));
core.applyMidiState(pedalState5, [0x80, 60, 0]);
core.applyMidiState(pedalState5, [0x80, 64, 0]);
core.applyMidiState(pedalState5, [0xB0, 64, 0]);
check('松踏板时：sustained 清空、仍按着的 G4 保留（和弦变为 G 单音）',
  pedalState5.sustained.size === 0 && Array.from(pedalState5.held).join(',') === '67' && chordOfState(pedalState5) === 'G',
  chordOfState(pedalState5) + ' / held=' + Array.from(pedalState5.held));

// ---- scale matching (exact pitch-class set, >= 5 notes) ----
function scaleNames(res) { return res.scales.map(x => x.name); }
function scaleCands(res) { return res.candidates.filter(c => c.kind === 'scale').map(c => c.name); }

const scMajor = rec('C D E F G A B');
check('音阶：C D E F G A B（低音 C）→ C 伊奥尼亚 Ionian + 别名 C 大调音阶 / A 自然小调',
  scMajor.scales[0] && scMajor.scales[0].name === 'C 伊奥尼亚 Ionian' &&
  scaleNames(scMajor).join(' | ') === 'C 伊奥尼亚 Ionian | C 大调音阶 | A 自然小调' &&
  scaleCands(scMajor).join(' | ') === 'C 伊奥尼亚 Ionian | C 大调音阶 | A 自然小调',
  scaleNames(scMajor).join(' | '));
check('音阶：按满大调音阶时主名仍为和弦（C E G B D F A → Cmaj13），音阶列入也可看作',
  scMajor.kind === 'chord' && scMajor.name === 'Cmaj13' && scaleCands(scMajor).length === 3,
  scMajor.name + ' / ' + scaleCands(scMajor).join(', '));

const scDorian = rec('D E F G A B C');
check('音阶：低音 D 同一七音集合 → D 多利亚 Dorian + 别名 C 大调音阶 / A 自然小调',
  scDorian.scales[0].name === 'D 多利亚 Dorian' && scaleNames(scDorian).join(' | ') === 'D 多利亚 Dorian | C 大调音阶 | A 自然小调',
  scaleNames(scDorian).join(' | '));
check('音阶：E 弗里吉亚 Phrygian', rec('E F G A B C D').scales[0].name === 'E 弗里吉亚 Phrygian', rec('E F G A B C D').scales[0].name);
check('音阶：F 利底亚 Lydian', rec('F G A B C D E').scales[0].name === 'F 利底亚 Lydian', rec('F G A B C D E').scales[0].name);
check('音阶：G 混合利底亚 Mixolydian', rec('G A B C D E F').scales[0].name === 'G 混合利底亚 Mixolydian', rec('G A B C D E F').scales[0].name);
check('音阶：A 爱奥利亚 Aeolian + 别名 C 大调音阶 / A 自然小调',
  rec('A B C D E F G').scales[0].name === 'A 爱奥利亚 Aeolian' && scaleNames(rec('A B C D E F G')).join(' | ') === 'A 爱奥利亚 Aeolian | C 大调音阶 | A 自然小调',
  scaleNames(rec('A B C D E F G')).join(' | '));
check('音阶：B 洛克里亚 Locrian', rec('B C D E F G A').scales[0].name === 'B 洛克里亚 Locrian', rec('B C D E F G A').scales[0].name);

// melodic minor family (7 modes)
const scMel = rec('C D Eb F G A B');
check('音阶：C 旋律小调（旋律小调家族主调）', scMel.scales[0].name === 'C 旋律小调' && scMel.scales.length === 1, scaleNames(scMel).join(' | '));
check('音阶：D Dorian b2（C 旋律小调第二调式）+ 别名 C 旋律小调',
  rec('D Eb F G A B C').scales[0].name === 'D Dorian b2' && scaleNames(rec('D Eb F G A B C')).join(' | ') === 'D Dorian b2 | C 旋律小调',
  scaleNames(rec('D Eb F G A B C')).join(' | '));
check('音阶：Eb Lydian augmented', rec('Eb F G A B C D').scales[0].name === 'Eb Lydian augmented', rec('Eb F G A B C D').scales[0].name);
check('音阶：F Lydian dominant（利底亚属）', rec('F G A B C D Eb').scales[0].name === 'F Lydian dominant（利底亚属）', rec('F G A B C D Eb').scales[0].name);
check('音阶：G Mixolydian b6', rec('G A B C D Eb F').scales[0].name === 'G Mixolydian b6', rec('G A B C D Eb F').scales[0].name);
check('音阶：A Locrian ♮2', rec('A B C D Eb F G').scales[0].name === 'A Locrian ♮2', rec('A B C D Eb F G').scales[0].name);
check('音阶：B Alt 变化音阶（旋律小调第七调式）+ 别名 C 旋律小调',
  rec('B C D Eb F G A').scales[0].name === 'B Alt 变化音阶' && scaleNames(rec('B C D Eb F G A')).join(' | ') === 'B Alt 变化音阶 | C 旋律小调',
  scaleNames(rec('B C D Eb F G A')).join(' | '));
check('音阶：C Alt 变化音阶（1 b2 b3 b4 b5 b6 b7 = C Db Eb E F# Ab Bb）',
  rec('C Db Eb E F# Ab Bb').scales[0].name === 'C Alt 变化音阶', rec('C Db Eb E F# Ab Bb').scales[0].name);

// harmonic minor family / harmonic major / bebop
check('音阶：C 和声小调', rec('C D Eb F G Ab B').scales[0].name === 'C 和声小调', rec('C D Eb F G Ab B').scales[0].name);
check('音阶：G 弗里吉亚属 Phrygian dominant + 别名 C 和声小调',
  rec('G Ab B C D Eb F').scales[0].name === 'G 弗里吉亚属 Phrygian dominant' && scaleNames(rec('G Ab B C D Eb F')).join(' | ') === 'G 弗里吉亚属 Phrygian dominant | C 和声小调',
  scaleNames(rec('G Ab B C D Eb F')).join(' | '));
check('音阶：C 和声大调', rec('C D E F G Ab B').scales[0].name === 'C 和声大调', rec('C D E F G Ab B').scales[0].name);
check('音阶：C Bebop dominant', rec('C D E F G A Bb B').scales[0].name === 'C Bebop dominant', rec('C D E F G A Bb B').scales[0].name);
check('音阶：C Bebop major', rec('C D E F G Ab A B').scales[0].name === 'C Bebop major', rec('C D E F G Ab A B').scales[0].name);

// pentatonic / blues
const scMajPent = rec('C D E G A');
check('音阶：C D E G A → C 大调五声音阶 + 别名 A 小调五声音阶',
  scMajPent.scales[0].name === 'C 大调五声音阶' && scaleNames(scMajPent).join(' | ') === 'C 大调五声音阶 | A 小调五声音阶',
  scaleNames(scMajPent).join(' | '));
const scMinPent = rec('A C D E G');
check('音阶：A C D E G → A 小调五声音阶 + 别名 C 大调五声音阶',
  scMinPent.scales[0].name === 'A 小调五声音阶' && scaleNames(scMinPent).join(' | ') === 'A 小调五声音阶 | C 大调五声音阶',
  scaleNames(scMinPent).join(' | '));
const scMinBlues = rec('C Eb F F# G Bb');
check('音阶：C Eb F F# G Bb → C 小调布鲁斯音阶 + 别名 Eb 大调布鲁斯音阶',
  scMinBlues.scales[0].name === 'C 小调布鲁斯音阶' && scaleNames(scMinBlues).join(' | ') === 'C 小调布鲁斯音阶 | Eb 大调布鲁斯音阶',
  scaleNames(scMinBlues).join(' | '));
check('音阶：C D Eb E G A → C 大调布鲁斯音阶 + 别名 A 小调布鲁斯音阶',
  rec('C D Eb E G A').scales[0].name === 'C 大调布鲁斯音阶' && scaleNames(rec('C D Eb E G A')).join(' | ') === 'C 大调布鲁斯音阶 | A 小调布鲁斯音阶',
  scaleNames(rec('C D Eb E G A')).join(' | '));

// symmetric scales
const scWhole = rec('C D E F# G# A#');
check('音阶：C D E F# G# A# → C 全音音阶（对称音阶不刷别名）',
  scWhole.scales[0].name === 'C 全音音阶' && scWhole.scales.length === 1, scaleNames(scWhole).join(' | '));
check('音阶：C Db Eb E F# G A Bb → C 减音阶（半-全）',
  rec('C Db Eb E F# G A Bb').scales[0].name === 'C 减音阶（半-全）', rec('C Db Eb E F# G A Bb').scales[0].name);
check('音阶：C D Eb F Gb Ab A B → C 减音阶（全-半）',
  rec('C D Eb F Gb Ab A B').scales[0].name === 'C 减音阶（全-半）', rec('C D Eb F Gb Ab A B').scales[0].name);
const scDimTypo = rec('C D Eb F G Ab A B');
check('音阶：非标准集合 C D Eb F G Ab A B（缺 Gb 的旧笔误）不报任何音阶',
  scDimTypo.scales.length === 0 && scaleCands(scDimTypo).length === 0, scaleNames(scDimTypo).join(' | '));
const scChromatic = rec('C C# D D# E F F# G G# A A# B');
check('音阶：12 个半音 → C 半音阶（无别名）',
  scChromatic.scales[0].name === 'C 半音阶' && scChromatic.scales.length === 1, scaleNames(scChromatic).join(' | '));

check('音阶：普通和弦 C E G（3 音）不报音阶', rec('C E G').scales.length === 0 && scaleCands(rec('C E G')).length === 0);
check('音阶：4 音 C E G A 也不报音阶（需 ≥5 个不同音）', rec('C E G A').scales.length === 0 && scaleCands(rec('C E G A')).length === 0);
check('音阶：matchScales 纯函数直接调用（C 伊奥尼亚 / 三音返回 null）',
  core.matchScales([0, 2, 4, 5, 7, 9, 11], 0).primary.name === 'C 伊奥尼亚 Ionian' && core.matchScales([0, 4, 7], 0).primary === null);
check('音阶：所有匹配别名数 ≤ 2',
  [scMajor, scDorian, rec('A B C D E F G'), scMajPent, scMinPent, scMinBlues, scWhole, scChromatic,
   rec('D Eb F G A B C'), rec('G Ab B C D Eb F')].every(r => r.scales.filter(x => !x.primary).length <= 2));

const selftest = core.runSelfTest();
check('内置 runSelfTest 全部通过', selftest.failed === 0, selftest.passed + '/' + selftest.total);

const requiredFailed = failures.length;
console.log('=== Chord Namer 命名测试 ===');
console.log(`页面核心提取: index.html#chord-core  (${(m[1].length / 1024).toFixed(1)} KB)`);
console.log(`核心用例: ${pass} / ${cases.length} 通过`);
if (failures.length) {
  for (const f of failures) {
    console.log(`  ✗ ${f.input} → 期望 ${f.expected}，实际 ${f.actual}  候选: ${f.candidates.join(', ')}`);
  }
}
console.log('附加用例:');
let extraFail = 0;
for (const e of extra) {
  console.log(`  ${e.pass ? '✓' : '✗'} ${e.label}${e.detail ? '  [' + e.detail + ']' : ''}`);
  if (!e.pass) extraFail++;
}
console.log(`内置自测: ${selftest.passed}/${selftest.total}`);
const ok = requiredFailed === 0 && extraFail === 0 && selftest.failed === 0;
console.log(ok ? '\n全部通过 ✅' : '\n存在失败 ❌');
process.exit(ok ? 0 : 1);

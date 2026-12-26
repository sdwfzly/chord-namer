#!/usr/bin/env node
/*
 * UI verification without npm dependencies:
 * drives headless Chrome over the DevTools protocol using Node's built-in WebSocket
 * (Node 22+; tested on Node 26).
 *
 * Usage: node tools/verify-ui.mjs
 * Outputs: screenshots/desktop-1280.png, screenshots/mobile-380.png,
 *          screenshots/selftest.png, screenshots/aliases.png, screenshots/ui-report.json
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const indexUrl = 'file://' + path.join(root, 'index.html');
const outDir = path.join(root, 'screenshots');
fs.mkdirSync(outDir, { recursive: true });

const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
].find(p => fs.existsSync(p));
if (!CHROME) {
  console.error('未找到 Chrome，可通过 CHROME_PATH 指定可执行文件路径');
  process.exit(2);
}

const port = 9333 + Math.floor(Math.random() * 200);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chord-namer-chrome-'));
const args = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', '--disable-background-networking', '--mute-audio',
  '--autoplay-policy=no-user-gesture-required',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'
];
const chrome = spawn(CHROME, args, { stdio: 'ignore' });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitJson(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {}
    await sleep(150);
  }
  throw new Error('Chrome DevTools 未就绪: ' + url);
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', () => reject(new Error('WS 连接失败')));
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        const waiters = this.events.get(msg.method);
        if (waiters && waiters.length) {
          this.events.set(msg.method, []);
          waiters.forEach(w => w(msg.params));
        }
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  once(method) {
    return new Promise(resolve => {
      const list = this.events.get(method) || [];
      list.push(resolve);
      this.events.set(method, list);
    });
  }
  async eval(expression, awaitPromise = true) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
    if (r.exceptionDetails) {
      throw new Error('页面脚本异常: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    }
    return r.result.value;
  }
  async navigate(url) {
    const loaded = this.once('Page.loadEventFired');
    await this.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(8000)]);
    await sleep(250);
  }
  async viewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 1, mobile
    });
    await sleep(150);
  }
  async screenshot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  async click(selector, { ctrl = false, shift = false, x = 0.5, y = 0.6 } = {}) {
    const rect = await this.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width * ${x}, y: r.top + r.height * ${y} };
    })()`);
    if (!rect) throw new Error('找不到元素: ' + selector);
    const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y, modifiers });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', buttons: 1, clickCount: 1, modifiers });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', buttons: 0, clickCount: 1, modifiers });
    await sleep(120);
  }
}

const checks = [];
function check(name, cond, detail = '') {
  checks.push({ name, pass: !!cond, detail });
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? '  [' + detail + ']' : ''}`);
}

let cdp;
try {
  await waitJson(`http://127.0.0.1:${port}/json/version`);
  const list = await waitJson(`http://127.0.0.1:${port}/json/list`);
  const page = list.find(t => t.type === 'page');
  cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  // helpers evaluated in page
  const chordText = () => cdp.eval(`document.querySelector('[data-testid="chord-name"]').textContent`);
  const altsText = () => cdp.eval(`document.querySelector('[data-testid="chord-alts"]').textContent.replace(/\\s+/g, ' ').trim()`);
  const notesText = () => cdp.eval(`document.querySelector('[data-testid="notes-list"]').textContent.replace(/\\s+/g, ' ').trim()`);
  const blackHasNoLabel = () => cdp.eval(`Array.from(document.querySelectorAll('#piano .key.black')).every(k => k.textContent.trim() === '')`);
  const whiteLabels = () => cdp.eval(`Array.from(document.querySelectorAll('#piano .key.white')).map(k => k.textContent.trim())`);

  // ---------- desktop 1280 ----------
  await cdp.viewport(1280, 860, false);
  await cdp.navigate(indexUrl + '?demo=C4,E4,G4,A4');
  await sleep(400);
  const deskName = await chordText();
  check('桌面：?demo 载入 C6（C4 E4 G4 A4）', deskName === 'C6', deskName);
  check('桌面：C6 也可看作 Am7/C', (await altsText()).includes('Am7/C'), await altsText());
  const deskDetail = await cdp.eval(`document.querySelector('[data-testid="chord-detail"]').textContent`);
  check('详情行：C6 → 原位（根音 C），不含“共 N 个不同音”', deskDetail === '原位（根音 C）' && !/不同音|共 /.test(deskDetail), deskDetail);
  const deskNotes = await notesText();
  check('桌面：C6 按下的音芯片 C4 E4 G4 A4', /C4.*E4.*G4.*A4/.test(deskNotes), deskNotes);

  // grand staff on initial C6 (voiced C4 E4 G4 A4) rendered by VexFlow
  check('五线谱区域：只有干净谱表（无“五线谱”标题 / 无音符信息行 / 无空谱表提示）',
    await cdp.eval(`!document.querySelector('.staff-head') && !document.querySelector('.staff-title') && !document.querySelector('[data-testid="staff-info"]') && !document.querySelector('.hero-staff .staff-info')`));
  check('五线谱：本地加载 VexFlow 5.12.0（vendor/vexflow.js）', await cdp.eval(`!!window.VexFlow && VexFlow.BUILD.VERSION === '5.12.0'`), await cdp.eval(`window.VexFlow && VexFlow.BUILD.VERSION`));
  check('五线谱：高音谱号 + 低音谱号共 2 个（VexFlow clef）', (await cdp.eval(`document.querySelectorAll('#staff .vf-clef').length`)) === 2);
  check('五线谱：大谱表 2 个谱表（VexFlow Stave）', (await cdp.eval(`document.querySelectorAll('#staff .vf-stave').length`)) === 2);
  check('五线谱：C6 画出 4 个符头（VexFlow notehead）', (await cdp.eval(`document.querySelectorAll('#staff .vf-notehead').length`)) === 4);
  const dbgC6 = await cdp.eval(`window.__staffDebug`);
  check('五线谱：C4/E4/G4/A4 全在高音谱表（低音谱表无音符）', dbgC6.perStaff.treble.count === 4 && dbgC6.perStaff.bass.count === 0, JSON.stringify({ treble: dbgC6.perStaff.treble.count, bass: dbgC6.perStaff.bass.count }));
  check('五线谱：无临时升降号（notehead 无额外 accidental 字形）', (await cdp.eval(`document.querySelectorAll('#staff .vf-notehead text').length`)) === 4);
  const hxC6 = dbgC6.perStaff.treble.heads.map(h => h.x);
  check('五线谱：C6 中 C/E/G 同列、仅 A 二度错位（VexFlow displacementColumn 自动处理）',
    hxC6.length === 4 && hxC6[0] === hxC6[1] && hxC6[1] === hxC6[2] && hxC6[3] > hxC6[0] && dbgC6.perStaff.treble.heads[3].displaced === true,
    hxC6.join(','));
  check('五线谱：C6 stem up（autoStem），高音谱表 1 根符干',
    dbgC6.perStaff.treble.stemDir === 1 && (await cdp.eval(`document.querySelectorAll('#staff .vf-stem').length`)) === 1,
    'stemDir=' + dbgC6.perStaff.treble.stemDir);
  check('五线谱：C4 高音谱表下加一线（VexFlow 自动画加线）', (await cdp.eval(`document.querySelectorAll('#staff .vf-stavenote > path').length`)) >= 1);
  check('五线谱：最低音 C4 符头蓝色高亮（#3f7fe8，与按下的音芯片一致）',
    (await cdp.eval(`Array.from(document.querySelectorAll('#staff .vf-notehead')).filter(n => n.getAttribute('fill') === '#3f7fe8').length`)) === 1);

  // desktop layout: chord name + compact staff in one card, staff left (~1/4), info right (~3/4)
  const layout = await cdp.eval(`(() => {
    const card = document.querySelector('.hero-card').getBoundingClientRect();
    const staff = document.querySelector('.hero-staff').getBoundingClientRect();
    const info = document.querySelector('.hero-info').getBoundingClientRect();
    const svg = document.querySelector('#staff').getBoundingClientRect();
    const name = document.querySelector('[data-testid="chord-name"]').getBoundingClientRect();
    return {
      cardW: card.width, staffW: staff.width, staffRight: staff.right,
      infoLeft: info.left, infoRight: info.right, cardRight: card.right,
      svgW: svg.width, nameLeft: name.left, nameRight: name.right,
      ratio: staff.width / card.width,
      oldCards: document.querySelectorAll('.chord-card, .staff-card').length
    };
  })()`);
  check('布局：桌面和弦名与五线谱合并到同一卡片（五线谱在左，信息在右）',
    layout.oldCards === 0 && layout.staffRight <= layout.infoLeft + 1 && layout.nameLeft >= layout.infoLeft && layout.infoRight <= layout.cardRight + 1,
    JSON.stringify({ staffRight: Math.round(layout.staffRight), infoLeft: Math.round(layout.infoLeft), nameLeft: Math.round(layout.nameLeft) }));
  check('布局：五线谱约占卡片 1/4 宽度（18%–32%）', layout.ratio >= 0.18 && layout.ratio <= 0.32, layout.ratio.toFixed(3));
  check('布局：紧凑五线谱宽度 160–340px', layout.svgW >= 160 && layout.svgW <= 340, Math.round(layout.svgW) + 'px');
  check('布局：和弦名在右栏且未越出卡片', layout.nameRight <= layout.infoRight + 1 && layout.nameLeft > layout.staffRight, `${Math.round(layout.nameLeft)}–${Math.round(layout.nameRight)}`);
  const deskOverflow = await cdp.eval(`document.documentElement.scrollWidth <= window.innerWidth`);
  check('桌面 1280：页面无横向溢出', deskOverflow, await cdp.eval(`document.documentElement.scrollWidth + ' / ' + window.innerWidth`));
  check('顶部已移除「声音」按钮与「记谱」下拉', await cdp.eval(`document.getElementById('soundBtn') === null && document.getElementById('spellingSelect') === null`));
  check('localStorage 不再写入 sound / spelling 偏好', await cdp.eval(`localStorage.getItem('chord-namer-sound') === null && localStorage.getItem('chord-namer-spelling') === null`));
  check('页面不再含 AudioContext / playTone 代码', await cdp.eval(`typeof window.ChordNamer.playTone === 'undefined' && typeof window.playTone === 'undefined'`));
  check('桌面：显示 no5 开关默认开', (await cdp.eval(`document.getElementById('showNo5').checked`)) === true);
  check('钢琴键盘：黑键均无音名文字标签', await blackHasNoLabel());
  const wLabels = await whiteLabels();
  check('钢琴键盘：白键保留音名标签（C D E F G A B）',
    wLabels.length === 29 && wLabels.every(t => /^[A-G]/.test(t)) && wLabels[0].startsWith('C') && wLabels.slice(1, 7).join(',') === 'D,E,F,G,A,B',
    wLabels.slice(0, 7).join(','));
  const copyCheck = await cdp.eval(`({
    subtitle: !!document.querySelector('.brand p'),
    hint: !!document.querySelector('.hint'),
    footer: !!document.querySelector('footer'),
    heroStaffTitle: !!document.querySelector('.hero-staff .staff-title') || !!document.querySelector('.hero-staff .staff-info'),
    chordLabel: !!document.querySelector('.chord-label') || document.body.innerText.includes('当前和弦'),
    controls: ['midiBtn','chordMode','showNo5','clearBtn','demoBtn'].every(id => !!document.getElementById(id)),
    brand: (document.querySelector('.brand h1') || {}).textContent
  })`);
  check('零碎文案已删除：无副标题 / 无操作说明行 / 无页脚 / 无五线谱标题行 / 无「当前和弦」标签',
    !copyCheck.subtitle && !copyCheck.hint && !copyCheck.footer && !copyCheck.heroStaffTitle && !copyCheck.chordLabel,
    JSON.stringify(copyCheck));
  check('品牌名与控件保留（连接 MIDI / 多选模式 / 显示 no5 / 清空 / 演示和弦）',
    copyCheck.controls === true && copyCheck.brand === 'Chord Namer', JSON.stringify({ controls: copyCheck.controls, brand: copyCheck.brand }));
  // ---------- Chordie-style light theme colors ----------
  const theme = await cdp.eval(`(() => {
    const cs = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo || null);
    const body = cs('body'), card = cs('.hero-card'), name = cs('[data-testid="chord-name"]');
    const cardAfter = getComputedStyle(document.querySelector('.hero-card'), '::after');
    const whiteDown = document.querySelector('.key.white.down');
    const whiteUp = document.querySelector('.key.white:not(.down)');
    const blackKey = document.querySelector('.key.black');
    const bassChip = document.querySelector('.note-chip.bass');
    const noteChip = Array.from(document.querySelectorAll('.note-chip')).find(c => !c.classList.contains('bass'));
    const altChip = document.querySelector('.alt-chip');
    const stemPath = document.querySelector('#staff .vf-stem path');
    return {
      bodyBg: body.backgroundColor, bodyImg: body.backgroundImage,
      cardBg: card.backgroundColor, cardBorder: card.borderTopColor, cardShadow: card.boxShadow, cardAfter: cardAfter.content, cardAfterBg: cardAfter.backgroundImage,
      nameColor: name.color, nameFill: name.webkitTextFillColor, nameBg: name.backgroundImage,
      whiteDownBg: whiteDown ? getComputedStyle(whiteDown).backgroundColor : null,
      whiteUpBg: whiteUp ? getComputedStyle(whiteUp).backgroundColor : null,
      blackBg: getComputedStyle(blackKey).backgroundColor,
      bassChipBg: bassChip ? getComputedStyle(bassChip).backgroundColor : null,
      noteChipBg: noteChip ? getComputedStyle(noteChip).backgroundColor : null,
      altChipBg: altChip ? getComputedStyle(altChip).backgroundColor : null,
      altChipColor: altChip ? getComputedStyle(altChip).color : null,
      stemStroke: stemPath ? getComputedStyle(stemPath).stroke : null,
      accent: getComputedStyle(document.getElementById('chordMode')).accentColor
    };
  })()`);
  check('浅色主题：页面浅灰底 #f2f2f2、无背景渐变/光晕',
    theme.bodyBg === 'rgb(242, 242, 242)' && theme.bodyImg === 'none' && theme.cardAfter === 'none' && theme.cardAfterBg === 'none',
    JSON.stringify({ bg: theme.bodyBg, img: theme.bodyImg, after: theme.cardAfter }));
  check('浅色主题：卡片白底 #fff + 浅灰边框 #d7d7d7 + 轻微阴影',
    theme.cardBg === 'rgb(255, 255, 255)' && theme.cardBorder === 'rgb(215, 215, 215)' && theme.cardShadow !== 'none',
    JSON.stringify({ bg: theme.cardBg, border: theme.cardBorder, shadow: theme.cardShadow }));
  check('浅色主题：和弦名纯黑、无渐变文字',
    theme.nameColor === 'rgb(0, 0, 0)' && theme.nameFill === 'rgb(0, 0, 0)' && theme.nameBg === 'none',
    JSON.stringify({ color: theme.nameColor, fill: theme.nameFill, bgImage: theme.nameBg }));
  check('浅色主题：VexFlow 符干/加线为黑色',
    theme.stemStroke === 'rgb(0, 0, 0)', theme.stemStroke);
  check('浅色主题：黑键 #222、白键 #fff、按下白键浅蓝 #a9c7f5',
    theme.blackBg === 'rgb(34, 34, 34)' && theme.whiteUpBg === 'rgb(255, 255, 255)' && theme.whiteDownBg === 'rgb(169, 199, 245)',
    JSON.stringify({ black: theme.blackBg, white: theme.whiteUpBg, down: theme.whiteDownBg }));
  check('浅色主题：chips — 也可看作白/浅灰底黑字，按下的音浅蓝底；checkbox 浅蓝 accent',
    theme.altChipBg === 'rgb(247, 247, 247)' && theme.altChipColor === 'rgb(34, 34, 34)' &&
    theme.noteChipBg === 'rgb(228, 239, 255)' && theme.bassChipBg === 'rgb(169, 199, 245)' &&
    theme.accent === 'rgb(63, 127, 232)',
    JSON.stringify({ alt: theme.altChipBg, note: theme.noteChipBg, bass: theme.bassChipBg, accent: theme.accent }));

  check('MIDI 状态行：无初始占位（“正在检查…”已移除），仅在有消息时显示',
    await cdp.eval(`!document.getElementById('midiText').textContent.includes('正在检查') && document.getElementById('midiStatus').classList.contains('show') === (document.getElementById('midiText').textContent.trim().length > 0) && document.getElementById('midiStatus').classList.contains('show')`),
    await cdp.eval(`document.getElementById('midiText').textContent.slice(0, 40)`));
  await cdp.screenshot(path.join(outDir, 'desktop-1280.png'));

  // ---------- chord name rich typography + two-note intervals ----------
  const nameParts = () => cdp.eval(`(() => {
    const n = document.querySelector('[data-testid="chord-name"]');
    const info = {};
    ['root', 'quality', 'tensions', 'bass'].forEach(role => {
      const s = n.querySelector('.cn-' + role);
      info[role] = s ? { text: s.textContent, fontSize: parseFloat(getComputedStyle(s).fontSize), valign: getComputedStyle(s).verticalAlign } : null;
    });
    const rootEl = n.querySelector('.cn-root');
    const infoEl = document.querySelector('.hero-info').getBoundingClientRect();
    const nameRect = n.getBoundingClientRect();
    return {
      text: n.textContent, rootSize: rootEl ? parseFloat(getComputedStyle(rootEl).fontSize) : null,
      parts: info, nameRight: nameRect.right, infoRight: infoEl.right,
      detail: document.querySelector('[data-testid="chord-detail"]').textContent,
      chipChildCount: Array.from(document.querySelectorAll('.alt-chip')).map(c => c.children.length)
    };
  })()`);

  const typoC6 = await nameParts();
  check('排版：C6 → 根音 C 与 6 同基线同字号（6 归入 quality 基线组，无上标）',
    typoC6.text === 'C6' && typoC6.parts.root && typoC6.parts.root.text === 'C' &&
    typoC6.parts.quality && typoC6.parts.quality.text === '6' &&
    Math.abs(typoC6.parts.quality.fontSize - typoC6.rootSize) < 0.6 &&
    /baseline/.test(typoC6.parts.quality.valign) && !typoC6.parts.tensions,
    JSON.stringify(typoC6.parts));

  await cdp.eval(`ChordNamer.setNotes(['E','B','C'])`);
  const typoFull = await nameParts();
  check('排版：Cmaj7(no5)/E 拆为 root C、quality maj7（基线同号）、tensions (no5)（小字上标）、bass /E（正常字号）',
    typoFull.text === 'Cmaj7(no5)/E' && typoFull.parts.root && typoFull.parts.root.text === 'C' &&
    typoFull.parts.quality && typoFull.parts.quality.text === 'maj7' &&
    typoFull.parts.tensions && typoFull.parts.tensions.text === '(no5)' &&
    typoFull.parts.bass && typoFull.parts.bass.text === '/E', JSON.stringify(typoFull.parts));
  check('详情行：Cmaj7(no5)/E → 第一转位（低音 E），不含“共 N 个不同音”', typoFull.detail === '第一转位（低音 E）', typoFull.detail);
  const tRatio = typoFull.parts.tensions.fontSize / typoFull.rootSize;
  check('排版：root / quality / bass 同字号同基线；仅 tensions 为约 0.6em 上标（super）',
    Math.abs(typoFull.parts.quality.fontSize - typoFull.rootSize) < 0.6 && /baseline/.test(typoFull.parts.quality.valign) &&
    Math.abs(typoFull.parts.bass.fontSize - typoFull.rootSize) < 0.6 && /baseline/.test(typoFull.parts.bass.valign) &&
    /super/.test(typoFull.parts.tensions.valign) && tRatio >= 0.5 && tRatio <= 0.7,
    JSON.stringify({ root: typoFull.rootSize, q: typoFull.parts.quality, t: typoFull.parts.tensions, b: typoFull.parts.bass, ratio: tRatio }));
  check('排版：桌面长名称 Cmaj7(no5)/E 不溢出右栏', typoFull.nameRight <= typoFull.infoRight + 1,
    `${Math.round(typoFull.nameRight)} <= ${Math.round(typoFull.infoRight)}`);
  check('候选 chips 保持纯文本（无子元素）', typoFull.chipChildCount.length > 0 && typoFull.chipChildCount.every(n => n === 0), JSON.stringify(typoFull.chipChildCount));
  await cdp.screenshot(path.join(outDir, 'typography-1280.png'));

  // required examples: baseline group (root/quality/extensions same size) vs small superscript alterations
  async function typoCase(notes, expectName, expQuality, expTensions) {
    await cdp.eval(`ChordNamer.setNotes(${JSON.stringify(notes)})`);
    const t = await nameParts();
    const root = t.parts.root;
    const q = t.parts.quality;
    const ten = t.parts.tensions;
    const qOk = expQuality === ''
      ? !q
      : (q && q.text === expQuality && Math.abs(q.fontSize - t.rootSize) < 0.6 && /baseline/.test(q.valign));
    const tOk = expTensions === ''
      ? !ten
      : (ten && ten.text === expTensions && /super/.test(ten.valign) && (ten.fontSize / t.rootSize) >= 0.5 && (ten.fontSize / t.rootSize) <= 0.7);
    check(`排版：${expectName} → quality「${expQuality || '空'}」基线同号` + (expTensions ? ` + tensions「${expTensions}」小字上标` : '（无上标）'),
      t.text === expectName && root && qOk && tOk, JSON.stringify(t.parts));
  }
  await typoCase(['C','E','G','Bb'], 'C7', '7', '');
  await typoCase(['C','E','G','B'], 'Cmaj7', 'maj7', '');
  await typoCase(['C','E','G','Bb','Db'], 'C7b9', '7', 'b9');
  await typoCase(['C','E','G','Bb','Db','Ab'], 'C7b9b13', '7', 'b9b13');
  await typoCase(['C','E','G','Bb','D','F#'], 'C9#11', '9', '#11');
  await typoCase(['C','Eb','Gb','Bb'], 'Cm7b5', 'm7', 'b5');
  await typoCase(['C','E','G','B','F#'], 'Cmaj7#11', 'maj7', '#11');
  await typoCase(['C','E','G','A','D'], 'C6/9', '6/9', '');
  await typoCase(['C','E','G','D'], 'Cadd9', 'add9', '');
  await typoCase(['C','F','G'], 'Csus4', 'sus4', '');
  await typoCase(['C','Eb','Gb','A'], 'Cdim7', 'dim7', '');

  const twoInfo = () => cdp.eval(`(() => {
    const n = document.querySelector('[data-testid="chord-name"]');
    return { name: n.textContent, detail: document.querySelector('[data-testid="chord-detail"]').textContent, spans: n.querySelectorAll('span').length };
  })()`);
  await cdp.eval(`ChordNamer.setNotes(['C','Bb'])`);
  const twoCBb = await twoInfo();
  check('两音 C–Bb → 主名 C–Bb，详情「小七度 · 暂不判定和弦性质」（无“转位”、无数量词、无“/”）',
    twoCBb.name === 'C–Bb' && twoCBb.detail === '小七度 · 暂不判定和弦性质' && !/转位|两音|个不同音/.test(twoCBb.detail) && !twoCBb.name.includes('/'), JSON.stringify(twoCBb));
  await cdp.screenshot(path.join(outDir, 'two-note.png'));
  await cdp.eval(`ChordNamer.setNotes(['G','C'])`);
  const twoGC = await twoInfo();
  check('两音 G–C → 主名 G–C，详情强力和弦（G + C，纯四度），无“转位”/无“/”',
    twoGC.name === 'G–C' && twoGC.detail === '强力和弦（G + C，纯四度）' && !twoGC.name.includes('/'), JSON.stringify(twoGC));
  await cdp.eval(`ChordNamer.setNotes(['C','G'])`);
  const twoCG = await twoInfo();
  check('两音 C–G → 主名 C5，强力和弦（C + G，纯五度）',
    twoCG.name === 'C5' && twoCG.detail === '强力和弦（C + G，纯五度）', JSON.stringify(twoCG));

  // ---------- scale chips in 也可看作 (exact pitch-class set, >=5 notes) ----------
  const scaleChips = () => cdp.eval(`Array.from(document.querySelectorAll('#chordAlts .alt-chip.scale')).map(c => ({ text: c.textContent, children: c.children.length }))`);
  const scaleTexts = async () => (await scaleChips()).map(c => c.text);

  await cdp.eval(`ChordNamer.setNotes(['C','D','E','F','G','A','B'])`);
  let scTexts = await scaleTexts();
  const scChipDom = await scaleChips();
  check('音阶 chips：C D E F G A B（主名仍 Cmaj13）→ C 伊奥尼亚 Ionian + C 大调音阶 / A 自然小调',
    (await chordText()) === 'Cmaj13' &&
    scTexts.join(' | ') === '音阶：C 伊奥尼亚 Ionian | 音阶：C 大调音阶 | 音阶：A 自然小调' &&
    scChipDom.every(c => c.children === 0),
    (await chordText()) + ' / ' + scTexts.join(' | '));
  await cdp.screenshot(path.join(outDir, 'scale-1280.png'));

  await cdp.eval(`ChordNamer.setNotes(['D','E','F','G','A','B','C'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：低音 D 同七音 → 音阶：D 多利亚 Dorian + C 大调音阶 / A 自然小调',
    scTexts.join(' | ') === '音阶：D 多利亚 Dorian | 音阶：C 大调音阶 | 音阶：A 自然小调', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['E','F','G','A','B','C','D'])`);
  check('音阶 chips：低音 E → 音阶：E 弗里吉亚 Phrygian', (await scaleTexts())[0] === '音阶：E 弗里吉亚 Phrygian', (await scaleTexts()).join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['C','D','E','G','A'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：C D E G A → 音阶：C 大调五声音阶 + 音阶：A 小调五声音阶',
    scTexts.join(' | ') === '音阶：C 大调五声音阶 | 音阶：A 小调五声音阶', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['A','C','D','E','G'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：A C D E G → 音阶：A 小调五声音阶 + 音阶：C 大调五声音阶',
    scTexts.join(' | ') === '音阶：A 小调五声音阶 | 音阶：C 大调五声音阶', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['C','D','E','F#','G#','A#'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：C D E F# G# A# → 音阶：C 全音音阶', scTexts.join(' | ') === '音阶：C 全音音阶', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['C','D','Eb','F','Gb','Ab','A','B'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：标准全-半 C D Eb F Gb Ab A B → 音阶：C 减音阶（全-半）',
    scTexts.join(' | ') === '音阶：C 减音阶（全-半）', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['C','D','Eb','F','G','Ab','A','B'])`);
  check('音阶 chips：非标准集合 C D Eb F G Ab A B（旧笔误）不报音阶', (await scaleChips()).length === 0, (await altsText()));

  await cdp.eval(`ChordNamer.setNotes(['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：12 个半音 → 音阶：C 半音阶', scTexts.join(' | ') === '音阶：C 半音阶', scTexts.join(' | '));

  // jazz / melodic minor / blues / phrygian dominant
  await cdp.eval(`ChordNamer.setNotes(['C','Db','Eb','E','F#','Ab','Bb'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：C Alt 变化音阶（1 b2 b3 b4 b5 b6 b7）',
    scTexts[0] === '音阶：C Alt 变化音阶', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['D','Eb','F','G','A','B','C'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：D Dorian b2（旋律小调第二调式）+ 别名 C 旋律小调',
    scTexts.join(' | ') === '音阶：D Dorian b2 | 音阶：C 旋律小调', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['C','Eb','F','F#','G','Bb'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：C 小调布鲁斯音阶 + 别名 Eb 大调布鲁斯音阶',
    scTexts.join(' | ') === '音阶：C 小调布鲁斯音阶 | 音阶：Eb 大调布鲁斯音阶', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['C','D','Eb','E','G','A'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：C 大调布鲁斯音阶 + 别名 A 小调布鲁斯音阶',
    scTexts.join(' | ') === '音阶：C 大调布鲁斯音阶 | 音阶：A 小调布鲁斯音阶', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['G','Ab','B','C','D','Eb','F'])`);
  scTexts = await scaleTexts();
  check('音阶 chips：G 弗里吉亚属 Phrygian dominant + 别名 C 和声小调',
    scTexts.join(' | ') === '音阶：G 弗里吉亚属 Phrygian dominant | 音阶：C 和声小调', scTexts.join(' | '));

  await cdp.eval(`ChordNamer.setNotes(['C','E','G'])`);
  check('音阶 chips：普通和弦 C E G 不出现任何音阶 chip',
    (await scaleChips()).length === 0 && !(await altsText()).includes('音阶'), await altsText());
  await cdp.eval(`ChordNamer.clear()`);

  // ---------- real mouse clicks on piano ----------
  await cdp.eval(`ChordNamer.clear()`);
  await cdp.click('.key[data-midi="48"]');                    // C3 single click
  check('鼠标单击 C3 → 显示 C（单音）', (await chordText()) === 'C', await chordText());
  const singleDetail = await cdp.eval(`document.querySelector('[data-testid="chord-detail"]').textContent`);
  check('详情行：单音描述不显示数量（无“共 N 个不同音”）', !/不同音|共 /.test(singleDetail) && singleDetail.length > 0, singleDetail);
  await cdp.click('.key[data-midi="52"]', { ctrl: true });    // E3
  await cdp.click('.key[data-midi="55"]', { ctrl: true });    // G3
  await cdp.click('.key[data-midi="58"]', { ctrl: true });    // Bb3
  await cdp.click('.key[data-midi="62"]', { ctrl: true });    // D4
  const name = await chordText();
  const downCount = await cdp.eval(`document.querySelectorAll('.key.down').length`);
  const nt = await notesText();
  check('Ctrl+点击 C E G Bb D → 显示 C9', name === 'C9', name);
  check('5 个琴键高亮', downCount === 5, String(downCount));
  check('按下的音列表显示 C3 E3 G3 Bb3 D4', /C3.*E3.*G3.*Bb3.*D4/.test(nt), nt);
  await cdp.click('.key[data-midi="62"]', { shift: true });
  check('Shift+点击 D4 取消该音 → C7', (await chordText()) === 'C7', await chordText());
  await cdp.click('.key[data-midi="64"]');                    // E4
  const downAfterPlain = await cdp.eval(`document.querySelectorAll('.key.down').length`);
  check('普通点击 E4 清空旧和弦只留单音', (await chordText()) === 'E' && downAfterPlain === 1, `${await chordText()} / ${downAfterPlain}`);

  // ---------- simulated MIDI messages ----------
  await cdp.eval(`ChordNamer.clear()`);
  await cdp.eval(`ChordNamer.simulateMidi('144 60 100'); ChordNamer.simulateMidi('144 64 100'); ChordNamer.simulateMidi('144 67 100');`);
  check('模拟 MIDI Note On C4 E4 G4 → C', (await chordText()) === 'C', await chordText());
  check('MIDI 同时按住 3 个音', (await cdp.eval(`ChordNamer.getState().midiNotes.length`)) === 3);
  await cdp.eval(`ChordNamer.simulateMidi('128 64 0')`);
  check('模拟 MIDI Note Off E4 → 剩 C+G 显示 C5', (await chordText()) === 'C5', await chordText());
  await cdp.eval(`ChordNamer.simulateMidi('176 123 0')`);
  check('MIDI All Notes Off → 清空（和弦显示为空）', (await chordText()) === '', JSON.stringify(await chordText()));

  // ---------- sustain pedal (MIDI CC64) ----------
  const susState = () => cdp.eval(`(() => {
    const s = ChordNamer.getState();
    return {
      chord: document.querySelector('[data-testid="chord-name"]').textContent,
      held: s.midiNotes, sustained: s.sustainedNotes, sustainOn: s.sustainOn,
      down: document.querySelectorAll('.key.down').length
    };
  })()`);
  const sim = async (cmds) => { await cdp.eval(cmds.map(c => `ChordNamer.simulateMidi('${c}')`).join(';')); await sleep(60); };

  await cdp.eval(`ChordNamer.clear()`);
  await sim(['176 64 63']);
  check('延音踏板：CC64=63（<64）算松踏板', (await susState()).sustainOn === false);
  await sim(['176 64 64']);
  check('延音踏板：CC64=64（>=64）算踩下踏板', (await susState()).sustainOn === true);
  await sim(['144 60 100', '144 64 100', '144 67 100']);
  check('延音踏板：踩踏板时按下 C4/E4/G4 → 显示 C', (await susState()).chord === 'C');
  await sim(['128 60 0', '128 64 0', '128 67 0']);
  let ss = await susState();
  check('延音踏板：踩着踏板松开 C4/E4/G4 → 仍显示 C、3 键仍高亮、音进入 sustained',
    ss.chord === 'C' && ss.down === 3 && ss.held.length === 0 && ss.sustained.join(',') === '60,64,67', JSON.stringify(ss));
  await sim(['176 64 0']);
  ss = await susState();
  check('延音踏板：松开踏板（CC64=0）→ sustained 清空、和弦变为空',
    ss.chord === '' && ss.sustained.length === 0 && ss.sustainOn === false && ss.down === 0, JSON.stringify(ss));

  await sim(['176 64 127', '144 60 100', '144 64 100', '144 67 100', '128 60 0', '128 64 0', '128 67 0']);
  await sim(['144 62 100', '128 62 0']);
  ss = await susState();
  check('延音踏板：踩踏板后新按的 D4 松开也保留 → Cadd9',
    ss.chord === 'Cadd9' && ss.sustained.includes(62) && ss.held.length === 0, JSON.stringify(ss));
  await sim(['144 60 100']);
  ss = await susState();
  check('延音踏板：重新按下 C4 会从 sustained 移到 held',
    ss.held.join(',') === '60' && !ss.sustained.includes(60), JSON.stringify(ss));
  await sim(['176 64 0']);
  ss = await susState();
  check('延音踏板：松踏板后仍按着的 C4 保留 → 和弦变为 C（单音）',
    ss.chord === 'C' && ss.sustained.length === 0 && ss.held.join(',') === '60' && ss.sustainOn === false, JSON.stringify(ss));

  await sim(['176 64 127', '144 64 100', '144 67 100', '128 64 0', '128 67 0', '176 123 0']);
  ss = await susState();
  check('延音踏板：CC123 All Notes Off 同时清空 held 与 sustained（空状态）',
    ss.chord === '' && ss.held.length === 0 && ss.sustained.length === 0, JSON.stringify(ss));

  await sim(['176 64 127', '144 60 100', '144 64 100', '144 67 100', '128 60 0', '128 64 0', '128 67 0']);
  const susFirst = (await susState()).chord;
  await sim(['176 64 0']);
  const susAfterRelease = (await susState()).chord;
  await sim(['176 64 127', '144 65 100', '144 69 100', '144 72 100', '128 65 0', '128 69 0', '128 72 0']);
  const susSecond = (await susState()).chord;
  await sim(['176 64 0']);
  const susEnd = (await susState()).chord;
  check('延音踏板：连续两次踩踏板（先松再踩）→ C → 空 → F → 空',
    susFirst === 'C' && susAfterRelease === '' && susSecond === 'F' && susEnd === '', [susFirst, susAfterRelease, susSecond, susEnd].join(' → '));
  await cdp.eval(`ChordNamer.clear()`);

  // ---------- auto spelling (root + chips + piano labels) ----------
  await cdp.eval(`ChordNamer.setNotes(['Bb','D','F','Ab','Cb'])`);
  const bbName = await chordText();
  const bbNotes = await notesText();
  check('自动记谱：Bb7b9（不是 A#7b9）', bbName === 'Bb7b9', bbName);
  check('按下的音芯片按 Bb7b9 拼写：Bb3 D4 F4 Ab4 Cb5', /Bb3.*D4.*F4.*Ab4.*Cb5/.test(bbNotes), bbNotes);
  check('钢琴键盘：Bb7b9 时黑键仍无音名标签', await blackHasNoLabel());

  await cdp.eval(`ChordNamer.setNotes(['Bb','D','F','Ab','C#'])`);
  const bbSharpName = await chordText();
  const bbSharpNotes = await notesText();
  check('常用根音优先：Bb7#9 → Bb7#9（不是 A#7#9）', bbSharpName === 'Bb7#9', bbSharpName);
  check('Bb7#9 芯片拼写：Bb3 D4 F4 Ab4 C#5', /Bb3.*D4.*F4.*Ab4.*C#5/.test(bbSharpNotes), bbSharpNotes);
  check('Bb7#9 也可看作 Bb7alt', (await altsText()).includes('Bb7alt'), await altsText());
  check('钢琴键盘：Bb7#9 时黑键仍无音名标签', await blackHasNoLabel());
  const bbDbg = await cdp.eval(`window.__staffDebug`);
  const bbDom = await cdp.eval(`(() => ({
    heads: document.querySelectorAll('#staff .vf-notehead').length,
    textGlyphs: document.querySelectorAll('#staff .vf-notehead text').length,
    stems: document.querySelectorAll('#staff .vf-stem').length,
    staveNotes: document.querySelectorAll('#staff .vf-stavenote').length,
    tealHeads: Array.from(document.querySelectorAll('#staff .vf-notehead')).filter(n => n.getAttribute('fill') === '#3f7fe8').length
  }))()`);
  const bbAccCount = bbDbg.notes.filter(n => n.acc !== 0).length;
  check('五线谱：Bb7#9 → 5 符头（低音 1 + 高音 4）、3 个临时升降号（VexFlow）',
    bbDom.heads === 5 && bbDbg.perStaff.bass.count === 1 && bbDbg.perStaff.treble.count === 4 && bbAccCount === 3 && bbDom.textGlyphs - bbDom.heads === 3,
    JSON.stringify({ dom: bbDom, bass: bbDbg.perStaff.bass.count, treble: bbDbg.perStaff.treble.count, accs: bbAccCount }));
  const bbTrebleX = bbDbg.perStaff.treble.heads.map(h => h.x);
  check('五线谱：Bb7#9 高音谱表无二度全同列；跨谱表每谱表各 1 根符干（共 2 根）',
    new Set(bbTrebleX).size === 1 && bbDom.staveNotes === 2 && bbDom.stems === 2,
    bbTrebleX.join(',') + ' / staveNotes=' + bbDom.staveNotes + ' stems=' + bbDom.stems);
  check('五线谱：Bb7#9 低音 Bb3 青色高亮且低音谱表符干向下（stem down）',
    bbDom.tealHeads === 1 && bbDbg.perStaff.bass.stemDir === -1,
    'teal=' + bbDom.tealHeads + ' bassStemDir=' + bbDbg.perStaff.bass.stemDir);

  await cdp.eval(`ChordNamer.setNotes(['C#','F','G#','B','E'])`);
  const csName = await chordText();
  const csNotes = await notesText();
  check('自动记谱：C#7#9（不是 Db7#9）', csName === 'C#7#9', csName);
  check('按下的音芯片按 C#7#9 拼写：C#3 E#3 G#3 B3 E4', /C#3.*E#3.*G#3.*B3.*E4/.test(csNotes), csNotes);
  check('钢琴键盘：C#7#9 时黑键仍无音名标签', await blackHasNoLabel());
  check('C#7#9 也可看作 C#7alt', (await altsText()).includes('C#7alt'), await altsText());

  // ---------- alias list (same root + different root) ----------
  await cdp.eval(`ChordNamer.setNotes(['C','E','G','B'])`);
  const majAlts = await altsText();
  check('Cmaj7 也可看作 CΔ7 / CM7', majAlts.includes('CΔ7') && majAlts.includes('CM7'), majAlts);
  await cdp.screenshot(path.join(outDir, 'aliases.png'));

  await cdp.eval(`ChordNamer.setNotes(['C','Eb','Gb','Bb'])`);
  check('Cm7b5 也可看作 Cø7', (await altsText()).includes('Cø7'), await altsText());
  await cdp.eval(`ChordNamer.setNotes(['C','Eb','Gb','A'])`);
  check('Cdim7 也可看作 C°7', (await altsText()).includes('C°7'), await altsText());
  await cdp.eval(`ChordNamer.setNotes(['C','E','G','A','D'])`);
  check('C6/9 也可看作 C69', (await altsText()).includes('C69'), await altsText());
  await cdp.eval(`ChordNamer.setNotes(['C','E','G','A'])`);
  check('C6 也可看作 Am7/C', (await altsText()).includes('Am7/C'), await altsText());
  await cdp.eval(`ChordNamer.setNotes(['C','E','G','Bb','Db','Ab'])`);
  check('C7b9b13 也可看作 C7alt', (await chordText()) === 'C7b9b13' && (await altsText()).includes('C7alt'), await altsText());
  await cdp.eval(`ChordNamer.setNotes(['C','E','Gb','Bb','Db'])`);
  check('C7b5b9 也可看作 C7alt', (await chordText()) === 'C7b5b9' && (await altsText()).includes('C7alt'), await altsText());
  await cdp.eval(`ChordNamer.setNotes(['C','E','G','Bb','Db'])`);
  check('C7b9（单一变化音）不列 C7alt', !(await altsText()).includes('C7alt'), await altsText());

  // ---------- show no5 toggle ----------
  await cdp.eval(`ChordNamer.setNotes(['C','E','B'])`);
  check('no5 开：C E B → Cmaj7(no5)', (await chordText()) === 'Cmaj7(no5)', await chordText());
  check('no5 开：备选名带 (no5)', (await altsText()).includes('(no5)'), await altsText());
  await cdp.click('#showNo5', { y: 0.5 });
  check('关闭 no5：C E B → Cmaj7（无 (no5)）', (await chordText()) === 'Cmaj7', await chordText());
  const altsNo5 = await altsText();
  check('关闭 no5：备选名也不带 (no5)', !altsNo5.includes('(no5)') && altsNo5.includes('CΔ7') && altsNo5.includes('CM7'), altsNo5);
  await cdp.click('#showNo5', { y: 0.5 });
  check('重新打开 no5：恢复 Cmaj7(no5)', (await chordText()) === 'Cmaj7(no5)', await chordText());

  // ---------- grand staff (VexFlow): ledgers, seconds, stems, spelling ----------
  const staffDbg = () => cdp.eval(`window.__staffDebug`);
  const vfCounts = () => cdp.eval(`(() => ({
    heads: document.querySelectorAll('#staff .vf-notehead').length,
    stems: document.querySelectorAll('#staff .vf-stem').length,
    clefs: document.querySelectorAll('#staff .vf-clef').length,
    staves: document.querySelectorAll('#staff .vf-stave').length,
    staveNotes: document.querySelectorAll('#staff .vf-stavenote').length,
    ledgerPaths: document.querySelectorAll('#staff .vf-stavenote > path').length,
    textGlyphs: document.querySelectorAll('#staff .vf-notehead text').length
  }))()`);

  await cdp.eval(`ChordNamer.setNotes(['C4','E4','G4'])`);
  const c4dbg = await staffDbg();
  const c4counts = await vfCounts();
  check('五线谱：C4/E4/G4 都在高音谱表，C4 有加线（VexFlow）',
    c4dbg.perStaff.treble.count === 3 && c4dbg.notes[0].clef === 'treble' && c4counts.ledgerPaths >= 1,
    JSON.stringify({ counts: c4counts, clef: c4dbg.notes[0].clef }));
  check('五线谱：C4/E4/G4 三音同列、1 根符干（VexFlow）',
    new Set(c4dbg.perStaff.treble.heads.map(h => h.x)).size === 1 && c4counts.stems === 1,
    c4dbg.perStaff.treble.heads.map(h => h.x).join(','));

  await cdp.eval(`ChordNamer.setNotes(['C2','G2','C3'])`);
  const c2dbg = await staffDbg();
  const c2counts = await vfCounts();
  check('五线谱：C2 在低音谱表、画出加线（VexFlow ledger paths ≥ 2）',
    c2dbg.perStaff.bass.count === 3 && c2dbg.notes[0].midi === 36 && c2dbg.notes[0].clef === 'bass' && c2counts.ledgerPaths >= 2,
    JSON.stringify({ counts: c2counts, notes: c2dbg.notes.map(n => n.label + ':' + n.clef) }));
  const c2Fit = await cdp.eval(`(() => { const svg = document.querySelector('#staff svg'); const vb = svg.getAttribute('viewBox').split(' ').map(Number); const ys = Array.from(svg.querySelectorAll('#staff .vf-notehead text')).map(t => parseFloat(t.getAttribute('y'))); return { vb, ys }; })()`);
  check('五线谱：极低音 C2 不被裁切（viewBox 自动扩展容纳加线）',
    c2Fit.vb[3] > 212 && Math.min.apply(null, c2Fit.ys) - 18 >= c2Fit.vb[1] && Math.max.apply(null, c2Fit.ys) + 12 <= c2Fit.vb[1] + c2Fit.vb[3],
    JSON.stringify(c2Fit));

  await cdp.eval(`ChordNamer.setNotes(['C#','F','G#','B','E'])`);
  const csDbg = await staffDbg();
  const es3 = csDbg.notes.find(n => n.midi === 53);
  check('五线谱：C#7#9 的 E#3 在低音谱表、升号（spelled E#）',
    es3 && es3.clef === 'bass' && es3.acc === 1 && es3.name === 'E#', JSON.stringify(es3));
  check('五线谱：C#7#9 拼写标签为 C#3 · E#3 · G#3 · B3 · E4（供内部/调试）',
    csDbg.labels.join(' ') === 'C#3 E#3 G#3 B3 E4', csDbg.labels.join(' '));
  const csCounts = await vfCounts();
  check('五线谱：C#7#9 跨谱表分符干（2 根）且含 ≥2 个升降号字形',
    csCounts.stems === 2 && csCounts.textGlyphs - csCounts.heads >= 2, JSON.stringify(csCounts));

  // VexFlow automatic diatonic-second displacement + auto stem
  await cdp.eval(`ChordNamer.setNotes(['C4','D4'])`);
  const dbgCD = await staffDbg();
  const cdX = dbgCD.perStaff.treble.heads.map(h => h.x);
  check('五线谱二度：C4+D4 → 低音 C 在左、高音 D 偏右（VexFlow 自动错位）',
    cdX.length === 2 && cdX[0] < cdX[1] && dbgCD.perStaff.treble.heads[1].displaced === true, cdX.join(','));
  check('五线谱：C4+D4 共用 1 根符干且 stem up',
    (await vfCounts()).stems === 1 && dbgCD.perStaff.treble.stemDir === 1, 'stemDir=' + dbgCD.perStaff.treble.stemDir);
  await cdp.screenshot(path.join(outDir, 'staff-seconds.png'));

  await cdp.eval(`ChordNamer.setNotes(['C4','D4','E4'])`);
  const dbgCDE = await staffDbg();
  const xCDE = dbgCDE.perStaff.treble.heads.map(h => h.x);
  check('五线谱连续二度：C4+D4+E4 → C/E 同列、D 偏右（交替）',
    xCDE.length === 3 && xCDE[0] === xCDE[2] && xCDE[1] > xCDE[0], xCDE.join(','));
  check('五线谱：C4+D4+E4 只有 1 根符干', (await vfCounts()).stems === 1);

  await cdp.eval(`ChordNamer.setNotes(['C4','D4','G4'])`);
  const dbgCDG = await staffDbg();
  const xCDG = dbgCDG.perStaff.treble.heads.map(h => h.x);
  check('五线谱：C4+D4+G4 → C/G 同列、仅 D 偏右（G 不被带偏）',
    xCDG.length === 3 && xCDG[0] === xCDG[2] && xCDG[1] > xCDG[0], xCDG.join(','));

  await cdp.eval(`ChordNamer.setNotes(['C4','E4','G4','A4'])`);
  const dbgCEGA = await staffDbg();
  const xCEGA = dbgCEGA.perStaff.treble.heads.map(h => h.x);
  check('五线谱：C4+E4+G4+A4 → C/E/G 同列、仅 A 偏右，stem up',
    xCEGA.length === 4 && xCEGA[0] === xCEGA[1] && xCEGA[1] === xCEGA[2] && xCEGA[3] > xCEGA[0] && dbgCEGA.perStaff.treble.stemDir === 1,
    xCEGA.join(',') + ' / stemDir=' + dbgCEGA.perStaff.treble.stemDir);

  await cdp.eval(`ChordNamer.setNotes(['C','E','G','A'])`);
  const dbgLow = await staffDbg();
  const xLow = dbgLow.perStaff.bass.heads.map(h => h.x);
  const lowFreq = Object.values(xLow.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {})).sort((a, b) => b - a);
  check('五线谱：C3+E3+G3+A3（低八度，低音谱表）→ 3 音同列 + 1 音错位，stem down',
    dbgLow.perStaff.bass.count === 4 && xLow.length === 4 && lowFreq[0] === 3 && lowFreq[1] === 1 && dbgLow.perStaff.bass.stemDir === -1,
    xLow.join(',') + ' / stemDir=' + dbgLow.perStaff.bass.stemDir);

  await cdp.eval(`ChordNamer.setNotes(['C4','E4','G4'])`);
  const dbgCEG = await staffDbg();
  const xCEG = dbgCEG.perStaff.treble.heads.map(h => h.x);
  check('五线谱：C4+E4+G4（仅三度）三音同列、stem up、1 根符干',
    new Set(xCEG).size === 1 && dbgCEG.perStaff.treble.stemDir === 1 && (await vfCounts()).stems === 1, xCEG.join(','));

  await cdp.eval(`ChordNamer.setNotes(['B3','C4'])`);
  const dbgBC = await staffDbg();
  const bcCounts = await vfCounts();
  check('五线谱：跨谱表 B3+C4 → 低音谱表 B3、高音谱表 C4，各 1 根符干（标准钢琴写法）',
    dbgBC.perStaff.bass.count === 1 && dbgBC.perStaff.treble.count === 1 && bcCounts.stems === 2,
    JSON.stringify({ bass: dbgBC.perStaff.bass.count, treble: dbgBC.perStaff.treble.count, stems: bcCounts.stems }));

  await cdp.eval(`ChordNamer.setNotes(['A','C','G'])`);
  const dbgACG = await staffDbg();
  const xACG = dbgACG.perStaff.treble.heads.map(h => h.x);
  check('五线谱：A3+C4+G4 → 低音谱表 A3，高音谱表 C4/G4 同列（无二度错位）',
    dbgACG.perStaff.bass.count === 1 && dbgACG.perStaff.treble.count === 2 && new Set(xACG).size === 1,
    JSON.stringify({ bass: dbgACG.perStaff.bass.count, treble: xACG.join(',') }));

  await cdp.eval(`ChordNamer.clear()`);
  const emptyCounts = await vfCounts();
  const emptyDbg = await staffDbg();
  check('空谱表：VexFlow 画出 2 谱表 + 2 谱号，无符头/符干/加线',
    emptyCounts.staves === 2 && emptyCounts.clefs === 2 && emptyCounts.heads === 0 && emptyCounts.stems === 0 && emptyCounts.staveNotes === 0 && emptyCounts.ledgerPaths === 0 && emptyDbg.empty === true,
    JSON.stringify(emptyCounts));
  const emptyState = await cdp.eval(`(() => {
    const n = document.querySelector('[data-testid="chord-name"]');
    const d = document.querySelector('[data-testid="chord-detail"]');
    const l = document.querySelector('[data-testid="notes-list"]');
    const a = document.querySelector('[data-testid="chord-alts"]');
    return {
      name: n.textContent, detail: d.textContent, notesCount: l.children.length, altsCount: a.children.length,
      labelExists: !!document.querySelector('.chord-label'),
      notesLabelVisible: getComputedStyle(document.querySelector('.notes-label')).visibility !== 'hidden',
      heroEmpty: document.querySelector('.hero-card').classList.contains('is-empty'),
      staffText: (function(){var c=document.querySelector('.hero-staff').cloneNode(true);var st=c.querySelector('#staff');if(st)st.remove();return c.textContent.trim();})()
    };
  })()`);
  check('空状态：和弦区完全不显示占位/提示（无 —、无提示句、无按下的音占位、无标签）',
    emptyState.name === '' && emptyState.detail === '' && emptyState.notesCount === 0 && emptyState.altsCount === 0 && !emptyState.labelExists && !emptyState.notesLabelVisible && emptyState.heroEmpty === true,
    JSON.stringify(emptyState));
  check('空状态：五线谱区域无额外文字（仅谱表本身）', emptyState.staffText === '', emptyState.staffText);
  const emptyHeight = await cdp.eval(`document.querySelector('.hero-card').getBoundingClientRect().height`);
  await cdp.eval(`ChordNamer.setNotes(['C','E','G'])`);
  const chordHeight = await cdp.eval(`document.querySelector('.hero-card').getBoundingClientRect().height`);
  check('空状态布局不跳动：空状态与按出和弦后 hero-card 高度一致（±2px）',
    Math.abs(emptyHeight - chordHeight) <= 2, `empty=${emptyHeight.toFixed(1)} chord=${chordHeight.toFixed(1)}`);
  await cdp.eval(`ChordNamer.clear()`);
  await cdp.eval(`window.scrollTo(0, 0)`);
  await sleep(150);
  await cdp.screenshot(path.join(outDir, 'empty-1280.png'));

  check('自测按钮与自测面板已移除（#testBtn / #testPanel / .test-panel 不存在）',
    await cdp.eval(`!document.getElementById('testBtn') && !document.getElementById('testPanel') && !document.querySelector('.test-panel')`));

  // ---------- mobile 380 ----------
  await cdp.navigate(indexUrl + '?demo=C,E,B');
  await cdp.viewport(380, 844, true);
  await sleep(350);
  const mobName = await chordText();
  check('手机 380：长名称显示 Cmaj7(no5)', mobName === 'Cmaj7(no5)', mobName);
  const mobTypo = await cdp.eval(`(() => {
    const n = document.querySelector('[data-testid="chord-name"]');
    const r = n.querySelector('.cn-root'), q = n.querySelector('.cn-quality'), t = n.querySelector('.cn-tensions');
    return {
      text: n.textContent, root: r && r.textContent, quality: q && q.textContent, tensions: t && t.textContent,
      rootSize: r && parseFloat(getComputedStyle(r).fontSize), qSize: q && parseFloat(getComputedStyle(q).fontSize), tSize: t && parseFloat(getComputedStyle(t).fontSize)
    };
  })()`);
  check('手机 380：Cmaj7(no5) 排版为 根音 C + maj7 基线同号 + (no5) 小字上标',
    mobTypo.text === 'Cmaj7(no5)' && mobTypo.root === 'C' && mobTypo.quality === 'maj7' && mobTypo.tensions === '(no5)' &&
    Math.abs(mobTypo.qSize - mobTypo.rootSize) < 0.6 && mobTypo.tSize / mobTypo.rootSize >= 0.5 && mobTypo.tSize / mobTypo.rootSize <= 0.7,
    JSON.stringify(mobTypo));
  const mobOverflow = await cdp.eval(`document.documentElement.scrollWidth <= window.innerWidth + 1`);
  check('手机 380：页面无横向溢出', mobOverflow, await cdp.eval(`document.documentElement.scrollWidth + ' / ' + window.innerWidth`));
  const nameBox = await cdp.eval(`(() => { const r = document.querySelector('[data-testid="chord-name"]').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) }; })()`);
  check('手机 380：和弦名未超出视口', nameBox.right <= 380, JSON.stringify(nameBox));
  const mobStaff = await cdp.eval(`(() => { const host = document.querySelector('#staff'); const svg = host.querySelector('svg'); const r = svg.getBoundingClientRect(); return { noteheads: svg.querySelectorAll('.vf-notehead').length, clefs: svg.querySelectorAll('.vf-clef').length, stems: svg.querySelectorAll('.vf-stem').length, staves: svg.querySelectorAll('.vf-stave').length, w: Math.round(r.width), h: Math.round(r.height) }; })()`);
  check('手机 380：VexFlow 五线谱可见、3 个符头 + 2 个谱号 + 2 谱表 + 1 根符干', mobStaff.noteheads === 3 && mobStaff.clefs === 2 && mobStaff.staves === 2 && mobStaff.stems === 1 && mobStaff.w > 200 && mobStaff.h > 80, JSON.stringify(mobStaff));
  const mobLayout = await cdp.eval(`(() => {
    const info = document.querySelector('.hero-info').getBoundingClientRect();
    const staff = document.querySelector('.hero-staff').getBoundingClientRect();
    const card = document.querySelector('.hero-card').getBoundingClientRect();
    return { infoTop: info.top, infoBottom: info.bottom, staffTop: staff.top, staffRight: staff.right, cardRight: card.right };
  })()`);
  check('手机 380：和弦信息在上、五线谱在下（同卡片上下堆叠，不溢出）',
    mobLayout.staffTop >= mobLayout.infoBottom - 2 && mobLayout.staffRight <= mobLayout.cardRight + 1 && mobLayout.cardRight <= 380,
    JSON.stringify({ infoBottom: Math.round(mobLayout.infoBottom), staffTop: Math.round(mobLayout.staffTop), cardRight: Math.round(mobLayout.cardRight) }));
  await cdp.screenshot(path.join(outDir, 'mobile-380.png'));

  const pianoScrollable = await cdp.eval(`(() => { const s = document.querySelector('.piano-scroll'); return s.scrollWidth > s.clientWidth && s.scrollLeft > 0; })()`);
  check('手机 380：琴键可横向滚动并自动定位到中央 C', pianoScrollable, '');
  await cdp.click('#clearBtn', { y: 0.5 });
  await cdp.eval(`document.getElementById('chordMode').click()`);
  await cdp.eval(`document.querySelector('.piano-scroll').scrollIntoView({ block: 'center' })`);
  await sleep(200);
  await cdp.click('.key[data-midi="48"]');
  await cdp.click('.key[data-midi="52"]');
  await cdp.click('.key[data-midi="55"]');
  check('手机 380：多选模式下点 3 个键 → C', (await chordText()) === 'C', await chordText());

  await cdp.eval(`ChordNamer.clear()`);
  await cdp.eval(`window.scrollTo(0, 0)`);
  await sleep(200);
  const mobEmpty = await cdp.eval(`(() => {
    const n = document.querySelector('[data-testid="chord-name"]');
    const d = document.querySelector('[data-testid="chord-detail"]');
    return {
      name: n.textContent, detail: d.textContent,
      notesCount: document.querySelector('[data-testid="notes-list"]').children.length,
      labelExists: !!document.querySelector('.chord-label'),
      notesLabelVisible: getComputedStyle(document.querySelector('.notes-label')).visibility !== 'hidden',
      staffText: (function(){var c=document.querySelector('.hero-staff').cloneNode(true);var st=c.querySelector('#staff');if(st)st.remove();return c.textContent.trim();})(),
      scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth,
      cardH: document.querySelector('.hero-card').getBoundingClientRect().height
    };
  })()`);
  check('手机 380：空状态完全留白（无 —/无提示），无溢出',
    mobEmpty.name === '' && mobEmpty.detail === '' && mobEmpty.notesCount === 0 && !mobEmpty.labelExists && !mobEmpty.notesLabelVisible && mobEmpty.staffText === '' && mobEmpty.scrollW <= mobEmpty.innerW + 1,
    JSON.stringify(mobEmpty));
  await cdp.eval(`ChordNamer.setNotes(['C','E','G'])`);
  const mobChordH = await cdp.eval(`document.querySelector('.hero-card').getBoundingClientRect().height`);
  check('手机 380：空状态布局不跳动（空/按和弦后卡片高度差 ≤ 2px）',
    Math.abs(mobEmpty.cardH - mobChordH) <= 2, `empty=${mobEmpty.cardH.toFixed(1)} chord=${mobChordH.toFixed(1)}`);
  await cdp.eval(`ChordNamer.clear()`);
  await cdp.eval(`window.scrollTo(0, 0)`);
  await sleep(150);
  await cdp.screenshot(path.join(outDir, 'empty-380.png'));

  const failed = checks.filter(c => !c.pass);
  console.log(`\nUI 验收：${checks.length - failed.length} / ${checks.length} 通过`);
  console.log('截图:', ['desktop-1280.png', 'mobile-380.png', 'aliases.png', 'staff-seconds.png', 'empty-1280.png', 'empty-380.png', 'typography-1280.png', 'two-note.png', 'scale-1280.png'].map(f => 'screenshots/' + f).join(', '));
  fs.writeFileSync(path.join(outDir, 'ui-report.json'), JSON.stringify({ date: new Date().toISOString(), checks }, null, 2));
  process.exit(failed.length ? 1 : 0);
} catch (err) {
  console.error('验收脚本出错:', err);
  process.exit(2);
} finally {
  try { cdp?.ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}

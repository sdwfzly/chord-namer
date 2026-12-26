#!/usr/bin/env node
/* Headless verification + full-page screenshots for the staff comparison prototype. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const url = 'file://' + path.join(__dirname, 'index.html');
const outDir = path.join(__dirname, 'screenshots');
fs.mkdirSync(outDir, { recursive: true });

const CHROME = process.env.CHROME_PATH || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].find(p => fs.existsSync(p));
if (!CHROME) { console.error('未找到 Chrome'); process.exit(2); }

const port = 9400 + Math.floor(Math.random() * 200);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chord-compare-'));
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--mute-audio',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'
], { stdio: 'ignore' });
process.on('exit', () => { try { chrome.kill('SIGKILL'); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitJson(u, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(u); if (r.ok) return await r.json(); } catch {}
    await sleep(150);
  }
  throw new Error('DevTools 未就绪');
}
class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0; this.pending = new Map(); this.consoleErrors = [];
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res());
      this.ws.addEventListener('error', () => rej(new Error('WS error')));
    });
    this.ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.id && this.pending.has(m.id)) {
        const p = this.pending.get(m.id); this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message)); else p.resolve(m.result);
      } else if (m.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        this.consoleErrors.push(m.params.args.map(a => a.value || a.description).join(' '));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async navigate(u) {
    await this.send('Page.navigate', { url: u });
    await sleep(1200);
  }
  async viewport(w, h) { await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 600 }); await sleep(200); }
  async screenshot(file) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
}
const checks = [];
const check = (name, cond, detail = '') => { checks.push({ name, pass: !!cond, detail }); console.log(`${cond ? '✓' : '✗'} ${name}${detail ? '  [' + detail + ']' : ''}`); };

let cdp;
try {
  await waitJson(`http://127.0.0.1:${port}/json/version`);
  const list = await waitJson(`http://127.0.0.1:${port}/json/list`);
  const page = list.find(t => t.type === 'page');
  cdp = new CDP(page.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  await cdp.viewport(1280, 900);
  await cdp.navigate(url);
  await sleep(600);

  check('页面完成渲染（window.__compareDone）', await cdp.eval(`window.__compareDone === true`));
  check('无 JS 运行时错误', cdp.consoleErrors.length === 0, cdp.consoleErrors.slice(0, 3).join(' | '));
  check('VexFlow 已从本地 vendor 加载（5.12.0）', await cdp.eval(`!!window.VexFlow && VexFlow.BUILD && VexFlow.BUILD.VERSION === '5.12.0'`), await cdp.eval(`window.VexFlow && VexFlow.BUILD && VexFlow.BUILD.VERSION`));
  check('3 个对比案例均生成 A/B 两套谱表',
    (await cdp.eval(`document.querySelectorAll('.vf-svg').length`)) === 3 &&
    (await cdp.eval(`document.querySelectorAll('.hand-svg').length`)) === 3);

  const vfStats = await cdp.eval(`Array.from(document.querySelectorAll('.vf-svg')).map(s => ({ paths: s.querySelectorAll('path').length, rects: s.querySelectorAll('rect').length, w: Math.round(s.getBoundingClientRect().width), h: Math.round(s.getBoundingClientRect().height) }))`);
  check('VexFlow 三张谱表都有实际绘制内容（path ≥ 10、rect ≥ 5）', vfStats.every(s => s.paths >= 10 && s.rects >= 5 && s.w > 300 && s.h > 150), JSON.stringify(vfStats));

  const handStats = await cdp.eval(`Array.from(document.querySelectorAll('.hand-svg')).map(s => ({ heads: s.querySelectorAll('.notehead').length, stems: s.querySelectorAll('.stem').length, clefs: s.querySelectorAll('.clef').length }))`);
  check('手写 SVG 三张谱表：符头数 4/3/5、各 1 根符干、2 谱号',
    handStats[0].heads === 4 && handStats[1].heads === 3 && handStats[2].heads === 5 && handStats.every(s => s.stems === 1 && s.clefs === 2),
    JSON.stringify(handStats));

  const dbg = await cdp.eval(`window.__vexDebug || []`);
  const cde = dbg.find(d => d.caseId === 'cde');
  const cega = dbg.find(d => d.caseId === 'cega');
  const cdeXs = cde ? cde.heads.map(h => Math.round(h.x * 10) / 10) : [];
  const cegaXs = cega ? cega.heads.map(h => Math.round(h.x * 10) / 10) : [];
  check('VexFlow C D E 自动二度错位（C/E 同列，D 不同列）', cde && new Set(cdeXs).size >= 2 && cdeXs[0] === cdeXs[2], cdeXs.join(','));
  check('VexFlow C E G A 自动二度错位（C/E/G 同列，A 偏旁）', cega && cegaXs[0] === cegaXs[1] && cegaXs[1] === cegaXs[2] && cegaXs[3] !== cegaXs[0], cegaXs.join(','));
  check('VexFlow 自动符干方向（C E G A / C D E 为 up）', cde && cega && cde.stemDir === 1 && cega.stemDir === 1, `cde=${cde && cde.stemDir}, cega=${cega && cega.stemDir}`);

  const fullH = await cdp.eval(`Math.max(document.documentElement.scrollHeight, 900)`);
  await cdp.viewport(1280, Math.min(fullH + 20, 2200));
  await sleep(300);
  await cdp.screenshot(path.join(outDir, 'compare-1280.png'));

  await cdp.viewport(390, 900);
  await sleep(300);
  const mobDebug = await cdp.eval(`(() => {
    const svg = document.querySelector('.vex-score svg');
    const holder = document.querySelector('.vex-score');
    const panel = document.querySelector('.panel');
    const grid = document.querySelector('.compare-grid');
    return {
      innerW: window.innerWidth, scrollW: document.documentElement.scrollWidth,
      svgAttrW: svg && svg.getAttribute('width'), svgStyleW: svg && svg.style.width,
      svgRectW: svg && Math.round(svg.getBoundingClientRect().width), svgComputedMaxW: svg && getComputedStyle(svg).maxWidth,
      holderW: holder && Math.round(holder.getBoundingClientRect().width),
      panelW: panel && Math.round(panel.getBoundingClientRect().width),
      panelMinW: panel && getComputedStyle(panel).minWidth,
      gridW: grid && Math.round(grid.getBoundingClientRect().width),
      gridCols: grid && getComputedStyle(grid).gridTemplateColumns
    };
  })()`);
  console.log('mobile debug:', JSON.stringify(mobDebug));
  const mobOverflow = await cdp.eval(`document.documentElement.scrollWidth <= 391 && window.innerWidth <= 391`);
  check('手机 390：页面无横向溢出（视口 390）', mobOverflow, await cdp.eval(`document.documentElement.scrollWidth + '/' + window.innerWidth`));
  const mobH = await cdp.eval(`Math.max(document.documentElement.scrollHeight, 900)`);
  await cdp.viewport(390, Math.min(mobH + 20, 4000));
  await sleep(300);
  await cdp.screenshot(path.join(outDir, 'compare-390.png'));

  const failed = checks.filter(c => !c.pass);
  console.log(`\n对比页验收：${checks.length - failed.length} / ${checks.length} 通过`);
  fs.writeFileSync(path.join(outDir, 'compare-report.json'), JSON.stringify({ date: new Date().toISOString(), checks, vexDebug: dbg, vfStats, handStats }, null, 2));
  process.exit(failed.length ? 1 : 0);
} catch (e) {
  console.error('验收脚本出错:', e);
  process.exit(2);
} finally {
  try { cdp?.ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
}

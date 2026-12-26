'use strict';

const { app, BrowserWindow, session, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const CHORDIE_BG = '#f2f2f2';

function allowMidiPermissions(webSession) {
  const isMidiPermission = (permission) => (
    permission === 'midi' ||
    permission === 'midiSysex' ||
    permission === 'midi-sysex' ||
    permission === 'midiSysexPermission'
  );
  // Grant Web MIDI (CC64 sustain / USB keyboards such as MODX M) without a blocking prompt.
  webSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (isMidiPermission(permission)) return callback(true);
    return callback(false);
  });
  webSession.setPermissionCheckHandler((webContents, permission) => {
    return isMidiPermission(permission);
  });
}

function buildMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: '关于 Chord Namer' },
        { type: 'separator' },
        { role: 'hide', label: '隐藏 Chord Namer' },
        { role: 'hideOthers', label: '隐藏其他' },
        { role: 'unhide', label: '全部显示' },
        { type: 'separator' },
        { role: 'quit', label: '退出 Chord Namer' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '窗口',
      submenu: [
        { role: 'minimize', label: '最小化' },
        { role: 'zoom', label: '缩放' },
        { type: 'separator' },
        { role: 'front', label: '全部置于顶层' },
        { role: 'close', label: '关闭窗口' }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function parseCaptureArg() {
  const arg = process.argv.find((a) => typeof a === 'string' && a.startsWith('--capture='));
  return arg ? arg.slice('--capture='.length) : (process.env.CHORD_NAMER_CAPTURE || null);
}

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 700,
    title: 'Chord Namer',
    backgroundColor: CHORDIE_BG,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  allowMidiPermissions(session.defaultSession);
  allowMidiPermissions(mainWindow.webContents.session);

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  // The static app lives in the parent directory (index.html + vendor/vexflow.js).
  const indexFile = path.join(__dirname, '..', 'index.html');
  mainWindow.loadFile(indexFile);

  const capturePath = parseCaptureArg();
  if (capturePath) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const image = await mainWindow.webContents.capturePage();
          fs.mkdirSync(path.dirname(capturePath), { recursive: true });
          fs.writeFileSync(capturePath, image.toPNG());
          console.log('CAPTURE_OK ' + capturePath);
        } catch (err) {
          console.error('CAPTURE_FAIL ' + (err && err.stack ? err.stack : err));
          process.exitCode = 1;
        } finally {
          app.quit();
        }
      }, 1800);
    });
  }
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

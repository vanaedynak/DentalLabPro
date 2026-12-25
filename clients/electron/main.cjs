// D.A. Lab for Windows: a window around the live site, so every site update reaches the app.
const { app, BrowserWindow, shell, Menu, session } = require('electron');
const path = require('node:path');

const APP_URL = 'https://vanaedynak.github.io/DentalLabPro/';
const APP_ORIGIN = new URL(APP_URL).origin;
const OFFLINE = path.join(__dirname, '..', 'www', 'offline.html');

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win = null;

function isAppUrl(url) {
  return url.startsWith(APP_URL) || url.startsWith('file://');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 380,
    minHeight: 560,
    show: false,
    backgroundColor: '#0b0b0d',
    title: 'D.A. Lab',
    icon: path.join(__dirname, '..', 'resources', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  // Links to other sites (photos, files, maps) open in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // No internet: show a local page with a retry button.
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && !url.startsWith('file://')) win.loadFile(OFFLINE);
  });

  // F5 reloads, Ctrl+Shift+I opens dev tools for troubleshooting.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      event.preventDefault();
      if (win.webContents.getURL().startsWith('file://')) win.loadURL(APP_URL);
      else win.webContents.reload();
    } else if (input.control && input.shift && input.key.toLowerCase() === 'i') {
      win.webContents.toggleDevTools();
    }
  });

  win.loadURL(APP_URL);
}

app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  // Camera/microphone etc. only for the app itself.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(wc.getURL().startsWith(APP_ORIGIN) && ['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen'].includes(permission));
  });
  createWindow();
});

app.on('window-all-closed', () => app.quit());

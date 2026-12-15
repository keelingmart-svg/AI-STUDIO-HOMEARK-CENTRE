const {app, BrowserWindow, ipcMain, Menu, screen, shell, Tray, nativeImage} = require('electron');
const path = require('path');
const fs = require('fs');

const PORT = 3000;
const APP_URL = `http://127.0.0.1:${PORT}`;
const ALLOWED_WINDOW_ACTIONS = new Set([
  'minimize',
  'maximize',
  'close',
  'windowed',
  'fullscreen',
  'overlay',
  'ambient',
]);

let mainWindow = null;
let tray = null;
let isQuitting = false;
let localServerStarted = false;

// Ensure single Win32 instance on Windows 11
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

async function startEmbeddedLocalServer() {
  if (localServerStarted) return;
  process.env.NODE_ENV = app.isPackaged ? 'production' : process.env.NODE_ENV || 'development';
  process.env.HOMEARK_ALLOW_LOCALHOST = 'true';

  const bundledServer = path.join(__dirname, '..', 'dist-server', 'server.mjs');
  if (fs.existsSync(bundledServer)) {
    const {pathToFileURL} = require('url');
    await import(pathToFileURL(bundledServer).href);
    localServerStarted = true;
    return;
  }

  // Dev fallback: expects local server already running on 127.0.0.1:3000 via `npm run dev`
  localServerStarted = true;
}

function getAppIcon() {
  const candidates = [
    path.join(__dirname, '..', 'public', 'pwa-512x512.png'),
    path.join(__dirname, '..', 'dist', 'pwa-512x512.png'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      return nativeImage.createFromPath(file);
    }
  }
  return undefined;
}

function createMainWindow() {
  const primary = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.min(1440, primary.width);
  const height = Math.min(920, primary.height);

  mainWindow = new BrowserWindow({
    width,
    height,
    minWidth: 380,
    minHeight: 540,
    title: 'HomeArk Command',
    backgroundColor: '#07090E',
    frame: false,
    autoHideMenuBar: true,
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Isolate external service links: validate http(s) and launch in default OS browser
  mainWindow.webContents.setWindowOpenHandler(({url}) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        shell.openExternal(parsed.toString());
      }
    } catch {
      // Ignore invalid URLs
    }
    return {action: 'deny'};
  });

  // Prevent navigation away from the local HomeArk Command origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!targetUrl.startsWith(APP_URL)) {
      event.preventDefault();
    }
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.loadURL(APP_URL);
}

function createSystemTray() {
  const icon = getAppIcon();
  if (!icon) return;
  tray = new Tray(icon.resize({width: 16, height: 16}));
  tray.setToolTip('HomeArk Command — Win32 HUD');

  const menu = Menu.buildFromTemplate([
    {
      label: 'Show HomeArk Command',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: 'Desktop Overlay Mode',
      click: () => {
        if (mainWindow) {
          applyDisplayMode('overlay');
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {type: 'separator'},
    {
      label: 'Quit HomeArk Command',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('double-click', () => {
    if (mainWindow) {
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function applyDisplayMode(action) {
  if (!mainWindow || !ALLOWED_WINDOW_ACTIONS.has(action)) return;
  const display = screen.getDisplayMatching(mainWindow.getBounds());
  const work = display.workArea;

  switch (action) {
    case 'minimize':
      mainWindow.minimize();
      break;
    case 'maximize':
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
      break;
    case 'close':
      isQuitting = true;
      mainWindow.close();
      break;
    case 'fullscreen':
    case 'ambient':
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setFullScreen(true);
      break;
    case 'overlay': {
      mainWindow.setFullScreen(false);
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      const overlayW = 420;
      const overlayH = Math.min(620, work.height - 32);
      mainWindow.setAlwaysOnTop(true, 'floating');
      mainWindow.setBounds({
        x: work.x + work.width - overlayW - 16,
        y: work.y + 16,
        width: overlayW,
        height: overlayH,
      });
      break;
    }
    case 'windowed':
      mainWindow.setAlwaysOnTop(false);
      mainWindow.setFullScreen(false);
      mainWindow.setSize(Math.min(1440, work.width), Math.min(920, work.height));
      mainWindow.center();
      break;
  }
}

// Strictly allowlisted IPC handlers — zero arbitrary shell execution
ipcMain.handle('homeark:window-control', (_event, action) => {
  if (typeof action !== 'string' || !ALLOWED_WINDOW_ACTIONS.has(action)) {
    return {ok: false, error: 'ACTION_NOT_ALLOWLISTED'};
  }
  applyDisplayMode(action);
  return {ok: true};
});

ipcMain.handle('homeark:open-drive-h', async () => {
  // Hardcoded strictly to Windows mapped share H:\ per brief
  const err = await shell.openPath('H:\\');
  return {ok: !err, error: err || null};
});

ipcMain.handle('homeark:get-displays', () => {
  return screen.getAllDisplays().map((d, index) => ({
    id: d.id,
    label: `Display ${index + 1}`,
    width: d.bounds.width,
    height: d.bounds.height,
    scaleFactor: d.scaleFactor,
    primary: d.id === screen.getPrimaryDisplay().id,
  }));
});

ipcMain.handle('homeark:get-autostart', () => {
  const settings = app.getLoginItemSettings();
  return {openAtLogin: Boolean(settings.openAtLogin)};
});

ipcMain.handle('homeark:set-autostart', (_event, enabled) => {
  app.setLoginItemSettings({openAtLogin: Boolean(enabled)});
  return {openAtLogin: Boolean(enabled)};
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  await startEmbeddedLocalServer();
  createMainWindow();
  createSystemTray();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

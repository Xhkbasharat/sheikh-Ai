import {
  app,
  BrowserWindow,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  Notification,
  safeStorage,
  shell,
  Tray,
  nativeImage,
} from 'electron';
import path from 'path';
import { LaptopCompanionAgent } from './agentClient';

const DEFAULT_APP_URL =
  process.env.SHEIKH_APP_URL ||
  'https://ais-dev-zyukiugx3jmkzd5immlghp-863475716205.asia-northeast1.run.app';

let mainWindow: BrowserWindow | null = null;
let companionHudWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let agent: LaptopCompanionAgent | null = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#06080D',
    title: 'SHEIKH AI',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(DEFAULT_APP_URL);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('close', (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function openCompanionHudWindow() {
  if (companionHudWindow) {
    companionHudWindow.show();
    companionHudWindow.focus();
    return;
  }
  companionHudWindow = new BrowserWindow({
    width: 560,
    height: 680,
    backgroundColor: '#05070B',
    title: 'SHEIKH AI — Laptop Companion Agent',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  companionHudWindow.loadFile(path.join(__dirname, '..', 'agentControl.html'));
  companionHudWindow.on('closed', () => {
    companionHudWindow = null;
  });
}

function setupTray() {
  try {
    const emptyIcon = nativeImage.createEmpty();
    tray = new Tray(emptyIcon);
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show SHEIKH AI',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
        },
      },
      {
        label: 'Laptop Companion Agent HUD',
        click: () => openCompanionHudWindow(),
      },
      {
        label: 'Universal Connectivity Center',
        click: () => {
          mainWindow?.loadURL(`${DEFAULT_APP_URL}/?tab=connections`);
          mainWindow?.show();
        },
      },
      {
        label: 'System Status',
        click: () => {
          mainWindow?.loadURL(`${DEFAULT_APP_URL}/?tab=status`);
          mainWindow?.show();
        },
      },
      { type: 'separator' },
      {
        label: 'Quit SHEIKH AI',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);
    tray.setToolTip('SHEIKH AI Personal AI OS');
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
  } catch {
    // Tray creation can fail cleanly in headless CI environments
  }
}

ipcMain.handle('sheikh:open-external', async (_event, rawUrl: string) => {
  if (typeof rawUrl === 'string' && (rawUrl.startsWith('https://') || rawUrl.startsWith('http://'))) {
    await shell.openExternal(rawUrl);
  }
});

ipcMain.handle('sheikh:agent-status', () => {
  return agent ? agent.getStatus() : null;
});

ipcMain.handle('sheikh:agent-open-hud', () => {
  openCompanionHudWindow();
  return true;
});

ipcMain.handle('sheikh:agent-pair', async (_event, input: { serverUrl: string; code: string; deviceName?: string }) => {
  if (!agent) throw new Error('Agent not initialized.');
  return await agent.pairWithCode(input);
});

ipcMain.handle('sheikh:agent-disconnect', () => {
  agent?.disconnect();
  return agent?.getStatus() || null;
});

ipcMain.handle('sheikh:agent-pick-folder', async () => {
  if (!agent) return [];
  const res = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    title: 'Select Authorized Folder for SHEIKH AI',
  });
  if (!res.canceled && res.filePaths[0]) {
    return agent.addAuthorizedFolder(res.filePaths[0]);
  }
  return agent.getStatus().authorizedFolders;
});

ipcMain.handle('sheikh:agent-remove-folder', (_event, folderPath: string) => {
  return agent ? agent.removeAuthorizedFolder(folderPath) : [];
});

ipcMain.handle('sheikh:agent-update-permissions', (_event, patch: Record<string, boolean>) => {
  agent?.setPermissions(patch);
  return agent?.getStatus() || null;
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  agent = new LaptopCompanionAgent({
    configDir: app.getPath('userData'),
    defaultServerUrl: DEFAULT_APP_URL,
    safeStorage,
    onNotify: (title, body) => {
      if (Notification.isSupported()) {
        new Notification({ title, body }).show();
      }
    },
    onStatusChange: (status) => {
      if (companionHudWindow && !companionHudWindow.isDestroyed()) {
        companionHudWindow.webContents.send('sheikh:agent-status-event', status);
      }
    },
  });
  agent.start();

  createWindow();
  setupTray();

  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    if (!mainWindow) {
      createWindow();
      return;
    }
    if (mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  agent?.stopSocketOnly();
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog } from 'electron';
import { cancelActiveGoogleSignIn } from './auth';
import { loadMainEnv } from './env';
import { abortAllActiveEngineTasks, registerIpcHandlers } from './ipc';
import { registerMediaProtocol, registerMediaProtocolScheme } from './media-protocol';
import { cancelAllToolInstalls } from './tools-installer';

registerMediaProtocolScheme();
app.setName('FWS Editor');

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;

function appendDiagnosticLog(label: string, detail: unknown): void {
  try {
    const logPath = path.join(app.getPath('userData'), 'fws-diagnostics.log');
    const text =
      detail instanceof Error ? detail.stack || detail.message : String(detail);
    fs.appendFileSync(
      logPath,
      `[${new Date().toISOString()}] ${label}: ${text}\n`,
      'utf-8'
    );
  } catch {
    // ignore log failures
  }
}

process.on('uncaughtException', (err) => {
  appendDiagnosticLog('uncaughtException', err);
});

process.on('unhandledRejection', (reason) => {
  appendDiagnosticLog('unhandledRejection', reason);
});

function loadRendererContent(win: BrowserWindow): void {
  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'));
  }
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: '#F5F4FA',
    show: false,
    title: 'FWS Editor',
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    appendDiagnosticLog(
      'did-fail-load',
      `code=${errorCode} desc=${errorDescription} url=${validatedURL}`
    );
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    appendDiagnosticLog(
      'render-process-gone',
      `${details.reason} (exitCode=${details.exitCode})`
    );
    if (mainWindow && !mainWindow.isDestroyed()) {
      loadRendererContent(mainWindow);
    }
  });

  mainWindow.on('unresponsive', () => {
    appendDiagnosticLog('window-unresponsive', 'Main renderer became unresponsive');
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  loadRendererContent(mainWindow);
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    loadMainEnv();
    registerMediaProtocol();
    registerIpcHandlers(app.getVersion(), () => mainWindow);
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  }).catch((err) => {
    appendDiagnosticLog('startup-error', err);
    dialog.showErrorBox(
      'FWS Editor — Error al iniciar',
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
  });
}

app.on('before-quit', () => {
  abortAllActiveEngineTasks();
  cancelAllToolInstalls();
  cancelActiveGoogleSignIn();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

import { app, BrowserWindow, desktopCapturer, session } from 'electron';
import path from 'node:path';
import { LyricsLocalStore } from '../pipeline/store';
import { MainIpcController } from './ipc';
import { MediaSessionManager } from './media-session';

let mainWindow: BrowserWindow | null = null;
let mediaSession: MediaSessionManager | null = null;
let ipcController: MainIpcController | null = null;

function createMainWindow(store: LyricsLocalStore): BrowserWindow {
  const settings = store.getSettings();
  const win = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 540,
    minHeight: 220,
    frame: false,
    transparent: true,
    fullscreenable: true,
    backgroundColor: settings.overlayMode ? '#00000000' : '#09090b',
    alwaysOnTop: settings.overlayMode,
    hasShadow: !settings.overlayMode,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (!app.isPackaged && process.env.NODE_ENV !== 'production') {
    win.loadURL(devUrl).catch(() => {
      void win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
    });
  } else {
    void win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }

  win.on('closed', () => {
    mainWindow = null;
  });

  return win;
}

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

app.whenReady().then(() => {
  // Enable silent Windows WASAPI system audio loopback for Audio Fingerprinting & MV Auto-Calibration
  session.defaultSession.setDisplayMediaRequestHandler(
    (_request, callback) => {
      desktopCapturer
        .getSources({ types: ['screen'] })
        .then((sources) => {
          if (sources.length > 0) {
            callback({ video: sources[0], audio: 'loopback' });
          } else {
            callback({});
          }
        })
        .catch(() => callback({}));
    },
    { useSystemPicker: false },
  );

  const storePath = path.join(app.getPath('userData'), 'lyrics-showcase-store.json');
  const sharedOffsetsPath = path.join(app.getAppPath(), 'data', 'offsets.json');
  const store = new LyricsLocalStore(storePath, sharedOffsetsPath);

  mediaSession = new MediaSessionManager();
  ipcController = new MainIpcController(() => mainWindow, mediaSession, store);
  ipcController.register();

  mainWindow = createMainWindow(store);
  ipcController.bindWindowEvents(mainWindow);
  ipcController.registerGlobalShortcuts();

  mediaSession.start();

  // Start in demo mode automatically if no OS media is detected within 1.5s
  setTimeout(() => {
    if (mediaSession && !mediaSession.getCurrentSnapshot().track) {
      mediaSession.setDemoMode(true, 0);
    }
  }, 1500);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow(store);
      ipcController?.bindWindowEvents(mainWindow);
    }
  });
});

app.on('will-quit', () => {
  ipcController?.unregisterGlobalShortcuts();
  mediaSession?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

import { contextBridge, ipcRenderer } from 'electron';
import {
  IPC_CHANNELS,
  type DemoControlPayload,
  type ElectronBridgeAPI,
  type FingerprintConfig,
  type FingerprintState,
  type LyricsTimeline,
  type MediaSessionSnapshot,
  type OffsetUpdatePayload,
} from '../shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: ElectronBridgeAPI = {
  getInitialState: () => ipcRenderer.invoke(IPC_CHANNELS.GET_INITIAL_STATE),
  adjustOffset: (trackId, deltaMs) =>
    ipcRenderer.invoke(IPC_CHANNELS.ADJUST_OFFSET, trackId, deltaMs),
  resetOffset: (trackId) => ipcRenderer.invoke(IPC_CHANNELS.RESET_OFFSET, trackId),
  setOverlayMode: (enabled) => ipcRenderer.invoke(IPC_CHANNELS.SET_OVERLAY_MODE, enabled),
  setTheme: (themeId) => ipcRenderer.invoke(IPC_CHANNELS.SET_THEME, themeId),
  setForceTraditional: (enabled) =>
    ipcRenderer.invoke(IPC_CHANNELS.SET_FORCE_TRADITIONAL, enabled),
  updateFingerprintConfig: (config: Partial<FingerprintConfig>) =>
    ipcRenderer.invoke(IPC_CHANNELS.UPDATE_FINGERPRINT_CONFIG, config),
  identifyAudioBuffer: (audioBase64, mimeType) =>
    ipcRenderer.invoke(IPC_CHANNELS.IDENTIFY_AUDIO_BUFFER, audioBase64, mimeType),
  calibrateOffsetWithAudio: (audioBase64, mimeType, sampleEndMediaPosMs) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.CALIBRATE_OFFSET_BUFFER,
      audioBase64,
      mimeType,
      sampleEndMediaPosMs,
    ),
  toggleDemoMode: (payload: DemoControlPayload) =>
    ipcRenderer.invoke(IPC_CHANNELS.TRIGGER_DEMO_MODE, payload),
  demoSeek: (positionMs) => ipcRenderer.invoke(IPC_CHANNELS.DEMO_SEEK, positionMs),
  demoPlayPause: () => ipcRenderer.invoke(IPC_CHANNELS.DEMO_PLAY_PAUSE),
  refreshLyrics: () => ipcRenderer.invoke(IPC_CHANNELS.REFRESH_LYRICS),
  minimizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.MINIMIZE_WINDOW),
  toggleFullScreen: () => ipcRenderer.invoke(IPC_CHANNELS.TOGGLE_FULLSCREEN),
  closeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.CLOSE_WINDOW),
  onMediaUpdate: (cb: (snapshot: MediaSessionSnapshot) => void) =>
    subscribe(IPC_CHANNELS.MEDIA_UPDATE, cb),
  onLyricsUpdate: (cb: (timeline: LyricsTimeline) => void) =>
    subscribe(IPC_CHANNELS.LYRICS_UPDATE, cb),
  onOffsetUpdate: (cb: (payload: OffsetUpdatePayload) => void) =>
    subscribe(IPC_CHANNELS.OFFSET_UPDATE, cb),
  onFingerprintStatus: (cb: (state: FingerprintState) => void) =>
    subscribe(IPC_CHANNELS.FINGERPRINT_STATUS, cb),
  onAutoCalibrateRequest: (cb: (payload: { track_id: string; reason: string }) => void) =>
    subscribe(IPC_CHANNELS.REQUEST_AUTO_CALIBRATE, cb),
  onShortcutOffsetDelta: (cb: (deltaMs: number) => void) =>
    subscribe(IPC_CHANNELS.SHORTCUT_OFFSET_DELTA, cb),
  onFullScreenChange: (cb: (isFullScreen: boolean) => void) =>
    subscribe(IPC_CHANNELS.FULLSCREEN_CHANGE, cb),
};

contextBridge.exposeInMainWorld('lyricsBridge', api);

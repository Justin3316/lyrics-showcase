import type { ComponentType } from 'react';

export type TrackSource = 'smtc' | 'mediaremote' | 'fingerprint' | 'demo' | 'manual';

export type DisplayMode = 'synced' | 'plain' | 'ambient';

export interface TrackPalette {
  dominant: string;
  secondary: string;
  accent: string;
  isDark: boolean;
}

export interface TrackInfo {
  track_id: string;
  title: string;
  raw_title: string;
  artist: string;
  album: string;
  cover_url: string | null;
  duration_ms: number;
  source: TrackSource;
  app_name?: string;
  palette: TrackPalette;
}

export interface MediaSessionSnapshot {
  track: TrackInfo | null;
  position_ms: number;
  is_playing: boolean;
  updated_at_ms: number;
  playback_rate: number;
}

export interface LyricWord {
  text: string;
  start_ms: number;
  end_ms: number;
}

export interface LyricLine {
  index: number;
  text: string;
  start_ms: number;
  end_ms: number;
  words?: LyricWord[];
}

export interface NonMusicSegment {
  start_ms: number;
  end_ms: number;
  category: string;
}

export interface LyricsTimeline {
  track_id: string;
  mode: DisplayMode;
  source: string;
  lines: LyricLine[];
  plain_text?: string;
  header_offset_ms?: number;
  /** Studio reference track duration from LRCLIB (ms), used to detect MV duration mismatches. */
  reference_duration_ms?: number;
  /** YouTube SponsorBlock music_offtopic segments (intro/dialogue/outro) subtracted automatically. */
  non_music_segments?: NonMusicSegment[];
  fetched_at: number;
}

export interface AudioReactiveMetrics {
  /** Normalized [0.0, 1.0] smoothed low-frequency (20–180 Hz) bass energy. */
  bass: number;
  /** Normalized [0.0, 1.0] smoothed broadband perceptual energy. */
  energy: number;
  /** True during sustained high-energy sections (e.g. chorus / drop) via adaptive hysteresis. */
  isHighEnergy: boolean;
  /** Normalized [0.0, 1.0] transient onset pulse on kick/bass hits. */
  beatPulse: number;
  /** Normalized [0.0, 1.0] log-frequency melodic pitch tracker (180–2400 Hz). */
  melodyPitch: number;
  /** Normalized [0.0, 1.0] spectral centroid timbre brightness (100–10000 Hz). */
  brightness: number;
  /** Normalized [0.0, 1.0] vocal/lead mid-band presence (300–3500 Hz). */
  vocalEnergy: number;
}

export const ZERO_AUDIO_METRICS: AudioReactiveMetrics = {
  bass: 0,
  energy: 0,
  isHighEnergy: false,
  beatPulse: 0,
  melodyPitch: 0,
  brightness: 0,
  vocalEnergy: 0,
};

export interface LyricsFrame {
  track: TrackInfo | null;
  current_time_ms: number;
  offset_ms: number;
  is_playing: boolean;
  active_line_index: number;
  /** Progress through the currently active line, clamped to [0.0, 1.0]. */
  line_progress: number;
  lines: LyricLine[];
  previous_lines: LyricLine[];
  current_line: LyricLine | null;
  upcoming_lines: LyricLine[];
  plain_text: string;
  mode: DisplayMode;
  overlay_mode: boolean;
  in_non_music_segment?: boolean;
  lyrics_source: string;
  bass: number;
  energy: number;
  isHighEnergy: boolean;
  beatPulse: number;
  melodyPitch: number;
  brightness: number;
  vocalEnergy: number;
}

export interface ThemeComponentProps {
  frame: LyricsFrame;
}

export interface ThemeManifest {
  id: string;
  name: string;
  subtitle: string;
  previewGradient: string;
  supportsOverlay: boolean;
  component: ComponentType<ThemeComponentProps>;
}

export type FingerprintStatus =
  | 'idle'
  | 'listening'
  | 'identifying'
  | 'matched'
  | 'not_found'
  | 'error';

export interface FingerprintState {
  status: FingerprintStatus;
  message?: string;
  lastMatchedAt?: number;
}

export interface FingerprintConfig {
  provider: 'audd' | 'acrcloud' | 'none';
  auddApiToken?: string;
  acrHost?: string;
  acrAccessKey?: string;
  acrAccessSecret?: string;
  autoFallback: boolean;
  captureDurationMs: number;
}

export interface AppSettings {
  themeId: string;
  overlayMode: boolean;
  forceTraditional?: boolean;
  fingerprint: FingerprintConfig;
}

export interface OffsetUpdatePayload {
  track_id: string;
  offset_ms: number;
}

export interface DemoControlPayload {
  enabled: boolean;
  trackIndex?: number;
}

export const DEFAULT_PALETTE: TrackPalette = {
  dominant: '#1e1b4b',
  secondary: '#312e81',
  accent: '#a855f7',
  isDark: true,
};

export const IPC_CHANNELS = {
  MEDIA_UPDATE: 'media:update',
  LYRICS_UPDATE: 'lyrics:update',
  OFFSET_UPDATE: 'offset:update',
  FINGERPRINT_STATUS: 'fingerprint:status',
  GET_INITIAL_STATE: 'app:get-initial-state',
  ADJUST_OFFSET: 'offset:adjust',
  RESET_OFFSET: 'offset:reset',
  SET_OVERLAY_MODE: 'window:set-overlay-mode',
  SET_THEME: 'settings:set-theme',
  SET_FORCE_TRADITIONAL: 'settings:set-force-traditional',
  UPDATE_FINGERPRINT_CONFIG: 'settings:update-fingerprint',
  IDENTIFY_AUDIO_BUFFER: 'fingerprint:identify-buffer',
  CALIBRATE_OFFSET_BUFFER: 'fingerprint:calibrate-offset-buffer',
  REQUEST_AUTO_CALIBRATE: 'fingerprint:request-auto-calibrate',
  TRIGGER_DEMO_MODE: 'demo:toggle',
  DEMO_SEEK: 'demo:seek',
  DEMO_PLAY_PAUSE: 'demo:play-pause',
  REFRESH_LYRICS: 'lyrics:refresh',
  MINIMIZE_WINDOW: 'window:minimize',
  TOGGLE_FULLSCREEN: 'window:toggle-fullscreen',
  FULLSCREEN_CHANGE: 'window:fullscreen-change',
  CLOSE_WINDOW: 'window:close',
  SHORTCUT_OFFSET_DELTA: 'shortcut:offset-delta',
} as const;

export interface InitialAppState {
  session: MediaSessionSnapshot;
  timeline: LyricsTimeline | null;
  offset_ms: number;
  settings: AppSettings;
  demoEnabled: boolean;
  isFullScreen: boolean;
  fingerprintState: FingerprintState;
}

export interface ElectronBridgeAPI {
  getInitialState(): Promise<InitialAppState>;
  adjustOffset(trackId: string, deltaMs: number): Promise<number>;
  resetOffset(trackId: string): Promise<number>;
  setOverlayMode(enabled: boolean): Promise<boolean>;
  setTheme(themeId: string): Promise<void>;
  setForceTraditional(enabled: boolean): Promise<AppSettings>;
  updateFingerprintConfig(config: Partial<FingerprintConfig>): Promise<AppSettings>;
  identifyAudioBuffer(audioBase64: string, mimeType: string): Promise<FingerprintState>;
  calibrateOffsetWithAudio(
    audioBase64: string,
    mimeType: string,
    sampleEndMediaPosMs: number,
  ): Promise<FingerprintState>;
  toggleDemoMode(payload: DemoControlPayload): Promise<void>;
  demoSeek(positionMs: number): Promise<void>;
  demoPlayPause(): Promise<void>;
  refreshLyrics(): Promise<void>;
  minimizeWindow(): Promise<void>;
  toggleFullScreen(): Promise<boolean>;
  closeWindow(): Promise<void>;
  onMediaUpdate(cb: (snapshot: MediaSessionSnapshot) => void): () => void;
  onLyricsUpdate(cb: (timeline: LyricsTimeline) => void): () => void;
  onOffsetUpdate(cb: (payload: OffsetUpdatePayload) => void): () => void;
  onFingerprintStatus(cb: (state: FingerprintState) => void): () => void;
  onAutoCalibrateRequest(cb: (payload: { track_id: string; reason: string }) => void): () => void;
  onShortcutOffsetDelta(cb: (deltaMs: number) => void): () => void;
  onFullScreenChange(cb: (isFullScreen: boolean) => void): () => void;
}

/**
 * Generates a deterministic, normalized track_id for caching lyrics & per-track offset_ms.
 */
export function buildTrackId(artist: string, title: string): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const a = norm(artist) || 'unknown';
  const t = norm(title) || 'untitled';
  return `${a}::${t}`;
}

/**
 * Generates a version-aware offset key (`track_id@<bucket>s`) so MV versions (e.g. 304s)
 * and studio/Topic/Spotify versions (e.g. 278s) of the same song store independent `offset_ms`
 * values while still sharing the same `track_id` lyrics cache.
 */
export function buildOffsetKey(track: Pick<TrackInfo, 'track_id' | 'duration_ms'>): string {
  if (track.duration_ms > 0) {
    const bucketSec = Math.round(track.duration_ms / 2000) * 2;
    return `${track.track_id}@${bucketSec}s`;
  }
  return track.track_id;
}

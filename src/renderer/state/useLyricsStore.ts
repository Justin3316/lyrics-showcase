import { create } from 'zustand';
import {
  buildOffsetKey,
  DEFAULT_PALETTE,
  type AppSettings,
  type FingerprintConfig,
  type FingerprintState,
  type LyricsFrame,
  type LyricsTimeline,
  type MediaSessionSnapshot,
  type TrackPalette,
} from '../../shared/types';
import { captureAudioClip } from '../engine/audioCapture';
import { WebAudioReactiveEngine } from '../engine/audioReactiveEngine';
import { extractPaletteFromCover, fallbackPaletteForTrack } from '../engine/colorExtractor';
import { computeLyricsFrame, LocalClockInterpolator } from '../engine/syncEngine';
import { convertTimelineToTraditional } from '../engine/traditionalConverter';

const interpolator = new LocalClockInterpolator();
const audioReactiveEngine = new WebAudioReactiveEngine();

function resolveDisplayedTimeline(
  raw: LyricsTimeline | null,
  forceTraditional: boolean,
): LyricsTimeline | null {
  return forceTraditional ? convertTimelineToTraditional(raw) : raw;
}

const EMPTY_SESSION: MediaSessionSnapshot = {
  track: null,
  position_ms: 0,
  is_playing: false,
  updated_at_ms: Date.now(),
  playback_rate: 1,
};

const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'gallery-serif',
  overlayMode: false,
  verticalWriting: false,
  forceTraditional: true,
  fingerprint: {
    provider: 'none',
    autoFallback: false,
    captureDurationMs: 5000,
  },
};

const INITIAL_FRAME: LyricsFrame = computeLyricsFrame({
  track: null,
  timeline: null,
  currentTimeMs: 0,
  offsetMs: 0,
  isPlaying: false,
  overlayMode: false,
});

interface LyricsStoreState {
  session: MediaSessionSnapshot;
  rawTimeline: LyricsTimeline | null;
  timeline: LyricsTimeline | null;
  offsetMs: number;
  themeId: string;
  overlayMode: boolean;
  verticalWriting: boolean;
  forceTraditional: boolean;
  isFullScreen: boolean;
  demoEnabled: boolean;
  demoTrackIndex: number;
  settings: AppSettings;
  fingerprintState: FingerprintState;
  paletteCache: Record<string, TrackPalette>;
  offsetToast: { text: string; id: number } | null;
  frame: LyricsFrame;

  // Actions
  initialize(): Promise<void>;
  applyMediaSnapshot(snapshot: MediaSessionSnapshot): void;
  applyTimeline(timeline: LyricsTimeline): void;
  applyOffset(trackId: string, offsetMs: number, showToast?: boolean): void;
  tickFrame(nowPerfMs: number): void;
  adjustOffset(deltaMs: number): Promise<void>;
  resetOffset(): Promise<void>;
  setTheme(themeId: string): Promise<void>;
  setForceTraditional(enabled: boolean): Promise<void>;
  setOverlayMode(enabled: boolean): Promise<void>;
  toggleVerticalWriting(): void;
  toggleFullScreen(): Promise<void>;
  setFullScreenState(isFullScreen: boolean): void;
  toggleDemoMode(enabled: boolean, trackIndex?: number): Promise<void>;
  demoSeek(positionMs: number): Promise<void>;
  demoPlayPause(): Promise<void>;
  refreshLyrics(): Promise<void>;
  updateFingerprintConfig(partial: Partial<FingerprintConfig>): Promise<void>;
  triggerAudioFingerprint(): Promise<void>;
  triggerAutoCalibrateOffset(reason?: string): Promise<void>;
  setFingerprintState(state: FingerprintState): void;
}

function enrichTrackWithPalette(
  session: MediaSessionSnapshot,
  paletteCache: Record<string, TrackPalette>,
): MediaSessionSnapshot['track'] {
  if (!session.track) return null;
  const cached = paletteCache[session.track.track_id];
  if (cached) {
    return { ...session.track, palette: cached };
  }
  const hasCustomPalette =
    session.track.palette &&
    session.track.palette.dominant !== DEFAULT_PALETTE.dominant;
  return {
    ...session.track,
    palette: hasCustomPalette
      ? session.track.palette
      : fallbackPaletteForTrack(session.track.track_id),
  };
}

export const useLyricsStore = create<LyricsStoreState>((set, get) => ({
  session: EMPTY_SESSION,
  rawTimeline: null,
  timeline: null,
  offsetMs: 0,
  themeId: 'gallery-serif',
  overlayMode: false,
  verticalWriting: false,
  forceTraditional: true,
  isFullScreen: false,
  demoEnabled: false,
  demoTrackIndex: 0,
  settings: DEFAULT_SETTINGS,
  fingerprintState: { status: 'idle' },
  paletteCache: {},
  offsetToast: null,
  frame: INITIAL_FRAME,

  async initialize() {
    const bridge = window.lyricsBridge;
    if (!bridge) {
      return;
    }

    const initial = await bridge.getInitialState();
    interpolator.syncFromSnapshot(initial.session, performance.now());

    const validThemeIds = new Set(['gallery-serif', 'swiss-kinetic']);
    const initialThemeId = validThemeIds.has(initial.settings.themeId)
      ? initial.settings.themeId
      : 'gallery-serif';

    const forceTraditional = initial.settings.forceTraditional ?? true;

    set({
      session: initial.session,
      rawTimeline: initial.timeline,
      timeline: resolveDisplayedTimeline(initial.timeline, forceTraditional),
      offsetMs: initial.offset_ms,
      themeId: initialThemeId,
      overlayMode: initial.settings.overlayMode,
      verticalWriting: Boolean(initial.settings.verticalWriting),
      forceTraditional,
      isFullScreen: initial.isFullScreen,
      demoEnabled: initial.demoEnabled,
      settings: initial.settings,
      fingerprintState: initial.fingerprintState,
    });

    if (initial.session.track) {
      void get().applyMediaSnapshot(initial.session);
    }
    void audioReactiveEngine.start();
    get().tickFrame(performance.now());
  },

  applyMediaSnapshot(snapshot) {
    const nowPerf = performance.now();
    const prevTrackId = get().session.track?.track_id;
    interpolator.syncFromSnapshot(snapshot, nowPerf);

    set({ session: snapshot });

    // Extract album cover palette once per track
    const track = snapshot.track;
    if (track && track.track_id !== prevTrackId && !get().paletteCache[track.track_id]) {
      const hasPreset =
        track.source === 'demo' && track.palette.dominant !== DEFAULT_PALETTE.dominant;
      if (hasPreset) {
        set((s) => ({
          paletteCache: { ...s.paletteCache, [track.track_id]: track.palette },
        }));
      } else {
        void extractPaletteFromCover(track.cover_url, track.track_id).then((palette) => {
          set((s) => ({
            paletteCache: { ...s.paletteCache, [track.track_id]: palette },
          }));
        });
      }
    }

    get().tickFrame(nowPerf);
  },

  applyTimeline(timeline) {
    set({
      rawTimeline: timeline,
      timeline: resolveDisplayedTimeline(timeline, get().forceTraditional),
    });
    get().tickFrame(performance.now());
  },

  applyOffset(offsetKey, offsetMs, showToast = false) {
    const currentTrack = get().session.track;
    const currentOffsetKey = currentTrack ? buildOffsetKey(currentTrack) : null;
    if (currentOffsetKey && offsetKey && currentOffsetKey !== offsetKey) return;

    const sign = offsetMs > 0 ? '+' : '';
    set({
      offsetMs,
      ...(showToast
        ? { offsetToast: { text: `同步偏移 ${sign}${offsetMs}ms`, id: Date.now() } }
        : {}),
    });
    get().tickFrame(performance.now());
  },

  tickFrame(nowPerfMs) {
    const state = get();
    const currentTimeMs = interpolator.getPositionMs(nowPerfMs);
    const enrichedTrack = enrichTrackWithPalette(state.session, state.paletteCache);
    const audioMetrics = audioReactiveEngine.sample(nowPerfMs, {
      isPlaying: state.session.is_playing,
      demoEnabled: state.demoEnabled,
      currentTimeMs,
    });

    const nextFrame = computeLyricsFrame({
      track: enrichedTrack,
      timeline: state.timeline,
      currentTimeMs,
      offsetMs: state.offsetMs,
      isPlaying: state.session.is_playing,
      overlayMode: state.overlayMode,
      verticalWriting: state.verticalWriting,
      audioMetrics,
    });

    set({ frame: nextFrame });
  },

  async adjustOffset(deltaMs) {
    const track = get().session.track;
    if (!track) return;
    const offsetKey = buildOffsetKey(track);
    const bridge = window.lyricsBridge;
    const updated = bridge
      ? await bridge.adjustOffset(offsetKey, deltaMs)
      : get().offsetMs + deltaMs;
    get().applyOffset(offsetKey, updated, true);
  },

  async resetOffset() {
    const track = get().session.track;
    if (!track) return;
    const offsetKey = buildOffsetKey(track);
    const bridge = window.lyricsBridge;
    const updated = bridge ? await bridge.resetOffset(offsetKey) : 0;
    get().applyOffset(offsetKey, updated, true);
  },

  async setTheme(themeId) {
    set({ themeId });
    await window.lyricsBridge?.setTheme(themeId);
  },

  async setForceTraditional(enabled) {
    set({
      forceTraditional: enabled,
      timeline: resolveDisplayedTimeline(get().rawTimeline, enabled),
    });
    get().tickFrame(performance.now());
    const updated = await window.lyricsBridge?.setForceTraditional(enabled);
    if (updated) {
      set({ settings: updated });
    }
  },

  toggleVerticalWriting() {
    set((s) => ({ verticalWriting: !s.verticalWriting }));
    get().tickFrame(performance.now());
  },

  async setOverlayMode(enabled) {
    const result = (await window.lyricsBridge?.setOverlayMode(enabled)) ?? enabled;
    set({ overlayMode: result });
    get().tickFrame(performance.now());
  },

  async toggleFullScreen() {
    if (window.lyricsBridge) {
      const next = await window.lyricsBridge.toggleFullScreen();
      set({ isFullScreen: next });
      return;
    }
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
      set({ isFullScreen: Boolean(document.fullscreenElement) });
    } else {
      await document.exitFullscreen().catch(() => {});
      set({ isFullScreen: false });
    }
  },

  setFullScreenState(isFullScreen) {
    set({ isFullScreen });
  },

  async toggleDemoMode(enabled, trackIndex) {
    const nextIdx = trackIndex ?? get().demoTrackIndex;
    set({ demoEnabled: enabled, demoTrackIndex: nextIdx });
    await window.lyricsBridge?.toggleDemoMode({ enabled, trackIndex: nextIdx });
  },

  async demoSeek(positionMs) {
    await window.lyricsBridge?.demoSeek(positionMs);
  },

  async demoPlayPause() {
    await window.lyricsBridge?.demoPlayPause();
  },

  async refreshLyrics() {
    await window.lyricsBridge?.refreshLyrics();
  },

  async updateFingerprintConfig(partial) {
    const updated = await window.lyricsBridge?.updateFingerprintConfig(partial);
    if (updated) {
      set({ settings: updated });
    }
  },

  async triggerAudioFingerprint() {
    const bridge = window.lyricsBridge;
    if (!bridge) return;
    const durationMs = get().settings.fingerprint.captureDurationMs || 5000;
    set({
      fingerprintState: {
        status: 'listening',
        message: `正在擷取系統音訊 (${Math.round(durationMs / 1000)}s)…`,
      },
    });
    try {
      const clip = await captureAudioClip(durationMs);
      const result = await bridge.identifyAudioBuffer(clip.base64, clip.mimeType);
      set({ fingerprintState: result });
    } catch (err) {
      set({
        fingerprintState: {
          status: 'error',
          message: err instanceof Error ? err.message : '音訊擷取失敗',
        },
      });
    }
  },

  async triggerAutoCalibrateOffset(reason?: string, maxAttempts = 6) {
    const bridge = window.lyricsBridge;
    if (!bridge) return;
    const currentStatus = get().fingerprintState.status;
    if (currentStatus === 'listening' || currentStatus === 'identifying') return;

    const targetTrackId = get().session.track?.track_id;
    if (!targetTrackId) return;

    const durationMs = get().settings.fingerprint.captureDurationMs || 5000;
    const retryDelayMs = 8000;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // Abort if user switched tracks or paused playback
      const currentState = get();
      if (
        currentState.session.track?.track_id !== targetTrackId ||
        !currentState.session.is_playing
      ) {
        return;
      }

      set({
        fingerprintState: {
          status: 'listening',
          message:
            attempt === 1
              ? reason || `正在擷取系統音訊以自動校準 MV 偏移 (${Math.round(durationMs / 1000)}s)…`
              : `正在等待音樂段落並重試校準 (${attempt}/${maxAttempts})…`,
        },
      });

      try {
        const clip = await captureAudioClip(durationMs);
        // Abort if track changed while recording
        if (get().session.track?.track_id !== targetTrackId) {
          return;
        }
        // Sample the exact interpolated media position at the millisecond recording stopped
        const sampleEndMediaPosMs = interpolator.getPositionMs(clip.capturedAtPerfMs);
        const result = await bridge.calibrateOffsetWithAudio(
          clip.base64,
          clip.mimeType,
          sampleEndMediaPosMs,
        );
        set({ fingerprintState: result });

        if (result.status === 'matched' || result.status === 'error') {
          return;
        }

        // Wait before retrying when ACRCloud hasn't heard real music yet (e.g. MV intro dialogue)
        if (attempt < maxAttempts) {
          await new Promise((resolve) => window.setTimeout(resolve, retryDelayMs));
        }
      } catch (err) {
        set({
          fingerprintState: {
            status: 'error',
            message: err instanceof Error ? err.message : '自動校準音訊擷取失敗',
          },
        });
        return;
      }
    }
  },

  setFingerprintState(fingerprintState) {
    set({ fingerprintState });
  },
}));

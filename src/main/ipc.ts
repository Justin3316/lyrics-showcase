import { BrowserWindow, globalShortcut, ipcMain, screen } from 'electron';
import { LyricsFetcher } from '../pipeline/fetcher';
import { createAmbientTimeline } from '../pipeline/parser';
import { lookupSponsorBlockForTrack } from '../pipeline/sponsorblock';
import { LyricsLocalStore } from '../pipeline/store';
import {
  buildOffsetKey,
  IPC_CHANNELS,
  type DemoControlPayload,
  type FingerprintConfig,
  type FingerprintState,
  type InitialAppState,
  type LyricsTimeline,
  type MediaSessionSnapshot,
} from '../shared/types';
import {
  computeCalibratedOffsetMs,
  FingerprintService,
  isTrackMatchCompatible,
  shouldApplyCalibratedOffset,
} from './fingerprint';
import { MediaSessionManager } from './media-session';
import { isLikelyMusicVideo } from './media-session/titleCleaner';

export class MainIpcController {
  private readonly getWindow: () => BrowserWindow | null;
  private readonly mediaSession: MediaSessionManager;
  private readonly store: LyricsLocalStore;
  private readonly fetcher: LyricsFetcher;
  private readonly fingerprintService: FingerprintService;

  private activeTrackId: string | null = null;
  private activeTimeline: LyricsTimeline | null = null;
  private fingerprintState: FingerprintState = { status: 'idle' };
  private fetchVersion = 0;
  private overlayMode = false;
  private manualFullScreen = false;
  private savedWindowBounds: Electron.Rectangle | null = null;
  private autoCalibratedTracks = new Set<string>();

  constructor(
    getWindow: () => BrowserWindow | null,
    mediaSession: MediaSessionManager,
    store: LyricsLocalStore,
  ) {
    this.getWindow = getWindow;
    this.mediaSession = mediaSession;
    this.store = store;
    this.fetcher = new LyricsFetcher(store);
    const settings = store.getSettings();
    this.overlayMode = settings.overlayMode;
    this.fingerprintService = new FingerprintService(settings.fingerprint);
  }

  register(): void {
    this.mediaSession.on('snapshot', (snapshot: MediaSessionSnapshot) => {
      this.handleMediaSnapshot(snapshot);
    });

    ipcMain.handle(IPC_CHANNELS.GET_INITIAL_STATE, (): InitialAppState => {
      const session = this.mediaSession.getCurrentSnapshot();
      const offsetKey = session.track ? buildOffsetKey(session.track) : null;
      const offsetMs = offsetKey ? this.store.getOffset(offsetKey) : 0;
      const timeline = this.mediaSession.isDemoEnabled()
        ? this.mediaSession.getDemoTimeline()
        : this.activeTimeline;

      return {
        session,
        timeline,
        offset_ms: offsetMs,
        settings: this.store.getSettings(),
        demoEnabled: this.mediaSession.isDemoEnabled(),
        isFullScreen: this.isWindowFullScreen(),
        fingerprintState: this.fingerprintState,
      };
    });

    ipcMain.handle(
      IPC_CHANNELS.ADJUST_OFFSET,
      (_event, trackId: string, deltaMs: number): number => {
        const updated = this.store.adjustOffset(trackId, deltaMs);
        this.sendToRenderer(IPC_CHANNELS.OFFSET_UPDATE, {
          track_id: trackId,
          offset_ms: updated,
        });
        return updated;
      },
    );

    ipcMain.handle(IPC_CHANNELS.RESET_OFFSET, (_event, trackId: string): number => {
      const updated = this.store.setOffset(trackId, 0);
      this.sendToRenderer(IPC_CHANNELS.OFFSET_UPDATE, {
        track_id: trackId,
        offset_ms: updated,
      });
      return updated;
    });

    ipcMain.handle(IPC_CHANNELS.SET_OVERLAY_MODE, (_event, enabled: boolean): boolean => {
      this.applyOverlayMode(enabled);
      return this.overlayMode;
    });

    ipcMain.handle(IPC_CHANNELS.SET_THEME, (_event, themeId: string): void => {
      this.store.updateSettings({ themeId });
    });

    ipcMain.handle(IPC_CHANNELS.SET_FORCE_TRADITIONAL, (_event, enabled: boolean) => {
      return this.store.updateSettings({ forceTraditional: enabled });
    });

    ipcMain.handle(
      IPC_CHANNELS.UPDATE_FINGERPRINT_CONFIG,
      (_event, partial: Partial<FingerprintConfig>) => {
        const current = this.store.getSettings();
        const updated = this.store.updateSettings({
          fingerprint: { ...current.fingerprint, ...partial },
        });
        this.fingerprintService.updateConfig(updated.fingerprint);
        return updated;
      },
    );

    ipcMain.handle(
      IPC_CHANNELS.IDENTIFY_AUDIO_BUFFER,
      async (_event, audioBase64: string, mimeType: string): Promise<FingerprintState> => {
        this.setFingerprintState({ status: 'identifying', message: '正在比對音訊指紋…' });
        try {
          const match = await this.fingerprintService.identifyBase64(audioBase64, mimeType);
          if (!match) {
            this.setFingerprintState({
              status: 'not_found',
              message: '無法辨識目前播放的音訊，請再試一次',
            });
            return this.fingerprintState;
          }
          this.mediaSession.applyFingerprintMatch(match.track, match.position_ms);
          this.setFingerprintState({
            status: 'matched',
            message: `已辨識：${match.track.artist} - ${match.track.title}`,
            lastMatchedAt: Date.now(),
          });
          return this.fingerprintState;
        } catch (err) {
          const msg = err instanceof Error ? err.message : '音訊辨識失敗';
          this.setFingerprintState({ status: 'error', message: msg });
          return this.fingerprintState;
        }
      },
    );

    ipcMain.handle(
      IPC_CHANNELS.CALIBRATE_OFFSET_BUFFER,
      async (
        _event,
        audioBase64: string,
        mimeType: string,
        sampleEndMediaPosMs: number,
      ): Promise<FingerprintState> => {
        const snapshot = this.mediaSession.getCurrentSnapshot();
        const activeTrack = snapshot.track;
        if (!activeTrack) {
          this.setFingerprintState({
            status: 'error',
            message: '目前沒有正在播放的系統音源可供校準',
          });
          return this.fingerprintState;
        }

        this.setFingerprintState({ status: 'identifying', message: '正在比對原曲時間軸並計算偏移…' });
        try {
          const match = await this.fingerprintService.identifyBase64(audioBase64, mimeType);
          if (!match) {
            this.setFingerprintState({
              status: 'not_found',
              message: '目前片段未辨識到音樂（可能仍在片頭劇情中，將稍後自動重試）',
            });
            return this.fingerprintState;
          }

          // Reject false-positive matches from non-music MV intros/dialogue
          if (!isTrackMatchCompatible(match.track, activeTrack)) {
            this.setFingerprintState({
              status: 'not_found',
              message: `略過不符的辨識結果（${match.track.artist} - ${match.track.title}），等待主歌段落重試`,
            });
            return this.fingerprintState;
          }

          // Sanity-check timestamp & resulting offset before writing to store
          const maxReasonableOffsetMs = 120_000;
          const calibratedOffset = computeCalibratedOffsetMs(
            match.sample_position_ms,
            sampleEndMediaPosMs,
          );
          if (
            !Number.isFinite(match.sample_position_ms) ||
            !Number.isFinite(sampleEndMediaPosMs) ||
            match.sample_position_ms < 0 ||
            sampleEndMediaPosMs < 0 ||
            Math.abs(calibratedOffset) > maxReasonableOffsetMs
          ) {
            this.setFingerprintState({
              status: 'not_found',
              message: `計算出的偏移異常 (${Math.round(calibratedOffset / 1000)}s)，已略過以免誤調`,
            });
            return this.fingerprintState;
          }

          // If current track had no synced lyrics yet, fetch using the clean fingerprinted metadata
          if (!this.activeTimeline || this.activeTimeline.mode !== 'synced') {
            const cleanTimeline = await this.fetcher.fetchForTrack(match.track, {
              bypassCache: false,
            });
            if (cleanTimeline.mode === 'synced') {
              const rebound: LyricsTimeline = {
                ...cleanTimeline,
                track_id: activeTrack.track_id,
                source: `${cleanTimeline.source} + fingerprint`,
              };
              this.store.setCachedLyrics(activeTrack.track_id, rebound);
              this.activeTimeline = rebound;
              this.sendToRenderer(IPC_CHANNELS.LYRICS_UPDATE, rebound);
            }
          }

          // Deadzone: if offset is within ±1500ms, the track is already aligned with studio lyrics
          if (!shouldApplyCalibratedOffset(calibratedOffset)) {
            this.setFingerprintState({
              status: 'matched',
              message: `原曲時間軸已對齊（量測差異 ${calibratedOffset > 0 ? '+' : ''}${calibratedOffset}ms），維持 0ms`,
              lastMatchedAt: Date.now(),
            });
            return this.fingerprintState;
          }

          const offsetKey = buildOffsetKey(activeTrack);
          const savedOffset = this.store.setOffset(offsetKey, calibratedOffset);

          this.sendToRenderer(IPC_CHANNELS.OFFSET_UPDATE, {
            track_id: offsetKey,
            offset_ms: savedOffset,
          });

          const secLabel = `${savedOffset > 0 ? '+' : ''}${(savedOffset / 1000).toFixed(2)}s`;
          this.setFingerprintState({
            status: 'matched',
            message: `已自動校準 MV 時間軸：${secLabel}（${match.track.artist} - ${match.track.title}）`,
            lastMatchedAt: Date.now(),
          });
          return this.fingerprintState;
        } catch (err) {
          const msg = err instanceof Error ? err.message : '音訊偏移校準失敗';
          this.setFingerprintState({ status: 'error', message: msg });
          return this.fingerprintState;
        }
      },
    );

    ipcMain.handle(IPC_CHANNELS.TRIGGER_DEMO_MODE, (_event, payload: DemoControlPayload) => {
      this.mediaSession.setDemoMode(payload.enabled, payload.trackIndex);
    });

    ipcMain.handle(IPC_CHANNELS.DEMO_SEEK, (_event, positionMs: number) => {
      this.mediaSession.demoSeek(positionMs);
    });

    ipcMain.handle(IPC_CHANNELS.DEMO_PLAY_PAUSE, () => {
      this.mediaSession.demoTogglePlayPause();
    });

    ipcMain.handle(IPC_CHANNELS.REFRESH_LYRICS, async () => {
      const snapshot = this.mediaSession.getCurrentSnapshot();
      if (snapshot.track && !this.mediaSession.isDemoEnabled()) {
        await this.fetchLyricsForSnapshot(snapshot, true);
      }
    });

    ipcMain.handle(IPC_CHANNELS.MINIMIZE_WINDOW, () => {
      this.getWindow()?.minimize();
    });

    ipcMain.handle(IPC_CHANNELS.TOGGLE_FULLSCREEN, (): boolean => {
      return this.toggleWindowFullScreen();
    });

    ipcMain.handle(IPC_CHANNELS.CLOSE_WINDOW, () => {
      this.getWindow()?.close();
    });
  }

  bindWindowEvents(win: BrowserWindow): void {
    win.on('enter-full-screen', () => {
      this.manualFullScreen = true;
      this.sendToRenderer(IPC_CHANNELS.FULLSCREEN_CHANGE, true);
    });
    win.on('leave-full-screen', () => {
      this.manualFullScreen = false;
      this.sendToRenderer(IPC_CHANNELS.FULLSCREEN_CHANGE, false);
    });
  }

  private isWindowFullScreen(): boolean {
    const win = this.getWindow();
    if (!win) return false;
    return win.isFullScreen() || this.manualFullScreen;
  }

  private toggleWindowFullScreen(): boolean {
    const win = this.getWindow();
    if (!win) return false;

    const currentlyFull = this.isWindowFullScreen();
    const next = !currentlyFull;

    win.setFullScreen(next);

    // Fallback for Windows transparent frameless windows where native setFullScreen can no-op
    if (next && !win.isFullScreen()) {
      this.savedWindowBounds = win.getBounds();
      const display = screen.getDisplayMatching(this.savedWindowBounds);
      win.setResizable(true);
      win.setBounds(display.bounds);
      this.manualFullScreen = true;
    } else if (!next && this.manualFullScreen) {
      this.manualFullScreen = false;
      if (this.savedWindowBounds) {
        win.setBounds(this.savedWindowBounds);
        this.savedWindowBounds = null;
      }
    } else {
      this.manualFullScreen = win.isFullScreen();
    }

    const finalState = this.isWindowFullScreen();
    this.sendToRenderer(IPC_CHANNELS.FULLSCREEN_CHANGE, finalState);
    return finalState;
  }

  registerGlobalShortcuts(): void {
    // Allow global offset tuning even while unfocused in overlay mode
    try {
      globalShortcut.register('CommandOrControl+Shift+[', () => {
        this.nudgeCurrentTrackOffset(-100);
      });
      globalShortcut.register('CommandOrControl+Shift+]', () => {
        this.nudgeCurrentTrackOffset(100);
      });
    } catch (err) {
      console.warn('[MainIpcController] Failed to register global shortcuts:', err);
    }
  }

  unregisterGlobalShortcuts(): void {
    globalShortcut.unregisterAll();
  }

  applyOverlayMode(enabled: boolean): void {
    this.overlayMode = enabled;
    this.store.updateSettings({ overlayMode: enabled });

    const win = this.getWindow();
    if (!win) return;

    win.setAlwaysOnTop(enabled, 'screen-saver');
    if (enabled) {
      win.setBackgroundColor('#00000000');
      win.setHasShadow(false);
    } else {
      win.setBackgroundColor('#09090b');
      win.setHasShadow(true);
    }
  }

  private nudgeCurrentTrackOffset(deltaMs: number): void {
    const track = this.mediaSession.getCurrentSnapshot().track;
    if (!track) return;
    const offsetKey = buildOffsetKey(track);
    const updated = this.store.adjustOffset(offsetKey, deltaMs);
    this.sendToRenderer(IPC_CHANNELS.OFFSET_UPDATE, {
      track_id: offsetKey,
      offset_ms: updated,
    });
    this.sendToRenderer(IPC_CHANNELS.SHORTCUT_OFFSET_DELTA, deltaMs);
  }

  private handleMediaSnapshot(snapshot: MediaSessionSnapshot): void {
    this.sendToRenderer(IPC_CHANNELS.MEDIA_UPDATE, snapshot);

    const nextTrackKey = snapshot.track ? buildOffsetKey(snapshot.track) : null;
    if (nextTrackKey === this.activeTrackId) {
      return;
    }

    this.activeTrackId = nextTrackKey;

    if (!snapshot.track || !nextTrackKey) {
      this.activeTimeline = null;
      this.sendToRenderer(IPC_CHANNELS.LYRICS_UPDATE, createAmbientTimeline('', 'none'));
      return;
    }

    const offsetMs = this.store.getOffset(nextTrackKey);
    this.sendToRenderer(IPC_CHANNELS.OFFSET_UPDATE, {
      track_id: nextTrackKey,
      offset_ms: offsetMs,
    });

    if (this.mediaSession.isDemoEnabled()) {
      const demoTimeline = this.mediaSession.getDemoTimeline();
      if (demoTimeline) {
        this.activeTimeline = demoTimeline;
        this.sendToRenderer(IPC_CHANNELS.LYRICS_UPDATE, demoTimeline);
      }
      return;
    }

    void this.fetchLyricsForSnapshot(snapshot, false);
  }

  private async fetchLyricsForSnapshot(
    snapshot: MediaSessionSnapshot,
    bypassCache: boolean,
  ): Promise<void> {
    if (!snapshot.track) return;
    const track = snapshot.track;
    const version = ++this.fetchVersion;

    // 1. Fetch lyrics first so we know LRCLIB's studio reference duration
    const timeline = await this.fetcher.fetchForTrack(track, { bypassCache });

    // Ignore stale results if user already skipped to another song
    if (version !== this.fetchVersion) return;

    // Push lyrics immediately so there is zero delay waiting for SponsorBlock
    this.activeTimeline = timeline;
    this.sendToRenderer(IPC_CHANNELS.LYRICS_UPDATE, timeline);

    // 2. Only query SponsorBlock if the video duration diverges from studio (or duration is unknown)
    const nonMusicSegments = await lookupSponsorBlockForTrack(
      track,
      timeline.reference_duration_ms,
    ).catch(() => []);

    if (version !== this.fetchVersion) return;

    const enrichedTimeline: LyricsTimeline =
      nonMusicSegments.length > 0
        ? {
            ...timeline,
            non_music_segments: nonMusicSegments,
            source: `${timeline.source} + sponsorblock`,
          }
        : timeline;

    if (nonMusicSegments.length > 0) {
      this.activeTimeline = enrichedTimeline;
      this.sendToRenderer(IPC_CHANNELS.LYRICS_UPDATE, enrichedTimeline);
    }

    // Auto-calibrate MV offset via Audio Fingerprinting when:
    // 1. SponsorBlock had no non-music segments for this video
    // 2. Track has no saved offset yet and looks like an MV (title tag or >6s duration mismatch)
    // 3. Auto-calibration is enabled and a fingerprint provider (AudD/ACRCloud) is configured
    const settings = this.store.getSettings();
    const offsetKey = buildOffsetKey(track);
    const hasSavedOffset = this.store.getOffset(offsetKey) !== 0;
    const hasBothDurations =
      Boolean(enrichedTimeline.reference_duration_ms) && track.duration_ms > 0;
    const durationDiffMs = hasBothDurations
      ? Math.abs(track.duration_ms - (enrichedTimeline.reference_duration_ms ?? 0))
      : 0;
    // When both MV and studio durations are known, only auto-calibrate if they diverge by >4s;
    // otherwise fall back to checking MV keywords in the raw title.
    const needsMvCalibration = hasBothDurations
      ? durationDiffMs > 4000
      : isLikelyMusicVideo(track.raw_title);

    if (
      settings.fingerprint.autoFallback &&
      this.fingerprintService.isConfigured() &&
      nonMusicSegments.length === 0 &&
      !hasSavedOffset &&
      needsMvCalibration &&
      snapshot.is_playing &&
      !this.autoCalibratedTracks.has(offsetKey)
    ) {
      this.autoCalibratedTracks.add(offsetKey);
      this.sendToRenderer(IPC_CHANNELS.REQUEST_AUTO_CALIBRATE, {
        track_id: track.track_id,
        reason:
          durationDiffMs > 4000
            ? `偵測到 MV 曲長差異 (${Math.round(durationDiffMs / 1000)}s)，自動啟動音訊指紋校準…`
            : '偵測到 MV 曲目，自動啟動音訊指紋校準…',
      });
    }
  }

  private setFingerprintState(state: FingerprintState): void {
    this.fingerprintState = state;
    this.sendToRenderer(IPC_CHANNELS.FINGERPRINT_STATUS, state);
  }

  private sendToRenderer(channel: string, payload: unknown): void {
    const win = this.getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

import { EventEmitter } from 'node:events';
import {
  buildTrackId,
  DEFAULT_PALETTE,
  type LyricsTimeline,
  type MediaSessionSnapshot,
  type TrackInfo,
} from '../../shared/types';
import { createDemoTracks, type DemoTrackBundle } from './demoTracks';
import { MacMediaRemoteListener } from './macMediaRemote';
import { cleanTrackMetadata } from './titleCleaner';
import { WindowsSmtcListener, type RawOsMediaEvent } from './windowsSmtc';

export class MediaSessionManager extends EventEmitter {
  private readonly windowsListener = new WindowsSmtcListener();
  private readonly macListener = new MacMediaRemoteListener();
  private readonly demoTracks: DemoTrackBundle[] = createDemoTracks();

  private demoEnabled = false;
  private demoTrackIndex = 0;
  private demoPositionMs = 0;
  private demoPlaying = true;
  private demoLastTickMs = Date.now();
  private demoTimer: NodeJS.Timeout | null = null;

  private osSnapshot: MediaSessionSnapshot = {
    track: null,
    position_ms: 0,
    is_playing: false,
    updated_at_ms: Date.now(),
    playback_rate: 1,
  };

  private fingerprintOverride: MediaSessionSnapshot | null = null;

  start(): void {
    if (process.platform === 'win32') {
      this.windowsListener.on('update', (event: RawOsMediaEvent) => {
        this.handleOsUpdate(event, 'smtc');
      });
      this.windowsListener.on('empty', () => this.handleOsEmpty());
      this.windowsListener.start();
    } else if (process.platform === 'darwin') {
      this.macListener.on('update', (event: RawOsMediaEvent) => {
        this.handleOsUpdate(event, 'mediaremote');
      });
      this.macListener.on('empty', () => this.handleOsEmpty());
      this.macListener.start();
    }
  }

  stop(): void {
    this.windowsListener.stop();
    this.macListener.stop();
    this.stopDemoTicker();
  }

  isDemoEnabled(): boolean {
    return this.demoEnabled;
  }

  getDemoTimeline(): LyricsTimeline | null {
    if (!this.demoEnabled) return null;
    return this.demoTracks[this.demoTrackIndex]?.timeline ?? null;
  }

  getCurrentSnapshot(): MediaSessionSnapshot {
    if (this.demoEnabled) {
      const bundle = this.demoTracks[this.demoTrackIndex];
      const now = Date.now();
      const pos = this.demoPlaying
        ? (this.demoPositionMs + (now - this.demoLastTickMs)) % bundle.track.duration_ms
        : this.demoPositionMs;
      return {
        track: bundle.track,
        position_ms: Math.max(0, Math.round(pos)),
        is_playing: this.demoPlaying,
        updated_at_ms: now,
        playback_rate: 1,
      };
    }

    if (this.fingerprintOverride) {
      return this.fingerprintOverride;
    }

    return this.osSnapshot;
  }

  setDemoMode(enabled: boolean, trackIndex?: number): void {
    this.demoEnabled = enabled;
    if (typeof trackIndex === 'number' && this.demoTracks[trackIndex]) {
      this.demoTrackIndex = trackIndex;
      this.demoPositionMs = 0;
    }
    this.demoLastTickMs = Date.now();

    if (enabled) {
      this.demoPlaying = true;
      this.startDemoTicker();
      this.emit('snapshot', this.getCurrentSnapshot());
    } else {
      this.stopDemoTicker();
      this.emit('snapshot', this.getCurrentSnapshot());
    }
  }

  demoSeek(positionMs: number): void {
    if (!this.demoEnabled) return;
    const bundle = this.demoTracks[this.demoTrackIndex];
    this.demoPositionMs = Math.max(0, Math.min(bundle.track.duration_ms, positionMs));
    this.demoLastTickMs = Date.now();
    this.emit('snapshot', this.getCurrentSnapshot());
  }

  demoTogglePlayPause(): void {
    if (!this.demoEnabled) return;
    const snapshot = this.getCurrentSnapshot();
    this.demoPositionMs = snapshot.position_ms;
    this.demoPlaying = !this.demoPlaying;
    this.demoLastTickMs = Date.now();
    this.emit('snapshot', this.getCurrentSnapshot());
  }

  applyFingerprintMatch(track: TrackInfo, positionMs: number): void {
    this.demoEnabled = false;
    this.stopDemoTicker();
    this.fingerprintOverride = {
      track,
      position_ms: Math.max(0, positionMs),
      is_playing: true,
      updated_at_ms: Date.now(),
      playback_rate: 1,
    };
    this.emit('snapshot', this.fingerprintOverride);
  }

  private startDemoTicker(): void {
    this.stopDemoTicker();
    this.demoTimer = setInterval(() => {
      if (!this.demoEnabled) return;
      const bundle = this.demoTracks[this.demoTrackIndex];
      const now = Date.now();
      if (this.demoPlaying) {
        this.demoPositionMs =
          (this.demoPositionMs + (now - this.demoLastTickMs)) % bundle.track.duration_ms;
      }
      this.demoLastTickMs = now;
      this.emit('snapshot', this.getCurrentSnapshot());
    }, 1000);
  }

  private stopDemoTicker(): void {
    if (this.demoTimer) {
      clearInterval(this.demoTimer);
      this.demoTimer = null;
    }
  }

  private handleOsUpdate(event: RawOsMediaEvent, source: 'smtc' | 'mediaremote'): void {
    const cleaned = cleanTrackMetadata(event.title, event.artist);
    const trackId = buildTrackId(cleaned.artist, cleaned.title);

    const track: TrackInfo = {
      track_id: trackId,
      title: cleaned.title,
      raw_title: cleaned.raw_title,
      artist: cleaned.artist,
      album: event.album,
      cover_url: event.cover_url,
      duration_ms: event.duration_ms,
      source,
      app_name: event.app_name,
      palette: DEFAULT_PALETTE,
    };

    // If OS starts reporting a new track, clear any previous fingerprint override
    if (
      this.fingerprintOverride &&
      this.osSnapshot.track?.track_id !== track.track_id
    ) {
      this.fingerprintOverride = null;
    }

    this.osSnapshot = {
      track,
      position_ms: event.position_ms,
      is_playing: event.is_playing,
      updated_at_ms: event.updated_at_ms,
      playback_rate: 1,
    };

    if (!this.demoEnabled && !this.fingerprintOverride) {
      this.emit('snapshot', this.osSnapshot);
    }
  }

  private handleOsEmpty(): void {
    const hadTrack = this.osSnapshot.track !== null;
    this.osSnapshot = {
      track: null,
      position_ms: 0,
      is_playing: false,
      updated_at_ms: Date.now(),
      playback_rate: 1,
    };

    if (hadTrack && !this.demoEnabled && !this.fingerprintOverride) {
      this.emit('snapshot', this.osSnapshot);
    }
  }
}

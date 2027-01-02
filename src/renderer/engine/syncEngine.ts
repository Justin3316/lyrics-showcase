import { mapPlaybackTimeThroughSegments } from '../../pipeline/sponsorblock';
import {
  ZERO_AUDIO_METRICS,
  type AudioReactiveMetrics,
  type DisplayMode,
  type LyricLine,
  type LyricsFrame,
  type LyricsTimeline,
  type MediaSessionSnapshot,
  type TrackInfo,
} from '../../shared/types';

const SEEK_DRIFT_THRESHOLD_MS = 450;

/**
 * High-frequency monotonic clock interpolator (driven by requestAnimationFrame at 60fps).
 * Smoothly projects current_time_ms between coarse OS Media Session timestamps
 * and recalibrates immediately on track changes, pauses, or seeks.
 */
export class LocalClockInterpolator {
  private trackId: string | null = null;
  private anchorPositionMs = 0;
  private anchorPerfMs = 0;
  private isPlaying = false;
  private playbackRate = 1;
  private durationMs = 0;

  syncFromSnapshot(snapshot: MediaSessionSnapshot, nowPerfMs: number): void {
    const nextTrackId = snapshot.track?.track_id ?? null;
    const nextDuration = snapshot.track?.duration_ms ?? 0;

    // Compensate for IPC transfer delay since OS snapshot timestamp
    const transitLagMs = snapshot.is_playing
      ? Math.max(0, Math.min(2000, Date.now() - snapshot.updated_at_ms))
      : 0;
    const reportedPos = Math.max(0, snapshot.position_ms + transitLagMs);

    const predictedPos = this.getPositionMs(nowPerfMs);
    const trackChanged = nextTrackId !== this.trackId;
    const playStateChanged = snapshot.is_playing !== this.isPlaying;
    const drift = Math.abs(reportedPos - predictedPos);
    const seekDetected = drift > SEEK_DRIFT_THRESHOLD_MS;

    if (trackChanged || playStateChanged || seekDetected || !snapshot.is_playing) {
      this.trackId = nextTrackId;
      this.anchorPositionMs = reportedPos;
      this.anchorPerfMs = nowPerfMs;
      this.isPlaying = snapshot.is_playing;
      this.playbackRate = snapshot.playback_rate || 1;
      this.durationMs = nextDuration;
    } else {
      // Gentle micro-drift correction (20% blend) to prevent visual jitter
      this.anchorPositionMs = predictedPos + (reportedPos - predictedPos) * 0.2;
      this.anchorPerfMs = nowPerfMs;
      this.durationMs = nextDuration;
    }
  }

  getPositionMs(nowPerfMs: number): number {
    if (!this.isPlaying) {
      return Math.max(0, Math.round(this.anchorPositionMs));
    }
    const elapsed = Math.max(0, nowPerfMs - this.anchorPerfMs) * this.playbackRate;
    const projected = this.anchorPositionMs + elapsed;
    if (this.durationMs > 0) {
      return Math.min(this.durationMs, Math.max(0, Math.round(projected)));
    }
    return Math.max(0, Math.round(projected));
  }

  reset(): void {
    this.trackId = null;
    this.anchorPositionMs = 0;
    this.anchorPerfMs = 0;
    this.isPlaying = false;
    this.durationMs = 0;
  }
}

/**
 * Binary search for the active lyric line at effectiveTimeMs.
 * Returns -1 if effectiveTimeMs is before the first line.
 */
export function findActiveLineIndex(lines: LyricLine[], effectiveTimeMs: number): number {
  if (lines.length === 0) return -1;
  if (effectiveTimeMs < lines[0].start_ms) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let result = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].start_ms <= effectiveTimeMs) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return result;
}

/**
 * Computes the single unified LyricsFrame consumed by all decoupled themes.
 */
export function computeLyricsFrame(params: {
  track: TrackInfo | null;
  timeline: LyricsTimeline | null;
  currentTimeMs: number;
  offsetMs: number;
  isPlaying: boolean;
  overlayMode: boolean;
  contextWindow?: number;
  audioMetrics?: AudioReactiveMetrics;
}): LyricsFrame {
  const {
    track,
    timeline,
    currentTimeMs,
    offsetMs,
    isPlaying,
    overlayMode,
    contextWindow = 4,
    audioMetrics = ZERO_AUDIO_METRICS,
  } = params;

  const mode: DisplayMode = timeline?.mode ?? 'ambient';
  const lines = timeline?.lines ?? [];
  const plainText = timeline?.plain_text ?? '';
  const lyricsSource = timeline?.source ?? 'none';

  if (mode !== 'synced' || lines.length === 0) {
    return {
      track,
      current_time_ms: currentTimeMs,
      offset_ms: offsetMs,
      is_playing: isPlaying,
      active_line_index: -1,
      line_progress: 0,
      lines,
      previous_lines: [],
      current_line: null,
      upcoming_lines: lines.slice(0, contextWindow),
      plain_text: plainText,
      mode,
      overlay_mode: overlayMode,
      in_non_music_segment: false,
      lyrics_source: lyricsSource,
      bass: audioMetrics.bass,
      energy: audioMetrics.energy,
      isHighEnergy: audioMetrics.isHighEnergy,
      beatPulse: audioMetrics.beatPulse,
      melodyPitch: audioMetrics.melodyPitch,
      brightness: audioMetrics.brightness,
      vocalEnergy: audioMetrics.vocalEnergy,
    };
  }

  const { mappedTimeMs, inNonMusicSegment } = mapPlaybackTimeThroughSegments(
    currentTimeMs,
    timeline?.non_music_segments,
  );
  const effectiveTimeMs = Math.max(0, mappedTimeMs + offsetMs);
  const activeIndex = findActiveLineIndex(lines, effectiveTimeMs);
  const currentLine = activeIndex >= 0 ? lines[activeIndex] : null;

  let lineProgress = 0;
  if (currentLine) {
    const span = Math.max(100, currentLine.end_ms - currentLine.start_ms);
    lineProgress = Math.max(0, Math.min(1, (effectiveTimeMs - currentLine.start_ms) / span));
  }

  const previousLines =
    activeIndex > 0
      ? lines.slice(Math.max(0, activeIndex - contextWindow), activeIndex)
      : [];
  const upcomingLines =
    activeIndex >= 0
      ? lines.slice(activeIndex + 1, activeIndex + 1 + contextWindow)
      : lines.slice(0, contextWindow);

  return {
    track,
    current_time_ms: currentTimeMs,
    offset_ms: offsetMs,
    is_playing: isPlaying,
    active_line_index: activeIndex,
    line_progress: lineProgress,
    lines,
    previous_lines: previousLines,
    current_line: currentLine,
    upcoming_lines: upcomingLines,
    plain_text: plainText,
    mode,
    overlay_mode: overlayMode,
    in_non_music_segment: inNonMusicSegment,
    lyrics_source: lyricsSource,
    bass: audioMetrics.bass,
    energy: audioMetrics.energy,
    isHighEnergy: audioMetrics.isHighEnergy,
    beatPulse: audioMetrics.beatPulse,
    melodyPitch: audioMetrics.melodyPitch,
    brightness: audioMetrics.brightness,
    vocalEnergy: audioMetrics.vocalEnergy,
  };
}

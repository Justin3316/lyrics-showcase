import { describe, expect, it } from 'vitest';
import { parseLrc } from '../src/pipeline/parser';
import {
  mapPlaybackTimeThroughSegments,
  normalizeNonMusicSegments,
} from '../src/pipeline/sponsorblock';
import {
  computeLyricsFrame,
  findActiveLineIndex,
  LocalClockInterpolator,
} from '../src/renderer/engine/syncEngine';
import { DEFAULT_PALETTE, type MediaSessionSnapshot, type TrackInfo } from '../src/shared/types';

const SAMPLE_TRACK: TrackInfo = {
  track_id: 'demo::sample',
  title: 'Sample',
  raw_title: 'Sample',
  artist: 'Demo',
  album: 'Test',
  cover_url: null,
  duration_ms: 30_000,
  source: 'demo',
  palette: DEFAULT_PALETTE,
};

describe('60fps Local Sync Engine', () => {
  it('interpolates smoothly between coarse OS updates and recalibrates on seek', () => {
    const clock = new LocalClockInterpolator();
    const nowEpoch = Date.now();
    const snap1: MediaSessionSnapshot = {
      track: SAMPLE_TRACK,
      position_ms: 10_000,
      is_playing: true,
      updated_at_ms: nowEpoch,
      playback_rate: 1,
    };

    clock.syncFromSnapshot(snap1, 1000);
    // 500ms later at 60fps -> ~10,500ms
    expect(clock.getPositionMs(1500)).toBeGreaterThanOrEqual(10_480);
    expect(clock.getPositionMs(1500)).toBeLessThanOrEqual(10_550);

    // Simulate user seeking backward to 3,000ms
    const seekSnap: MediaSessionSnapshot = {
      ...snap1,
      position_ms: 3_000,
      updated_at_ms: Date.now(),
    };
    clock.syncFromSnapshot(seekSnap, 1600);
    expect(clock.getPositionMs(1600)).toBeGreaterThanOrEqual(2990);
    expect(clock.getPositionMs(1600)).toBeLessThanOrEqual(3100);

    // Pause freezes interpolation
    clock.syncFromSnapshot({ ...seekSnap, is_playing: false, position_ms: 4_200 }, 2000);
    expect(clock.getPositionMs(5000)).toBe(4200);
  });

  it('computes active_line_index, line_progress, and applies offset_ms', () => {
    const timeline = parseLrc(
      `
[00:02.00]Line one
[00:06.00]Line two
[00:10.00]Line three
`,
      SAMPLE_TRACK.track_id,
      'test',
      30_000,
    );

    expect(findActiveLineIndex(timeline.lines, 1000)).toBe(-1);
    expect(findActiveLineIndex(timeline.lines, 4000)).toBe(0);
    expect(findActiveLineIndex(timeline.lines, 8000)).toBe(1);

    const frame = computeLyricsFrame({
      track: SAMPLE_TRACK,
      timeline,
      currentTimeMs: 4000,
      offsetMs: 0,
      isPlaying: true,
      overlayMode: false,
    });
    expect(frame.active_line_index).toBe(0);
    expect(frame.current_line?.text).toBe('Line one');
    expect(frame.line_progress).toBeCloseTo(0.5, 2);
    expect(frame.upcoming_lines[0]?.text).toBe('Line two');

    // Applying +2000ms offset advances directly to Line two
    const shifted = computeLyricsFrame({
      track: SAMPLE_TRACK,
      timeline,
      currentTimeMs: 4000,
      offsetMs: 2000,
      isPlaying: true,
      overlayMode: true,
    });
    expect(shifted.active_line_index).toBe(1);
    expect(shifted.current_line?.text).toBe('Line two');
    expect(shifted.overlay_mode).toBe(true);
  });

  it('subtracts SponsorBlock music_offtopic intro and mid-MV dialogue intervals automatically', () => {
    const segments = normalizeNonMusicSegments([
      { start_ms: 0, end_ms: 20_000, category: 'music_offtopic' }, // 20s cinematic intro
      { start_ms: 28_000, end_ms: 38_000, category: 'music_offtopic' }, // 10s mid-MV dialogue
    ]);

    // Inside intro: holds cleanly at 0ms
    expect(mapPlaybackTimeThroughSegments(12_000, segments)).toEqual({
      mappedTimeMs: 0,
      inNonMusicSegment: true,
    });

    // At MV 24s (4s after 20s intro): mapped studio time is 4s
    expect(mapPlaybackTimeThroughSegments(24_000, segments)).toEqual({
      mappedTimeMs: 4_000,
      inNonMusicSegment: false,
    });

    // Inside mid-MV dialogue (33s): holds cleanly at 8s
    expect(mapPlaybackTimeThroughSegments(33_000, segments)).toEqual({
      mappedTimeMs: 8_000,
      inNonMusicSegment: true,
    });

    // At MV 42s (after both 20s intro + 10s dialogue = 30s skipped): mapped studio time is 12s
    expect(mapPlaybackTimeThroughSegments(42_000, segments)).toEqual({
      mappedTimeMs: 12_000,
      inNonMusicSegment: false,
    });

    const timeline = {
      ...parseLrc(
        `
[00:02.00]Verse 1
[00:10.00]Chorus after dialogue
`,
        SAMPLE_TRACK.track_id,
        'lrclib + sponsorblock',
        60_000,
      ),
      non_music_segments: segments,
    };

    const frameAfterDialogue = computeLyricsFrame({
      track: SAMPLE_TRACK,
      timeline,
      currentTimeMs: 42_000,
      offsetMs: 0,
      isPlaying: true,
      overlayMode: false,
    });
    expect(frameAfterDialogue.current_line?.text).toBe('Chorus after dialogue');
    expect(frameAfterDialogue.in_non_music_segment).toBe(false);
  });

  it('defaults audio reactive fields to zero/false and forwards custom audioMetrics', () => {
    const defaultFrame = computeLyricsFrame({
      track: SAMPLE_TRACK,
      timeline: null,
      currentTimeMs: 1000,
      offsetMs: 0,
      isPlaying: false,
      overlayMode: false,
    });
    expect(defaultFrame.bass).toBe(0);
    expect(defaultFrame.energy).toBe(0);
    expect(defaultFrame.isHighEnergy).toBe(false);
    expect(defaultFrame.beatPulse).toBe(0);
    expect(defaultFrame.melodyPitch).toBe(0);
    expect(defaultFrame.brightness).toBe(0);
    expect(defaultFrame.vocalEnergy).toBe(0);

    const reactiveFrame = computeLyricsFrame({
      track: SAMPLE_TRACK,
      timeline: null,
      currentTimeMs: 1000,
      offsetMs: 0,
      isPlaying: true,
      overlayMode: false,
      audioMetrics: {
        bass: 0.72,
        energy: 0.84,
        isHighEnergy: true,
        beatPulse: 0.91,
        melodyPitch: 0.63,
        brightness: 0.78,
        vocalEnergy: 0.69,
      },
    });
    expect(reactiveFrame.bass).toBe(0.72);
    expect(reactiveFrame.energy).toBe(0.84);
    expect(reactiveFrame.isHighEnergy).toBe(true);
    expect(reactiveFrame.beatPulse).toBe(0.91);
    expect(reactiveFrame.melodyPitch).toBe(0.63);
    expect(reactiveFrame.brightness).toBe(0.78);
    expect(reactiveFrame.vocalEnergy).toBe(0.69);
  });
});

import { describe, expect, it } from 'vitest';
import { parseLrc } from '../src/pipeline/parser';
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
});

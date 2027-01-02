import { describe, expect, it } from 'vitest';
import {
  convertTimelineToTraditional,
  toTraditionalHkPreservingTw,
} from '../src/renderer/engine/traditionalConverter';
import type { LyricsTimeline } from '../src/shared/types';

describe('traditionalConverter (HK Traditional, preserving TW Traditional)', () => {
  it('disambiguates context-dependent Simplified characters using OpenCC phrases', () => {
    expect(toTraditionalHkPreservingTw('小丑')).toBe('小丑');
    expect(toTraditionalHkPreservingTw('很丑')).toBe('很醜');
    expect(toTraditionalHkPreservingTw('小丑很丑')).toBe('小丑很醜');
    expect(toTraditionalHkPreservingTw('头发已经出发')).toBe('頭髮已經出發');
    expect(toTraditionalHkPreservingTw('皇后在后面')).toBe('皇后在後面');
    expect(toTraditionalHkPreservingTw('干杯 干什么')).toBe('乾杯 幹什麼');
  });

  it('converts Simplified to HK Traditional while preserving existing TW/HK Traditional characters', () => {
    expect(toTraditionalHkPreservingTw('里面的台湾故事')).toBe('裏面的台灣故事');
    expect(toTraditionalHkPreservingTw('裡面的臺灣故事')).toBe('裡面的臺灣故事');
    expect(toTraditionalHkPreservingTw('為甚麼 為什麼 穿著白線的裙')).toBe(
      '為甚麼 為什麼 穿著白線的裙',
    );
  });

  it('converts ELRC word-level timelines with full phrase context without mutating input', () => {
    const original: LyricsTimeline = {
      track_id: 'test::clown',
      mode: 'synced',
      source: 'lrclib',
      fetched_at: 1000,
      plain_text: '小丑很丑\n里面的台湾故事',
      lines: [
        {
          index: 0,
          text: '小丑很丑',
          start_ms: 1000,
          end_ms: 4000,
          words: [
            { text: '小', start_ms: 1000, end_ms: 1500 },
            { text: '丑', start_ms: 1500, end_ms: 2000 },
            { text: '很', start_ms: 2000, end_ms: 2500 },
            { text: '丑', start_ms: 2500, end_ms: 4000 },
          ],
        },
        {
          index: 1,
          text: '裡面的臺灣故事',
          start_ms: 4000,
          end_ms: 7000,
        },
      ],
    };

    const converted = convertTimelineToTraditional(original);
    expect(converted).not.toBeNull();
    expect(converted!.lines[0].text).toBe('小丑很醜');
    expect(converted!.lines[0].words?.map((w) => w.text)).toEqual(['小', '丑', '很', '醜']);
    expect(converted!.lines[0].words?.map((w) => [w.start_ms, w.end_ms])).toEqual([
      [1000, 1500],
      [1500, 2000],
      [2000, 2500],
      [2500, 4000],
    ]);
    expect(converted!.lines[1].text).toBe('裡面的臺灣故事');
    expect(converted!.plain_text).toBe('小丑很醜\n裏面的台灣故事');

    // Original timeline remains unmutated
    expect(original.lines[0].text).toBe('小丑很丑');
    expect(original.lines[0].words?.map((w) => w.text)).toEqual(['小', '丑', '很', '丑']);
  });

  it('passes through pure English and empty strings untouched', () => {
    expect(toTraditionalHkPreservingTw('')).toBe('');
    expect(toTraditionalHkPreservingTw('Midnight Overdrive')).toBe('Midnight Overdrive');
    expect(convertTimelineToTraditional(null)).toBeNull();
  });
});

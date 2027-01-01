import type { LyricLine, LyricWord, LyricsTimeline } from '../shared/types';

const LINE_TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const WORD_TIMESTAMP_REGEX = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;
const OFFSET_TAG_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const META_TAG_REGEX = /^\[(ti|ar|al|au|by|length|re|ve):.*\]$/i;

const DEFAULT_LAST_LINE_DURATION_MS = 5000;

function toMilliseconds(minutes: string, seconds: string, fraction?: string): number {
  const min = parseInt(minutes, 10);
  const sec = parseInt(seconds, 10);
  let ms = 0;
  if (fraction) {
    if (fraction.length === 1) {
      ms = parseInt(fraction, 10) * 100;
    } else if (fraction.length === 2) {
      ms = parseInt(fraction, 10) * 10;
    } else {
      ms = parseInt(fraction.slice(0, 3), 10);
    }
  }
  return min * 60_000 + sec * 1_000 + ms;
}

/**
 * Parses Enhanced LRC (ELRC) inline word timestamps such as:
 *   <00:12.10>Hello <00:12.50>world <00:13.00>
 */
function parseEnhancedWords(rawText: string, lineStartMs: number, offsetMs: number): {
  cleanText: string;
  words?: LyricWord[];
} {
  WORD_TIMESTAMP_REGEX.lastIndex = 0;
  const matches = Array.from(rawText.matchAll(WORD_TIMESTAMP_REGEX));
  if (matches.length === 0) {
    return { cleanText: rawText.trim() };
  }

  const words: LyricWord[] = [];
  let cursor = 0;
  let currentStart = lineStartMs;

  // Text before the first inline tag belongs to lineStartMs
  const leading = rawText.slice(0, matches[0].index ?? 0);
  if (leading.trim().length > 0) {
    const firstTagTime = Math.max(
      0,
      toMilliseconds(matches[0][1], matches[0][2], matches[0][3]) - offsetMs,
    );
    words.push({
      text: leading,
      start_ms: currentStart,
      end_ms: Math.max(currentStart + 50, firstTagTime),
    });
  }

  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const matchIndex = match.index ?? 0;
    const tagEnd = matchIndex + match[0].length;
    const tagTime = Math.max(0, toMilliseconds(match[1], match[2], match[3]) - offsetMs);

    const nextMatch = matches[i + 1];
    const segmentEnd = nextMatch ? (nextMatch.index ?? rawText.length) : rawText.length;
    const segment = rawText.slice(tagEnd, segmentEnd);
    cursor = segmentEnd;

    if (segment.length > 0) {
      const nextTime = nextMatch
        ? Math.max(0, toMilliseconds(nextMatch[1], nextMatch[2], nextMatch[3]) - offsetMs)
        : tagTime + 450;
      words.push({
        text: segment,
        start_ms: tagTime,
        end_ms: Math.max(tagTime + 50, nextTime),
      });
    }
    currentStart = tagTime;
  }

  if (cursor < rawText.length) {
    const tail = rawText.slice(cursor);
    if (tail.trim().length > 0) {
      words.push({
        text: tail,
        start_ms: currentStart,
        end_ms: currentStart + 450,
      });
    }
  }

  const cleanText = rawText.replace(WORD_TIMESTAMP_REGEX, '').replace(/\s+/g, ' ').trim();
  return {
    cleanText,
    words: words.length > 0 ? words : undefined,
  };
}

/**
 * Normalizes LRC / ELRC text into a unified LyricsTimeline.
 * If no synced timestamps are found, gracefully falls back to plain or ambient mode.
 */
export function parseLrc(
  rawLrc: string,
  trackId: string,
  source: string,
  trackDurationMs?: number,
): LyricsTimeline {
  const fetchedAt = Date.now();
  if (!rawLrc || !rawLrc.trim()) {
    return createAmbientTimeline(trackId, source);
  }

  const rawLines = rawLrc.replace(/\r\n/g, '\n').split('\n');
  let headerOffsetMs = 0;

  for (const line of rawLines) {
    const offsetMatch = line.trim().match(OFFSET_TAG_REGEX);
    if (offsetMatch) {
      headerOffsetMs = parseInt(offsetMatch[1], 10);
      break;
    }
  }

  interface PendingLine {
    start_ms: number;
    text: string;
    words?: LyricWord[];
  }

  const entries: PendingLine[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (OFFSET_TAG_REGEX.test(trimmed) || META_TAG_REGEX.test(trimmed)) continue;

    LINE_TIMESTAMP_REGEX.lastIndex = 0;
    const timestamps = Array.from(trimmed.matchAll(LINE_TIMESTAMP_REGEX));
    if (timestamps.length === 0) continue;

    const textPart = trimmed.replace(LINE_TIMESTAMP_REGEX, '').trim();
    // Keep instrumental/blank break markers only if we already have lyrics, otherwise skip pure empties at 00:00
    for (const ts of timestamps) {
      const startMs = Math.max(
        0,
        toMilliseconds(ts[1], ts[2], ts[3]) - headerOffsetMs,
      );
      const { cleanText, words } = parseEnhancedWords(textPart, startMs, headerOffsetMs);
      entries.push({
        start_ms: startMs,
        text: cleanText,
        words,
      });
    }
  }

  if (entries.length === 0) {
    return createPlainTimeline(rawLrc, trackId, source);
  }

  // Sort chronologically
  entries.sort((a, b) => a.start_ms - b.start_ms);

  // Build final lines with accurate end_ms
  const lines: LyricLine[] = entries.map((entry, idx) => {
    const next = entries[idx + 1];
    let endMs: number;
    if (next) {
      endMs = Math.max(entry.start_ms + 100, next.start_ms);
    } else if (trackDurationMs && trackDurationMs > entry.start_ms) {
      endMs = Math.min(trackDurationMs, entry.start_ms + 8000);
    } else {
      endMs = entry.start_ms + DEFAULT_LAST_LINE_DURATION_MS;
    }

    // Clamp final ELRC word end_ms to line end_ms
    let words = entry.words;
    if (words && words.length > 0) {
      words = words.map((w, wIdx) => ({
        ...w,
        end_ms: wIdx === words!.length - 1 ? Math.max(w.start_ms + 50, endMs) : w.end_ms,
      }));
    }

    return {
      index: idx,
      text: entry.text,
      start_ms: entry.start_ms,
      end_ms: endMs,
      words,
    };
  });

  return {
    track_id: trackId,
    mode: 'synced',
    source,
    lines,
    plain_text: lines.map((l) => l.text).filter(Boolean).join('\n'),
    header_offset_ms: headerOffsetMs,
    fetched_at: fetchedAt,
  };
}

export function createPlainTimeline(
  plainText: string,
  trackId: string,
  source: string,
): LyricsTimeline {
  const cleaned = plainText.replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    return createAmbientTimeline(trackId, source);
  }

  const lines: LyricLine[] = cleaned.split('\n').map((line, idx) => ({
    index: idx,
    text: line.trim(),
    start_ms: 0,
    end_ms: 0,
  }));

  return {
    track_id: trackId,
    mode: 'plain',
    source,
    lines,
    plain_text: cleaned,
    fetched_at: Date.now(),
  };
}

export function createAmbientTimeline(trackId: string, source = 'none'): LyricsTimeline {
  return {
    track_id: trackId,
    mode: 'ambient',
    source,
    lines: [],
    plain_text: '',
    fetched_at: Date.now(),
  };
}

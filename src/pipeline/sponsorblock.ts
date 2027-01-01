import type { NonMusicSegment, TrackInfo } from '../shared/types';

const BROWSER_APP_HINTS = [
  'chrome',
  'msedge',
  'edge',
  'firefox',
  'brave',
  'opera',
  'vivaldi',
  'arc',
  'safari',
  'youtube',
];

const VIDEO_ID_REGEX = /"videoId":"([a-zA-Z0-9_-]{11})"/g;

export function isBrowserMediaApp(appName?: string): boolean {
  if (!appName) return false;
  const lower = appName.toLowerCase();
  return BROWSER_APP_HINTS.some((hint) => lower.includes(hint));
}

/**
 * Merges and sorts SponsorBlock non-music segments so timeline mapping is strictly monotonic.
 */
export function normalizeNonMusicSegments(segments: NonMusicSegment[]): NonMusicSegment[] {
  const valid = segments
    .filter((s) => Number.isFinite(s.start_ms) && Number.isFinite(s.end_ms) && s.end_ms > s.start_ms)
    .map((s) => ({
      start_ms: Math.max(0, Math.round(s.start_ms)),
      end_ms: Math.max(0, Math.round(s.end_ms)),
      category: s.category || 'music_offtopic',
    }))
    .sort((a, b) => a.start_ms - b.start_ms);

  const merged: NonMusicSegment[] = [];
  for (const seg of valid) {
    const prev = merged[merged.length - 1];
    if (prev && seg.start_ms <= prev.end_ms) {
      prev.end_ms = Math.max(prev.end_ms, seg.end_ms);
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

/**
 * Maps a raw MV playback timestamp onto the studio audio timeline by subtracting
 * SponsorBlock `music_offtopic` intervals (cinematic intros, mid-MV dialogue, outros).
 */
export function mapPlaybackTimeThroughSegments(
  rawTimeMs: number,
  segments?: NonMusicSegment[],
): { mappedTimeMs: number; inNonMusicSegment: boolean } {
  if (!segments || segments.length === 0 || rawTimeMs <= 0) {
    return { mappedTimeMs: Math.max(0, rawTimeMs), inNonMusicSegment: false };
  }

  let skippedMs = 0;
  for (const seg of segments) {
    if (rawTimeMs < seg.start_ms) {
      break;
    }
    if (rawTimeMs >= seg.start_ms && rawTimeMs < seg.end_ms) {
      return {
        mappedTimeMs: Math.max(0, seg.start_ms - skippedMs),
        inNonMusicSegment: true,
      };
    }
    skippedMs += seg.end_ms - seg.start_ms;
  }

  return {
    mappedTimeMs: Math.max(0, rawTimeMs - skippedMs),
    inNonMusicSegment: false,
  };
}

/**
 * Resolves a YouTube videoId from the raw SMTC title & artist when playing from a browser.
 */
export async function resolveYouTubeVideoId(
  rawTitle: string,
  artist: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const query = [rawTitle.trim(), artist.trim()].filter(Boolean).join(' ');
  if (!query) return null;

  try {
    const params = new URLSearchParams({ search_query: query });
    const res = await fetch(`https://www.youtube.com/results?${params.toString()}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal,
    });
    if (!res.ok) return null;

    const html = await res.text();
    VIDEO_ID_REGEX.lastIndex = 0;
    const match = VIDEO_ID_REGEX.exec(html);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

interface SponsorBlockApiSegment {
  segment?: [number, number];
  category?: string;
  videoDuration?: number;
}

/**
 * Fetches community-marked `music_offtopic` segments from SponsorBlock (free, zero API key).
 * When `expectedDurationMs` is provided, rejects segments whose `videoDuration` does not match
 * the currently playing track within ±5s (prevents applying an MV's intro skip to a Topic/audio track).
 */
export async function fetchSponsorBlockSegments(
  videoId: string,
  signal?: AbortSignal,
  expectedDurationMs?: number,
): Promise<NonMusicSegment[]> {
  if (!videoId) return [];
  try {
    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(
      videoId,
    )}&category=music_offtopic`;
    const res = await fetch(url, { signal });
    if (!res.ok) return [];

    const payload = (await res.json()) as SponsorBlockApiSegment[];
    if (!Array.isArray(payload)) return [];

    const rawSegments: NonMusicSegment[] = [];
    for (const item of payload) {
      if (
        expectedDurationMs &&
        expectedDurationMs > 0 &&
        typeof item.videoDuration === 'number' &&
        item.videoDuration > 0 &&
        Math.abs(item.videoDuration * 1000 - expectedDurationMs) > 5000
      ) {
        // Mismatched video version (e.g. 402s MV vs 334s Topic audio) — ignore completely
        return [];
      }
      if (
        Array.isArray(item.segment) &&
        item.segment.length === 2 &&
        item.segment[1] > item.segment[0]
      ) {
        rawSegments.push({
          start_ms: Math.round(item.segment[0] * 1000),
          end_ms: Math.round(item.segment[1] * 1000),
          category: item.category ?? 'music_offtopic',
        });
      }
    }
    return normalizeNonMusicSegments(rawSegments);
  } catch {
    return [];
  }
}

/**
 * End-to-end SponsorBlock lookup for a browser-played track.
 * Skips studio-length tracks and validates SponsorBlock's `videoDuration` against `track.duration_ms`.
 */
export async function lookupSponsorBlockForTrack(
  track: TrackInfo,
  referenceDurationMs?: number,
  timeoutMs = 3500,
): Promise<NonMusicSegment[]> {
  if (!isBrowserMediaApp(track.app_name)) {
    return [];
  }

  // If the playing video already matches the studio duration (±4s), it has no MV intro/outro to skip
  if (
    track.duration_ms > 0 &&
    referenceDurationMs &&
    referenceDurationMs > 0 &&
    Math.abs(track.duration_ms - referenceDurationMs) <= 4000
  ) {
    return [];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const videoId = await resolveYouTubeVideoId(
      track.raw_title || track.title,
      track.artist,
      controller.signal,
    );
    if (!videoId) return [];
    return await fetchSponsorBlockSegments(videoId, controller.signal, track.duration_ms);
  } finally {
    clearTimeout(timer);
  }
}

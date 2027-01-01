import type { LyricsTimeline, TrackInfo } from '../shared/types';
import { createAmbientTimeline, createPlainTimeline, parseLrc } from './parser';
import type { LyricsLocalStore } from './store';

export interface LyricsQuery {
  track_id: string;
  title: string;
  artist: string;
  album: string;
  duration_ms: number;
}

export interface LyricsSource {
  readonly name: string;
  fetch(query: LyricsQuery, signal: AbortSignal): Promise<LyricsTimeline | null>;
}

interface LrclibRecord {
  id: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const USER_AGENT = 'LyricsShowcase/0.1.0 (https://github.com/Justin3316/lyrics-showcase)';

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function scoreCandidate(candidate: LrclibRecord, query: LyricsQuery): number {
  let score = 0;
  const qTitle = normalizeForMatch(query.title);
  const qArtist = normalizeForMatch(query.artist);
  const cTitle = normalizeForMatch(candidate.trackName ?? '');
  const cArtist = normalizeForMatch(candidate.artistName ?? '');

  if (cTitle === qTitle) score += 50;
  else if (cTitle.includes(qTitle) || qTitle.includes(cTitle)) score += 25;

  if (qArtist && cArtist) {
    if (cArtist === qArtist) score += 40;
    else if (cArtist.includes(qArtist) || qArtist.includes(cArtist)) score += 20;
  }

  if (query.duration_ms > 0 && typeof candidate.duration === 'number') {
    const diffSec = Math.abs(candidate.duration - query.duration_ms / 1000);
    if (diffSec <= 2) score += 30;
    else if (diffSec <= 5) score += 15;
    else if (diffSec > 15) score -= 25;
  }

  if (candidate.syncedLyrics) score += 35;
  else if (candidate.plainLyrics) score += 10;

  return score;
}

function recordToTimeline(
  record: LrclibRecord,
  query: LyricsQuery,
  sourceLabel: string,
): LyricsTimeline | null {
  if (record.syncedLyrics && record.syncedLyrics.trim()) {
    return parseLrc(record.syncedLyrics, query.track_id, sourceLabel, query.duration_ms);
  }
  if (record.plainLyrics && record.plainLyrics.trim()) {
    return createPlainTimeline(record.plainLyrics, query.track_id, sourceLabel);
  }
  return null;
}

/**
 * Primary free, stable synchronized lyrics provider powered by LRCLIB.
 * Attempts exact /api/get first and falls back to fuzzy /api/search.
 */
export class LrclibSource implements LyricsSource {
  readonly name = 'lrclib';
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://lrclib.net') {
    this.baseUrl = baseUrl;
  }

  async fetch(query: LyricsQuery, signal: AbortSignal): Promise<LyricsTimeline | null> {
    if (!query.title.trim()) return null;

    // 1. Exact lookup when artist & title are available
    if (query.artist.trim()) {
      const exactParams = new URLSearchParams({
        track_name: query.title,
        artist_name: query.artist,
      });
      if (query.album.trim()) {
        exactParams.set('album_name', query.album);
      }
      if (query.duration_ms > 0) {
        exactParams.set('duration', String(Math.round(query.duration_ms / 1000)));
      }

      try {
        const res = await fetch(`${this.baseUrl}/api/get?${exactParams.toString()}`, {
          headers: { 'User-Agent': USER_AGENT },
          signal,
        });
        if (res.ok) {
          const record = (await res.json()) as LrclibRecord;
          const timeline = recordToTimeline(record, query, 'lrclib');
          if (timeline && timeline.mode === 'synced') {
            return timeline;
          }
        }
      } catch (err) {
        if (signal.aborted) return null;
        console.debug('[LrclibSource] Exact lookup failed, trying search:', err);
      }
    }

    // 2. Fuzzy search fallback (crucial for YouTube titles without exact album/duration)
    const searchParams = new URLSearchParams();
    if (query.artist.trim()) {
      searchParams.set('q', `${query.artist} ${query.title}`);
    } else {
      searchParams.set('q', query.title);
    }

    try {
      const res = await fetch(`${this.baseUrl}/api/search?${searchParams.toString()}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal,
      });
      if (!res.ok) return null;

      const candidates = (await res.json()) as LrclibRecord[];
      if (!Array.isArray(candidates) || candidates.length === 0) return null;

      const best = candidates
        .map((c) => ({ candidate: c, score: scoreCandidate(c, query) }))
        .sort((a, b) => b.score - a.score)[0];

      if (!best || best.score < 20) return null;
      return recordToTimeline(best.candidate, query, 'lrclib-search');
    } catch {
      return null;
    }
  }
}

export interface FetchOptions {
  bypassCache?: boolean;
  timeoutMs?: number;
}

/**
 * Parallel Racing Lyrics Pipeline:
 * 1. Checks local cache concurrently / upfront (instant hit for synced lyrics).
 * 2. Races all registered remote LyricsSource implementations in parallel.
 * 3. Prefers 'synced' > 'plain' > 'ambient' graceful degradation.
 */
export class LyricsFetcher {
  private readonly store: LyricsLocalStore;
  private readonly sources: LyricsSource[];

  constructor(store: LyricsLocalStore, sources?: LyricsSource[]) {
    this.store = store;
    this.sources = sources ?? [new LrclibSource()];
  }

  registerSource(source: LyricsSource): void {
    this.sources.push(source);
  }

  async fetchForTrack(track: TrackInfo, options: FetchOptions = {}): Promise<LyricsTimeline> {
    const query: LyricsQuery = {
      track_id: track.track_id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration_ms: track.duration_ms,
    };

    // Fast path: local cache hit
    let cachedPlain: LyricsTimeline | null = null;
    if (!options.bypassCache) {
      const cached = this.store.getCachedLyrics(track.track_id);
      if (cached) {
        if (cached.mode === 'synced') {
          return { ...cached, source: `cache (${cached.source})` };
        }
        if (cached.mode === 'plain') {
          cachedPlain = cached;
        }
      }
    }

    const timeoutMs = options.timeoutMs ?? 6000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const bestRemote = await this.raceSources(query, controller.signal);
      if (bestRemote) {
        this.store.setCachedLyrics(track.track_id, bestRemote);
        return bestRemote;
      }
    } finally {
      clearTimeout(timer);
    }

    if (cachedPlain) {
      return { ...cachedPlain, source: `cache (${cachedPlain.source})` };
    }

    return createAmbientTimeline(track.track_id, 'none');
  }

  /**
   * Races all remote sources in parallel:
   * - Resolves immediately upon the first 'synced' result and aborts slower sources.
   * - Otherwise collects the first valid 'plain' result once all sources settle.
   */
  private raceSources(
    query: LyricsQuery,
    parentSignal: AbortSignal,
  ): Promise<LyricsTimeline | null> {
    if (this.sources.length === 0) return Promise.resolve(null);

    return new Promise((resolve) => {
      const raceController = new AbortController();
      const onParentAbort = () => raceController.abort();
      parentSignal.addEventListener('abort', onParentAbort, { once: true });

      let settled = false;
      let remaining = this.sources.length;
      let fallbackPlain: LyricsTimeline | null = null;

      const finish = (result: LyricsTimeline | null) => {
        if (settled) return;
        settled = true;
        parentSignal.removeEventListener('abort', onParentAbort);
        raceController.abort();
        resolve(result);
      };

      for (const source of this.sources) {
        source
          .fetch(query, raceController.signal)
          .then((result) => {
            if (settled) return;
            if (result?.mode === 'synced') {
              finish(result);
              return;
            }
            if (result?.mode === 'plain' && !fallbackPlain) {
              fallbackPlain = result;
            }
          })
          .catch(() => {
            // Individual source errors are ignored in parallel race
          })
          .finally(() => {
            remaining -= 1;
            if (remaining === 0 && !settled) {
              finish(fallbackPlain);
            }
          });
      }
    });
  }
}

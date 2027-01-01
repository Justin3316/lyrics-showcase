import { cleanTrackMetadata } from '../main/media-session/titleCleaner';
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

export interface LrclibRecord {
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
const VARIANT_KEYWORDS = ['live', 'remix', 'acoustic', 'instrumental', 'karaoke', 'cover'];
const HAN_REGEX = /\p{Script=Han}/u;
const YT_RUNS_TITLE_REGEX = /"title":\{"runs":\[\{"text":"([^"]{2,90})"\}/g;

/**
 * Checks whether a query title is non-CJK (English or romanized pinyin/Jyutping)
 * and therefore benefits from discovering its Chinese song title alias
 * (e.g. "C AllStar - In Memory Of You" -> "逾越生死").
 */
export function hasHanCharacters(text: string): boolean {
  return HAN_REGEX.test(text);
}

/**
 * Extracts plausible Chinese song title aliases from YouTube search result HTML
 * matching the same artist.
 */
export function extractChineseTitleAliasesFromHtml(
  html: string,
  artist: string,
): string[] {
  const normArtist = normalizeForMatch(artist);
  if (!normArtist) return [];

  const aliases: string[] = [];
  const seen = new Set<string>();

  YT_RUNS_TITLE_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = YT_RUNS_TITLE_REGEX.exec(html)) !== null && aliases.length < 3) {
    const raw = match[1]
      .replace(/\\u([0-9a-fA-F]{4})/g, (_m, hex: string) =>
        String.fromCharCode(parseInt(hex, 16)),
      )
      .trim();

    if (/medley|串燒|合輯|playlist|live|concert|reaction|cover/i.test(raw)) continue;

    const cleaned = cleanTrackMetadata(raw, artist);
    const candidateTitle = cleaned.title.trim();
    if (!hasHanCharacters(candidateTitle)) continue;

    const normRaw = normalizeForMatch(raw);
    const normCleanedArtist = normalizeForMatch(cleaned.artist);
    const artistOk =
      normRaw.includes(normArtist) ||
      (normCleanedArtist.length > 0 &&
        (normCleanedArtist.includes(normArtist) || normArtist.includes(normCleanedArtist)));
    if (!artistOk) continue;

    const key = normalizeForMatch(candidateTitle);
    if (key && !seen.has(key) && candidateTitle.length <= 24) {
      seen.add(key);
      aliases.push(candidateTitle);
    }
  }

  return aliases;
}

/**
 * Free, zero-API-key alias resolver for Chinese songs listed under English or romanized titles
 * on YouTube Music / Spotify (e.g. "C AllStar - In Memory Of You" -> "逾越生死").
 */
async function resolveChineseTitleAliases(
  query: LyricsQuery,
  signal: AbortSignal,
): Promise<string[]> {
  if (!query.artist.trim() || !query.title.trim() || hasHanCharacters(query.title)) {
    return [];
  }

  try {
    const params = new URLSearchParams({
      search_query: `${query.artist} ${query.title}`,
    });
    const res = await fetch(`https://www.youtube.com/results?${params.toString()}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-HK,zh-TW;q=0.9,en;q=0.8',
      },
      signal,
    });
    if (!res.ok) return [];
    const html = await res.text();
    return extractChineseTitleAliasesFromHtml(html, query.artist);
  } catch {
    return [];
  }
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function scoreCandidate(candidate: LrclibRecord, query: LyricsQuery): number {
  let score = 0;
  const qTitle = normalizeForMatch(query.title);
  const qArtist = normalizeForMatch(query.artist);
  const cTitle = normalizeForMatch(candidate.trackName ?? '');
  const cArtist = normalizeForMatch(candidate.artistName ?? '');
  const cAlbum = normalizeForMatch(candidate.albumName ?? '');

  if (!cTitle) return -100;

  let titleMatched = false;
  if (cTitle === qTitle) {
    score += 50;
    titleMatched = true;
  } else if (cTitle.includes(qTitle) || qTitle.includes(cTitle)) {
    score += 25;
    titleMatched = true;
  }

  // Reject candidates whose track title does not match at all (e.g. searching "C AllStar Precious"
  // returns unrelated songs from the album "Precious Moment C AllCollection" like "再不再見").
  if (!titleMatched) {
    return -100;
  }

  let artistMatched = false;
  if (qArtist && cArtist) {
    if (cArtist === qArtist) {
      score += 40;
      artistMatched = true;
    } else if (cArtist.includes(qArtist) || qArtist.includes(cArtist)) {
      score += 20;
      artistMatched = true;
    }
  }

  // YouTube titles frequently bundle "Artist Song" without a hyphen (e.g. "KOLOR 大吟釀")
  const titleBundlesArtistAndSong =
    Boolean(cArtist && cTitle && qTitle.includes(cArtist) && qTitle.includes(cTitle));
  if (titleBundlesArtistAndSong) {
    score += 45;
    artistMatched = true;
  }

  // Reject completely unrelated artists during title-only fallback (e.g. "C AllStar - In Memory Of You"
  // must NEVER match "Omar The Seraph - In the Memory of You" just because it has syncedLyrics).
  if (qArtist && cArtist && !artistMatched) {
    return -100;
  }

  // Prefer studio version over live/remix/cover unless the query explicitly mentions it
  const queryCombined = `${qTitle} ${qArtist}`;
  const candidateMeta = `${cTitle} ${cAlbum}`;
  for (const keyword of VARIANT_KEYWORDS) {
    if (candidateMeta.includes(keyword) && !queryCombined.includes(keyword)) {
      score -= 12;
      break;
    }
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

/**
 * Builds deduplicated fallback search queries for LRCLIB /api/search:
 * 1. "${artist} ${title}" (standard artist + title)
 * 2. "${title}" (drops noisy YouTube channel handles like "officialKOLORvids")
 * 3. CJK-only / trailing segment when title bundles Latin artist + CJK song name
 */
export function buildFallbackSearchQueries(query: LyricsQuery): string[] {
  const title = query.title.trim();
  const artist = query.artist.trim();
  const candidates: string[] = [];

  if (artist && title) {
    candidates.push(`${artist} ${title}`);
  }
  if (title) {
    candidates.push(title);
  }

  // Extract CJK segment if title mixes Latin + CJK separated by whitespace (e.g. "KOLOR 大吟釀")
  const cjkMatch = title.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}][\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\s]*/gu);
  if (cjkMatch) {
    const cjkOnly = cjkMatch.join(' ').trim();
    if (cjkOnly.length >= 2 && cjkOnly !== title) {
      candidates.push(cjkOnly);
    }
  }

  const seen = new Set<string>();
  return candidates.filter((q) => {
    const key = normalizeForMatch(q);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function recordToTimeline(
  record: LrclibRecord,
  query: LyricsQuery,
  sourceLabel: string,
): LyricsTimeline | null {
  const referenceDurationMs =
    typeof record.duration === 'number' && record.duration > 0
      ? Math.round(record.duration * 1000)
      : undefined;

  if (record.syncedLyrics && record.syncedLyrics.trim()) {
    const parsed = parseLrc(record.syncedLyrics, query.track_id, sourceLabel, query.duration_ms);
    return {
      ...parsed,
      reference_duration_ms: referenceDurationMs,
    };
  }
  if (record.plainLyrics && record.plainLyrics.trim()) {
    const plain = createPlainTimeline(record.plainLyrics, query.track_id, sourceLabel);
    return {
      ...plain,
      reference_duration_ms: referenceDurationMs,
    };
  }
  return null;
}

/**
 * Primary free, stable synchronized lyrics provider powered by LRCLIB.
 * Attempts exact /api/get first, then runs multi-stage /api/search fallbacks
 * (dropping noisy YouTube channel handles when combined artist+title yields no hit).
 */
export class LrclibSource implements LyricsSource {
  readonly name = 'lrclib';
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://lrclib.net') {
    this.baseUrl = baseUrl;
  }

  async fetch(query: LyricsQuery, signal: AbortSignal): Promise<LyricsTimeline | null> {
    if (!query.title.trim()) return null;

    let bestPlainFallback: LyricsTimeline | null = null;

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
          if (timeline?.mode === 'synced') {
            return timeline;
          }
          if (timeline?.mode === 'plain' && !bestPlainFallback) {
            bestPlainFallback = timeline;
          }
        }
      } catch (err) {
        if (signal.aborted) return null;
        console.debug('[LrclibSource] Exact lookup failed, trying search:', err);
      }
    }

    // 2. Multi-stage fuzzy search fallback (handles YouTube channel names & space-separated titles)
    const searchQueries = buildFallbackSearchQueries(query);
    for (const q of searchQueries) {
      if (signal.aborted) return null;
      const result = await this.searchOnce(q, query, signal);
      if (result?.mode === 'synced') {
        return result;
      }
      if (result?.mode === 'plain' && !bestPlainFallback) {
        bestPlainFallback = result;
      }
    }

    // 3. Chinese title alias fallback for Cantopop/Mandopop songs listed under English/romanized names
    //    (e.g. "C AllStar - In Memory Of You" -> discovers "逾越生死" -> matches LRCLIB!)
    if (!signal.aborted && query.artist.trim() && !hasHanCharacters(query.title)) {
      const chineseAliases = await resolveChineseTitleAliases(query, signal);
      for (const aliasTitle of chineseAliases) {
        if (signal.aborted) return null;
        const aliasQuery: LyricsQuery = {
          ...query,
          title: aliasTitle,
        };
        const result = await this.searchOnce(`${query.artist} ${aliasTitle}`, aliasQuery, signal);
        if (result?.mode === 'synced') {
          return { ...result, source: `${result.source} (alias: ${aliasTitle})` };
        }
        if (result?.mode === 'plain' && !bestPlainFallback) {
          bestPlainFallback = { ...result, source: `${result.source} (alias: ${aliasTitle})` };
        }
      }
    }

    return bestPlainFallback;
  }

  private async searchOnce(
    q: string,
    query: LyricsQuery,
    signal: AbortSignal,
  ): Promise<LyricsTimeline | null> {
    const searchParams = new URLSearchParams({ q });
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

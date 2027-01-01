import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  computeCalibratedOffsetMs,
  isTrackMatchCompatible,
  shouldApplyCalibratedOffset,
} from '../src/main/fingerprint';
import { cleanTrackMetadata, isLikelyMusicVideo } from '../src/main/media-session/titleCleaner';
import {
  buildFallbackSearchQueries,
  extractChineseTitleAliasesFromHtml,
  LrclibSource,
  LyricsFetcher,
  scoreCandidate,
  type LrclibRecord,
  type LyricsQuery,
  type LyricsSource,
} from '../src/pipeline/fetcher';
import { parseLrc } from '../src/pipeline/parser';
import { LyricsLocalStore } from '../src/pipeline/store';
import { buildOffsetKey, buildTrackId, DEFAULT_PALETTE, type TrackInfo } from '../src/shared/types';

describe('YouTube & Media Session Title Cleaner', () => {
  it('strips [Official MV], (Lyrics), 4K and splits Artist - Title', () => {
    const cleaned = cleanTrackMetadata(
      'YOASOBI - アイドル (Idol) [Official Music Video] 4K - YouTube',
      'Ayase / YOASOBI',
    );
    expect(cleaned.artist).toBe('YOASOBI');
    expect(cleaned.title).toBe('アイドル (Idol)');
  });

  it('cleans CJK brackets and topic suffixes', () => {
    const cleaned = cleanTrackMetadata(
      '告五人【披星戴月的想你】Official MV (動態歌詞)',
      '告五人 - Topic',
    );
    expect(cleaned.artist).toBe('告五人');
    expect(cleaned.title).toBe('披星戴月的想你');
  });

  it('extracts CJK quotation song titles', () => {
    const cleaned = cleanTrackMetadata('米津玄師「Lemon」 [Official MV]', 'YouTube Music');
    expect(cleaned.artist).toBe('米津玄師');
    expect(cleaned.title).toBe('Lemon');
  });

  it('keeps the song segment when YouTube puts a channel/MV prefix before "|"', () => {
    const cleaned = cleanTrackMetadata(
      'KOLOR MV | KOLOR -【進退】Official Music Video',
      'officialKOLORvids',
    );
    expect(cleaned.artist).toBe('KOLOR');
    expect(cleaned.title).toBe('進退');
    expect(isLikelyMusicVideo(cleaned.raw_title)).toBe(true);
  });

  it('extracts song & artist from "<Song> MV by <Artist> feat. ..." YouTube format', () => {
    const cleaned = cleanTrackMetadata(
      '時差 MV by KOLOR feat. Evelyn Choi',
      'officialKOLORvids',
    );
    expect(cleaned.title).toBe('時差');
    expect(cleaned.artist).toBe('KOLOR');
    expect(isLikelyMusicVideo(cleaned.raw_title)).toBe(true);
  });

  it('computes latency-invariant calibrated offset_ms for MV intro delays', () => {
    // MV has a 24.5s cinematic intro: at MV 00:40.00, studio audio is at 00:15.50
    expect(computeCalibratedOffsetMs(15_500, 40_000)).toBe(-24_500);
    // MV starts 2s early compared to studio track
    expect(computeCalibratedOffsetMs(18_000, 16_000)).toBe(2_000);
  });

  it('ignores sub-1500ms jitter via deadzone while applying real MV intro offsets', () => {
    expect(shouldApplyCalibratedOffset(-370)).toBe(false);
    expect(shouldApplyCalibratedOffset(1200)).toBe(false);
    expect(shouldApplyCalibratedOffset(-1500)).toBe(true);
    expect(shouldApplyCalibratedOffset(-24_500)).toBe(true);
  });

  it('isolates per-version offsets between MV and studio tracks via buildOffsetKey', () => {
    const mvKey = buildOffsetKey({ track_id: 'kolor::時差', duration_ms: 304_200 });
    const studioKey1 = buildOffsetKey({ track_id: 'kolor::時差', duration_ms: 278_100 });
    const studioKey2 = buildOffsetKey({ track_id: 'kolor::時差', duration_ms: 278_400 });
    const unknownDurKey = buildOffsetKey({ track_id: 'kolor::時差', duration_ms: 0 });

    expect(mvKey).toBe('kolor::時差@304s');
    expect(studioKey1).toBe('kolor::時差@278s');
    expect(studioKey1).toBe(studioKey2);
    expect(mvKey).not.toBe(studioKey1);
    expect(unknownDurKey).toBe('kolor::時差');
  });

  it('rejects unrelated cross-artist synced matches during title-only fallback', () => {
    const query: LyricsQuery = {
      track_id: buildTrackId('C AllStar', 'In Memory Of You'),
      title: 'In Memory Of You',
      artist: 'C AllStar',
      album: '',
      duration_ms: 215_000,
    };
    const wrongEnglishSong: LrclibRecord = {
      id: 14442895,
      trackName: 'In the Memory of You',
      artistName: 'Omar The Seraph',
      duration: 204,
      syncedLyrics: "[00:01.01]I can't find any consolation",
    };
    expect(scoreCandidate(wrongEnglishSong, query)).toBeLessThan(20);
  });

  it('rejects album-name false positives when track title does not match', () => {
    const query: LyricsQuery = {
      track_id: buildTrackId('C AllStar', 'Precious'),
      title: 'Precious',
      artist: 'C AllStar',
      album: '',
      duration_ms: 282_000,
    };
    const wrongAlbumTrack: LrclibRecord = {
      id: 8093818,
      trackName: '再不再見 - See You Again?',
      artistName: 'C AllStar',
      albumName: 'Precious Moment C AllCollection',
      duration: 255,
      syncedLyrics: '[00:15.09] 曾經說過帶你闖天地',
    };
    expect(scoreCandidate(wrongAlbumTrack, query)).toBeLessThan(20);
  });

  it('extracts Chinese title alias from YouTube HTML when song is listed in English', () => {
    const sampleHtml = `
      {"title":{"runs":[{"text":"C AllStar - 逾越生死MV [Official] [官方]"}]}}
      {"title":{"runs":[{"text":"『C AllStar Medley』薄情歌 逾越生死 天梯"}]}}
      {"title":{"runs":[{"text":"In Memory Of You (Live)"}]}}
    `;
    const aliases = extractChineseTitleAliasesFromHtml(sampleHtml, 'C AllStar');
    expect(aliases).toEqual(['逾越生死']);
  });

  it('rejects unrelated false-positive fingerprint matches during MV calibration', () => {
    const active = {
      title: '時差',
      artist: 'KOLOR',
      raw_title: '時差 MV by KOLOR feat. Evelyn Choi',
    };
    expect(isTrackMatchCompatible({ title: '時差', artist: 'Kolor' }, active)).toBe(true);
    expect(isTrackMatchCompatible({ title: 'Random Stock SFX', artist: 'Noise Library' }, active)).toBe(
      false,
    );
  });
});

describe('LRC & ELRC Parser', () => {
  it('parses standard LRC with multiple timestamps per line and header offset', () => {
    const lrc = `
[ti:Test Song]
[offset:500]
[00:05.00]First line
[00:10.00][00:20.00]Repeated chorus
[00:15.50]Verse two
`;
    const timeline = parseLrc(lrc, 'artist::test song', 'test', 30_000);
    expect(timeline.mode).toBe('synced');
    expect(timeline.lines).toHaveLength(4);
    expect(timeline.lines[0].start_ms).toBe(4500);
    expect(timeline.lines[1].text).toBe('Repeated chorus');
    expect(timeline.lines[2].text).toBe('Verse two');
    expect(timeline.lines[3].start_ms).toBe(19500);
    expect(timeline.lines[3].text).toBe('Repeated chorus');
  });

  it('parses Enhanced LRC (ELRC) word-level timestamps', () => {
    const elrc = `[00:03.00]<00:03.00>Hello <00:03.50>neon <00:04.10>world`;
    const timeline = parseLrc(elrc, 'a::b', 'elrc', 10_000);
    expect(timeline.mode).toBe('synced');
    expect(timeline.lines[0].text).toBe('Hello neon world');
    expect(timeline.lines[0].words).toHaveLength(3);
    expect(timeline.lines[0].words?.[1]).toMatchObject({
      text: 'neon ',
      start_ms: 3500,
      end_ms: 4100,
    });
  });

  it('gracefully degrades to plain or ambient mode', () => {
    const plain = parseLrc('Just plain lyrics\nSecond line', 'a::b', 'test');
    expect(plain.mode).toBe('plain');
    expect(plain.lines).toHaveLength(2);

    const ambient = parseLrc('   ', 'a::b', 'test');
    expect(ambient.mode).toBe('ambient');
    expect(ambient.lines).toHaveLength(0);
  });
});

describe('Local Store & Parallel Racing Fetcher', () => {
  it('persists per-track offset_ms and races sources preferring fastest synced hit', async () => {
    const tmpFile = path.join(os.tmpdir(), `lyrics-showcase-test-${Date.now()}.json`);
    const store = new LyricsLocalStore(tmpFile);

    const trackId = buildTrackId('Test Artist', 'Neon Song');
    expect(store.adjustOffset(trackId, 100)).toBe(100);
    expect(store.adjustOffset(trackId, -300)).toBe(-200);

    // Reload from disk to verify persistence
    const reloaded = new LyricsLocalStore(tmpFile);
    expect(reloaded.getOffset(trackId)).toBe(-200);

    const slowPlainSource: LyricsSource = {
      name: 'slow-plain',
      async fetch(q) {
        await new Promise((r) => setTimeout(r, 80));
        return parseLrc('Plain fallback only', q.track_id, 'slow-plain');
      },
    };
    const fastSyncedSource: LyricsSource = {
      name: 'fast-synced',
      async fetch(q) {
        await new Promise((r) => setTimeout(r, 10));
        return parseLrc('[00:01.00]Synced winner', q.track_id, 'fast-synced');
      },
    };

    const fetcher = new LyricsFetcher(reloaded, [slowPlainSource, fastSyncedSource]);
    const track: TrackInfo = {
      track_id: trackId,
      title: 'Neon Song',
      raw_title: 'Neon Song',
      artist: 'Test Artist',
      album: '',
      cover_url: null,
      duration_ms: 180_000,
      source: 'smtc',
      palette: DEFAULT_PALETTE,
    };

    const firstResult = await fetcher.fetchForTrack(track);
    expect(firstResult.mode).toBe('synced');
    expect(firstResult.source).toBe('fast-synced');

    // Second fetch should hit local cache instantly
    const cachedResult = await fetcher.fetchForTrack(track);
    expect(cachedResult.source).toContain('cache');

    fs.rmSync(tmpFile, { force: true });
  });

  it('loads seed offsets from shared data/offsets.json and auto-syncs without leaking secrets', () => {
    const ts = Date.now();
    const localFile = path.join(os.tmpdir(), `lyrics-local-${ts}.json`);
    const sharedFile = path.join(os.tmpdir(), `lyrics-shared-offsets-${ts}.json`);

    fs.writeFileSync(
      sharedFile,
      JSON.stringify({ 'kolor::時差@322s': -25599 }, null, 2),
      'utf-8',
    );

    const store = new LyricsLocalStore(localFile, sharedFile);
    expect(store.getOffset('kolor::時差@322s')).toBe(-25599);

    // Save private API key locally + a new versioned offset
    store.updateSettings({
      fingerprint: {
        provider: 'acrcloud',
        acrHost: 'example.acrcloud.com',
        acrAccessKey: 'SECRET_KEY',
        acrAccessSecret: 'SECRET_VAL',
        autoFallback: true,
        captureDurationMs: 5000,
      },
    });
    store.setOffset('supper moment::是你令我再次找到心跳@284s', -8100);

    const syncedRaw = fs.readFileSync(sharedFile, 'utf-8');
    expect(syncedRaw).not.toContain('SECRET_KEY');
    expect(syncedRaw).not.toContain('SECRET_VAL');
    expect(JSON.parse(syncedRaw)).toEqual({
      'kolor::時差@322s': -25599,
      'supper moment::是你令我再次找到心跳@284s': -8100,
    });

    fs.rmSync(localFile, { force: true });
    fs.rmSync(sharedFile, { force: true });
  });

  it('falls back to title-only search and selects studio KOLOR 大吟釀 over live version', async () => {
    const query: LyricsQuery = {
      track_id: buildTrackId('officialKOLORvids', 'KOLOR 大吟釀'),
      title: 'KOLOR 大吟釀',
      artist: 'officialKOLORvids',
      album: '',
      duration_ms: 287_000,
    };

    const queries = buildFallbackSearchQueries(query);
    expect(queries).toEqual(['officialKOLORvids KOLOR 大吟釀', 'KOLOR 大吟釀', '大吟釀']);

    const studioRecord: LrclibRecord = {
      id: 8088958,
      trackName: '大吟釀',
      artistName: 'Kolor',
      albumName: '大吟釀',
      duration: 287,
      syncedLyrics: '[00:13.96] 今天再笑著碰杯 樂得清淡滲入味蕾',
    };
    const liveRecord: LrclibRecord = {
      id: 9999999,
      trackName: '大吟釀',
      artistName: 'ToNick/Kolor',
      albumName: 'TONICKOLOR Stay Awake Live 2022',
      duration: 300,
      syncedLyrics: '[00:14.61] 今天再笑著碰杯',
    };

    expect(scoreCandidate(studioRecord, query)).toBeGreaterThan(scoreCandidate(liveRecord, query));

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/get')) {
        return new Response('Not found', { status: 404 });
      }
      if (url.includes('officialKOLORvids')) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.includes('/api/search')) {
        return new Response(JSON.stringify([liveRecord, studioRecord]), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    });

    try {
      const source = new LrclibSource();
      const timeline = await source.fetch(query, new AbortController().signal);
      expect(timeline?.mode).toBe('synced');
      expect(timeline?.lines[0]?.text).toBe('今天再笑著碰杯 樂得清淡滲入味蕾');
      expect(timeline?.lines[0]?.start_ms).toBe(13960);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

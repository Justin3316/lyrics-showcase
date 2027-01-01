import fs from 'node:fs';
import path from 'node:path';
import type { AppSettings, LyricsTimeline } from '../shared/types';

export interface StoreSchema {
  version: number;
  lyricsCache: Record<string, LyricsTimeline>;
  offsets: Record<string, number>;
  settings: AppSettings;
}

const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'gallery-serif',
  overlayMode: false,
  verticalWriting: false,
  fingerprint: {
    provider: 'none',
    autoFallback: false,
    captureDurationMs: 5000,
  },
};

const MAX_CACHE_ENTRIES = 500;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

/**
 * Lightweight, zero-native-dependency JSON persistence layer for:
 * 1. Synced / plain lyrics cache keyed by track_id
 * 2. Per-track offset_ms memory
 * 3. User theme / overlay / fingerprinting preferences
 */
export class LyricsLocalStore {
  private readonly filePath: string;
  private data: StoreSchema;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.data = this.load();
  }

  private load(): StoreSchema {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreSchema>;
        return {
          version: parsed.version ?? 1,
          lyricsCache: parsed.lyricsCache ?? {},
          offsets: parsed.offsets ?? {},
          settings: {
            ...DEFAULT_SETTINGS,
            ...(parsed.settings ?? {}),
            fingerprint: {
              ...DEFAULT_SETTINGS.fingerprint,
              ...(parsed.settings?.fingerprint ?? {}),
            },
          },
        };
      }
    } catch (err) {
      console.warn('[LyricsLocalStore] Failed to load store, starting fresh:', err);
    }

    return {
      version: 1,
      lyricsCache: {},
      offsets: {},
      settings: structuredClone(DEFAULT_SETTINGS),
    };
  }

  private save(): void {
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tempPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tempPath, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tempPath, this.filePath);
    } catch (err) {
      // Fallback direct write on Windows if rename collides
      try {
        fs.writeFileSync(this.filePath, JSON.stringify(this.data, null, 2), 'utf-8');
      } catch (fallbackErr) {
        console.error('[LyricsLocalStore] Failed to persist store:', err, fallbackErr);
      }
    }
  }

  getCachedLyrics(trackId: string): LyricsTimeline | null {
    const entry = this.data.lyricsCache[trackId];
    if (!entry) return null;
    if (Date.now() - entry.fetched_at > CACHE_TTL_MS) {
      delete this.data.lyricsCache[trackId];
      this.save();
      return null;
    }
    return entry;
  }

  setCachedLyrics(trackId: string, timeline: LyricsTimeline): void {
    if (timeline.mode === 'ambient') {
      // Avoid permanently caching empty misses so future retries or edits can succeed
      return;
    }
    this.data.lyricsCache[trackId] = {
      ...timeline,
      fetched_at: Date.now(),
    };

    // Evict oldest entries if cache grows beyond limit
    const keys = Object.keys(this.data.lyricsCache);
    if (keys.length > MAX_CACHE_ENTRIES) {
      const sorted = keys.sort(
        (a, b) => this.data.lyricsCache[a].fetched_at - this.data.lyricsCache[b].fetched_at,
      );
      for (const oldKey of sorted.slice(0, keys.length - MAX_CACHE_ENTRIES)) {
        delete this.data.lyricsCache[oldKey];
      }
    }

    this.save();
  }

  getOffset(trackId: string): number {
    return this.data.offsets[trackId] ?? 0;
  }

  setOffset(trackId: string, offsetMs: number): number {
    // Allow up to ±3 minutes offset to handle long cinematic MV intros/outros
    const clamped = Math.max(-180_000, Math.min(180_000, Math.round(offsetMs)));
    if (clamped === 0) {
      delete this.data.offsets[trackId];
    } else {
      this.data.offsets[trackId] = clamped;
    }
    this.save();
    return clamped;
  }

  adjustOffset(trackId: string, deltaMs: number): number {
    const current = this.getOffset(trackId);
    return this.setOffset(trackId, current + deltaMs);
  }

  getSettings(): AppSettings {
    return structuredClone(this.data.settings);
  }

  updateSettings(partial: Partial<AppSettings>): AppSettings {
    this.data.settings = {
      ...this.data.settings,
      ...partial,
      fingerprint: {
        ...this.data.settings.fingerprint,
        ...(partial.fingerprint ?? {}),
      },
    };
    this.save();
    return this.getSettings();
  }

  clearLyricsCache(): void {
    this.data.lyricsCache = {};
    this.save();
  }
}

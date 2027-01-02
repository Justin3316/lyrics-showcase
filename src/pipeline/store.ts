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
  forceTraditional: true,
  fingerprint: {
    provider: 'none',
    autoFallback: false,
    captureDurationMs: 5000,
  },
};

const MAX_CACHE_ENTRIES = 500;
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

function writeJsonAtomic(filePath: string, payload: unknown): void {
  const serialized = `${JSON.stringify(payload, null, 2)}\n`;
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tempPath = `${filePath}.tmp`;
    fs.writeFileSync(tempPath, serialized, 'utf-8');
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    // Fallback direct write on Windows if rename collides
    try {
      fs.writeFileSync(filePath, serialized, 'utf-8');
    } catch (fallbackErr) {
      console.error('[LyricsLocalStore] Failed to persist JSON:', filePath, err, fallbackErr);
    }
  }
}

/**
 * Lightweight, zero-native-dependency JSON persistence layer for:
 * 1. Synced / plain lyrics cache keyed by track_id (local only)
 * 2. Per-version offset_ms memory (synced safely with optional repo-tracked `data/offsets.json`)
 * 3. User theme / overlay / fingerprinting preferences & API keys (strictly local only)
 */
export class LyricsLocalStore {
  private readonly filePath: string;
  private readonly sharedOffsetsPath?: string;
  private data: StoreSchema;

  constructor(filePath: string, sharedOffsetsPath?: string) {
    this.filePath = filePath;
    this.sharedOffsetsPath = sharedOffsetsPath;
    this.data = this.load();
  }

  private loadSharedOffsets(): Record<string, number> {
    if (!this.sharedOffsetsPath) return {};
    try {
      if (fs.existsSync(this.sharedOffsetsPath)) {
        const raw = fs.readFileSync(this.sharedOffsetsPath, 'utf-8');
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const clean: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v) && v !== 0) {
            clean[k] = Math.round(v);
          }
        }
        return clean;
      }
    } catch (err) {
      console.warn('[LyricsLocalStore] Failed to load shared offsets:', err);
    }
    return {};
  }

  private load(): StoreSchema {
    const sharedOffsets = this.loadSharedOffsets();

    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoreSchema>;
        return {
          version: parsed.version ?? 1,
          lyricsCache: parsed.lyricsCache ?? {},
          offsets: {
            ...sharedOffsets,
            ...(parsed.offsets ?? {}),
          },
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
      offsets: sharedOffsets,
      settings: structuredClone(DEFAULT_SETTINGS),
    };
  }

  private save(): void {
    writeJsonAtomic(this.filePath, this.data);
  }

  /**
   * Syncs ONLY the clean versioned `offsets` dictionary (never API keys or lyrics cache)
   * to the repo-tracked `data/offsets.json` with deterministic sorted keys for clean git diffs.
   */
  private saveSharedOffsets(): void {
    if (!this.sharedOffsetsPath || this.sharedOffsetsPath.includes('.asar')) {
      return;
    }
    const sorted: Record<string, number> = {};
    const keys = Object.keys(this.data.offsets)
      .filter((k) => k.includes('@') && this.data.offsets[k] !== 0)
      .sort((a, b) => a.localeCompare(b));
    for (const key of keys) {
      sorted[key] = this.data.offsets[key];
    }
    writeJsonAtomic(this.sharedOffsetsPath, sorted);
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
    this.saveSharedOffsets();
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

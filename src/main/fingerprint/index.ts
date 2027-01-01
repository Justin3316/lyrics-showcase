import crypto from 'node:crypto';
import {
  buildTrackId,
  DEFAULT_PALETTE,
  type FingerprintConfig,
  type TrackInfo,
} from '../../shared/types';

export interface FingerprintMatch {
  track: TrackInfo;
  /** Live estimated studio playback position at API response time (ms). */
  position_ms: number;
  /** Exact studio position at the end of the recorded audio sample (ms), latency-invariant. */
  sample_position_ms: number;
  /** Recognition confidence score (0-100) when provided by the backend (e.g. ACRCloud). */
  score?: number;
}

/**
 * Checks whether a fingerprinted track plausibly refers to the same song as the active SMTC track.
 * Prevents applying bogus `offset_ms` values when an MV intro/dialogue triggers a false-positive match.
 */
export function isTrackMatchCompatible(
  matched: Pick<TrackInfo, 'title' | 'artist'>,
  active: Pick<TrackInfo, 'title' | 'artist' | 'raw_title'>,
): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, '')
      .trim();

  const mTitle = norm(matched.title);
  const mArtist = norm(matched.artist);
  const aTitle = norm(active.title);
  const aRaw = norm(active.raw_title);
  const aArtist = norm(active.artist);

  if (!mTitle) return false;

  const titleOk =
    (aTitle.length > 0 && (aTitle === mTitle || aTitle.includes(mTitle) || mTitle.includes(aTitle))) ||
    (aRaw.length > 0 && aRaw.includes(mTitle));

  const artistOk =
    (mArtist.length > 0 &&
      aArtist.length > 0 &&
      (aArtist === mArtist || aArtist.includes(mArtist) || mArtist.includes(aArtist))) ||
    (mArtist.length > 0 && aRaw.length > 0 && aRaw.includes(mArtist));

  return titleOk || artistOk;
}

export const CALIBRATION_DEADZONE_MS = 1500;

/**
 * Computes the exact per-track offset_ms that aligns an MV / alternate video's playback clock
 * to the studio LRCLIB lyrics timeline.
 *
 * Since `effectiveTimeMs = mediaPositionMs + offsetMs`, setting:
 *   `offsetMs = studioSampleEndMs - mediaSampleEndMs`
 * cancels out network round-trip latency completely.
 */
export function computeCalibratedOffsetMs(
  studioSampleEndMs: number,
  mediaSampleEndMs: number,
): number {
  return Math.round(studioSampleEndMs - mediaSampleEndMs);
}

/**
 * Ignores sub-deadzone offsets (default ±1500ms) caused by audio capture / API quantization jitter
 * so tracks that are already aligned with studio LRCLIB lyrics stay at a crisp 0ms.
 */
export function shouldApplyCalibratedOffset(
  calibratedOffsetMs: number,
  deadzoneMs = CALIBRATION_DEADZONE_MS,
): boolean {
  return Math.abs(calibratedOffsetMs) >= deadzoneMs;
}

export interface FingerprintProvider {
  readonly name: string;
  identify(audioBuffer: Buffer, mimeType: string): Promise<FingerprintMatch | null>;
}

/**
 * AudD REST API audio fingerprinting provider (https://api.audd.io/)
 */
export class AuddFingerprintProvider implements FingerprintProvider {
  readonly name = 'audd';
  private readonly apiToken: string;

  constructor(apiToken: string) {
    this.apiToken = apiToken;
  }

  async identify(audioBuffer: Buffer, mimeType: string): Promise<FingerprintMatch | null> {
    const startedAt = Date.now();
    const form = new FormData();
    form.append('api_token', this.apiToken);
    form.append('return', 'apple_music,spotify');
    const ext = mimeType.includes('wav') ? 'wav' : mimeType.includes('ogg') ? 'ogg' : 'webm';
    form.append('file', new Blob([new Uint8Array(audioBuffer)], { type: mimeType }), `sample.${ext}`);

    const res = await fetch('https://api.audd.io/', {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      throw new Error(`AudD API HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      status: string;
      error?: { error_message?: string };
      result?: {
        title?: string;
        artist?: string;
        album?: string;
        timecode?: string;
        spotify?: {
          duration_ms?: number;
          album?: { images?: Array<{ url: string }> };
        };
        apple_music?: {
          durationInMillis?: number;
          artwork?: { url?: string };
        };
      } | null;
    };

    if (payload.status !== 'success') {
      throw new Error(payload.error?.error_message || 'AudD recognition failed');
    }
    if (!payload.result?.title) {
      return null;
    }

    const result = payload.result;
    const title = result.title ?? 'Unknown';
    const artist = result.artist ?? '';
    const album = result.album ?? '';
    const durationMs =
      result.spotify?.duration_ms ?? result.apple_music?.durationInMillis ?? 0;

    let coverUrl: string | null = result.spotify?.album?.images?.[0]?.url ?? null;
    if (!coverUrl && result.apple_music?.artwork?.url) {
      coverUrl = result.apple_music.artwork.url
        .replace('{w}', '600')
        .replace('{h}', '600');
    }

    const parsedTimecodeMs = parseTimecodeToMs(result.timecode);
    const networkLatencyMs = Date.now() - startedAt;

    return {
      track: {
        track_id: buildTrackId(artist, title),
        title,
        raw_title: title,
        artist,
        album,
        cover_url: coverUrl,
        duration_ms: durationMs,
        source: 'fingerprint',
        app_name: 'AudD Audio Recognition',
        palette: DEFAULT_PALETTE,
      },
      sample_position_ms: parsedTimecodeMs,
      position_ms: parsedTimecodeMs + networkLatencyMs,
    };
  }
}

/**
 * ACRCloud Identify v1 provider using HMAC-SHA1 request signing.
 */
export class AcrCloudFingerprintProvider implements FingerprintProvider {
  readonly name = 'acrcloud';
  private readonly host: string;
  private readonly accessKey: string;
  private readonly accessSecret: string;

  constructor(host: string, accessKey: string, accessSecret: string) {
    this.host = host.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    this.accessKey = accessKey;
    this.accessSecret = accessSecret;
  }

  async identify(audioBuffer: Buffer, mimeType: string): Promise<FingerprintMatch | null> {
    const startedAt = Date.now();
    const httpMethod = 'POST';
    const httpUri = '/v1/identify';
    const dataType = 'audio';
    const signatureVersion = '1';
    const timestamp = String(Math.floor(Date.now() / 1000));

    const stringToSign = [
      httpMethod,
      httpUri,
      this.accessKey,
      dataType,
      signatureVersion,
      timestamp,
    ].join('\n');

    const signature = crypto
      .createHmac('sha1', this.accessSecret)
      .update(Buffer.from(stringToSign, 'utf-8'))
      .digest('base64');

    const form = new FormData();
    form.append('access_key', this.accessKey);
    form.append('data_type', dataType);
    form.append('signature_version', signatureVersion);
    form.append('signature', signature);
    form.append('sample_bytes', String(audioBuffer.byteLength));
    form.append('timestamp', timestamp);
    form.append('sample', new Blob([new Uint8Array(audioBuffer)], { type: mimeType }), 'sample.webm');

    const res = await fetch(`https://${this.host}${httpUri}`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      throw new Error(`ACRCloud HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      status?: { code?: number; msg?: string };
      metadata?: {
        music?: Array<{
          title?: string;
          score?: number;
          artists?: Array<{ name?: string }>;
          album?: { name?: string };
          duration_ms?: number;
          play_offset_ms?: number;
        }>;
      };
    };

    // ACRCloud status code 0 = Success, 1001 = No result
    if (payload.status?.code !== undefined && payload.status.code !== 0) {
      return null;
    }

    const candidates = payload.metadata?.music;
    if (!Array.isArray(candidates) || candidates.length === 0) {
      return null;
    }

    const match = [...candidates].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
    if (!match?.title) {
      return null;
    }

    // Reject weak/low-confidence false positives (typical on MV dialogue or ambient SFX)
    if (typeof match.score === 'number' && match.score < 60) {
      return null;
    }

    const title = match.title;
    const artist = match.artists?.map((a) => a.name).filter(Boolean).join(', ') ?? '';
    const album = match.album?.name ?? '';
    const networkLatencyMs = Date.now() - startedAt;

    const samplePositionMs = match.play_offset_ms ?? 0;

    return {
      track: {
        track_id: buildTrackId(artist, title),
        title,
        raw_title: title,
        artist,
        album,
        cover_url: null,
        duration_ms: match.duration_ms ?? 0,
        source: 'fingerprint',
        app_name: 'ACRCloud Recognition',
        palette: DEFAULT_PALETTE,
      },
      sample_position_ms: samplePositionMs,
      position_ms: samplePositionMs + networkLatencyMs,
      score: match.score,
    };
  }
}

function parseTimecodeToMs(timecode?: string): number {
  if (!timecode) return 0;
  const parts = timecode.split(':').map((p) => parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  return 0;
}

export class FingerprintService {
  private config: FingerprintConfig;

  constructor(config: FingerprintConfig) {
    this.config = config;
  }

  updateConfig(config: FingerprintConfig): void {
    this.config = config;
  }

  isConfigured(): boolean {
    return this.resolveProvider() !== null;
  }

  private resolveProvider(): FingerprintProvider | null {
    const auddToken = this.config.auddApiToken || process.env.AUDD_API_TOKEN;
    const acrHost = this.config.acrHost || process.env.ACRCLOUD_HOST;
    const acrKey = this.config.acrAccessKey || process.env.ACRCLOUD_ACCESS_KEY;
    const acrSecret = this.config.acrAccessSecret || process.env.ACRCLOUD_ACCESS_SECRET;

    if (this.config.provider === 'audd' && auddToken) {
      return new AuddFingerprintProvider(auddToken);
    }
    if (this.config.provider === 'acrcloud' && acrHost && acrKey && acrSecret) {
      return new AcrCloudFingerprintProvider(acrHost, acrKey, acrSecret);
    }
    // Convenience auto-detect when env vars are set
    if (auddToken) return new AuddFingerprintProvider(auddToken);
    if (acrHost && acrKey && acrSecret) {
      return new AcrCloudFingerprintProvider(acrHost, acrKey, acrSecret);
    }
    return null;
  }

  async identifyBase64(audioBase64: string, mimeType: string): Promise<FingerprintMatch | null> {
    const provider = this.resolveProvider();
    if (!provider) {
      throw new Error(
        '尚未設定音訊指紋 API 金鑰（請在設定面板或環境變數填入 AudD 或 ACRCloud 金鑰）',
      );
    }
    const cleanBase64 = audioBase64.includes(',') ? audioBase64.split(',')[1] : audioBase64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.byteLength < 512) {
      throw new Error('擷取的音訊片段過短，請確認系統或麥克風音源正常');
    }
    return provider.identify(buffer, mimeType || 'audio/webm');
  }
}

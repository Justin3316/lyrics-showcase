import { DEFAULT_PALETTE, type TrackPalette } from '../../shared/types';

const FALLBACK_PALETTES: TrackPalette[] = [
  { dominant: '#1e1b4b', secondary: '#581c87', accent: '#f472b6', isDark: true },
  { dominant: '#0c4a6e', secondary: '#1e3a8a', accent: '#38bdf8', isDark: true },
  { dominant: '#14532d', secondary: '#064e3b', accent: '#34d399', isDark: true },
  { dominant: '#450a0a', secondary: '#7c2d12', accent: '#fb923c', isDark: true },
  { dominant: '#1f2937', secondary: '#312e81', accent: '#c084fc', isDark: true },
  { dominant: '#3b0764', secondary: '#831843', accent: '#fb7185', isDark: true },
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function fallbackPaletteForTrack(seed: string): TrackPalette {
  if (!seed) return DEFAULT_PALETTE;
  return FALLBACK_PALETTES[hashString(seed) % FALLBACK_PALETTES.length];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
}

/**
 * Extracts dominant, secondary, and vibrant accent colors from an album cover
 * using a tiny offscreen canvas so themes can dynamically adapt their glass & gradients.
 */
export async function extractPaletteFromCover(
  coverUrl: string | null,
  fallbackSeed: string,
): Promise<TrackPalette> {
  if (!coverUrl || typeof document === 'undefined') {
    return fallbackPaletteForTrack(fallbackSeed);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const timeout = window.setTimeout(() => {
      resolve(fallbackPaletteForTrack(fallbackSeed));
    }, 1500);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(fallbackPaletteForTrack(fallbackSeed));
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize pixels into coarse 32-step color buckets
        const buckets = new Map<
          string,
          { r: number; g: number; b: number; count: number; sat: number; lum: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          const sat = saturation(r, g, b);

          const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
          const existing = buckets.get(key);
          if (existing) {
            existing.r += r;
            existing.g += g;
            existing.b += b;
            existing.count += 1;
          } else {
            buckets.set(key, { r, g, b, count: 1, sat, lum });
          }
        }

        const colors = Array.from(buckets.values())
          .map((b) => {
            const r = b.r / b.count;
            const g = b.g / b.count;
            const bVal = b.b / b.count;
            return {
              r,
              g,
              b: bVal,
              count: b.count,
              sat: saturation(r, g, bVal),
              lum: 0.2126 * r + 0.7152 * g + 0.0722 * bVal,
            };
          })
          .sort((a, b) => b.count - a.count);

        if (colors.length === 0) {
          resolve(fallbackPaletteForTrack(fallbackSeed));
          return;
        }

        // Dominant background: rich dark/mid-tone
        const dom =
          colors.find((c) => c.lum > 22 && c.lum < 155) ?? colors[0];
        const sec =
          colors.find(
            (c) =>
              c !== dom &&
              Math.abs(c.r - dom.r) + Math.abs(c.g - dom.g) + Math.abs(c.b - dom.b) > 75,
          ) ?? dom;
        const accent =
          [...colors].sort((a, b) => b.sat * b.lum - a.sat * a.lum)[0] ?? dom;

        // Slightly deepen dominant/secondary for high lyrics contrast
        const dominantHex = rgbToHex(dom.r * 0.65, dom.g * 0.65, dom.b * 0.65);
        const secondaryHex = rgbToHex(sec.r * 0.75, sec.g * 0.75, sec.b * 0.75);
        const accentHex = rgbToHex(
          Math.min(255, accent.r * 1.15 + 30),
          Math.min(255, accent.g * 1.15 + 30),
          Math.min(255, accent.b * 1.15 + 30),
        );

        resolve({
          dominant: dominantHex,
          secondary: secondaryHex,
          accent: accentHex,
          isDark: true,
        });
      } catch {
        resolve(fallbackPaletteForTrack(fallbackSeed));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(fallbackPaletteForTrack(fallbackSeed));
    };

    img.src = coverUrl;
  });
}

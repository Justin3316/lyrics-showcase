import React from 'react';
import type { LyricLine, LyricsFrame } from '../../shared/types';

/**
 * COTODAMA cinema-grade exponential ease-out curve.
 */
export const CINEMA_EASE = [0.16, 1, 0.3, 1] as const;

export function formatMicroTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60)
    .toString()
    .padStart(2, '0');
  const sec = (totalSec % 60).toString().padStart(2, '0');
  return `${min}:${sec}`;
}

/**
 * Resolves the single poster focal text & key for any display mode ('synced' | 'plain' | 'ambient'),
 * ensuring 60%+ negative space and zero generic scrolling lists.
 */
export function resolvePosterFocalLine(frame: LyricsFrame): {
  key: string;
  text: string;
  index: number;
} {
  const { mode, current_line, active_line_index, lines, track, current_time_ms } = frame;

  if (mode === 'synced') {
    if (current_line && current_line.text.trim()) {
      return {
        key: `synced-${active_line_index}`,
        text: current_line.text.trim(),
        index: active_line_index,
      };
    }
    return {
      key: `intro-${track?.track_id || 'idle'}`,
      text: track?.title || 'Waiting for Audio Signal',
      index: 0,
    };
  }

  if (mode === 'plain' && lines.length > 0) {
    const nonEmpty = lines.filter((l) => l.text.trim().length > 0);
    if (nonEmpty.length > 0) {
      const dur = track?.duration_ms && track.duration_ms > 0 ? track.duration_ms : nonEmpty.length * 4500;
      const ratio = Math.max(0, Math.min(0.999, current_time_ms / dur));
      const idx = Math.floor(ratio * nonEmpty.length);
      const chosen: LyricLine = nonEmpty[idx] ?? nonEmpty[0];
      return {
        key: `plain-${chosen.index}`,
        text: chosen.text.trim(),
        index: idx,
      };
    }
  }

  return {
    key: `ambient-${track?.track_id || 'standby'}`,
    text: track?.title || 'Standby',
    index: 0,
  };
}

/**
 * Fixed SVG fractal noise/grain overlay (opacity: 0.035, pointer-events-none)
 * giving every gallery theme a physical, tactile speaker/paper surface.
 */
export const TactileGrainOverlay: React.FC = () => (
  <svg
    aria-hidden="true"
    className="pointer-events-none fixed inset-0 z-30 h-full w-full opacity-[0.035]"
  >
    <filter id="cotodama-tactile-grain">
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.82"
        numOctaves={4}
        stitchTiles="stitch"
      />
    </filter>
    <rect width="100%" height="100%" filter="url(#cotodama-tactile-grain)" />
  </svg>
);

interface CornerMicroMetadataProps {
  frame: LyricsFrame;
  tone?: 'light' | 'dark';
}

/**
 * Minimal 10px uppercase JetBrains Mono micro-metadata pinned to the outer 4 corners (p-8).
 */
export const CornerMicroMetadata: React.FC<CornerMicroMetadataProps> = ({
  frame,
  tone = 'light',
}) => {
  const { track, current_time_ms, is_playing, mode } = frame;
  const colorClass = tone === 'dark' ? 'text-[#111111]' : 'text-white';
  const baseClass = `font-mono text-[10px] uppercase tracking-[0.25em] opacity-40 tabular-nums select-none ${colorClass}`;

  const durationLabel =
    track && track.duration_ms > 0
      ? `${formatMicroTime(current_time_ms)} / ${formatMicroTime(track.duration_ms)}`
      : formatMicroTime(current_time_ms);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 p-8 flex flex-col justify-between">
      {/* Top Corners: Title & Artist */}
      <div className="flex items-start justify-between gap-8">
        <div className={`${baseClass} max-w-[42vw] truncate`}>
          {track?.title || 'NO ACTIVE SIGNAL'}
        </div>
        <div className={`${baseClass} max-w-[42vw] truncate text-right`}>
          {track?.artist || 'COTODAMA ENGINE'}
        </div>
      </div>

      {/* Bottom Corners: Playback Mode & Timestamp */}
      <div className="flex items-end justify-between gap-8">
        <div className={baseClass}>
          {frame.in_non_music_segment
            ? 'NON-MUSIC · SPONSORBLOCK'
            : `${is_playing ? 'PLAYING' : 'PAUSED'} · ${mode}`}
        </div>
        <div className={`${baseClass} text-right`}>{durationLabel}</div>
      </div>
    </div>
  );
};

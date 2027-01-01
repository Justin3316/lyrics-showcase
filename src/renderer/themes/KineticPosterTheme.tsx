import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DEFAULT_PALETTE, type ThemeComponentProps } from '../../shared/types';

function formatTimecode(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60)
    .toString()
    .padStart(2, '0');
  const s = (totalSec % 60).toString().padStart(2, '0');
  const cs = Math.floor((ms % 1000) / 10)
    .toString()
    .padStart(2, '0');
  return `${m}:${s}.${cs}`;
}

/**
 * Theme 2: Kinetic Poster
 * Editorial poster typography with consistent Plus Jakarta Sans / Noto Sans TC weights,
 * crisp tabular timecodes, and fluid spring transitions on every lyric switch.
 */
export const KineticPosterTheme: React.FC<ThemeComponentProps> = ({ frame }) => {
  const {
    track,
    mode,
    current_line,
    previous_lines,
    upcoming_lines,
    lines,
    active_line_index,
    line_progress,
    current_time_ms,
    overlay_mode,
  } = frame;

  const palette = track?.palette ?? DEFAULT_PALETTE;
  const prevLine = previous_lines[previous_lines.length - 1] ?? null;
  const nextLine = upcoming_lines[0] ?? null;

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none flex flex-col justify-between p-8 md:p-14 pt-20 font-sans"
      style={{
        backgroundColor: overlay_mode ? 'transparent' : palette.dominant,
      }}
    >
      {/* Subtle Editorial Color Wash */}
      {!overlay_mode && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div
            className="absolute -right-24 -top-24 w-[46vw] h-[46vw] rounded-full opacity-30 blur-3xl"
            style={{ backgroundColor: palette.accent }}
          />
          <div
            className="absolute -left-24 bottom-0 w-[40vw] h-[40vw] rounded-full opacity-25 blur-3xl"
            style={{ backgroundColor: palette.secondary }}
          />
        </div>
      )}

      {/* Top Editorial Header Strip */}
      <div className="relative z-10 flex items-end justify-between border-b border-white/20 pb-4 gap-4">
        <div className="min-w-0">
          <div className="text-xs font-medium text-white/55 truncate">
            {track?.artist || 'Lyrics Showcase'}
            {track?.album ? ` · ${track.album}` : ''}
          </div>
          <div className="text-xl md:text-2xl font-bold tracking-[-0.02em] text-white truncate mt-0.5">
            {track?.title || '等待播放音源'}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-xs font-medium text-white/50">Timecode</div>
          <div
            className="text-lg md:text-xl font-semibold tabular-nums tracking-tight"
            style={{ color: palette.accent }}
          >
            {formatTimecode(current_time_ms)}
          </div>
        </div>
      </div>

      {/* Center Kinetic Typography Stage */}
      <div className="relative z-10 flex-1 flex flex-col justify-center py-6 overflow-hidden">
        {mode === 'synced' && (
          <div className="space-y-5">
            {/* Ghosted previous line */}
            <div className="h-8 overflow-hidden">
              {prevLine && (
                <motion.p
                  key={`prev-${prevLine.index}`}
                  initial={{ opacity: 0.45, y: 12 }}
                  animate={{ opacity: 0.28, y: 0 }}
                  className="text-xl md:text-2xl font-semibold tracking-[-0.015em] text-white truncate"
                >
                  {prevLine.text}
                </motion.p>
              )}
            </div>

            {/* Hero active poster line */}
            <AnimatePresence mode="wait">
              <motion.div
                key={current_line ? current_line.index : 'poster-idle'}
                initial={{ opacity: 0, y: 38, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -32, scale: 1.02 }}
                transition={{
                  type: 'spring',
                  stiffness: 260,
                  damping: 24,
                  mass: 0.85,
                }}
                className="will-change-transform"
              >
                <h2 className="text-4xl sm:text-6xl md:text-7xl font-extrabold leading-[1.08] tracking-[-0.03em] text-white drop-shadow-[0_10px_28px_rgba(0,0,0,0.38)] break-words">
                  {current_line?.text || (track ? track.title : '開始播放音樂')}
                </h2>
              </motion.div>
            </AnimatePresence>

            {/* Next line teaser */}
            <div className="pt-2">
              {nextLine && (
                <p
                  className="text-lg md:text-2xl font-semibold tracking-[-0.01em] truncate opacity-70"
                  style={{ color: palette.accent }}
                >
                  {nextLine.text}
                </p>
              )}
            </div>
          </div>
        )}

        {mode === 'plain' && (
          <div className="h-full max-h-[60vh] overflow-y-auto no-scrollbar space-y-3.5 pr-2">
            {lines.map((line) => (
              <p
                key={line.index}
                className="text-2xl md:text-4xl font-bold tracking-[-0.02em] text-white/90 leading-snug"
              >
                {line.text || '\u00A0'}
              </p>
            ))}
          </div>
        )}

        {mode === 'ambient' && (
          <div className="flex flex-col md:flex-row items-center gap-8">
            {track?.cover_url && (
              <img
                src={track.cover_url}
                alt={track.title}
                className="w-48 h-48 md:w-56 md:h-56 rounded-2xl object-cover border border-white/20 shadow-2xl"
              />
            )}
            <div>
              <p className="text-5xl md:text-7xl font-extrabold leading-tight tracking-[-0.03em] text-white">
                {track?.title || '純視覺氛圍模式'}
              </p>
              <p
                className="mt-3 text-xl md:text-2xl font-semibold"
                style={{ color: palette.accent }}
              >
                {track?.artist || '等待系統音源輸入'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sweeping Line Progress Rule */}
      <div className="relative z-10 border-t border-white/20 pt-4 flex items-center justify-between gap-6">
        <div className="text-xs font-medium tabular-nums text-white/55 shrink-0">
          {active_line_index >= 0 ? String(active_line_index + 1).padStart(2, '0') : '--'} /{' '}
          {String(lines.length).padStart(2, '0')}
        </div>

        <div className="flex-1 h-1 bg-white/15 rounded-full overflow-hidden">
          <div
            className="h-full transition-[width] duration-75"
            style={{
              width: `${mode === 'synced' ? line_progress * 100 : 100}%`,
              backgroundColor: palette.accent,
            }}
          />
        </div>

        <div className="text-xs font-medium text-white/55 shrink-0">
          {frame.is_playing ? '播放中' : '已暫停'}
        </div>
      </div>
    </div>
  );
};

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
 * Theme 3: Kinetic Poster
 * Editorial Swiss-poster typography with bold display weights,
 * high-impact displacement & scale transitions on every lyric switch.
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
      className="relative w-full h-full overflow-hidden select-none flex flex-col justify-between p-8 md:p-12 pt-16"
      style={{
        backgroundColor: overlay_mode ? 'transparent' : palette.dominant,
      }}
    >
      {/* Graphic Poster Grid & Bold Accent Shapes */}
      {!overlay_mode && (
        <div className="absolute inset-0 pointer-events-none overflow-hidden">
          <div
            className="absolute -right-24 -top-24 w-[46vw] h-[46vw] rounded-full opacity-35 blur-3xl"
            style={{ backgroundColor: palette.accent }}
          />
          <div
            className="absolute -left-24 bottom-0 w-[40vw] h-[40vw] rounded-full opacity-30 blur-3xl"
            style={{ backgroundColor: palette.secondary }}
          />
          <div
            className="absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
              backgroundSize: '64px 64px',
            }}
          />
        </div>
      )}

      {/* Top Editorial Header Strip */}
      <div className="relative z-10 flex items-start justify-between border-b border-white/25 pb-4 gap-4">
        <div className="min-w-0">
          <div className="text-[11px] font-mono uppercase tracking-[0.25em] text-white/60">
            ISSUE // {track?.source?.toUpperCase() || 'STANDBY'}
          </div>
          <div className="text-lg md:text-2xl font-black uppercase tracking-tight text-white truncate">
            {track?.title || 'NO SIGNAL'}
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-white/60">
            {track?.artist || 'LYRICS SHOWCASE'}
          </div>
          <div
            className="text-lg md:text-xl font-mono font-bold"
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
                  animate={{ opacity: 0.25, y: 0 }}
                  className="text-xl md:text-2xl font-semibold uppercase tracking-tight text-white truncate"
                >
                  {prevLine.text}
                </motion.p>
              )}
            </div>

            {/* Hero active poster line */}
            <AnimatePresence mode="wait">
              <motion.div
                key={current_line ? current_line.index : 'poster-idle'}
                initial={{ opacity: 0, y: 42, skewY: 2, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, skewY: 0, scale: 1 }}
                exit={{ opacity: 0, y: -36, skewY: -2, scale: 1.03 }}
                transition={{
                  type: 'spring',
                  stiffness: 260,
                  damping: 22,
                  mass: 0.8,
                }}
                className="will-change-transform"
              >
                <h2 className="font-display text-4xl sm:text-6xl md:text-7xl font-black leading-[1.03] tracking-tight text-white drop-shadow-[0_10px_28px_rgba(0,0,0,0.45)] break-words">
                  {current_line?.text || (track ? track.title : 'PLAY SOMETHING LOUD')}
                </h2>
              </motion.div>
            </AnimatePresence>

            {/* Next line teaser */}
            <div className="pt-2">
              {nextLine && (
                <p
                  className="text-lg md:text-2xl font-bold tracking-tight truncate opacity-60"
                  style={{ color: palette.accent }}
                >
                  → {nextLine.text}
                </p>
              )}
            </div>
          </div>
        )}

        {mode === 'plain' && (
          <div className="h-full max-h-[60vh] overflow-y-auto no-scrollbar space-y-3 pr-2">
            {lines.map((line) => (
              <p
                key={line.index}
                className="font-display text-2xl md:text-4xl font-extrabold tracking-tight text-white/90 leading-tight"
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
                className="w-48 h-48 md:w-56 md:h-56 object-cover border-2 border-white/30 shadow-2xl"
              />
            )}
            <div>
              <p className="font-display text-5xl md:text-7xl font-black leading-none tracking-tighter text-white">
                {track?.title || 'AMBIENT MODE'}
              </p>
              <p
                className="mt-3 text-xl md:text-2xl font-mono font-bold uppercase"
                style={{ color: palette.accent }}
              >
                {track?.artist || 'WAITING FOR AUDIO SOURCE'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sweeping Line Progress Rule */}
      <div className="relative z-10 border-t border-white/25 pt-4 flex items-center justify-between gap-6">
        <div className="text-xs font-mono text-white/60 shrink-0">
          LINE {active_line_index >= 0 ? String(active_line_index + 1).padStart(2, '0') : '--'} /{' '}
          {String(lines.length).padStart(2, '0')}
        </div>

        <div className="flex-1 h-2 bg-white/15 overflow-hidden">
          <div
            className="h-full transition-[width] duration-75"
            style={{
              width: `${mode === 'synced' ? line_progress * 100 : 100}%`,
              backgroundColor: palette.accent,
            }}
          />
        </div>

        <div className="text-xs font-mono uppercase tracking-wider text-white/60 shrink-0">
          {frame.is_playing ? 'PLAYING' : 'PAUSED'}
        </div>
      </div>
    </div>
  );
};

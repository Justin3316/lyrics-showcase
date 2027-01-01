import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DEFAULT_PALETTE, type LyricLine, type ThemeComponentProps } from '../../shared/types';

function KaraokeSweepLine({
  line,
  effectiveTimeMs,
  lineProgress,
  highlightColor,
}: {
  line: LyricLine;
  effectiveTimeMs: number;
  lineProgress: number;
  highlightColor: string;
}) {
  if (line.words && line.words.length > 0) {
    return (
      <span className="inline-flex flex-wrap justify-center gap-x-2.5">
        {line.words.map((word, idx) => {
          const span = Math.max(50, word.end_ms - word.start_ms);
          const wp = Math.max(0, Math.min(1, (effectiveTimeMs - word.start_ms) / span));
          return (
            <span key={`${line.index}-w-${idx}`} className="relative inline-block">
              <span
                className="text-white/95"
                style={{
                  WebkitTextStroke: '2px rgba(0,0,0,0.92)',
                  paintOrder: 'stroke fill',
                  textShadow: '0 4px 14px rgba(0,0,0,0.95)',
                }}
              >
                {word.text}
              </span>
              <span
                aria-hidden
                className="absolute inset-0 overflow-hidden whitespace-nowrap pointer-events-none"
                style={{
                  width: `${wp * 100}%`,
                  color: highlightColor,
                  WebkitTextStroke: '2px rgba(0,0,0,0.92)',
                  paintOrder: 'stroke fill',
                  filter: `drop-shadow(0 0 10px ${highlightColor}cc)`,
                }}
              >
                {word.text}
              </span>
            </span>
          );
        })}
      </span>
    );
  }

  return (
    <span className="relative inline-block">
      <span
        className="text-white/95"
        style={{
          WebkitTextStroke: '2px rgba(0,0,0,0.92)',
          paintOrder: 'stroke fill',
          textShadow: '0 4px 14px rgba(0,0,0,0.95)',
        }}
      >
        {line.text || '♪'}
      </span>
      <span
        aria-hidden
        className="absolute inset-0 overflow-hidden whitespace-nowrap pointer-events-none"
        style={{
          width: `${lineProgress * 100}%`,
          color: highlightColor,
          WebkitTextStroke: '2px rgba(0,0,0,0.92)',
          paintOrder: 'stroke fill',
          filter: `drop-shadow(0 0 12px ${highlightColor}cc)`,
        }}
      >
        {line.text || '♪'}
      </span>
    </span>
  );
}

/**
 * Theme 2: Retro MV / Karaoke
 * Broadcast-style bottom-centered subtitle bar with bold high-contrast outlines,
 * progressive karaoke sweep highlight, and full transparent Overlay support.
 */
export const RetroMVTheme: React.FC<ThemeComponentProps> = ({ frame }) => {
  const {
    track,
    mode,
    current_line,
    upcoming_lines,
    lines,
    line_progress,
    current_time_ms,
    offset_ms,
    overlay_mode,
  } = frame;

  const palette = track?.palette ?? DEFAULT_PALETTE;
  const effectiveTimeMs = Math.max(0, current_time_ms + offset_ms);
  const nextLine = upcoming_lines[0] ?? null;
  const highlightColor = '#fde047'; // Classic broadcast karaoke gold

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none flex flex-col justify-between"
      style={{
        backgroundColor: overlay_mode ? 'transparent' : '#09090b',
      }}
    >
      {/* Retro Broadcast Backdrop (hidden in transparent Overlay mode) */}
      {!overlay_mode && (
        <div className="absolute inset-0 pointer-events-none">
          {track?.cover_url ? (
            <img
              src={track.cover_url}
              alt=""
              className="w-full h-full object-cover opacity-35 scale-105 blur-sm"
            />
          ) : (
            <div
              className="w-full h-full opacity-60"
              style={{
                background: `radial-gradient(circle at 50% 35%, ${palette.secondary}, #050507 78%)`,
              }}
            />
          )}
          {/* Subtle CRT scanlines + vignette */}
          <div
            className="absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(0,0,0,0.65) 0px, rgba(0,0,0,0.65) 1px, transparent 1px, transparent 3px)',
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/55" />
        </div>
      )}

      {/* Top Broadcast Bug (hidden in compact overlay if desired, kept subtle) */}
      <div className="relative z-10 px-8 pt-14 flex items-center justify-between">
        {!overlay_mode && track && (
          <div className="flex items-center gap-3 px-3.5 py-2 rounded-lg bg-black/55 border border-white/15 backdrop-blur-md">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            <div className="leading-tight">
              <div className="text-xs font-mono tracking-widest uppercase text-amber-300">
                ON AIR • MV SUBTITLE
              </div>
              <div className="text-sm font-bold text-white">
                {track.title} — <span className="text-white/75 font-normal">{track.artist}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Subtitle Area */}
      <div className="relative z-10 w-full px-8 pb-12 flex flex-col items-center justify-end">
        {mode === 'synced' && (
          <div className="w-full max-w-5xl text-center space-y-3">
            <AnimatePresence mode="wait">
              <motion.div
                key={current_line ? current_line.index : 'waiting'}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className="text-3xl sm:text-4xl md:text-5xl font-black tracking-wide leading-tight"
              >
                {current_line ? (
                  <KaraokeSweepLine
                    line={current_line}
                    effectiveTimeMs={effectiveTimeMs}
                    lineProgress={line_progress}
                    highlightColor={highlightColor}
                  />
                ) : (
                  <span
                    className="text-white/85"
                    style={{
                      WebkitTextStroke: '1.5px rgba(0,0,0,0.9)',
                      paintOrder: 'stroke fill',
                    }}
                  >
                    ♪ {track?.title || '等待音樂訊號…'} ♪
                  </span>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Preview of upcoming line */}
            {nextLine && (
              <p
                className="text-lg sm:text-xl md:text-2xl font-bold text-white/70 tracking-wide truncate"
                style={{
                  WebkitTextStroke: '1.2px rgba(0,0,0,0.88)',
                  paintOrder: 'stroke fill',
                  textShadow: '0 2px 8px rgba(0,0,0,0.9)',
                }}
              >
                {nextLine.text}
              </p>
            )}
          </div>
        )}

        {mode === 'plain' && (
          <div className="w-full max-w-3xl max-h-[65vh] overflow-y-auto no-scrollbar rounded-2xl bg-black/70 border border-white/15 backdrop-blur-md p-6 text-center space-y-3">
            <div className="text-xs font-mono uppercase tracking-widest text-amber-300">
              STATIC LYRICS
            </div>
            {lines.map((line) => (
              <p key={line.index} className="text-xl font-bold text-white/90">
                {line.text || '\u00A0'}
              </p>
            ))}
          </div>
        )}

        {mode === 'ambient' && (
          <div className="text-center pb-6">
            <p
              className="text-2xl md:text-3xl font-black text-white"
              style={{
                WebkitTextStroke: '1.5px rgba(0,0,0,0.92)',
                paintOrder: 'stroke fill',
              }}
            >
              {track ? `♪ ${track.artist} — ${track.title} ♪` : '♪ 等待音源播放 ♪'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { DEFAULT_PALETTE, type LyricLine, type ThemeComponentProps } from '../../shared/types';

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function renderActiveLineText(
  line: LyricLine,
  effectiveTimeMs: number,
  lineProgress: number,
  accentColor: string,
): React.ReactNode {
  if (line.words && line.words.length > 0) {
    return (
      <span className="inline-flex flex-wrap gap-x-2">
        {line.words.map((word, idx) => {
          const span = Math.max(60, word.end_ms - word.start_ms);
          const progress = Math.max(0, Math.min(1, (effectiveTimeMs - word.start_ms) / span));
          const isLit = progress > 0;
          return (
            <span
              key={`${line.index}-${idx}`}
              className="relative inline-block transition-transform duration-150"
              style={{
                transform: isLit && progress < 1 ? 'translateY(-2px)' : 'translateY(0)',
                backgroundImage: `linear-gradient(90deg, #ffffff ${progress * 100}%, rgba(255,255,255,0.34) ${progress * 100}%)`,
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter:
                  isLit && progress < 1
                    ? `drop-shadow(0 0 18px ${accentColor}99)`
                    : 'none',
              }}
            >
              {word.text}
            </span>
          );
        })}
      </span>
    );
  }

  return (
    <span
      style={{
        backgroundImage: `linear-gradient(90deg, #ffffff ${Math.min(100, lineProgress * 100 + 8)}%, rgba(255,255,255,0.45) ${Math.min(100, lineProgress * 100 + 24)}%)`,
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
      }}
    >
      {line.text || '♪'}
    </span>
  );
}

/**
 * Theme 1: Liquid Album Glass
 * Dynamic animated mesh gradient + frosted glass pulled from album art palette,
 * paired with Apple Music-style depth-of-field focused scrolling lyrics.
 */
export const LiquidGlassTheme: React.FC<ThemeComponentProps> = ({ frame }) => {
  const { track, mode, lines, active_line_index, line_progress, current_time_ms, offset_ms } =
    frame;
  const palette = track?.palette ?? DEFAULT_PALETTE;
  const effectiveTimeMs = Math.max(0, current_time_ms + offset_ms);

  const lineRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (mode !== 'synced' || active_line_index < 0) return;
    const node = lineRefs.current.get(active_line_index);
    if (node) {
      node.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [active_line_index, mode]);

  const progressRatio =
    track && track.duration_ms > 0 ? Math.min(1, current_time_ms / track.duration_ms) : 0;

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none text-white"
      style={{
        backgroundColor: frame.overlay_mode ? 'transparent' : '#09090b',
      }}
    >
      {/* Dynamic Liquid Mesh Gradient Backdrop */}
      {!frame.overlay_mode && (
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <motion.div
            className="absolute -inset-[25%] opacity-85 blur-[110px]"
            animate={{
              rotate: [0, 12, -8, 0],
              scale: [1, 1.08, 0.96, 1],
            }}
            transition={{
              duration: 24,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            style={{
              background: `
                radial-gradient(circle at 22% 25%, ${palette.accent}aa 0%, transparent 52%),
                radial-gradient(circle at 80% 72%, ${palette.secondary}dd 0%, transparent 56%),
                radial-gradient(circle at 48% 50%, ${palette.dominant}ff 0%, #09090b 82%)
              `,
            }}
          />
          {track?.cover_url && (
            <img
              src={track.cover_url}
              alt=""
              className="absolute inset-0 w-full h-full object-cover opacity-20 scale-125 blur-3xl mix-blend-screen"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/15 to-black/55" />
        </div>
      )}

      {/* Main Showcase Layout */}
      <div className="relative z-10 h-full w-full grid grid-cols-1 md:grid-cols-12 gap-8 px-8 md:px-14 pt-16 pb-10 items-center">
        {/* Left: Album Art & Track Card */}
        <div
          className={`flex flex-col items-center md:items-start justify-center ${
            mode === 'ambient' ? 'md:col-span-12 items-center text-center' : 'md:col-span-4'
          }`}
        >
          <motion.div
            layout
            className={`relative rounded-3xl overflow-hidden shadow-[0_28px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/20 backdrop-blur-2xl bg-white/5 ${
              mode === 'ambient' ? 'w-72 h-72 md:w-80 md:h-80' : 'w-48 h-48 md:w-64 md:h-64'
            }`}
            animate={{
              scale: frame.is_playing ? 1 : 0.94,
            }}
            transition={{ type: 'spring', stiffness: 180, damping: 24 }}
          >
            {track?.cover_url ? (
              <img
                src={track.cover_url}
                alt={track.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div
                className="w-full h-full flex items-center justify-center text-5xl font-bold text-white/70"
                style={{
                  background: `linear-gradient(135deg, ${palette.dominant}, ${palette.accent})`,
                }}
              >
                ♪
              </div>
            )}
          </motion.div>

          <div
            className={`mt-6 max-w-sm w-full ${
              mode === 'ambient' ? 'text-center' : 'text-center md:text-left'
            }`}
          >
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-white drop-shadow-sm truncate">
              {track?.title || '等待播放音樂…'}
            </h1>
            <p className="mt-1 text-base text-white/75 font-medium truncate">
              {track?.artist || '開啟 YouTube / Spotify / Apple Music 或啟用 Demo'}
            </p>
            {track?.album && (
              <p className="mt-0.5 text-xs text-white/45 truncate">{track.album}</p>
            )}

            {/* Playback Progress Bar */}
            {track && track.duration_ms > 0 && (
              <div className="mt-5 w-full">
                <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden backdrop-blur-md">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      width: `${progressRatio * 100}%`,
                      backgroundColor: palette.accent,
                      boxShadow: `0 0 12px ${palette.accent}`,
                    }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-[11px] font-medium tabular-nums text-white/55">
                  <span>{formatTime(current_time_ms)}</span>
                  <span>{formatTime(track.duration_ms)}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Depth-of-Field Lyrics Pane */}
        {mode !== 'ambient' && (
          <div className="md:col-span-8 h-full max-h-[78vh] relative overflow-hidden">
            {/* Soft vertical mask */}
            <div
              className="h-full overflow-y-auto no-scrollbar py-[32vh] px-2 md:px-6 space-y-6"
              style={{
                maskImage:
                  'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent 0%, black 18%, black 82%, transparent 100%)',
              }}
            >
              {mode === 'synced' ? (
                lines.map((line) => {
                  const distance =
                    active_line_index < 0
                      ? Math.abs(line.index)
                      : Math.abs(line.index - active_line_index);
                  const isActive = line.index === active_line_index;
                  const isPast = active_line_index >= 0 && line.index < active_line_index;
                  const blurPx = isActive ? 0 : Math.min(5, distance * 1.15);
                  const opacity = isActive
                    ? 1
                    : Math.max(0.18, isPast ? 0.32 - distance * 0.05 : 0.52 - distance * 0.09);

                  return (
                    <motion.div
                      key={line.index}
                      ref={(el) => {
                        if (el) lineRefs.current.set(line.index, el);
                        else lineRefs.current.delete(line.index);
                      }}
                      animate={{
                        scale: isActive ? 1.03 : 0.96,
                        opacity,
                        x: isActive ? 6 : 0,
                      }}
                      transition={{ type: 'spring', stiffness: 240, damping: 28 }}
                      style={{
                        filter: `blur(${blurPx}px)`,
                      }}
                      className="origin-left"
                    >
                      <p
                        className={`font-bold leading-snug tracking-tight ${
                          isActive
                            ? 'text-3xl md:text-5xl text-white'
                            : 'text-2xl md:text-3xl text-white/80'
                        }`}
                      >
                        {isActive
                          ? renderActiveLineText(line, effectiveTimeMs, line_progress, palette.accent)
                          : line.text || '♪'}
                      </p>
                    </motion.div>
                  );
                })
              ) : (
                /* Plain Lyrics Graceful Degradation */
                <div className="space-y-4 py-8">
                  <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs text-white/75 mb-4">
                    純文字歌詞模式（可手動捲動）
                  </div>
                  {lines.map((line) => (
                    <p
                      key={line.index}
                      className="text-xl md:text-2xl font-medium text-white/85 leading-relaxed"
                    >
                      {line.text || '\u00A0'}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

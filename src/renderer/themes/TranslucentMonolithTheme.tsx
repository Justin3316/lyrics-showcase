import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DEFAULT_PALETTE, type ThemeComponentProps } from '../../shared/types';
import {
  CINEMA_EASE,
  CornerMicroMetadata,
  resolvePosterFocalLine,
  TactileGrainOverlay,
} from './cotodamaShared';

/**
 * Theme 3: Translucent Monolith (Frosted Acrylic Speaker)
 * - Ultra-minimal frosted glass acrylic slab (`backdrop-blur-3xl`) for transparent overlay mode
 * - Razor-thin `1px solid rgba(255,255,255,0.12)` inner edge
 * - Crisp, wide-tracked medium sans-serif with soft white drop-shadow for universal readability
 * - Smooth cinema cross-dissolve + delicate `1px` horizontal progress hairline at bottom edge
 */
export const TranslucentMonolithTheme: React.FC<ThemeComponentProps> = ({ frame }) => {
  const palette = frame.track?.palette ?? DEFAULT_PALETTE;
  const focal = resolvePosterFocalLine(frame);

  const hairlineProgress =
    frame.mode === 'synced'
      ? frame.line_progress
      : frame.track && frame.track.duration_ms > 0
        ? Math.min(1, frame.current_time_ms / frame.track.duration_ms)
        : 0;

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none backdrop-blur-3xl flex items-center justify-center"
      style={{
        backgroundColor: frame.overlay_mode
          ? 'rgba(14, 15, 18, 0.24)'
          : 'rgba(14, 15, 18, 0.86)',
      }}
    >
      {/* Faint ambient acrylic refraction when running in non-overlay window mode */}
      {!frame.overlay_mode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.09] blur-[120px]"
          style={{
            background: `radial-gradient(circle at 50% 45%, ${palette.accent} 0%, transparent 68%)`,
          }}
        />
      )}

      {/* Razor-thin 1px solid rgba(255,255,255,0.12) inner acrylic edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20"
        style={{
          border: '1px solid rgba(255, 255, 255, 0.12)',
        }}
      />

      {/* Subtle fixed SVG tactile grain overlay */}
      <TactileGrainOverlay />

      {/* Pinned 10px uppercase monospace corner micro-metadata */}
      <CornerMicroMetadata frame={frame} tone="light" />

      {/* Centered Wide-Tracked Frosted Acrylic Typography (65%+ negative space) */}
      <div className="relative z-10 w-full h-full flex items-center justify-center px-14 md:px-28 py-24">
        <AnimatePresence mode="popLayout">
          <motion.div
            key={focal.key}
            initial={{
              opacity: 0,
              y: 12,
              filter: 'blur(8px)',
            }}
            animate={{
              opacity: 1,
              y: 0,
              filter: 'blur(0px)',
            }}
            exit={{
              opacity: 0,
              y: -10,
              filter: 'blur(8px)',
            }}
            transition={{
              duration: 0.78,
              ease: CINEMA_EASE,
            }}
            className="max-w-4xl text-center will-change-transform"
          >
            <p
              className="font-sans font-medium text-2xl sm:text-4xl md:text-[2.65rem] text-white/95 tracking-[0.14em] sm:tracking-[0.18em] leading-[1.6] text-balance"
              style={{
                textShadow:
                  '0 0 24px rgba(255, 255, 255, 0.26), 0 2px 14px rgba(0, 0, 0, 0.42)',
              }}
            >
              {focal.text}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Delicate 1px horizontal progress hairline gliding along the bottom edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-px bg-white/[0.06]"
      >
        <div
          className="h-px bg-white/55 transition-[width] duration-75 ease-linear"
          style={{
            width: `${Math.max(0, Math.min(100, hairlineProgress * 100))}%`,
            boxShadow: '0 0 8px rgba(255, 255, 255, 0.45)',
          }}
        />
      </div>
    </div>
  );
};

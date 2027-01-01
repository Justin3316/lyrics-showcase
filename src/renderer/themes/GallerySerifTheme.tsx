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
 * Theme 1: Gallery Serif (COTODAMA Calm / Ballad)
 * - Deep warm obsidian (#0A0A0C) canvas with max 12% opacity slow-drifting album glow
 * - Centered Cormorant Garamond + Noto Serif TC (font-light)
 * - Soft blur(10px) -> blur(0px) + y: 16 -> 0 entrance, gentle 1.0 -> 1.04 active breath,
 *   outgoing soft blur dissolution
 * - Supports vertical writing mode (`writing-mode: vertical-rl`) for CJK lyrics
 */
export const GallerySerifTheme: React.FC<ThemeComponentProps> = ({ frame }) => {
  const palette = frame.track?.palette ?? DEFAULT_PALETTE;
  const isVertical = Boolean(frame.vertical_writing);
  const focal = resolvePosterFocalLine(frame);
  const activeScale = frame.mode === 'synced' ? 1 + frame.line_progress * 0.04 : 1.02;

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none flex items-center justify-center"
      style={{
        backgroundColor: frame.overlay_mode ? 'transparent' : '#0A0A0C',
      }}
    >
      {/* Barely perceptible slow-moving radial glow sampled from album cover (max 12% opacity) */}
      {!frame.overlay_mode && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[20%] blur-[140px]"
          style={{
            opacity: 0.11,
            background: `radial-gradient(circle at 50% 50%, ${palette.accent} 0%, ${palette.dominant} 42%, transparent 72%)`,
          }}
          animate={{
            x: ['-4%', '5%', '-2%', '-4%'],
            y: ['-3%', '4%', '-5%', '-3%'],
            scale: [1, 1.08, 0.96, 1],
          }}
          transition={{
            duration: 30,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      )}

      {/* Subtle fixed SVG tactile grain overlay */}
      <TactileGrainOverlay />

      {/* Pinned 10px uppercase monospace corner micro-metadata */}
      <CornerMicroMetadata frame={frame} tone="light" />

      {/* Gallery Focal Stage (65%+ negative space) */}
      <div className="relative z-10 w-full h-full flex items-center justify-center px-14 md:px-28 py-24">
        <AnimatePresence mode="popLayout">
          <motion.div
            key={`${focal.key}-${isVertical ? 'v' : 'h'}`}
            initial={{
              opacity: 0,
              y: isVertical ? 0 : 16,
              x: isVertical ? 16 : 0,
              filter: 'blur(10px)',
            }}
            animate={{
              opacity: 1,
              y: 0,
              x: 0,
              filter: 'blur(0px)',
            }}
            exit={{
              opacity: 0,
              y: isVertical ? 0 : -12,
              x: isVertical ? -12 : 0,
              filter: 'blur(12px)',
            }}
            transition={{
              duration: 0.92,
              ease: CINEMA_EASE,
            }}
            className="flex items-center justify-center will-change-transform"
          >
            <div
              className="transition-transform duration-150 ease-out will-change-transform"
              style={{
                transform: `scale(${activeScale.toFixed(4)})`,
              }}
            >
              {isVertical ? (
                <p className="vertical-rl font-serif font-light text-3xl sm:text-4xl md:text-5xl text-[#F3EFE6]/95 tracking-[0.18em] leading-[2.15] max-h-[58vh]">
                  {focal.text}
                </p>
              ) : (
                <p className="font-serif font-light text-center text-3xl sm:text-5xl md:text-6xl lg:text-[4rem] text-[#F3EFE6]/95 tracking-[0.03em] leading-[1.42] max-w-4xl text-balance">
                  {focal.text}
                </p>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

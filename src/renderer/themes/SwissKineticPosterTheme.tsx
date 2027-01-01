import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ThemeComponentProps } from '../../shared/types';
import {
  CINEMA_EASE,
  CornerMicroMetadata,
  resolvePosterFocalLine,
  TactileGrainOverlay,
} from './cotodamaShared';

/**
 * Tokenizes a lyric line into words (for Latin/spaced scripts) or rhythmic 2-char units (for CJK)
 * so every phrase gets a sharp masked word-by-word clip reveal.
 */
function tokenizeForMaskedReveal(text: string): Array<{ text: string; trailingSpace: boolean }> {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (/\s/.test(trimmed)) {
    const parts = trimmed.split(/\s+/);
    return parts.map((word, idx) => ({
      text: word,
      trailingSpace: idx < parts.length - 1,
    }));
  }

  // CJK unspaced line: group into 1-2 character typographic beats
  const chars = Array.from(trimmed);
  if (chars.length <= 8) {
    return chars.map((ch) => ({ text: ch, trailingSpace: false }));
  }
  const tokens: Array<{ text: string; trailingSpace: boolean }> = [];
  for (let i = 0; i < chars.length; i += 2) {
    tokens.push({
      text: chars.slice(i, i + 2).join(''),
      trailingSpace: false,
    });
  }
  return tokens;
}

const containerVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.036,
    },
  },
  exit: {
    opacity: 0,
    filter: 'blur(6px)',
    transition: {
      duration: 0.28,
      ease: CINEMA_EASE,
    },
  },
};

const tokenVariants = {
  hidden: {
    y: '112%',
    opacity: 0,
    filter: 'blur(8px)',
  },
  visible: {
    y: '0%',
    opacity: 1,
    filter: 'blur(0px)',
    transition: {
      duration: 0.58,
      ease: CINEMA_EASE,
    },
  },
};

function MaskedTokenSequence({
  tokens,
  inkClass,
}: {
  tokens: Array<{ text: string; trailingSpace: boolean }>;
  inkClass: string;
}) {
  return (
    <span className="inline">
      {tokens.map((tok, i) => (
        <React.Fragment key={`${tok.text}-${i}`}>
          <span className="inline-block overflow-hidden align-bottom pb-[0.09em] -mb-[0.09em]">
            <motion.span
              variants={tokenVariants}
              className={`inline-block font-sans font-bold tracking-[-0.035em] leading-[1.05] ${inkClass} will-change-transform`}
            >
              {tok.text}
            </motion.span>
          </span>
          {tok.trailingSpace && ' '}
        </React.Fragment>
      ))}
    </span>
  );
}

/**
 * Theme 2: Swiss Kinetic Poster (COTODAMA Upbeat / Editorial)
 * - Warm gallery paper (#F4F3EF) with stark ink-black text (#111111)
 * - Single thin 1px architectural hairline border framing the viewport
 * - Asymmetric giant bold sans-serif (Inter + Noto Sans TC)
 * - Masked word-by-word clip reveals alternating across 3 choreographed alignments
 */
export const SwissKineticPosterTheme: React.FC<ThemeComponentProps> = ({ frame }) => {
  const focal = resolvePosterFocalLine(frame);
  const tokens = tokenizeForMaskedReveal(focal.text);
  const layoutMode = Math.abs(focal.index) % 3; // 0: middle-left, 1: bottom-left, 2: split

  const isOverlay = frame.overlay_mode;
  const inkClass = isOverlay ? 'text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]' : 'text-[#111111]';
  const hairlineClass = isOverlay ? 'border-white/20' : 'border-[#111111]/15';

  const midpoint = Math.ceil(tokens.length / 2);
  const firstHalf = tokens.slice(0, midpoint);
  const secondHalf = tokens.slice(midpoint);

  const alignmentClasses =
    layoutMode === 0
      ? 'justify-center items-start'
      : layoutMode === 1
        ? 'justify-end items-start pb-24 md:pb-32'
        : 'justify-center items-start';

  return (
    <div
      className="relative w-full h-full overflow-hidden select-none"
      style={{
        backgroundColor: isOverlay ? 'transparent' : '#F4F3EF',
      }}
    >
      {/* Single 1px architectural hairline border framing the viewport */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-5 z-20 border ${hairlineClass}`}
      />

      {/* Subtle fixed SVG tactile grain overlay */}
      <TactileGrainOverlay />

      {/* Pinned 10px uppercase monospace corner micro-metadata */}
      <CornerMicroMetadata frame={frame} tone={isOverlay ? 'light' : 'dark'} />

      {/* Asymmetric Choreographed Poster Canvas (60%+ negative space) */}
      <div
        className={`relative z-10 w-full h-full flex flex-col ${alignmentClasses} px-12 sm:px-16 md:px-24 py-20`}
      >
        <AnimatePresence mode="popLayout">
          <motion.div
            key={focal.key}
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="w-full max-w-5xl"
          >
            {layoutMode === 2 && secondHalf.length > 0 ? (
              /* Split editorial composition */
              <div className="space-y-4 md:space-y-6">
                <div className="text-4xl sm:text-6xl md:text-7xl lg:text-[5rem] max-w-[82%]">
                  <MaskedTokenSequence tokens={firstHalf} inkClass={inkClass} />
                </div>
                <div
                  className={`w-16 h-px ${isOverlay ? 'bg-white/30' : 'bg-[#111111]/25'}`}
                />
                <div className="pl-10 sm:pl-20 md:pl-32 text-4xl sm:text-6xl md:text-7xl lg:text-[5rem] max-w-[92%]">
                  <MaskedTokenSequence tokens={secondHalf} inkClass={inkClass} />
                </div>
              </div>
            ) : (
              /* Asymmetric left / bottom-left editorial block */
              <div className="text-4xl sm:text-6xl md:text-7xl lg:text-[5.25rem] max-w-[84%]">
                <MaskedTokenSequence tokens={tokens} inkClass={inkClass} />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
};

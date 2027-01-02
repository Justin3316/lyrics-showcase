import { Converter, type ConverterFunction } from 'opencc-js';
import type { LyricLine, LyricsTimeline } from '../../shared/types';

const HAN_REGEX = /\p{Script=Han}/u;

let cnToHkConverter: ConverterFunction | null = null;
let twToCnConverter: ConverterFunction | null = null;
let hkToCnConverter: ConverterFunction | null = null;

function ensureConverters(): {
  cnToHk: ConverterFunction;
  twToCn: ConverterFunction;
  hkToCn: ConverterFunction;
} {
  if (!cnToHkConverter) {
    cnToHkConverter = Converter({ from: 'cn', to: 'hk' });
  }
  if (!twToCnConverter) {
    twToCnConverter = Converter({ from: 'tw', to: 'cn' });
  }
  if (!hkToCnConverter) {
    hkToCnConverter = Converter({ from: 'hk', to: 'cn' });
  }
  return {
    cnToHk: cnToHkConverter,
    twToCn: twToCnConverter,
    hkToCn: hkToCnConverter,
  };
}

/**
 * Checks whether `orig` is already a valid Taiwan/Hong Kong Traditional variant
 * of the same underlying character as `conv` (e.g. `裡` vs `裏`, `臺` vs `台`),
 * while still allowing Simplified-to-Traditional conversions like `么` -> `麼`
 * in phrases such as `什么` -> `什麼`.
 */
function isSameTraditionalVariant(
  orig: string,
  conv: string,
  twToCn: ConverterFunction,
  hkToCn: ConverterFunction,
): boolean {
  const origTwCn = twToCn(orig);
  const origHkCn = hkToCn(orig);
  const convCn = hkToCn(conv);
  return (
    (origTwCn !== orig && origTwCn === convCn) ||
    (origHkCn !== orig && origHkCn === convCn)
  );
}

/**
 * Converts Simplified Chinese text to Hong Kong Traditional Chinese (`cn -> hk`)
 * using OpenCC phrase-level disambiguation (e.g. `小丑` stays `小丑`, `很丑` -> `很醜`,
 * `头发` -> `頭髮`, `出发` -> `出發`, `皇后` -> `皇后`, `后面` -> `後面`),
 * while preserving characters that are already Traditional Chinese (TW or HK).
 */
export function toTraditionalHkPreservingTw(text: string): string {
  if (!text || !HAN_REGEX.test(text)) {
    return text;
  }

  const { cnToHk, twToCn, hkToCn } = ensureConverters();
  const converted = cnToHk(text);
  if (converted === text) {
    return text;
  }

  const origChars = Array.from(text);
  const convChars = Array.from(converted);
  if (origChars.length !== convChars.length) {
    return converted;
  }

  let changed = false;
  const merged = origChars.map((orig, i) => {
    const conv = convChars[i];
    if (orig === conv) return orig;
    if (isSameTraditionalVariant(orig, conv, twToCn, hkToCn)) {
      return orig;
    }
    changed = true;
    return conv;
  });

  return changed ? merged.join('') : text;
}

function convertLyricLine(line: LyricLine): LyricLine {
  const convertedText = toTraditionalHkPreservingTw(line.text);

  if (!line.words || line.words.length === 0) {
    if (convertedText === line.text) return line;
    return { ...line, text: convertedText };
  }

  // Convert full joined word string so OpenCC keeps full phrase context (e.g. "小" + "丑" -> "小丑")
  const joined = line.words.map((w) => w.text).join('');
  const convertedJoined = toTraditionalHkPreservingTw(joined);
  const joinedChars = Array.from(joined);
  const convertedChars = Array.from(convertedJoined);

  if (joinedChars.length !== convertedChars.length) {
    return {
      ...line,
      text: convertedText,
      words: line.words.map((w) => ({
        ...w,
        text: toTraditionalHkPreservingTw(w.text),
      })),
    };
  }

  let cursor = 0;
  const convertedWords = line.words.map((w) => {
    const len = Array.from(w.text).length;
    const slice = convertedChars.slice(cursor, cursor + len).join('');
    cursor += len;
    return slice === w.text ? w : { ...w, text: slice };
  });

  return {
    ...line,
    text: convertedText,
    words: convertedWords,
  };
}

/**
 * Produces a Traditional Chinese (HK standard, preserving TW Traditional) view of a LyricsTimeline
 * without mutating the original cached timeline.
 */
export function convertTimelineToTraditional(
  timeline: LyricsTimeline | null,
): LyricsTimeline | null {
  if (!timeline) return null;

  const lines = timeline.lines.map(convertLyricLine);
  const plainText = timeline.plain_text
    ? timeline.plain_text
        .split('\n')
        .map((row) => toTraditionalHkPreservingTw(row))
        .join('\n')
    : timeline.plain_text;

  return {
    ...timeline,
    lines,
    plain_text: plainText,
  };
}

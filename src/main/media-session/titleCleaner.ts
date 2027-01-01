export interface CleanedTrackMetadata {
  title: string;
  artist: string;
  raw_title: string;
}

const NOISE_BRACKET_PATTERNS: RegExp[] = [
  /\[[^\]]*(official|music\s*video|lyric|lyrics|audio|mv|m\/v|4k|8k|hd|hq|60\s*fps|visualizer|live|remaster|remastered|full\s*ver|ver\.|version|sub|eng|cc|動態歌詞|官方|完整版|高音質|純享版|中字|中日|羅馬拼音|歌詞)[^\]]*\]/gi,
  /\([^)]*(official|music\s*video|lyric|lyrics|audio|mv|m\/v|4k|8k|hd|hq|60\s*fps|visualizer|live|remaster|remastered|full\s*ver|ver\.|version|sub|eng|cc|動態歌詞|官方|完整版|高音質|純享版|中字|中日|羅馬拼音|歌詞)[^)]*\)/gi,
  /【[^】]*(official|music\s*video|lyric|lyrics|audio|mv|m\/v|4k|8k|hd|hq|live|動態歌詞|官方|完整版|高音質|純享版|中字|中日|羅馬拼音|歌詞)[^】]*】/gi,
  /《[^》]*(官方|完整版|MV|歌詞|高音質)[^》]*》/gi,
];

const TRAILING_NOISE_PATTERNS: RegExp[] = [
  /(?:\s+|(?<=[」』】》\])\p{Script=Han}]))(?:official\s+(?:music\s+)?video|official\s+audio|official\s+mv|lyric\s+video|lyrics?|m\/v|mv|4k|8k|hd|hq)\s*$/giu,
];

const PURE_NOISE_SEGMENT_REGEX =
  /^(?:official(?:\s+(?:music\s+)?video|\s+audio|\s+mv)?|music\s*video|lyric\s*video|lyrics?|m\/v|mv|4k|8k|hd|hq|60\s*fps|visualizer|官方(?:mv)?|完整版|動態歌詞)$/i;

const ARTIST_SUFFIX_NOISE = /\s*(?:-\s*topic|official|vevo|music\s*channel)$/i;
const FEAT_SUFFIX_REGEX = /\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i;

/**
 * Checks whether the raw title indicates a Music Video (which may have cinematic intros/outros).
 */
export function isLikelyMusicVideo(rawTitle: string): boolean {
  return /(?:\bmv\b|\bm\/v\b|music\s*video|official\s*video|官方\s*mv)/i.test(rawTitle);
}

function stripSegmentNoise(segment: string): string {
  let cleaned = segment.trim();
  for (const pattern of NOISE_BRACKET_PATTERNS) {
    cleaned = cleaned.replace(pattern, ' ');
  }
  for (const pattern of TRAILING_NOISE_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  if (PURE_NOISE_SEGMENT_REGEX.test(cleaned)) {
    return '';
  }
  return cleaned;
}

/**
 * Selects the best segment when a YouTube title uses `|`, `｜`, or `//` delimiters.
 * Handles both trailing noise ("Artist - Song | Official MV") AND leading tags
 * ("KOLOR MV | KOLOR -【進退】Official Music Video").
 */
function pickPrimarySegment(rawTitle: string): string {
  const parts = rawTitle
    .split(/\s*(?:\||｜|\/\/)\s*/)
    .map((part) => stripSegmentNoise(part))
    .filter(Boolean);

  if (parts.length === 0) return rawTitle;
  if (parts.length === 1) return parts[0];

  const scored = parts.map((seg, idx) => {
    let score = 0;
    // Prefer segments with explicit Artist - Song or CJK title brackets
    if (/\s[-–—]\s|\s[-–—][「『【《]/.test(seg)) score += 45;
    if (/[「『【《].+[」』】》]/.test(seg)) score += 35;
    // Prefer segments that subsume another shorter prefix tag (e.g. "KOLOR" inside "KOLOR -【進退】")
    const lower = seg.toLowerCase();
    for (const other of parts) {
      if (other !== seg && lower.includes(other.toLowerCase()) && seg.length > other.length) {
        score += 30;
      }
    }
    // Slight preference for more informative length & earlier tie-break
    score += Math.min(20, seg.length);
    score -= idx * 2;
    return { seg, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].seg;
}

/**
 * Cleans noisy streaming / YouTube titles (e.g. "[Official MV]", "(Lyrics)", "4K", "【動態歌詞】")
 * and extracts Artist / Title pairs when browsers bundle both into the title field.
 */
export function cleanTrackMetadata(rawTitle: string, rawArtist: string): CleanedTrackMetadata {
  const originalTitle = (rawTitle ?? '').trim();
  let title = originalTitle;
  let artist = (rawArtist ?? '').trim();

  // Strip browser / YouTube tab suffixes
  title = title.replace(/\s*-\s*YouTube(?:\s+Music)?$/i, '').trim();

  // Choose the primary song segment across `|` / `//` separators without losing leading-tag titles
  title = pickPrimarySegment(title);
  title = stripSegmentNoise(title);

  // Clean artist suffixes like "YOASOBI - Topic" or "TaylorSwiftVEVO"
  artist = artist.replace(ARTIST_SUFFIX_NOISE, '').trim();
  artist = artist.replace(/\s*VEVO$/i, '').trim();

  // Handle "<Song> MV by <Artist>" / "<Song> by <Artist>" pattern (e.g. "時差 MV by KOLOR feat. Evelyn Choi")
  const mvByMatch = title.match(/^(.+?)\s+(?:(?:official\s+)?(?:music\s*video|m\/v|mv)\s+)?by\s+(.+)$/i);
  if (mvByMatch) {
    const songPart = mvByMatch[1].trim();
    const artistPart = mvByMatch[2].replace(FEAT_SUFFIX_REGEX, '').trim();
    if (songPart && artistPart && (!artist || isLikelyGenericChannel(artist, artistPart))) {
      title = songPart;
      artist = artistPart;
    }
  }

  // Strip trailing "feat. ..." from title if still present
  title = title.replace(FEAT_SUFFIX_REGEX, '').trim();

  // If title follows "Artist - Song" or "Artist -【Song】" (common on YouTube)
  const dashSplit = title.match(/^(.+?)(?:\s+[-–—]\s+|\s+[-–—](?=[「『【《"']))(.+)$/);
  if (dashSplit) {
    const left = dashSplit[1].trim();
    const right = dashSplit[2].trim();
    if (!artist || isLikelyGenericChannel(artist, left)) {
      artist = left;
      title = right;
    } else if (left.toLowerCase() === artist.toLowerCase()) {
      // Avoid duplicating artist in title
      title = right;
    }
  }

  // Handle CJK quotation pattern: Artist「Song」, Artist『Song』, or Artist【Song】
  const cjkQuoteMatch = title.match(/^(.+?)\s*[「『【](.+?)[」』】]$/);
  if (cjkQuoteMatch) {
    const left = cjkQuoteMatch[1].trim();
    const inside = cjkQuoteMatch[2].trim();
    if (!artist || isLikelyGenericChannel(artist, left)) {
      artist = left;
      title = inside;
    } else if (left.toLowerCase() === artist.toLowerCase()) {
      title = inside;
    }
  }

  // Clean leftover stray quotes / separators
  title = title
    .replace(/^["'「『《【]+|["'」』》】]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    title: title || originalTitle,
    artist,
    raw_title: originalTitle,
  };
}

function isLikelyGenericChannel(artist: string, extractedArtist: string): boolean {
  const lower = artist.toLowerCase();
  if (
    lower.includes('youtube') ||
    lower.includes('lyrics') ||
    lower.includes('music') ||
    lower.includes('channel') ||
    lower.includes('tv') ||
    lower.includes('official') ||
    lower.includes('records')
  ) {
    return true;
  }
  return lower.includes(extractedArtist.toLowerCase()) && extractedArtist.length >= 2;
}

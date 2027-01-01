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
  /\s*\|\s*.*$/g,
  /\s*\/\/\s*.*$/g,
  /(?:\s+|(?<=[」』】》\])]))(?:official\s+(?:music\s+)?video|official\s+audio|official\s+mv|lyric\s+video|lyrics?|m\/v|mv|4k|8k|hd|hq)\s*$/gi,
];

const ARTIST_SUFFIX_NOISE = /\s*(?:-\s*topic|official|vevo|music\s*channel)$/i;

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

  // Strip noisy bracketed annotations
  for (const pattern of NOISE_BRACKET_PATTERNS) {
    title = title.replace(pattern, ' ');
  }

  for (const pattern of TRAILING_NOISE_PATTERNS) {
    title = title.replace(pattern, '');
  }

  title = title.replace(/\s+/g, ' ').trim();

  // Clean artist suffixes like "YOASOBI - Topic" or "TaylorSwiftVEVO"
  artist = artist.replace(ARTIST_SUFFIX_NOISE, '').trim();
  artist = artist.replace(/\s*VEVO$/i, '').trim();

  // If title follows "Artist - Song" (common on YouTube) and artist is empty or looks like a channel name
  const dashSplit = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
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

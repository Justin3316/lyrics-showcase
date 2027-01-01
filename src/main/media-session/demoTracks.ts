import { parseLrc } from '../../pipeline/parser';
import { buildTrackId, type LyricsTimeline, type TrackInfo } from '../../shared/types';

function makeSvgCover(
  primary: string,
  secondary: string,
  accent: string,
  title: string,
  subtitle: string,
): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${primary}" />
        <stop offset="55%" stop-color="${secondary}" />
        <stop offset="100%" stop-color="#09090b" />
      </linearGradient>
      <radialGradient id="orb" cx="72%" cy="28%" r="48%">
        <stop offset="0%" stop-color="${accent}" stop-opacity="0.95" />
        <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="512" height="512" fill="url(#bg)" />
    <circle cx="350" cy="150" r="220" fill="url(#orb)" />
    <circle cx="155" cy="365" r="140" fill="${accent}" opacity="0.22" />
    <rect x="44" y="44" width="424" height="424" rx="28" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
    <text x="68" y="388" fill="#ffffff" font-family="system-ui, sans-serif" font-size="38" font-weight="800">${title}</text>
    <text x="68" y="430" fill="rgba(255,255,255,0.72)" font-family="system-ui, sans-serif" font-size="22" font-weight="500">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;
}

export interface DemoTrackBundle {
  track: TrackInfo;
  timeline: LyricsTimeline;
}

const DEMO_1_ELRC = `
[00:00.00]♪ Midnight Neon Overdrive ♪
[00:03.20]<00:03.20>City <00:03.75>lights <00:04.35>are <00:04.70>melting <00:05.35>on <00:05.75>the <00:06.10>rainy <00:06.70>glass
[00:07.80]<00:07.80>Every <00:08.35>heartbeat <00:09.10>echoes <00:09.75>at <00:10.10>sixty <00:10.75>frames <00:11.35>per <00:11.75>second
[00:12.60]<00:12.60>Turn <00:13.05>the <00:13.40>signal <00:14.05>higher <00:14.70>till <00:15.10>the <00:15.50>shadows <00:16.20>fade
[00:17.40]<00:17.40>We <00:17.85>are <00:18.25>chasing <00:18.95>soundwaves <00:19.85>through <00:20.30>the <00:20.75>midnight <00:21.55>haze
[00:22.80]<00:22.80>Hold <00:23.35>this <00:23.80>moment <00:24.55>frozen <00:25.25>in <00:25.60>liquid <00:26.35>glass
[00:27.60]<00:27.60>Every <00:28.20>word <00:28.75>ignites <00:29.55>before <00:30.15>the <00:30.55>colors <00:31.25>pass
[00:32.40]<00:32.40>Stay <00:33.00>inside <00:33.75>the <00:34.15>rhythm <00:34.95>where <00:35.45>the <00:35.85>skyline <00:36.65>glows
[00:37.80]<00:37.80>Zero <00:38.45>delay, <00:39.20>just <00:39.70>the <00:40.10>music <00:40.85>as <00:41.25>it <00:41.65>flows
[00:43.20]♪ Instrumental Drift ♪
`;

const DEMO_2_CJK_LRC = `
[00:00.00]♪ 星夜慢板 — Nocturne in Taipei ♪
[00:03.50]霓虹倒映在濕潤的柏油路上
[00:08.00]耳機裡的旋律把喧囂全都關上
[00:12.60]每一句歌詞都踩在光影的節拍
[00:17.20]不用追趕時間，讓夜色慢慢展開
[00:22.00]窗外微風輕輕吹散白天的疲憊
[00:26.80]這一刻只剩下鼓點與心跳相隨
[00:31.50]把所有思緒交給流轉的色彩
[00:36.20]在螢幕亮起之前，旋律早已經到來
[00:41.50]♪ 尾奏淡出 ♪
`;

export function createDemoTracks(): DemoTrackBundle[] {
  const track1Id = buildTrackId('Neon Drift', 'Midnight Overdrive');
  const track1: TrackInfo = {
    track_id: track1Id,
    title: 'Midnight Overdrive',
    raw_title: 'Neon Drift - Midnight Overdrive [Official MV] 4K',
    artist: 'Neon Drift',
    album: 'Liquid Horizon',
    cover_url: makeSvgCover('#1d1145', '#4c1d95', '#f43f5e', 'MIDNIGHT', 'NEON DRIFT'),
    duration_ms: 48_000,
    source: 'demo',
    app_name: 'Showcase Demo',
    palette: {
      dominant: '#2e1065',
      secondary: '#701a75',
      accent: '#fb7185',
      isDark: true,
    },
  };

  const track2Id = buildTrackId('晚風電台', '星夜慢板');
  const track2: TrackInfo = {
    track_id: track2Id,
    title: '星夜慢板',
    raw_title: '晚風電台 - 星夜慢板【動態歌詞 Lyrics】',
    artist: '晚風電台',
    album: '台北午夜頻率',
    cover_url: makeSvgCover('#0c4a6e', '#1e3a8a', '#38bdf8', '星夜慢板', '晚風電台'),
    duration_ms: 46_000,
    source: 'demo',
    app_name: 'Showcase Demo',
    palette: {
      dominant: '#0c4a6e',
      secondary: '#172554',
      accent: '#38bdf8',
      isDark: true,
    },
  };

  return [
    {
      track: track1,
      timeline: parseLrc(DEMO_1_ELRC, track1Id, 'demo-elrc', track1.duration_ms),
    },
    {
      track: track2,
      timeline: parseLrc(DEMO_2_CJK_LRC, track2Id, 'demo-lrc', track2.duration_ms),
    },
  ];
}

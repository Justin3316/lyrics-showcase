import React from 'react';
import {
  AudioWaveform,
  Layers,
  Minus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { useLyricsStore } from '../state/useLyricsStore';
import { THEME_REGISTRY } from '../themes';

interface FloatingControlsProps {
  visible: boolean;
  onOpenSettings: () => void;
}

export const FloatingControls: React.FC<FloatingControlsProps> = ({
  visible,
  onOpenSettings,
}) => {
  const themeId = useLyricsStore((s) => s.themeId);
  const overlayMode = useLyricsStore((s) => s.overlayMode);
  const offsetMs = useLyricsStore((s) => s.offsetMs);
  const demoEnabled = useLyricsStore((s) => s.demoEnabled);
  const demoTrackIndex = useLyricsStore((s) => s.demoTrackIndex);
  const fingerprintState = useLyricsStore((s) => s.fingerprintState);
  const frame = useLyricsStore((s) => s.frame);

  const setTheme = useLyricsStore((s) => s.setTheme);
  const setOverlayMode = useLyricsStore((s) => s.setOverlayMode);
  const adjustOffset = useLyricsStore((s) => s.adjustOffset);
  const resetOffset = useLyricsStore((s) => s.resetOffset);
  const toggleDemoMode = useLyricsStore((s) => s.toggleDemoMode);
  const demoPlayPause = useLyricsStore((s) => s.demoPlayPause);
  const demoSeek = useLyricsStore((s) => s.demoSeek);
  const refreshLyrics = useLyricsStore((s) => s.refreshLyrics);
  const triggerAudioFingerprint = useLyricsStore((s) => s.triggerAudioFingerprint);

  const isListening =
    fingerprintState.status === 'listening' || fingerprintState.status === 'identifying';

  return (
    <div
      className={`fixed inset-x-0 top-0 z-40 transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Top Draggable Glass Toolbar */}
      <div className="drag-region flex items-center justify-between gap-3 px-4 py-2.5 bg-zinc-950/75 backdrop-blur-xl border-b border-white/10">
        {/* Left: Brand & Source Pill */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399] shrink-0" />
          <span className="text-xs font-bold tracking-wider uppercase text-white/90 shrink-0">
            Lyrics Showcase
          </span>
          {frame.track && (
            <span className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-white/10 text-white/70 truncate max-w-[200px]">
              {frame.track.app_name || frame.track.source} • {frame.lyrics_source}
            </span>
          )}
        </div>

        {/* Center: Theme Switcher */}
        <div className="no-drag flex items-center gap-1 p-1 rounded-full bg-white/5 border border-white/10">
          {THEME_REGISTRY.map((theme) => {
            const active = theme.id === themeId;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => void setTheme(theme.id)}
                title={theme.subtitle}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                  active
                    ? 'bg-white text-zinc-950 shadow-sm'
                    : 'text-white/75 hover:text-white hover:bg-white/10'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 ring-1 ring-black/20"
                  style={{ background: theme.previewGradient }}
                />
                <span className="hidden sm:inline">{theme.name}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Controls */}
        <div className="no-drag flex items-center gap-1.5 shrink-0">
          {/* Offset Quick Control */}
          <div
            className="flex items-center rounded-lg bg-white/5 border border-white/10 text-[11px] font-mono overflow-hidden"
            title="微調歌詞同步偏移（快捷鍵 [ / ] ±100ms，\ 歸零）"
          >
            <button
              type="button"
              onClick={() => void adjustOffset(-100)}
              className="px-2 py-1 hover:bg-white/15 text-white/80"
            >
              -100
            </button>
            <button
              type="button"
              onClick={() => void resetOffset()}
              className="px-2 py-1 border-x border-white/10 text-amber-300 hover:bg-white/10 flex items-center gap-1"
              title="重設偏移為 0ms"
            >
              <span>{offsetMs > 0 ? `+${offsetMs}ms` : `${offsetMs}ms`}</span>
              {offsetMs !== 0 && <RotateCcw className="w-3 h-3 opacity-70" />}
            </button>
            <button
              type="button"
              onClick={() => void adjustOffset(100)}
              className="px-2 py-1 hover:bg-white/15 text-white/80"
            >
              +100
            </button>
          </div>

          {/* Audio Fingerprint Fallback Trigger */}
          <button
            type="button"
            disabled={isListening}
            onClick={() => void triggerAudioFingerprint()}
            title="聽音辨歌（音訊指紋備援）"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              isListening
                ? 'bg-rose-500/25 border-rose-400/50 text-rose-200 animate-pulse'
                : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/15 hover:text-white'
            }`}
          >
            <AudioWaveform className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{isListening ? '辨識中…' : '聽音辨歌'}</span>
          </button>

          {/* Overlay Always-on-Top Toggle */}
          <button
            type="button"
            onClick={() => void setOverlayMode(!overlayMode)}
            title="透明置頂模式（Overlay，適合搭配 Retro MV / Karaoke）"
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              overlayMode
                ? 'bg-amber-400/25 border-amber-300/60 text-amber-200'
                : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/15'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Overlay</span>
          </button>

          {/* Demo Toggle */}
          <button
            type="button"
            onClick={() =>
              void toggleDemoMode(!demoEnabled, demoEnabled ? 0 : demoTrackIndex)
            }
            title="切換示範曲目 / 系統即時音源"
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              demoEnabled
                ? 'bg-violet-500/30 border-violet-400/60 text-violet-200'
                : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/15'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{demoEnabled ? 'Demo' : 'Live'}</span>
          </button>

          {/* Refresh Lyrics */}
          {!demoEnabled && frame.track && (
            <button
              type="button"
              onClick={() => void refreshLyrics()}
              title="重新從 LRCLIB 查詢歌詞"
              className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-white/75 hover:bg-white/15 hover:text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            title="指紋辨識與偏好設定"
            className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-white/75 hover:bg-white/15 hover:text-white"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>

          {/* Window Actions */}
          <div className="flex items-center gap-0.5 pl-1 border-l border-white/10">
            <button
              type="button"
              onClick={() => void window.lyricsBridge?.minimizeWindow()}
              className="p-1.5 rounded-md text-white/60 hover:bg-white/15 hover:text-white"
              title="最小化"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void window.lyricsBridge?.closeWindow()}
              className="p-1.5 rounded-md text-white/60 hover:bg-rose-500/80 hover:text-white"
              title="關閉"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Optional Demo Playback Scrubber Strip */}
      {demoEnabled && frame.track && (
        <div className="no-drag mx-auto mt-2 w-fit max-w-[90vw] flex items-center gap-3 px-4 py-1.5 rounded-full bg-zinc-950/80 backdrop-blur-xl border border-white/15 shadow-xl text-xs">
          <button
            type="button"
            onClick={() => void demoPlayPause()}
            className="p-1 rounded-full bg-white text-zinc-950 hover:scale-105 transition-transform"
          >
            {frame.is_playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleDemoMode(true, 0)}
            className={`px-2 py-0.5 rounded-full ${
              demoTrackIndex === 0 ? 'bg-white/20 text-white' : 'text-white/60 hover:text-white'
            }`}
          >
            Demo 1 (ELRC 逐字)
          </button>
          <button
            type="button"
            onClick={() => void toggleDemoMode(true, 1)}
            className={`px-2 py-0.5 rounded-full ${
              demoTrackIndex === 1 ? 'bg-white/20 text-white' : 'text-white/60 hover:text-white'
            }`}
          >
            Demo 2 (中文 LRC)
          </button>
          <input
            type="range"
            min={0}
            max={frame.track.duration_ms || 48000}
            value={frame.current_time_ms}
            onChange={(e) => void demoSeek(Number(e.target.value))}
            className="w-32 accent-violet-400 cursor-pointer"
          />
        </div>
      )}

      {/* Fingerprint Status Banner */}
      {fingerprintState.message && fingerprintState.status !== 'idle' && (
        <div className="mx-auto mt-2 w-fit px-3.5 py-1.5 rounded-full bg-zinc-900/90 border border-white/15 text-xs text-white/90 shadow-lg backdrop-blur-md">
          {fingerprintState.message}
        </div>
      )}
    </div>
  );
};

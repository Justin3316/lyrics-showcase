import React from 'react';
import {
  AudioLines,
  Disc3,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLyricsStore } from '../state/useLyricsStore';
import { THEME_REGISTRY } from '../themes';

interface FloatingControlsProps {
  visible: boolean;
  onOpenSettings: () => void;
}

function formatShortTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const FloatingControls: React.FC<FloatingControlsProps> = ({
  visible,
  onOpenSettings,
}) => {
  const themeId = useLyricsStore((s) => s.themeId);
  const overlayMode = useLyricsStore((s) => s.overlayMode);
  const isFullScreen = useLyricsStore((s) => s.isFullScreen);
  const offsetMs = useLyricsStore((s) => s.offsetMs);
  const demoEnabled = useLyricsStore((s) => s.demoEnabled);
  const demoTrackIndex = useLyricsStore((s) => s.demoTrackIndex);
  const fingerprintState = useLyricsStore((s) => s.fingerprintState);
  const frame = useLyricsStore((s) => s.frame);

  const setTheme = useLyricsStore((s) => s.setTheme);
  const setOverlayMode = useLyricsStore((s) => s.setOverlayMode);
  const toggleFullScreen = useLyricsStore((s) => s.toggleFullScreen);
  const adjustOffset = useLyricsStore((s) => s.adjustOffset);
  const resetOffset = useLyricsStore((s) => s.resetOffset);
  const toggleDemoMode = useLyricsStore((s) => s.toggleDemoMode);
  const demoPlayPause = useLyricsStore((s) => s.demoPlayPause);
  const demoSeek = useLyricsStore((s) => s.demoSeek);
  const refreshLyrics = useLyricsStore((s) => s.refreshLyrics);
  const triggerAudioFingerprint = useLyricsStore((s) => s.triggerAudioFingerprint);

  const isListening =
    fingerprintState.status === 'listening' || fingerprintState.status === 'identifying';

  const neutralBtn =
    'inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px] font-medium tracking-[-0.01em] border transition-colors whitespace-nowrap';
  const inactiveSurface =
    'bg-white/[0.04] border-white/[0.1] text-white/80 hover:bg-white/[0.1] hover:border-white/20 hover:text-white';
  const activeSurface = 'bg-white border-white text-neutral-950 font-semibold shadow-sm';

  return (
    <header
      className={`fixed inset-x-0 top-0 z-40 transition-opacity duration-200 ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Top Matte Architectural Bar */}
      <div className="drag-region flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 bg-[#0b0b0d]/82 backdrop-blur-2xl border-b border-white/[0.08]">
        {/* Left: Quiet Editorial Title & Active Source */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] font-semibold tracking-[-0.015em] text-white/95 shrink-0">
            Lyrics Showcase
          </span>
          {frame.track && (
            <>
              <span className="text-white/25 text-xs select-none">/</span>
              <span className="text-[12px] text-white/50 truncate max-w-[180px]">
                {demoEnabled ? '示範音源' : frame.track.app_name || frame.track.source}
                {frame.lyrics_source && frame.lyrics_source !== 'none'
                  ? ` · ${frame.lyrics_source}`
                  : ''}
              </span>
            </>
          )}
        </div>

        {/* Center: Clean Segmented Theme Switcher */}
        <div className="no-drag inline-flex items-center p-0.5 rounded-lg bg-white/[0.05] border border-white/[0.09]">
          {THEME_REGISTRY.map((theme) => {
            const active = theme.id === themeId;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => void setTheme(theme.id)}
                title={theme.subtitle}
                className={`px-3 py-1 rounded-md text-[12px] tracking-[-0.01em] transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white text-neutral-950 font-semibold shadow-sm'
                    : 'text-white/65 font-medium hover:text-white'
                }`}
              >
                {theme.name}
              </button>
            );
          })}
        </div>

        {/* Right: Explicit Text-Labeled Action & Window Controls */}
        <div className="no-drag flex flex-wrap items-center gap-1.5">
          {/* Offset Stepper */}
          <div
            className="inline-flex items-center h-7 rounded-md bg-white/[0.04] border border-white/[0.1] text-[12px] tabular-nums overflow-hidden"
            title="微調歌詞同步偏移（快捷鍵 [ / ] ±100ms，\ 歸零）"
          >
            <button
              type="button"
              onClick={() => void adjustOffset(-100)}
              className="h-full px-2 hover:bg-white/[0.1] text-white/75 hover:text-white transition-colors"
            >
              -100ms
            </button>
            <button
              type="button"
              onClick={() => void resetOffset()}
              className={`h-full px-2.5 border-x border-white/[0.1] inline-flex items-center gap-1 transition-colors ${
                offsetMs !== 0
                  ? 'bg-white/[0.12] text-white font-semibold hover:bg-white/[0.18]'
                  : 'text-white/65 hover:bg-white/[0.08] hover:text-white'
              }`}
              title="點擊重設偏移為 0ms"
            >
              <span>偏移 {offsetMs > 0 ? `+${offsetMs}` : offsetMs}ms</span>
              {offsetMs !== 0 && <RotateCcw className="w-3 h-3 opacity-80" strokeWidth={1.75} />}
            </button>
            <button
              type="button"
              onClick={() => void adjustOffset(100)}
              className="h-full px-2 hover:bg-white/[0.1] text-white/75 hover:text-white transition-colors"
            >
              +100ms
            </button>
          </div>

          {/* Audio Fingerprint Fallback */}
          <button
            type="button"
            disabled={isListening}
            onClick={() => void triggerAudioFingerprint()}
            className={`${neutralBtn} ${
              isListening
                ? 'bg-white text-neutral-950 border-white font-semibold animate-pulse'
                : inactiveSurface
            }`}
          >
            <AudioLines className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>{isListening ? '辨識中…' : '聽音辨歌'}</span>
          </button>

          {/* Refresh Lyrics (Live mode) */}
          {!demoEnabled && frame.track && (
            <button
              type="button"
              onClick={() => void refreshLyrics()}
              className={`${neutralBtn} ${inactiveSurface}`}
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              <span>重抓歌詞</span>
            </button>
          )}

          {/* Demo Mode Toggle */}
          <button
            type="button"
            onClick={() => void toggleDemoMode(!demoEnabled, demoEnabled ? 0 : demoTrackIndex)}
            className={`${neutralBtn} ${demoEnabled ? activeSurface : inactiveSurface}`}
          >
            <Disc3 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>{demoEnabled ? '示範中' : '示範曲目'}</span>
          </button>

          {/* Transparent Always-on-Top Overlay */}
          <button
            type="button"
            onClick={() => void setOverlayMode(!overlayMode)}
            className={`${neutralBtn} ${overlayMode ? activeSurface : inactiveSurface}`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>透明置頂</span>
          </button>

          {/* Settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            className={`${neutralBtn} ${inactiveSurface}`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>設定</span>
          </button>

          <div className="h-4 w-px bg-white/[0.12] mx-0.5" />

          {/* Full Screen */}
          <button
            type="button"
            onClick={() => void toggleFullScreen()}
            className={`${neutralBtn} ${isFullScreen ? activeSurface : inactiveSurface}`}
          >
            {isFullScreen ? (
              <Minimize2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            )}
            <span>{isFullScreen ? '退出全螢幕' : '全螢幕'}</span>
          </button>

          {/* Minimize */}
          <button
            type="button"
            onClick={() => void window.lyricsBridge?.minimizeWindow()}
            className={`${neutralBtn} ${inactiveSurface}`}
          >
            <Minus className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>最小化</span>
          </button>

          {/* Close */}
          <button
            type="button"
            onClick={() => void window.lyricsBridge?.closeWindow()}
            className={`${neutralBtn} bg-white/[0.04] border-white/[0.1] text-white/80 hover:bg-red-500/85 hover:border-red-400/60 hover:text-white`}
          >
            <X className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
            <span>關閉</span>
          </button>
        </div>
      </div>

      {/* Secondary Demo Scrubber Strip */}
      {demoEnabled && frame.track && (
        <div className="no-drag mx-auto mt-2 w-fit max-w-[94vw] flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 rounded-xl bg-[#0b0b0d]/85 backdrop-blur-2xl border border-white/[0.1] shadow-2xl text-[12px]">
          <button
            type="button"
            onClick={() => void demoPlayPause()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white text-neutral-950 font-semibold hover:bg-neutral-200 transition-colors"
          >
            {frame.is_playing ? (
              <>
                <Pause className="w-3 h-3" strokeWidth={2} />
                <span>暫停</span>
              </>
            ) : (
              <>
                <Play className="w-3 h-3" strokeWidth={2} />
                <span>播放</span>
              </>
            )}
          </button>

          <div className="inline-flex items-center p-0.5 rounded-md bg-white/[0.05] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => void toggleDemoMode(true, 0)}
              className={`px-2.5 py-0.5 rounded text-[12px] transition-colors ${
                demoTrackIndex === 0
                  ? 'bg-white/20 text-white font-medium'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              曲目一 · 英文逐字
            </button>
            <button
              type="button"
              onClick={() => void toggleDemoMode(true, 1)}
              className={`px-2.5 py-0.5 rounded text-[12px] transition-colors ${
                demoTrackIndex === 1
                  ? 'bg-white/20 text-white font-medium'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              曲目二 · 中文同步
            </button>
          </div>

          <input
            type="range"
            min={0}
            max={frame.track.duration_ms || 48000}
            value={frame.current_time_ms}
            onChange={(e) => void demoSeek(Number(e.target.value))}
            className="w-32 accent-white cursor-pointer"
          />

          <span className="text-[11px] tabular-nums text-white/55">
            {formatShortTime(frame.current_time_ms)} / {formatShortTime(frame.track.duration_ms)}
          </span>
        </div>
      )}

      {/* Fingerprint Status Banner */}
      {fingerprintState.message && fingerprintState.status !== 'idle' && (
        <div className="mx-auto mt-2 w-fit px-3.5 py-1.5 rounded-lg bg-[#0b0b0d]/90 border border-white/[0.12] text-[12px] text-white/90 shadow-xl backdrop-blur-xl">
          {fingerprintState.message}
        </div>
      )}
    </header>
  );
};

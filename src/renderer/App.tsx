import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { buildOffsetKey } from '../shared/types';
import { FloatingControls } from './components/FloatingControls';
import { SettingsModal } from './components/SettingsModal';
import { useLyricsStore } from './state/useLyricsStore';
import { getThemeById, THEME_REGISTRY } from './themes';
import { CINEMA_EASE } from './themes/cotodamaShared';

export const App: React.FC = () => {
  const frame = useLyricsStore((s) => s.frame);
  const themeId = useLyricsStore((s) => s.themeId);
  const offsetToast = useLyricsStore((s) => s.offsetToast);

  // Rule 1 (Zero UI Chrome): Controls start completely hidden (opacity: 0)
  // and only fade in smoothly when the mouse moves.
  const [hudVisible, setHudVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);

  const hideTimerRef = useRef<number | null>(null);
  const hudHoveredRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  // Initialize IPC subscriptions & state
  useEffect(() => {
    const store = useLyricsStore.getState();
    void store.initialize();

    const bridge = window.lyricsBridge;
    if (!bridge) return;

    const unsubMedia = bridge.onMediaUpdate((snapshot) => {
      useLyricsStore.getState().applyMediaSnapshot(snapshot);
    });
    const unsubLyrics = bridge.onLyricsUpdate((timeline) => {
      useLyricsStore.getState().applyTimeline(timeline);
    });
    const unsubOffset = bridge.onOffsetUpdate((payload) => {
      useLyricsStore.getState().applyOffset(payload.track_id, payload.offset_ms, false);
    });
    const unsubFp = bridge.onFingerprintStatus((fpState) => {
      useLyricsStore.getState().setFingerprintState(fpState);
    });
    const unsubAutoCal = bridge.onAutoCalibrateRequest((payload) => {
      const s = useLyricsStore.getState();
      if (s.session.track?.track_id === payload.track_id) {
        void s.triggerAutoCalibrateOffset(payload.reason);
      }
    });
    const unsubShortcut = bridge.onShortcutOffsetDelta(() => {
      const s = useLyricsStore.getState();
      if (s.session.track) {
        s.applyOffset(buildOffsetKey(s.session.track), s.offsetMs, true);
      }
    });
    const unsubFullScreen = bridge.onFullScreenChange((isFull) => {
      useLyricsStore.getState().setFullScreenState(isFull);
    });

    return () => {
      unsubMedia();
      unsubLyrics();
      unsubOffset();
      unsubFp();
      unsubAutoCal();
      unsubShortcut();
      unsubFullScreen();
    };
  }, []);

  // 60fps requestAnimationFrame local interpolation loop
  useEffect(() => {
    let rafId = 0;
    const loop = (now: number) => {
      useLyricsStore.getState().tickFrame(now);
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Local keyboard shortcuts: [ / ] (±100ms), \ (reset), 1-3 (themes), V (vertical CJK), F/F11 (fullscreen), O (overlay)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const store = useLyricsStore.getState();
      if (event.key === '[' || event.key === '{') {
        event.preventDefault();
        void store.adjustOffset(event.shiftKey ? -1000 : -100);
      } else if (event.key === ']' || event.key === '}') {
        event.preventDefault();
        void store.adjustOffset(event.shiftKey ? 1000 : 100);
      } else if (event.key === '\\') {
        event.preventDefault();
        void store.resetOffset();
      } else if (event.key === '1' || event.key === '2' || event.key === '3') {
        const idx = Number(event.key) - 1;
        if (THEME_REGISTRY[idx]) {
          void store.setTheme(THEME_REGISTRY[idx].id);
        }
      } else if (event.key.toLowerCase() === 'v') {
        event.preventDefault();
        store.toggleVerticalWriting();
      } else if (event.key === 'F11' || event.key.toLowerCase() === 'f') {
        event.preventDefault();
        void store.toggleFullScreen();
      } else if (event.key === 'Escape' && !settingsOpen && store.isFullScreen) {
        event.preventDefault();
        void store.toggleFullScreen();
      } else if (event.key.toLowerCase() === 'o') {
        void store.setOverlayMode(!store.overlayMode);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen]);

  // Zero-Chrome Hover Controller: stays hidden (opacity: 0) until actual mouse motion
  useEffect(() => {
    const scheduleHide = (delayMs = 2200) => {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        if (!settingsOpen && !hudHoveredRef.current) {
          setHudVisible(false);
        }
      }, delayMs);
    };

    const onMouseMove = (e: MouseEvent) => {
      const prev = lastPointerRef.current;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      if (!prev) return;
      if (Math.abs(e.clientX - prev.x) < 2 && Math.abs(e.clientY - prev.y) < 2) {
        return;
      }
      setHudVisible(true);
      scheduleHide(2200);
    };

    const onMouseLeaveWindow = () => {
      hudHoveredRef.current = false;
      scheduleHide(350);
    };

    window.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseleave', onMouseLeaveWindow);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseleave', onMouseLeaveWindow);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [settingsOpen]);

  // Offset feedback toast
  useEffect(() => {
    if (!offsetToast) return;
    setToastVisible(true);
    const timer = window.setTimeout(() => setToastVisible(false), 1400);
    return () => window.clearTimeout(timer);
  }, [offsetToast]);

  const activeTheme = getThemeById(themeId);
  const ThemeComponent = activeTheme.component;

  return (
    <main className="relative w-screen h-screen overflow-hidden font-sans">
      {/* Decoupled COTODAMA Theme Showcase Engine: receives ONLY LyricsFrame */}
      <ThemeComponent frame={frame} />

      {/* Zero-Chrome Hover-Only Floating Controls (opacity: 0 until mouse moves) */}
      <FloatingControls
        visible={hudVisible || settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
        onHoverChange={(hovered) => {
          hudHoveredRef.current = hovered;
          if (!hovered && !settingsOpen) {
            if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
            hideTimerRef.current = window.setTimeout(() => {
              if (!hudHoveredRef.current && !settingsOpen) {
                setHudVisible(false);
              }
            }, 1400);
          }
        }}
      />

      {/* Minimal Micro-Typography Offset Toast */}
      <AnimatePresence>
        {toastVisible && offsetToast && (
          <motion.div
            key={offsetToast.id}
            initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: 6, filter: 'blur(6px)' }}
            transition={{ duration: 0.45, ease: CINEMA_EASE }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-md bg-[#0A0A0C]/88 border border-white/[0.12] font-mono text-[11px] uppercase tracking-[0.18em] tabular-nums text-white/90 shadow-2xl backdrop-blur-xl pointer-events-none"
          >
            {offsetToast.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </main>
  );
};

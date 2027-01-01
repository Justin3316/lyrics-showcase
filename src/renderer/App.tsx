import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FloatingControls } from './components/FloatingControls';
import { SettingsModal } from './components/SettingsModal';
import { useLyricsStore } from './state/useLyricsStore';
import { getThemeById, THEME_REGISTRY } from './themes';

export const App: React.FC = () => {
  const frame = useLyricsStore((s) => s.frame);
  const themeId = useLyricsStore((s) => s.themeId);
  const offsetToast = useLyricsStore((s) => s.offsetToast);

  const [hudVisible, setHudVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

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
    const unsubShortcut = bridge.onShortcutOffsetDelta(() => {
      const s = useLyricsStore.getState();
      if (s.session.track) {
        s.applyOffset(s.session.track.track_id, s.offsetMs, true);
      }
    });

    return () => {
      unsubMedia();
      unsubLyrics();
      unsubOffset();
      unsubFp();
      unsubShortcut();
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

  // Local keyboard shortcuts: [ / ] (±100ms), \ (reset), 1-3 (themes), O (overlay)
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
      if (event.key === '[') {
        event.preventDefault();
        void store.adjustOffset(-100);
      } else if (event.key === ']') {
        event.preventDefault();
        void store.adjustOffset(100);
      } else if (event.key === '\\') {
        event.preventDefault();
        void store.resetOffset();
      } else if (event.key === '1' || event.key === '2' || event.key === '3') {
        const idx = Number(event.key) - 1;
        if (THEME_REGISTRY[idx]) {
          void store.setTheme(THEME_REGISTRY[idx].id);
        }
      } else if (event.key.toLowerCase() === 'o') {
        void store.setOverlayMode(!store.overlayMode);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-hide HUD after 3.2s of mouse inactivity
  useEffect(() => {
    const revealHud = () => {
      setHudVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        if (!settingsOpen) {
          setHudVisible(false);
        }
      }, 3200);
    };

    revealHud();
    window.addEventListener('mousemove', revealHud);
    window.addEventListener('mousedown', revealHud);
    return () => {
      window.removeEventListener('mousemove', revealHud);
      window.removeEventListener('mousedown', revealHud);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [settingsOpen]);

  // Offset feedback toast
  useEffect(() => {
    if (!offsetToast) return;
    setToastVisible(true);
    const timer = window.setTimeout(() => setToastVisible(false), 1600);
    return () => window.clearTimeout(timer);
  }, [offsetToast]);

  const activeTheme = getThemeById(themeId);
  const ThemeComponent = activeTheme.component;

  return (
    <main className="relative w-screen h-screen overflow-hidden">
      {/* Decoupled Theme Showcase Engine: receives ONLY LyricsFrame */}
      <ThemeComponent frame={frame} />

      {/* Auto-hiding Floating Controls HUD */}
      <FloatingControls
        visible={hudVisible || settingsOpen}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Per-Track Offset Adjustment Toast */}
      <AnimatePresence>
        {toastVisible && offsetToast && (
          <motion.div
            key={offsetToast.id}
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-zinc-950/85 border border-white/20 text-sm font-mono font-semibold text-amber-300 shadow-2xl backdrop-blur-xl pointer-events-none"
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

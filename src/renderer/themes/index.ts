import type { ThemeManifest } from '../../shared/types';
import { KineticPosterTheme } from './KineticPosterTheme';
import { LiquidGlassTheme } from './LiquidGlassTheme';
import { RetroMVTheme } from './RetroMVTheme';

/**
 * Decoupled Theme Showcase Registry.
 * Every theme strictly consumes `LyricsFrame` with zero OS/network/audio coupling.
 * Adding a new custom theme only requires registering a ThemeManifest entry here.
 */
export const THEME_REGISTRY: ThemeManifest[] = [
  {
    id: 'liquid-glass',
    name: 'Liquid Album Glass',
    subtitle: '動態封面取色毛玻璃 • 景深聚焦滾動',
    previewGradient: 'linear-gradient(135deg, #2e1065, #701a75, #fb7185)',
    supportsOverlay: true,
    component: LiquidGlassTheme,
  },
  {
    id: 'retro-mv',
    name: 'Retro MV / Karaoke',
    subtitle: '高對比描邊字幕 • 逐行掃描高亮 • 透明置頂',
    previewGradient: 'linear-gradient(135deg, #18181b, #713f12, #fde047)',
    supportsOverlay: true,
    component: RetroMVTheme,
  },
  {
    id: 'kinetic-poster',
    name: 'Kinetic Poster',
    subtitle: '大字體動態海報 • 強烈字重與位移轉場',
    previewGradient: 'linear-gradient(135deg, #0c4a6e, #1e3a8a, #38bdf8)',
    supportsOverlay: true,
    component: KineticPosterTheme,
  },
];

export function getThemeById(id: string): ThemeManifest {
  return THEME_REGISTRY.find((t) => t.id === id) ?? THEME_REGISTRY[0];
}

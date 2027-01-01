import type { ThemeManifest } from '../../shared/types';
import { KineticPosterTheme } from './KineticPosterTheme';
import { LiquidGlassTheme } from './LiquidGlassTheme';

/**
 * Decoupled Theme Showcase Registry.
 * Every theme strictly consumes `LyricsFrame` with zero OS/network/audio coupling.
 */
export const THEME_REGISTRY: ThemeManifest[] = [
  {
    id: 'liquid-glass',
    name: 'Liquid Glass',
    subtitle: '動態封面取色毛玻璃・景深聚焦滾動',
    previewGradient: 'linear-gradient(135deg, #27272a, #52525b)',
    supportsOverlay: true,
    component: LiquidGlassTheme,
  },
  {
    id: 'kinetic-poster',
    name: 'Kinetic Poster',
    subtitle: '現代編輯海報排版・動態位移轉場',
    previewGradient: 'linear-gradient(135deg, #18181b, #3f3f46)',
    supportsOverlay: true,
    component: KineticPosterTheme,
  },
];

export function getThemeById(id: string): ThemeManifest {
  return THEME_REGISTRY.find((t) => t.id === id) ?? THEME_REGISTRY[0];
}

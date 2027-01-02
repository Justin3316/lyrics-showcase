import type { ThemeManifest } from '../../shared/types';
import { SwissKineticPosterTheme } from './SwissKineticPosterTheme';

/**
 * COTODAMA Lyric Speaker — Gallery-Grade Kinetic Typography Theme Registry.
 * Every theme strictly consumes `LyricsFrame` with zero OS/network/audio coupling.
 */
export const THEME_REGISTRY: ThemeManifest[] = [
  {
    id: 'swiss-kinetic',
    name: 'Swiss Kinetic',
    subtitle: 'COTODAMA Editorial · 畫廊紙本與動態遮罩字體',
    previewGradient: 'linear-gradient(135deg, #F4F3EF, #D4D4D8)',
    supportsOverlay: true,
    component: SwissKineticPosterTheme,
  },
];

export function getThemeById(id: string): ThemeManifest {
  return THEME_REGISTRY.find((t) => t.id === id) ?? THEME_REGISTRY[0];
}

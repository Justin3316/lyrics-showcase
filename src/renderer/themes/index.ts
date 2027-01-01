import type { ThemeManifest } from '../../shared/types';
import { GallerySerifTheme } from './GallerySerifTheme';
import { SwissKineticPosterTheme } from './SwissKineticPosterTheme';
import { TranslucentMonolithTheme } from './TranslucentMonolithTheme';

/**
 * COTODAMA Lyric Speaker — Gallery-Grade Kinetic Typography Theme Registry.
 * Every theme strictly consumes `LyricsFrame` with zero OS/network/audio coupling.
 */
export const THEME_REGISTRY: ThemeManifest[] = [
  {
    id: 'gallery-serif',
    name: 'Gallery Serif',
    subtitle: 'COTODAMA Calm · 曜石襯線與直書排版',
    previewGradient: 'linear-gradient(135deg, #0A0A0C, #27272A)',
    supportsOverlay: true,
    component: GallerySerifTheme,
  },
  {
    id: 'swiss-kinetic',
    name: 'Swiss Kinetic',
    subtitle: 'COTODAMA Editorial · 畫廊紙本與動態遮罩字體',
    previewGradient: 'linear-gradient(135deg, #F4F3EF, #D4D4D8)',
    supportsOverlay: true,
    component: SwissKineticPosterTheme,
  },
  {
    id: 'translucent-monolith',
    name: 'Translucent Monolith',
    subtitle: 'Frosted Acrylic · 霧面壓克力透明置頂碑體',
    previewGradient: 'linear-gradient(135deg, #18181B, #52525B)',
    supportsOverlay: true,
    component: TranslucentMonolithTheme,
  },
];

export function getThemeById(id: string): ThemeManifest {
  return THEME_REGISTRY.find((t) => t.id === id) ?? THEME_REGISTRY[0];
}

/**
 * What the browser reads to offer the game as an app: its name, how to open it and what its icon looks like. The build writes it
 * out as `manifest.webmanifest` (see `plugin.ts`), and the page links to it when the app is on (see `startPwa` in `src/core/pwa.ts`).
 */

/** The dark of the game's own background: the colour of the browser's bar around the game, and of the screen while the app opens. */
export const THEME_COLOR = '#0a0d16';

export interface IconSpec {
  src: string;
  sizes: string;
  type: 'image/png';
  purpose: string;
}

/**
 * Pictures of `pwa/icon.svg`, drawn to the edge with everything that matters inside the part of it a round mask leaves, so that
 * the large one serves a phone that masks its icons as well as one that does not. Their files are in `public/icons`.
 */
export const ICONS: readonly IconSpec[] = [
  { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
  { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
];

/** What an iPhone puts on its home screen (it ignores the icons of the manifest) and the small one for the tab of a browser. */
export const APPLE_TOUCH_ICON = 'icons/apple-touch-icon.png';
export const FAVICON = 'icons/favicon-32.png';

export function manifest(): Record<string, unknown> {
  return {
    name: 'Turbo Mayhem',
    short_name: 'Turbo Mayhem',
    description: 'A top-down combat racing championship that runs in your browser.',
    lang: 'en',
    // Relative to this file, so that it works wherever the game is put (a folder of a site, or the root of one).
    start_url: './',
    scope: './',
    display: 'standalone',
    // Full screen where the browser can (a phone), the window of an app where it cannot.
    display_override: ['fullscreen', 'standalone'],
    // As in the FULLSCREEN button of the pause menu: the game is best played with the phone on its side.
    orientation: 'landscape',
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    categories: ['games'],
    icons: ICONS,
  };
}

export const manifestJson = (): string => `${JSON.stringify(manifest(), null, 2)}\n`;

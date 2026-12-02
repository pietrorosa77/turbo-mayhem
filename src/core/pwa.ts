/**
 * The game as an app: on the home screen of a phone (or among the programs of a computer) it opens full screen, with no address bar,
 * and it starts even when there is no connection. Two things make that: a manifest, which tells the browser what the game is called,
 * what its icon looks like and how to open it, and a service worker, which keeps the game on the device. The build writes both (see
 * `pwa/`); this file is the page's side of it:
 *
 *  - `startPwa` links the manifest and registers the worker, or, when the app is switched off (`?off=pwa`, or a build that takes it
 *    away), removes the worker and everything it kept, so that the game is back to what it was before there was an app;
 *  - `Installer` keeps the browser's offer to put the game on the home screen, for the INSTALL APP button of the settings.
 *
 * Nothing here touches the browser by itself: whatever it needs is handed in, so that every case can be tried without one.
 */

declare const __PWA__: boolean;

/** Whether this build keeps the app (`PWA_MODE` in vite.config.ts). Where nothing set it (the tests) it does. */
export const APP_KEPT: boolean = typeof __PWA__ === 'boolean' ? __PWA__ : true;

/** What the build writes out for the app, next to the game itself. */
export const MANIFEST_FILE = 'manifest.webmanifest';
export const WORKER_FILE = 'sw.js';

/** Every cache the worker makes starts with this, and nothing that does not is ever deleted: the site may hold other things. */
export const CACHE_PREFIX = 'turbo-mayhem-';

/* ------------------------------------------------------------------ the worker */

export interface WorkerRegistration {
  scope: string;
  unregister(): Promise<boolean>;
}

/** The part of `navigator.serviceWorker` that is used. */
export interface WorkerContainer {
  register(url: string, options?: { scope?: string; updateViaCache?: 'imports' | 'all' | 'none' }): Promise<unknown>;
  getRegistrations(): Promise<readonly WorkerRegistration[]>;
}

/** The part of `caches` that is used. */
export interface CacheStore {
  keys(): Promise<string[]>;
  delete(key: string): Promise<boolean>;
}

export interface PwaEnv {
  /** The app is on: the kill switch is not thrown and the build keeps it. Off, everything it made is taken away. */
  enabled: boolean;
  /** The dev server makes every piece fresh all the time, and a worker would only keep the old ones. */
  dev: boolean;
  /** The address of the page: where the files of the game are is relative to it. */
  baseUri: string;
  navigator: { serviceWorker?: WorkerContainer };
  caches?: CacheStore;
  /** Puts the link to the manifest in the page. */
  linkManifest(href: string): void;
  /** Resolves once the page has loaded: the worker is only started then, so that it never competes with the game for the network. */
  loaded(): Promise<void>;
}

/** `registered`: the worker was asked for; `removed`: the app was switched off and what it had made is gone; `skipped`: nothing to do (or nothing possible). */
export type PwaResult = 'registered' | 'removed' | 'skipped';

/** Takes away this game's worker and what it kept, and nobody else's: the site may be the home of other pages too. */
export async function removeApp(container: WorkerContainer, store: CacheStore | undefined, scope: string): Promise<void> {
  for (const registration of await container.getRegistrations()) {
    if (registration.scope === scope) await registration.unregister();
  }
  if (!store) return;
  for (const key of await store.keys()) {
    if (key.startsWith(CACHE_PREFIX)) await store.delete(key);
  }
}

/**
 * Starts the app, or takes it away. The game never depends on it, so nothing here can fail loudly: a browser that cannot do it
 * (no worker, a page opened from a file, an insecure address) or that says no leaves the game as it is.
 */
export async function startPwa(env: PwaEnv): Promise<PwaResult> {
  const container = env.navigator.serviceWorker;
  if (env.dev || !container) return 'skipped';
  try {
    const base = new URL(env.baseUri);
    if (base.protocol !== 'https:' && base.protocol !== 'http:') return 'skipped';
    const scope = new URL('./', base).href;
    if (!env.enabled) {
      await removeApp(container, env.caches, scope);
      return 'removed';
    }
    env.linkManifest(new URL(MANIFEST_FILE, base).href);
    await env.loaded();
    await container.register(new URL(WORKER_FILE, base).href, { scope, updateViaCache: 'none' });
    return 'registered';
  } catch {
    return 'skipped';
  }
}

/* ----------------------------------------------------------------- the install button */

/** The event a browser sends when the game can be put on the home screen, which it lets the page keep until the player asks. */
interface InstallOffer extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * `ready`: the browser offers it and a button can ask for it; `ios`: an iPhone or iPad has no such offer, the player does it by
 * hand from the share sheet; `none`: nothing to offer (it is installed, the browser has no way, or the app is off).
 */
export type InstallState = 'ready' | 'ios' | 'none';

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

/** The part of the window the installer looks at. */
export interface InstallHost {
  addEventListener(type: string, listener: (event: Event) => void): void;
  matchMedia?: (query: string) => { matches: boolean };
  navigator: { userAgent: string; platform: string; maxTouchPoints: number; standalone?: boolean };
}

/** Whether the game is already running as an app (an installed one opens with no address bar, and says so to the page). */
export function runsAsApp(host: Pick<InstallHost, 'matchMedia' | 'navigator'>): boolean {
  // Asked of the host itself (`matchMedia` of a window must be called on it), and a browser without the question is not an app.
  const asks = (mode: string): boolean => host.matchMedia?.(`(display-mode: ${mode})`).matches === true;
  if (['fullscreen', 'standalone', 'minimal-ui'].some(asks)) return true;
  return host.navigator.standalone === true;
}

/** An iPhone, or an iPad (which says it is a Mac, but has a touch screen). */
export function onApple(nav: Pick<InstallHost['navigator'], 'userAgent' | 'platform' | 'maxTouchPoints'>): boolean {
  return /iphone|ipad|ipod/i.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

export class Installer {
  private offer: InstallOffer | null = null;
  private installed = false;

  constructor(
    private readonly host: InstallHost,
    private readonly enabled: boolean,
  ) {
    // Switched off, it does not even listen: the browser then keeps its own offer (and has none, with no manifest).
    if (!enabled) return;
    host.addEventListener('beforeinstallprompt', (event) => {
      // Kept for the button; the browser's own bar would come on top of the game.
      event.preventDefault();
      this.offer = event as InstallOffer;
    });
    host.addEventListener('appinstalled', () => {
      this.installed = true;
      this.offer = null;
    });
  }

  state(): InstallState {
    if (!this.enabled || this.installed || runsAsApp(this.host)) return 'none';
    if (this.offer) return 'ready';
    return onApple(this.host.navigator) ? 'ios' : 'none';
  }

  /** Asks the browser to put the game on the home screen. An offer can be used once, so the button is gone after it, whatever the answer. */
  async install(): Promise<InstallOutcome> {
    const offer = this.offer;
    if (!offer) return 'unavailable';
    this.offer = null;
    try {
      await offer.prompt();
      const { outcome } = await offer.userChoice;
      if (outcome === 'accepted') this.installed = true;
      return outcome;
    } catch {
      return 'unavailable';
    }
  }
}

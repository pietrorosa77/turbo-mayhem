import { afterEach, describe, expect, it, vi } from 'vitest';
import indexHtml from '../index.html?raw';
import { resolveFeatures } from '../src/core/features';
import {
  CACHE_PREFIX,
  Installer,
  MANIFEST_FILE,
  WORKER_FILE,
  onApple,
  removeApp,
  runsAsApp,
  startPwa,
  type InstallHost,
  type PwaEnv,
  type WorkerRegistration,
} from '../src/core/pwa';
import { APPLE_TOUCH_ICON, FAVICON, ICONS, THEME_COLOR, manifest, manifestJson } from '../pwa/manifest';
import { appFiles, pwa } from '../pwa/plugin';
import { WORKER_SOURCE, buildId, hashParts, precacheList, renderWorker, type WorkerMode } from '../pwa/worker';

afterEach(() => vi.useRealTimers());

describe('the manifest', () => {
  it('has what a browser asks for before it offers the game as an app, with addresses that work wherever the game is put', () => {
    const m = manifest();
    expect(m.name).toBe('Turbo Mayhem');
    expect(String(m.short_name).length).toBeLessThanOrEqual(12);
    // Both are relative to the manifest, which sits in the folder of the game.
    expect(m.start_url).toBe('./');
    expect(m.scope).toBe('./');
    expect(['standalone', 'fullscreen', 'minimal-ui']).toContain(m.display);
    // Full screen where the browser can, the window of an app where it cannot.
    expect(m.display_override).toEqual(['fullscreen', 'standalone']);
    expect(JSON.parse(manifestJson())).toEqual(JSON.parse(JSON.stringify(m)));
  });

  it('has the icons a browser wants (one of 192 and one of 512 pixels, the large one maskable), each of them a file in public/icons', () => {
    const files = Object.keys(import.meta.glob('../public/icons/*.png'));
    expect(ICONS.map((icon) => icon.sizes).sort()).toEqual(['192x192', '512x512']);
    for (const icon of ICONS) {
      expect(files, icon.src).toContain(`../public/${icon.src}`);
      expect(icon.sizes, icon.src).toBe(`${/icon-(\d+)/.exec(icon.src)![1]}x${/icon-(\d+)/.exec(icon.src)![1]}`);
    }
    expect(ICONS.find((icon) => icon.sizes === '512x512')!.purpose).toContain('maskable');
    // What an iPhone puts on its home screen, and the small one for the tab.
    expect(files).toContain(`../public/${APPLE_TOUCH_ICON}`);
    expect(files).toContain(`../public/${FAVICON}`);
  });

  it('has the colour of the page for the bar around the game and for the screen the app opens with', () => {
    expect(manifest().theme_color).toBe(THEME_COLOR);
    expect(manifest().background_color).toBe(THEME_COLOR);
    expect(indexHtml).toContain(`<meta name="theme-color" content="${THEME_COLOR}"`);
  });

  it('is not linked from the page itself, which links it only when the app is on, and the icons are', () => {
    // A link in the page would also be followed from a file, where it fails, and when the kill switch is thrown.
    expect(indexHtml).not.toContain('rel="manifest"');
    expect(indexHtml).toContain(`href="/${FAVICON}"`);
    expect(indexHtml).toContain(`rel="apple-touch-icon" href="/${APPLE_TOUCH_ICON}"`);
    expect(indexHtml).toContain('apple-mobile-web-app-capable');
  });
});

describe('what the build writes for the app', () => {
  it('keeps the page, the files it names and the manifest, and nothing else (no page of its own, no map, not the worker)', () => {
    expect(precacheList(['index.html', 'assets/index-abc.js', 'assets/index-abc.js.map', WORKER_FILE, MANIFEST_FILE])).toEqual(['./', 'assets/index-abc.js', MANIFEST_FILE]);
    expect(precacheList(['index.html', 'assets/b.js', 'assets/a.css', 'assets/b.js'])).toEqual(['./', 'assets/a.css', 'assets/b.js', MANIFEST_FILE]);
    expect(precacheList(['index.html'])).toEqual(['./', MANIFEST_FILE]);
  });

  it('tells one build from another by the names and the contents of its files, whatever the order they come in', () => {
    const a = [
      { name: 'index.html', body: '<script src="./assets/a.js">' },
      { name: 'assets/a.js', body: 'one' },
    ];
    expect(buildId(a)).toBe(buildId([...a].reverse()));
    expect(buildId(a)).toMatch(/^[0-9a-z]{6,12}$/);
    expect(buildId([{ ...a[0]!, body: '<script src="./assets/b.js">' }, a[1]!])).not.toBe(buildId(a));
    expect(buildId([a[0]!, { ...a[1]!, body: 'two' }])).not.toBe(buildId(a));
    expect(buildId([a[0]!, { ...a[1]!, name: 'assets/b.js' }])).not.toBe(buildId(a));
    expect(buildId([...a, { name: 'assets/c.css', body: '' }])).not.toBe(buildId(a));
  });

  it('hashes the place where one part ends and the next begins, and text and bytes alike', () => {
    expect(hashParts(['ab', 'c'])).not.toBe(hashParts(['a', 'bc']));
    expect(hashParts(['abc'])).not.toBe(hashParts(['abd']));
    expect(hashParts([new Uint8Array([97, 98, 99])])).toBe(hashParts(['abc']));
    expect(hashParts(['abc'])).toBe(hashParts(['abc']));
  });

  it('writes the worker with its four values in, as a script that parses', () => {
    const text = renderWorker({ mode: 'app', build: 'abc123', files: ['./', 'assets/index-x.js'] });
    expect(text).toContain('const MODE = "app";');
    expect(text).toContain('const BUILD = "abc123";');
    expect(text).toContain('const FILES = ["./","assets/index-x.js"];');
    // The page removes what the worker made by this prefix: they must be the same one.
    expect(text).toContain(`const PREFIX = ${JSON.stringify(CACHE_PREFIX)};`);
    expect(text).not.toMatch(/__(MODE|BUILD|FILES|PREFIX)__/);
    expect(() => new Function(text)).not.toThrow();
    expect(() => new Function(renderWorker({ mode: 'remove', build: 'x', files: [] }))).not.toThrow();
    // A raw string cannot hold these, and the worker is raw text.
    expect(WORKER_SOURCE).not.toContain('`');
    expect(WORKER_SOURCE).not.toContain('${');
  });

  it('writes the manifest and the worker, with a build name that follows the game', () => {
    const written = {
      'index.html': { type: 'asset' as const, source: '<script defer src="./assets/index-1.js"></script>' },
      'assets/index-1.js': { type: 'chunk' as const, code: 'game one' },
    };
    const first = appFiles(written, 'app');
    expect(first.map((file) => file.fileName)).toEqual([MANIFEST_FILE, WORKER_FILE]);
    expect(first[0]!.source).toBe(manifestJson());
    expect(first[1]!.source).toContain('const FILES = ["./","assets/index-1.js","manifest.webmanifest"];');
    // The same build, the same worker; any change to the game is a new worker, so that browsers install it and replace the cache.
    expect(appFiles(written, 'app')[1]!.source).toBe(first[1]!.source);
    expect(appFiles({ ...written, 'assets/index-1.js': { type: 'chunk', code: 'game two' } }, 'app')[1]!.source).not.toBe(first[1]!.source);
    expect(appFiles({ ...written, 'index.html': { type: 'asset', source: '<script defer src="./assets/index-2.js"></script>' } }, 'app')[1]!.source).not.toBe(first[1]!.source);
    expect(appFiles(written, 'remove')[1]!.source).toContain('const MODE = "remove";');
  });

  it('is a build plugin that runs last and writes both files as assets', () => {
    const plugin = pwa();
    expect(plugin).toMatchObject({ name: 'turbo-mayhem-pwa', apply: 'build', enforce: 'post' });
    const emitted: { fileName: string; source: string }[] = [];
    const hook = plugin.generateBundle as (this: { emitFile(file: { type: string; fileName: string; source: string }): void }, options: unknown, bundle: unknown) => void;
    hook.call({ emitFile: (file) => emitted.push({ fileName: file.fileName, source: file.source }) }, {}, { 'index.html': { type: 'asset', source: '<html>' }, 'assets/index-1.js': { type: 'chunk', code: 'x' } });
    expect(emitted.map((file) => file.fileName)).toEqual([MANIFEST_FILE, WORKER_FILE]);
    expect(emitted[1]!.source).toContain('const MODE = "app";');
  });
});

/* ------------------------------------------------------------------ the worker, run in a make-believe browser */

const ROOT = 'https://game.test/turbo-mayhem/';
const PAGE = '<!doctype html><script defer src="./assets/index-aaa.js"></script>';

interface FakeRequest {
  method: string;
  url: string;
  mode: string;
  cache?: string;
}

interface Answer {
  status?: number;
  body?: string;
  redirected?: boolean;
}

/** The worker's script, run against a fake network, a fake cache storage and fake events: everything it does can be watched. */
function browser(options: { mode?: WorkerMode; build?: string; files?: string[] } = {}) {
  const site = new Map<string, Answer>([
    [ROOT, { body: PAGE }],
    [`${ROOT}assets/index-aaa.js`, { body: 'the game' }],
    [`${ROOT}${MANIFEST_FILE}`, { body: '{}' }],
  ]);
  const calls: { url: string; cache?: string }[] = [];
  const state = { online: true, hangs: false };

  const fetchFake = async (input: string | FakeRequest | Request, init?: { cache?: string }): Promise<Response> => {
    const url = typeof input === 'string' ? input : input.url;
    calls.push({ url, cache: init?.cache ?? (typeof input === 'string' ? undefined : input.cache) });
    if (state.hangs) return new Promise<Response>(() => undefined);
    if (!state.online) throw new TypeError('Failed to fetch');
    const answer = site.get(url.split('?')[0]!);
    if (!answer) return new Response('not found', { status: 404 });
    const response = new Response(answer.body ?? '', { status: answer.status ?? 200 });
    if (answer.redirected) Object.defineProperty(response, 'redirected', { value: true });
    return response;
  };

  const stores = new Map<string, Map<string, Response>>();
  const urlOf = (request: string | { url: string }): string => (typeof request === 'string' ? request : request.url);
  const caches = {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        async match(request: string | { url: string }) {
          return store.get(urlOf(request))?.clone();
        },
        // All or none, as the real one: a file that cannot be had keeps every other out as well.
        async addAll(requests: (string | Request)[]) {
          const got: [string, Response][] = [];
          for (const request of requests) {
            const answer = await fetchFake(request);
            if (!answer.ok) throw new TypeError(`${urlOf(request)} answered ${answer.status}`);
            got.push([urlOf(request), answer]);
          }
          for (const [url, answer] of got) store.set(url, answer);
        },
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
    async match(request: string | { url: string }, query?: { cacheName?: string }) {
      for (const name of query?.cacheName ? [query.cacheName] : [...stores.keys()]) {
        const hit = stores.get(name)?.get(urlOf(request));
        if (hit) return hit.clone();
      }
      return undefined;
    },
  };

  const listeners = new Map<string, (event: unknown) => void>();
  const log = { skipWaiting: 0, claim: 0, unregistered: 0 };
  const scope = {
    location: new URL(`${ROOT}${WORKER_FILE}`),
    registration: {
      async unregister() {
        log.unregistered++;
        return true;
      },
    },
    clients: {
      async claim() {
        log.claim++;
      },
    },
    skipWaiting() {
      log.skipWaiting++;
      return Promise.resolve();
    },
    addEventListener(type: string, listener: (event: unknown) => void) {
      listeners.set(type, listener);
    },
  };

  const text = renderWorker({ mode: options.mode ?? 'app', build: options.build ?? 'b1', files: options.files ?? ['./', 'assets/index-aaa.js', MANIFEST_FILE] });
  // The timers are looked up when they are used, so that a test can take the clock over.
  new Function('self', 'caches', 'fetch', 'setTimeout', 'clearTimeout', text)(
    scope,
    caches,
    fetchFake,
    (fn: () => void, ms: number) => setTimeout(fn, ms),
    (timer: number) => clearTimeout(timer),
  );

  const dispatch = async (type: string): Promise<void> => {
    const waits: Promise<unknown>[] = [];
    listeners.get(type)?.({ waitUntil: (promise: Promise<unknown>) => waits.push(promise) });
    await Promise.all(waits);
  };

  /** What the worker answers to a request, or null when it did not answer (the browser then goes to the network by itself). */
  const ask = async (request: FakeRequest): Promise<Response | null> => {
    const given: { answer?: Promise<Response> } = {};
    listeners.get('fetch')?.({
      request,
      respondWith: (promise: Promise<Response>) => {
        given.answer = promise;
      },
    });
    return given.answer ? given.answer : null;
  };

  const page = (query = ''): FakeRequest => ({ method: 'GET', url: `${ROOT}${query}`, mode: 'navigate', cache: 'default' });
  const file = (url: string, extra: Partial<FakeRequest> = {}): FakeRequest => ({ method: 'GET', url, mode: 'no-cors', cache: 'default', ...extra });
  const kept = (build = 'b1'): Map<string, Response> | undefined => stores.get(`${CACHE_PREFIX}${build}`);

  return {
    site,
    calls,
    state,
    stores,
    listeners,
    log,
    install: () => dispatch('install'),
    activate: () => dispatch('activate'),
    ask,
    page,
    file,
    kept,
  };
}

describe('the worker keeps the game', () => {
  it('keeps the page, the file it names and the manifest in a cache named after the build, and then takes over', async () => {
    const env = browser();
    await env.install();
    expect([...env.kept()!.keys()].sort()).toEqual([ROOT, `${ROOT}assets/index-aaa.js`, `${ROOT}${MANIFEST_FILE}`]);
    expect([...env.stores.keys()]).toEqual([`${CACHE_PREFIX}b1`]);
    expect(env.log.skipWaiting).toBe(1);
  });

  it('asks the server afresh for the page and the manifest, and lets the copy the browser has do for a file with a hash in its name', async () => {
    const env = browser();
    await env.install();
    expect(env.calls.find((call) => call.url === ROOT)?.cache).toBe('reload');
    expect(env.calls.find((call) => call.url === `${ROOT}${MANIFEST_FILE}`)?.cache).toBe('reload');
    expect(env.calls.find((call) => call.url === `${ROOT}assets/index-aaa.js`)?.cache).toBe('default');
  });

  it('keeps nothing, and does not take over, when one of the files cannot be had: the worker in charge stays in charge', async () => {
    const env = browser();
    env.site.delete(`${ROOT}assets/index-aaa.js`);
    await expect(env.install()).rejects.toThrow();
    expect(env.stores.size).toBe(0);
    expect(env.log.skipWaiting).toBe(0);
  });

  it('keeps nothing when the page does not name the files of this build, which is what the server sends while it is being replaced', async () => {
    const env = browser();
    env.site.set(ROOT, { body: '<!doctype html><script defer src="./assets/index-bbb.js"></script>' });
    await expect(env.install()).rejects.toThrow('replaced');
    expect(env.stores.size).toBe(0);
    expect(env.log.skipWaiting).toBe(0);
  });

  it('forgets the other builds when it takes over, and never touches a cache that is not the game\'s', async () => {
    const env = browser();
    await env.install();
    env.stores.set(`${CACHE_PREFIX}old`, new Map());
    env.stores.set('workbox-precache-v2', new Map());
    env.stores.set('another-game', new Map());
    await env.activate();
    expect([...env.stores.keys()].sort()).toEqual([`${CACHE_PREFIX}b1`, 'another-game', 'workbox-precache-v2'].sort());
    expect(env.log.claim).toBe(1);
  });
});

describe('the worker gives the page', () => {
  it('from the network when there is one, asked afresh, and never keeps what it was given (the page and the files of a build go together)', async () => {
    vi.useFakeTimers();
    const env = browser();
    await env.install();
    env.site.set(ROOT, { body: 'the new page' });
    const answer = (await env.ask(env.page('?off=analytics&night')))!;
    expect(await answer.text()).toBe('the new page');
    expect(env.calls.at(-1)).toEqual({ url: `${ROOT}?off=analytics&night`, cache: 'no-cache' });
    expect(await (await env.kept()!.get(ROOT)!.clone()).text()).toBe(PAGE);
    // It does not leave its patience running once the page has come.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('from what was kept when there is no network, whatever the address says after the question mark', async () => {
    const env = browser();
    await env.install();
    await env.activate();
    env.state.online = false;
    for (const query of ['', '?off=analytics', '?safe&night&touch']) expect(await (await env.ask(env.page(query)))!.text(), query).toBe(PAGE);
  });

  it('from what was kept when the server is down (any 5xx), but as it is when the page is not there (a 404 is an answer)', async () => {
    const env = browser();
    await env.install();
    env.site.set(ROOT, { status: 503, body: 'down' });
    expect(await (await env.ask(env.page()))!.text()).toBe(PAGE);
    env.site.set(ROOT, { status: 404, body: 'gone' });
    const missing = (await env.ask(env.page()))!;
    expect([missing.status, await missing.text()]).toEqual([404, 'gone']);
  });

  it('from what was kept when the network does not answer in four seconds, and not before', async () => {
    vi.useFakeTimers();
    const env = browser();
    await env.install();
    env.state.hangs = true;
    let settled = false;
    const pending = env.ask(env.page()).then((response) => {
      settled = true;
      return response;
    });
    await vi.advanceTimersByTimeAsync(3900);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await (await pending)!.text()).toBe(PAGE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('as an error, for the browser to show its own page, when there is no network and nothing was ever kept', async () => {
    const env = browser();
    env.state.online = false;
    await expect(env.ask(env.page())).rejects.toThrow('Failed to fetch');
  });

  it('by leaving a page that was sent on to another address to the browser', async () => {
    const env = browser();
    await env.install();
    env.site.set(ROOT, { body: 'elsewhere', redirected: true });
    const request = env.page();
    await env.ask(request);
    const asked = env.calls.filter((call) => call.url === ROOT);
    // Its own question (afresh), then the request itself, as the browser made it.
    expect(asked.at(-2)?.cache).toBe('no-cache');
    expect(asked.at(-1)?.cache).toBe('default');
  });
});

describe('the worker gives the other files', () => {
  it('from what was kept, without the network, and from the network what was not', async () => {
    const env = browser();
    await env.install();
    await env.activate();
    env.state.online = false;
    expect(await (await env.ask(env.file(`${ROOT}assets/index-aaa.js`)))!.text()).toBe('the game');
    env.state.online = true;
    const before = env.calls.length;
    env.site.set(`${ROOT}assets/other.js`, { body: 'from the server' });
    expect(await (await env.ask(env.file(`${ROOT}assets/other.js`)))!.text()).toBe('from the server');
    expect(env.calls.length).toBe(before + 1);
  });

  it('only from the cache of its own build: what an older build kept is not used', async () => {
    const env = browser({ build: 'b2' });
    env.stores.set(`${CACHE_PREFIX}b1`, new Map([[`${ROOT}assets/index-aaa.js`, new Response('the old game')]]));
    env.site.set(`${ROOT}assets/index-aaa.js`, { body: 'the new game' });
    expect(await (await env.ask(env.file(`${ROOT}assets/index-aaa.js`)))!.text()).toBe('the new game');
  });

  it('and leaves alone what is not for it: a request that is not a GET, what is not of this site (the visit counter) and a browser quirk', async () => {
    const env = browser();
    await env.install();
    expect(await env.ask(env.file(`${ROOT}assets/index-aaa.js`, { method: 'POST' }))).toBeNull();
    expect(await env.ask(env.file('https://pietrorosa77.goatcounter.com/count?p=%2Fturbo-mayhem%2F'))).toBeNull();
    expect(await env.ask(env.file('https://game.test.evil.example/turbo-mayhem/', { mode: 'navigate' }))).toBeNull();
    expect(await env.ask(env.file(`${ROOT}assets/index-aaa.js`, { cache: 'only-if-cached', mode: 'no-cors' }))).toBeNull();
    // ... while the same request in the mode it is allowed in is answered.
    expect(await env.ask(env.file(`${ROOT}assets/index-aaa.js`, { cache: 'only-if-cached', mode: 'same-origin' }))).not.toBeNull();
  });
});

describe('the worker that takes the app away', () => {
  it('keeps nothing, answers nothing, deletes every cache of the game (and no other) and then unregisters itself', async () => {
    const env = browser({ mode: 'remove' });
    env.stores.set(`${CACHE_PREFIX}b1`, new Map());
    env.stores.set(`${CACHE_PREFIX}b0`, new Map());
    env.stores.set('another-game', new Map());
    await env.install();
    expect(env.log.skipWaiting).toBe(1);
    expect(env.calls).toEqual([]);
    expect(env.listeners.has('fetch')).toBe(false);
    await env.activate();
    expect([...env.stores.keys()]).toEqual(['another-game']);
    expect(env.log.unregistered).toBe(1);
    expect(await env.ask(env.page())).toBeNull();
  });
});

/* ------------------------------------------------------------------------- the page's side */

function fakePage(navigator: Partial<InstallHost['navigator']> = {}, modes: string[] = []) {
  const listeners = new Map<string, ((event: Event) => void)[]>();
  const host: InstallHost = {
    addEventListener: (type, listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    matchMedia: (query) => ({ matches: modes.includes(query) }),
    navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/120.0 Mobile', platform: 'Linux armv81', maxTouchPoints: 5, ...navigator },
  };
  const fire = (type: string, event: object = {}): void => listeners.get(type)?.forEach((listener) => listener(event as Event));
  return { host, fire, listeners };
}

function offer(outcome: 'accepted' | 'dismissed' = 'accepted', fails = false) {
  return {
    preventDefault: vi.fn(),
    prompt: vi.fn(async () => {
      if (fails) throw new Error('no');
    }),
    userChoice: Promise.resolve({ outcome }),
  };
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';

describe('the INSTALL APP button', () => {
  it('has nothing to offer until the browser makes an offer, keeps it for the button and keeps the browser\'s own bar off the game', () => {
    const { host, fire } = fakePage();
    const installer = new Installer(host, true);
    expect(installer.state()).toBe('none');
    const event = offer();
    fire('beforeinstallprompt', event);
    expect(installer.state()).toBe('ready');
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('asks the browser when pressed, says what the answer was, and has nothing left to offer after (an offer is good for one use)', async () => {
    const { host, fire } = fakePage();
    const installer = new Installer(host, true);
    const event = offer('accepted');
    fire('beforeinstallprompt', event);
    expect(await installer.install()).toBe('accepted');
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(installer.state()).toBe('none');
    expect(await installer.install()).toBe('unavailable');
    expect(event.prompt).toHaveBeenCalledTimes(1);
  });

  it('says so when the player said no, and when the browser could not ask', async () => {
    const no = fakePage();
    const declined = new Installer(no.host, true);
    no.fire('beforeinstallprompt', offer('dismissed'));
    expect(await declined.install()).toBe('dismissed');
    expect(declined.state()).toBe('none');
    const broken = fakePage();
    const failed = new Installer(broken.host, true);
    broken.fire('beforeinstallprompt', offer('accepted', true));
    expect(await failed.install()).toBe('unavailable');
    expect(await new Installer(fakePage().host, true).install()).toBe('unavailable');
  });

  it('has nothing to offer once the game is installed, whichever way it came to be (the button, the browser\'s menu)', () => {
    const { host, fire } = fakePage();
    const installer = new Installer(host, true);
    fire('beforeinstallprompt', offer());
    fire('appinstalled');
    expect(installer.state()).toBe('none');
    fire('beforeinstallprompt', offer());
    expect(installer.state()).toBe('none');
  });

  it('shows an iPhone or an iPad the way to do it by hand (they have no offer), unless the game is already on the home screen', () => {
    expect(new Installer(fakePage({ userAgent: IPHONE, platform: 'iPhone' }).host, true).state()).toBe('ios');
    // An iPad says it is a Mac, but a Mac has no touch screen.
    expect(new Installer(fakePage({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5 }).host, true).state()).toBe('ios');
    expect(new Installer(fakePage({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0 }).host, true).state()).toBe('none');
    expect(new Installer(fakePage({ userAgent: IPHONE, platform: 'iPhone', standalone: true }).host, true).state()).toBe('none');
  });

  it('knows when it is running as an app (the browser says the display mode, an iPhone says standalone)', () => {
    const navigator = { userAgent: 'x', platform: 'x', maxTouchPoints: 0 };
    expect(runsAsApp({ navigator })).toBe(false);
    for (const mode of ['standalone', 'fullscreen', 'minimal-ui']) expect(runsAsApp({ navigator, matchMedia: (query) => ({ matches: query === `(display-mode: ${mode})` }) }), mode).toBe(true);
    expect(runsAsApp({ navigator, matchMedia: (query) => ({ matches: query === '(display-mode: browser)' }) })).toBe(false);
    expect(runsAsApp({ navigator: { ...navigator, standalone: true } })).toBe(true);
    expect(onApple({ userAgent: IPHONE, platform: 'iPhone', maxTouchPoints: 5 })).toBe(true);
    expect(onApple({ userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120', platform: 'Win32', maxTouchPoints: 10 })).toBe(false);
  });

  it('does not even listen when the app is off, and has nothing to offer, not even an iPhone', () => {
    const { host, listeners } = fakePage({ userAgent: IPHONE, platform: 'iPhone' });
    const installer = new Installer(host, false);
    expect(listeners.size).toBe(0);
    expect(installer.state()).toBe('none');
  });
});

function fakeEnv(over: Partial<PwaEnv> = {}) {
  const registered: { url: string; options: unknown }[] = [];
  const unregistered: string[] = [];
  const deleted: string[] = [];
  const links: string[] = [];
  const mine: WorkerRegistration = { scope: ROOT, unregister: async () => (unregistered.push('mine'), true) };
  const theirs: WorkerRegistration = { scope: 'https://game.test/other-game/', unregister: async () => (unregistered.push('theirs'), true) };
  const env: PwaEnv = {
    enabled: true,
    dev: false,
    baseUri: `${ROOT}?off=analytics`,
    navigator: {
      serviceWorker: {
        register: async (url, options) => {
          registered.push({ url, options });
        },
        getRegistrations: async () => [mine, theirs],
      },
    },
    caches: {
      keys: async () => [`${CACHE_PREFIX}abc`, `${CACHE_PREFIX}def`, 'other-game-1', 'workbox-precache'],
      delete: async (key) => (deleted.push(key), true),
    },
    linkManifest: (href) => void links.push(href),
    loaded: async () => undefined,
    ...over,
  };
  return { env, registered, unregistered, deleted, links };
}

describe('starting the app', () => {
  it('links the manifest at once, waits for the page to have loaded and then registers the worker for the folder of the game', async () => {
    let loaded: () => void = () => undefined;
    const { env, registered, links } = fakeEnv({ loaded: () => new Promise<void>((resolve) => (loaded = resolve)) });
    const started = startPwa(env);
    await Promise.resolve();
    expect(links).toEqual([`${ROOT}${MANIFEST_FILE}`]);
    expect(registered).toEqual([]);
    loaded();
    expect(await started).toBe('registered');
    expect(registered).toEqual([{ url: `${ROOT}${WORKER_FILE}`, options: { scope: ROOT, updateViaCache: 'none' } }]);
  });

  it('finds the worker and the manifest beside the page, whichever page of the folder it is', async () => {
    for (const baseUri of [ROOT, `${ROOT}index.html`, `${ROOT}index.html?off=night#top`]) {
      const { env, registered, links } = fakeEnv({ baseUri });
      expect(await startPwa(env), baseUri).toBe('registered');
      expect(registered[0]!.url).toBe(`${ROOT}${WORKER_FILE}`);
      expect(links[0]).toBe(`${ROOT}${MANIFEST_FILE}`);
    }
  });

  it('takes the app away when it is off: this game\'s worker and caches go, other games\' stay, and nothing is registered or linked', async () => {
    const { env, registered, unregistered, deleted, links } = fakeEnv({ enabled: false });
    expect(await startPwa(env)).toBe('removed');
    expect(unregistered).toEqual(['mine']);
    expect(deleted).toEqual([`${CACHE_PREFIX}abc`, `${CACHE_PREFIX}def`]);
    expect(registered).toEqual([]);
    expect(links).toEqual([]);
  });

  it('can take away a worker when the browser has no cache storage to look at', async () => {
    const { env, unregistered } = fakeEnv({ enabled: false, caches: undefined });
    expect(await startPwa(env)).toBe('removed');
    expect(unregistered).toEqual(['mine']);
  });

  it('does nothing on the dev server (a worker would keep old pieces), in a browser with no workers, or on a page opened from a file', async () => {
    for (const over of [{ dev: true }, { dev: true, enabled: false }, { navigator: {} }, { baseUri: 'file:///C:/game/dist/index.html' }, { baseUri: 'about:blank' }]) {
      const { env, registered, unregistered, deleted, links } = fakeEnv(over);
      expect(await startPwa(env), JSON.stringify(over)).toBe('skipped');
      expect([registered, unregistered, deleted, links].flat()).toEqual([]);
    }
  });

  it('never fails loudly: a browser that refuses leaves the game as it is', async () => {
    const refuses = fakeEnv();
    refuses.env.navigator.serviceWorker!.register = async () => {
      throw new Error('SecurityError');
    };
    expect(await startPwa(refuses.env)).toBe('skipped');
    const cannotList = fakeEnv({ enabled: false });
    cannotList.env.navigator.serviceWorker!.getRegistrations = async () => {
      throw new Error('InvalidStateError');
    };
    expect(await startPwa(cannotList.env)).toBe('skipped');
    expect(await startPwa(fakeEnv({ baseUri: 'not an address' }).env)).toBe('skipped');
  });

  it('removes only what is the game\'s', async () => {
    const { env, unregistered, deleted } = fakeEnv();
    await removeApp(env.navigator.serviceWorker!, env.caches, ROOT);
    expect(unregistered).toEqual(['mine']);
    expect(deleted).toEqual([`${CACHE_PREFIX}abc`, `${CACHE_PREFIX}def`]);
    await removeApp(env.navigator.serviceWorker!, env.caches, 'https://game.test/nowhere/');
    expect(unregistered).toEqual(['mine']);
  });
});

describe('the kill switch of the app', () => {
  it('is on unless the address asks for it off, and ?safe turns it off with the rest', () => {
    expect(resolveFeatures('').pwa).toBe(true);
    expect(resolveFeatures('?off=analytics').pwa).toBe(true);
    expect(resolveFeatures('?off=pwa').pwa).toBe(false);
    expect(resolveFeatures('?off=night,PWA').pwa).toBe(false);
    expect(resolveFeatures('?safe').pwa).toBe(false);
  });
});

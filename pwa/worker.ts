import { CACHE_PREFIX, MANIFEST_FILE, WORKER_FILE } from '../src/core/pwa';

/**
 * `app` keeps the game on the device so that it starts without a connection. `remove` is the way back: a worker that deletes
 * everything the app kept, takes itself away and leaves the page to the network, for the day the app has to go for everybody.
 */
export type WorkerMode = 'app' | 'remove';

/**
 * The service worker, as the text of a script: `renderWorker` fills in the four placeholders on its first lines and the build
 * writes the result out as `sw.js`. It is plain script (no imports, nothing to compile) because that is what a browser takes
 * everywhere, and it is kept in here, as text, because the build's configuration cannot read a file of its own. It has no backtick
 * and no dollar-brace in it, so that it can sit in a raw template string.
 */
export const WORKER_SOURCE = String.raw`'use strict';
/*
 * Turbo Mayhem: the service worker that lets the game start without a connection. The build writes it out (pwa/plugin.ts), filling
 * in the four lines below. The rules it keeps:
 *
 *  - The page is asked of the network first, so a new version of the game reaches everybody who is online as soon as there is one.
 *    The copy that was kept is only for when there is no network, or when it does not answer in a few seconds.
 *  - The files of one build (their names carry a hash of what is in them) are kept together or not at all, in a cache named after
 *    the build, and only once they are all kept does the worker take over and the caches of the other builds go.
 *  - It never touches what is not of this site, and never a cache that does not start with the prefix.
 */
const MODE = __MODE__;
const BUILD = __BUILD__;
const FILES = __FILES__;
const PREFIX = __PREFIX__;

const CACHE = PREFIX + BUILD;
/* How long the page may take to arrive before the copy that was kept is used instead (milliseconds). */
const PATIENCE = 4000;
const here = self.location.href;
const shell = new URL('./', here).href;

/* Deletes the caches of the game, all but the one named. */
async function forget(except) {
  for (const key of await caches.keys()) {
    if (key.indexOf(PREFIX) === 0 && key !== except) await caches.delete(key);
  }
}

/* Keeps the page and the files it names, all of them or none. */
async function keepTheGame() {
  try {
    const cache = await caches.open(CACHE);
    /* A file with a hash in its name never changes, so the copy the browser has will do; the page does change, and is asked for afresh. */
    await cache.addAll(FILES.map((file) => new Request(new URL(file, here).href, { cache: file.indexOf('assets/') === 0 ? 'default' : 'reload' })));
    /* The page and the files it names must be of one build, which they are not if the site was replaced while this was installing: then it starts over the next time. */
    const page = await cache.match(shell);
    const html = page ? await page.text() : '';
    for (const file of FILES) {
      if (file.indexOf('assets/') === 0 && html.indexOf(file) < 0) throw new Error('The site was replaced while the game was being kept');
    }
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
}

/* A promise that fails after a while, and can be told not to. */
function patience(ms) {
  let timer = 0;
  const late = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The page did not come in time')), ms);
  });
  late.cancel = () => clearTimeout(timer);
  return late;
}

/* The page: from the network when there is one, the copy that was kept when there is not. */
async function page(request) {
  const late = patience(PATIENCE);
  try {
    const network = fetch(request.url, { cache: 'no-cache' });
    network.catch(() => undefined);
    const answer = await Promise.race([network, late]);
    /* A page that was sent on to another address is left to the browser, which knows what to do with that. */
    if (answer.redirected) return fetch(request);
    /* A server that is down says so with a 5xx; any other answer, a missing page included, is the answer. */
    if (answer.status < 500) return answer;
  } catch (error) {
    /* No network, or no answer in time. */
  } finally {
    late.cancel();
  }
  const kept = await caches.match(shell, { cacheName: CACHE });
  return kept || fetch(request);
}

/* Any other file of the site: the copy that was kept if there is one, the network if not. */
async function file(request) {
  try {
    const kept = await caches.match(request, { cacheName: CACHE });
    if (kept) return kept;
  } catch (error) {
    /* Fall through to the network. */
  }
  return fetch(request);
}

if (MODE === 'remove') {
  self.addEventListener('install', () => {
    self.skipWaiting();
  });
  self.addEventListener('activate', (event) => {
    event.waitUntil(forget(null).then(() => self.registration.unregister()));
  });
} else {
  self.addEventListener('install', (event) => {
    event.waitUntil(keepTheGame().then(() => self.skipWaiting()));
  });
  self.addEventListener('activate', (event) => {
    event.waitUntil(forget(CACHE).then(() => self.clients.claim()));
  });
  self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    /* A request that only wants what is in the browser's own cache cannot be answered by this one (it is a quirk of the developer tools). */
    if (request.cache === 'only-if-cached' && request.mode !== 'same-origin') return;
    /* What is not of this site (the visit counter, for one) goes to the network as if there were no worker. */
    if (new URL(request.url).origin !== self.location.origin) return;
    event.respondWith(request.mode === 'navigate' ? page(request) : file(request));
  });
}
`;

/** The files the worker keeps, as addresses relative to it: the page (the folder itself), what the build wrote for it, and the manifest. */
export function precacheList(written: readonly string[]): string[] {
  const own = new Set(['index.html', WORKER_FILE, MANIFEST_FILE]);
  const files = written.filter((name) => !own.has(name) && !name.endsWith('.map'));
  return ['./', ...[...new Set(files)].sort(), MANIFEST_FILE];
}

/** A hash of text and bytes, to tell one build from another (not for anything secret): 53 bits, as a short word. */
export function hashParts(parts: readonly (string | Uint8Array)[]): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  const add = (code: number): void => {
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  };
  for (const part of parts) {
    if (typeof part === 'string') for (let i = 0; i < part.length; i++) add(part.charCodeAt(i));
    else for (let i = 0; i < part.length; i++) add(part[i]!);
    // Between two parts, so that where one ends and the next begins matters.
    add(0x1f);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** The name of a build: it changes whenever the name or the contents of any file does, whatever order they are given in. */
export function buildId(files: readonly { name: string; body: string | Uint8Array }[]): string {
  return hashParts([...files].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).flatMap((file) => [file.name, file.body]));
}

/** The text of the worker for a build. */
export function renderWorker(options: { mode: WorkerMode; build: string; files: readonly string[] }): string {
  const values: Record<string, string> = {
    __MODE__: JSON.stringify(options.mode),
    __BUILD__: JSON.stringify(options.build),
    __FILES__: JSON.stringify(options.files),
    __PREFIX__: JSON.stringify(CACHE_PREFIX),
  };
  let text = WORKER_SOURCE;
  for (const [placeholder, value] of Object.entries(values)) {
    const pieces = text.split(placeholder);
    // Each is on one line of the worker and nowhere else: one that is not there, or is there twice, is a change that went wrong.
    if (pieces.length !== 2) throw new Error(`${placeholder} must appear once in the worker, and appears ${pieces.length - 1} times`);
    text = pieces.join(value);
  }
  return text;
}

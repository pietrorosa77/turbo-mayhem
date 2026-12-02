import type { Plugin } from 'vite';
import { MANIFEST_FILE, WORKER_FILE } from '../src/core/pwa';
import { manifestJson } from './manifest';
import { buildId, precacheList, renderWorker, type WorkerMode } from './worker';

/** What the build knows of each file it wrote: the code of a chunk, the contents of an asset. */
type Written = { type: 'chunk'; code: string } | { type: 'asset'; source: string | Uint8Array };

/**
 * The two files the app needs besides the game itself: the manifest, and the worker with the list of the game's files in it. The
 * name of the worker's cache is a hash of those files (and of the manifest), so that every build has a cache of its own.
 */
export function appFiles(written: Readonly<Record<string, Written>>, mode: WorkerMode): { fileName: string; source: string }[] {
  const names = Object.keys(written);
  const files = precacheList(names);
  const manifest = manifestJson();
  const body = (name: string): string | Uint8Array => {
    const file = written[name]!;
    return file.type === 'chunk' ? file.code : file.source;
  };
  // The page has no hash in its name, but it names the files that have one, so it says which build this is as much as they do.
  const parts = names.filter((name) => name === 'index.html' || files.includes(name)).map((name) => ({ name, body: body(name) }));
  const build = buildId([...parts, { name: MANIFEST_FILE, body: manifest }]);
  return [
    { fileName: MANIFEST_FILE, source: manifest },
    { fileName: WORKER_FILE, source: renderWorker({ mode, build, files }) },
  ];
}

/**
 * Writes the manifest and the service worker next to the game. It runs after the rest of the build (`enforce: 'post'`), when the
 * page and the files it names are all there to be counted. `mode: 'remove'` writes a worker that takes the app away instead.
 */
export function pwa(options: { mode?: WorkerMode } = {}): Plugin {
  const mode = options.mode ?? 'app';
  return {
    name: 'turbo-mayhem-pwa',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const { fileName, source } of appFiles(bundle, mode)) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}

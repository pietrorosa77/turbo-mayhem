/*
 * "My song": lets a player hear an audio file of their own as the menu music.
 *
 * The file is picked from the player's computer and kept in this browser's IndexedDB. It is never uploaded
 * and never part of the game or its repository.
 */

const DB_NAME = 'turbo-mayhem-audio';
const STORE = 'songs';
const KEY = 'menu';

export const MAX_SONG_BYTES = 80 * 1024 * 1024;
const AUDIO_EXTENSION = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|weba)$/i;
export const SONG_FILE_ACCEPT = 'audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac';

export interface SongFileInfo {
  name: string;
  type: string;
  size: number;
}

/** Why a file cannot be used as menu music, or null when it is fine. */
export function checkSongFile(file: SongFileInfo): string | null {
  if (file.size <= 0) return 'That file is empty.';
  if (file.size > MAX_SONG_BYTES) return `That file is too big (the limit is ${Math.round(MAX_SONG_BYTES / 1024 / 1024)} MB).`;
  const blankType = file.type === '' || file.type === 'application/octet-stream';
  const audio = file.type.startsWith('audio/') || (blankType && AUDIO_EXTENSION.test(file.name));
  return audio ? null : 'Pick an audio file (MP3, M4A, OGG, WAV or FLAC).';
}

/** A file name without its extension, shortened to fit a menu button. */
export function songLabel(name: string, max = 24): string {
  const base = name.replace(/\.[A-Za-z0-9]{2,5}$/, '').trim() || 'My song';
  return base.length > max ? `${base.slice(0, max - 1).trimEnd()}…` : base;
}

/* ------------------------------------------------------------------ storage */

export interface StoredSong {
  name: string;
  blob: Blob;
}

function isStored(v: unknown): v is StoredSong {
  return typeof v === 'object' && v !== null && typeof (v as StoredSong).name === 'string' && (v as StoredSong).blob instanceof Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function saveMenuSong(name: string, blob: Blob): Promise<void> {
  const record: StoredSong = { name, blob };
  await withStore('readwrite', (store) => store.put(record, KEY));
}

export async function loadMenuSong(): Promise<StoredSong | null> {
  try {
    const value = await withStore<unknown>('readonly', (store) => store.get(KEY));
    return isStored(value) ? value : null;
  } catch {
    return null;
  }
}

export async function clearMenuSong(): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.delete(KEY));
  } catch {
    // Nothing to remove, or storage is unavailable.
  }
}

/* ------------------------------------------------------------------- player */

/** Plays one audio file through the music bus, with fades, looping, and a pause that remembers the position. */
export class CustomSongPlayer {
  private readonly el: HTMLAudioElement;
  private readonly url: string;
  private readonly gain: GainNode;
  private readonly source: MediaElementAudioSourceNode;
  private pauseTimer: number | null = null;
  /** Set when the browser reports that it cannot play the file. */
  failed = false;

  /** `level` sets the loudness relative to the built-in music (store-bought tracks are mastered much hotter). */
  constructor(
    private readonly ctx: AudioContext,
    blob: Blob,
    dest: AudioNode,
    private readonly level = 0.4,
  ) {
    this.url = URL.createObjectURL(blob);
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.loop = true;
    this.el.addEventListener('error', () => {
      this.failed = true;
    });
    this.el.src = this.url;
    this.source = ctx.createMediaElementSource(this.el);
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.source.connect(this.gain);
    this.gain.connect(dest);
  }

  /** Starts playback silently and reports whether the browser really plays the file. */
  probe(timeoutMs = 4000): Promise<boolean> {
    return new Promise((resolve) => {
      const done = (ok: boolean): void => {
        window.clearTimeout(timer);
        this.el.removeEventListener('playing', onPlaying);
        this.el.removeEventListener('error', onError);
        if (ok) this.el.pause();
        resolve(ok);
      };
      const onPlaying = (): void => done(true);
      const onError = (): void => done(false);
      const timer = window.setTimeout(() => done(false), timeoutMs);
      this.el.addEventListener('playing', onPlaying);
      this.el.addEventListener('error', onError);
      this.el.play().catch(() => done(false));
    });
  }

  /** Fades in and plays from where it was paused. 'blocked' means the browser wants a user gesture first. */
  async play(): Promise<'ok' | 'blocked' | 'failed'> {
    if (this.failed) return 'failed';
    if (this.pauseTimer !== null) {
      window.clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    try {
      await this.el.play();
    } catch (e) {
      return e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? 'blocked' : 'failed';
    }
    this.gain.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.25);
    return 'ok';
  }

  /** Fades out, then pauses; the position is kept for the next play(). */
  pause(): void {
    this.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    if (this.pauseTimer !== null) window.clearTimeout(this.pauseTimer);
    this.pauseTimer = window.setTimeout(() => {
      this.pauseTimer = null;
      this.el.pause();
    }, 350);
  }

  dispose(): void {
    if (this.pauseTimer !== null) window.clearTimeout(this.pauseTimer);
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
    URL.revokeObjectURL(this.url);
    this.source.disconnect();
    this.gain.disconnect();
  }
}

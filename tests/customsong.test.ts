import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_SONG_BYTES, checkSongFile, songLabel } from '../src/core/customSong';
import { DEFAULT_SETTINGS, loadSettings } from '../src/core/storage';

describe('menu song files', () => {
  it('accepts audio files, including ones the browser gives no type for', () => {
    expect(checkSongFile({ name: 'a.mp3', type: 'audio/mpeg', size: 4_000_000 })).toBeNull();
    expect(checkSongFile({ name: 'a.m4a', type: 'audio/mp4', size: 4_000_000 })).toBeNull();
    expect(checkSongFile({ name: 'a.FLAC', type: '', size: 30_000_000 })).toBeNull();
    expect(checkSongFile({ name: 'a.ogg', type: 'application/octet-stream', size: 3_000_000 })).toBeNull();
  });

  it('rejects other files, empty files and huge files with a reason', () => {
    expect(checkSongFile({ name: 'cover.png', type: 'image/png', size: 1000 })).toMatch(/audio/i);
    expect(checkSongFile({ name: 'notes.txt', type: '', size: 1000 })).toMatch(/audio/i);
    expect(checkSongFile({ name: 'a.mp3', type: 'audio/mpeg', size: 0 })).toMatch(/empty/i);
    expect(checkSongFile({ name: 'a.wav', type: 'audio/wav', size: MAX_SONG_BYTES + 1 })).toMatch(/too big/i);
    expect(checkSongFile({ name: 'a.wav', type: 'audio/wav', size: MAX_SONG_BYTES })).toBeNull();
  });

  it('turns a file name into a short label', () => {
    expect(songLabel('My Track.mp3')).toBe('My Track');
    expect(songLabel('.mp3')).toBe('My song');
    expect(songLabel('   .flac')).toBe('My song');
    const long = songLabel('A really quite exceptionally long song name here.mp3', 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith('…')).toBe(true);
    expect(songLabel('no extension')).toBe('no extension');
  });
});

describe('settings with the menu song fields', () => {
  const store = (value: unknown): void => {
    vi.stubGlobal('localStorage', {
      getItem: () => (value === undefined ? null : JSON.stringify(value)),
      setItem: () => undefined,
      removeItem: () => undefined,
    });
  };

  afterEach(() => vi.unstubAllGlobals());

  it('default to the built-in theme', () => {
    store(undefined);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.menuSong).toBe('original');
  });

  it('keep a saved choice and file name', () => {
    store({ sound: false, menuSong: 'custom', customSongName: 'a.mp3' });
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, sound: false, menuSong: 'custom', customSongName: 'a.mp3' });
  });

  it('fall back to the built-in theme when the saved values do not make sense', () => {
    store({ menuSong: 'custom' });
    expect(loadSettings().menuSong).toBe('original');
    store({ menuSong: 42, customSongName: 7 });
    expect(loadSettings()).toMatchObject({ menuSong: 'original', customSongName: '' });
    store({ menuSong: 'nonsense', customSongName: 'x.mp3' });
    expect(loadSettings().menuSong).toBe('original');
  });

  it('add the new fields to settings saved by an older version', () => {
    store({ sound: true, music: false, aids: false });
    expect(loadSettings()).toEqual({ ...DEFAULT_SETTINGS, music: false, aids: false });
  });
});

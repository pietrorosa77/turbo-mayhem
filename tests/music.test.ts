import { describe, expect, it } from 'vitest';
import {
  SONG_DEFS,
  THEME_SONG,
  compileSong,
  hitsAt,
  loadSong,
  parseChord,
  parseNote,
  pump,
  songStep,
  type Cursor,
  type Instrument,
  type SongDef,
  type SongId,
} from '../src/core/musicData';
import { THEMES } from '../src/game/data';
import { COUNTDOWN_TIME } from '../src/game/race';

const ids = Object.keys(SONG_DEFS) as SongId[];
const DRUMS: Instrument[] = ['kick', 'snare', 'clap', 'hat', 'openHat', 'crash', 'riser'];

describe('scheduler', () => {
  const STEP = 0.1;
  const LOOKAHEAD = 0.35;
  const run = (cursor: Cursor, now: number): { counter: number; time: number }[] => {
    const out: { counter: number; time: number }[] = [];
    pump(cursor, STEP, now, LOOKAHEAD, (counter, time) => out.push({ counter, time }));
    return out;
  };

  it('hands out notes in order, only as far ahead as the look-ahead window', () => {
    const cursor: Cursor = { counter: 0, nextTime: 1 };
    expect(run(cursor, 0.2)).toHaveLength(0);
    const first = run(cursor, 0.8);
    expect(first.map((s) => s.counter)).toEqual([0, 1]);
    expect(first.map((s) => +s.time.toFixed(2))).toEqual([1, 1.1]);
    const more = run(cursor, 1.05);
    expect(more.map((s) => s.counter)).toEqual([2, 3]);
    expect(more.every((s, i) => i === 0 || s.time > more[i - 1]!.time)).toBe(true);
  });

  it('keeps an even beat across many calls, with no gaps or repeats', () => {
    const cursor: Cursor = { counter: 0, nextTime: 0.12 };
    const all: { counter: number; time: number }[] = [];
    for (let now = 0; now < 5; now += 0.05) all.push(...run(cursor, now));
    all.forEach((s, i) => {
      expect(s.counter).toBe(i);
      expect(s.time).toBeCloseTo(0.12 + i * STEP, 6);
    });
  });

  it('skips what a long stall missed instead of replaying it at once', () => {
    const cursor: Cursor = { counter: 10, nextTime: 2 };
    const out = run(cursor, 6);
    // Four seconds were lost: resume on the beat grid, from "now".
    expect(out[0]!.counter).toBeGreaterThan(10 + 35);
    expect(out[0]!.time).toBeGreaterThanOrEqual(6);
    expect(out.length).toBeLessThanOrEqual(5);
    expect((out[0]!.time - 2) / STEP).toBeCloseTo(Math.round((out[0]!.time - 2) / STEP), 6);
  });

  it('plays a short hiccup late rather than dropping notes', () => {
    const cursor: Cursor = { counter: 0, nextTime: 1 };
    const out = run(cursor, 1.15);
    expect(out[0]!.counter).toBe(0);
    expect(out[0]!.time).toBeGreaterThanOrEqual(1.15);
  });
});

describe('chords and notes', () => {
  it('parse the symbols used in the songs', () => {
    expect(parseChord('Am')).toEqual({ root: 9, tones: [0, 3, 7] });
    expect(parseChord('F#m7')).toEqual({ root: 6, tones: [0, 3, 7, 10] });
    expect(parseChord('Bb')).toEqual({ root: 10, tones: [0, 4, 7] });
    expect(parseChord('E5').tones).toEqual([0, 7]);
    expect(() => parseChord('H')).toThrow();
    expect(() => parseChord('Cfoo')).toThrow();
  });

  it('turn note names into MIDI numbers', () => {
    expect(parseNote('C4')).toBe(60);
    expect(parseNote('A4')).toBe(69);
    expect(parseNote('F#5')).toBe(78);
    expect(parseNote('Bb3')).toBe(58);
    expect(() => parseNote('X4')).toThrow();
  });
});

describe('songs', () => {
  it('compile into whole bars and loop on a bar line', () => {
    for (const id of ids) {
      const song = loadSong(id);
      const bars = SONG_DEFS[id].sections.reduce((n, s) => n + s.bars, 0);
      expect(song.steps.length, id).toBe(bars * 16);
      expect(song.loopStart % 16, id).toBe(0);
      expect(song.loopStart).toBeLessThan(song.steps.length);
      expect(song.steps.every((s) => Array.isArray(s))).toBe(true);
    }
  });

  it('hold valid, playable events', () => {
    for (const id of ids) {
      for (const [i, step] of loadSong(id).steps.entries()) {
        expect(step.length, `${id} step ${i}`).toBeLessThanOrEqual(14);
        for (const hit of step) {
          expect(hit.vel).toBeGreaterThan(0);
          expect(hit.vel).toBeLessThanOrEqual(1);
          expect(hit.steps).toBeGreaterThanOrEqual(1);
          if (DRUMS.includes(hit.inst)) expect(hit.notes).toHaveLength(0);
          else {
            expect(hit.notes.length).toBeGreaterThan(0);
            for (const n of hit.notes) {
              expect(n).toBeGreaterThanOrEqual(28);
              expect(n).toBeLessThanOrEqual(96);
            }
          }
        }
      }
    }
  });

  it('keep every written melody inside the key or the chord, starting each bar on a chord tone', () => {
    for (const id of ids) {
      const def = SONG_DEFS[id];
      const song = loadSong(id);
      let base = 0;
      for (const sec of def.sections) {
        const chords = sec.chords.split(/\s+/).map(parseChord);
        for (let bar = 0; bar < sec.bars; bar++) {
          const chord = chords[bar % chords.length]!;
          const tonePcs = chord.tones.map((t) => (chord.root + t) % 12);
          const leads: { step: number; pc: number }[] = [];
          for (let s = 0; s < 16; s++) {
            for (const h of song.steps[base + bar * 16 + s]!) if (h.inst === 'lead') leads.push({ step: s, pc: h.notes[0]! % 12 });
          }
          if (sec.lead) {
            expect(leads.length, `${id}/${sec.name} bar ${bar}`).toBeGreaterThan(0);
            expect(tonePcs, `${id}/${sec.name} bar ${bar} first note`).toContain(leads[0]!.pc);
            expect(leads[0]!.step).toBe(0);
          }
          for (const l of leads) {
            expect(tonePcs.includes(l.pc) || def.scale.includes(l.pc), `${id}/${sec.name} bar ${bar} step ${l.step}`).toBe(true);
          }
        }
        base += sec.bars * 16;
      }
    }
  });

  it('repeat from the loop point after the last step', () => {
    for (const id of ids) {
      const song = loadSong(id);
      const total = song.steps.length;
      const loop = total - song.loopStart;
      expect(songStep(song, 0)).toBe(0);
      expect(songStep(song, total - 1)).toBe(total - 1);
      expect(songStep(song, total)).toBe(song.loopStart);
      expect(songStep(song, total + loop * 3 + 5)).toBe(song.loopStart + 5);
      expect(hitsAt(song, total * 4 + 3)).toBe(hitsAt(song, songStep(song, total * 4 + 3)));
    }
  });

  it('give the race songs a lead-in that fits the starting countdown', () => {
    for (const id of ids.filter((i) => i !== 'menu')) {
      const song = loadSong(id);
      expect(song.introSeconds, id).toBeGreaterThan(2);
      expect(song.introSeconds, id).toBeLessThanOrEqual(COUNTDOWN_TIME);
    }
  });

  it('pick a song for every kind of track', () => {
    for (const theme of Object.keys(THEMES)) {
      const id = THEME_SONG[theme as keyof typeof THEME_SONG];
      expect(id, theme).toBeDefined();
      expect(id).not.toBe('menu');
      expect(SONG_DEFS[id]).toBeDefined();
    }
  });

  it('start a drum groove on the first beat of each drummed bar', () => {
    for (const id of ids) {
      const def = SONG_DEFS[id];
      const song = loadSong(id);
      let base = 0;
      for (const sec of def.sections) {
        if (sec.drums) expect(song.steps[base]!.some((h) => h.inst === 'kick'), `${id}/${sec.name}`).toBe(true);
        base += sec.bars * 16;
      }
    }
  });

  it('are rejected when a pattern is the wrong length or names something missing', () => {
    const base = SONG_DEFS.menu;
    const broken = (patch: Partial<SongDef>): SongDef => ({ ...base, ...patch });
    expect(() => compileSong(broken({ bassLines: { ...base.bassLines, slow: '1---' } }))).toThrow(/16 steps/);
    expect(() => compileSong(broken({ sections: [{ name: 'intro', bars: 1, chords: 'Am', drums: 'nope' }] }))).toThrow(/nope/);
    expect(() => compileSong(broken({ sections: [{ name: 'intro', bars: 1, chords: 'Zm' }] }))).toThrow(/chord/);
    expect(() => compileSong(broken({ loopFrom: 'missing' }))).toThrow(/missing/);
    expect(() => compileSong(broken({ leads: { chorus: ['C5:4 E5:4'] } }))).toThrow(/steps/);
  });
});

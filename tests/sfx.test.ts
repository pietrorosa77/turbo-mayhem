import { describe, expect, it } from 'vitest';
import { AudioEngine, type Sfx } from '../src/core/audio';

/**
 * A stand-in for the browser's audio context that makes no sound at all: every call is accepted and the sources the
 * engine starts are only counted.
 */
function silentEngine(): { engine: AudioEngine; started: () => number } {
  let started = 0;
  const node: any = new Proxy(() => undefined, {
    get: (_target, prop) => {
      if (prop === 'currentTime') return 0;
      if (prop === 'createOscillator' || prop === 'createBufferSource') {
        return () => {
          started++;
          return node;
        };
      }
      return node;
    },
    set: () => true,
    apply: () => node,
  });
  const engine = new AudioEngine();
  Object.assign(engine as unknown as Record<string, unknown>, { ctx: node, sfxBus: node, noise: node });
  engine.sound = true;
  return { engine, started: () => started };
}

describe('sound effects', () => {
  it('make a sound for every weapon, including the flamethrower, the oil slick, the plasma cannon and the shield', () => {
    const sfx: Sfx[] = ['gun', 'laser', 'missile', 'bomb', 'mine', 'flame', 'oil', 'plasma', 'vaporize', 'shield', 'deflect'];
    for (const name of sfx) {
      const { engine, started } = silentEngine();
      engine.play(name);
      expect(started(), name).toBeGreaterThan(0);
    }
  });

  it('make a sound for the nitro and for the turbo jump going up and coming down', () => {
    for (const name of ['nitro', 'jump', 'land'] as const) {
      const { engine, started } = silentEngine();
      engine.play(name);
      expect(started(), name).toBeGreaterThan(0);
    }
  });

  it('play a stream of deflected bullets as one ping, not ten', () => {
    const once = silentEngine();
    once.engine.play('deflect');
    const many = silentEngine();
    for (let i = 0; i < 10; i++) many.engine.play('deflect');
    expect(many.started()).toBe(once.started());
  });

  it('are skipped, without touching the audio device, while the sound is off', () => {
    const { engine, started } = silentEngine();
    engine.sound = false;
    engine.play('plasma');
    expect(started()).toBe(0);
  });
});

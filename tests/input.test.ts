import { describe, expect, it } from 'vitest';
import { actionsFor } from '../src/core/input';

const press = (code: string, key: string) => actionsFor({ code, key });

describe('keyboard mapping', () => {
  it('maps the standard controls on a QWERTY keyboard', () => {
    expect(press('KeyZ', 'z')).toEqual(['front']);
    expect(press('KeyX', 'X')).toEqual(['rear']);
    expect(press('KeyC', 'c')).toEqual(['mine']);
    expect(press('ArrowUp', 'ArrowUp')).toEqual(['up']);
    expect(press('Escape', 'Escape')).toEqual(['pause']);
  });

  it('triggers exactly one action per key press on other layouts', () => {
    // Dvorak: the key printing "p" sits where QWERTY has R (and vice versa).
    expect(press('KeyR', 'p')).toEqual(['pause']);
    expect(press('KeyP', 'r')).toEqual(['reset']);
    // AZERTY: the key printing "z" is the physical W key.
    expect(press('KeyW', 'z')).toEqual(['front']);
    expect(press('KeyZ', 'w')).toEqual([]);
    // Non-Latin layouts fall back to the physical key.
    expect(press('KeyZ', 'я')).toEqual(['front']);
  });
});

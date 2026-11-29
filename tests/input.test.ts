import { afterEach, describe, expect, it, vi } from 'vitest';
import { Input, actionsFor, type Action } from '../src/core/input';
import { bindKey, defaultBindings, type BindAction, type KeyBindings } from '../src/core/keymap';

const defaults = defaultBindings();

/** The default keys with some of them changed. */
function custom(...edits: [BindAction, number, string][]): KeyBindings {
  let map = defaultBindings();
  for (const [action, position, token] of edits) {
    const result = bindKey(map, action, position, token);
    if (!result.ok) throw new Error(result.reason);
    map = result.bindings;
  }
  return map;
}

const racing = (code: string, key: string, map: KeyBindings = defaults) => actionsFor({ code, key }, map, true);
const inMenu = (code: string, key: string, map: KeyBindings = defaults) => actionsFor({ code, key }, map, false);

describe('the default keys', () => {
  it('drive the car and use the weapons in a race', () => {
    expect(racing('ArrowUp', 'ArrowUp')).toEqual(['accel']);
    expect(racing('ArrowDown', 'ArrowDown')).toEqual(['brake']);
    expect(racing('ArrowLeft', 'ArrowLeft')).toEqual(['steerL']);
    expect(racing('ArrowRight', 'ArrowRight')).toEqual(['steerR']);
    expect(racing('KeyZ', 'z')).toEqual(['front']);
    expect(racing('KeyX', 'X')).toEqual(['rear']);
    expect(racing('KeyC', 'c')).toEqual(['mine']);
    expect(racing('KeyR', 'r')).toEqual(['reset']);
    expect(racing('KeyP', 'p')).toEqual(['pause']);
    expect(racing('KeyM', 'm')).toEqual(['mute']);
    expect(racing('KeyF', 'f')).toEqual(['fps']);
  });

  it('navigate the menus with the arrows, Enter and Backspace', () => {
    expect(inMenu('ArrowUp', 'ArrowUp')).toEqual(['up']);
    expect(inMenu('ArrowDown', 'ArrowDown')).toEqual(['down']);
    expect(inMenu('ArrowLeft', 'ArrowLeft')).toEqual(['left']);
    expect(inMenu('ArrowRight', 'ArrowRight')).toEqual(['right']);
    expect(inMenu('Enter', 'Enter')).toEqual(['confirm']);
    expect(inMenu('Backspace', 'Backspace')).toEqual(['back']);
    // The weapon keys still mount weapons in the garage.
    expect(inMenu('KeyZ', 'z')).toEqual(['front']);
  });

  it('always pause with Escape and confirm with Enter, in a race too', () => {
    expect(racing('Escape', 'Escape')).toEqual(['pause']);
    expect(inMenu('Escape', 'Escape')).toEqual(['pause']);
    expect(racing('Enter', 'Enter')).toEqual(['confirm']);
    expect(racing('NumpadEnter', 'Enter')).toEqual(['confirm']);
  });

  it('do nothing for keys that mean nothing', () => {
    expect(racing('KeyQ', 'q')).toEqual([]);
    expect(racing('Tab', 'Tab')).toEqual([]);
    expect(racing('F5', 'F5')).toEqual([]);
  });
});

describe('keyboard layouts', () => {
  it('trigger exactly one action per key press', () => {
    // Dvorak: the key printing "p" sits where QWERTY has R (and vice versa).
    expect(racing('KeyR', 'p')).toEqual(['pause']);
    expect(racing('KeyP', 'r')).toEqual(['reset']);
    // AZERTY: the key printing "z" is the physical W key.
    expect(racing('KeyW', 'z')).toEqual(['front']);
    expect(racing('KeyZ', 'w')).toEqual([]);
    // Non-Latin layouts fall back to the physical key.
    expect(racing('KeyZ', 'я')).toEqual(['front']);
  });

  it('follow the letter printed on the key for keys the player chose', () => {
    const wasd = custom(['accel', 0, 'w']);
    expect(racing('KeyW', 'w', wasd)).toEqual(['accel']);
    // AZERTY has W elsewhere: the key that prints "w" is the physical Z.
    expect(racing('KeyZ', 'w', wasd)).toEqual(['accel']);
    expect(racing('KeyW', 'z', wasd)).toEqual(['front']);
  });
});

describe('keys the player chose', () => {
  const wasd = custom(['accel', 0, 'w'], ['brake', 0, 's'], ['steerL', 0, 'a'], ['steerR', 0, 'd'], ['front', 0, 'Space']);

  it('replace the old ones in a race', () => {
    expect(racing('KeyW', 'w', wasd)).toEqual(['accel']);
    expect(racing('KeyS', 's', wasd)).toEqual(['brake']);
    expect(racing('KeyA', 'a', wasd)).toEqual(['steerL']);
    expect(racing('KeyD', 'd', wasd)).toEqual(['steerR']);
    expect(racing('Space', ' ', wasd)).toEqual(['front']);
    expect(racing('KeyZ', 'z', wasd)).toEqual([]);
    expect(racing('ArrowUp', 'ArrowUp', wasd)).toEqual([]);
  });

  it('move the menu selection too, next to the arrows that always do', () => {
    expect(inMenu('KeyW', 'w', wasd)).toEqual(['up']);
    expect(inMenu('KeyS', 's', wasd)).toEqual(['down']);
    expect(inMenu('KeyA', 'a', wasd)).toEqual(['left']);
    expect(inMenu('KeyD', 'd', wasd)).toEqual(['right']);
    expect(inMenu('ArrowUp', 'ArrowUp', wasd)).toEqual(['up']);
  });

  it('cannot take the arrows away from the menus', () => {
    const arrowsForWeapons = custom(['front', 0, 'ArrowUp']);
    expect(racing('ArrowUp', 'ArrowUp', arrowsForWeapons)).toEqual(['front']);
    expect(inMenu('ArrowUp', 'ArrowUp', arrowsForWeapons)).toEqual(['up']);
  });

  it('use their second key as well', () => {
    const both = custom(['accel', 1, 'w']);
    expect(racing('ArrowUp', 'ArrowUp', both)).toEqual(['accel']);
    expect(racing('KeyW', 'w', both)).toEqual(['accel']);
  });
});

describe('the keyboard listener', () => {
  type Handler = (e: unknown) => void;

  function keyboard(bindings: KeyBindings, playing = true) {
    const handlers = new Map<string, Handler>();
    vi.stubGlobal('window', { addEventListener: (type: string, fn: Handler) => handlers.set(type, fn) });
    vi.stubGlobal('document', { addEventListener: () => undefined });
    class TextField {}
    vi.stubGlobal('HTMLInputElement', TextField);
    vi.stubGlobal('HTMLTextAreaElement', class {});
    const input = new Input({ bindings: () => bindings, playing: () => playing });
    const pressed: Action[] = [];
    input.onPress((action) => pressed.push(action));
    const event = (code: string, key: string, extra: Record<string, unknown> = {}) => ({
      code,
      key,
      repeat: false,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      target: {},
      preventDefault: vi.fn(),
      ...extra,
    });
    return {
      input,
      pressed,
      TextField,
      down(code: string, key: string, extra?: Record<string, unknown>) {
        const e = event(code, key, extra);
        handlers.get('keydown')!(e);
        return e;
      },
      up(code: string, key: string) {
        handlers.get('keyup')!(event(code, key));
      },
    };
  }

  afterEach(() => vi.unstubAllGlobals());

  it('holds an action down for as long as its key is down', () => {
    const k = keyboard(custom(['accel', 0, 'w']));
    k.down('KeyW', 'w');
    expect(k.input.isDown('accel')).toBe(true);
    expect(k.pressed).toEqual(['accel']);
    // Auto-repeat keeps it held without announcing a new press.
    k.down('KeyW', 'w', { repeat: true });
    expect(k.pressed).toEqual(['accel']);
    k.up('KeyW', 'w');
    expect(k.input.isDown('accel')).toBe(false);
  });

  it('ignores the keys that are no longer bound', () => {
    const k = keyboard(custom(['accel', 0, 'w']));
    k.down('ArrowUp', 'ArrowUp');
    expect(k.input.isDown('accel')).toBe(false);
    expect(k.pressed).toEqual([]);
  });

  it('ignores browser shortcuts such as Ctrl+R and Cmd+F', () => {
    const k = keyboard(defaults);
    const e = k.down('KeyR', 'r', { ctrlKey: true });
    k.down('KeyF', 'f', { metaKey: true });
    k.down('KeyZ', 'z', { altKey: true });
    expect(k.pressed).toEqual([]);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('keeps the page from scrolling or searching on the keys it uses', () => {
    const k = keyboard(custom(['front', 0, 'Space'], ['mine', 0, 'Slash']));
    expect(k.down('Space', ' ').preventDefault).toHaveBeenCalled();
    expect(k.down('Slash', '/').preventDefault).toHaveBeenCalled();
    expect(k.down('ArrowLeft', 'ArrowLeft').preventDefault).toHaveBeenCalled();
    expect(k.down('Escape', 'Escape').preventDefault).not.toHaveBeenCalled();
  });

  it('lets the player type a name without triggering the game keys', () => {
    const k = keyboard(defaults, false);
    const field = new k.TextField();
    k.down('KeyP', 'p', { target: field });
    k.down('KeyM', 'm', { target: field });
    k.down('Backspace', 'Backspace', { target: field });
    expect(k.pressed).toEqual([]);
    k.down('Escape', 'Escape', { target: field });
    k.down('ArrowDown', 'ArrowDown', { target: field });
    expect(k.pressed).toEqual(['pause', 'down']);
  });

  it('hands the next key to whoever is choosing a key, once', () => {
    const k = keyboard(defaults);
    const got: string[] = [];
    k.input.capture((e) => got.push(e.code));
    const first = k.down('KeyZ', 'z');
    expect(got).toEqual(['KeyZ']);
    expect(first.preventDefault).toHaveBeenCalled();
    expect(k.pressed).toEqual([]);
    expect(k.input.isDown('front')).toBe(false);
    // Back to normal afterwards.
    k.down('KeyZ', 'z');
    expect(got).toEqual(['KeyZ']);
    expect(k.pressed).toEqual(['front']);
  });

  it('waits through auto-repeat and can be called off', () => {
    const k = keyboard(defaults);
    const got: string[] = [];
    const stop = k.input.capture((e) => got.push(e.code));
    k.down('Enter', 'Enter', { repeat: true });
    expect(got).toEqual([]);
    stop();
    k.down('KeyX', 'x');
    expect(got).toEqual([]);
    expect(k.pressed).toEqual(['rear']);
  });

  it('can hand over Escape and the keys that are reserved, so the screen can explain', () => {
    const k = keyboard(defaults);
    const got: string[] = [];
    k.input.capture((e) => got.push(e.code));
    k.down('Escape', 'Escape');
    k.input.capture((e) => got.push(e.code));
    k.down('Enter', 'Enter');
    expect(got).toEqual(['Escape', 'Enter']);
    expect(k.pressed).toEqual([]);
  });
});

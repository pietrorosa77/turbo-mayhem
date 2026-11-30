import { afterEach, describe, expect, it, vi } from 'vitest';
import { Input, pressFor, type Action, type Press } from '../src/core/input';
import { bindKey, defaultBindings, slotAction, type BindAction, type DriveAction, type KeyBindings } from '../src/core/keymap';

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

const racing = (code: string, key: string, map: KeyBindings = defaults) => pressFor({ code, key }, map, true);
const inMenu = (code: string, key: string, map: KeyBindings = defaults) => pressFor({ code, key }, map, false);
const press = (action: Action, player: number): Press => ({ action, player });

describe('the default keys', () => {
  it('drive the first player’s car and use the weapons in a race', () => {
    expect(racing('ArrowUp', 'ArrowUp')).toEqual(press('accel', 0));
    expect(racing('ArrowDown', 'ArrowDown')).toEqual(press('brake', 0));
    expect(racing('ArrowLeft', 'ArrowLeft')).toEqual(press('steerL', 0));
    expect(racing('ArrowRight', 'ArrowRight')).toEqual(press('steerR', 0));
    expect(racing('KeyZ', 'z')).toEqual(press('front', 0));
    expect(racing('KeyX', 'X')).toEqual(press('rear', 0));
    expect(racing('KeyC', 'c')).toEqual(press('mine', 0));
    expect(racing('Space', ' ')).toEqual(press('nitro', 0));
    expect(racing('KeyB', 'b')).toEqual(press('jump', 0));
    expect(racing('KeyR', 'r')).toEqual(press('reset', 0));
  });

  it('give each of the other players a corner of the keyboard', () => {
    const second: [string, string, DriveAction][] = [
      ['KeyW', 'w', 'accel'], ['KeyS', 's', 'brake'], ['KeyA', 'a', 'steerL'], ['KeyD', 'd', 'steerR'],
      ['KeyQ', 'q', 'front'], ['KeyE', 'e', 'rear'], ['KeyV', 'v', 'mine'], ['KeyG', 'g', 'nitro'], ['KeyN', 'n', 'jump'], ['KeyT', 't', 'reset'],
    ];
    for (const [code, key, action] of second) expect(racing(code, key), code).toEqual(press(action, 1));
    const third: [string, string, DriveAction][] = [
      ['KeyI', 'i', 'accel'], ['KeyK', 'k', 'brake'], ['KeyJ', 'j', 'steerL'], ['KeyL', 'l', 'steerR'],
      ['KeyU', 'u', 'front'], ['KeyO', 'o', 'rear'], ['Comma', ',', 'mine'], ['KeyH', 'h', 'nitro'], ['KeyY', 'y', 'jump'], ['Period', '.', 'reset'],
    ];
    for (const [code, key, action] of third) expect(racing(code, key), code).toEqual(press(action, 2));
    const fourth: [string, string, DriveAction][] = [
      ['Numpad8', '8', 'accel'], ['Numpad5', '5', 'brake'], ['Numpad4', '4', 'steerL'], ['Numpad6', '6', 'steerR'],
      ['Numpad7', '7', 'front'], ['Numpad9', '9', 'rear'], ['Numpad0', '0', 'mine'], ['NumpadAdd', '+', 'nitro'], ['NumpadSubtract', '-', 'jump'], ['NumpadDecimal', '.', 'reset'],
    ];
    for (const [code, key, action] of fourth) expect(racing(code, key), code).toEqual(press(action, 3));
  });

  it('keep the numpad for its own player whether or not Num Lock is on', () => {
    expect(racing('Numpad8', 'ArrowUp')).toEqual(press('accel', 3));
    expect(racing('Numpad4', 'ArrowLeft')).toEqual(press('steerL', 3));
    expect(racing('Numpad0', 'Insert')).toEqual(press('mine', 3));
    expect(inMenu('Numpad8', 'ArrowUp')).toEqual(press('up', 3));
  });

  it('belong to everybody for pausing, muting and the frame rate', () => {
    expect(racing('KeyP', 'p')).toEqual(press('pause', -1));
    expect(racing('KeyM', 'm')).toEqual(press('mute', -1));
    expect(racing('KeyF', 'f')).toEqual(press('fps', -1));
  });

  it('navigate the menus with the arrows, Enter and Backspace', () => {
    expect(inMenu('ArrowUp', 'ArrowUp')).toEqual(press('up', 0));
    expect(inMenu('ArrowDown', 'ArrowDown')).toEqual(press('down', 0));
    expect(inMenu('ArrowLeft', 'ArrowLeft')).toEqual(press('left', 0));
    expect(inMenu('ArrowRight', 'ArrowRight')).toEqual(press('right', 0));
    expect(inMenu('Enter', 'Enter')).toEqual(press('confirm', -1));
    expect(inMenu('Backspace', 'Backspace')).toEqual(press('back', -1));
    // The weapon keys still mount weapons in the garage.
    expect(inMenu('KeyZ', 'z')).toEqual(press('front', 0));
    expect(inMenu('KeyE', 'e')).toEqual(press('rear', 1));
  });

  it('let every player’s driving keys move around the menus', () => {
    expect(inMenu('KeyS', 's')).toEqual(press('down', 1));
    expect(inMenu('KeyW', 'w')).toEqual(press('up', 1));
    expect(inMenu('KeyJ', 'j')).toEqual(press('left', 2));
    expect(inMenu('KeyL', 'l')).toEqual(press('right', 2));
    expect(inMenu('Numpad6', '6')).toEqual(press('right', 3));
  });

  it('always pause with Escape and confirm with Enter, in a race too', () => {
    expect(racing('Escape', 'Escape')).toEqual(press('pause', -1));
    expect(inMenu('Escape', 'Escape')).toEqual(press('pause', -1));
    expect(racing('Enter', 'Enter')).toEqual(press('confirm', -1));
    expect(racing('NumpadEnter', 'Enter')).toEqual(press('confirm', -1));
  });

  it('do nothing for keys that mean nothing', () => {
    expect(racing('Digit1', '1')).toBeNull();
    expect(racing('Tab', 'Tab')).toBeNull();
    expect(racing('F5', 'F5')).toBeNull();
    expect(inMenu('Digit1', '1')).toBeNull();
  });
});

describe('keyboard layouts', () => {
  it('trigger exactly one action per key press', () => {
    // Dvorak: the key printing "p" sits where QWERTY has R (and vice versa).
    expect(racing('KeyR', 'p')).toEqual(press('pause', -1));
    expect(racing('KeyP', 'r')).toEqual(press('reset', 0));
    // AZERTY: the key printing "z" is the physical W key.
    expect(racing('KeyW', 'z')).toEqual(press('front', 0));
    expect(racing('KeyZ', 'w')).toEqual(press('accel', 1));
    // Non-Latin layouts fall back to the physical key.
    expect(racing('KeyZ', 'я')).toEqual(press('front', 0));
  });

  it('follow the letter printed on the key for keys the player chose', () => {
    const wasd = custom(['accel', 0, 'w']);
    expect(racing('KeyW', 'w', wasd)).toEqual(press('accel', 0));
    // AZERTY has W elsewhere: the key that prints "w" is the physical Z.
    expect(racing('KeyZ', 'w', wasd)).toEqual(press('accel', 0));
    expect(racing('KeyW', 'z', wasd)).toEqual(press('front', 0));
  });
});

describe('keys the player chose', () => {
  const wasd = custom(['accel', 0, 'w'], ['brake', 0, 's'], ['steerL', 0, 'a'], ['steerR', 0, 'd'], ['front', 0, 'Space']);

  it('replace the old ones in a race, and the second player gets the arrows they gave up', () => {
    expect(racing('KeyW', 'w', wasd)).toEqual(press('accel', 0));
    expect(racing('KeyS', 's', wasd)).toEqual(press('brake', 0));
    expect(racing('KeyA', 'a', wasd)).toEqual(press('steerL', 0));
    expect(racing('KeyD', 'd', wasd)).toEqual(press('steerR', 0));
    expect(racing('Space', ' ', wasd)).toEqual(press('front', 0));
    // The space bar was the nitro key, so it and the Z that player 1 gave up traded places.
    expect(racing('KeyZ', 'z', wasd)).toEqual(press('nitro', 0));
    // Player 2 traded places with player 1 and drives with the arrows now.
    expect(racing('ArrowUp', 'ArrowUp', wasd)).toEqual(press('accel', 1));
    expect(racing('ArrowDown', 'ArrowDown', wasd)).toEqual(press('brake', 1));
    expect(racing('ArrowLeft', 'ArrowLeft', wasd)).toEqual(press('steerL', 1));
    expect(racing('ArrowRight', 'ArrowRight', wasd)).toEqual(press('steerR', 1));
    expect(racing('KeyQ', 'q', wasd)).toEqual(press('front', 1));
  });

  it('move the menu selection too, next to the arrows that always do', () => {
    expect(inMenu('KeyW', 'w', wasd)).toEqual(press('up', 0));
    expect(inMenu('KeyS', 's', wasd)).toEqual(press('down', 0));
    expect(inMenu('KeyA', 'a', wasd)).toEqual(press('left', 0));
    expect(inMenu('KeyD', 'd', wasd)).toEqual(press('right', 0));
    expect(inMenu('ArrowUp', 'ArrowUp', wasd)).toEqual(press('up', 1));
  });

  it('cannot take the arrows away from the menus', () => {
    const arrowsForWeapons = custom(['front', 0, 'ArrowUp']);
    expect(racing('ArrowUp', 'ArrowUp', arrowsForWeapons)).toEqual(press('front', 0));
    expect(inMenu('ArrowUp', 'ArrowUp', arrowsForWeapons)).toEqual(press('up', 0));
  });

  it('use their second key as well', () => {
    const both = custom(['accel', 1, 'Digit1']);
    expect(racing('ArrowUp', 'ArrowUp', both)).toEqual(press('accel', 0));
    expect(racing('Digit1', '1', both)).toEqual(press('accel', 0));
  });

  it('give every player the same action names, told apart by the player number', () => {
    const swapped = custom([slotAction(2, 'front'), 0, 'Digit1']);
    expect(racing('Digit1', '1', swapped)).toEqual(press('front', 2));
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
    const pressed: [Action, number][] = [];
    input.onPress((action, player) => pressed.push([action, player]));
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
    const k = keyboard(custom(['accel', 0, 'g']));
    k.down('KeyG', 'g');
    expect(k.input.isDown(0, 'accel')).toBe(true);
    expect(k.pressed).toEqual([['accel', 0]]);
    // Auto-repeat keeps it held without announcing a new press.
    k.down('KeyG', 'g', { repeat: true });
    expect(k.pressed).toEqual([['accel', 0]]);
    k.up('KeyG', 'g');
    expect(k.input.isDown(0, 'accel')).toBe(false);
  });

  it('keeps every player’s keys apart, even when held together', () => {
    const k = keyboard(defaults);
    k.down('ArrowUp', 'ArrowUp');
    k.down('KeyW', 'w');
    k.down('Numpad4', '4');
    k.down('KeyJ', 'j');
    expect(k.input.isDown(0, 'accel')).toBe(true);
    expect(k.input.isDown(1, 'accel')).toBe(true);
    expect(k.input.isDown(3, 'steerL')).toBe(true);
    expect(k.input.isDown(2, 'steerL')).toBe(true);
    expect(k.input.isDown(0, 'steerL')).toBe(false);
    expect(k.input.isDown(2, 'accel')).toBe(false);
    expect(k.input.isDown(1, 'brake')).toBe(false);
    k.up('KeyW', 'w');
    expect(k.input.isDown(1, 'accel')).toBe(false);
    expect(k.input.isDown(0, 'accel')).toBe(true);
    expect(k.pressed.map(([, player]) => player)).toEqual([0, 1, 3, 2]);
    k.input.releaseAll();
    expect(k.input.isDown(0, 'accel')).toBe(false);
    expect(k.input.isDown(3, 'steerL')).toBe(false);
  });

  it('ignores the keys that are no longer bound', () => {
    const k = keyboard(custom(['accel', 0, 'g']));
    k.down('Digit1', '1');
    expect(k.input.isDown(0, 'accel')).toBe(false);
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
    expect(k.down('Numpad8', 'ArrowUp').preventDefault).toHaveBeenCalled();
    expect(k.down('Escape', 'Escape').preventDefault).not.toHaveBeenCalled();
  });

  it('lets the player type a name without triggering the game keys', () => {
    const k = keyboard(defaults, false);
    const field = new k.TextField();
    k.down('KeyP', 'p', { target: field });
    k.down('KeyW', 'w', { target: field });
    k.down('Backspace', 'Backspace', { target: field });
    expect(k.pressed).toEqual([]);
    k.down('Escape', 'Escape', { target: field });
    k.down('ArrowDown', 'ArrowDown', { target: field });
    expect(k.pressed).toEqual([['pause', -1], ['down', 0]]);
  });

  it('hands the next key to whoever is choosing a key, once', () => {
    const k = keyboard(defaults);
    const got: string[] = [];
    k.input.capture((e) => got.push(e.code));
    const first = k.down('KeyZ', 'z');
    expect(got).toEqual(['KeyZ']);
    expect(first.preventDefault).toHaveBeenCalled();
    expect(k.pressed).toEqual([]);
    expect(k.input.isDown(0, 'front')).toBe(false);
    // Back to normal afterwards.
    k.down('KeyZ', 'z');
    expect(got).toEqual(['KeyZ']);
    expect(k.pressed).toEqual([['front', 0]]);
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
    expect(k.pressed).toEqual([['rear', 0]]);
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

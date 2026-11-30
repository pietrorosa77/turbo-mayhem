import { isInfiniteMoney } from '../game/data';

type Attr = string | number | boolean | null | undefined | EventListenerOrEventListenerObject;
export type Child = string | number | Node | null | undefined | false;

/** Tiny hyperscript helper: h('div', { class: 'a', onclick: fn }, child, ...). */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, Attr> | null = null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;
      if (key.startsWith('on') && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
        el.addEventListener(key.slice(2), value as EventListener);
      } else if (key === 'class') {
        el.className = String(value);
      } else if (value === true) {
        el.setAttribute(key, '');
      } else {
        el.setAttribute(key, String(value));
      }
    }
  }
  append(el, children);
  return el;
}

export function append(el: HTMLElement, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(typeof child === 'object' ? child : String(child));
  }
}

export function clear(el: HTMLElement): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Puts text on the clipboard. Resolves to false where the browser does not let the page do that. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Without the clipboard API (an old browser, a page that is not secure) select a hidden box and copy from it.
    const box = h('textarea', { 'aria-hidden': 'true', tabindex: '-1', style: 'position:fixed;left:-9999px;top:0;opacity:0' }, text);
    document.body.append(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    box.remove();
    return ok;
  }
}

export const money = (n: number): string => (isInfiniteMoney(n) ? '$∞' : `$${Math.round(n).toLocaleString('en-US')}`);

export function pips(level: number, max: number): HTMLElement {
  const wrap = h('span', { class: 'pips' });
  for (let i = 0; i < max; i++) wrap.append(h('i', { class: i < level ? 'on' : '' }));
  return wrap;
}

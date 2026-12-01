/**
 * Counting the visits to the game with GoatCounter (https://www.goatcounter.com), which sets no cookies and keeps no personal data:
 * it shows how many people came, from where, on what and when.
 *
 * A visit is reported by asking for one small image from the counter. GoatCounter documents that for the purpose (its `/count`
 * address, https://www.goatcounter.com/help/pixel) and promises to keep it as it is, so nothing else is needed: no script of
 * anybody else runs in the game, which keeps its saves in this browser.
 *
 * Nothing is counted until `COUNTER_CODE` is set, and then only on a page served from `COUNTED_HOSTS`, so a fork of the game, or a
 * copy of it somewhere else, never reports to this site. `?off=analytics` (or `?safe`) counts nothing either, and neither does a
 * browser that says a program is driving it (`navigator.webdriver`, which test tools set).
 */

/**
 * The GoatCounter site that counts the visits (`https://<code>.goatcounter.com`). Empty: nothing is counted. It is typed as a string
 * so that filling it in does not turn it into a literal type, which the tests would then refuse to compare with `''`.
 */
export const COUNTER_CODE: string = '';

/** The only hosts whose pages are counted. */
export const COUNTED_HOSTS: readonly string[] = ['pietrorosa77.github.io'];

/** A site code is a piece of a host name: lower-case letters, digits and hyphens, 2 to 50 of them, none at either end. */
const SITE_CODE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])$/;

export function isSiteCode(code: string): boolean {
  return SITE_CODE.test(code);
}

/** What counts and where. */
export interface Counter {
  /** The site code of the GoatCounter account. */
  code: string;
  hosts: readonly string[];
  /** The kill switch of the feature (`?off=analytics`, `?safe`). */
  enabled: boolean;
}

/** The counter of this game; `enabled` is what the kill switch says. */
export function gameCounter(enabled: boolean): Counter {
  return { code: COUNTER_CODE, hosts: COUNTED_HOSTS, enabled };
}

/** The page a visit is made of, as the browser shows it (and as a test can make it up). */
export interface Page {
  hostname: string;
  pathname: string;
  title: string;
  referrer: string;
  screen: { width: number; height: number; scale: number };
  /** A browser that a program drives, not a person. */
  automated: boolean;
  visible(): boolean;
  /** Calls `fn` once, when the page is shown: a page opened in a tab in the background, or prerendered, is not a visit until then. */
  whenVisible(fn: () => void): void;
  /** Asks for the address. Nothing is read back. */
  send(url: string): void;
}

/** Whether the visits to the pages of this host are counted at all: a site is set up, the switch is on, and the host is one of the counted. */
export function counted(page: Pick<Page, 'hostname'>, counter: Counter): boolean {
  return counter.enabled && isSiteCode(counter.code) && counter.hosts.includes(page.hostname.toLowerCase());
}

/** A referrer without its query and its fragment, which can hold what somebody searched for, or a token. */
function plainReferrer(referrer: string): string {
  try {
    const url = new URL(referrer);
    return `${url.protocol}//${url.host}${url.pathname}`;
  } catch {
    return '';
  }
}

/** The address that reports this visit, or null when it is not one to count. */
export function visitUrl(page: Page, counter: Counter, random: () => number = Math.random): string | null {
  if (!counted(page, counter) || page.automated) return null;
  const query = new URLSearchParams();
  // GoatCounter's own script leaves out what is empty, and so does this.
  const add = (key: string, value: string): void => {
    if (value) query.set(key, value);
  };
  // The path only: the query of the address holds the switches (`?night`, `?off=...`), not anything GoatCounter should see. The folder and
  // its index file are one page.
  add('p', page.pathname.replace(/\/index\.html$/, '/') || '/');
  add('t', page.title);
  add('r', plainReferrer(page.referrer));
  add('s', `${page.screen.width},${page.screen.height},${page.screen.scale}`);
  // Browsers and proxies sometimes keep an answer they were told not to; this is ignored by the counter, and makes every address new.
  add('rnd', random().toString(36).slice(2, 7));
  return `https://${counter.code}.goatcounter.com/count?${query}`;
}

/** Reports this visit when it is one to count: now, or when the page is shown. */
export function countVisit(page: Page, counter: Counter, random: () => number = Math.random): void {
  const url = visitUrl(page, counter, random);
  if (!url) return;
  if (page.visible()) page.send(url);
  else page.whenVisible(() => page.send(url));
}

/** The page the browser shows now. */
export function browserPage(): Page {
  return {
    hostname: location.hostname,
    pathname: location.pathname,
    title: document.title,
    referrer: document.referrer,
    screen: { width: screen.width, height: screen.height, scale: window.devicePixelRatio || 1 },
    automated: navigator.webdriver === true,
    visible: () => document.visibilityState === 'visible',
    whenVisible: (fn) => {
      const shown = (): void => {
        if (document.visibilityState !== 'visible') return;
        document.removeEventListener('visibilitychange', shown);
        fn();
      };
      document.addEventListener('visibilitychange', shown);
    },
    send: (url) => {
      new Image().src = url;
    },
  };
}

import { afterEach, describe, expect, it, vi } from 'vitest';
import { COUNTED_HOSTS, COUNTER_CODE, GAME_EVENTS, browserPage, counted, countEvent, countVisit, eventUrl, eventsOnRaceEnd, eventsOnRaceStart, gameCounter, isSiteCode, visitUrl, type Counter, type GameEvent, type Page } from '../src/core/analytics';

const HOST = 'pietrorosa77.github.io';

function makePage(over: Partial<Page> = {}): Page {
  return {
    hostname: HOST,
    pathname: '/turbo-mayhem/',
    title: 'Turbo Mayhem',
    referrer: '',
    screen: { width: 1920, height: 1080, scale: 2 },
    automated: false,
    visible: () => true,
    whenVisible: () => undefined,
    send: () => undefined,
    ...over,
  };
}

const makeCounter = (over: Partial<Counter> = {}): Counter => ({ code: 'turbomayhem', hosts: [HOST], enabled: true, ...over });

/** The address of a visit that is counted, taken apart. */
function counts(over: Partial<Page> = {}, counter: Counter = makeCounter(), random: () => number = () => 0.5): URL {
  const url = visitUrl(makePage(over), counter, random);
  expect(url).not.toBeNull();
  return new URL(url!);
}

const keys = (url: URL): string[] => [...url.searchParams.keys()].sort();

describe('the address that reports a visit', () => {
  it('asks the counter of the site for one small image, with the page, its title and the size of the screen', () => {
    const url = counts();
    expect(url.origin).toBe('https://turbomayhem.goatcounter.com');
    expect(url.pathname).toBe('/count');
    expect(keys(url)).toEqual(['p', 'rnd', 's', 't']);
    expect(url.searchParams.get('p')).toBe('/turbo-mayhem/');
    expect(url.searchParams.get('t')).toBe('Turbo Mayhem');
    expect(url.searchParams.get('s')).toBe('1920,1080,2');
  });

  it('is a new address every time, so that no browser or proxy keeps the answer', () => {
    expect(counts({}, makeCounter(), () => 0.25).searchParams.get('rnd')).not.toBe(counts({}, makeCounter(), () => 0.75).searchParams.get('rnd'));
  });

  it('reports the folder and its index file as the one page they are, so that the numbers are not split between two', () => {
    const path = (pathname: string): string | null => counts({ pathname }).searchParams.get('p');
    expect(path('/turbo-mayhem/index.html')).toBe('/turbo-mayhem/');
    expect(path('/turbo-mayhem/')).toBe('/turbo-mayhem/');
    expect(path('/index.html')).toBe('/');
    expect(path('')).toBe('/');
    // A name that only ends in the same letters is another page.
    expect(path('/turbo-mayhem/myindex.html')).toBe('/turbo-mayhem/myindex.html');
  });

  it('keeps whatever is in the title from turning into parts of the request', () => {
    const url = counts({ title: 'A&b=c#d? é\n' });
    expect(url.searchParams.get('t')).toBe('A&b=c#d? é\n');
    expect(keys(url)).toEqual(['p', 'rnd', 's', 't']);
    expect(url.hash).toBe('');
  });

  it('sends the referrer without its query and its fragment, which can hold what somebody searched for, or a token', () => {
    const referrer = (value: string): string | null => counts({ referrer: value }).searchParams.get('r');
    expect(referrer('https://www.google.com/search?q=turbo+mayhem&token=1#top')).toBe('https://www.google.com/search');
    expect(referrer('https://www.reddit.com/')).toBe('https://www.reddit.com/');
    expect(referrer('android-app://com.google.android.gm/')).toBe('android-app://com.google.android.gm/');
    // A fragment on its own, a name and password, and a port: only the last of them is kept.
    expect(referrer('https://example.com/a#secret')).toBe('https://example.com/a');
    expect(referrer('https://user:pass@example.com/path?x=1')).toBe('https://example.com/path');
    expect(referrer('http://localhost:8080/x?y=1#z')).toBe('http://localhost:8080/x');
    // Nothing is sent for nothing, or for what is not an address.
    expect(referrer('')).toBeNull();
    expect(referrer('not an address')).toBeNull();
  });

  it('is not made for a site that is not set up, nor for a code that could not be one, since it becomes part of a host name', () => {
    for (const code of ['', 'A', 'Turbo', 'a', '-ab', 'ab-', 'a.b', 'a/b', 'evil.com/x', 'a b', 'ab@evil.com', 'ab#', 'ab?', '..', 'ünï', 'a'.repeat(51), 'turbomayhem.goatcounter.com']) {
      expect(isSiteCode(code), JSON.stringify(code)).toBe(false);
      expect(visitUrl(makePage(), makeCounter({ code })), JSON.stringify(code)).toBeNull();
    }
    for (const code of ['ab', 'a1', 'turbo-mayhem', 'a'.repeat(50)]) {
      expect(isSiteCode(code), code).toBe(true);
      expect(counts({}, makeCounter({ code })).host, code).toBe(`${code}.goatcounter.com`);
    }
  });

  it('is made only for the pages of the hosts that are meant: not a fork, not a copy, not localhost, not a file', () => {
    for (const hostname of ['', 'localhost', '127.0.0.1', '192.168.1.20', 'someone-else.github.io', 'pietrorosa77.github.io.evil.com', 'evil-pietrorosa77.github.io', 'www.pietrorosa77.github.io', 'github.io']) {
      expect(counted({ hostname }, makeCounter()), JSON.stringify(hostname)).toBe(false);
      expect(visitUrl(makePage({ hostname }), makeCounter()), JSON.stringify(hostname)).toBeNull();
    }
    // A host name has no case.
    expect(counted({ hostname: 'PietroRosa77.GitHub.io' }, makeCounter())).toBe(true);
  });

  it('is not made with the switch off, nor for a browser that a program drives, though the page is still one that counts', () => {
    expect(visitUrl(makePage(), makeCounter({ enabled: false }))).toBeNull();
    expect(counted({ hostname: HOST }, makeCounter({ enabled: false }))).toBe(false);
    expect(visitUrl(makePage({ automated: true }), makeCounter())).toBeNull();
    // The line about counting in the credits is for everybody who reads it, a program or not.
    expect(counted({ hostname: HOST }, makeCounter())).toBe(true);
  });

  it('is set up in the repository with a code that can be one or with none, and with hosts that are real sites, not this machine or an address', () => {
    expect(COUNTER_CODE === '' || isSiteCode(COUNTER_CODE), 'COUNTER_CODE').toBe(true);
    expect(COUNTED_HOSTS.length).toBeGreaterThan(0);
    for (const host of COUNTED_HOSTS) {
      expect(host).toMatch(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/);
      // Counting from a developer's machine, or from a fork run on a network, would put their visits in this site.
      expect(host, host).toContain('.');
      expect(host, host).not.toMatch(/^(?:localhost|\d+\.\d+\.\d+\.\d+)$/);
      expect(host, host).not.toMatch(/\.localhost$/);
    }
    expect(gameCounter(false).enabled).toBe(false);
    expect(gameCounter(true)).toEqual({ code: COUNTER_CODE, hosts: COUNTED_HOSTS, enabled: true });
  });
});

describe('reporting a visit', () => {
  it('sends the address once when the page is shown, and waits for it when it is not', () => {
    const sent: string[] = [];
    countVisit(makePage({ send: (url) => sent.push(url) }), makeCounter());
    expect(sent).toHaveLength(1);

    sent.length = 0;
    let shown: (() => void) | undefined;
    countVisit(makePage({ visible: () => false, whenVisible: (fn) => (shown = fn), send: (url) => sent.push(url) }), makeCounter());
    expect(sent).toHaveLength(0);
    shown!();
    expect(sent).toHaveLength(1);
  });

  it('sends nothing, and waits for nothing, for a visit that is not counted', () => {
    const sent: string[] = [];
    let waited = 0;
    const page = makePage({ visible: () => false, whenVisible: () => waited++, send: (url) => sent.push(url) });
    for (const counter of [makeCounter({ code: '' }), makeCounter({ enabled: false }), makeCounter({ hosts: [] })]) countVisit(page, counter);
    countVisit({ ...page, automated: true }, makeCounter());
    expect(sent).toHaveLength(0);
    expect(waited).toBe(0);
  });
});

describe('the address that reports what is played', () => {
  const happened = (name: GameEvent, over: Partial<Page> = {}, counter: Counter = makeCounter(), random: () => number = () => 0.5): URL => {
    const url = eventUrl(makePage(over), counter, name, random);
    expect(url, name).not.toBeNull();
    return new URL(url!);
  };

  it('is the image of the counter once more, as an event with a name, and with nothing of the page, the visitor or the game', () => {
    const url = happened('race-started');
    expect(url.origin).toBe('https://turbomayhem.goatcounter.com');
    expect(url.pathname).toBe('/count');
    expect(keys(url)).toEqual(['e', 'ns', 'p', 'rnd', 't']);
    expect(url.searchParams.get('p')).toBe('race-started');
    expect(url.searchParams.get('t')).toBe('Race started');
    expect(url.searchParams.get('e')).toBe('true');
  });

  it('counts every time it happens, which a visit does not ask for: what is wanted is how many races there were, not how many people raced', () => {
    expect(happened('race-finished').searchParams.get('ns')).toBe('true');
    expect(counts().searchParams.has('ns')).toBe(false);
    expect(counts().searchParams.has('e')).toBe(false);
  });

  it('has a name and a title for each thing the game reports, in plain words that do not start with a slash', () => {
    const names = Object.keys(GAME_EVENTS) as GameEvent[];
    // These names are what the dashboard shows and what the README tells to look for: a new name would split the numbers in two.
    expect([...names].sort()).toEqual(['championship-finished', 'championship-started', 'practice-started', 'race-finished', 'race-started']);
    for (const name of names) {
      expect(name, name).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      // Every one of them, not just one: each is an event (e), counted every time (ns), and carries nothing but its name and title.
      const url = happened(name);
      expect(keys(url), name).toEqual(['e', 'ns', 'p', 'rnd', 't']);
      expect(url.searchParams.get('p'), name).toBe(name);
      expect(url.searchParams.get('t'), name).toBe(GAME_EVENTS[name]);
      expect(url.searchParams.get('e'), name).toBe('true');
      expect(url.searchParams.get('ns'), name).toBe('true');
    }
    expect(new Set(names.map((name) => GAME_EVENTS[name])).size).toBe(names.length);
  });

  it('is made only where a visit is: with a site, on a counted host, with the switch on, and not for a program', () => {
    for (const [why, over, counter] of [
      ['no site', {}, makeCounter({ code: '' })],
      ['a code that could not be one', {}, makeCounter({ code: 'a.b' })],
      ['localhost', { hostname: 'localhost' }, makeCounter()],
      ['a fork', { hostname: 'someone-else.github.io' }, makeCounter()],
      ['the switch off', {}, makeCounter({ enabled: false })],
      ['a program', { automated: true }, makeCounter()],
    ] as const) {
      expect(eventUrl(makePage(over), counter, 'race-started'), why).toBeNull();
    }
  });
});

describe('what the start and the end of a race report', () => {
  it('reports the race that starts, and not its restart from the pause menu, which is the same race again, nor practice, which is not a race', () => {
    expect(eventsOnRaceStart({ restart: false, practice: false })).toEqual(['race-started']);
    expect(eventsOnRaceStart({ restart: true, practice: false })).toEqual([]);
    expect(eventsOnRaceStart({ restart: false, practice: true })).toEqual([]);
    expect(eventsOnRaceStart({ restart: true, practice: true })).toEqual([]);
  });

  it('reports the race that ends, and the championship with it only when that was the last race of the season; practice reports nothing', () => {
    expect(eventsOnRaceEnd({ practice: false, seasonOver: false })).toEqual(['race-finished']);
    expect(eventsOnRaceEnd({ practice: false, seasonOver: true })).toEqual(['race-finished', 'championship-finished']);
    expect(eventsOnRaceEnd({ practice: true, seasonOver: false })).toEqual([]);
    // A practice session has no season to end.
    expect(eventsOnRaceEnd({ practice: true, seasonOver: true })).toEqual([]);
  });

  it('only ever names events that exist', () => {
    const known = Object.keys(GAME_EVENTS);
    for (const restart of [true, false]) for (const practice of [true, false]) for (const event of eventsOnRaceStart({ restart, practice })) expect(known).toContain(event);
    for (const practice of [true, false]) for (const seasonOver of [true, false]) for (const event of eventsOnRaceEnd({ practice, seasonOver })) expect(known).toContain(event);
  });
});

describe('reporting what is played', () => {
  it('sends the address at once, as many times as it happens, and nothing when it is not to be counted', () => {
    const sent: string[] = [];
    const page = makePage({ send: (url) => sent.push(url) });
    let n = 0;
    const random = (): number => ++n / 10;
    countEvent(page, makeCounter(), 'race-started', random);
    countEvent(page, makeCounter(), 'race-started', random);
    countEvent(page, makeCounter(), 'race-finished', random);
    expect(sent).toHaveLength(3);
    expect(new Set(sent).size).toBe(3);

    sent.length = 0;
    for (const counter of [makeCounter({ code: '' }), makeCounter({ enabled: false }), makeCounter({ hosts: [] })]) countEvent(page, counter, 'race-started');
    countEvent({ ...page, automated: true }, makeCounter(), 'race-started');
    expect(sent).toHaveLength(0);
  });
});

describe('the page of the browser', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A browser that is just enough for `browserPage`: where it is, what it shows, and the images it was asked for. */
  function stubBrowser(over: { hostname?: string; webdriver?: boolean; visibility?: string } = {}) {
    const listeners = new Set<() => void>();
    const images: { src: string }[] = [];
    const doc = {
      title: 'Turbo Mayhem',
      referrer: 'https://www.reddit.com/r/games/comments/abc?utm=1',
      visibilityState: over.visibility ?? 'visible',
      addEventListener: (_type: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_type: string, fn: () => void) => listeners.delete(fn),
    };
    vi.stubGlobal('location', { hostname: over.hostname ?? HOST, pathname: '/turbo-mayhem/', search: '?night&off=hazards', hash: '#x' });
    vi.stubGlobal('document', doc);
    vi.stubGlobal('navigator', { webdriver: over.webdriver });
    vi.stubGlobal('screen', { width: 1366, height: 768 });
    vi.stubGlobal('window', { devicePixelRatio: 1.25 });
    vi.stubGlobal(
      'Image',
      class {
        src = '';
        constructor() {
          images.push(this);
        }
      },
    );
    return { doc, listeners, images };
  }

  it('is reported with its path and nothing of the query of the address, which holds the switches of the game', () => {
    const { images } = stubBrowser();
    // A fixed random number: the address is then the same every time, and cannot happen to spell one of the words looked for below.
    countVisit(browserPage(), makeCounter(), () => 0.5);
    expect(images).toHaveLength(1);
    const url = new URL(images[0]!.src);
    expect(url.searchParams.get('p')).toBe('/turbo-mayhem/');
    expect(url.searchParams.get('t')).toBe('Turbo Mayhem');
    expect(url.searchParams.get('r')).toBe('https://www.reddit.com/r/games/comments/abc');
    expect(url.searchParams.get('s')).toBe('1366,768,1.25');
    for (const text of ['night', 'hazards', 'off', '#x']) expect(images[0]!.src, text).not.toContain(text);
  });

  it('is the page of a program, and not a visit, when the browser says it is driven by one', () => {
    for (const [webdriver, automated] of [[true, true], [false, false], [undefined, false]] as const) {
      stubBrowser({ webdriver });
      expect(browserPage().automated, String(webdriver)).toBe(automated);
    }
    const { images } = stubBrowser({ webdriver: true });
    countVisit(browserPage(), makeCounter());
    expect(images).toHaveLength(0);
  });

  it('reports what is played from the page, as an image, and tells nothing of the address or of where the visitor came from', () => {
    const { images } = stubBrowser();
    countEvent(browserPage(), makeCounter(), 'championship-started', () => 0.5);
    expect(images).toHaveLength(1);
    const url = new URL(images[0]!.src);
    expect(url.searchParams.get('p')).toBe('championship-started');
    expect(url.searchParams.get('e')).toBe('true');
    for (const text of ['night', 'hazards', 'reddit', '1366']) expect(images[0]!.src, text).not.toContain(text);

    const driven = stubBrowser({ webdriver: true });
    countEvent(browserPage(), makeCounter(), 'race-started');
    expect(driven.images).toHaveLength(0);
    const elsewhere = stubBrowser({ hostname: 'localhost' });
    countEvent(browserPage(), makeCounter(), 'race-started');
    expect(elsewhere.images).toHaveLength(0);
  });

  it('sends nothing from a page on a host that is not counted', () => {
    const { images } = stubBrowser({ hostname: 'localhost' });
    countVisit(browserPage(), makeCounter());
    expect(images).toHaveLength(0);
  });

  it('waits for a page that is in a tab in the background, and then reports it just once', () => {
    const { doc, listeners, images } = stubBrowser({ visibility: 'hidden' });
    countVisit(browserPage(), makeCounter());
    expect(images).toHaveLength(0);
    expect(listeners.size).toBe(1);

    const [shown] = [...listeners];
    // Still hidden when the visibility changes (to prerender, say): not yet.
    doc.visibilityState = 'prerender';
    shown!();
    expect(images).toHaveLength(0);
    expect(listeners.size).toBe(1);

    doc.visibilityState = 'visible';
    shown!();
    expect(images).toHaveLength(1);
    // The listener is gone, so coming back to the tab again is not another visit.
    expect(listeners.size).toBe(0);
  });
});

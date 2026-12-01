import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGameStore, NARROW_QUERY, TICK_MS } from './store';

function keyEvent(type: 'keydown' | 'keyup', code: string, extra: object = {}) {
  let prevented = false;
  const ev = Object.assign(new Event(type, { cancelable: true }), { code, repeat: false, ...extra });
  const original = ev.preventDefault.bind(ev);
  ev.preventDefault = () => {
    prevented = true;
    original();
  };
  return { ev, wasPrevented: () => prevented };
}

describe('game store', () => {
  const make = () => createGameStore({ random: () => 0, now: () => 0 }); // every target is J

  it('counts one key press as exactly one attempt', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    win.dispatchEvent(keyEvent('keydown', 'KeyH').ev);
    win.dispatchEvent(keyEvent('keyup', 'KeyH').ev);
    expect(store.getSnapshot().state.attempts).toBe(1);
    expect(store.getSnapshot().state.errors).toBe(1);
  });

  it('applies the preventDefault the core asks for, and only that', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    const scored = keyEvent('keydown', 'KeyJ');
    win.dispatchEvent(scored.ev);
    expect(scored.wasPrevented()).toBe(true);
    const space = keyEvent('keydown', 'Space');
    win.dispatchEvent(space.ev);
    expect(space.wasPrevented()).toBe(false);
  });

  it('stops listening after detach', () => {
    const store = make();
    const win = new EventTarget();
    const detach = store.attach(win);
    detach();
    win.dispatchEvent(keyEvent('keydown', 'KeyJ').ev);
    expect(store.getSnapshot().state.attempts).toBe(0);
  });

  it('notifies subscribers and keeps the snapshot stable between changes', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    let calls = 0;
    store.subscribe(() => calls++);
    const before = store.getSnapshot();
    expect(store.getSnapshot()).toBe(before);
    win.dispatchEvent(keyEvent('keydown', 'KeyJ').ev);
    expect(calls).toBe(1);
    expect(store.getSnapshot()).not.toBe(before);
  });

  it('flags the last attempt as wrong, then clears it on a correct one', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    win.dispatchEvent(keyEvent('keydown', 'KeyH').ev);
    expect(store.getSnapshot().state.lastAttemptWrong).toBe(true);
    win.dispatchEvent(keyEvent('keydown', 'KeyJ').ev);
    expect(store.getSnapshot().state.lastAttemptWrong).toBe(false);
  });

  const down = (win: EventTarget, code: string, extra: object = {}) =>
    win.dispatchEvent(keyEvent('keydown', code, extra).ev);

  it('a window blur between a modifier and the trigger clears the held set', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    down(win, 'KeyS');
    win.dispatchEvent(new Event('blur'));
    down(win, 'KeyJ');
    expect(store.getSnapshot().state).toMatchObject({ attempts: 1, errors: 0 });
  });

  const fakeDoc = (visibilityState: string) => Object.assign(new EventTarget(), { visibilityState });

  it('a hidden visibilitychange clears the held set', () => {
    const store = make();
    const win = new EventTarget();
    const doc = fakeDoc('hidden');
    store.attach(win, doc);
    down(win, 'KeyS');
    doc.dispatchEvent(new Event('visibilitychange'));
    down(win, 'KeyJ');
    expect(store.getSnapshot().state.errors).toBe(0);
  });

  it('a visible visibilitychange does not clear the held set', () => {
    const store = make();
    const win = new EventTarget();
    const doc = fakeDoc('visible');
    store.attach(win, doc);
    down(win, 'KeyS');
    doc.dispatchEvent(new Event('visibilitychange'));
    down(win, 'KeyJ');
    expect(store.getSnapshot().state.errors).toBe(1);
  });

  it('a composing keydown is ignored', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    down(win, 'KeyH', { isComposing: true });
    expect(store.getSnapshot().state.attempts).toBe(0);
  });

  it('shiftKey on the event is forwarded', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    down(win, 'KeyJ', { shiftKey: true });
    expect(store.getSnapshot().state.errors).toBe(1);
  });

  it('a modifier keydown does not notify subscribers', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    let calls = 0;
    store.subscribe(() => calls++);
    const before = store.getSnapshot();
    down(win, 'KeyS');
    expect(calls).toBe(0);
    expect(store.getSnapshot()).toBe(before);
  });

  it('restart notifies once and clears lastAttemptWrong', () => {
    const store = make();
    const win = new EventTarget();
    store.attach(win);
    down(win, 'KeyH');
    expect(store.getSnapshot().state.lastAttemptWrong).toBe(true);
    let calls = 0;
    store.subscribe(() => calls++);
    store.restart();
    expect(calls).toBe(1);
    expect(store.getSnapshot().state.lastAttemptWrong).toBe(false);
  });

  it('a solo release publishes a snapshot', () => {
    const store = createGameStore({ random: () => 0, now: () => 0, soloTriggers: new Set(['KeyB']) });
    const win = new EventTarget();
    store.attach(win);
    let calls = 0;
    store.subscribe(() => calls++);
    win.dispatchEvent(keyEvent('keydown', 'KeyB').ev);
    expect(calls).toBe(0);
    win.dispatchEvent(keyEvent('keyup', 'KeyB').ev);
    expect(calls).toBe(1);
    expect(store.getSnapshot().state.attempts).toBe(1);
  });

  it('configure publishes once and applies the setting', () => {
    const store = make();
    let calls = 0;
    store.subscribe(() => calls++);
    store.configure({ showShortcuts: true });
    expect(calls).toBe(1);
    expect(store.getSnapshot().state.showShortcuts).toBe(true);
    store.configure({ drillId: 'KeyS' });
    expect(calls).toBe(2);
    expect(store.getSnapshot().state.drillId).toBe('KeyS');
  });

  it('a keydown with metaKey clears a held letter modifier', () => {
    const store = make(); // every target is J
    const win = new EventTarget();
    store.attach(win);
    down(win, 'KeyS');
    down(win, 'MetaLeft', { metaKey: true });
    win.dispatchEvent(keyEvent('keyup', 'MetaLeft').ev); // the S keyup was lost by the OS
    down(win, 'KeyJ');
    expect(store.getSnapshot().state).toMatchObject({ attempts: 1, errors: 0, index: 1 });
  });

  it('configure({ noRepeats: true }) calls onConfigure with noRepeats and the other settings, and publishes once', () => {
    const seen: unknown[] = [];
    const store = createGameStore({ random: () => 0, now: () => 0, drillId: 'KeyR', duration: 15, onConfigure: (s) => seen.push(s) });
    let calls = 0;
    store.subscribe(() => calls++);
    store.configure({ noRepeats: true });
    expect(calls).toBe(1);
    expect(seen).toEqual([{ drillId: 'KeyR', showShortcuts: false, duration: 15, noRepeats: true }]);
    expect(store.getSnapshot().state.noRepeats).toBe(true);
  });
});

describe('game store focus', () => {
  /** An attached store in a focused run, and a count of publishes from here on. */
  function focused() {
    const store = createGameStore({ random: () => 0, now: () => 0 });
    const win = new EventTarget();
    const detach = store.attach(win);
    win.dispatchEvent(keyEvent('keydown', 'KeyJ').ev);
    const published = vi.fn();
    store.subscribe(published);
    const state = () => store.getSnapshot().state;
    return { store, win, state, published, detach };
  }

  afterEach(() => vi.useRealTimers());

  for (const type of ['pointermove', 'pointerdown']) {
    it(`a ${type} ends focus and publishes once, however many follow`, () => {
      const { store, win, state, published, detach } = focused();
      win.dispatchEvent(new Event(type));
      win.dispatchEvent(new Event(type));
      expect(state().focused).toBe(false);
      expect(published).toHaveBeenCalledTimes(1);
      detach();
      store.restart();
    });
  }

  it('a pointermove outside a run publishes nothing', () => {
    const store = createGameStore({ random: () => 0, now: () => 0 });
    const win = new EventTarget();
    store.attach(win);
    const published = vi.fn();
    store.subscribe(published);
    win.dispatchEvent(new Event('pointermove'));
    expect(published).not.toHaveBeenCalled();
  });

  it('stops listening to the pointer after detach', () => {
    const { win, state, detach } = focused();
    detach();
    win.dispatchEvent(new Event('pointermove'));
    win.dispatchEvent(new Event('pointerdown'));
    expect(state().focused).toBe(true);
  });
});

describe('game store ticker', () => {
  beforeEach(() => {
    vi.useFakeTimers(); // fakes Date too: the clock below moves with the timers
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const FULL = 15_000;
  /** An attached store on J targets with a 15 s run, and a count of publishes. */
  function timed() {
    const store = createGameStore({ random: () => 0, now: () => Date.now(), duration: 15 });
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const detach = store.attach(win, doc);
    const published = vi.fn();
    store.subscribe(published);
    const key = (code: string) => {
      win.dispatchEvent(keyEvent('keydown', code).ev);
      win.dispatchEvent(keyEvent('keyup', code).ev);
    };
    const show = () => doc.dispatchEvent(new Event('visibilitychange'));
    const state = () => store.getSnapshot().state;
    return { store, key, show, state, published, detach };
  }

  it('runs no timer before the first attempt, and a modifier does not start one', () => {
    const { key } = timed();
    expect(vi.getTimerCount()).toBe(0);
    key('KeyS');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts exactly one interval at the first attempt', () => {
    const { key } = timed();
    key('KeyJ');
    key('KeyJ');
    key('KeyH');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('publishes once a second, not at every tick', () => {
    const { key, state, published } = timed();
    key('KeyJ');
    published.mockClear();
    vi.advanceTimersByTime(3000 + TICK_MS);
    expect(published).toHaveBeenCalledTimes(3);
    expect(state().remainingSeconds).toBe(12);
  });

  it('publishes the end at the deadline and stops the interval', () => {
    const { key, state, published } = timed();
    key('KeyJ');
    vi.advanceTimersByTime(FULL - TICK_MS);
    expect(state().done).toBe(false);
    published.mockClear();
    vi.advanceTimersByTime(TICK_MS);
    expect(state().done).toBe(true);
    expect(published).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts one interval again for the run after the results', () => {
    const { store, key } = timed();
    key('KeyJ');
    vi.advanceTimersByTime(FULL);
    store.restart();
    key('KeyJ');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('restart() during a run clears the interval', () => {
    const { store, key } = timed();
    key('KeyJ');
    store.restart();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('configure() during a run clears the interval', () => {
    const { store, key } = timed();
    key('KeyJ');
    store.configure({ showShortcuts: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('detach() clears the interval and the visibility listener', () => {
    const { key, show, state, published, detach } = timed();
    key('KeyJ');
    detach();
    expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(Date.now() + FULL);
    published.mockClear();
    show();
    expect(published).not.toHaveBeenCalled();
    expect(state().done).toBe(false);
  });

  it('a visibilitychange to visible after the deadline ends the run without any interval tick', () => {
    const { key, show, state, published } = timed();
    key('KeyJ');
    vi.clearAllTimers(); // a throttled background tab: the interval does not fire
    vi.setSystemTime(Date.now() + FULL + 1000);
    published.mockClear();
    show();
    expect(state().done).toBe(true);
    expect(published).toHaveBeenCalledTimes(1);
  });

  it('a late keydown ends the run, publishes, and is not counted', () => {
    const { key, state, published } = timed();
    key('KeyJ');
    vi.clearAllTimers();
    vi.setSystemTime(Date.now() + FULL + 1000);
    published.mockClear();
    key('KeyH');
    expect(published).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ done: true, attempts: 1, errors: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('game store row size', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const fakeMedia = (matches: boolean) => {
    const media = Object.assign(new EventTarget(), { matches });
    const change = (next: boolean) => {
      media.matches = next;
      media.dispatchEvent(new Event('change'));
    };
    return { media, change };
  };
  const attached = (matches?: boolean) => {
    const store = createGameStore({ random: () => 0, now: () => 0 });
    const published = vi.fn();
    store.subscribe(published);
    const win = new EventTarget();
    const fake = matches === undefined ? undefined : fakeMedia(matches);
    const detach = store.attach(win, win, fake?.media);
    const rowSize = () => store.getSnapshot().state.rowSize;
    return { store, win, published, detach, rowSize, change: (next: boolean) => fake!.change(next) };
  };

  it('treats 36rem and below as narrow', () => {
    expect(NARROW_QUERY).toBe('(max-width: 36rem)');
  });

  it('uses rows of 4 on a narrow screen, and publishes that before any key', () => {
    const { rowSize, published } = attached(true);
    expect(rowSize()).toBe(4);
    expect(published).toHaveBeenCalledTimes(1);
  });

  it('keeps rows of 8 on a wide screen, with nothing to publish', () => {
    const { rowSize, published } = attached(false);
    expect(rowSize()).toBe(8);
    expect(published).not.toHaveBeenCalled();
  });

  it('keeps rows of 8 when no media query is given', () => {
    expect(attached().rowSize()).toBe(8);
  });

  it('follows a change of width during a run, publishing once, and the run carries on', () => {
    vi.useFakeTimers();
    const { store, win, published, rowSize, change } = attached(true);
    win.dispatchEvent(keyEvent('keydown', 'KeyJ').ev);
    published.mockClear();
    change(false);
    expect(rowSize()).toBe(8);
    expect(published).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().state).toMatchObject({ attempts: 1, index: 1, running: true });
    expect(vi.getTimerCount()).toBe(1);
    change(true);
    expect(rowSize()).toBe(4);
    expect(published).toHaveBeenCalledTimes(2);
  });

  it('stops following the width after detach', () => {
    const { published, rowSize, change, detach } = attached(false);
    detach();
    change(true);
    expect(rowSize()).toBe(8);
    expect(published).not.toHaveBeenCalled();
  });
});

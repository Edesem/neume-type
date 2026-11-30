import { describe, expect, it, vi } from 'vitest';
import { PROGRESS_VERSION, STORAGE_KEY, bestKey, type RunSummary } from '../core/progress';
import { createProgressStore } from './progressStore';

const fakeStorage = (initial: Record<string, string> = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
};

const run = (over: Partial<Omit<RunSummary, 'date'>> = {}): Omit<RunSummary, 'date'> => ({
  drillId: 'all',
  duration: 30,
  practice: false,
  results: { totalSeconds: 40, neumesPerMinute: 30, accuracyPercent: 80 },
  tallies: { ison: { attempts: 3, errors: 1 } },
  ...over,
});
const now = () => '2026-11-18T10:00:00.000Z';

describe('progress store', () => {
  it('loads stored progress', () => {
    const storage = fakeStorage();
    const first = createProgressStore(storage, now);
    first.record(run());
    const second = createProgressStore(storage, now);
    expect(second.getSnapshot().progress.neumes.ison).toEqual({ attempts: 3, errors: 1 });
  });

  it('record writes JSON under the key and notifies', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, now);
    let calls = 0;
    store.subscribe(() => calls++);
    store.record(run());
    expect(calls).toBe(1);
    const saved = JSON.parse(storage.map.get(STORAGE_KEY)!);
    expect(saved.version).toBe(PROGRESS_VERSION);
    expect(saved.bests[bestKey('all', 30)].date).toBe(now());
    expect(store.getSnapshot().lastRun).toEqual({ newBest: true, key: 'all:30s' });
  });

  it('saveSettings persists the settings', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, now);
    store.saveSettings({ drillId: 'KeyR', showShortcuts: true });
    expect(createProgressStore(storage, now).getSnapshot().progress.settings).toEqual({ drillId: 'KeyR', showShortcuts: true });
  });

  it('a throwing storage falls back to memory without throwing', () => {
    const boom = () => {
      throw new Error('denied');
    };
    const storage = { getItem: boom, setItem: boom, removeItem: boom };
    const store = createProgressStore(storage, now);
    expect(() => store.record(run())).not.toThrow();
    expect(() => store.saveSettings({ drillId: 'all', showShortcuts: false })).not.toThrow();
    expect(() => store.reset()).not.toThrow();
    const again = createProgressStore(storage, now);
    again.record(run());
    expect(again.getSnapshot().progress.neumes.ison).toEqual({ attempts: 3, errors: 1 });
  });

  it('a null storage works in memory', () => {
    const store = createProgressStore(null, now);
    store.record(run());
    expect(store.getSnapshot().progress.neumes.ison).toEqual({ attempts: 3, errors: 1 });
  });

  it('a future version is never overwritten', () => {
    const future = JSON.stringify({ version: PROGRESS_VERSION + 1, keep: 'me' });
    const storage = fakeStorage({ [STORAGE_KEY]: future });
    const store = createProgressStore(storage, now);
    store.record(run());
    store.saveSettings({ drillId: 'KeyR', showShortcuts: false });
    expect(storage.map.get(STORAGE_KEY)).toBe(future);
    expect(store.getSnapshot().progress.neumes.ison).toEqual({ attempts: 3, errors: 1 }); // memory still works
  });

  it('corrupt text is copied to the .corrupt key and the game starts empty and writable', () => {
    const storage = fakeStorage({ [STORAGE_KEY]: '{oops' });
    const store = createProgressStore(storage, now);
    expect(storage.map.get(`${STORAGE_KEY}.corrupt`)).toBe('{oops');
    expect(store.getSnapshot().progress.neumes).toEqual({});
    store.record(run());
    expect(JSON.parse(storage.map.get(STORAGE_KEY)!).version).toBe(PROGRESS_VERSION);
    expect(storage.map.get(`${STORAGE_KEY}.corrupt`)).toBe('{oops');
  });

  it('saveSettings merges, so a drill change keeps the saved duration', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, now);
    store.saveSettings({ duration: 60 });
    store.saveSettings({ drillId: 'KeyR', showShortcuts: true });
    const reloaded = createProgressStore(storage, now);
    expect(reloaded.getSnapshot().progress.settings).toEqual({ drillId: 'KeyR', showShortcuts: true, duration: 60 });
  });

  it('saveSettings({ noRepeats }) merges and survives a reload', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, now);
    store.saveSettings({ drillId: 'KeyR', showShortcuts: false, duration: 15 });
    store.saveSettings({ noRepeats: true });
    const reloaded = createProgressStore(storage, now);
    expect(reloaded.getSnapshot().progress.settings).toEqual({
      drillId: 'KeyR', showShortcuts: false, duration: 15, noRepeats: true,
    });
  });

  it('reset keeps the live settings, in memory and in storage', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, now);
    store.saveSettings({ drillId: 'KeyR', showShortcuts: true });
    store.record(run());
    store.reset();
    expect(store.getSnapshot().progress.settings).toEqual({ drillId: 'KeyR', showShortcuts: true });
    expect(store.getSnapshot().progress.neumes).toEqual({});
    const reloaded = createProgressStore(storage, now);
    expect(reloaded.getSnapshot().progress.settings).toEqual({ drillId: 'KeyR', showShortcuts: true });
    expect(reloaded.getSnapshot().progress.bests).toEqual({});
  });

  it('reset removes the key and empties the snapshot', () => {
    const storage = fakeStorage();
    const store = createProgressStore(storage, now);
    store.record(run());
    store.reset();
    expect(storage.map.has(STORAGE_KEY)).toBe(false);
    expect(store.getSnapshot().progress.neumes).toEqual({});
    expect(store.getSnapshot().lastRun).toBeNull();
  });
});

describe('progress store on data from the count-based version', () => {
  const best = { neumesPerMinute: 10, accuracyPercent: 90, totalSeconds: 30, date: 'd' };
  const old = {
    version: PROGRESS_VERSION,
    settings: { drillId: 'KeyR', showShortcuts: true },
    bests: { 'all:20': best, 'all:30s': best },
    neumes: { ison: { attempts: 3, errors: 1 } },
  };
  const cleaned = { ...old, bests: { 'all:30s': best } };
  const spied = (initial: Record<string, string>) => {
    const storage = fakeStorage(initial);
    return { ...storage, setItem: vi.fn(storage.setItem) };
  };

  it('deletes the old bests from storage at load, keeping the rest, before anything is recorded or saved', () => {
    const storage = spied({ [STORAGE_KEY]: JSON.stringify(old) });
    createProgressStore(storage, now);
    expect(JSON.parse(storage.map.get(STORAGE_KEY)!)).toEqual(cleaned);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
    expect(storage.map.has(`${STORAGE_KEY}.corrupt`)).toBe(false);
  });

  it('writes nothing on the next load', () => {
    const storage = spied({ [STORAGE_KEY]: JSON.stringify(old) });
    createProgressStore(storage, now);
    storage.setItem.mockClear();
    createProgressStore(storage, now);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('writes nothing at load when there is nothing to delete', () => {
    const storage = spied({ [STORAGE_KEY]: JSON.stringify(cleaned) });
    createProgressStore(storage, now);
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('never writes over a future version at load, even one holding old keys', () => {
    const text = JSON.stringify({ ...old, version: PROGRESS_VERSION + 1 });
    const storage = spied({ [STORAGE_KEY]: text });
    createProgressStore(storage, now);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.map.get(STORAGE_KEY)).toBe(text);
  });

  it('does not throw when the write at load fails, and still shows the cleaned progress', () => {
    const storage = {
      ...fakeStorage({ [STORAGE_KEY]: JSON.stringify(old) }),
      setItem: () => {
        throw new Error('quota');
      },
    };
    const store = createProgressStore(storage, now);
    expect(store.getSnapshot().progress).toEqual(cleaned);
    expect(storage.map.get(STORAGE_KEY)).toBe(JSON.stringify(old)); // nothing is lost
  });

  it('copies corrupt text aside and leaves the main key alone at load', () => {
    const text = JSON.stringify({ ...old, neumes: { ison: 'broken' } });
    const storage = spied({ [STORAGE_KEY]: text });
    createProgressStore(storage, now);
    expect(storage.setItem.mock.calls).toEqual([[`${STORAGE_KEY}.corrupt`, text]]);
    expect(storage.map.get(STORAGE_KEY)).toBe(text);
  });
});

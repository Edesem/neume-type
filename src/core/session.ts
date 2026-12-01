import type { KeymapEntry } from '../data/keymap';
import { DEFAULT_DRILL_ID, drillPool } from './drills';
import type { Tallies } from './stats';
import { drawPool, neumeChances } from './weights';
import { attemptMatches, createChordTracker, type ChordResult, type KeyEventLike } from './chord';

/** The run times the player can choose, in seconds. */
export const DURATION_OPTIONS = [15, 30, 60, 120] as const;
export const DEFAULT_DURATION = 30;
export const isDuration = (value: unknown): value is number => (DURATION_OPTIONS as readonly unknown[]).includes(value);

/** Neumes in a row: the first size is for narrow screens, the second for the rest. */
export const ROW_SIZES = [4, 8] as const;
export type RowSize = (typeof ROW_SIZES)[number];
export const DEFAULT_ROW_SIZE: RowSize = 8;
export const VISIBLE_ROWS = 3;
/** The most neumes on screen at once. A run starts by drawing this many, whatever its row size. */
export const VIEW_MAX = VISIBLE_ROWS * Math.max(...ROW_SIZES);

export interface Results {
  /** The chosen duration, in seconds. */
  totalSeconds: number;
  /** Correct neumes per minute of the duration, to 1 decimal. Null when none was correct. */
  neumesPerMinute: number | null;
  /** Percent, rounded to 1 decimal. */
  accuracyPercent: number;
}

export interface SessionState {
  /** Every neume drawn for this run so far. It only grows; `viewStart` says which are on screen. */
  targets: readonly KeymapEntry[];
  /** Index of the current neume in `targets`. */
  index: number;
  /** Index of the first neume on screen, a multiple of `rowSize`; `VISIBLE_ROWS` rows follow it. */
  viewStart: number;
  rowSize: RowSize;
  errors: number;
  attempts: number;
  startedAt: number | null;
  /** The run's deadline, once it has been reached. */
  endedAt: number | null;
  /** True from the first attempt until the time is up. */
  running: boolean;
  /** Whole seconds left, rounded up: null before the first attempt, 0 when done. */
  remainingSeconds: number | null;
  /** True while a run is going and the pointer has not been used since the last attempt. */
  focused: boolean;
  /** True after a wrong attempt on the current neume, until it is entered correctly or the test restarts. */
  lastAttemptWrong: boolean;
  /** The hint (name and shortcut) shows: always when `showShortcuts`, else after a wrong attempt; never when done. */
  hintVisible: boolean;
  drillId: string;
  showShortcuts: boolean;
  /** Seconds a run lasts, from its first attempt. */
  duration: number;
  /** True when the same neume is never drawn twice in a row. */
  noRepeats: boolean;
  /** Attempts and errors per target id for the current run. */
  tallies: Tallies;
  done: boolean;
  results: Results | null;
}

export interface CompletedRun {
  drillId: string;
  duration: number;
  /** True when shortcuts were shown for the run. */
  practice: boolean;
  results: Results;
  tallies: Tallies;
}

export interface SessionOptions {
  /** Returns a number in [0, 1), like Math.random. */
  random: () => number;
  /** Returns the current time in ms. */
  now: () => number;
  /** Seconds a run lasts: one of `DURATION_OPTIONS` (default `DEFAULT_DURATION`). */
  duration?: number;
  /** Neumes in a row: one of `ROW_SIZES` (default `DEFAULT_ROW_SIZE`). */
  rowSize?: number;
  /** Modifier keys that score alone on release; defaults to the keymap's (none today). */
  soloTriggers?: ReadonlySet<string>;
  /** Drill to draw from (default `all`). */
  drillId?: string;
  /** Show the name and shortcut of the current neume from the start. */
  showShortcuts?: boolean;
  /** Never draw the same neume twice in a row (default false). */
  noRepeats?: boolean;
  /** Called once, when a run's time is up. Not called for a discarded run or by keys on the results screen. */
  onComplete?: (run: CompletedRun) => void;
}

/** Throws when a no-repeat run of `count` neumes is impossible: fewer than 2 distinct entries and count > 1. */
export function assertNoRepeatsPossible(pool: readonly KeymapEntry[], count: number): void {
  if (pool.length < 2 && count > 1) throw new Error('sampleTargets: noRepeats needs at least 2 drawable entries');
}

/**
 * An endless draw of neumes with replacement from entries not marked unverified, using the chances
 * from `neumeChances` (docs/neume-weights.md). `random()` must return a number in [0, 1).
 * With `noRepeats`, no id appears twice in a row, across calls too: each draw after the first is
 * from the pool minus the previous id with the chances renormalised (c_j / (1 - c_prev)), and it
 * throws if the pool has no other entry. One `random()` per target either way.
 */
export function createSampler(
  random: () => number,
  entries: readonly KeymapEntry[] = drillPool(DEFAULT_DRILL_ID),
  options: { noRepeats?: boolean } = {},
) {
  const pool = drawPool(entries);
  const chances = neumeChances(pool);
  let running = 0;
  const upTo = chances.map((p) => (running += p));
  const noRepeats = options.noRepeats ?? false;
  /** Pool index of the last drawn entry; -1 before the first draw. */
  let prev = -1;

  const next = (): KeymapEntry => {
    let chosen = -1;
    if (!noRepeats || prev === -1) {
      const r = random();
      // First entry whose cumulative chance exceeds r. Rounding can leave the last total a hair
      // under 1, so fall back to the last entry.
      chosen = upTo.findIndex((edge) => r < edge);
      if (chosen === -1) chosen = pool.length - 1;
    } else {
      assertNoRepeatsPossible(pool, 2);
      // Scale into the room left without `prev`, then walk the chances skipping it.
      const r = random() * (1 - chances[prev]);
      let acc = 0;
      let last = -1;
      for (let k = 0; k < pool.length; k++) {
        if (k === prev) continue;
        last = k;
        acc += chances[k];
        if (r < acc) {
          chosen = k;
          break;
        }
      }
      if (chosen === -1) chosen = last; // rounding fell short: the last entry that is not `prev`
    }
    prev = chosen;
    return pool[chosen];
  };

  return {
    next,
    take(n: number): KeymapEntry[] {
      if (!Number.isInteger(n) || n < 0) {
        throw new Error(`createSampler: take needs a whole number of 0 or more, got ${n}`);
      }
      // Refuse before drawing anything: the previous draw counts as part of the sequence.
      if (noRepeats) assertNoRepeatsPossible(pool, prev === -1 ? n : n + 1);
      return Array.from({ length: n }, next);
    },
  };
}

/** The batch form of `createSampler`: draw `count` neumes. */
export function sampleTargets(
  random: () => number,
  entries: readonly KeymapEntry[],
  count: number,
  options: { noRepeats?: boolean } = {},
): KeymapEntry[] {
  return createSampler(random, entries, options).take(count);
}

const round = (value: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
};

function assertDuration(value: number): void {
  if (!isDuration(value)) {
    throw new Error(`session: duration must be one of ${DURATION_OPTIONS.join(', ')}, got ${value}`);
  }
}

function assertRowSize(value: number): asserts value is RowSize {
  if (!(ROW_SIZES as readonly number[]).includes(value)) {
    throw new Error(`session: row size must be one of ${ROW_SIZES.join(', ')}, got ${value}`);
  }
}

export function createSession(options: SessionOptions) {
  const { random, now, soloTriggers } = options;
  let duration = options.duration ?? DEFAULT_DURATION;
  assertDuration(duration);
  const initialRowSize = options.rowSize ?? DEFAULT_ROW_SIZE;
  assertRowSize(initialRowSize);
  let rowSize: RowSize = initialRowSize;
  let drillId = options.drillId ?? DEFAULT_DRILL_ID;
  let showShortcuts = options.showShortcuts ?? false;
  let noRepeats = options.noRepeats ?? false;
  const tracker = createChordTracker(soloTriggers);

  /** One per run, so avoid repeats holds across row advances. */
  let sampler: ReturnType<typeof createSampler>;
  let targets: readonly KeymapEntry[] = [];
  let viewStart = 0;
  let index = 0;
  let errors = 0;
  let attempts = 0;
  let startedAt: number | null = null;
  let endedAt: number | null = null;
  /** The time last read during the run: the countdown shows what was left then. */
  let clockAt = 0;
  let lastAttemptWrong = false;
  /** The pointer was used after the last attempt. */
  let pointerUsed = false;
  let tallies: Record<string, { attempts: number; errors: number }> = {};

  /** Draw whatever the visible rows still lack. Targets already drawn are never redrawn. */
  const extend = () => {
    const missing = viewStart + VISIBLE_ROWS * rowSize - targets.length;
    if (missing > 0) targets = [...targets, ...sampler.take(missing)];
  };

  /** The current neume has reached the last row: that row becomes the first, with new rows below it. */
  const advanceView = () => {
    viewStart += (VISIBLE_ROWS - 1) * rowSize;
    extend();
  };

  /** Start a fresh run, discarding the current one. */
  const reset = () => {
    // R15: the tracker's held set is left alone because keys are physically still down.
    sampler = createSampler(random, drillPool(drillId), { noRepeats });
    targets = sampler.take(VIEW_MAX);
    viewStart = 0;
    index = 0;
    errors = 0;
    attempts = 0;
    startedAt = null;
    endedAt = null;
    lastAttemptWrong = false;
    tallies = {};
  };
  reset();

  const running = () => startedAt !== null && endedAt === null;
  const focused = () => running() && !pointerUsed;

  const remainingSeconds = (): number | null => {
    if (startedAt === null) return null;
    if (endedAt !== null) return 0;
    // Counted down from the whole duration, so a fractional clock cannot show a second too many.
    return duration - Math.floor((clockAt - startedAt) / 1000);
  };

  const state = (): SessionState => {
    const done = endedAt !== null;
    const results: Results | null = done
      ? {
          totalSeconds: duration,
          neumesPerMinute: index > 0 ? round(index / (duration / 60), 1) : null,
          accuracyPercent: round((index / attempts) * 100, 1),
        }
      : null;
    const copy = Object.fromEntries(Object.entries(tallies).map(([id, t]) => [id, { ...t }]));
    return {
      targets, index, viewStart, rowSize, errors, attempts, startedAt, endedAt, lastAttemptWrong,
      running: running(),
      remainingSeconds: remainingSeconds(),
      focused: focused(),
      hintVisible: !done && (showShortcuts || lastAttemptWrong),
      drillId, showShortcuts, duration, noRepeats, tallies: copy, done, results,
    };
  };

  /** True when a run is going and `time` is at or past its deadline: the deadline itself is too late. */
  const timeIsUp = (time: number) => running() && time >= startedAt! + duration * 1000;

  /** End the run at its deadline, however late that was noticed, and report it. */
  const finish = () => {
    endedAt = startedAt! + duration * 1000;
    const { results, tallies } = state();
    options.onComplete?.({ drillId, duration, practice: showShortcuts, results: results!, tallies });
  };

  /** Before a run is replaced: if its time ran out unnoticed, end it so that it is recorded. */
  const settle = () => {
    if (running() && timeIsUp(now())) finish();
  };

  return {
    state,
    restart() {
      settle();
      reset();
    },
    /**
     * Change the drill, the show-shortcuts option, the duration and/or avoid-repeats, then restart.
     * Throws on an unknown drill or duration, changing nothing.
     */
    configure(patch: { drillId?: string; showShortcuts?: boolean; duration?: number; noRepeats?: boolean }) {
      // Validate the resulting combination before changing anything.
      if (patch.drillId !== undefined) drillPool(patch.drillId);
      if (patch.duration !== undefined) assertDuration(patch.duration);
      if (patch.noRepeats ?? noRepeats) assertNoRepeatsPossible(drillPool(patch.drillId ?? drillId), VIEW_MAX);
      settle(); // with the settings it ran under
      if (patch.duration !== undefined) duration = patch.duration;
      if (patch.noRepeats !== undefined) noRepeats = patch.noRepeats;
      if (patch.drillId !== undefined) drillId = patch.drillId;
      if (patch.showShortcuts !== undefined) showShortcuts = patch.showShortcuts;
      reset();
    },
    /**
     * Show `size` neumes a row. It never restarts, retimes or redraws a run: only the view moves,
     * keeping the current neume above the last row. Returns true if the size changed.
     */
    setRowSize(size: number): boolean {
      assertRowSize(size);
      if (size === rowSize) return false;
      rowSize = size;
      if (endedAt !== null) return true; // on the results screen the next restart uses it
      viewStart = Math.floor(viewStart / rowSize) * rowSize;
      if (index >= viewStart + (VISIBLE_ROWS - 1) * rowSize) viewStart = Math.floor(index / rowSize) * rowSize;
      extend();
      return true;
    },
    /** Move the countdown on, ending the run if its time is up. True if what is shown changed. */
    tick(): boolean {
      if (!running()) return false;
      const before = remainingSeconds();
      clockAt = now();
      if (timeIsUp(clockAt)) {
        finish();
        return true;
      }
      return remainingSeconds() !== before;
    },
    blur: () => tracker.blur(),
    /** The pointer was used: end focus until the next attempt. True if that changed anything. */
    leaveFocus(): boolean {
      if (!focused()) return false;
      pointerUsed = true;
      return true;
    },
    handle(event: KeyEventLike): ChordResult {
      const result = tracker.handle(event);
      // Attempts on the results screen are ignored; the tracker still sees the keys.
      if (result.kind !== 'attempt' || endedAt !== null) return result;

      const time = now();
      // A late attempt, before any tick noticed the end: it is neither counted nor judged.
      if (timeIsUp(time)) {
        finish();
        return result;
      }
      startedAt ??= time;
      clockAt = time;
      pointerUsed = false;
      attempts++;
      const tally = (tallies[targets[index].id] ??= { attempts: 0, errors: 0 });
      tally.attempts++;
      if (attemptMatches(result, targets[index])) {
        index++;
        lastAttemptWrong = false;
        if (index === viewStart + (VISIBLE_ROWS - 1) * rowSize) advanceView();
      } else {
        errors++;
        tally.errors++;
        lastAttemptWrong = true;
      }
      return result;
    },
  };
}

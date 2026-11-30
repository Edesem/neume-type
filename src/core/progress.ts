import { isDuration, type Results } from './session';
import type { NeumeTally, Tallies } from './stats';

/** Bump only for a breaking change, and add a case to `migrate`. Optional extra fields do not bump it. */
export const PROGRESS_VERSION = 1;
export const STORAGE_KEY = 'neume-type.progress';

export interface Settings {
  drillId: string;
  showShortcuts: boolean;
  /** Seconds a run lasts. Optional: absent or invalid means the default. */
  duration?: number;
  /** Never draw the same neume twice in a row. Optional: absent or invalid means off. */
  noRepeats?: boolean;
}

export interface Best {
  neumesPerMinute: number;
  accuracyPercent: number;
  totalSeconds: number;
  /** ISO date of the run. */
  date: string;
}

export interface Progress {
  version: typeof PROGRESS_VERSION;
  settings: Settings;
  /** Key is `bestKey(drillId, duration)`. */
  bests: Record<string, Best>;
  /** All-time attempts and errors per keymap id. Unknown ids are kept: a later keymap may know them. */
  neumes: Record<string, NeumeTally>;
}

export interface RunSummary {
  drillId: string;
  duration: number;
  /** True when shortcuts were shown: such a run never sets a best. */
  practice: boolean;
  results: Results;
  tallies: Tallies;
  /** ISO date, injected so this module stays pure. */
  date: string;
}

export const emptyProgress = (): Progress => ({
  version: PROGRESS_VERSION,
  settings: { drillId: 'all', showShortcuts: false },
  bests: {},
  neumes: {},
});

/** True once any run has finished (practice runs too): every finished run adds per-neume tallies. */
export const hasPlayed = (p: Progress): boolean => Object.keys(p.neumes).length > 0;

/** The `s` keeps these apart from the old count-based keys. */
export const bestKey = (drillId: string, duration: number) => `${drillId}:${duration}s`;

/** A best from the version whose runs were 10, 20 or 50 neumes long: `<drillId>:<length>`. */
const COUNT_BEST_KEY = /^[^:]+:(10|20|50)$/;

/**
 * Delete the count-based bests, which cannot be compared with timed ones (owner decision 2026-11-30).
 * Every other best, the tallies and the settings are kept. Does not mutate `p`.
 */
export function dropCountBests(p: Progress): { progress: Progress; dropped: number } {
  const kept = Object.entries(p.bests).filter(([key]) => !COUNT_BEST_KEY.test(key));
  const dropped = Object.keys(p.bests).length - kept.length;
  return { progress: dropped === 0 ? p : { ...p, bests: Object.fromEntries(kept) }, dropped };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isTally = (v: unknown): v is NeumeTally => isObject(v) && isCount(v.attempts) && isCount(v.errors);
const isBest = (v: unknown): v is Best =>
  isObject(v) && isCount(v.neumesPerMinute) && isCount(v.accuracyPercent) && isCount(v.totalSeconds) && typeof v.date === 'string';
const everyValue = (v: unknown, test: (x: unknown) => boolean): v is Record<string, unknown> =>
  isObject(v) && Object.values(v).every(test);

function isProgressV1(v: unknown): v is Progress {
  if (!isObject(v) || v.version !== 1) return false;
  const s = v.settings;
  if (!isObject(s) || typeof s.drillId !== 'string' || typeof s.showShortcuts !== 'boolean') return false;
  return everyValue(v.bests, isBest) && everyValue(v.neumes, isTally);
}

/** Older versions would be converted here. Only version 1 exists. `outdated`: stored data was deleted. */
function migrate(v: unknown): { progress: Progress; outdated: boolean } | null {
  if (!isProgressV1(v)) return null;
  // An invalid stored duration or noRepeats is not corruption: drop it so the default applies.
  // `length` is the setting that the duration replaced: always dropped.
  const { length, duration, noRepeats, ...rest } = v.settings as Settings & { length?: unknown };
  const settings: Settings = { ...rest };
  if (isDuration(duration)) settings.duration = duration;
  if (typeof noRepeats === 'boolean') settings.noRepeats = noRepeats;
  const { progress, dropped } = dropCountBests({ ...v, settings });
  return { progress, outdated: dropped > 0 || length !== undefined };
}

/**
 * Read stored text, which is untrusted. Never throws.
 * - null: empty, writable.
 * - invalid JSON or wrong shape: empty, writable, `corrupt` (the caller keeps a copy of the text).
 * - a version newer than this code: empty and NOT writable, so newer data is never overwritten.
 * `rewrite` is true only for readable current data from which something outdated was deleted: the
 * caller should save the result.
 */
export function parseProgress(text: string | null): {
  progress: Progress;
  writable: boolean;
  corrupt: boolean;
  rewrite: boolean;
} {
  const empty = (writable: boolean, corrupt: boolean) => ({
    progress: emptyProgress(), writable, corrupt, rewrite: false,
  });
  if (text === null) return empty(true, false);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return empty(true, true);
  }
  if (isObject(value) && typeof value.version === 'number' && value.version > PROGRESS_VERSION) {
    return empty(false, false);
  }
  const migrated = migrate(value);
  return migrated
    ? { progress: migrated.progress, writable: true, corrupt: false, rewrite: migrated.outdated }
    : empty(true, true);
}

export const serializeProgress = (p: Progress): string => JSON.stringify(p);

/** Merge a settings patch into the saved settings (so saving a drill change keeps the saved duration). */
export function withSettings(p: Progress, patch: Partial<Settings>): Progress {
  return { ...p, settings: { ...p.settings, ...patch } };
}

/**
 * Add a finished run: its tallies join the all-time totals, and it may set the personal best for its
 * drill and duration (highest neumes per minute; a tie goes to higher accuracy). Practice runs and runs
 * with no rate never set a best. Does not mutate `p`. Throws on a negative tally (a caller bug).
 */
export function recordRun(p: Progress, run: RunSummary): { progress: Progress; newBest: boolean } {
  const neumes: Record<string, NeumeTally> = { ...p.neumes };
  for (const [id, t] of Object.entries(run.tallies)) {
    if (t.attempts < 0 || t.errors < 0) throw new Error(`recordRun: negative tally for "${id}"`);
    const old = neumes[id] ?? { attempts: 0, errors: 0 };
    neumes[id] = { attempts: old.attempts + t.attempts, errors: old.errors + t.errors };
  }

  const bests = { ...p.bests };
  let newBest = false;
  const { neumesPerMinute, accuracyPercent, totalSeconds } = run.results;
  if (!run.practice && neumesPerMinute !== null) {
    const key = bestKey(run.drillId, run.duration);
    const old = bests[key];
    const better =
      !old ||
      neumesPerMinute > old.neumesPerMinute ||
      (neumesPerMinute === old.neumesPerMinute && accuracyPercent > old.accuracyPercent);
    if (better) {
      bests[key] = { neumesPerMinute, accuracyPercent, totalSeconds, date: run.date };
      newBest = true;
    }
  }
  return { progress: { ...p, bests, neumes }, newBest };
}

/** All-time weakest neumes: error rate desc, then errors desc, then id. Needs `minAttempts` and an error. */
export function weakest(
  neumes: Readonly<Record<string, NeumeTally>>,
  n: number,
  minAttempts: number,
  /** If given, ids outside this set are dropped before ranking, so they cannot use up the top `n`. */
  known?: ReadonlySet<string>,
): { id: string; attempts: number; errors: number; rate: number }[] {
  return Object.entries(neumes)
    .filter(([id, t]) => (!known || known.has(id)) && t.attempts >= minAttempts && t.errors > 0)
    .map(([id, t]) => ({ id, attempts: t.attempts, errors: t.errors, rate: t.errors / t.attempts }))
    .sort((a, b) => b.rate - a.rate || b.errors - a.errors || a.id.localeCompare(b.id))
    .slice(0, n);
}

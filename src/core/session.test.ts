import { describe, expect, it } from 'vitest';
import { keymap, type KeymapEntry } from '../data/keymap';
import { script } from '../test-utils/keyScript';
import { drawPool, neumeChances } from './weights';
import { seededRandom } from './random';
import { drillPool, drills } from './drills';
import { physicalCode } from './chord';
import {
  assertNoRepeatsPossible,
  createSampler,
  createSession,
  DEFAULT_DURATION,
  DEFAULT_ROW_SIZE,
  DURATION_OPTIONS,
  ROW_SIZES,
  sampleTargets,
  VIEW_MAX,
  VISIBLE_ROWS,
  type CompletedRun,
  type SessionOptions,
  type SessionState,
} from './session';

const pool = drawPool(keymap.filter((e) => e.table === 'quantity'));
const chances = neumeChances(pool);

/**
 * A random source that picks the named entries in order, then repeats the last one. The draw is
 * weighted, so each value is the middle of the named entry's slice of [0, 1).
 */
function rigged(ids: string[]): () => number {
  let i = 0;
  return () => {
    const id = ids[Math.min(i++, ids.length - 1)];
    const at = pool.findIndex((e) => e.id === id);
    const before = chances.slice(0, at).reduce((a, b) => a + b, 0);
    return before + chances[at] / 2;
  };
}

function clock() {
  let t = 0;
  return { now: () => t, set: (v: number) => (t = v), add: (v: number) => (t += v) };
}

type Session = ReturnType<typeof createSession>;

/** Press and release one key. */
function press(session: Session, code: string) {
  session.handle({ type: 'down', code });
  session.handle({ type: 'up', code });
}

/** Type the current neume correctly, `n` times over. */
function typeCorrect(session: Session, n: number) {
  for (let i = 0; i < n; i++) {
    const { targets, index } = session.state();
    const { modifiers, trigger } = targets[index];
    for (const m of modifiers) session.handle({ type: 'down', code: physicalCode(m) });
    press(session, trigger);
    for (const m of [...modifiers].reverse()) session.handle({ type: 'up', code: physicalCode(m) });
    if (session.state().index !== index + 1) throw new Error(`typeCorrect: neume ${index} was not accepted`);
  }
}

/** Let the chosen time pass and tick, which ends a running test. */
function endByTime(session: Session, c: ReturnType<typeof clock>) {
  c.add(session.state().duration * 1000);
  session.tick();
}

const adjacentRepeats = (t: readonly { id: string }[]) => t.some((e, i) => i > 0 && e.id === t[i - 1].id);

/** Play a script into a session, advancing the fake clock on waits. */
function play(steps: string[], targetIds: string[]) {
  const c = clock();
  const session = createSession({ random: rigged(targetIds), now: c.now });
  const results = [];
  for (const item of script(steps)) {
    if ('blur' in item) session.blur();
    else if ('wait' in item) c.add(item.wait);
    else results.push(session.handle(item));
  }
  return { session, results, state: session.state() };
}

const L = 'oligonKentimaBelow';
const SL = 'oligonKentimaMiddle';
const J = 'ison';
const K = 'oligon';
const N = 'apostrofos';
const SHIFT_R_K = 'oligonKentimataBelow';
const R_K = 'oligonKentimataAbove';
const SHIFT_K = 'petasti';
const CROSS = 'stavros';

describe('C1 to C22 end to end through tracker and session', () => {
  const cases: [string, string[], string[], { index: number; errors: number; attempts: number }][] = [
    ['C1', ['↓L'], [L], { index: 1, errors: 0, attempts: 1 }],
    ['C2', ['↓S', '↓L', '↑L', '↑S'], [SL], { index: 1, errors: 0, attempts: 1 }],
    ['C3', ['↓S', '↓L', '↑S', '↑L'], [SL], { index: 1, errors: 0, attempts: 1 }],
    ['C4', ['↓S', '↑S', '↓L'], [SL], { index: 0, errors: 1, attempts: 1 }],
    ['C5', ['↓L', '↓S'], [SL], { index: 0, errors: 1, attempts: 1 }],
    ['C6', ['↓S', '↓L'], [L], { index: 0, errors: 1, attempts: 1 }],
    ['C7', ['↓S', '↑S'], [L], { index: 0, errors: 0, attempts: 0 }],
    ['C8', ['↓S', '+5000', '↓L'], [SL], { index: 1, errors: 0, attempts: 1 }],
    ['C9', ['↓Shift', '↓R', '↓K'], [SHIFT_R_K], { index: 1, errors: 0, attempts: 1 }],
    ['C10', ['↓R', '↓Shift', '↓K'], [SHIFT_R_K], { index: 1, errors: 0, attempts: 1 }],
    ['C11', ['↓Shift', '↓R', '↓K'], [R_K], { index: 0, errors: 1, attempts: 1 }],
    ['C12', ['↓S', '↓D', '↓L'], [L], { index: 0, errors: 1, attempts: 1 }],
    ['C13', ['↓J', '↓J!', '↓J!', '↓J!'], [J, J], { index: 1, errors: 0, attempts: 1 }],
    ['C14', ['↓S', '↓L', '↑L', '↓L'], [SL, SL], { index: 2, errors: 0, attempts: 2 }],
    ['C15', ['↓S', '↓L', '↑L', '↓N'], [SL, N], { index: 1, errors: 1, attempts: 2 }],
    ['C16', ['↓J', '↓K', '↑J', '↑K'], [J, K], { index: 2, errors: 0, attempts: 2 }],
    ['C17', ['↓Meta', '↓J'], [J], { index: 0, errors: 0, attempts: 0 }],
    ['C18', ['↓H'], [J], { index: 0, errors: 1, attempts: 1 }],
    ['C19', ['↓Space', '↓Tab'], [J], { index: 0, errors: 0, attempts: 0 }],
    ['C20', ['↓S', 'blur', '↓L'], [L], { index: 1, errors: 0, attempts: 1 }],
    ['C21', ['↓ShiftLeft', '↓ShiftRight', '↑ShiftLeft', '↓K'], [SHIFT_K], { index: 1, errors: 0, attempts: 1 }],
    ['C22', ['↓Shift', '↓='], [CROSS], { index: 1, errors: 0, attempts: 1 }],
  ];

  it.each(cases)('%s', (_id, steps, targets, expected) => {
    const { state } = play(steps, targets);
    expect({ index: state.index, errors: state.errors, attempts: state.attempts }).toEqual(expected);
  });

  it('C7: a modifier alone does not start the clock', () => {
    expect(play(['↓S', '↑S'], [L]).state.startedAt).toBeNull();
  });

  it('C17: Meta+J is ignored and not prevented', () => {
    expect(play(['↓Meta', '↓J'], [J]).results.map((r) => r.preventDefault)).toEqual([false, false]);
  });
});

describe('R15 restart', () => {
  it('clears the session but not the held keys', () => {
    const session = createSession({ random: rigged([SL]), now: () => 7 });
    session.handle({ type: 'down', code: 'KeyS' });
    session.handle({ type: 'down', code: 'KeyH' });
    expect(session.state().errors).toBe(1);

    session.restart();
    const s = session.state();
    expect([s.index, s.errors, s.attempts, s.startedAt, s.endedAt]).toEqual([0, 0, 0, null, null]);

    // S is still physically down, so this L is S+L and answers the SL target.
    session.handle({ type: 'down', code: 'KeyL' });
    expect(session.state()).toMatchObject({ index: 1, errors: 0, attempts: 1 });
  });

  it('draws a new test', () => {
    let n = 0;
    const session = createSession({ random: () => (n++ % pool.length) / pool.length, now: () => 0 });
    const first = session.state().targets.map((t) => t.id);
    session.restart();
    const second = session.state().targets.map((t) => t.id);
    expect(second).toHaveLength(VIEW_MAX);
    expect(second).not.toEqual(first);
  });
});

describe('criterion 3: sampling', () => {
  it('draws 20 neumes with replacement', () => {
    const t = sampleTargets(() => 0, pool, 20);
    expect(t).toHaveLength(20);
    expect(new Set(t.map((e) => e.id)).size).toBe(1);
  });

  it('maps the random range onto the pool in keymap order, ends included', () => {
    expect(sampleTargets(() => 0, pool, VIEW_MAX)[0]).toBe(pool[0]);
    expect(sampleTargets(() => 0.999999, pool, VIEW_MAX)[0]).toBe(pool[pool.length - 1]);
  });

  it('throws on an empty pool', () => {
    expect(() => sampleTargets(() => 0, [{ ...keymap[0], status: 'unverified' }], VIEW_MAX)).toThrow(
      'drawPool: no verified entries',
    );
  });

  it('never includes an unverified entry', () => {
    const entries: KeymapEntry[] = [
      { ...keymap[0], id: 'bad', status: 'unverified' },
      ...keymap.slice(0, 5),
    ];
    for (let k = 0; k < 200; k++) {
      const draws = sampleTargets(() => k / 200, entries, VIEW_MAX);
      expect(draws.some((e) => e.status === 'unverified')).toBe(false);
    }
  });
});

describe('criterion 4: scoring', () => {
  /** A whole run on J targets: `errors` wrong keys, `correct` right ones, then the time runs out. */
  function timedRun(errors: number, correct: number, duration: number = DEFAULT_DURATION) {
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now, duration }); // all targets are J
    c.set(1000);
    for (let i = 0; i < errors; i++) press(session, 'KeyH');
    for (let i = 0; i < correct; i++) press(session, 'KeyJ');
    endByTime(session, c);
    return session;
  }

  it('matches the SPEC example: 30 s, 5 errors and 20 correct gives 30.00 s, 40.0/min, 80.0%', () => {
    const state = timedRun(5, 20, 30).state();
    expect(state.results).toEqual({ totalSeconds: 30, neumesPerMinute: 40, accuracyPercent: 80 });
    expect(state.attempts).toBe(25);
  });

  it('rounds accuracy to 1 decimal, down and up', () => {
    expect(timedRun(1, 20).state().results?.accuracyPercent).toBe(95.2); // 20/21 = 95.238...
    expect(timedRun(1, 2).state().results?.accuracyPercent).toBe(66.7); // 2/3 = 66.666...
  });

  it('rates correct neumes over the chosen time: 7 in 15 s is 28.0 per minute, 7 in 120 s is 3.5', () => {
    expect(timedRun(0, 7, 15).state().results).toEqual({ totalSeconds: 15, neumesPerMinute: 28, accuracyPercent: 100 });
    expect(timedRun(0, 7, 120).state().results).toEqual({
      totalSeconds: 120, neumesPerMinute: 3.5, accuracyPercent: 100,
    });
  });

  it('gives a null rate, not 0, Infinity or NaN, when no neume was correct', () => {
    expect(timedRun(1, 0).state().results).toEqual({ totalSeconds: 30, neumesPerMinute: null, accuracyPercent: 0 });
  });

  it('starts the clock at the first attempt, right or wrong', () => {
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now });
    c.set(300);
    session.handle({ type: 'down', code: 'KeyH' });
    expect(session.state().startedAt).toBe(300);
  });

  it('does not start the clock on a modifier press', () => {
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now });
    c.set(500);
    session.handle({ type: 'down', code: 'KeyS' });
    expect(session.state().startedAt).toBeNull();
    c.set(2000);
    session.handle({ type: 'down', code: 'KeyJ' });
    expect(session.state().startedAt).toBe(2000);
  });

  it('stops at the deadline and ignores later attempts', () => {
    const session = timedRun(0, 20);
    const done = session.state();
    expect(done.done).toBe(true);
    expect(done.endedAt).toBe(31000);
    expect(done.results?.accuracyPercent).toBe(100);
    session.handle({ type: 'down', code: 'KeyH' });
    session.handle({ type: 'down', code: 'KeyJ' });
    expect(session.state()).toEqual(done);
  });

  it('has no results before the test is done', () => {
    expect(createSession({ random: () => 0, now: () => 0 }).state().results).toBeNull();
  });
});

describe('D1 hint', () => {
  const wrong = { type: 'down', code: 'KeyH' } as const;

  it('is off at the start, on after a wrong attempt, off after a correct one', () => {
    const session = createSession({ random: rigged([J, K]), now: () => 0 });
    expect(session.state().lastAttemptWrong).toBe(false);
    session.handle(wrong);
    session.handle({ type: 'up', code: 'KeyH' });
    expect(session.state().lastAttemptWrong).toBe(true);
    session.handle({ type: 'down', code: 'KeyJ' });
    expect(session.state()).toMatchObject({ index: 1, lastAttemptWrong: false });
  });

  it('stays on through further wrong attempts and modifier-only presses', () => {
    const session = createSession({ random: rigged([J]), now: () => 0 });
    session.handle(wrong);
    session.handle({ type: 'down', code: 'KeyS' });
    session.handle({ type: 'down', code: 'KeyH' });
    expect(session.state().lastAttemptWrong).toBe(true);
  });

  it('is cleared by restart', () => {
    const session = createSession({ random: rigged([J]), now: () => 0 });
    session.handle(wrong);
    session.restart();
    expect(session.state().lastAttemptWrong).toBe(false);
  });
});

const FULL = DEFAULT_DURATION * 1000;

/** A session on J targets whose run started at `start` with one correct neume. */
function started(start = 1000, over: Partial<SessionOptions> = {}) {
  const c = clock();
  const runs: CompletedRun[] = [];
  const session = createSession({ random: () => 0, now: c.now, onComplete: (r) => runs.push(r), ...over });
  c.set(start);
  press(session, 'KeyJ');
  return { c, session, runs };
}

describe('a run ends on time, not at a neume count', () => {
  it('does not end however many neumes are typed', () => {
    const session = createSession({ random: seededRandom(1), now: () => 0 });
    typeCorrect(session, 100);
    expect(session.state()).toMatchObject({ done: false, running: true, index: 100, results: null });
  });

  it('attempts after the end are ignored', () => {
    const { c, session } = started();
    endByTime(session, c);
    press(session, 'KeyH');
    press(session, 'KeyJ');
    expect(session.state()).toMatchObject({ attempts: 1, errors: 0, index: 1, done: true });
  });

  it('restart keeps the duration', () => {
    const { c, session } = started(0, { duration: 15 });
    endByTime(session, c);
    session.restart();
    expect(session.state()).toMatchObject({ duration: 15, done: false });
  });

  it('createSession throws on a duration that is not one of the options', () => {
    for (const duration of [0, -1, 2.5, 20]) {
      expect(() => createSession({ random: () => 0, now: () => 0, duration })).toThrow(/duration/);
    }
  });

  it('is still running one millisecond before the deadline', () => {
    const { c, session, runs } = started(1000);
    c.set(1000 + FULL - 1);
    session.tick();
    expect(session.state()).toMatchObject({ running: true, done: false, endedAt: null, remainingSeconds: 1 });
    expect(runs).toHaveLength(0);
  });

  it('a tick at the deadline ends the run there and records it once', () => {
    const { c, session, runs } = started(1000);
    c.set(1000 + FULL);
    expect(session.tick()).toBe(true);
    expect(session.state()).toMatchObject({ done: true, running: false, endedAt: 1000 + FULL, remainingSeconds: 0 });
    expect(runs.map((r) => r.duration)).toEqual([DEFAULT_DURATION]);
    c.add(5000);
    expect(session.tick()).toBe(false);
    expect(runs).toHaveLength(1);
  });

  it('a tick that comes late still ends the run at the deadline', () => {
    const { c, session, runs } = started(1000);
    c.set(1000 + FULL + 5000);
    expect(session.tick()).toBe(true);
    expect(session.state().endedAt).toBe(1000 + FULL);
    expect(runs[0].results).toEqual({ totalSeconds: 30, neumesPerMinute: 2, accuracyPercent: 100 });
  });

  it('an attempt after the deadline with no tick ends the run there, and is not counted or judged', () => {
    const { c, session, runs } = started(1000);
    const before = session.state();
    c.set(1000 + FULL + 5000);
    const result = session.handle({ type: 'down', code: 'KeyH' });
    expect(result).toMatchObject({ kind: 'attempt', preventDefault: true });
    expect(session.state()).toMatchObject({
      done: true, endedAt: 1000 + FULL, attempts: 1, errors: 0, index: 1, lastAttemptWrong: false,
    });
    expect(session.state().tallies).toEqual(before.tallies);
    expect(runs.map((r) => r.results.accuracyPercent)).toEqual([100]);
  });

  it('an attempt exactly at the deadline is too late', () => {
    const { c, session } = started(1000);
    c.set(1000 + FULL);
    press(session, 'KeyJ');
    expect(session.state()).toMatchObject({ done: true, attempts: 1, index: 1 });
  });

  it('an attempt one millisecond before the deadline counts', () => {
    const { c, session } = started(1000);
    c.set(1000 + FULL - 1);
    press(session, 'KeyJ');
    expect(session.state()).toMatchObject({ done: false, attempts: 2, index: 2 });
  });

  it('one attempt and nothing more still ends with results at the deadline', () => {
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now });
    press(session, 'KeyH');
    endByTime(session, c);
    expect(session.state().results).toEqual({ totalSeconds: 30, neumesPerMinute: null, accuracyPercent: 0 });
  });
});

describe('focus: the chrome may be put away during a run', () => {
  it('is off before the first attempt, and a modifier does not turn it on', () => {
    const session = createSession({ random: () => 0, now: () => 0 });
    session.handle({ type: 'down', code: 'KeyS' });
    expect(session.state().focused).toBe(false);
  });

  it('is on from the first attempt, right or wrong', () => {
    for (const code of ['KeyJ', 'KeyH']) {
      const session = createSession({ random: () => 0, now: () => 0 });
      press(session, code);
      expect(session.state().focused, code).toBe(true);
    }
  });

  it('leaveFocus turns it off and says it changed only then', () => {
    const { session } = started();
    expect(session.leaveFocus()).toBe(true);
    expect(session.state()).toMatchObject({ focused: false, running: true });
    expect(session.leaveFocus()).toBe(false);
  });

  it('leaveFocus before a run changes nothing', () => {
    const session = createSession({ random: () => 0, now: () => 0 });
    expect(session.leaveFocus()).toBe(false);
  });

  it('the next attempt turns it on again', () => {
    const { session } = started();
    session.leaveFocus();
    press(session, 'KeyH');
    expect(session.state().focused).toBe(true);
  });

  it('is off once the time is up, and leaveFocus then changes nothing', () => {
    const { c, session } = started();
    endByTime(session, c);
    expect(session.state().focused).toBe(false);
    expect(session.leaveFocus()).toBe(false);
  });

  it('is off after a restart, and leaveFocus does not carry into the next run', () => {
    const { session } = started();
    session.restart();
    expect(session.state().focused).toBe(false);
    session.leaveFocus();
    press(session, 'KeyJ');
    expect(session.state().focused).toBe(true);
  });
});

describe('the countdown', () => {
  it('is null before the first attempt, and a modifier does not start it', () => {
    const session = createSession({ random: () => 0, now: () => 500 });
    expect(session.state()).toMatchObject({ remainingSeconds: null, running: false });
    press(session, 'KeyS');
    expect(session.state()).toMatchObject({ remainingSeconds: null, running: false });
  });

  it.each(['KeyJ', 'KeyH'])('shows the whole duration at the first attempt (%s)', (code) => {
    const session = createSession({ random: () => 0, now: () => 500 });
    press(session, code);
    expect(session.state()).toMatchObject({ remainingSeconds: DEFAULT_DURATION, running: true });
  });

  it('shows the whole duration at a first attempt whatever fraction the clock reads', () => {
    for (const duration of DURATION_OPTIONS) {
      for (let k = 0; k < 500; k++) {
        const at = k * 7.1 + 0.1;
        const session = createSession({ random: () => 0, now: () => at, duration });
        press(session, 'KeyJ');
        expect(session.state().remainingSeconds, `${duration} s from ${at}`).toBe(duration);
      }
    }
  });

  it('counts whole seconds down, and tick says whether the number changed', () => {
    const { c, session } = started(1000);
    const at = (ms: number) => {
      c.set(1000 + ms);
      return [session.tick(), session.state().remainingSeconds];
    };
    expect(at(1)).toEqual([false, 30]);
    expect(at(999)).toEqual([false, 30]);
    expect(at(1000)).toEqual([true, 29]);
    expect(at(1001)).toEqual([false, 29]);
    expect(at(29_000)).toEqual([true, 1]);
  });

  it('moves on at an attempt too', () => {
    const { c, session } = started(1000);
    c.set(3500);
    press(session, 'KeyJ');
    expect(session.state().remainingSeconds).toBe(28);
  });

  it('tick before the start and after the end returns false and changes nothing', () => {
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now });
    const fresh = session.state();
    c.set(100_000);
    expect(session.tick()).toBe(false);
    expect(session.state()).toEqual(fresh);
    press(session, 'KeyJ');
    endByTime(session, c);
    const finished = session.state();
    c.add(100_000);
    expect(session.tick()).toBe(false);
    expect(session.state()).toEqual(finished);
  });
});

describe('restart and configure around the deadline', () => {
  const actions: [string, (s: Session) => void][] = [
    ['restart', (s) => s.restart()],
    ['configure', (s) => s.configure({ showShortcuts: true })],
  ];

  it.each(actions)('after the deadline, %s records the finished run once and then restarts', (_name, act) => {
    const { c, session, runs } = started(1000);
    c.set(1000 + FULL + 1);
    act(session);
    expect(runs.map((r) => r.results)).toEqual([{ totalSeconds: 30, neumesPerMinute: 2, accuracyPercent: 100 }]);
    expect(session.state()).toMatchObject({ done: false, running: false, remainingSeconds: null, attempts: 0 });
    c.add(FULL);
    session.tick();
    expect(runs).toHaveLength(1);
  });

  it.each(actions)('before the deadline, %s discards the run without recording it', (_name, act) => {
    const { c, session, runs } = started(1000);
    c.set(1000 + FULL - 1);
    act(session);
    c.add(FULL * 2);
    session.tick();
    expect(runs).toHaveLength(0);
    expect(session.state()).toMatchObject({ done: false, attempts: 0 });
  });

  it('configure records the late run with the settings it ran under', () => {
    const { c, session, runs } = started(1000);
    c.set(1000 + FULL);
    session.configure({ drillId: 'KeyR', showShortcuts: true, duration: 60 });
    expect(runs).toMatchObject([{ drillId: 'all', practice: false, duration: 30 }]);
  });

  it('configure to a time shorter than the time already used records nothing', () => {
    const { c, session, runs } = started(1000);
    c.set(21_000);
    session.configure({ duration: 15 });
    expect(runs).toHaveLength(0);
  });

  it('a configure that throws changes nothing, even after the deadline', () => {
    const { c, session, runs } = started(1000);
    c.set(1000 + FULL);
    const before = session.state();
    expect(() => session.configure({ duration: 20 })).toThrow(/duration/);
    expect(session.state()).toEqual(before);
    expect(runs).toHaveLength(0);
  });
});

describe('three rows and an endless supply', () => {
  const ADVANCE = (VISIBLE_ROWS - 1) * DEFAULT_ROW_SIZE;
  const fresh = (over: Partial<SessionOptions> = {}) =>
    createSession({ random: seededRandom(11), now: () => 0, ...over });

  it('a fresh session shows the first of VIEW_MAX targets', () => {
    const state = fresh().state();
    expect(state.viewStart).toBe(0);
    expect(state.targets).toHaveLength(VIEW_MAX);
  });

  it('advances when the current neume reaches the third row, and not before', () => {
    const session = fresh();
    typeCorrect(session, ADVANCE - 1);
    expect(session.state()).toMatchObject({ viewStart: 0, index: ADVANCE - 1 });
    expect(session.state().targets).toHaveLength(VIEW_MAX);
    typeCorrect(session, 1);
    expect(session.state()).toMatchObject({ viewStart: ADVANCE, index: ADVANCE });
    expect(session.state().targets).toHaveLength(ADVANCE + VIEW_MAX);
  });

  it('keeps every earlier target and appends the new ones, leaving older snapshots alone', () => {
    const session = fresh();
    const before = session.state().targets;
    const copy = [...before];
    typeCorrect(session, ADVANCE);
    expect(session.state().targets.slice(0, VIEW_MAX)).toEqual(copy);
    expect(before).toEqual(copy);
  });

  it('a wrong attempt at the boundary does not advance', () => {
    const session = createSession({ random: () => 0, now: () => 0 }); // all J
    typeCorrect(session, ADVANCE - 1);
    press(session, 'KeyH');
    expect(session.state()).toMatchObject({ viewStart: 0, index: ADVANCE - 1 });
    expect(session.state().targets).toHaveLength(VIEW_MAX);
  });

  it('keeps the current neume in the first two rows over five advances', () => {
    const session = fresh();
    for (let n = 0; n < 5 * ADVANCE; n++) {
      typeCorrect(session, 1);
      const { viewStart, index, targets } = session.state();
      expect(viewStart % DEFAULT_ROW_SIZE).toBe(0);
      expect(index).toBeGreaterThanOrEqual(viewStart);
      expect(index).toBeLessThan(viewStart + ADVANCE);
      expect(targets).toHaveLength(viewStart + VIEW_MAX);
    }
    expect(session.state().viewStart).toBe(5 * ADVANCE);
  });

  it.each([false, true])(
    'draws the same seeded stream as one batch, one random() per target (noRepeats %s)',
    (noRepeats) => {
      let calls = 0;
      const source = seededRandom(11);
      const session = fresh({ random: () => (calls++, source()), noRepeats });
      typeCorrect(session, 3 * ADVANCE);
      const { targets } = session.state();
      expect(targets).toEqual(sampleTargets(seededRandom(11), drillPool('all'), targets.length, { noRepeats }));
      expect(calls).toBe(VIEW_MAX + 3 * ADVANCE);
    },
  );

  it('a restart carries on from where the last run left the stream', () => {
    const session = fresh();
    typeCorrect(session, ADVANCE);
    session.restart();
    const used = VIEW_MAX + ADVANCE;
    expect(session.state()).toMatchObject({ viewStart: 0, index: 0 });
    expect(session.state().targets).toEqual(
      sampleTargets(seededRandom(11), drillPool('all'), used + VIEW_MAX).slice(used),
    );
  });

  it('with avoid repeats, never repeats across an extension', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const session = createSession({ random: seededRandom(seed), now: () => 0, drillId: 'KeyD', noRepeats: true });
      typeCorrect(session, 3 * ADVANCE);
      const { targets } = session.state();
      expect(targets.length).toBeGreaterThan(VIEW_MAX);
      expect(adjacentRepeats(targets), `seed ${seed}`).toBe(false);
    }
  });
});

describe('the row size', () => {
  const [NARROW, WIDE] = ROW_SIZES;
  const fresh = (over: Partial<SessionOptions> = {}) =>
    createSession({ random: seededRandom(4), now: () => 0, ...over });
  /** The current neume is in the first two rows, and all three rows are drawn. */
  const expectInView = (state: SessionState, rowSize: number) => {
    expect(state.rowSize).toBe(rowSize);
    expect(state.viewStart % rowSize).toBe(0);
    expect(state.index).toBeGreaterThanOrEqual(state.viewStart);
    expect(state.index).toBeLessThan(state.viewStart + (VISIBLE_ROWS - 1) * rowSize);
    expect(state.targets.length).toBeGreaterThanOrEqual(state.viewStart + VISIBLE_ROWS * rowSize);
  };

  it('offers rows of 4 or 8 neumes, three of them, with 8 as the default', () => {
    expect([ROW_SIZES, DEFAULT_ROW_SIZE, VISIBLE_ROWS, VIEW_MAX]).toEqual([[4, 8], 8, 3, 24]);
    expect(fresh().state().rowSize).toBe(8);
    expect(fresh({ rowSize: NARROW }).state().rowSize).toBe(4);
  });

  it('createSession and setRowSize throw on any other size, and change nothing', () => {
    expect(() => fresh({ rowSize: 6 })).toThrow(/row size/);
    const session = fresh();
    const before = session.state();
    for (const bad of [0, 6, 12]) expect(() => session.setRowSize(bad)).toThrow(/row size/);
    expect(session.state()).toEqual(before);
  });

  it.each(ROW_SIZES)('draws VIEW_MAX targets at the start with rows of %s', (rowSize) => {
    let calls = 0;
    const session = createSession({ random: () => (calls++, 0), now: () => 0, rowSize });
    expect(calls).toBe(VIEW_MAX);
    expect(session.state().targets).toHaveLength(VIEW_MAX);
  });

  it('with rows of 4 advances at the 8th neume, drawing only what the three rows still need', () => {
    let calls = 0;
    const session = createSession({ random: () => (calls++, 0), now: () => 0, rowSize: NARROW }); // all J
    typeCorrect(session, 2 * NARROW - 1);
    expect(session.state().viewStart).toBe(0);
    typeCorrect(session, 1);
    expect(session.state()).toMatchObject({ viewStart: 2 * NARROW, index: 2 * NARROW });
    expect(calls).toBe(VIEW_MAX); // 8 + 12 is still inside the first draw
    typeCorrect(session, 2 * NARROW);
    expect(session.state().viewStart).toBe(4 * NARROW);
    expect(calls).toBe(4 * NARROW + VISIBLE_ROWS * NARROW);
    expectInView(session.state(), NARROW);
  });

  it('setRowSize returns false for the same size and true for a new one', () => {
    const session = fresh();
    expect(session.setRowSize(WIDE)).toBe(false);
    expect(session.setRowSize(NARROW)).toBe(true);
    expect(session.setRowSize(NARROW)).toBe(false);
  });

  it('setRowSize before a run shows the first rows of the same targets', () => {
    const session = fresh();
    const before = session.state().targets;
    session.setRowSize(NARROW);
    expect(session.state().viewStart).toBe(0);
    expect(session.state().targets).toEqual(before);
  });

  it('setRowSize during a run changes the view only: the run, the clock and the targets carry on', () => {
    const c = clock();
    const runs: CompletedRun[] = [];
    const session = fresh({ now: c.now, onComplete: (r) => runs.push(r) });
    c.set(1000);
    typeCorrect(session, 13);
    press(session, 'KeyH');
    c.set(4500);
    session.tick();
    const before = session.state();
    expect(session.setRowSize(NARROW)).toBe(true);
    const after = session.state();
    const { targets, viewStart, rowSize, ...rest } = before;
    expect(after).toMatchObject(rest);
    expect(after.targets.slice(0, targets.length)).toEqual(targets);
    expect([viewStart, rowSize]).toEqual([0, WIDE]);
    expect(after.rowSize).toBe(NARROW);
    expect(runs).toHaveLength(0);
    c.set(1000 + FULL);
    session.tick();
    expect(session.state().endedAt).toBe(1000 + FULL);
  });

  it('setRowSize leaves the held keys alone', () => {
    const session = createSession({ random: rigged([SL]), now: () => 0 });
    session.handle({ type: 'down', code: 'KeyS' });
    session.setRowSize(NARROW);
    session.handle({ type: 'down', code: 'KeyL' });
    expect(session.state()).toMatchObject({ index: 1, errors: 0 });
  });

  it.each([
    [WIDE, NARROW],
    [NARROW, WIDE],
  ])('from rows of %s to %s keeps the current neume in the first two rows, at every position to 60', (from, to) => {
    for (let at = 0; at <= 60; at++) {
      const session = fresh({ rowSize: from });
      typeCorrect(session, at);
      const drawn = session.state().targets;
      session.setRowSize(to);
      const state = session.state();
      expect(state.index).toBe(at);
      expectInView(state, to);
      expect(state.targets.slice(0, drawn.length)).toEqual(drawn);
      for (let n = 0; n < 2 * to; n++) {
        typeCorrect(session, 1); // advances keep working from the new view
        expectInView(session.state(), to);
      }
    }
  });

  it.each([false, true])('resizing back and forth never changes the order of the draw (noRepeats %s)', (noRepeats) => {
    const session = fresh({ noRepeats });
    for (const [n, rowSize] of [[10, NARROW], [13, WIDE], [30, NARROW], [21, WIDE]] as const) {
      typeCorrect(session, n);
      session.setRowSize(rowSize);
    }
    const { targets } = session.state();
    expect(targets).toEqual(sampleTargets(seededRandom(4), drillPool('all'), targets.length, { noRepeats }));
  });

  it('on the results screen changes only the row size, and the next restart uses it', () => {
    const c = clock();
    const session = fresh({ now: c.now });
    typeCorrect(session, 20);
    endByTime(session, c);
    const before = session.state();
    expect(session.setRowSize(NARROW)).toBe(true);
    expect(session.state()).toEqual({ ...before, rowSize: NARROW });
    session.restart();
    expect(session.state()).toMatchObject({ rowSize: NARROW, viewStart: 0, done: false });
    expect(session.state().targets).toHaveLength(VIEW_MAX);
  });
});

describe('a solo modifier attempt on release', () => {
  const soloTriggers = new Set(['KeyB']);
  const haplo = (c: ReturnType<typeof clock>) => {
    // The draw is all J (no keymap entry has B alone yet), so a solo B is judged against J.
    return createSession({ random: () => 0, now: c.now, soloTriggers });
  };

  it('a solo B on a J target is one error and starts the clock on release', () => {
    const c = clock();
    const session = haplo(c);
    c.set(500);
    session.handle({ type: 'down', code: 'KeyB' });
    expect(session.state()).toMatchObject({ attempts: 0, startedAt: null });
    session.handle({ type: 'up', code: 'KeyB' });
    expect(session.state()).toMatchObject({ attempts: 1, errors: 1, index: 0, startedAt: 500 });
  });

  it('B held then J is judged B + J, and the release adds nothing', () => {
    const session = haplo(clock());
    session.handle({ type: 'down', code: 'KeyB' });
    session.handle({ type: 'down', code: 'KeyJ' });
    session.handle({ type: 'up', code: 'KeyJ' });
    session.handle({ type: 'up', code: 'KeyB' });
    expect(session.state()).toMatchObject({ attempts: 1, errors: 1 });
  });
});

describe('practice options', () => {
  it('configure({ drillId: KeyR }) restarts with only R targets', () => {
    const session = createSession({ random: seededRandom(5), now: () => 0 });
    press(session, 'KeyH');
    session.configure({ drillId: 'KeyR' });
    const state = session.state();
    expect(state).toMatchObject({ drillId: 'KeyR', index: 0, errors: 0, attempts: 0 });
    for (const e of state.targets) expect(e.modifiers).toContain('KeyR');
  });

  it('the default drill is all and the default draw is unchanged', () => {
    const a = createSession({ random: seededRandom(9), now: () => 0 }).state();
    expect(a.drillId).toBe('all');
    expect(a.targets).toEqual(sampleTargets(seededRandom(9), drillPool('all'), VIEW_MAX));
  });

  it('showShortcuts makes hintVisible true from the start and after correct attempts', () => {
    const session = createSession({ random: () => 0, now: () => 0, showShortcuts: true });
    expect(session.state().hintVisible).toBe(true);
    press(session, 'KeyJ');
    expect(session.state()).toMatchObject({ index: 1, hintVisible: true });
  });

  it('without showShortcuts hintVisible follows the last wrong attempt', () => {
    const session = createSession({ random: () => 0, now: () => 0 });
    expect(session.state().hintVisible).toBe(false);
    press(session, 'KeyH');
    expect(session.state().hintVisible).toBe(true);
    press(session, 'KeyJ');
    expect(session.state().hintVisible).toBe(false);
  });

  it('hintVisible is false when done', () => {
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now, showShortcuts: true });
    press(session, 'KeyJ');
    endByTime(session, c);
    expect(session.state()).toMatchObject({ done: true, hintVisible: false });
  });

  it('configure can toggle showShortcuts and restarts', () => {
    const session = createSession({ random: () => 0, now: () => 0 });
    press(session, 'KeyJ');
    session.configure({ showShortcuts: true });
    expect(session.state()).toMatchObject({ showShortcuts: true, index: 0, attempts: 0, hintVisible: true });
  });

  it('tallies count attempts and errors per target and reset on restart', () => {
    const session = createSession({ random: () => 0, now: () => 0 }); // all J
    press(session, 'KeyH');
    press(session, 'KeyH');
    press(session, 'KeyJ');
    expect(session.state().tallies).toEqual({ ison: { attempts: 3, errors: 2 } });
    session.restart();
    expect(session.state().tallies).toEqual({});
  });

  it('keys on the results screen do not change tallies', () => {
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now });
    press(session, 'KeyJ');
    endByTime(session, c);
    const before = session.state().tallies;
    press(session, 'KeyH');
    press(session, 'KeyJ');
    expect(session.state().tallies).toEqual(before);
    expect(before).toEqual({ ison: { attempts: 1, errors: 0 } });
  });

  it('configure throws on an unknown drill id', () => {
    const session = createSession({ random: () => 0, now: () => 0 });
    expect(() => session.configure({ drillId: 'nope' })).toThrow('drillPool: unknown drill "nope"');
    expect(session.state().drillId).toBe('all');
  });
});

describe('onComplete', () => {
  it('is called once with results and tallies when the time runs out', () => {
    const runs: unknown[] = [];
    const c = clock();
    const session = createSession({ random: () => 0, now: c.now, onComplete: (r) => runs.push(r) });
    c.set(0);
    press(session, 'KeyH');
    press(session, 'KeyJ');
    c.set(15_000);
    session.tick();
    press(session, 'KeyJ');
    expect(runs).toHaveLength(0);
    c.set(30_000);
    session.tick();
    expect(runs).toEqual([
      {
        drillId: 'all',
        duration: 30,
        practice: false,
        results: { totalSeconds: 30, neumesPerMinute: 4, accuracyPercent: 66.7 },
        tallies: { ison: { attempts: 3, errors: 1 } },
      },
    ]);
  });

  it('reports practice when shortcuts are on', () => {
    const { c, session, runs } = started(0, { showShortcuts: true });
    endByTime(session, c);
    expect(runs[0].practice).toBe(true);
  });

  it('is not called on restart', () => {
    const { session, runs } = started();
    session.restart();
    press(session, 'KeyJ');
    session.configure({ showShortcuts: true });
    expect(runs).toHaveLength(0);
  });

  it('is not called again by keys on the results screen', () => {
    const { c, session, runs } = started();
    endByTime(session, c);
    press(session, 'KeyJ');
    press(session, 'KeyH');
    session.restart();
    expect(runs).toHaveLength(1);
  });
});

describe('selectable duration', () => {
  it('offers 15, 30, 60 and 120 s, with 30 as the default', () => {
    expect(DURATION_OPTIONS).toEqual([15, 30, 60, 120]);
    expect(DEFAULT_DURATION).toBe(30);
    expect(createSession({ random: () => 0, now: () => 0 }).state().duration).toBe(30);
  });

  it('configure({ duration: 60 }) restarts, and the run ends after 60 s', () => {
    const { c, session } = started();
    session.configure({ duration: 60 });
    expect(session.state()).toMatchObject({ duration: 60, index: 0, attempts: 0, remainingSeconds: null });
    c.set(5000);
    press(session, 'KeyJ');
    c.set(5000 + 59_999);
    session.tick();
    expect(session.state().done).toBe(false);
    c.set(5000 + 60_000);
    session.tick();
    expect(session.state()).toMatchObject({ done: true, endedAt: 65_000 });
  });

  it('configure({ duration: 120 }) draws a full view and keeps the drill', () => {
    const session = createSession({ random: seededRandom(3), now: () => 0, drillId: 'KeyR' });
    session.configure({ duration: 120 });
    expect(session.state().targets).toHaveLength(VIEW_MAX);
    expect(session.state()).toMatchObject({ drillId: 'KeyR', duration: 120 });
  });

  it('configure throws on 20 s and changes nothing', () => {
    const session = createSession({ random: seededRandom(3), now: () => 0 });
    const before = session.state();
    expect(() => session.configure({ duration: 20, drillId: 'KeyR', showShortcuts: true })).toThrow(/duration/);
    expect(session.state()).toEqual(before);
  });

  it('onComplete reports the chosen duration', () => {
    const { c, session, runs } = started();
    session.configure({ duration: 15 });
    press(session, 'KeyJ');
    endByTime(session, c);
    expect(runs.map((r) => r.duration)).toEqual([15]);
  });
});

describe('sampleTargets with noRepeats', () => {
  // Golden draws captured from the code before the option existed.
  const GOLDEN_ALL_SEED_1 = ["petastiApostrofos", "ison", "runningElafron", "oligonElafronApostrofos", "oligonElafron", "petastiIson", "chamili", "oligonIsonKentimata", "apostrofos", "leimma4", "isonApostrofos", "isonApostrofos", "oligon", "apostrofos", "oligonYpsiliRight", "oligon", "isonApostrofos", "ison", "apostrofos", "oligonIsonKentimata"];
  const GOLDEN_D_SEED_42 = ["yporroi", "yporroi", "oligonYporroi", "petastiYporroi", "yporroi", "yporroi", "yporroi", "yporroi", "oligonYporroi", "yporroi", "yporroi", "oligonYporroi", "petastiYporroi", "yporroi", "yporroi", "yporroi", "petastiYporroi", "yporroi", "yporroi", "yporroi", "oligonYporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "petastiYporroi", "yporroi", "yporroi", "yporroi", "oligonYporroi", "yporroi", "petastiYporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "yporroi", "petastiYporroi", "oligonYporroi", "yporroi", "yporroi", "yporroi", "yporroi"];
  const ids = (t: readonly { id: string }[]) => t.map((e) => e.id);
  const quantity = keymap.filter((e) => e.table === 'quantity');

  it('the D golden draw has an adjacent pair, so the on-tests below mean something', () => {
    expect(GOLDEN_D_SEED_42.some((id, i) => i > 0 && id === GOLDEN_D_SEED_42[i - 1])).toBe(true);
  });

  it('off is identical to today for fixed seeds', () => {
    for (const options of [undefined, { noRepeats: false }]) {
      expect(ids(sampleTargets(seededRandom(1), drillPool('all'), 20, options))).toEqual(GOLDEN_ALL_SEED_1);
      expect(ids(sampleTargets(seededRandom(42), drillPool('KeyD'), 50, options))).toEqual(GOLDEN_D_SEED_42);
    }
  });

  it('on never repeats an id back to back, over many seeds and every drill', () => {
    for (const drill of drills()) {
      for (let seed = 1; seed <= 200; seed++) {
        const t = sampleTargets(seededRandom(seed), drillPool(drill.id), 50, { noRepeats: true });
        expect(t).toHaveLength(50);
        expect(adjacentRepeats(t), `${drill.id} seed ${seed}`).toBe(false);
      }
    }
  });

  it('on: the first target equals the off draw for the same seed', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const on = sampleTargets(seededRandom(seed), drillPool('all'), 5, { noRepeats: true });
      const off = sampleTargets(seededRandom(seed), drillPool('all'), 5);
      expect(on[0].id).toBe(off[0].id);
    }
  });

  it('on uses exactly one random() per target', () => {
    let calls = 0;
    const counted = () => {
      calls++;
      return seededRandom(7)();
    };
    sampleTargets(counted, drillPool('KeyD'), 50, { noRepeats: true });
    expect(calls).toBe(50);
  });

  it('on: later positions follow the renormalised chances (exact edges)', () => {
    const mk = (id: string, pitch: number): KeymapEntry => ({ ...keymap[0], id, pitch, frequency: 'common' });
    const pool = [mk('a', 0), mk('b', 1), mk('c', 2)];
    const [a, b] = neumeChances(pool);
    const edge = b / (1 - a);
    const draw = (second: number) => {
      const values = [0, second];
      let i = 0;
      return ids(sampleTargets(() => values[i++], pool, 2, { noRepeats: true }));
    };
    expect(draw(0)).toEqual(['a', 'b']);
    expect(draw(edge - 1e-9)).toEqual(['a', 'b']);
    expect(draw(edge + 1e-9)).toEqual(['a', 'c']);
    expect(draw(1 - 2 ** -53)).toEqual(['a', 'c']);
  });

  it('on: transitions from ison follow c_j / (1 - c_ison) over a large seeded sample', () => {
    const n = 200_000;
    const pool = drawPool(quantity);
    const chances = neumeChances(pool);
    const cIson = chances[pool.findIndex((e) => e.id === 'ison')];
    const t = sampleTargets(seededRandom(12345), quantity, n, { noRepeats: true });
    const next = new Map<string, number>();
    let fromIson = 0;
    for (let i = 0; i < n - 1; i++) {
      if (t[i].id !== 'ison') continue;
      fromIson++;
      next.set(t[i + 1].id, (next.get(t[i + 1].id) ?? 0) + 1);
    }
    expect(next.get('ison') ?? 0).toBe(0);
    pool.forEach((e, k) => {
      if (e.id === 'ison') return;
      const p = chances[k] / (1 - cIson);
      const observed = (next.get(e.id) ?? 0) / fromIson;
      expect(Math.abs(observed - p), e.id).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / fromIson));
    });
  });

  it('on: the rounding fallback never returns the previous entry', () => {
    const t = sampleTargets(() => 1 - 2 ** -53, drillPool('all'), 10, { noRepeats: true });
    expect(t.every((e) => e !== undefined)).toBe(true);
    expect(adjacentRepeats(t)).toBe(false);
  });

  it('assertNoRepeatsPossible throws for a 1-entry pool when count > 1, and not when count is 1', () => {
    const one = [keymap[0]];
    expect(() => assertNoRepeatsPossible(one, 2)).toThrow('sampleTargets: noRepeats needs at least 2 drawable entries');
    expect(() => assertNoRepeatsPossible(one, 1)).not.toThrow();
    expect(() => sampleTargets(() => 0, one, 2, { noRepeats: true })).toThrow('noRepeats needs at least 2');
    expect(sampleTargets(() => 0, one, 1, { noRepeats: true })).toHaveLength(1);
    expect(sampleTargets(() => 0, one, 3)).toHaveLength(3); // off: repeats are fine
  });
});

describe('createSampler', () => {
  it.each([false, true])('draws the same targets in chunks as in one batch (noRepeats %s)', (noRepeats) => {
    for (const drill of drills()) {
      const entries = drillPool(drill.id);
      for (let seed = 1; seed <= 50; seed++) {
        const sampler = createSampler(seededRandom(seed), entries, { noRepeats });
        const chunked = [...sampler.take(7), ...sampler.take(9), ...sampler.take(34)];
        expect(chunked.map((e) => e.id), `${drill.id} seed ${seed}`).toEqual(
          sampleTargets(seededRandom(seed), entries, 50, { noRepeats }).map((e) => e.id),
        );
      }
    }
  });

  it('on: does not repeat the last target of the previous take()', () => {
    const three = keymap.slice(0, 3);
    // 0 picks the first entry both times unless the sampler remembers the previous draw.
    const sampler = createSampler(() => 0, three, { noRepeats: true });
    expect([...sampler.take(1), ...sampler.take(1)]).toEqual([three[0], three[1]]);
  });

  it.each([false, true])('next() calls random() exactly once per target (noRepeats %s)', (noRepeats) => {
    let calls = 0;
    const source = seededRandom(7);
    const counted = () => {
      calls++;
      return source();
    };
    const sampler = createSampler(counted, drillPool('KeyD'), { noRepeats });
    expect(calls).toBe(0);
    for (let i = 1; i <= 50; i++) {
      sampler.next();
      expect(calls).toBe(i);
    }
  });

  it('on, with a 1-entry pool: the first next() works and the second throws', () => {
    const sampler = createSampler(() => 0, [keymap[0]], { noRepeats: true });
    expect(sampler.next()).toBe(keymap[0]);
    expect(() => sampler.next()).toThrow('sampleTargets: noRepeats needs at least 2 drawable entries');
  });

  it('on, with a 1-entry pool: an impossible take() throws before drawing anything', () => {
    let calls = 0;
    const sampler = createSampler(() => (calls++, 0), [keymap[0]], { noRepeats: true });
    expect(() => sampler.take(2)).toThrow('noRepeats needs at least 2');
    expect(calls).toBe(0);
    expect(sampler.take(1)).toEqual([keymap[0]]);
    expect(() => sampler.take(1)).toThrow('noRepeats needs at least 2');
    expect(calls).toBe(1);
  });

  it('take() returns nothing for 0 and throws on a negative or non-integer count', () => {
    const sampler = createSampler(() => 0, pool);
    expect(sampler.take(0)).toEqual([]);
    expect(() => sampler.take(-1)).toThrow('createSampler: take needs a whole number of 0 or more, got -1');
    expect(() => sampler.take(1.5)).toThrow('createSampler: take needs a whole number of 0 or more, got 1.5');
  });
});

describe('a session with noRepeats', () => {
  const dRun = (over: Partial<SessionOptions> = {}) =>
    createSession({ random: seededRandom(42), now: () => 0, drillId: 'KeyD', ...over });

  it('draws targets with no adjacent repeats, and state().noRepeats is true', () => {
    const session = dRun({ noRepeats: true });
    typeCorrect(session, 50);
    expect(session.state().noRepeats).toBe(true);
    expect(session.state().targets.length).toBeGreaterThan(50);
    expect(adjacentRepeats(session.state().targets)).toBe(false);
  });

  it('is off by default', () => {
    expect(createSession({ random: () => 0, now: () => 0 }).state().noRepeats).toBe(false);
  });

  it('configure({ noRepeats: true }) restarts with no adjacent repeats', () => {
    const session = dRun();
    session.handle({ type: 'down', code: 'KeyH' });
    session.handle({ type: 'up', code: 'KeyH' });
    session.configure({ noRepeats: true });
    expect(session.state()).toMatchObject({ noRepeats: true, attempts: 0, index: 0 });
    typeCorrect(session, 50);
    expect(adjacentRepeats(session.state().targets)).toBe(false);
  });

  it('configure({ noRepeats: false }) goes back to the plain draw path', () => {
    const session = createSession({ random: seededRandom(5), now: () => 0, drillId: 'KeyD', noRepeats: true });
    session.configure({ noRepeats: false }); // draws the next VIEW_MAX values from the same stream, plainly
    expect(session.state().noRepeats).toBe(false);
    const replay = seededRandom(5);
    for (let i = 0; i < VIEW_MAX; i++) replay(); // skip the first (noRepeats) draw
    expect(session.state().targets.map((e) => e.id)).toEqual(
      sampleTargets(replay, drillPool('KeyD'), VIEW_MAX).map((e) => e.id),
    );
  });
});

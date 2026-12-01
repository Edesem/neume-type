import type { KeyEventLike } from '../core/chord';
import { createSession, ROW_SIZES, type SessionOptions, type SessionState } from '../core/session';

/** How often a running test is asked whether its countdown moved or its time is up. */
export const TICK_MS = 100;
/** Screens this narrow show the shorter rows. The only place the breakpoint is written. */
export const NARROW_QUERY = '(max-width: 36rem)';

export interface Snapshot {
  state: SessionState;
}

interface KeyboardEventLike extends Event {
  code: string;
  repeat: boolean;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
}

/** The part of `MediaQueryList` the store uses. */
interface MediaQueryListLike extends EventTarget {
  readonly matches: boolean;
}

/**
 * Holds the one session and tracker for the page. Thin glue: it forwards events to core,
 * applies the returned preventDefault, and exposes a snapshot for React.
 */
export interface GameStoreOptions extends SessionOptions {
  /** Called after `configure` with the settings now in effect (used to save them). */
  onConfigure?: (settings: { drillId: string; showShortcuts: boolean; duration: number; noRepeats: boolean }) => void;
}

export function createGameStore(options: GameStoreOptions) {
  const session = createSession(options);
  const listeners = new Set<() => void>();
  let snapshot: Snapshot = { state: session.state() };

  /** The interval that ticks the session; there is one exactly while a run is going. */
  let ticker: ReturnType<typeof setInterval> | null = null;
  const stopTicker = () => {
    if (ticker !== null) clearInterval(ticker);
    ticker = null;
  };

  const publish = () => {
    snapshot = { state: session.state() };
    if (snapshot.state.running) ticker ??= setInterval(tick, TICK_MS);
    else stopTicker();
    listeners.forEach((l) => l());
  };

  const tick = () => {
    if (session.tick()) publish();
  };

  const toEvent = (type: 'down' | 'up', e: KeyboardEventLike): KeyEventLike => ({
    type,
    code: e.code,
    repeat: e.repeat,
    shiftKey: e.shiftKey,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    altKey: e.altKey,
    isComposing: e.isComposing,
  });

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    configure(patch: Parameters<typeof session.configure>[0]) {
      session.configure(patch);
      const { drillId, showShortcuts, duration, noRepeats } = session.state();
      options.onConfigure?.({ drillId, showShortcuts, duration, noRepeats });
      publish();
    },
    restart() {
      session.restart();
      publish();
    },
    /** Attach once per page. `media` says whether the screen is narrow. Returns a detach function. */
    attach(win: EventTarget, doc: EventTarget = win, media?: MediaQueryListLike) {
      const onDown = (ev: Event) => {
        const e = ev as KeyboardEventLike;
        const result = session.handle(toEvent('down', e));
        if (result.preventDefault) e.preventDefault();
        if (result.kind === 'attempt') publish(); // only attempts change session state
      };
      const onUp = (ev: Event) => {
        // A lone modifier scores on release, so a keyup can produce an attempt.
        if (session.handle(toEvent('up', ev as KeyboardEventLike)).kind === 'attempt') publish();
      };
      const onBlur = () => session.blur();
      const onPointer = () => {
        if (session.leaveFocus()) publish();
      };
      const onVisibility = () => {
        const { visibilityState } = doc as Document;
        if (visibilityState === 'hidden') session.blur();
        // A background tab's timers are throttled: catch up as soon as it is shown.
        if (visibilityState === 'visible') tick();
      };
      const [narrow, wide] = ROW_SIZES;
      const onWidth = () => {
        if (media && session.setRowSize(media.matches ? narrow : wide)) publish();
      };
      win.addEventListener('keydown', onDown);
      win.addEventListener('keyup', onUp);
      win.addEventListener('blur', onBlur);
      win.addEventListener('pointermove', onPointer);
      win.addEventListener('pointerdown', onPointer);
      doc.addEventListener('visibilitychange', onVisibility);
      media?.addEventListener('change', onWidth);
      onWidth();
      return () => {
        win.removeEventListener('keydown', onDown);
        win.removeEventListener('keyup', onUp);
        win.removeEventListener('blur', onBlur);
        win.removeEventListener('pointermove', onPointer);
        win.removeEventListener('pointerdown', onPointer);
        doc.removeEventListener('visibilitychange', onVisibility);
        media?.removeEventListener('change', onWidth);
        stopTicker();
      };
    },
  };
}

export type GameStore = ReturnType<typeof createGameStore>;

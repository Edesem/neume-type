import { useLayoutEffect, useRef, type RefObject } from 'react';
import { VISIBLE_ROWS, type SessionState } from '../core/session';

/*
 * The neume box's motion that needs measuring (SPEC section 3e). Everything else is CSS in look.css.
 * Nothing here delays input or holds game state: it compares each render with the one before.
 */

const SCROLL_MS = 260;
const SCROLLED_OFF_MS = 190;
const REDUCED_FADE_MS = 160;
const NUDGE_MS = 220;
/** Names the animations of a row advance, so that the next key can end them. */
const ROW_SCROLL = 'row-scroll';
const NUDGE = ['0px', '-6px', '5px', '-3px', '0px'];
/** Like a text cursor: solid while keys come, then off and on once a second. */
const BLINK = { opacity: [1, 1, 0, 0, 1], offset: [0, 0.4, 0.5, 0.9, 1] };
const BLINK_TIMING = { delay: 500, duration: 1000, iterations: Infinity };

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const currentCell = (scroll: HTMLElement) => scroll.querySelector<HTMLElement>('[data-state="current"]');

/** Put the caret under the current neume. Layout offsets, so a neume that is moving does not pull it along. */
function placeCaret(scroll: HTMLElement, caret: HTMLElement, glide: boolean) {
  const cell = currentCell(scroll);
  if (!cell) throw new Error('placeCaret: no current neume');
  const top = cell.offsetTop + cell.offsetHeight - caret.offsetHeight;
  const transform = `translate(${cell.offsetLeft}px, ${top}px)`;
  const width = `${cell.offsetWidth}px`;
  // Already there (or on its way): leave a running glide alone.
  if (caret.style.transform === transform && caret.style.width === width) return;
  caret.dataset.glide = String(glide);
  caret.style.width = width;
  caret.style.transform = transform;
}

/** The rows have advanced: the old last row travels up into first place. */
function scrollRows(scroll: HTMLElement) {
  const lines = [...scroll.querySelectorAll<HTMLElement>(':scope > .neume-rows > .neume-line')];
  const fadeIn = [{ opacity: 0 }, { opacity: 1 }];
  if (reducedMotion()) {
    for (const el of lines) el.animate(fadeIn, { duration: REDUCED_FADE_MS, id: ROW_SCROLL });
    return;
  }
  const easing = getComputedStyle(scroll).getPropertyValue('--ease-out');
  const timing = { duration: SCROLL_MS, easing, id: ROW_SCROLL };
  const distance = lines[VISIBLE_ROWS - 1].offsetTop - lines[0].offsetTop;
  scroll.animate([{ transform: `translateY(${distance}px)` }, { transform: 'none' }], timing);
  for (const el of lines.slice(1)) el.animate(fadeIn, timing);
  // The typed rows are hidden except while they leave.
  scroll.querySelector('.neume-gone')?.animate(
    [
      { opacity: 1, visibility: 'visible' },
      { opacity: 0, visibility: 'visible' },
    ],
    { duration: SCROLLED_OFF_MS, id: ROW_SCROLL },
  );
}

/** Shake the missed neume and its caret. `translate` leaves the caret's `transform` position alone. */
function nudge(scroll: HTMLElement, caret: HTMLElement) {
  if (reducedMotion()) return;
  for (const el of [currentCell(scroll), caret]) el?.animate({ translate: NUDGE }, NUDGE_MS);
}

export function useNeumeMotion(
  scrollRef: RefObject<HTMLDivElement | null>,
  caretRef: RefObject<HTMLSpanElement | null>,
  { index, viewStart, rowSize, errors, drillId, targets, attempts, lastAttemptWrong }: SessionState,
) {
  const last = useRef<{ index: number; viewStart: number; rowSize: number; errors: number; drillId: string } | null>(null);

  useLayoutEffect(() => {
    const scroll = scrollRef.current!;
    const caret = caretRef.current!;
    const prev = last.current;
    last.current = { index, viewStart, rowSize, errors, drillId };
    // A restart, a setting change or a new row size: nothing from the old view keeps moving.
    const replaced =
      prev !== null &&
      (index < prev.index || errors < prev.errors || rowSize !== prev.rowSize || drillId !== prev.drillId);
    const typed = prev !== null && !replaced && index > prev.index;
    const missed = prev !== null && !replaced && errors > prev.errors;
    // A new view drops every motion of the old one. A key ends a row scroll: nobody reads moving rows.
    for (const a of scroll.getAnimations({ subtree: true })) {
      if (replaced || ((typed || missed) && a.id === ROW_SCROLL)) a.cancel();
    }
    const advanced = typed && viewStart > prev.viewStart;
    // On an advance the caret rides with its row, so it does not glide there as well.
    placeCaret(scroll, caret, typed && !advanced);
    if (advanced) scrollRows(scroll);
    if (missed) nudge(scroll, caret);
  }, [scrollRef, caretRef, index, viewStart, rowSize, errors, drillId, targets]);

  // The caret waits afresh after every attempt and every new view; under a missed neume it is steady.
  // (Reduced motion stops the blink in look.css, so that it follows the setting at once.)
  // Declared after the effect above, so that a blink starts after that one has cancelled the old view.
  useLayoutEffect(() => {
    if (lastAttemptWrong) return;
    const blink = caretRef.current!.animate(BLINK, BLINK_TIMING);
    return () => blink.cancel();
  }, [caretRef, attempts, lastAttemptWrong, rowSize, targets]);

  // The window or the glyph size can change without a render.
  useLayoutEffect(() => {
    const scroll = scrollRef.current!;
    const observer = new ResizeObserver(() => placeCaret(scroll, caretRef.current!, false));
    observer.observe(scroll);
    return () => observer.disconnect();
  }, [scrollRef, caretRef]);
}

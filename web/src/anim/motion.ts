// anime.js v4 helpers, kept in one place so components stay declarative.
import { animate, stagger, utils } from "animejs";
import { usd0 } from "../lib/format";

const reduceMotion =
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Count a currency figure up to its value. Skips animation if reduced-motion. */
export function countUp(el: HTMLElement, to: number, from = 0, duration = 750) {
  if (reduceMotion || to === from) {
    el.textContent = usd0.format(to);
    return;
  }
  const obj = { v: from };
  animate(obj, {
    v: to,
    duration,
    ease: "outExpo",
    onUpdate: () => {
      el.textContent = usd0.format(Math.round(obj.v));
    },
  });
}

/** Stagger a set of rows in on first paint. */
export function revealRows(els: HTMLElement[]) {
  if (reduceMotion || els.length === 0) return;
  utils.set(els, { opacity: 0, y: 14 });
  animate(els, {
    opacity: [0, 1],
    y: [14, 0],
    duration: 520,
    ease: "outCubic",
    delay: stagger(22, { start: 40 }),
  });
}

/** FLIP: animate rows from their previous screen positions to the new ones.
 *  `prev` maps a row key to its last-known top offset (px). */
export function flipRows(
  rows: { key: string; el: HTMLElement }[],
  prev: Map<string, number>,
) {
  if (reduceMotion) return;
  for (const { key, el } of rows) {
    const before = prev.get(key);
    if (before == null) continue;
    const after = el.offsetTop;
    const dy = before - after;
    if (dy === 0) continue;
    animate(el, {
      y: [dy, 0],
      duration: 560,
      ease: "outQuart",
    });
  }
}

/** Read current top offsets so a later flipRows() call can animate the delta. */
export function captureOffsets(
  rows: { key: string; el: HTMLElement }[],
): Map<string, number> {
  const m = new Map<string, number>();
  for (const { key, el } of rows) m.set(key, el.offsetTop);
  return m;
}

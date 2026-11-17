/**
 * Word-by-word reveal for Gem's replies, like ChatGPT and Claude: words appear
 * left to right and the newest few fade in. Item chips appear whole. The
 * frame logic is pure; useWordReveal drives it with a timer.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { parseItemChips, type ItemChip } from './itemChipParser';

export type RevealUnit = { type: 'text'; text: string } | { type: 'chip'; chip: ItemChip };

/** The newest units still fading in. */
export const FADE_UNITS = 3;
const WORDS_PER_SECOND = 45;
const MIN_DURATION_MS = 350;
const MAX_DURATION_MS = 2000;
const FRAME_MS = 33;

/** Words with their trailing whitespace; chips as single units. */
export function tokenizeForReveal(text: string): RevealUnit[] {
  const units: RevealUnit[] = [];
  for (const segment of parseItemChips(text)) {
    if (segment.type === 'chip') {
      units.push({ type: 'chip', chip: segment.chip });
      continue;
    }
    for (const word of segment.content.match(/\s*\S+\s*/g) ?? []) units.push({ type: 'text', text: word });
  }
  return units;
}

/** How long a reply of this many units takes to reveal. */
export function revealDurationMs(unitCount: number): number {
  return Math.min(MAX_DURATION_MS, Math.max(MIN_DURATION_MS, (unitCount / WORDS_PER_SECOND) * 1000));
}

export interface RevealFrame {
  /** Shown units; fade 0 is solid, higher is lighter (up to FADE_UNITS). */
  visible: Array<{ unit: RevealUnit; fade: number }>;
  done: boolean;
}

/**
 * The frame at `step` (units revealed so far, counting past the end so the
 * last words can settle): the newest FADE_UNITS shown units are faded.
 */
export function revealFrame(units: RevealUnit[], step: number): RevealFrame {
  const shown = Math.max(0, Math.min(units.length, Math.floor(step)));
  const visible = units.slice(0, shown).map((unit, i) => {
    const age = Math.floor(step) - 1 - i;
    return { unit, fade: age < FADE_UNITS ? FADE_UNITS - age : 0 };
  });
  return { visible, done: step >= units.length + FADE_UNITS };
}

const unitKey = (u: RevealUnit) => (u.type === 'chip' ? `chip:${u.chip.raw}` : `text:${u.text.trim()}`);

/** Units at the start of `next` that `prev` already showed, so an edit only reveals what is new. */
export function sharedPrefixUnits(prev: RevealUnit[], next: RevealUnit[]): number {
  let n = 0;
  while (n < prev.length && n < next.length && unitKey(prev[n]) === unitKey(next[n])) n += 1;
  return n;
}

/**
 * Drives the reveal: animates on mount when `animateOnMount`, and whenever the
 * text changes while mounted (from the words the old text shared). Shows
 * everything at once when Reduce Motion is on.
 */
export function useWordReveal(text: string, animateOnMount: boolean): RevealFrame & { units: RevealUnit[] } {
  const units = useRef<RevealUnit[]>(tokenizeForReveal(text));
  const [step, setStep] = useState(() => (animateOnMount ? 0 : Number.POSITIVE_INFINITY));
  const previousText = useRef(text);
  const reduceMotion = useRef(false);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then(enabled => {
        if (!alive) return;
        reduceMotion.current = enabled;
        if (enabled) setStep(Number.POSITIVE_INFINITY);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  // A changed text continues from the words both versions share.
  if (previousText.current !== text) {
    const next = tokenizeForReveal(text);
    const from = sharedPrefixUnits(units.current, next);
    units.current = next;
    previousText.current = text;
    if (!reduceMotion.current) {
      // Set during render so the new text never flashes in full first.
      setStep(from + FADE_UNITS);
    }
  }

  const total = units.current.length;
  const running = Number.isFinite(step) && step < total + FADE_UNITS;
  useEffect(() => {
    if (!running) return;
    const perUnitMs = revealDurationMs(total) / Math.max(1, total);
    const increment = FRAME_MS / perUnitMs;
    const id = setInterval(() => setStep(s => (Number.isFinite(s) ? s + increment : s)), FRAME_MS);
    return () => clearInterval(id);
  }, [running, total]);

  return { ...revealFrame(units.current, Number.isFinite(step) ? step : total + FADE_UNITS), units: units.current };
}

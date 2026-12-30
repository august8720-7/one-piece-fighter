const KEY = 'opf.motion.v1';
export type MotionPreference = 'system' | 'full' | 'reduced';
const ORDER: readonly MotionPreference[] = ['system', 'full', 'reduced'];
let preference: MotionPreference | undefined;
let cached: boolean | undefined;
let media: MediaQueryList | null | undefined;

/** Anything this build does not recognise means "follow the system". */
export function parseMotion(raw: unknown): MotionPreference {
  return raw === 'reduced' || raw === 'full' ? raw : 'system';
}

function systemReduced(): boolean {
  if (media === undefined) {
    media = null;
    try {
      if (typeof matchMedia === 'function') {
        media = matchMedia('(prefers-reduced-motion: reduce)');
        // A system change while playing takes effect on the next read.
        media.addEventListener?.('change', () => { cached = undefined; });
      }
    } catch { /* Not a browser. */ }
  }
  return !!media?.matches;
}

export function motionPreference(): MotionPreference {
  if (preference !== undefined) return preference;
  let stored: string | null = null;
  try { stored = globalThis.localStorage?.getItem(KEY) ?? null; } catch { /* Storage may be disabled. */ }
  return (preference = parseMotion(stored));
}

/** One shared answer for every optional visual effect. The system preference is the default. */
export function reducedMotion(): boolean {
  if (cached !== undefined) return cached;
  const choice = motionPreference();
  return (cached = choice === 'system' ? systemReduced() : choice === 'reduced');
}

export function setMotionPreference(next: MotionPreference): void {
  preference = next;
  cached = undefined;
  try {
    if (next === 'system') globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, next);
  } catch { /* Keep the session choice. */ }
}

export function setReducedMotion(reduced: boolean): void {
  setMotionPreference(reduced ? 'reduced' : 'full');
}

export function cycleMotionPreference(current: MotionPreference, direction: 1 | -1): MotionPreference {
  const index = Math.max(0, ORDER.indexOf(current));
  return ORDER[(index + direction + ORDER.length) % ORDER.length] ?? 'system';
}

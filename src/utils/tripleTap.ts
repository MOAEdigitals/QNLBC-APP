/** Three quick taps on the same bottom-bar tab reload the app (Marius, Dec 12 2026). */
export const TRIPLE_TAP_WINDOW_MS = 700;

export function createTripleTapDetector(onTripleTap: (key: string) => void, windowMs = TRIPLE_TAP_WINDOW_MS) {
  let lastKey = '';
  let taps: number[] = [];
  return (key: string, now = Date.now()) => {
    if (key !== lastKey) { lastKey = key; taps = []; }
    taps = [...taps.filter(time => now - time < windowMs), now];
    if (taps.length >= 3) { taps = []; onTripleTap(key); return true; }
    return false;
  };
}

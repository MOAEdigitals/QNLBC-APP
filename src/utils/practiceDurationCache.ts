export function readPracticeDuration(key: string | undefined, version: string | undefined): number {
  if (!key || !version) return 0;
  try {
    const cached = JSON.parse(window.localStorage.getItem(key) ?? 'null');
    if (cached?.version === version && Number.isFinite(cached.seconds) && cached.seconds > 0) {
      return cached.seconds;
    }
  } catch {
    // A blocked or corrupted cache is equivalent to an unknown duration.
  }
  return 0;
}

export function savePracticeDuration(key: string | undefined, version: string | undefined, seconds: number) {
  if (!key || !version || !Number.isFinite(seconds) || seconds <= 0) return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ version, seconds }));
  } catch {
    // Playback still works if device storage is unavailable.
  }
}

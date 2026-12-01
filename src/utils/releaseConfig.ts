export const DEFAULT_APP_URL = 'https://moaedigitals.github.io/QNLBC-APP/';
export const DEFAULT_SUPABASE_URL = 'https://gprarwhcvqxjguswmkbe.supabase.co';
const productionMediaOrigin = 'https://qnlbc-media.aigems2026.workers.dev';

function httpsUrl(value: string | undefined, name: string, originOnly: boolean): URL {
  let url: URL;
  try { url = new URL(value || ''); } catch { throw new Error(`Provide a valid ${name} for the release build.`); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
    (originOnly && url.pathname !== '/') || /^(localhost|127\.0\.0\.1|placeholder)/i.test(url.hostname)) {
    throw new Error(`Provide a public HTTPS ${name} for the release build.`);
  }
  return url;
}

export function validateReleaseConfig(env: Record<string, string | undefined>) {
  const supabase = httpsUrl(env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL', true);
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  if (!publicKey && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) {
    try { publicKey = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role === 'anon'; } catch {}
  }
  if (!publicKey) throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must be a publishable or legacy anon key.');
  const separateProject = supabase.origin !== DEFAULT_SUPABASE_URL;
  const appUrl = separateProject || env.VITE_PUBLIC_APP_URL ? httpsUrl(env.VITE_PUBLIC_APP_URL, 'VITE_PUBLIC_APP_URL', false) : undefined;
  const mediaUrl = separateProject || env.VITE_MEDIA_WORKER_ORIGIN ? httpsUrl(env.VITE_MEDIA_WORKER_ORIGIN, 'VITE_MEDIA_WORKER_ORIGIN', true) : undefined;
  if (separateProject && (appUrl?.href.replace(/\/$/, '') === DEFAULT_APP_URL.slice(0, -1) || mediaUrl?.origin === productionMediaOrigin)) {
    throw new Error('Use staging app and media URLs for a separate Supabase project.');
  }
}

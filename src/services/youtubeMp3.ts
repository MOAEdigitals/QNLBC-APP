const localConverter = 'http://127.0.0.1:17833/mp3';
const hostedConverter = import.meta.env.VITE_YOUTUBE_MP3_ENDPOINT?.trim();

export function youtubeMp3VideoId(source: string) {
  try {
    const url = new URL(source);
    if (url.protocol !== 'https:') return;
    const [, route, segment] = url.pathname.split('/');
    const id = url.hostname === 'youtu.be' ? route
      : ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'www.youtube-nocookie.com'].includes(url.hostname)
        ? route === 'watch' ? url.searchParams.get('v') : ['shorts', 'embed', 'live'].includes(route) ? segment : null
        : null;
    return id && /^[\w-]{11}$/.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

export async function downloadYoutubeMp3(id: string, title: string, signal: AbortSignal) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (hostedConverter) {
    if (new URL(hostedConverter).protocol !== 'https:') throw new Error('The online MP3 converter needs an HTTPS address.');
    const { supabase } = await import('../supabase');
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) throw new Error('Sign in again to download MP3s.');
    headers.set('Authorization', `Bearer ${data.session.access_token}`);
  }
  const controller = new AbortController();
  const cancel = () => controller.abort(signal.reason);
  signal.throwIfAborted();
  signal.addEventListener('abort', cancel, { once: true });
  const deadline = window.setTimeout(() => controller.abort(new DOMException('MP3 conversion timed out.', 'TimeoutError')), 310_000);
  let response: Response;
  let file: Blob;
  try {
    try {
      response = await fetch(hostedConverter || localConverter, {
        method: 'POST',
        headers,
        body: JSON.stringify({ id }),
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });
    } catch {
      signal.throwIfAborted();
      if (controller.signal.reason instanceof DOMException && controller.signal.reason.name === 'TimeoutError') {
        throw new Error('Conversion timed out. Try again with a shorter video.');
      }
      throw new Error(hostedConverter
        ? 'The online MP3 converter could not be reached. Check your connection and try again.'
        : 'No online converter is configured. On the Windows computer with the QNLBC MP3 helper, start it and allow local network access for this site.');
    }
    if (!response.ok) throw new Error((await response.text()).slice(0, 250) || 'Could not convert this video.');
    if (response.headers.get('Content-Type') !== 'audio/mpeg') throw new Error('The converter did not return an MP3.');
    file = await response.blob();
  } finally {
    signal.removeEventListener('abort', cancel);
    window.clearTimeout(deadline);
  }
  if (!file.size) throw new Error('The MP3 was empty. Please try again.');
  signal.throwIfAborted();
  const filename = (title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 120) || 'QNLBC track') + '.mp3';
  return { href: URL.createObjectURL(file), filename };
}

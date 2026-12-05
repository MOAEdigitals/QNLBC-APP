const converter = 'http://127.0.0.1:17833/mp3';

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

export async function downloadYoutubeMp3(id: string, title: string) {
  let response: Response;
  try {
    response = await fetch(converter, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
      credentials: 'omit',
      signal: AbortSignal.timeout(310_000),
    });
  } catch {
    throw new Error('Start the QNLBC MP3 helper on this laptop and allow local network access in the browser, then try again.');
  }
  if (!response.ok) throw new Error((await response.text()).slice(0, 250) || 'Could not convert this video.');
  if (response.headers.get('Content-Type') !== 'audio/mpeg') throw new Error('The helper did not return an MP3.');
  const file = await response.blob();
  if (!file.size) throw new Error('The MP3 was empty. Please try again.');
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = (title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().slice(0, 120) || 'QNLBC track') + '.mp3';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

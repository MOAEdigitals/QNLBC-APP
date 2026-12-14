import type { SongAttachment } from '../types';

const cleanPart = (value: string) => value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();

/** Saved file name (Marius, Dec 14): "Song title - Minus One - Source", where Source is the track's own name (e.g. Ministers Hub). */
export function trackDownloadName(songTitle: string, attachment: Pick<SongAttachment, 'name' | 'category'>) {
  const title = cleanPart(songTitle || '');
  const kind = attachment.category === 'plus_one' ? 'Plus One' : 'Minus One';
  const source = cleanPart((attachment.name || '').replace(/\.(mp3|m4a|aac|wav|ogg|flac|opus)$/i, ''));
  const sameAsTitle = !source || source.toLowerCase() === title.toLowerCase()
    || /^(minus|plus)[ -]?one$/i.test(source);
  return [title, kind, sameAsTitle ? '' : source].filter(Boolean).join(' - ').slice(0, 150) || 'QNLBC track';
}

import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { copyWithFeedback } from '../../services/clipboard';
import { shareSetlistPhoto } from '../../services/setlistShare';

export async function shareVerseText(title: string, text: string) {
  if (Capacitor.isNativePlatform()) {
    await Share.share({ title, text });
  } else if (navigator.share) {
    await navigator.share({ title, text });
  } else {
    await copyWithFeedback(text, 'Verse copied. You can paste it into another app.');
  }
}

export async function makeVerseCard(title: string, verse: string): Promise<File> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('An image could not be prepared.');
  const width = 1080;
  const margin = 86;
  const font = '46px Georgia, serif';
  ctx.font = font;
  const lines: string[] = [];
  let line = '';
  for (const word of verse.split(/\s+/u)) {
    const candidate = line ? line + ' ' + word : word;
    if (line && ctx.measureText(candidate).width > width - 2 * margin) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  canvas.width = width;
  canvas.height = Math.max(600, 255 + lines.length * 68);
  ctx.fillStyle = '#12213b';
  ctx.fillRect(0, 0, width, canvas.height);
  ctx.fillStyle = '#f8fafc';
  ctx.font = font;
  lines.forEach((text, index) => ctx.fillText(text, margin, 105 + index * 68, width - 2 * margin));
  ctx.fillStyle = '#b9d2ff';
  ctx.font = 'bold 32px system-ui';
  ctx.fillText(title, margin, canvas.height - 95, width - 2 * margin);
  return new Promise((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(new File([blob], 'qnlbc-verse.png', { type: 'image/png' })) : reject(new Error('An image could not be prepared.'))
  ));
}

export async function shareVerseImage(title: string, image: File) {
  if (await shareSetlistPhoto(title, image) !== 'unsupported') return;
  const url = URL.createObjectURL(image);
  const link = document.createElement('a');
  link.href = url;
  link.download = image.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

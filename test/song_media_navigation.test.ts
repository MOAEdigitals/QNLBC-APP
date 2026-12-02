import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduledSongMedia } from '../src/utils/songMediaNavigation.ts';
import { directMediaKind, getYouTubeEmbedUrl, localRecordingId } from '../src/utils/mediaUtils.ts';
import { getAudioFromStorage } from '../src/utils/audioStorage.ts';
import type { Song } from '../src/types.ts';

const song = { id: 'song-one', title: 'Who Am I', lyrics: 'Lyrics remain in the library', attachments: [{ id: 'existing', name: 'Library recording', type: 'audio', urlOrData: 'https://example.com/library.mp3' }] } as Song;

test('schedule playback uses the scheduled link instead of a different library recording, without saving a song', () => {
  const original = JSON.stringify(song);
  const url = 'https://youtu.be/12345678901?si=from-schedule';
  const media = scheduledSongMedia(song, url);
  assert.equal(media.url, url);
  assert.equal(media.type, 'link');
  assert.match(getYouTubeEmbedUrl(media.url) || '', /12345678901\?autoplay=1/);
  assert.equal(JSON.stringify(song), original);
});

test('matching attachments keep their identity and direct media links work with query strings', () => {
  const media = scheduledSongMedia(song, ' https://example.com/library.mp3 ');
  assert.equal(media.id, 'existing');
  assert.equal(media.name, 'Library recording');
  assert.equal(media.type, 'audio');
  for (const extension of ['mp3', 'm4a', 'ogg']) assert.equal(scheduledSongMedia(song, `https://example.com/track.${extension}?download=1`).type, 'audio');
  assert.equal(scheduledSongMedia(song, 'https://example.com/video.mp4?token=test').type, 'video');
});

test('pasted direct tracks select a player without classifying ordinary webpages as recordings', () => {
  assert.equal(directMediaKind('https://example.com/track.MP3?download=1#listen'), 'audio');
  assert.equal(directMediaKind('https://example.com/clip.mp4?download=1'), 'video');
  assert.equal(directMediaKind('https://example.com/watch?audio=track.mp3'), undefined);
  assert.equal(localRecordingId('indexeddb:https://example.com/track.mp3'), undefined);
});

test('a Songs attachment saved by the old editor can play from the original device', async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const id = localRecordingId('indexeddb:legacy-song-local-copy')!;
  const copy = 'data:audio/mpeg;base64,YXVkaW8=';
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { getItem: (key: string) => key === `audio_${id}` ? copy : null } },
  });
  try {
    assert.equal(await getAudioFromStorage(id), copy);
    assert.equal(await getAudioFromStorage('missing-song-local-copy'), null);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

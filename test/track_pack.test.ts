import assert from 'node:assert/strict';
import test from 'node:test';
import { isSameTrackLink } from '../src/utils/mediaUtils.ts';
import { missingTracks, readTrackPack, titleKey, withoutReplaced, type PackTrack } from '../src/utils/trackPack.ts';

const hashOf = (url?: string) => url?.split('/').pop();
const track = (category: PackTrack['category'], file: string = category, songId = 'a'): PackTrack =>
  ({ file: `${file}.mp3`, songId, title: 'Song A', category, name: 'Song A', seconds: 200, sha256: Buffer.from(file).toString('hex').padEnd(64, '0') });

function storedZip(files: [string, string][], method = 0) {
  return new Blob(files.flatMap(([name, body]) => {
    const title = new TextEncoder().encode(name), data = new TextEncoder().encode(body);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(8, method, true);
    head.setUint32(18, data.length, true); head.setUint32(22, data.length, true); head.setUint16(26, title.length, true);
    return [head.buffer, title, data];
  }));
}

test('a pack groups recordings by song and keeps their bytes', async () => {
  const tracks = [track('minus_one'), track('plus_one'), { ...track('plus_one', 'new', ''), title: 'New Song' }];
  const { songs, files } = await readTrackPack(storedZip([
    ['tracks.json', JSON.stringify({ format: 'qnlbc-track-pack-1', tracks })],
    ['minus_one.mp3', 'quiet'], ['plus_one.mp3', 'voices'], ['new.mp3', 'other'],
  ]));
  assert.deepEqual(songs.map(song => [song.title, song.tracks.length]), [['Song A', 2], ['New Song', 1]]);
  assert.equal(await files.get('plus_one.mp3')!.text(), 'voices');
});

test('a repacked, cut off or unrelated ZIP is refused', async () => {
  await assert.rejects(readTrackPack(storedZip([['tracks.json', '{}']], 8)), /original file/);
  const whole = storedZip([['tracks.json', '{"a":1}']]);
  await assert.rejects(readTrackPack(whole.slice(0, whole.size - 2)), /Download it again/);
  await assert.rejects(readTrackPack(storedZip([['other.txt', 'x']])), /not a QNLBC track pack/);
});

test('only the missing kind of track is added, once', () => {
  const have = [{ id: '1', name: 'x', category: 'minus_one' as const, type: 'audio' as const }];
  assert.deepEqual(missingTracks(have, [track('minus_one'), track('plus_one'), track('plus_one', 'again')], hashOf).map(item => item.file), ['plus_one.mp3']);
  assert.equal(missingTracks([], [track('minus_one'), track('plus_one')], hashOf).length, 2);
  // A YouTube link is not an uploaded track.
  assert.equal(missingTracks([{ ...have[0], type: 'link' }], [track('minus_one')], hashOf).length, 1);
});

test('another version is added beside the first one, but never twice', () => {
  const have = [{ id: '1', name: 'x', category: 'minus_one' as const, type: 'audio' as const, urlOrData: 'https://cdn.test/old' }];
  const lower = { ...track('minus_one', 'lower'), extra: true };
  assert.deepEqual(missingTracks(have, [lower, { ...lower, file: 'copy.mp3' }], hashOf), [lower]);
  assert.deepEqual(missingTracks([{ ...have[0], urlOrData: `https://cdn.test/${lower.sha256}` }], [lower], hashOf), []);
});

test('a faulty recording gives way to its replacement only', () => {
  const have = ['silent', 'other'].map(name => ({ id: name, name, category: 'minus_one' as const, type: 'audio' as const, urlOrData: `https://cdn.test/${name}` }));
  const good = { ...track('minus_one', 'good'), replaces: 'silent' };
  assert.deepEqual(missingTracks(have, [good], hashOf), [good]);
  assert.deepEqual(withoutReplaced(have, [good], hashOf).map(item => item.id), ['other']);
  assert.deepEqual(missingTracks([have[1]], [good], hashOf), []);
});

test('titles match without case or punctuation', () => {
  assert.equal(titleKey("It's Not In Vain!"), titleKey('ITS NOT IN VAIN'));
});

test('the same YouTube video counts as one track even with different share codes', () => {
  const first = 'https://youtu.be/abcdefghijk?si=one', second = 'https://youtu.be/abcdefghijk?si=two';
  assert.equal(isSameTrackLink(first, second), true);
  assert.equal(isSameTrackLink(first, 'https://www.youtube.com/watch?v=abcdefghijk'), true);
  assert.equal(isSameTrackLink(first, 'https://youtu.be/zzzzzzzzzzz'), false);
  assert.equal(isSameTrackLink('https://cdn.test/a.mp3', 'https://cdn.test/a.mp3 '), true);
  assert.equal(isSameTrackLink('', undefined), false);
});

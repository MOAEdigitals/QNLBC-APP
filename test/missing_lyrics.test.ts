import test from 'node:test';
import assert from 'node:assert/strict';
import { isMissingLyrics } from '../src/utils/missingLyrics.ts';
import type { Song } from '../src/types.ts';

test('a song counts as missing lyrics until real text is saved', () => {
  assert.equal(isMissingLyrics({ lyrics: '' }), true);
  assert.equal(isMissingLyrics({ lyrics: ' \r\n\n ' }), true);
  assert.equal(isMissingLyrics({} as Song), true);
  assert.equal(isMissingLyrics({ lyrics: 'VERSE 1\nAmen' }), false);
});

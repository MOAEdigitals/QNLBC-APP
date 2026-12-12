import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createTripleTapDetector } from '../src/utils/tripleTap.ts';

test('three quick taps on the same bottom tab reload the app', () => {
  const fired: string[] = [];
  const tap = createTripleTapDetector(key => fired.push(key), 700);
  assert.equal(tap('songs', 0), false);
  assert.equal(tap('songs', 200), false);
  assert.equal(tap('songs', 400), true);
  assert.deepEqual(fired, ['songs']);
  // Slow taps or switching tabs do not count.
  tap('home', 1000); tap('home', 1800); assert.equal(tap('home', 2600), false);
  tap('home', 3000); tap('songs', 3100); assert.equal(tap('home', 3200), false);
  assert.deepEqual(fired, ['songs']);
  const nav = readFileSync('src/components/BottomNav.tsx', 'utf8');
  assert.match(nav, /createTripleTapDetector\(\(\) => window\.location\.reload\(\)\)/);
});

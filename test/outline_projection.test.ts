import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<html><body></body></html>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, Node: dom.window.Node });
const { outlineSlides, isDarkColor } = await import('../src/features/sermons/formatting.ts');

test('projection splits an outline at headings and blank lines, and cuts long slides', () => {
  const slides = outlineSlides('<h2>I. Love</h2><p>John 3:16</p><p><br></p><p>Loose point</p><h2>II. Faith</h2><p>Romans 10:9</p><hr><p>Close</p>');
  assert.deepEqual(slides, ['<h2>I. Love</h2><p>John 3:16</p>', '<p>Loose point</p>', '<h2>II. Faith</h2><p>Romans 10:9</p>', '<p>Close</p>']);
  const long = outlineSlides(Array.from({ length: 8 }, (_, i) => `<p>${i}</p>`).join(''));
  assert.equal(long.length, 2);
  assert.equal(outlineSlides('').length, 0);
});

test('projection drops pasted sizes, fonts, backgrounds and dark text colors but keeps readable colors', () => {
  const [slide] = outlineSlides('<p style="color: rgb(0, 0, 0); font-size: 11pt; background-color: yellow">Dark</p><p style="color: #1d63ed">Blue</p>');
  assert.doesNotMatch(slide, /font-size|background|rgb\(0, 0, 0\)/);
  assert.match(slide, /color: (#1d63ed|rgb\(29, 99, 237\))/);
  assert.equal(isDarkColor('#000'), true);
  assert.equal(isDarkColor('rgb(30, 30, 30)'), true);
  assert.equal(isDarkColor('#ffd400'), false);
  assert.equal(isDarkColor('var(--x)'), false);
});

test('the outline reader has a Project button that opens the full-screen projection with Back and keys', () => {
  const reader = readFileSync('src/features/sermons/SermonOutlines.tsx', 'utf8');
  assert.match(reader, /aria-label="Project outline"/);
  assert.match(reader, /\{projecting && <Suspense fallback=\{null\}><OutlineProjection /);
  const projection = readFileSync('src/features/sermons/OutlineProjection.tsx', 'utf8');
  assert.match(projection, /useBackLayer\(true, onClose\)/);
  assert.match(projection, /role="dialog" aria-modal="true"/);
  assert.match(projection, /'ArrowRight'/);
  assert.match(projection, /event\.key === 'Escape'/);
});

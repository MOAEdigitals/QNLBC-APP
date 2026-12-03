import test from 'node:test';
import assert from 'node:assert/strict';
import { observeLyricsScroll } from '../src/utils/lyricsScrollSnap.ts';

const pause = () => new Promise(resolve => setTimeout(resolve, 190));

for (const [name, start, stops, expected] of [
  ['slow approach from above', 277, [282, 288], 300],
  ['slow approach from below', 325, [319, 312], 300],
  ['middle of a verse', 180, [186, 192], undefined],
  ['scroll away from an aligned heading', 300, [305, 309], undefined],
  ['tiny scroll near a heading', 289, [292], undefined],
  ['fast flick with a slow momentum tail', 120, [260, 283, 289], undefined],
] as const) {
  test(name, async () => {
    const viewport = Object.assign(new EventTarget(), {
      scrollTop: start as number,
      getBoundingClientRect: () => ({ top: 50 }),
    });
    const section = { getBoundingClientRect: () => ({ top: 350 - viewport.scrollTop }) };
    let result: number | undefined;
    const gesture = observeLyricsScroll(viewport as unknown as HTMLElement,
      () => [section as HTMLElement], top => { result = top; });
    viewport.dispatchEvent(Object.assign(new Event('touchstart'), { touches: [{}] }));
    for (const top of stops) {
      viewport.scrollTop = top;
      viewport.dispatchEvent(new Event('scroll'));
    }
    await pause();
    assert.equal(result, undefined, 'holding a finger keeps the lyrics in place');
    viewport.dispatchEvent(new Event('touchend'));
    await pause();
    assert.equal(result, expected);
    gesture.dispose();
  });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { observeLyricsScroll } from '../src/utils/lyricsScrollSnap.ts';

const pause = () => new Promise(resolve => setTimeout(resolve, 190));

for (const [name, start, stops, expected] of [
  ['slow approach from above', 277, [282, 288], 300],
  ['slow approach from below', 325, [319, 312], 300],
  ['last line remains above the gap', 205, [213, 220], 300],
  ['more than one line remains above the gap', 199, [205, 212], undefined],
  ['crossed heading by one line', 297, [305, 315, 325, 335, 345, 354], 300],
  ['past heading and first lyric line', 370, [379, 388, 394], 300],
  ['beyond first lyric line', 380, [388, 396], undefined],
  ['return toward last line of preceding verse', 238, [230, 220], 300],
  ['middle of a verse', 180, [186, 192], undefined],
  ['scroll away from an aligned heading', 300, [305, 309], undefined],
  ['tiny scroll near a heading', 289, [292], undefined],
  ['fast flick with a slow momentum tail', 120, [260, 283, 289], undefined],
] as const) {
  test(name, async () => {
    const viewport = Object.assign(new EventTarget(), {
      ownerDocument: { defaultView: { getComputedStyle: () => ({ lineHeight: '54px' }) } },
      scrollTop: start as number,
      getBoundingClientRect: () => ({ top: 50 }),
    });

    const section = (position: number, bottom: number) => ({
      getBoundingClientRect: () => ({ top: position + 50 - viewport.scrollTop }),
      querySelector: () => ({ getBoundingClientRect: () => ({ top: position + 40 + 50 - viewport.scrollTop, bottom: bottom + 50 - viewport.scrollTop }) }),
    });
    let result: number | undefined;
    const gesture = observeLyricsScroll(viewport as unknown as HTMLElement,
      () => [section(0, 268), section(300, 700)] as unknown as HTMLElement[], top => { result = top; });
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

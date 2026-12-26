import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { englishSongVerse, splitSongAbout } from '../src/utils/songAbout.ts';

const kjv = JSON.parse(readFileSync(new URL('../public/bible/kjv.json', import.meta.url), 'utf8'));

test('the Tagalog verse is separated from the explanation and background, and looked up in the KJV', () => {
  const about = splitSongAbout('Hindi nagbabago ang Diyos: tapat Siya.\n\nPanaghoy 3:22-23: "...dakila ang inyong pagtatapat."\n\nBackground: Isinulat ni Thomas Chisholm.');
  assert.equal(about.before, 'Hindi nagbabago ang Diyos: tapat Siya.');
  assert.equal(about.verse?.reference, 'Panaghoy 3:22-23');
  assert.equal(about.verse?.text, '"...dakila ang inyong pagtatapat."');
  assert.equal(about.after, 'Background: Isinulat ni Thomas Chisholm.');
  const english = englishSongVerse(kjv, about.verse!);
  assert.equal(english?.reference, 'Lamentations 3:22-23');
  assert.match(english!.text, /^"It is of the LORD'S mercies[\s\S]*great is thy faithfulness\."$/);
});

test('a text without a Bible verse, or with an unknown one, stays whole', () => {
  for (const text of ['Biyaya lang.', 'Pag-asa 3:4: "hindi ito aklat"', 'Grace.\n\nEphesians 2:8: "For by grace are ye saved"', 'Magkita tayo ng 9:30: sa simbahan']) {
    assert.deepEqual(splitSongAbout(text), { before: text, verse: null, after: '' });
  }
});

test('a passage the English Bible does not fully have gives no English verse', () => {
  assert.equal(englishSongVerse(kjv, splitSongAbout('Juan 3:16-99: "sa Dios"').verse!), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { englishSongVerse, preparedEnglishVerse, splitSongAbout } from '../src/utils/songAbout.ts';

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

test('a prepared English quote is used only while the text still quotes that passage', () => {
  const { verse } = splitSongAbout('Bago na tayo.\n\n2 Corinthians 5:17: "...siya\'y bagong nilalang..."');
  const text = '"...he is a new creature..."';
  assert.deepEqual(preparedEnglishVerse(verse!, { reference: '2 Corinthians 5:17', text }), { reference: '2 Corinthians 5:17', text });
  assert.equal(preparedEnglishVerse(verse!, { reference: 'John 3:16', text }), null);
  assert.equal(preparedEnglishVerse(verse!, { reference: '2 Corinthians 5:17', text: ' ' }), null);
  assert.equal(preparedEnglishVerse(verse!), null);
});

test("a verse keeps the publisher's credit after its quote, and still switches to English", () => {
  const { verse, after } = splitSongAbout('Biyaya.\n\nRomans 5:20: "...ay lalong dumarami ang biyaya..." (AB)\n\nSapat ang biyaya.');
  assert.equal(verse?.text, '"...ay lalong dumarami ang biyaya..." (AB)');
  assert.equal(after, 'Sapat ang biyaya.');
  const text = '"...grace did much more abound."';
  assert.deepEqual(preparedEnglishVerse(verse!, { reference: 'Romans 5:20', text }), { reference: 'Romans 5:20', text });
});

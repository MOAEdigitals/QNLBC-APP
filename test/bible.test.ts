import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { parseBibleXml } from '../scripts/import-bible.mjs';
import * as model from '../src/features/bible/model.ts';
import { dailyBibleVerses, selectDailyVerse } from '../src/features/bible/daily.ts';
import { readingPlans, upgradePlanProgress } from '../src/features/bible/readingPlanCatalog.ts';
const { adjacentChapter, bibleVersions, parseReference, referenceKey, searchBible } = model;

const readBible = (id: string): model.BibleText => JSON.parse(readFileSync(new URL(`../public/bible/${id}.json`, import.meta.url), 'utf8'));

test('bundled study assets connect known verses to the right commentary, references and original words', () => {
  const read = (id: string) => JSON.parse(readFileSync(new URL(`../public/bible/study/${id}.json`, import.meta.url), 'utf8'));
  const genesis = read('GEN');
  const [references, note, words] = genesis.verses['1.1'];
  assert.ok(references.includes('JHN.1.1'));
  assert.deepEqual(parseReference('JHN.1.1'), { book: 'JHN', chapter: 1, verse: 1 });
  assert.match(genesis.notes[note], /God creates heaven and earth/i);
  assert.ok(words.some((word: unknown) => Array.isArray(word) && word[0] === 'God' && word.includes('H430')));
  assert.match(read('hebrew').H430[1], /supreme\s+God/);
  assert.ok(read('JHN').verses['3.16'][2].some((word: unknown) => Array.isArray(word) && word[0] === 'God' && word.includes('G2316')));
  assert.match(read('greek').G2316[0], /theos/);
});

test('Zefania importer normalizes references and keeps inline words and punctuation', async () => {
  const xml = '<XMLBIBLE><BIBLEBOOK bnumber="43"><CHAPTER cnumber="3"><VERS vnumber="16">A &amp; <STYLE>word</STYLE>.<NOTE>Omit this.</NOTE></VERS></CHAPTER></BIBLEBOOK></XMLBIBLE>';
  assert.deepEqual(await parseBibleXml([xml.slice(0, 16), xml.slice(16)], { id: 'test', format: 'zefania' }),
    { version: 'test', books: { JHN: { 3: [[16, 'A & word.']] } } });
  await assert.rejects(parseBibleXml(['<!DOCTYPE XMLBIBLE><XMLBIBLE/>'], { id: 'test', format: 'zefania' }), /must not contain a DTD/);
});

test('USFX keeps verse numbering when a verse only exists in a footnote', async () => {
  const xml = '<usfx><book id="LUK"><c id="17"/><p><v id="35"/>Verse <w>text</w>.<ve/><v id="36"/><f>Footnote only.</f><ve/><v id="37"/>Next verse.<ve/></p></book></usfx>';
  const result = await parseBibleXml([xml], { id: 'web', format: 'usfx' });
  assert.deepEqual(result.books.LUK[17], [[35, 'Verse text.'], [37, 'Next verse.']]);
});

test('Tagalog and English references share verse coordinates and search the bundled text', () => {
  assert.deepEqual(parseReference('Juan 3:16'), { book: 'JHN', chapter: 3, verse: 16 });
  assert.deepEqual(parseReference('John3:16'), parseReference('Juan 3:16'));
  assert.deepEqual(parseReference('1 Mga Taga Corinto 13:4'), parseReference('1 Cor 13:4'));
  assert.equal(parseReference('John 0:1'), null);
  const kjv = readBible('kjv');
  assert.equal(Object.keys(kjv.books).length, 66);
  assert.deepEqual(adjacentChapter(kjv, { book: 'GEN', chapter: 50, verse: 1 }, 1), { book: 'EXO', chapter: 1, verse: 1 });
  assert.equal(referenceKey(searchBible(kjv, 'God so loved the world', 1)[0].ref), 'JHN.3.16');
  for (const version of bibleVersions) assert.equal(readBible(version.id).version, version.id);
});

test('the daily calendar contains 365 distinct verses in both required translations', () => {
  assert.equal(new Set(dailyBibleVerses.map(referenceKey)).size, 365);
  for (const translation of ['kjv', 'adb1905']) {
    const { books } = readBible(translation);
    for (const ref of dailyBibleVerses) assert.ok(books[ref.book][ref.chapter].some(([verse]) => verse === ref.verse));
  }
  assert.deepEqual(selectDailyVerse('2026-01-01'), dailyBibleVerses[0]);
  assert.deepEqual(selectDailyVerse('2026-12-31'), dailyBibleVerses[364]);
  assert.deepEqual(selectDailyVerse('2028-02-29'), selectDailyVerse('2028-02-28'));
  assert.deepEqual(selectDailyVerse('2028-03-01'), selectDailyVerse('2026-03-01'));
  assert.throws(() => selectDailyVerse('2026-02-31'), /Invalid calendar date/);
});

test('every reading plan has titles and valid passage boundaries in the bundled translations', () => {
  assert.equal(new Set(readingPlans.map(plan => plan.id)).size, readingPlans.length);
  assert.equal(readingPlans.length, 23);
  const texts = bibleVersions.map(version => readBible(version.id));
  for (const plan of readingPlans) {
    for (const { title, passages } of plan.days) {
      assert.ok(title.trim());
      assert.ok(passages.length);
      for (const { book, startChapter, endChapter, startVerse = 1, endVerse = 1 } of passages) {
        assert.ok(endChapter >= startChapter);
        for (const text of texts) {
          for (const [chapter, verse] of [[startChapter, startVerse], [endChapter, endVerse]]) {
            const verses = model.chapterVerses(text, { book, chapter, verse });
            assert.ok(verses.some(([number]) => number === verse), `${text.version} ${title}: ${book} ${chapter}:${verse}`);
          }
        }
      }
    }
  }
  const sayings = readingPlans.find(plan => plan.id === 'seven-words')!;
  assert.deepEqual(sayings.days.map(({ passages: [{ book, startChapter, startVerse }] }) => `${book}.${startChapter}.${startVerse}`),
    ['LUK.23.34', 'LUK.23.43', 'JHN.19.26', 'MAT.27.46', 'JHN.19.28', 'JHN.19.30', 'LUK.23.46']);
  assert.deepEqual(upgradePlanProgress({ john: [2], miracles: [0, 2, 5] })['miracles-of-jesus'], [0, 24]);
  assert.deepEqual(upgradePlanProgress({ miracles: [0], 'miracles-of-jesus': [] })['miracles-of-jesus'], []);
});

test('saved verses take priority and rotate deterministically by local calendar date', () => {
  const john = parseReference('Juan 3:16')!;
  const psalm = parseReference('Psalm 23:1')!;
  assert.deepEqual(selectDailyVerse('1970-01-01', [psalm, john]), john);
  assert.deepEqual(selectDailyVerse('1970-01-02', [john, psalm]), psalm);
  assert.deepEqual(selectDailyVerse('1969-12-31', [john, psalm]), psalm);
});

test('the reader opens the exact notification verse, retains it on language switch, and inserts the selected translation', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
  const keys = ['window', 'document', 'navigator', 'IS_REACT_ACT_ENVIRONMENT'];
  const previous = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  keys.forEach(key => Object.defineProperty(globalThis, key, { configurable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : (dom.window as any)[key] }));
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  const books = Object.fromEntries(bibleVersions.map(version => [version.id, readBible(version.id)]));
  const mocks: Record<string, unknown> = {
    react: React,
    'lucide-react': new Proxy({}, { get: () => () => null }),
    './model': model,
    './data': { loadBible: async ({ id }: { id: string }) => books[id] },
    './notifications': {},
    './share': {},
    './BibleReminders': () => null,
    './ReadingPlans': () => null,
    './BibleBookPicker': () => null,
    '../../components/BottomSheet': { BottomSheet: ({ open, title, children, onClose }: any) => open ? React.createElement('section', {}, React.createElement('button', { onClick: onClose }, `Close ${title}`), children) : null },
    './VerseStudy': {},
    '../../services/clipboard': {},
  };
  const exports: any = {};
  const planExports: any = {};
  const planSource = readFileSync('src/features/bible/ReadingPlans.tsx', 'utf8');
  const compilerOptions = { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true };
  runInNewContext(ts.transpileModule(planSource, { compilerOptions }).outputText, {
    exports: planExports, require: (name: string) => name === './readingPlanCatalog' ? { readingPlans, upgradePlanProgress } : mocks[name], localStorage: dom.window.localStorage,
  });
  mocks['./ReadingPlans'] = planExports;
  const buffer = readFileSync('src/features/bible/BibleReader.tsx', 'utf8');
  runInNewContext(ts.transpileModule(buffer, { compilerOptions }).outputText, {
    exports, require: (name: string) => mocks[name], window: dom.window, document, navigator, localStorage: dom.window.localStorage,
    requestAnimationFrame: (callback: () => void) => { callback(); return 1; }, cancelAnimationFrame() {},
  });
  let inserted = '';
  const click = async (name: string) => {
    const button = [...document.querySelectorAll('button')].find(item => item.textContent === name || item.getAttribute('aria-label') === name);
    assert.ok(button, `Expected ${name} button`);
    await act(async () => button.click());
  };
  const activeVerse = () => document.querySelector('[data-current-verse]')?.id;
  try {
    await act(async () => root.render(React.createElement(exports.default, {
      userId: 'fixture', openRequest: { notificationId: 'one', ref: parseReference('Juan 3:16'), language: 'en' },
      onInsertVerse: (text: string) => { inserted = text; },
    })));
    assert.equal(activeVerse(), 'bible-verse-JHN.3.16');
    assert.match(document.getElementById('bible-verse-JHN.3.16')!.textContent!, /God so loved the world/i);
    assert.equal([...document.querySelectorAll('button')].some(button => button.textContent === 'Reading Plans'), false);
    await click('Bible tools');
    await click('Read in Tagalog');
    assert.equal(activeVerse(), 'bible-verse-JHN.3.16');
    const verse = document.getElementById('bible-verse-JHN.3.16')!;
    assert.match(verse.textContent!, /Dios/i);
    await click('Parallel');
    await click('Close Bible tools');
    assert.match(verse.textContent!, /God so loved the world/i);
    assert.doesNotMatch(verse.textContent!, /\b(?:ADB|KJV)\b/);
    const comparison = document.querySelector<HTMLSelectElement>('select[aria-label="Compare with"]')!;
    await act(async () => {
      comparison.value = 'asv';
      comparison.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    assert.match(verse.textContent!, /believeth on him/i);
    await act(async () => verse.querySelector('button')!.click());
    await click('Insert in outline');
    assert.match(inserted, /Juan 3:16 \(ADB\)/);
    await click('Bookmark');
    await click('Bible tools');
    await click('Reading Plans');
    const firstDay = () => document.querySelector<HTMLInputElement>('input[aria-label="Complete day 1: The Word Became Flesh"]')!;
    await act(async () => firstDay().click());
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem('qnlbc-bible-plans:fixture')!).john, [0]);
    await click('Genesis 22:15–18');
    assert.equal(activeVerse(), 'bible-verse-GEN.22.15');
    dom.window.localStorage.setItem('qnlbc-bible-study:another-account', JSON.stringify({ version: 'web', parallel: true, parallelVersion: 'web', position: parseReference('John 3:16') }));
    await act(async () => root.render(React.createElement(exports.default, { key: 'another-account', userId: 'another-account' })));
    assert.equal(document.querySelector<HTMLSelectElement>('select[aria-label="Translation"]')!.value, 'kjv');
    assert.equal(document.querySelector<HTMLSelectElement>('select[aria-label="Compare with"]')!.value, 'adb1905');
    assert.equal(activeVerse(), 'bible-verse-JHN.3.16');
    await click('Bible tools');
    await click('Reading Plans');
    assert.equal(firstDay().checked, false);
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem('qnlbc-bible-study:another-account')!).marks, {});
    assert.equal(JSON.parse(dom.window.localStorage.getItem('qnlbc-bible-study:fixture')!).marks['JHN.3.16'].bookmark, true);
  } finally {
    await act(() => root.unmount());
    dom.window.close();
    keys.forEach((key, index) => { if (previous[index]) Object.defineProperty(globalThis, key, previous[index]!); else delete (globalThis as any)[key]; });
  }
});

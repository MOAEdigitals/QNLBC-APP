import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import { parseBibleXml } from '../scripts/import-bible.mjs';
import * as model from '../src/features/bible/model.ts';
import { dailyBibleVerses, selectDailyVerse } from '../src/features/bible/daily.ts';
import { linkedPlanDays, passageLabel, readingPlanStorageKey, readingPlans, setPlanDay, upgradePlanProgress } from '../src/features/bible/readingPlanCatalog.ts';
import * as markSync from '../src/features/bible/markSync.ts';
import { searchTopics, topicOutline, topicPassageText, topicReference, type Topic } from '../src/features/bible/topics.ts';
const { adjacentChapter, bibleVersions, parseReference, referenceKey, searchBible } = model;

const readBible = (id: string): model.BibleText => JSON.parse(readFileSync(new URL(`../public/bible/${id}.json`, import.meta.url), 'utf8'));

test('bundled study assets connect known verses to the right commentary, references and original words', () => {
  const read = (id: string) => JSON.parse(readFileSync(new URL(`../public/bible/study/${id}.json`, import.meta.url), 'utf8'));
  const genesis = read('GEN');
  const [references, words] = genesis.verses['1.1'];
  assert.ok(references.includes('JHN.1.1'));
  assert.deepEqual(parseReference('JHN.1.1'), { book: 'JHN', chapter: 1, verse: 1 });
  assert.equal(genesis.notes, undefined); // Scofield removed (Marius, Dec 10); commentaries live per chapter.
  // Commentary Marius chose (Dec 10): Barnes (NT), one file per chapter. Adam Clarke removed.
  const commentary = (id: string, book: string, chapter: number) => JSON.parse(readFileSync(new URL(`../public/bible/commentary/${id}/${book}/${chapter}.json`, import.meta.url), 'utf8'));
  // Online-only commentaries Marius added back (Dec 10): Matthew Henry, Adam Clarke, JFB, Scofield, Robertson, Spurgeon.
  const list = JSON.parse(readFileSync(new URL('../src/features/bible/commentaries.json', import.meta.url), 'utf8'));
  assert.deepEqual(list.filter((item: { online: boolean }) => !item.online).map((item: { id: string }) => item.id), ['barnes', 'darby']);
  assert.match(commentary('clarke', 'GEN', 1)['1'], /^Preface to the Book of Genesis/);
  assert.match(commentary('mhc', 'JHN', 3)['0'], /Nicodemus/);
  assert.match(commentary('scofield', 'JHN', 3)['3'], /See Scofield "Matthew 6:33"/);
  assert.match(commentary('robertson', 'JHN', 3)['16'], /Little Gospel/);
  assert.match(commentary('spurgeon', 'PSA', 23)['0'], /^OVERVIEW[\s\S]*EXPOSITION/);
  assert.doesNotMatch(commentary('spurgeon', 'PSA', 23)['0'], /QUAINT SAYINGS|VILLAGE PREACHER/);
  assert.ok(commentary('jfb', 'GEN', 1));
  // Darby's Synopsis (NT, CCEL): one chapter-wide note per chapter; Matthew 1 opens with his introduction.
  assert.match(commentary('darby', 'MAT', 1)['0'], /^Introduction\nLet us now consider the Gospel by Matthew/);
  assert.match(commentary('darby', 'PHM', 1)['0'], /Epistle to Philemon/);
  assert.ok(!existsSync(new URL('../public/bible/commentary/darby/GEN', import.meta.url)));
  assert.match(commentary('barnes', 'JHN', 3)['16'], /^For God so loved/);
  // A range note is stored once and pointed to from the rest of its verses.
  assert.match(commentary('barnes', 'MAT', 1)['2'], /genealogy/);
  assert.equal(commentary('barnes', 'MAT', 1)['9'], '@2');
  assert.ok(!existsSync(new URL('../public/bible/commentary/barnes/GEN', import.meta.url)));
  for (const gone of ['notes-index.json', 'robertson', 'spurgeon']) assert.ok(!existsSync(new URL(`../public/bible/study/${gone}`, import.meta.url)), gone);
  assert.ok(words.some((word: unknown) => Array.isArray(word) && word[0] === 'God' && word.includes('H430')));
  assert.match(read('hebrew').H430[1], /supreme\s+God/);
  assert.ok(read('JHN').verses['3.16'][1].some((word: unknown) => Array.isArray(word) && word[0] === 'God' && word.includes('G2316')));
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
  // Forgiving forms: spaces, dots, case, abbreviations, Tagalog names and verse ranges.
  for (const typed of ['john 3 16', 'JOHN 3:16', 'jn 3 16', 'juan 3.16', 'Juan  3 : 16', 'john 3:16-18', 'joh 3 16']) assert.deepEqual(parseReference(typed), { book: 'JHN', chapter: 3, verse: 16 }, typed);
  assert.deepEqual(parseReference('1 john 4 8'), { book: '1JN', chapter: 4, verse: 8 });
  assert.deepEqual(parseReference('rom 8 28'), { book: 'ROM', chapter: 8, verse: 28 });
  assert.deepEqual(parseReference('psalm 23'), { book: 'PSA', chapter: 23, verse: 1 });
  assert.equal(parseReference('jo 3 16'), null);
  // Hard-to-spell books: typos and Tagalog short names still find the book.
  for (const [typed, book] of [['ecclesiates 3 1', 'ECC'], ['habakuk 2 4', 'HAB'], ['deutoronomy 6 4', 'DEU'], ['filipos 4 13', 'PHP'], ['habb 2 4', 'HAB'], ['zeph 3 17', 'ZEP'], ['revelations 21 4', 'REV'], ['mathew 5 3', 'MAT']] as const) assert.equal(parseReference(typed)?.book, book, typed);
  // While typing, books are suggested to tap instead of spelling them out.
  assert.deepEqual(model.suggestBooks('jo').map(hint => hint.book).slice(0, 3), ['JOS', 'JOB', 'JOL']);
  assert.deepEqual(model.suggestBooks('eclesi 3').map(({ book, chapter, label }) => [book, chapter, label])[0], ['ECC', 3, 'chapter']);
  assert.equal(model.suggestBooks('philipians 4:13')[0].book, 'PHP');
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
  assert.equal(readingPlans.length, 37);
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
    './data': { loadBible: async ({ id }: { id: string }) => books[id], loadHeadings: async () => ({}) },
    './notifications': {
      loadBibleMarks: async (userId: string) => userId === 'fixture' ? [{
        book: 'JHN', chapter: 3, verse: 17, bookmark: false, color: 'green', note: 'From my phone', tags: '', collections: [], updated_at: '2026-12-01T00:00:00Z',
      }] : [],
      syncBibleMark: async (userId: string, ref: model.VerseRef, mark: unknown) => { uploads.push({ userId, key: referenceKey(ref), mark }); },
    },
    './markSync': markSync,
    './share': {},
    './BibleReminders': () => null,
    './ReadingPlans': () => null,
    './BibleBookPicker': () => null,
    './CommentarySettings': () => null,
    '../../components/BottomSheet': { BottomSheet: ({ open, title, children, onClose }: any) => open ? React.createElement('section', {}, React.createElement('button', { onClick: onClose }, `Close ${title}`), children) : null },
    './VerseStudy': { VerseStudy: () => null, BibleTopics: () => null },
    '../../services/clipboard': {},
    '../../hooks/useBackLayer': { useBackLayer() {} },
    '../../components/HeaderSearch': { useHeaderSearch() {} },
    '../../utils/swipeNavigation': { swipeDirection: () => null },
  };
  const uploads: { userId: string; key: string; mark: any }[] = [];
  const exports: any = {};
  const planExports: any = {};
  const planSource = readFileSync('src/features/bible/ReadingPlans.tsx', 'utf8');
  const compilerOptions = { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true };
  runInNewContext(ts.transpileModule(planSource, { compilerOptions }).outputText, {
    exports: planExports, require: (name: string) => name === './readingPlanCatalog' ? { passageLabel, readingPlanStorageKey, readingPlans, setPlanDay, upgradePlanProgress } : mocks[name], localStorage: dom.window.localStorage, window: dom.window,
  });
  mocks['./ReadingPlans'] = planExports;
  const buffer = readFileSync('src/features/bible/BibleReader.tsx', 'utf8');
  runInNewContext(ts.transpileModule(buffer, { compilerOptions }).outputText, {
    exports, require: (name: string) => mocks[name], window: dom.window, document, navigator, localStorage: dom.window.localStorage,
    requestAnimationFrame: (callback: () => void) => { callback(); return 1; }, cancelAnimationFrame() {},
    setTimeout, clearTimeout, crypto,
  });
  const click = async (name: string) => {
    const button = [...document.querySelectorAll('button')].find(item => item.textContent === name || item.getAttribute('aria-label') === name);
    assert.ok(button, `Expected ${name} button`);
    await act(async () => button.click());
  };
  const activeVerse = () => document.querySelector('[data-current-verse]')?.id;
  try {
    await act(async () => root.render(React.createElement(exports.default, {
      userId: 'fixture', openRequest: { notificationId: 'one', ref: parseReference('Juan 3:16'), language: 'en' },
    })));
    assert.equal(activeVerse(), 'bible-verse-JHN.3.16');
    assert.match(document.getElementById('bible-verse-JHN.3.16')!.textContent!, /God so loved the world/i);
    // Scofield's note markers are gone with Scofield (Marius, Dec 10).
    assert.equal(document.querySelector('[aria-label="Has Scofield note"]'), null);
    assert.equal([...document.querySelectorAll('button')].some(button => button.textContent === 'Reading Plans'), false);
    await click('Reading settings');
    await click('Read in Tagalog');
    assert.equal(activeVerse(), 'bible-verse-JHN.3.16');
    assert.match(document.getElementById('bible-verse-JHN.3.16')!.textContent!, /Dios/i);
    await click('Parallel');
    await click('Close Reading settings');
    // Parallel shows one row per verse (both translations side by side).
    const verse = document.getElementById('bible-verse-JHN.3.16')!;
    assert.match(verse.textContent!, /God so loved the world/i);
    assert.doesNotMatch(verse.textContent!, /\b(?:ADB|KJV)\b/);
    const comparison = document.querySelector<HTMLSelectElement>('select[aria-label="Compare with"]')!;
    await act(async () => {
      comparison.value = 'asv';
      comparison.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    assert.match(verse.textContent!, /believeth on him/i);
    // A tap selects the verse (dotted underline) and opens the action bar; Study opens the verse sheet (Marius, Dec 11).
    await act(async () => verse.querySelector('button')!.click());
    assert.equal(verse.querySelector('button')!.getAttribute('aria-pressed'), 'true');
    assert.match(verse.querySelector('button')!.innerHTML, /decoration-dotted[^"]*decoration-current/);
    assert.ok(document.querySelector('[aria-label="Selected verses"]'));
    await click('More: Study this verse');
    // Study keeps the collapsed sheet's row (Marius, Dec 13): colours, Save, Copy and Share, then the study notes.
    const sheetTiles = [...document.querySelectorAll('button')].map(item => item.getAttribute('aria-label') ?? item.textContent);
    for (const kept of ['Save selected verses', 'Copy selected verses', 'Share selected verses']) assert.ok(sheetTiles.includes(kept), kept);
    assert.equal(sheetTiles.includes('Study tools'), false);
    for (const gone of ['Insert in outline', 'Note', 'Outline']) assert.equal(sheetTiles.includes(gone), false, gone);
    assert.equal(document.querySelector('textarea'), null);
    // Bookmark and highlight are one: a colour dot in the sheet saves the verse.
    await click('Highlight selected green');
    await act(() => new Promise(resolve => setTimeout(resolve, 900)));
    assert.deepEqual(uploads.map(({ userId, key, mark }) => [userId, key, mark?.color]), [['fixture', 'JHN.3.16', 'green']]);
    // The verse bar steps aside while Study is open (it would show through the sheet) and returns when Study closes.
    assert.equal(document.querySelector('[aria-label="Selected verses"]'), null);
    await act(async () => [...document.querySelectorAll('button')].find(item => item.textContent?.startsWith('Close '))!.click());
    await act(() => new Promise(resolve => setTimeout(resolve, 250)));
    await click('Clear selection');
    assert.equal(document.querySelector('[aria-label="Selected verses"]'), null);
    // Taps add verses; tapping a selected verse again removes it; the bar highlights them all at once.
    const verseButton = (n: number) => document.getElementById(`bible-verse-JHN.3.${n}`)!.querySelector('button')!;
    await act(async () => verseButton(14).click());
    await act(async () => verseButton(15).click());
    await act(async () => verseButton(18).click());
    await act(async () => verseButton(18).click());
    assert.equal(verseButton(14).getAttribute('aria-pressed'), 'true');
    assert.equal(verseButton(15).getAttribute('aria-pressed'), 'true');
    assert.equal(verseButton(18).getAttribute('aria-pressed'), 'false');
    assert.match(document.querySelector('[aria-label="Selected verses"]')!.textContent!, /3:14-15/);
    // "Swipe up for more" (or a tap on it) opens Study for the first selected verse.
    assert.ok(document.querySelector('[aria-label="More: Study this verse"]'));
    await click('Highlight selected pink');
    assert.match(document.getElementById('bible-verse-JHN.3.14')!.className, /pink/);
    assert.match(document.getElementById('bible-verse-JHN.3.15')!.className, /pink/);
    assert.equal(document.querySelector('[aria-label="Selected verses"]'), null);
    // Without Parallel, each verse is its own tappable line with its number in a left column, highlights as colour only.
    await click('Reading settings');
    await click('Parallel');
    await click('Close Reading settings');
    const flowing = document.getElementById('bible-verse-JHN.3.14')!;
    assert.equal(flowing.tagName, 'DIV');
    assert.equal(flowing.firstElementChild!.textContent, '14');
    assert.equal(flowing.getAttribute('role'), 'button');
    assert.match(flowing.className, /pink/);
    assert.doesNotMatch(flowing.className, /(?:^| )ring-/);
    await act(async () => flowing.click());
    assert.match(flowing.innerHTML, /decoration-current/);
    await act(async () => flowing.click());
    assert.equal(document.querySelector('[aria-label="Selected verses"]'), null);
    assert.match(document.getElementById('bible-verse-JHN.3.17')!.className, /bible-hl-green/);
    // Bible tools open from Profile tiles (modeRequest); the reader has no tool list of its own.
    let shownMode = '';
    await act(async () => root.render(React.createElement(exports.default, { userId: 'fixture', modeRequest: { mode: 'Reading Plans' }, onModeHandled() {}, onExitTool() {}, onModeChange: (mode: string) => { shownMode = mode; } })));
    // The top bar names the tool that was tapped ("< Reading Plans"), not "< Bible" (Marius, Dec 11).
    assert.equal(shownMode, 'Reading Plans');
    // Back is the app's top bar chevron, so a tool opened from Profile draws no back link of its own.
    assert.equal(document.querySelectorAll('button.ui-back').length, 0);
    // Plans page (Marius, Dec 11): "Today first" list or "Plan covers" grid; a plan opens to a grid of days.
    const openPlan = async (name: string) => {
      const button = [...document.querySelectorAll('button')].find(item => item.textContent!.includes(name));
      assert.ok(button, `Expected plan ${name}`);
      await act(async () => button.click());
    };
    const firstDay = () => document.querySelector<HTMLInputElement>('input[aria-label="Complete day 1: The Word Became Flesh"]')!;
    assert.equal(document.querySelector('button[aria-label="Today first"]')!.getAttribute('aria-pressed'), 'true');
    await click('Plan covers');
    assert.equal(dom.window.localStorage.getItem('qnlbc-bible-plan-layout:fixture'), 'grid');
    await openPlan('21 Days in John');
    await act(async () => firstDay().click());
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem('qnlbc-bible-plans:fixture')!).john, [0]);
    assert.match(document.querySelector('button[aria-label^="Day 1:"]')!.getAttribute('aria-label')!, /done$/);
    await click('Day 2: The Wedding at Cana');
    await click('Juan 2');
    assert.equal(activeVerse(), 'bible-verse-JHN.2.1');
    assert.equal(document.querySelectorAll('button.ui-back').length, 0);
    dom.window.localStorage.setItem('qnlbc-bible-study:another-account', JSON.stringify({ version: 'web', parallel: true, parallelVersion: 'web', position: parseReference('John 3:16') }));
    await act(async () => root.render(React.createElement(exports.default, { key: 'another-account', userId: 'another-account' })));
    assert.equal(document.querySelector<HTMLSelectElement>('select[aria-label="Translation"]')!.value, 'kjv');
    assert.equal(document.querySelector<HTMLSelectElement>('select[aria-label="Compare with"]')!.value, 'adb1905');
    // Reopening the Bible starts at the top of the saved chapter, not at the verse last read (Marius, Dec 13).
    assert.equal(activeVerse(), 'bible-verse-JHN.3.1');
    await act(async () => root.render(React.createElement(exports.default, { key: 'another-account', userId: 'another-account', modeRequest: { mode: 'Reading Plans' }, onModeHandled() {} })));
    assert.equal(document.querySelector('button[aria-label="Today first"]')!.getAttribute('aria-pressed'), 'true');
    await openPlan('21 Days in John');
    assert.equal(firstDay().checked, false);
    assert.deepEqual(JSON.parse(dom.window.localStorage.getItem('qnlbc-bible-study:another-account')!).marks, {});
    assert.equal(JSON.parse(dom.window.localStorage.getItem('qnlbc-bible-study:fixture')!).marks['JHN.3.16'].color, 'green');
    // The layout choice is kept per account, and a started plan becomes Today's reading on the list layout.
    const planRoot = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => planRoot.render(React.createElement(planExports.default, { userId: 'fixture', language: 'en', onOpen() {} })));
    assert.equal(document.querySelector('button[aria-label="Plan covers"]')!.getAttribute('aria-pressed'), 'true');
    await click('Today first');
    assert.match(document.body.textContent!, /Today · 21 Days in John · Day 2/);
    await act(async () => planRoot.unmount());
  } finally {
    await act(() => root.unmount());
    dom.window.close();
    keys.forEach((key, index) => { if (previous[index]) Object.defineProperty(globalThis, key, previous[index]!); else delete (globalThis as any)[key]; });
  }
});

test('marks merge with the server copy without losing unsynced or first-sync changes', () => {
  let ids = 0;
  const newId = () => `id-${++ids}`;
  const ref = (key: string) => { const [book, chapter, verse] = key.split('.'); return { book, chapter: Number(chapter), verse: Number(verse) }; };
  const remote = (key: string, note: string, updated: string): markSync.RemoteMark => ({ ...ref(key), bookmark: false, color: null, note, tags: '', collections: [], updated_at: updated });
  const local = {
    'JHN.3.16': { ref: ref('JHN.3.16'), note: 'newer here', updatedAt: Date.parse('2026-12-02T00:00:00Z') },
    'JHN.3.17': { ref: ref('JHN.3.17'), note: 'older here', updatedAt: Date.parse('2026-11-01T00:00:00Z') },
    'PSA.23.1': { ref: ref('PSA.23.1'), bookmark: true, updatedAt: 1 },
    'ROM.8.28': { ref: ref('ROM.8.28'), color: 'blue' as const, updatedAt: 1 },
  };
  const server = [remote('JHN.3.16', 'server', '2026-12-01T00:00:00Z'), remote('JHN.3.17', 'server wins', '2026-12-01T00:00:00Z'), remote('GEN.1.1', 'only on server', '2026-12-01T00:00:00Z')];
  const first = markSync.mergeRemoteMarks(local, {}, server, true, newId);
  assert.equal(first.marks['JHN.3.16'].note, 'newer here');
  assert.equal(first.marks['JHN.3.17'].note, 'server wins');
  assert.equal(first.marks['GEN.1.1'].note, 'only on server');
  assert.equal(first.marks['PSA.23.1'].bookmark, true);
  assert.deepEqual(Object.keys(first.dirty).sort(), ['JHN.3.16', 'PSA.23.1', 'ROM.8.28']);
  const later = markSync.mergeRemoteMarks(first.marks, { 'ROM.8.28': 'pending' }, server, false, newId);
  assert.equal(later.marks['PSA.23.1'], undefined, 'a mark removed on another device is removed here');
  assert.equal(later.marks['ROM.8.28'].color, 'blue', 'an unsynced change is kept');
  assert.deepEqual(later.dirty, { 'ROM.8.28': 'pending' });
  assert.equal(markSync.isEmptyMark({ ref: ref('GEN.1.1'), note: '  ', collections: [] }), true);
  assert.deepEqual(markSync.toRemoteMark({ ref: ref('GEN.1.1'), color: 'pink', updatedAt: 0 }), {
    book: 'GEN', chapter: 1, verse: 1, bookmark: false, color: 'pink', note: '', tags: '', collections: [], updated_at: '1970-01-01T00:00:00.000Z',
  });
});

test('Tagalog book names follow the reading plan catalog and older spellings still resolve', () => {
  const names = Object.fromEntries(model.bibleBooks.map(book => [book.id, book.tl]));
  assert.equal(names.EST, 'Ester');
  assert.equal(names.OBA, 'Abdias');
  assert.equal(names.REV, 'Pahayag');
  assert.equal(names['1TH'], '1 Mga Taga-Tesalonica');
  for (const [old, current] of [['Apocalipsis 21:4', 'Pahayag 21:4'], ['Obadias 1:4', 'Abdias 1:4'], ['Esther 4:14', 'Ester 4:14'], ['Mga Taga Roma 8:28', 'Mga Taga-Roma 8:28']]) {
    assert.ok(parseReference(old), old);
    assert.deepEqual(parseReference(old), parseReference(current));
  }
  assert.equal(model.referenceLabel(parseReference('Romans 8:28')!, 'tl'), 'Mga Taga-Roma 8:28');
});

test('the bundled topical index is searchable and every reference opens a bundled verse', () => {
  const { topics }: { topics: Topic[] } = JSON.parse(readFileSync(new URL('../public/bible/study/topics.json', import.meta.url), 'utf8'));
  assert.ok(topics.length > 5000);
  assert.equal(searchTopics(topics, 'faith')[0][0], 'Faith');
  assert.ok(searchTopics(topics, 'prayer').some(([title]) => title === 'Prayer'));
  assert.ok(searchTopics(topics, 'without ceasing').length > 0, 'sub-topic wording is searchable');
  assert.deepEqual(searchTopics(topics, '  '), []);
  const kjv = readBible('kjv');
  const titles = new Set(topics.map(([title]) => title));
  let references = 0;
  for (const [, sections] of topics) {
    for (const [, , refs] of sections) {
      for (const value of refs) {
        const link = topicReference(value);
        assert.ok(link, value);
        assert.ok(kjv.books[link.ref.book][link.ref.chapter].some(([verse]) => verse === link.ref.verse), value);
        references++;
      }
    }
  }
  assert.ok(references > 70000);
  assert.ok(titles.has('Grace Of God'));
  assert.deepEqual(topicReference('PSA.34.1-8'), { ref: { book: 'PSA', chapter: 34, verse: 1 }, label: 'Psalms 34:1–8' });
  assert.equal(topicReference('GEN.1.26-2.3', 'tl')!.label, 'Genesis 1:26–2:3');
  assert.equal(topicReference('PSA.23')!.label, 'Psalms 23');
});

test('the Bible screens keep members inside the app: no links to outside sites', () => {
  for (const file of ['BibleReader.tsx', 'VerseStudy.tsx', 'ReadingPlans.tsx', 'BibleBookPicker.tsx', 'BibleReminders.tsx']) {
    const source = readFileSync(new URL(`../src/features/bible/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /<a\b|href=|target="_blank"|window\.open|https?:\/\//, file);
  }
});

test('the same reading in two plans is checked in both (Marius, Dec 10)', () => {
  const day = (planId: string, title: string) => readingPlans.find(plan => plan.id === planId)!.days.findIndex(item => item.title === title);
  const light = day('psalms', 'The Lord Is My Light');
  const worship = day('psalms-worship-leaders', 'Psalm 27: The Lord Is My Light');
  assert.deepEqual(linkedPlanDays('psalms', light), [['psalms', light], ['psalms-worship-leaders', worship]]);
  const checked = setPlanDay({}, 'psalms', light, true);
  assert.ok(checked['psalms-worship-leaders'].includes(worship));
  assert.deepEqual(setPlanDay(checked, 'psalms-worship-leaders', worship, false), { psalms: [], 'psalms-worship-leaders': [] });
  // Progress saved before linking is shared when loaded.
  assert.ok(upgradePlanProgress({ psalms: [light] })['psalms-worship-leaders'].includes(worship));
});

test('Bible People reads every verse once, in story order, and names who is met each day (Marius, Dec 16)', () => {
  const plan = readingPlans.find(item => item.id === 'bible-people')!;
  const seen = new Set<string>();
  for (const { passages } of plan.days) for (const { book, startChapter, endChapter, startVerse, endVerse } of passages) {
    const key = `${book}.${startChapter}.${startVerse ?? ''}-${endChapter}.${endVerse ?? ''}`;
    assert.ok(!seen.has(key), `${key} read twice`);
    seen.add(key);
  }
  const titles = plan.days.map(item => item.title);
  for (const person of ['Adam and Eve', 'Hagar', 'Ruth', 'Daniel', 'Shadrach, Meshach and Abednego', 'Mary Magdalene', 'Paul'])
    assert.ok(titles.some(title => title.includes(person)), person);
  assert.ok(titles.findIndex(title => title.includes('Abraham')) < titles.findIndex(title => title.includes('Joseph')));
  assert.ok(titles.findIndex(title => title.includes('Daniel')) < titles.findIndex(title => title.includes('Jesus Christ')));
});

test('a topic opens as a short contents page with plain headings and every reference kept', () => {
  const { topics }: { topics: Topic[] } = JSON.parse(readFileSync(new URL('../public/bible/study/topics.json', import.meta.url), 'utf8'));
  const faith = topics.find(([title]) => title === 'Faith')!;
  const outline = topicOutline(faith);
  const labels = outline.groups.map(group => group.label);
  assert.ok(outline.groups.length <= 12, `Faith has ${outline.groups.length} sections`);
  assert.deepEqual(labels.slice(0, 3), ['What the Bible says', 'Commanded', 'Lived out']);
  assert.ok(labels.includes('Examples of Faith') && labels.includes('Trial of Faith'));
  // Printed sub-entries imported one level too high stay inside their examples group.
  assert.ok(!labels.includes('In the battle with the Canaanites'));
  assert.ok(outline.related.includes('Doubting'));
  for (const topic of topics) {
    const total = topic[1].reduce((sum, [, , references]) => sum + references.length, 0);
    assert.equal(topicOutline(topic).count, total, `${topic[0]} keeps every reference`);
  }
  const bible = { version: 'x', books: { HEB: { 11: [[1, 'Now faith is'], [2, 'For by it'], [3, 'Through faith']] } } } as never;
  assert.equal(topicPassageText(bible, 'HEB.11.1'), 'Now faith is');
  assert.equal(topicPassageText(bible, 'HEB.11.1-2'), 'Now faith is For by it');
  assert.equal(topicPassageText(bible, 'HEB.11'), 'Now faith is For by it Through faith');
  assert.equal(topicPassageText(undefined, 'HEB.11.1'), '');
});

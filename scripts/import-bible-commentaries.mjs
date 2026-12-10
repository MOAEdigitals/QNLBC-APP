import { readFile, readdir, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// Builds the Bible reader's commentaries (Marius, Dec 10 2026) as one small file per chapter:
//   public/bible/commentary/<id>/<BOOK>/<chapter>.json   { "<verse>": "note text" | "@<first verse of its range>", "0": "chapter introduction" }
// Both are bundled for offline use (web and APK); the reader loads only the chapter it needs.
// Input: CrossWire raw ZIPs (crosswire.org/ftpmirror/pub/sword/packages/rawzip/<Name>.zip), each extracted
// under the supplied directory as <dir>/<Name>/modules/...
const sources = [
  // id, CrossWire module, data folder, testaments. Barnes is bundled for offline use; the rest are online only
  // (Marius, Dec 10: "online lang, hindi offline"): the Android build leaves them out (see vite.config.ts).
  { id: 'barnes', module: 'Barnes', dir: 'zcom/barnes', testaments: ['nt'], minimum: 5000 }, // Albert Barnes, NT
  { id: 'mhc', module: 'MHC', dir: 'zcom4/mhc', testaments: ['ot', 'nt'], minimum: 5000 }, // Matthew Henry, Complete
  { id: 'scofield', module: 'Scofield', dir: 'zcom/scofield', testaments: ['ot', 'nt'], minimum: 1000 }, // 1917 notes
  { id: 'robertson', module: 'RWP', dir: 'zcom/rwp', testaments: ['nt'], minimum: 3000 }, // Word Pictures (free non-commercial)
  { id: 'spurgeon', module: 'TDavid', dir: 'zcom/tdavid', testaments: ['ot'], minimum: 140, only: ['PSA'], perChapter: true }, // Treasury of David
  { id: 'clarke', module: 'Clarke', dir: 'zcom/clarke', testaments: ['ot', 'nt'], minimum: 20000 }, // Adam Clarke
  { id: 'jfb', module: 'JFB', dir: 'zcom/jfb', testaments: ['ot', 'nt'], minimum: 5000 }, // Jamieson, Fausset & Brown
];
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-commentaries.mjs <directory holding the CrossWire modules> [id ...]');
const wanted = process.argv.slice(3);
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const canon = await readJson('../src/features/bible/books.json');
const { books: kjv } = await readJson('../public/bible/kjv.json');
const outDir = new URL('../public/bible/commentary/', import.meta.url);
const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' };
const plain = markup => markup.replace(/<\/?(?:p|div|row|lb|br|title|item|list|lg|l)\b[^>]*>/gi, '\n')
  .replace(/<[^>]*>|\0/g, '').replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, entity => entities[entity])
  .split('\n').map(line => line.replace(/\s+/g, ' ').trim().replace(/^(?:Verses?|Ver\.?) \d+(?:\s?[-–,]\s?\d+)*[.:]?\s+(?=\S)/, ''))
  // Drop the module's own "Verse 2" / "Matthew Verses 2-16" headings: the app already shows the reference.
  .filter(line => line && !/^(?:[1-3]?\s?[A-Z][a-z]+ )?Verses? \d+(?:\s?[-–]\s?\d+)?\.?$/.test(line) && !/^No specific \w+ text on this verse/i.test(line)).join('\n');

// SWORD zCom, KJV versification: 10-byte entries (block, offset, length) after module, testament,
// book and chapter introduction slots. A range note is stored once and linked from later verses; keep it once.
async function readModule(dir, testaments) {
  const result = {};
  for (const testament of testaments) {
    const bookList = testament === 'ot' ? canon.slice(0, 39) : canon.slice(39);
    const ext = (await readdir(dir)).find(name => name.startsWith(`${testament}.`))?.split('.')[1].slice(0, 1);
    const [blocks, verses, data] = await Promise.all(['s', 'v', 'z'].map(kind => readFile(join(dir, `${testament}.${ext}z${kind}`))));
    // zCom entries are 10 bytes (32-bit block, 32-bit offset, 16-bit length); zCom4 entries are 12 (32-bit length).
    const slots = 2 + bookList.reduce((sum, [book]) => sum + 1 + Object.values(kjv[book]).reduce((total, chapter) => total + 1 + chapter.length, 0), 0);
    const size = verses.length / slots;
    if (size !== 10 && size !== 12) throw new Error(`Unexpected versification in ${dir} ${testament}`);
    const expanded = new Map();
    const read = entry => {
      const length = size === 12 ? verses.readUInt32LE(entry + 8) : verses.readUInt16LE(entry + 8);
      if (!length) return null;
      const block = verses.readUInt32LE(entry) * 12;
      if (!expanded.has(block)) {
        const start = blocks.readUInt32LE(block);
        expanded.set(block, inflateSync(data.subarray(start, start + blocks.readUInt32LE(block + 4))));
      }
      const start = verses.readUInt32LE(entry + 4);
      return { key: `${block}:${start}`, text: plain(expanded.get(block).toString('utf8', start, start + length)) };
    };
    let index = 2;
    for (const [book] of bookList) {
      result[book] = {};
      index++;
      for (const [chapter, chapterVerses] of Object.entries(kjv[book])) {
        const intro = read(index++ * size);
        if (intro?.text) (result[book][chapter] ??= {})[0] = intro.text;
        let previous = { key: '', verse: 0 };
        for (const [verse] of chapterVerses) {
          const note = read(index++ * size);
          if (!note?.text) continue;
          const notes = (result[book][chapter] ??= {});
          // A note on a range ("Verses 2-16") is stored once; later verses point to it as "@2".
          if (note.key === previous.key) notes[verse] = `@${previous.verse}`;
          else { notes[verse] = note.text; previous = { key: note.key, verse }; }
        }
      }
    }
  }
  return result;
}

const counts = {};
for (const source of sources) {
  if (wanted.length && !wanted.includes(source.id)) continue;
  const books = await readModule(join(input, source.module, 'modules/comments', source.dir), source.testaments);
  for (const book of Object.keys(books)) if (source.only && !source.only.includes(book)) delete books[book];
  if (source.perChapter) {
    // Treasury of David has one entry per psalm, kept as a chapter-wide note ("0"). Keep Spurgeon's own Overview and
    // Exposition; the later sections ("Explanatory Notes and Quaint Sayings", "Hints to the Village Preacher") quote others.
    for (const chapters of Object.values(books)) for (const [chapter, verses] of Object.entries(chapters)) {
      const text = Object.values(verses).filter(note => !note.startsWith('@')).join('\n');
      chapters[chapter] = { 0: text.split(/\n(?:EXPLANATORY NOTES AND QUAINT SAYINGS|HINTS TO THE VILLAGE PREACHER)\b/)[0].replace(/^Psalm \d+ OVERVIEW/, 'OVERVIEW').trim() };
    }
  }
  if (source.id === 'barnes') {
    // The Barnes module files its preface and NT introduction under Matthew 1:1-2 and the genealogy note
    // ("Verses 2-16") under 1:3. Put the preface and introduction on 1:1 and the genealogy note on 2-16.
    const matthew = books.MAT[1];
    const genealogy = matthew[3];
    matthew[1] = `${matthew[1]}\n${matthew[2]}`;
    matthew[2] = genealogy;
    for (let verse = 3; verse <= 16; verse++) matthew[verse] = '@2';
  }
  const root = new URL(`${source.id}/`, outDir);
  await rm(root, { recursive: true, force: true });
  let count = 0;
  const index = {};
  for (const [book, chapters] of Object.entries(books)) {
    for (const [chapter, verses] of Object.entries(chapters)) {
      await mkdir(new URL(`${book}/`, root), { recursive: true });
      await writeFile(new URL(`${book}/${chapter}.json`, root), JSON.stringify(verses) + '\n');
      (index[book] ??= []).push(Number(chapter));
      count += Object.values(verses).filter(text => !text.startsWith('@')).length;
    }
  }
  if (count < source.minimum) throw new Error(`Unexpected ${source.id} coverage: ${count} notes`);
  counts[source.id] = count;
}
console.log(counts);

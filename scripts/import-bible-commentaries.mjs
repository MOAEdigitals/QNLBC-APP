import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// Builds the Bible reader's commentaries (Marius, Dec 10 2026) as one small file per chapter:
//   public/bible/commentary/<id>/<BOOK>/<chapter>.json   { "<verse>": "note text" | "@<first verse of its range>", "0": "chapter introduction" }
// They are NOT bundled into the Android APK (vite.config.ts drops the folder in android mode); the app fetches
// a chapter from the web app on first use and keeps it in the Cache API for offline reading.
// Input: CrossWire raw ZIPs (crosswire.org/ftpmirror/pub/sword/packages/rawzip/<Name>.zip), each extracted
// under the supplied directory as <dir>/<Name>/modules/...
const sources = [
  // id, CrossWire module, zCom block letter, testaments. Both are public domain.
  { id: 'clarke', module: 'Clarke', block: 'b', testaments: ['ot', 'nt'], minimum: 20000 }, // Adam Clarke, whole Bible
  { id: 'barnes', module: 'Barnes', block: 'c', testaments: ['nt'], minimum: 5000 }, // Albert Barnes, New Testament
];
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-commentaries.mjs <directory holding Clarke/ and Barnes/>');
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
async function readModule(dir, ext, testaments) {
  const result = {};
  for (const testament of testaments) {
    const bookList = testament === 'ot' ? canon.slice(0, 39) : canon.slice(39);
    const [blocks, verses, data] = await Promise.all(['s', 'v', 'z'].map(kind => readFile(join(dir, `${testament}.${ext}z${kind}`))));
    const expanded = new Map();
    const read = entry => {
      const length = verses.readUInt16LE(entry + 8);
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
        const intro = read(index++ * 10);
        if (intro?.text) (result[book][chapter] ??= {})[0] = intro.text;
        let previous = { key: '', verse: 0 };
        for (const [verse] of chapterVerses) {
          const note = read(index++ * 10);
          if (!note?.text) continue;
          const notes = (result[book][chapter] ??= {});
          // A note on a range ("Verses 2-16") is stored once; later verses point to it as "@2".
          if (note.key === previous.key) notes[verse] = `@${previous.verse}`;
          else { notes[verse] = note.text; previous = { key: note.key, verse }; }
        }
      }
    }
    if (index * 10 !== verses.length) throw new Error(`Unexpected versification in ${dir} ${testament}`);
  }
  return result;
}

const counts = {};
for (const source of sources) {
  const books = await readModule(join(input, source.module, 'modules/comments/zcom', source.id), source.block, source.testaments);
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

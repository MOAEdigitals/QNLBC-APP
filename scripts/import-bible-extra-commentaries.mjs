import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// Bundles two Baptist commentaries Marius chose (Dec 10, 2026) for offline use, one small file per chapter:
//   public/bible/study/spurgeon/PSA/<chapter>.json  C. H. Spurgeon, The Treasury of David (public domain)
//   public/bible/study/robertson/<BOOK>/<chapter>.json  A. T. Robertson, Word Pictures in the NT (free non-commercial)
// Each file is { "<verse>": "note text" }. Input: the CrossWire "TDavid" and "RWP" raw ZIPs, each extracted
// under the supplied directory (<dir>/TDavid/modules/..., <dir>/RWP/modules/...).
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-extra-commentaries.mjs <directory holding TDavid/ and RWP/>');
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const canon = await readJson('../src/features/bible/books.json');
const { books: kjv } = await readJson('../public/bible/kjv.json');
const studyDir = new URL('../public/bible/study/', import.meta.url);
const plain = markup => markup.replace(/<\/?(?:p|div|row|lb|br|title|item|list|lg|l)\b[^>]*>/gi, '\n')
  .replace(/<[^>]*>|\0/g, '').replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, entity => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[entity])
  .split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');

// SWORD zCom (10-byte verse entries) and zCom4 (12-byte entries), KJV versification.
async function readModule(dir, ext, entrySize, testaments) {
  const result = {};
  for (const testament of testaments) {
    const bookList = testament === 'ot' ? canon.slice(0, 39) : canon.slice(39);
    const [blocks, verses, data] = await Promise.all(['s', 'v', 'z'].map(kind => readFile(join(dir, `${testament}.${ext}z${kind}`))));
    const expanded = new Map();
    let index = 2;
    for (const [book] of bookList) {
      result[book] = {};
      index++;
      for (const [chapter, chapterVerses] of Object.entries(kjv[book])) {
        index++;
        for (const [verse] of chapterVerses) {
          const entry = index++ * entrySize;
          const length = entrySize === 12 ? verses.readUInt32LE(entry + 8) : verses.readUInt16LE(entry + 8);
          if (!length) continue;
          const block = verses.readUInt32LE(entry) * 12;
          if (!expanded.has(block)) {
            const start = blocks.readUInt32LE(block);
            expanded.set(block, inflateSync(data.subarray(start, start + blocks.readUInt32LE(block + 4))));
          }
          const start = verses.readUInt32LE(entry + 4);
          const text = plain(expanded.get(block).toString('utf8', start, start + length));
          if (text) (result[book][chapter] ??= {})[verse] = text;
        }
      }
    }
    if (index * entrySize !== verses.length) throw new Error(`Unexpected versification in ${dir} ${testament}`);
  }
  return result;
}

async function save(name, books, only) {
  const root = new URL(`${name}/`, studyDir);
  await rm(root, { recursive: true, force: true });
  let count = 0;
  for (const [book, chapters] of Object.entries(books)) {
    if (only && !only.includes(book)) continue;
    for (const [chapter, verses] of Object.entries(chapters)) {
      await mkdir(new URL(`${book}/`, root), { recursive: true });
      await writeFile(new URL(`${book}/${chapter}.json`, root), JSON.stringify(verses) + '\n');
      count += Object.keys(verses).length;
    }
  }
  return count;
}

const spurgeon = await readModule(join(input, 'TDavid/modules/comments/zcom/tdavid'), 'b', 12, ['ot']);
// Treasury of David has one entry per psalm. Keep Spurgeon's own Overview and Exposition; the later sections
// ("Explanatory Notes and Quaint Sayings", "Hints to the Village Preacher") quote many other writers.
for (const chapters of Object.values(spurgeon)) for (const verses of Object.values(chapters)) for (const [verse, text] of Object.entries(verses)) {
  verses[verse] = text.split(/\n(?:EXPLANATORY NOTES AND QUAINT SAYINGS|HINTS TO THE VILLAGE PREACHER)\b/)[0].replace(/^Psalm \d+ OVERVIEW/, 'OVERVIEW').trim();
}
const robertson = await readModule(join(input, 'RWP/modules/comments/zcom/rwp'), 'c', 10, ['nt']);
const counts = { spurgeon: await save('spurgeon', spurgeon, ['PSA']), robertson: await save('robertson', robertson) };
if (counts.spurgeon < 140 || counts.robertson < 3000) throw new Error(`Unexpected coverage ${JSON.stringify(counts)}`);
console.log(counts);

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// Replaces only the commentary notes in public/bible/study/<BOOK>.json with the 1917 Scofield Reference Notes
// (public domain), keeping cross-references and Strong's words as they are.
// Input: the CrossWire "Scofield" raw ZIP, extracted so that <dir>/Scofield/modules/comments/zcom/scofield exists.
// scripts/import-bible-study.mjs uses the same module for a full rebuild.
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-commentary.mjs <directory holding Scofield/>');
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const canon = await readJson('../src/features/bible/books.json');
const { books: kjv } = await readJson('../public/bible/kjv.json');
const output = new URL('../public/bible/study/', import.meta.url);
const plain = markup => markup.replace(/<\/?(?:p|div|row|lb|br|title)\b[^>]*>/gi, '\n')
  .replace(/<[^>]*>|\0/g, '').replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, entity => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[entity])
  .split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');

async function commentaryModule(name) {
  const dir = join(input, name, 'modules', 'comments', 'zcom', name.toLowerCase());
  const result = {};
  for (const [testament, bookList] of [['ot', canon.slice(0, 39)], ['nt', canon.slice(39)]]) {
    const [blocks, verses, data] = await Promise.all(['bzs', 'bzv', 'bzz'].map(ext => readFile(join(dir, `${testament}.${ext}`))));
    const expanded = new Map();
    let index = 2; // Module and testament introduction entries.
    for (const [book] of bookList) {
      result[book] = {};
      index++; // Book introduction.
      for (const [chapter, chapterVerses] of Object.entries(kjv[book])) {
        index++; // Chapter introduction.
        for (const [verse] of chapterVerses) {
          const entry = index++ * 10;
          const length = verses.readUInt16LE(entry + 8);
          if (!length) continue;
          const block = verses.readUInt32LE(entry) * 12;
          if (!expanded.has(block)) {
            const start = blocks.readUInt32LE(block);
            expanded.set(block, inflateSync(data.subarray(start, start + blocks.readUInt32LE(block + 4))));
          }
          const start = verses.readUInt32LE(entry + 4);
          result[book][`${chapter}.${verse}`] = expanded.get(block).toString('utf8', start, start + length);
        }
      }
    }
    if (index * 10 !== verses.length) throw new Error(`Unexpected ${name} versification for ${testament}`);
  }
  return result;
}


const commentary = await commentaryModule('Scofield');
let withNotes = 0;
const index = {}; // BOOK -> chapter -> verses with a note, for the reader's note markers.
await Promise.all(canon.map(async ([book]) => {
  const file = new URL(`${book}.json`, output);
  const study = JSON.parse(await readFile(file, 'utf8'));
  const notes = [];
  const noteNumbers = new Map();
  for (const [key, entry] of Object.entries(study.verses)) {
    const note = plain(commentary[book][key] ?? '');
    if (note && !noteNumbers.has(note)) { noteNumbers.set(note, notes.length); notes.push(note); }
    entry[1] = noteNumbers.get(note) ?? null;
    if (note) { withNotes++; const [chapter, verse] = key.split('.'); ((index[book] ??= {})[chapter] ??= []).push(Number(verse)); }
  }
  study.notes = notes;
  await writeFile(file, JSON.stringify(study) + '\n');
}));
if (withNotes < 1000) throw new Error(`Unexpected Scofield coverage: ${withNotes} verses`);
await writeFile(new URL('notes-index.json', output), JSON.stringify(index) + '\n');
console.log(`Scofield notes on ${withNotes} verses`);

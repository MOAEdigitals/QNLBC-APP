import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// Section headings for the English Bible reader (Marius, Dec 13 2026: "Melchisedec" over Hebrews 7 in the
// reference app). Taken from the CrossWire BSB module (Berean Standard Bible, CC0); only the headings are used,
// never its text. Parallel-passage lines "(Genesis 14:17–24)" and canonical Psalm titles are left out.
//   public/bible/headings/en.json   { "<BOOK>": { "<chapter>": [[<verse the heading sits above>, "Heading"], ...] } }
// Input: crosswire.org/ftpmirror/pub/sword/packages/rawzip/BSB.zip, extracted to the supplied directory.
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-headings.mjs <directory holding the extracted BSB.zip>');
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const canon = await readJson('../src/features/bible/books.json');
const { books: kjv } = await readJson('../public/bible/kjv.json');
const entities = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' };

const headings = {};
for (const testament of ['ot', 'nt']) {
  const dir = join(input, 'modules/texts/ztext/bsb');
  const [bzs, bzv, bzz] = await Promise.all(['bzs', 'bzv', 'bzz'].map(ext => readFile(join(dir, `${testament}.${ext}`))));
  const blocks = new Map();
  const entry = index => {
    const block = bzv.readUInt32LE(index * 10), offset = bzv.readUInt32LE(index * 10 + 4), size = bzv.readUInt16LE(index * 10 + 8);
    if (!size) return '';
    if (!blocks.has(block)) {
      const start = bzs.readUInt32LE(block * 12), length = bzs.readUInt32LE(block * 12 + 4);
      blocks.set(block, inflateSync(bzz.subarray(start, start + length)));
    }
    return blocks.get(block).subarray(offset, offset + size).toString('utf8');
  };
  // KJV versification: module and testament slots, then per book an intro slot, per chapter an intro slot, then verses.
  let index = 2;
  for (const book of testament === 'ot' ? canon.slice(0, 39) : canon.slice(39)) {
    const id = Array.isArray(book) ? book[0] : book;
    index += 1;
    for (const chapter of Object.keys(kjv[id]).sort((a, b) => a - b)) {
      const intro = entry(index++);
      const last = Math.max(...kjv[id][chapter].map(([verse]) => verse));
      for (let verse = 1; verse <= last; verse++) {
        const text = (verse === 1 ? intro : '') + entry(index++);
        for (const [title, attributes, body] of text.matchAll(/<title\b([^>]*)>([\s\S]*?)<\/title>/g)) {
          if (/canonical="true"|type="(?:psalm|chapter|acrostic|parallel)"/.test(attributes)) continue;
          const heading = body.replace(/<note[\s\S]*?<\/note>/g, '').replace(/<[^>]*>/g, '')
            .replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, match => entities[match]).replace(/\s+/g, ' ').trim();
          if (!heading || heading.startsWith('(')) continue;
          ((headings[id] ??= {})[chapter] ??= []).push([verse, heading]);
        }
      }
    }
  }
}
const count = Object.values(headings).flatMap(Object.values).flat().length;
if (count < 3000) throw new Error(`Only ${count} headings found; the module layout may have changed.`);
await writeFile(new URL('../public/bible/headings/en.json', import.meta.url), JSON.stringify(headings));
console.log(`${count} headings written.`);

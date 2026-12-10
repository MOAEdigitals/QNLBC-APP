import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

// Input: the CrossWire "Nave" raw ZIP (Nave's Topical Bible, public domain), extracted under the supplied directory.
// Output: public/bible/study/topics.json as { topics: [title, sections][] } where each section is
// [level, label, references, see also]. level 0 is a heading line and 1 is an item under it.
// A reference is BOOK.CHAPTER.VERSE, optionally followed by -VERSE, -CHAPTER.VERSE or a whole chapter as BOOK.CHAPTER.
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-topics.mjs <extracted Nave directory>');
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const canon = await readJson('../src/features/bible/books.json');
const { books: kjv } = await readJson('../public/bible/kjv.json');
const osis = 'Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thess 2Thess 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1John 2John 3John Jude Rev'.split(' ');
if (osis.length !== canon.length) throw new Error('Book lists differ');
const bookId = new Map(osis.map((name, index) => [name, canon[index][0]]));

const dir = join(input, 'modules', 'lexdict', 'zld', 'nave');
const [idx, dat, zdx, zdt] = await Promise.all(['idx', 'dat', 'zdx', 'zdt'].map(ext => readFile(join(dir, `dict.${ext}`))));
const blocks = new Map();
const block = number => {
  if (!blocks.has(number)) {
    const start = zdx.readUInt32LE(number * 8);
    blocks.set(number, inflateSync(zdt.subarray(start, start + zdx.readUInt32LE(number * 8 + 4))));
  }
  return blocks.get(number);
};

const hasVerse = (book, chapter, verse) => kjv[book]?.[chapter]?.some(([number]) => number === verse);
function reference(value) {
  const [start, end] = value.split('-');
  const [startBook, startChapter, startVerse] = start.split('.');
  const book = bookId.get(startBook);
  if (!book) return null; // Apocrypha are not in the bundled translations.
  const chapter = Number(startChapter);
  if (!kjv[book]?.[chapter]) return null;
  if (!startVerse) return `${book}.${chapter}`;
  const verse = Number(startVerse);
  if (!hasVerse(book, chapter, verse)) return null;
  if (!end) return `${book}.${chapter}.${verse}`;
  const [endBook, endChapter, endVerse] = end.split('.');
  if (bookId.get(endBook) !== book || !endVerse || !hasVerse(book, Number(endChapter), Number(endVerse))) return `${book}.${chapter}.${verse}`;
  return Number(endChapter) === chapter ? `${book}.${chapter}.${verse}-${endVerse}` : `${book}.${chapter}.${verse}-${endChapter}.${endVerse}`;
}
const decode = text => text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, entity => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ' })[entity]);
const title = text => decode(text).toLowerCase().replace(/(^|[\s(,/-])([a-z])/g, (_, before, letter) => before + letter.toUpperCase()).trim();
function section(level, markup) {
  const refs = [...markup.matchAll(/<ref\b[^>]*osisRef="([^"]+)"/g)].map(match => reference(match[1])).filter(Boolean);
  const see = [...markup.matchAll(/<ref\b[^>]*target="Nave:([^"]+)"/g)].map(match => title(match[1]));
  // Verse links are listed separately; topic links stay in the wording. Separators left behind by verse links are cut.
  const text = decode(markup.replace(/<ref\b[^>]*osisRef[^>]*>[\s\S]*?<\/ref>/g, ' ; ').replace(/<[^>]*>/g, ''))
    .replace(/^\s*→\s*/, '').split(/\s+[;,:](?:\s|$)/)[0].replace(/[\s;,:.\d-]+$/, '').replace(/\s+/g, ' ').trim();
  // Cross-links read "See X": the links carry the topic names, so the bare word adds nothing.
  const plainLabel = see.length && /^see(?: also)?\b/i.test(text) ? '' : text;
  const label = /[a-z]/.test(plainLabel) ? plainLabel : title(plainLabel);
  return [level, label, [...new Set(refs)], [...new Set(see)]];
}

const topics = [];
for (let index = 0; index < idx.length / 8; index++) {
  const record = dat.subarray(idx.readUInt32LE(index * 8), idx.readUInt32LE(index * 8) + idx.readUInt32LE(index * 8 + 4));
  const lineEnd = record.indexOf(10);
  const data = block(record.readUInt32LE(lineEnd + 1));
  const entry = record.readUInt32LE(lineEnd + 5);
  const start = data.readUInt32LE(4 + entry * 8);
  const body = data.toString('utf8', start, start + data.readUInt32LE(8 + entry * 8)).replace(/\0+$/, '');
  const name = /<entryFree n="([^"]+)"/.exec(body)?.[1];
  if (!name) continue;
  const sections = [];
  const content = body.replace(/^[\s\S]*?<def>/, '').replace(/<\/def>[\s\S]*$/, '');
  for (const part of content.split(/(?=<lb\/>)|(?=<item>)/)) {
    const level = part.startsWith('<item>') ? 1 : 0;
    const item = section(level, part.replace(/<\/?list>/g, ''));
    if (item[1] || item[2].length || item[3].length) sections.push(item);
  }
  if (sections.some(([, , refs, see]) => refs.length || see.length)) topics.push([title(name), sections]);
}
await writeFile(new URL('../public/bible/study/topics.json', import.meta.url), JSON.stringify({ source: 'Nave’s Topical Bible', topics }) + '\n');
console.log(`${topics.length} topics, ${topics.reduce((sum, [, sections]) => sum + sections.reduce((count, [, , refs]) => count + refs.length, 0), 0)} references`);

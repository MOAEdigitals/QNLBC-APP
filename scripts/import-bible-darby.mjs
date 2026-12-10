import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

// J. N. Darby, Synopsis of the Books of the Bible (public domain), New Testament, from CCEL's online edition
// (ccel.org/d/darby/synopsis/<Book>.html; CCEL has only the NT). Darby writes per chapter or group of chapters, so
// each chapter file holds one chapter-wide note: public/bible/commentary/darby/<BOOK>/<chapter>.json = { "0": text }.
// Input: a directory with the 27 book pages saved under their CCEL names (Matthew.html ... Revelation.html).
const pages = ['Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1Corinthians', '2Corinthians', 'Galatians', 'Ephesians',
  'Philippians', 'Colossians', '1Thessalonians', '2Thessalonians', '1Timothy', '2Timothy', 'Titus', 'Philemon', 'Hebrews',
  'James', '1Peter', '2Peter', '1John', '2John', '3John', 'Jude', 'Revelation'];
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-darby.mjs <directory holding Matthew.html ... Revelation.html>');
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const canon = (await readJson('../src/features/bible/books.json')).slice(39);
const { books: kjv } = await readJson('../public/bible/kjv.json');
const root = new URL('../public/bible/commentary/darby/', import.meta.url);
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = markup => markup.replace(/<\/?(?:p|div|br|h\d|blockquote|li)\b[^>]*>/gi, '\n\n').replace(/<[^>]*>/g, '')
  .replace(/&(#\d+|\w+);/g, (whole, name) => name.startsWith('#') ? String.fromCharCode(Number(name.slice(1))) : entities[name] ?? whole)
  .replace(/\[\d+\]/g, '').replace(/^>/gm, '')
  // Paragraphs are separated by blank lines; lines inside a paragraph are just wrapped.
  .split(/\n\s*\n/).map(paragraph => paragraph.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');

await rm(root, { recursive: true, force: true });
let chapters = 0;
for (const [index, page] of pages.entries()) {
  const [book] = canon[index];
  const html = await readFile(join(input, `${page}.html`), 'latin1');
  const start = html.search(/<H1>[^<]*<\/H1>(?![\s\S]*<H1>)/i); // the book's own title, after the site header
  // Stop at the footnotes, if any.
  const body = html.slice(start).split(/<hr[^>]*>\s*(?:<p>)?\s*<a name="?f?n?1/i)[0];
  const parts = body.split(/<H3>([\s\S]*?)<\/H3>/i); // [before, heading, text, heading, text, ...]
  const notes = {};
  const last = Object.keys(kjv[book]).length;
  let intro = plain(parts[0].replace(/<H1>[\s\S]*?<\/H1>/i, ''));
  for (let i = 1; i < parts.length; i += 2) {
    const heading = plain(parts[i]);
    const text = plain(parts[i + 1] ?? '');
    const match = /chapters?\s*(\d+)(?:\s*(?:-|–|&|and|to)\s*(\d+))?/i.exec(heading);
    if (!match) { intro = [intro, heading, text].filter(Boolean).join('\n'); continue; }
    const from = Number(match[1]);
    const to = Math.min(Number(match[2] ?? match[1]), last);
    const title = heading.replace(/^introduction\s*(?:&|and)\s*/i, '');
    for (let chapter = from; chapter <= to; chapter++) {
      const lead = from === to ? '' : `${title.replace(/\s+/g, ' ')}\n`;
      notes[chapter] = [notes[chapter], lead + text].filter(Boolean).join('\n');
    }
  }
  if (!Object.keys(notes).length) for (let chapter = 1; chapter <= last; chapter++) notes[chapter] = intro; // short books: one note
  else if (intro) notes[1] = `${/^Introduction\b/i.test(intro) ? '' : 'Introduction\n'}${intro}\n${notes[1] ?? ''}`.trim();
  // A chapter Darby passes over inside a range keeps the note of the closest chapter before it.
  for (let chapter = 2; chapter <= last; chapter++) notes[chapter] ??= notes[chapter - 1];
  await mkdir(new URL(`${book}/`, root), { recursive: true });
  for (const [chapter, text] of Object.entries(notes)) {
    if (!text) continue;
    await writeFile(new URL(`${book}/${chapter}.json`, root), JSON.stringify({ 0: text }) + '\n');
    chapters++;
  }
}
if (chapters < 250) throw new Error(`Unexpected Darby coverage: ${chapters} chapters`);
console.log({ darby: chapters });

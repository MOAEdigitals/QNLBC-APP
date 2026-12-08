import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SaxesParser } from 'saxes';

const books = JSON.parse(await readFile(new URL('../src/features/bible/books.json', import.meta.url), 'utf8'));
const versions = JSON.parse(await readFile(new URL('../src/features/bible/versions.json', import.meta.url), 'utf8'));
const bookIds = new Set(books.map(([id]) => id));
const omitted = new Set(['NOTE', 'CAPTION', 'REMARK', 'f', 'fe', 'x', 'fig', 'rem', 'cp', 'vp', 'ca', 'va']);

/** Produce a version-keyed book/chapter map of [verse number, text] pairs. */
export async function parseBibleXml(chunks, version) {
  const parser = new SaxesParser();
  const result = { version: version.id, books: {} };
  const stack = [];
  let book;
  let chapter;
  let current;
  let skipDepth = 0;
  const zefania = version.format === 'zefania';
  if (!zefania && version.format !== 'usfx') throw new Error('Unsupported Bible XML format.');

  const finish = () => {
    if (!current) return;
    const text = current.text.replace(/\s+/gu, ' ').trim();
    if (!text && current.hasFootnote) { current = undefined; return; }
    if (!text) throw new Error(`Empty verse ${book} ${chapter}:${current.verse}`);
    const verses = ((result.books[book] ??= {})[chapter] ??= []);
    if (verses.some(([number]) => number === current.verse)) throw new Error(`Duplicate verse ${book} ${chapter}:${current.verse}`);
    verses.push([current.verse, text]);
    current = undefined;
  };

  parser.on('doctype', () => { throw new Error('Bible XML must not contain a DTD.'); });
  parser.on('error', error => { throw error; });
  parser.on('opentag', ({ name, attributes }) => {
    stack.push(name);
    if (skipDepth) return;
    if (omitted.has(name)) {
      if (!zefania && current && name === 'f') current.hasFootnote = true;
      skipDepth = stack.length;
      return;
    }
    if (name === (zefania ? 'BIBLEBOOK' : 'book')) {
      finish();
      book = zefania ? books[Number(attributes.bnumber) - 1]?.[0] : attributes.id;
      chapter = undefined;
    } else if (name === (zefania ? 'CHAPTER' : 'c')) {
      finish();
      chapter = Number(zefania ? attributes.cnumber : attributes.id);
    } else if (name === (zefania ? 'VERS' : 'v') && bookIds.has(book)) {
      finish();
      const verse = Number(zefania ? attributes.vnumber : attributes.id);
      if (!Number.isInteger(chapter) || chapter < 1 || !Number.isInteger(verse) || verse < 1) {
        throw new Error(`Invalid verse reference in ${book}: ${chapter}:${verse}`);
      }
      current = { verse, text: '' };
    } else if (!zefania && name === 've') {
      finish();
    }
  });
  const append = text => { if (current && !skipDepth) current.text += text; };
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', ({ name }) => {
    if (!skipDepth && (name === 'VERS' || name === 'book' || name === 'BIBLEBOOK')) finish();
    if (skipDepth === stack.length) skipDepth = 0;
    stack.pop();
  });
  for await (const chunk of chunks) parser.write(chunk);
  parser.close();
  finish();
  if (!Object.keys(result.books).length) throw new Error('No Bible verses found.');
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , id, input] = process.argv;
  const version = versions.find(item => item.id === id);
  if (!version || !input || basename(version.file) !== version.file) {
    throw new Error('Usage: node scripts/import-bible.mjs <version-id> <local-xml>');
  }
  const bible = await parseBibleXml(createReadStream(input, { encoding: 'utf8' }), version);
  if (Object.keys(bible.books).length !== books.length) throw new Error('The input does not contain the complete 66-book canon.');
  const output = fileURLToPath(new URL('../public/bible/', import.meta.url));
  await mkdir(output, { recursive: true });
  const finalPath = join(output, version.file);
  await writeFile(finalPath + '.tmp', JSON.stringify(bible) + '\n');
  await rename(finalPath + '.tmp', finalPath);
  const count = Object.values(bible.books).flatMap(Object.values).reduce((sum, verses) => sum + verses.length, 0);
  console.log(`${version.label}: ${count} verses`);
}

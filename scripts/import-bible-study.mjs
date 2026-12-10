import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { SaxesParser } from 'saxes';

// Inputs: eBible.org eng-kjv2006 USFX and CrossWire raw ZIPs for Scofield (1917 Scofield Reference Notes), TSK,
// StrongsGreek and StrongsHebrew, each extracted under the supplied directory.
const [, , input] = process.argv;
if (!input) throw new Error('Usage: node scripts/import-bible-study.mjs <extracted source directory>');
const readJson = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const canon = await readJson('../src/features/bible/books.json');
const { books: kjv } = await readJson('../public/bible/kjv.json');
const output = new URL('../public/bible/study/', import.meta.url);
await mkdir(output, { recursive: true });
const normalize = text => text.replace(/[^a-z0-9]/gi, '').toLowerCase();
const abbreviations = 'Ge Ex Le Nu De Jos Jg Ru 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Ne Es Job Ps Pr Ec So Isa Jer La Eze Da Ho Joe Am Ob Jon Mic Na Hab Zep Hag Zec Mal Mt Mr Lu Joh Ac Ro 1Co 2Co Ga Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jo 2Jo 3Jo Jude Re'.split(' ');
const aliases = new Map(canon.flatMap(([id, ...names], index) =>
  [id, ...names, abbreviations[index]].map(name => [normalize(name), id])));
const save = (name, data) => writeFile(new URL(name, output), JSON.stringify(data) + '\n');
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

function crossReferences(content, currentId) {
  const refs = new Set();
  for (const match of content.matchAll(/<scripRef\b([^>]*)>([\s\S]*?)<\/scripRef>/gi)) {
    // Chapter overview links supply a passage attribute. Verse cross-references have their references in the text.
    if (/\bpassage=/i.test(match[1])) continue;
    let book;
    let chapter;
    for (const part of plain(match[2]).split(/[;,]/)) {
      const explicit = /^(?:(\d?\s*[A-Za-z]+)\s+)?(\d+)\s*:\s*(\d+)/.exec(part.trim());
      const continuation = /^\d+/.exec(part.trim());
      if (explicit) {
        if (explicit[1]) book = aliases.get(normalize(explicit[1]));
        chapter = Number(explicit[2]);
      }
      const verse = Number(explicit?.[3] ?? continuation?.[0]);
      if (!book || !kjv[book]?.[chapter]?.some(([number]) => number === verse)) continue;
      const ref = `${book}.${chapter}.${verse}`;
      if (ref !== currentId) refs.add(ref);
    }
  }
  return [...refs];
}

function kjvWords(xml) {
  const result = {};
  const stack = [];
  const ignored = new Set(['f', 'fe', 'x', 'fig', 'rem', 'cp', 'vp', 'ca', 'va', 's', 's1', 's2', 's3', 'mt', 'mt1', 'mt2', 'toc']);
  let book, chapter, words, word, skip = 0;
  const parser = new SaxesParser();
  parser.on('doctype', () => { throw new Error('The KJV USFX source must not contain a DTD'); });
  parser.on('opentag', ({ name, attributes }) => {
    stack.push(name);
    if (skip) return;
    if (ignored.has(name)) { skip = stack.length; return; }
    if (name === 'book') { book = attributes.id; words = undefined; }
    if (name === 'c') { chapter = attributes.id; words = undefined; }
    if (name === 've') words = undefined;
    if (name === 'v' && kjv[book]?.[chapter]) {
      words = [];
      (result[book] ??= {})[`${chapter}.${attributes.id}`] = words;
    }
    if (name === 'w' && words && attributes.s) {
      const numbers = [...attributes.s.matchAll(/[HG]0*([1-9]\d*)/g)].map(match => `${match[0][0]}${match[1]}`);
      if (numbers.length) word = ['', ...new Set(numbers)];
    }
  });
  parser.on('text', text => {
    if (!words || skip) return;
    if (word) word[0] += text;
    else if (typeof words.at(-1) === 'string') words[words.length - 1] += text;
    else words.push(text);
  });
  parser.on('closetag', ({ name }) => {
    if (name === 'w' && word && !skip) { words.push(word); word = undefined; }
    if (stack.length === skip) skip = 0;
    stack.pop();
  });
  parser.write(xml).close();
  return result;
}

async function lexicons() {
  const root = join(input, 'StrongsHebrew/modules/lexdict/rawld/strongshebrew/strongshebrew');
  const [index, data] = await Promise.all(['idx', 'dat'].map(ext => readFile(`${root}.${ext}`)));
  const hebrew = {};
  for (let offset = 0; offset < index.length; offset += 6) {
    const start = index.readUInt32LE(offset);
    const entry = data.toString('latin1', start, start + index.readUInt16LE(offset + 4));
    const match = /^0*([1-9]\d*)[^\n]*\n([^\n]+)\n([\s\S]+)$/.exec(entry);
    if (!match) continue;
    const headword = match[2].trim().replace(/^\d+\s+/, '');
    hebrew[`H${match[1]}`] = [headword, plain(match[3])];
  }
  const compressed = join(input, 'StrongsGreek/modules/lexdict/zld/strongsgreek/dict');
  const [blocks, contents] = await Promise.all(['zdx', 'zdt'].map(ext => readFile(`${compressed}.${ext}`)));
  const greek = {};
  for (let offset = 0; offset < blocks.length; offset += 8) {
    const start = blocks.readUInt32LE(offset);
    const block = inflateSync(contents.subarray(start, start + blocks.readUInt32LE(offset + 4)));
    for (let entry = 0; entry < block.readUInt32LE(0); entry++) {
      const pointer = block.readUInt32LE(4 + entry * 8);
      const text = block.toString('utf8', pointer, pointer + block.readUInt32LE(8 + entry * 8));
      const number = /<entryFree n="([1-9]\d*)"/.exec(text)?.[1];
      const definition = /<def>([\s\S]*?)<\/def>/.exec(text)?.[1];
      const original = /<orth>(.*?)<\/orth>/.exec(text)?.[1];
      const transliteration = /<orth[^>]*type="trans"[^>]*>(.*?)<\/orth>/.exec(text)?.[1];
      if (number && definition) greek[`G${number}`] = [[original, transliteration].filter(Boolean).map(plain).join(' · '), plain(definition)];
    }
  }
  if (Object.keys(hebrew).length < 8000 || Object.keys(greek).length < 5000) throw new Error('Unexpected lexicon coverage');
  await Promise.all([save('hebrew.json', hebrew), save('greek.json', greek)]);
}

const [commentary, crossRefs, xml] = await Promise.all([
  commentaryModule('Scofield'), commentaryModule('TSK'), readFile(join(input, 'KJV/eng-kjv2006_usfx.xml'), 'utf8'),
]);
const words = kjvWords(xml);
await Promise.all(canon.map(async ([book]) => {
  const notes = [];
  const noteNumbers = new Map();
  const verses = {};
  for (const [chapter, chapterVerses] of Object.entries(kjv[book])) {
    for (const [verse] of chapterVerses) {
      const key = `${chapter}.${verse}`;
      const note = plain(commentary[book][key] ?? '');
      if (note && !noteNumbers.has(note)) { noteNumbers.set(note, notes.length); notes.push(note); }
      verses[key] = [crossReferences(crossRefs[book][key] ?? '', `${book}.${key}`), noteNumbers.get(note) ?? null, words[book]?.[key] ?? []];
    }
  }
  await save(`${book}.json`, { notes, verses });
}));
await lexicons();

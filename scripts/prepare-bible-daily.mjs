import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const [tagalog, english, books] = await Promise.all([
  read('public/bible/adb1905.json'), read('public/bible/kjv.json'), read('src/features/bible/books.json'),
]);
// Complete devotional passages, interleaved to spread themes across the year.
const passages = [
  ['PSA', 23], ['JHN', 3], ['ROM', 8], ['PHP', 4], ['MAT', 5], ['PSA', 121], ['1CO', 13],
  ['MAT', 6], ['JHN', 15], ['HEB', 11], ['PSA', 46], ['COL', 3], ['EPH', 6], ['JAS', 1],
  ['PSA', 103], ['1PE', 5], ['MAT', 7], ['PSA', 100], ['ISA', 40], ['1TH', 5], ['JHN', 14],
];
const rows = passages.map(([book, chapter]) => english.books[book][chapter].flatMap(([verse, en]) => {
  const tl = tagalog.books[book][chapter].find(([number]) => verse === number)?.[1];
  if (!tl) return [];
  const [, englishName, tagalogName] = books.find(([id]) => id === book);
  return [{ book, chapter, verse, en, tl, enLabel: `${englishName} ${chapter}:${verse}`, tlLabel: `${tagalogName} ${chapter}:${verse}` }];
}));
const verses = [];
for (let index = 0; rows.some(group => group[index]) && verses.length < 365; index++) {
  for (const group of rows) {
    if (group[index] && verses.length < 365) verses.push(group[index]);
  }
}
if (verses.length !== 365) throw new Error('The daily calendar must contain 365 shared verses.');
await writeFile(new URL('src/features/bible/dailyVerses.json', root), JSON.stringify(verses.map(({ book, chapter, verse }) => ({ book, chapter, verse })), null, 1) + '\n');
const seed = `insert into qnlbc_private.bible_daily_verses(day_index, book, chapter, verse, en, tl, en_label, tl_label)
select (ordinality - 1)::integer, item->>'book', (item->>'chapter')::integer, (item->>'verse')::integer, item->>'en', item->>'tl', item->>'enLabel', item->>'tlLabel'
from jsonb_array_elements($verses$[
${verses.map(verse => JSON.stringify(verse)).join(',\n')}
]$verses$::jsonb) with ordinality as data(item, ordinality);\n`;
if (process.argv[2]) await writeFile(process.argv[2], seed);

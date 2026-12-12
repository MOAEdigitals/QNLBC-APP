import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseReference } from '../src/features/bible/model.ts';
import { allPages, matchesQuery, occasions, pageHtml, pageText } from '../src/features/ministry/content.ts';
import { canSeeMinistryHelps } from '../src/features/ministry/access.ts';

const bible = JSON.parse(readFileSync('public/bible/kjv.json', 'utf8'));

test('every Ministry Helps reference parses and exists in the Bible', () => {
  const refs = [...allPages.flatMap(page => page.steps.flatMap(step => step.refs ?? [])), ...occasions.flatMap(item => item.refs)];
  assert.ok(refs.length > 50);
  for (const reference of refs) {
    const ref = parseReference(reference);
    assert.ok(ref, `parses ${reference}`);
    const verses = bible.books[ref.book]?.[ref.chapter] ?? [];
    assert.ok(verses.some(([verse]: [number]) => verse === ref.verse), `exists ${reference}`);
  }
});

test('every page and occasion has English and Tagalog text', () => {
  for (const page of allPages) {
    for (const text of [page.title, page.meta, ...page.steps.flatMap(step => [step.title, step.body, step.say].filter(Boolean))]) {
      assert.ok(text!.en.trim() && text!.tl.trim(), `${page.id} bilingual`);
    }
  }
  for (const item of occasions) assert.ok(item.title.en && item.title.tl);
  assert.equal(new Set(allPages.map(page => page.id)).size, allPages.length);
});

test('copy text, projection html and search', () => {
  const wedding = allPages.find(page => page.id === 'wedding')!;
  assert.match(pageText(wedding, 'tl'), /^Kasal/);
  assert.equal((pageHtml(wedding, 'en').match(/<h2>/g) ?? []).length, wedding.steps.length);
  assert.ok(matchesQuery(wedding, 'singsing'));
  assert.ok(!matchesQuery(wedding, 'zzz'));
});

test('only admins and the pastor account see Ministry Helps', () => {
  assert.equal(canSeeMinistryHelps({ role: 'admin', username: 'qnlbcadmin' }), true);
  assert.equal(canSeeMinistryHelps({ role: 'user', username: 'QNLBCPASTOR' }), true);
  assert.equal(canSeeMinistryHelps({ role: 'user', username: 'member1' }), false);
  assert.equal(canSeeMinistryHelps(null), false);
});

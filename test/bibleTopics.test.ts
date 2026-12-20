import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { linkTopics, topicGroups, topicOutline, type Topic } from '../src/features/bible/topics.ts';

const { topics } = JSON.parse(readFileSync(new URL('../public/bible/study/topics.json', import.meta.url), 'utf8')) as { topics: Topic[] };
const linked = linkTopics(topics);
const find = (title: string) => linked.find(([name]) => name === title)!;

test('Incarnation shows the verses Nave files under Jesus, The Christ', () => {
  const outline = topicOutline(find('Incarnation'));
  assert.ok(outline.count >= 60);
  const verses = outline.groups.flatMap(group => group.references);
  for (const ref of ['JHN.1.14', 'GAL.4.4', 'PHP.2.7', 'HEB.2.9-17']) assert.ok(verses.includes(ref), ref);
  assert.deepEqual(outline.related, ['Jesus, The Christ']);
});

test('short cross-link names point at the full topic title', () => {
  const titles = new Set(linked.map(([title]) => title));
  const links = linked.flatMap(([, sections]) => sections.flatMap(([, , , seeAlso]) => seeAlso));
  assert.ok(!links.includes('Jesus'));
  assert.ok(links.includes('Jesus, The Christ'));
  assert.ok(links.filter(name => titles.has(name)).length > links.length * 0.3);
});

test('topics with their own verses keep them unchanged', () => {
  const original = topics.find(([title]) => title === 'Faith')!;
  assert.deepEqual(find('Faith')[1].map(([, , refs]) => refs), original[1].map(([, , refs]) => refs));
});

test('every category chip opens with verses, and hand-picked verses exist', () => {
  const kjv = JSON.parse(readFileSync(new URL('../public/bible/kjv.json', import.meta.url), 'utf8')).books as Record<string, Record<string, [number, string][]>>;
  for (const [, titles] of topicGroups) for (const title of titles) {
    const topic = find(title);
    if (!topic) continue;
    const outline = topicOutline(topic);
    assert.ok(outline.count > 0, `${title} has no verses`);
    for (const group of outline.groups) for (const ref of group.references) {
      const match = /^([1-3]?[A-Z]{2,3})\.(\d+)(?:\.(\d+)(?:-(\d+))?)?$/.exec(ref);
      if (!match || !match[3]) continue;
      const verses = kjv[match[1]]?.[match[2]]?.map(([number]) => number) ?? [];
      assert.ok(verses.includes(Number(match[3])) && (!match[4] || verses.includes(Number(match[4]))), `${title}: ${ref}`);
    }
  }
});

test("the Lord's Supper keeps its Nave verses and no topic is called Eucharist", () => {
  assert.ok(!linked.some(([title]) => title.startsWith('Eucharist')));
  const links = linked.flatMap(([, sections]) => sections.flatMap(([, , , seeAlso]) => seeAlso));
  assert.ok(!links.some(name => name.startsWith('Eucharist')));
  const verses = topicOutline(find("Lord's Supper")).groups.flatMap(group => group.references);
  assert.ok(verses.includes('1CO.11.23-34') && verses.length > 20);
});

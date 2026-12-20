import { bibleBooks, referenceLabel, type BibleText, type VerseRef } from './model.ts';

export type TopicSection = [level: number, label: string, references: string[], seeAlso: string[]];
export type Topic = [title: string, sections: TopicSection[]];

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Topics whose name matches come first, best match first; then topics that only mention the words in a sub-topic. */
export function searchTopics(topics: readonly Topic[], query: string, limit = 60): Topic[] {
  const wanted = normalize(query);
  if (!wanted) return [];
  const terms = wanted.split(' ');
  const scored: [score: number, index: number][] = [];
  topics.forEach(([title, sections], index) => {
    const name = normalize(title);
    const score = name === wanted ? 0 : name.startsWith(wanted) ? 1 : terms.every(term => name.includes(term)) ? 2
      : sections.some(([, label]) => { const text = normalize(label); return terms.every(term => text.includes(term)); }) ? 3 : -1;
    if (score >= 0) scored.push([score, index]);
  });
  return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, limit).map(([, index]) => topics[index]);
}

/**
 * Nave's sometimes files a topic's verses under another one: "Incarnation" only says "See Jesus", and its 65 verses
 * sit under "Jesus, The Christ" > "Incarnation Of" (Marius, Dec 20: "why there is no verse about incarnation?").
 * Cross-links also name a shortened title ("Jesus", "Zeal") that the index lists in full. So each link is pointed at
 * the full title, and a topic with no verses of its own borrows the linked topic's "<topic> Of" section and its items.
 */
export function linkTopics(topics: Topic[]): Topic[] {
  const byTitle = new Map(topics.map(topic => [topic[0], topic]));
  const byName = new Map<string, string[]>();
  for (const [title] of topics) {
    const name = normalize(title.split(',')[0]);
    byName.set(name, [...byName.get(name) ?? [], title]);
  }
  const resolve = (name: string) => byTitle.has(name) ? name : byName.get(normalize(name))?.length === 1 ? byName.get(normalize(name))![0] : name;
  return topics.map(([title, sections]) => {
    const linked = sections.map(([level, label, references, seeAlso]): TopicSection => [level, label, references, seeAlso.map(resolve)]);
    if (linked.some(([, , references]) => references.length)) return [title, linked];
    const own = normalize(title);
    for (const name of new Set(linked.flatMap(([, , , seeAlso]) => seeAlso))) {
      const target = byTitle.get(name)?.[1] ?? [];
      const start = target.findIndex(([level, label, references]) => level === 0 && references.length && [own, `${own} of`].includes(normalize(label)));
      if (start < 0) continue;
      let end = start + 1;
      while (end < target.length && target[end][0] > 0) end++;
      const borrowed = target.slice(start, end).map(([level, label, references, seeAlso], index): TopicSection =>
        [level, index ? label : '', references, seeAlso.map(resolve).filter(item => item !== title)]);
      return [title, [...borrowed, ...linked]];
    }
    return [title, linked];
  });
}

/** Reads BOOK.CHAPTER, BOOK.CHAPTER.VERSE, BOOK.CHAPTER.VERSE-VERSE or BOOK.CHAPTER.VERSE-CHAPTER.VERSE. */
export function topicReference(value: string, language = 'en'): { ref: VerseRef; label: string } | null {
  const match = /^([1-3]?[A-Z]{2,3})\.(\d+)(?:\.(\d+)(?:-(?:(\d+)\.)?(\d+))?)?$/.exec(value);
  if (!match || !bibleBooks.some(book => book.id === match[1])) return null;
  const [, book, chapter, verse, endChapter, endVerse] = match;
  const ref = { book, chapter: Number(chapter), verse: Number(verse ?? 1) };
  const start = referenceLabel(ref, language);
  const label = !verse ? start.replace(/:\d+$/, '') : !endVerse ? start : endChapter ? `${start}–${endChapter}:${endVerse}` : `${start}–${endVerse}`;
  return { ref, label };
}

export type TopicEntry = { label: string; references: string[] };
export type TopicGroup = TopicEntry & { kind: 'teaching' | 'examples'; items: TopicEntry[]; count: number };
export type TopicOutline = { groups: TopicGroup[]; related: string[]; count: number };

// Nave's labels read like an index ("General scriptures concerning", "Enjoined", "Instances Of Trial Of").
// Marius (Dec 11) wanted plain headings, so they are reworded and put in sentence case, and "… of" names the topic.
const properWords = new Set(['god', "god's", 'christ', "christ's", 'jesus', 'lord', "lord's", 'holy', 'spirit', 'ghost', 'israel', 'israelites', 'satan', 'jews', 'gentiles', 'sabbath', 'bible']);
const isTitleCase = (text: string) => text.split(/\s+/).filter(word => /^[a-z]/i.test(word)).every(word => /^[A-Z0-9]/.test(word));
const sentenceCase = (text: string) => text.split(' ').map((word, index) => index && !properWords.has(word.toLowerCase().replace(/[^a-z']/g, '')) ? word.toLowerCase() : word).join(' ');
const plainLabel = (label: string, topic: string) => {
  let text = label.trim().replace(/^0f /, 'Of ');
  if (!text || /^general scriptures concerning$/i.test(text) || /^unclassified scriptures relating to$/i.test(text)) return 'What the Bible says';
  if (/^enjoined$/i.test(text)) return 'Commanded';
  if (/^exemplified$/i.test(text)) return 'Lived out';
  if (/^instances of$/i.test(text)) return `Examples of ${topic.split(',')[0]}`;
  if (/\s/.test(text) && isTitleCase(text)) text = sentenceCase(text);
  text = text.replace(/^Instances of /i, 'Examples of ');
  return / of$/i.test(text) ? `${text} ${topic.split(',')[0]}` : text;
};

/**
 * One topic as a short contents page (Marius picked "contents, then drill in", Dec 11): each top-level entry becomes
 * a group with its own verses and its sub-entries, groups with nothing to read are left out, and every "see also"
 * is gathered once at the end as a related topic.
 */
export function topicOutline([title, sections]: Topic): TopicOutline {
  const groups: TopicGroup[] = [];
  const related: string[] = [];
  let current: TopicGroup | null = null;
  for (const [level, label, references, seeAlso] of sections) {
    for (const name of seeAlso) if (!related.includes(name)) related.push(name);
    // Some printed sub-entries were imported one level too high ("In the battle with the Canaanites" under the people
    // of faith). Inside an examples group, a top-level entry written as a sentence stays one of its people or events.
    const misplaced = level === 0 && current?.kind === 'examples' && !isTitleCase(label.trim());
    if ((level === 0 && !misplaced) || !current) {
      const text = plainLabel(level === 0 ? label : '', title);
      current = { label: text, references: level === 0 ? [...references] : [], items: [], count: 0, kind: /^(people|examples)\b/i.test(text) ? 'examples' : 'teaching' };
      groups.push(current);
      if (level === 0) continue;
    }
    // Entries with nothing to read ("See FAITH, TRIAL OF, below", a name heading a misplaced list) are left out.
    if (!references.length) continue;
    if (label.trim()) current.items.push({ label: label.trim(), references: [...references] });
    else current.references.push(...references);
  }
  const kept = groups.filter(group => (group.count = group.references.length + group.items.reduce((sum, item) => sum + item.references.length, 0)) > 0);
  // Two groups can end up with the same plain heading (e.g. two "What the Bible says"); merge them so the contents stay short.
  const merged: TopicGroup[] = [];
  for (const group of kept) {
    const same = merged.find(item => item.label === group.label);
    if (same) { same.references.push(...group.references); same.items.push(...group.items); same.count += group.count; }
    else merged.push(group);
  }
  return { groups: merged, related, count: merged.reduce((sum, group) => sum + group.count, 0) };
}

/** The verse text behind a topic reference: the verse or verses of its range in that chapter, or a whole chapter's opening verses. */
export function topicPassageText(bible: BibleText | undefined, value: string): string {
  const match = /^([1-3]?[A-Z]{2,3})\.(\d+)(?:\.(\d+)(?:-(?:(\d+)\.)?(\d+))?)?$/.exec(value);
  const verses = match ? bible?.books[match[1]]?.[Number(match[2])] : undefined;
  if (!match || !verses) return '';
  const [, , , start, endChapter, end] = match;
  const first = Number(start ?? 1);
  const last = !start ? first + 2 : endChapter ? Infinity : Number(end ?? first);
  return verses.filter(([number]) => number >= first && number <= last).slice(0, 6).map(([, text]) => text).join(' ');
}

/**
 * Topics shown on the Topics page before any search, grouped so they are easy to pick (Marius, Dec 14: "ang konti ng
 * pamimilian"). Titles are Nave's own; any title missing from the index is skipped. Everything else is under All topics A–Z.
 */
export const topicGroups: readonly (readonly [group: string, titles: readonly string[]])[] = [
  ['God and Jesus', ['God', 'Jesus, The Christ', 'Incarnation', 'Holy Spirit', 'Grace Of God', 'Love', 'Mercy', 'Lord', 'Word Of God', 'Promises', 'Covenant']],
  ['Salvation', ['Salvation', 'Faith', 'Repentance', 'Forgiveness', 'Redemption', 'Atonement', 'Justification', 'Sanctification', 'Resurrection', 'Heaven', 'Judgment', 'Gospel']],
  ['Worship and church', ['Worship', 'Praise', 'Music', 'Singing', 'Song', 'Thankfulness', 'Prayer', 'Fasting', "Lord's Supper", "Lord's Day", 'Baptism', 'Church', 'Unity', 'Fellowship', 'Pastor', 'Shepherd', 'Elder', 'Deacon', 'Tithes', 'Liberality']],
  ['Christian life', ['Obedience', 'Holiness', 'Righteousness', 'Wisdom', 'Knowledge', 'Humility', 'Self-Denial', 'Self-Control', 'Diligence', 'Courage', 'Zeal, Religious', 'Witness', 'Evangelism', 'Missions', 'Temptation', 'Sin']],
  ['Fruit and character', ['Joy', 'Peace', 'Patience', 'Kindness', 'Meekness', 'Gentleness', 'Compassion', 'Contentment', 'Truth', 'Honesty', 'Hope', 'Trust']],
  ['Family and friends', ['Marriage', 'Husband', 'Wife', 'Children', 'Parents', 'Family', 'Friendship', 'Widow', 'Old Age']],
  ['Hard times', ['Fear', 'Anxiety', 'Comfort', 'Suffering', 'Persecution', 'Sickness', 'Death', 'Anger', 'Pride', 'Envy', 'Money', 'Riches', 'Poor', 'Work']],
  ['Bible people', ['Abraham', 'Moses', 'David', 'Joseph', 'Daniel', 'Elijah', 'Ruth', 'Esther', 'Mary', 'Paul', 'Peter', 'John', 'Noah', 'Job', 'Solomon', 'Jonah', 'Gideon', 'Samuel', 'Hannah', 'Isaiah']],
];

/** Short chip label for a Nave title ("Zeal, Religious" -> "Zeal", "Jesus, The Christ" -> "Jesus"). */
export const topicChipLabel = (title: string) => title === 'Jesus, The Christ' ? 'Jesus' : title.replace(/, Religious$/, '');

/** All topic titles by first letter, A–Z, for browsing the whole index. */
export function topicsByLetter(titles: readonly string[]): [letter: string, titles: string[]][] {
  const byLetter = new Map<string, string[]>();
  for (const title of titles) {
    const letter = /^[a-z]/i.test(title) ? title[0].toUpperCase() : '#';
    byLetter.set(letter, [...byLetter.get(letter) ?? [], title]);
  }
  return [...byLetter.entries()].sort(([a], [b]) => a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b))
    .map(([letter, list]) => [letter, list.sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))]);
}

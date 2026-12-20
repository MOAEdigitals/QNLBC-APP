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
 * Category chips whose Nave entry is only a "See …" link (Marius, Dec 20: 11 chips opened empty). Nave's links there
 * lead to poor fits (Fear -> Cowardice, Comfort -> Afflictions), so these get hand-picked key verses first.
 */
const keyVerses: Record<string, string[]> = {
  Promises: ['2CO.1.20', '2PE.1.4', 'NUM.23.19', 'JOS.21.45', 'ISA.41.10', 'JER.29.11', 'ROM.8.28', 'PHP.4.19', 'MAT.11.28-30', 'JHN.14.1-3', 'HEB.13.5', '1JN.1.9', 'MAT.28.20', 'PSA.37.4', 'ISA.40.31', 'LAM.3.22-23', 'HEB.10.23'],
  Singing: ['EXO.15.1-2', '2CH.20.21-22', 'PSA.40.3', 'PSA.95.1-2', 'PSA.96.1-2', 'PSA.100.1-2', 'PSA.104.33', 'PSA.147.1', 'ZEP.3.17', 'MAT.26.30', 'ACT.16.25', '1CO.14.15', 'EPH.5.19', 'COL.3.16', 'JAS.5.13', 'REV.5.9', 'REV.15.3'],
  "Lord's Supper": ['MAT.26.26-30', 'MRK.14.22-25', 'LUK.22.14-20', 'ACT.2.42', 'ACT.20.7', '1CO.10.16-17', '1CO.11.23-34'],
  "Lord's Day": ['PSA.118.24', 'MAT.28.1', 'MRK.16.2', 'MRK.16.9', 'LUK.24.1', 'JHN.20.1', 'JHN.20.19', 'JHN.20.26', 'ACT.20.7', '1CO.16.2', 'HEB.10.25', 'REV.1.10'],
  Evangelism: ['PRO.11.30', 'ISA.52.7', 'MAT.5.14-16', 'MAT.9.37-38', 'MAT.28.18-20', 'MRK.16.15', 'LUK.19.10', 'JHN.4.35-36', 'ACT.1.8', 'ACT.8.4', 'ROM.1.16', 'ROM.10.13-15', '2CO.5.18-20', 'COL.4.5-6', '2TI.4.2', '2TI.4.5', '1PE.3.15'],
  Trust: ['PSA.9.10', 'PSA.20.7', 'PSA.28.7', 'PSA.37.3-5', 'PSA.56.3-4', 'PSA.62.8', 'PSA.91.2', 'PSA.118.8', 'PSA.125.1', 'PRO.3.5-6', 'ISA.12.2', 'ISA.26.3-4', 'JER.17.7-8', 'NAM.1.7', 'ROM.15.13'],
  Fear: ['DEU.31.6', 'JOS.1.9', 'PSA.23.4', 'PSA.27.1', 'PSA.34.4', 'PSA.46.1-3', 'PSA.56.3-4', 'PSA.118.6', 'PRO.29.25', 'ISA.41.10', 'ISA.43.1-2', 'MAT.10.28-31', 'LUK.12.32', 'JHN.14.27', 'ROM.8.15', '2TI.1.7', 'HEB.13.6', '1JN.4.18'],
  Anxiety: ['PSA.55.22', 'PSA.94.19', 'PSA.139.23-24', 'PRO.12.25', 'ISA.26.3', 'MAT.6.25-34', 'MAT.11.28-30', 'LUK.10.41-42', 'LUK.12.22-26', 'JHN.14.27', 'PHP.4.6-7', '1PE.5.7'],
  Comfort: ['PSA.23.4', 'PSA.34.18', 'PSA.119.50', 'PSA.119.76', 'PSA.147.3', 'ISA.40.1', 'ISA.51.12', 'ISA.66.13', 'MAT.5.4', 'JHN.14.1-3', 'JHN.14.16-18', 'ROM.15.4', '2CO.1.3-4', '1TH.4.18', '2TH.2.16-17', 'REV.21.4'],
  Sickness: ['EXO.15.26', '2KI.20.1-5', 'PSA.6.2', 'PSA.41.3', 'PSA.103.2-3', 'PRO.17.22', 'JER.17.14', 'JER.30.17', 'MAT.4.23', 'MRK.5.34', '2CO.12.7-10', 'JAS.5.14-16'],
  Work: ['GEN.2.15', 'EXO.20.9', 'PSA.90.17', 'PRO.6.6-11', 'PRO.12.11', 'PRO.13.4', 'PRO.14.23', 'PRO.16.3', 'PRO.22.29', 'ECC.2.24', 'ECC.9.10', '1CO.15.58', 'EPH.4.28', 'COL.3.23-24', '1TH.4.11-12', '2TH.3.10-12'],
};

/**
 * We are a fundamental Baptist church (Marius, Dec 20): the Lord's Supper is not called the Eucharist. Nave's keeps
 * its verses under "Eucharist (The Lord's Supper)", so they move into "Lord's Supper" and the Eucharist title goes.
 */
const topicMerges: readonly (readonly [from: string, into: string])[] = [["Eucharist (The Lord's Supper)", "Lord's Supper"]];
function mergeTopics(topics: Topic[]): Topic[] {
  const moved = new Map(topicMerges.map(([from, into]) => [into, topics.find(([title]) => title === from)?.[1] ?? []]));
  return topics.filter(([title]) => !topicMerges.some(([from]) => from === title))
    .map(([title, sections]) => moved.has(title) ? [title, [...moved.get(title)!, ...sections]] : [title, sections]);
}

/**
 * Nave's sometimes files a topic's verses under another one: "Incarnation" only says "See Jesus", and its 65 verses
 * sit under "Jesus, The Christ" > "Incarnation Of" (Marius, Dec 20: "why there is no verse about incarnation?").
 * Cross-links also name a shortened title ("Jesus", "Zeal") that the index lists in full. So each link is pointed at
 * the full title, and a topic with no verses of its own borrows the linked topic's "<topic> Of" section and its items.
 */
export function linkTopics(source: Topic[]): Topic[] {
  const topics = mergeTopics(source);
  const byTitle = new Map(topics.map(topic => [topic[0], topic]));
  // A title is also found by its first part ("Zeal" for "Zeal, Religious"), without a note in brackets ("Eucharist"
  // for "Eucharist (The Lord's Supper)") and by its first word in singular or plural ("Affliction" for "Afflictions
  // And Adversities", "Ministers" for "Minister, A Sacred Teacher"), as long as only one title fits.
  const byName = new Map<string, Set<string>>();
  const add = (key: string, title: string) => { if (key) byName.set(key, (byName.get(key) ?? new Set()).add(title)); };
  for (const [title] of topics) {
    const name = normalize(title.split(',')[0].replace(/\s*\(.*\)\s*$/, ''));
    add(name, title);
    const first = name.split(' ')[0];
    if (first !== name) add(`~${first}`, title);
  }
  const unique = (key: string) => { const found = byName.get(key); return found?.size === 1 ? [...found][0] : undefined; };
  const resolve = (name: string) => {
    if (byTitle.has(name)) return name;
    if (topicMerges.some(([from]) => normalize(from).startsWith(normalize(name)))) return topicMerges.find(([from]) => normalize(from).startsWith(normalize(name)))![1];
    const key = normalize(name);
    const singular = key.replace(/s$/, '');
    return unique(key) ?? unique(`${key}s`) ?? (singular !== key ? unique(singular) : undefined)
      ?? (key.includes(' ') ? undefined : unique(`~${key}`) ?? unique(`~${key}s`) ?? unique(`~${singular}`)) ?? name;
  };
  return topics.map(([title, sections]) => {
    const linked = sections.map(([level, label, references, seeAlso]): TopicSection => [level, label, references, seeAlso.map(resolve).filter(item => item !== title)]);
    const key = keyVerses[title];
    if (key) linked.unshift([0, 'Key verses', key, []]);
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

import extraReadingPlans from './extraReadingPlans.json' with { type: 'json' };
import { referenceLabel } from './model.ts';

type Reading = [title: string, book: string, chapter: number, first?: number, last?: number];
export type PlanPassage = { book: string; startChapter: number; endChapter: number; startVerse?: number; endVerse?: number };
type Plan = { id: string; name: string; description?: string; days: { title: string; passages: PlanPassage[] }[] };

const originalPlans: { id: string; name: string; readings: Reading[] }[] = [
  {
    id: 'john', name: '21 Days in John', readings: [
      ['The Word Became Flesh', 'JHN', 1], ['The Wedding at Cana', 'JHN', 2],
      ['Jesus and Nicodemus', 'JHN', 3], ['The Woman at the Well', 'JHN', 4],
      ['Healing at Bethesda', 'JHN', 5], ['Jesus, the Bread of Life', 'JHN', 6],
      ['Rivers of Living Water', 'JHN', 7], ['The Light of the World', 'JHN', 8],
      ['The Man Born Blind', 'JHN', 9], ['The Good Shepherd', 'JHN', 10],
      ['Jesus Raises Lazarus', 'JHN', 11], ['The Anointing at Bethany', 'JHN', 12],
      ['Jesus Washes the Disciples’ Feet', 'JHN', 13], ['The Way, the Truth, and the Life', 'JHN', 14],
      ['The True Vine', 'JHN', 15], ['The Promise of the Comforter', 'JHN', 16],
      ['Jesus Prays for His Disciples', 'JHN', 17], ['Jesus Is Arrested and Tried', 'JHN', 18],
      ['The Crucifixion and Burial', 'JHN', 19], ['The Empty Tomb', 'JHN', 20],
      ['Jesus Restores Peter', 'JHN', 21],
    ],
  },
  {
    id: 'psalms', name: '7 Psalms for Prayer', readings: [
      ['The Lord Is My Shepherd', 'PSA', 23], ['The Lord Is My Light', 'PSA', 27],
      ['God Is Our Refuge', 'PSA', 46], ['Create in Me a Clean Heart', 'PSA', 51],
      ['Under the Shadow of the Almighty', 'PSA', 91], ['Bless the Lord, O My Soul', 'PSA', 103],
      ['My Help Comes From the Lord', 'PSA', 121],
    ],
  },
  {
    id: 'parables', name: 'Parables of Jesus', readings: [
      ['Parable of the Sower', 'MAT', 13, 1, 23], ['Parable of the Mustard Seed', 'MAT', 13, 31, 32],
      ['Parable of the Unforgiving Servant', 'MAT', 18, 21, 35], ['Parable of the Good Samaritan', 'LUK', 10, 25, 37],
      ['Parable of the Lost Sheep', 'LUK', 15, 1, 7], ['Parable of the Lost Coin', 'LUK', 15, 8, 10],
      ['Parable of the Prodigal Son', 'LUK', 15, 11, 32], ['Parable of the Persistent Widow', 'LUK', 18, 1, 8],
      ['Parable of the Pharisee and the Publican', 'LUK', 18, 9, 14], ['Parable of the Talents', 'MAT', 25, 14, 30],
    ],
  },
  {
    id: 'seven-words', name: 'The Seven Last Words of Jesus Christ', readings: [
      ['Father, Forgive Them', 'LUK', 23, 34], ['Today You Will Be With Me in Paradise', 'LUK', 23, 43],
      ['Behold Your Son, Behold Your Mother', 'JHN', 19, 26, 27], ['My God, Why Have You Forsaken Me?', 'MAT', 27, 46],
      ['I Thirst', 'JHN', 19, 28], ['It Is Finished', 'JHN', 19, 30],
      ['Into Your Hands I Commit My Spirit', 'LUK', 23, 46],
    ],
  },
  {
    id: 'joseph', name: 'Joseph: The Full Story', readings: [
      ['Joseph’s Dreams and His Brothers', 'GEN', 37], ['Joseph in Potiphar’s House', 'GEN', 39],
      ['Dreams in Prison', 'GEN', 40], ['Joseph Interprets Pharaoh’s Dreams', 'GEN', 41],
      ['Joseph’s Brothers Go to Egypt', 'GEN', 42], ['Benjamin Goes to Egypt', 'GEN', 43],
      ['Judah Pleads for Benjamin', 'GEN', 44], ['Joseph Reveals His Identity', 'GEN', 45],
      ['Jacob Goes to Egypt', 'GEN', 46], ['God Meant It for Good', 'GEN', 50, 15, 26],
    ],
  },
  {
    id: 'moses', name: 'Moses: The Full Story', readings: [
      ['Moses Is Rescued From the Nile', 'EXO', 2, 1, 10], ['God Speaks From the Burning Bush', 'EXO', 3],
      ['Moses and Aaron Before Pharaoh', 'EXO', 5], ['The First Passover', 'EXO', 12, 1, 30],
      ['Israel Crosses the Red Sea', 'EXO', 14], ['Bread From Heaven', 'EXO', 16],
      ['The Ten Commandments', 'EXO', 20, 1, 21],
    ],
  },
  {
    id: 'ruth', name: 'Ruth: The Full Story', readings: [
      ['Ruth Stays With Naomi', 'RUT', 1], ['Ruth Meets Boaz', 'RUT', 2],
      ['Ruth Asks Boaz to Redeem', 'RUT', 3], ['Boaz Marries Ruth', 'RUT', 4],
    ],
  },
  {
    id: 'daniel', name: 'Daniel: The Full Story', readings: [
      ['Daniel Chooses Faithfulness', 'DAN', 1], ['Daniel Explains the King’s Dream', 'DAN', 2],
      ['Three Friends in the Fiery Furnace', 'DAN', 3], ['The King Is Humbled', 'DAN', 4],
      ['The Writing on the Wall', 'DAN', 5], ['Daniel in the Lions’ Den', 'DAN', 6],
    ],
  },
  {
    id: 'jonah', name: 'Jonah: The Full Story', readings: [
      ['Jonah Runs From God', 'JON', 1], ['Jonah Prays Inside the Fish', 'JON', 2],
      ['Nineveh Repents', 'JON', 3], ['God Shows Compassion', 'JON', 4],
    ],
  },
  {
    id: 'david', name: 'David: The Full Story', readings: [
      ['Samuel Anoints David', '1SA', 16], ['David and Goliath', '1SA', 17],
      ['David and Jonathan’s Friendship', '1SA', 20], ['David Spares Saul', '1SA', 24],
      ['David Becomes King Over Israel', '2SA', 5, 1, 12], ['God’s Promise to David', '2SA', 7, 1, 17],
      ['Nathan Confronts David', '2SA', 12, 1, 15],
    ],
  },
  {
    id: 'acts', name: 'The Early Church in Acts', readings: [
      ['Jesus Ascends and Sends His Witnesses', 'ACT', 1, 1, 11], ['The Day of Pentecost', 'ACT', 2],
      ['The Church Prays for Boldness', 'ACT', 4, 23, 37], ['Philip and the Ethiopian', 'ACT', 8, 26, 40],
      ['Saul Meets Jesus', 'ACT', 9, 1, 22], ['Peter Visits Cornelius', 'ACT', 10, 24, 48],
      ['Paul and Silas in Prison', 'ACT', 16, 16, 40],
    ],
  },
  {
    id: 'prayer', name: 'Learning to Pray', readings: [
      ['Jesus Teaches His Disciples to Pray', 'MAT', 6, 5, 15], ['Ask, Seek, and Knock', 'LUK', 11, 5, 13],
      ['Hannah Pours Out Her Heart', '1SA', 1, 9, 20], ['Daniel Prays for His People', 'DAN', 9, 3, 19],
      ['Prayer and the Peace of God', 'PHP', 4, 4, 9], ['Pray Without Ceasing', '1TH', 5, 16, 24],
      ['Praying for One Another', 'JAS', 5, 13, 18],
    ],
  },
];

export const readingPlans: Plan[] = [
  ...originalPlans.map(({ id, name, readings }) => ({ id, name, days: readings.map(([title, book, chapter, first, last]) => ({
    title, passages: [{ book, startChapter: chapter, endChapter: chapter, startVerse: first, endVerse: last }],
  })) })),
  ...extraReadingPlans,
];

// The same reading can sit in more than one plan (Ruth in Major Figures and Women of the Bible, Isaiah in both prophet
// plans...). Plans stay separate, but a day checked in one is checked in every plan with exactly the same passages
// (Marius, Dec 10). Matching on passages, not names, keeps different people with one name (the two Josephs) apart.
const passageKey = (passages: PlanPassage[]) => passages.map(({ book, startChapter, endChapter, startVerse, endVerse }) =>
  `${book}.${startChapter}.${startVerse ?? ''}-${endChapter}.${endVerse ?? ''}`).join(';');
const daysByPassage = new Map<string, [planId: string, day: number][]>();
for (const plan of readingPlans) plan.days.forEach((day, index) => {
  const key = passageKey(day.passages);
  daysByPassage.set(key, [...daysByPassage.get(key) ?? [], [plan.id, index]]);
});
/** Every plan day with the same passages as this one, itself included. */
export function linkedPlanDays(planId: string, day: number): [planId: string, day: number][] {
  const plan = readingPlans.find(item => item.id === planId);
  return plan?.days[day] ? daysByPassage.get(passageKey(plan.days[day].passages)) ?? [[planId, day]] : [[planId, day]];
}
/** Check or uncheck a day, and the same reading in every other plan. */
export function setPlanDay(progress: Record<string, number[]>, planId: string, day: number, done: boolean) {
  const next = { ...progress };
  for (const [id, index] of linkedPlanDays(planId, day)) {
    const days = (next[id] ?? []).filter(item => item !== index);
    next[id] = done ? [...days, index] : days;
  }
  return next;
}
function shareLinkedDays(progress: Record<string, number[]>) {
  let next = progress;
  for (const [id, days] of Object.entries(progress)) for (const day of days) {
    if (linkedPlanDays(id, day).some(([other, index]) => !next[other]?.includes(index))) next = setPlanDay(next, id, day, true);
  }
  return next;
}

export function upgradePlanProgress(progress: Record<string, number[]>) {
  return shareLinkedDays(upgradeMiracles(progress));
}
function upgradeMiracles(progress: Record<string, number[]>) {
  if (progress['miracles-of-jesus'] || !Array.isArray(progress.miracles)) return progress;
  // Only transfer days whose full passage matches the old reading.
  const matchingDays = [[0, 0], [1, 11], [4, 15], [5, 24]];
  return { ...progress, 'miracles-of-jesus': matchingDays.filter(([oldDay]) => progress.miracles.includes(oldDay)).map(([, newDay]) => newDay) };
}

/** The next unread day of the started plan with the most progress (Profile's Continue reading). */
export function nextPlanReading(progress: Record<string, number[]>) {
  const started = readingPlans
    .map(plan => ({ plan, done: new Set(progress[plan.id] ?? []) }))
    .filter(({ plan, done }) => done.size > 0 && done.size < plan.days.length)
    .sort((a, b) => b.done.size - a.done.size);
  const first = started[0];
  if (!first) return null;
  const dayIndex = first.plan.days.findIndex((_, index) => !first.done.has(index));
  const day = first.plan.days[dayIndex];
  return { planId: first.plan.id, planName: first.plan.name, dayIndex, title: day.title, passage: day.passages[0], done: first.done.size, total: first.plan.days.length };
}

/** How many reading plans have every day checked. */
export function finishedPlans(progress: Record<string, number[]>) {
  return readingPlans.filter(plan => new Set(progress[plan.id] ?? []).size >= plan.days.length).length;
}

export const readingPlanStorageKey = (userId: string) => `qnlbc-bible-plans:${userId}`;

export function passageLabel({ book, startChapter, endChapter, startVerse, endVerse }: PlanPassage, language: string) {
  const start = referenceLabel({ book, chapter: startChapter, verse: startVerse ?? 1 }, language);
  if (startVerse === undefined && endVerse === undefined) {
    const chapter = start.replace(/:1$/, '');
    return startChapter === endChapter ? chapter : `${chapter}–${endChapter}`;
  }
  if (startChapter !== endChapter) return `${start}–${endChapter}${endVerse ? `:${endVerse}` : ''}`;
  return endVerse && endVerse !== startVerse ? `${start}–${endVerse}` : start;
}


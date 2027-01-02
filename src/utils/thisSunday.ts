import type { AnniversaryCelebrant, BirthdayCelebrant, Setlist } from '../types';
import { isAnniversaryRecognitionWeek, isBirthdayRecognitionWeek } from './dateUtils.ts';

/** Today if it is Sunday, otherwise the coming Sunday. `today` is a YYYY-MM-DD calendar date. */
export function upcomingSunday(today: string): string {
  const [year, month, day] = today.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + (7 - date.getUTCDay()) % 7);
  return date.toISOString().slice(0, 10);
}

/** That Sunday's main setlist: a Sunday-service setlist first, then any setlist on that date. */
export function sundaySetlist(setlists: Setlist[], sunday: string): Setlist | undefined {
  const onDate = setlists.filter(item => (item.date || item.service_date) === sunday);
  return onDate.find(item => !item.type || item.type === 'sunday') ?? onDate[0];
}

const splitNames = (value?: string) => (value || '').split(/,|&|\/|\band\b/i).map(name => name.trim().toLocaleLowerCase()).filter(Boolean);

/** The roles a person holds in a setlist, matched by their display name or username. */
export function setlistRoles(setlist: Setlist, names: Array<string | undefined>): string[] {
  const mine = new Set(names.map(name => name?.trim().toLocaleLowerCase()).filter(Boolean));
  if (!mine.size) return [];
  const roles: Array<[string, string | undefined]> = [
    ['Presider', setlist.presider],
    ['Sunday School song leader', setlist.sundaySchool?.songLeader],
    ['Worship song leader', setlist.worshipService?.songLeader],
    ['Program song leader', setlist.program?.songLeader],
  ];
  return roles.filter(([, value]) => splitNames(value).some(name => mine.has(name))).map(([role]) => role);
}

export interface SetlistDuty { setlistId: string; date: string; roles: string[]; label: string }
const SETLIST_LABEL: Record<string, string> = { prayer_meeting: 'Prayer meeting', fellowship: 'Fellowship', event: 'Event' };

/** The service's name for a duty row. Empty for an ordinary Sunday service, since the row's date already says Sunday. */
function dutyLabel(setlist: Setlist): string {
  const type = setlist.type || 'sunday';
  const title = setlist.title?.trim() || '';
  if (type === 'sunday' && (!title || /^sunday service$/i.test(title))) return '';
  return title || SETLIST_LABEL[type] || 'Setlist';
}

/** The person's own setlist assignments (presider or song leader) from today on, soonest first. */
export function setlistDuties(setlists: Setlist[], names: Array<string | undefined>, today: string): SetlistDuty[] {
  return setlists
    .map(setlist => ({ setlist, date: setlist.date || setlist.service_date || '' }))
    .filter(({ date }) => date >= today)
    .map(({ setlist, date }) => ({ setlistId: setlist.id, date, roles: setlistRoles(setlist, names), label: dutyLabel(setlist) }))
    .filter(duty => duty.roles.length)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Birthdays and anniversaries recognized this Sunday (the same Thursday to Wednesday window as Celebrants). */
export function weekCelebrants(birthdays: BirthdayCelebrant[], anniversaries: AnniversaryCelebrant[], now = new Date()) {
  return {
    birthdays: birthdays.filter(item => isBirthdayRecognitionWeek(item.birthDate || item.birth_date || '', now)),
    anniversaries: anniversaries.filter(item => isAnniversaryRecognitionWeek(item.anniversaryDate || item.anniversary_date || '', now)),
  };
}

/** Short list of names for a line of text: "Ana, Ben and 2 more". */
export function namesPreview(names: string[], max = 2): string {
  if (names.length <= max) return names.join(' and ');
  return `${names.slice(0, max).join(', ')} and ${names.length - max} more`;
}

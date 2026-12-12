import type { AssignmentNotification } from '../services/assignmentNotifications';
import { philippineDate, serviceEnd } from './serviceCompletion.ts';

const assignmentRoles: Record<string, string> = {
  presider: 'Presider', sunday_school: 'Sunday School Song Leader',
  worship: 'Worship Song Leader', program: 'Song Leader',
};
const dateLabel = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric' });

export function notificationDone(item: AssignmentNotification, now = Date.now()) {
  if (item.completed_at) return true;
  if (item.kind === 'practice' && item.service_date) {
    const sentDay = philippineDate(new Date(item.created_at));
    if (sentDay < item.service_date && sentDay < philippineDate(now)) return true;
  }
  if (item.expires_at) return Date.parse(item.expires_at) <= now;
  if (item.kind === 'announcement') return Date.parse(item.created_at) + 7 * 86400000 <= now;
  if (!item.service_date || item.kind === 'missing_lyrics') return false;
  return serviceEnd(item.service_date, item.source_title || item.title) <= now;
}

// Since Dec 2026 the server writes the final wording for these reminders, with
// the date and time in the body. Show it as written, except that a day-before
// card read on the day itself says "today".
const currentTitle = /^(?:(?:Today|Tomorrow|Coming up|Lyrics needed): |You[’']re (?:serving today!|singing backup|a backup singer |on the setlist on ))|\s(?:today|tomorrow|on \w{3}, \w{3} \d{1,2})$/;
function currentCopy(item: AssignmentNotification, today: boolean): { title: string; body: string } | null {
  if (!['event', 'practice', 'backup_setlist', 'missing_lyrics'].includes(item.kind)) return null;
  if (!currentTitle.test(item.title) && !(item.kind === 'practice' && / · Sunday Service\b/.test(item.body))) return null;
  if (!today || item.kind === 'practice' || item.kind === 'backup_setlist') return { title: item.title, body: item.body };
  return {
    title: item.title.replace(/^Tomorrow: /, 'Today: ').replace(/ tomorrow$/, ' today'),
    body: item.body.replace(/^Performance is tomorrow/, 'Performance is today'),
  };
}

export function notificationCopy(item: AssignmentNotification, now: Date): { title: string; body: string; emphasis?: string } {
  const eventDate = item.service_date;
  const today = eventDate === philippineDate(now);
  const tomorrow = eventDate === philippineDate(now.getTime() + 86400000);
  const parsed = eventDate ? new Date(eventDate + 'T12:00:00+08:00') : null;
  const date = parsed && Number.isFinite(parsed.getTime()) ? dateLabel.format(parsed) : '';
  const when = today ? 'today' : tomorrow ? 'tomorrow' : date ? 'on ' + date : '';
  const body = item.body.replace(/(?:^|(?<=[.!?\n]))\s*(?:tap|touch|click)(?: here)? to (?:view|see|open|check)(?: (?:the|your|this))? set\s*list[.!]?\s*$/i, '').trim();
  const role = (item.slot ? assignmentRoles[item.slot] : undefined)
    ?? /^(?:New assignment|Assignment updated|Assignment removed|Assignment reminder):\s*(.+)$/i.exec(item.title)?.[1]
    ?? /(?:assigned as|setlist as)\s+(.+?)(?:\s+(?:on|for)\s+|[.!]?$)/i.exec(body)?.[1]?.trim();
  if (item.kind === 'announcement' || item.kind === 'bible_verse') return { title: item.title, body };
  const stored = currentCopy(item, today);
  if (stored) return stored;
  if (item.kind === 'practice' && item.service_date) {
    const sentDay = philippineDate(new Date(item.created_at));
    if (sentDay < item.service_date && sentDay < philippineDate(now)) return {
      title: 'Setlist reminder',
      body: [role, date].filter(Boolean).join(' · ') || body,
    };
  }
  if (item.kind === 'practice' && (today || item.title === 'Setlist reminder')) {
    const assignedRole = role ?? /^You(?: are|[’']re) the (.+?) today\.$/i.exec(body)?.[1];
    return {
      title: 'Setlist reminder',
      body: assignedRole
        ? today ? `You’re the ${assignedRole} today.` : `You were assigned as ${assignedRole}${when ? ' ' + when : ''}.`
        : today ? 'You are on today’s setlist.' : body,
    };
  }
  if (item.kind === 'assigned' || item.kind === 'practice') return {
    title: today ? 'You’re on today’s setlist!' : tomorrow ? 'You’re on tomorrow’s setlist!' : 'You’re on the setlist!',
    body: [role, today || tomorrow ? '' : date, item.kind === 'assigned' && /song leader/i.test(role || '') ? 'Listen and rehearse.' : ''].filter(Boolean).join(' · ') || 'See the setlist for your assignment.',
  };
  if (item.kind === 'updated') return { title: 'Your setlist date changed', body: [role, when].filter(Boolean).join(' · ') || 'Check the setlist for the latest schedule.' };
  if (item.kind === 'removed') return {
    title: 'Setlist assignment removed',
    body: ['You’re no longer', role ? 'assigned as ' + role : 'on the setlist', when].filter(Boolean).join(' '),
  };
  if (item.kind === 'backup_setlist') return {
    title: 'Setlist ready for practice',
    body: `You’re a backup singer${when ? ' ' + when : ''}. Listen and rehearse`,
  };
  if (item.kind === 'missing_lyrics') return {
    title: 'Lyrics needed',
    body: `Please add lyrics for ${item.source_title || 'the performer'}’s song number.${when ? ' Performance is ' + when + '.' : ''}`,
  };

  const legacy = /^(?:Service reminder|Event reminder|Birthday reminder|Birthday today|Anniversary reminder|Recognition reminder):\s*(.+)$/i.exec(item.title)?.[1];
  const cleanTitle = item.title.replace(/ is (?:today|tomorrow)!?$/i, '').replace(/^It[’']s\s+/i, '').replace(/ today!?$/i, '');
  const name = item.source_title || legacy || cleanTitle;
  if (item.kind === 'event') {
    const time = /\bat (\d{1,2}(?::\d{2})?\s*[AP]M)[.!]?$/i.exec(body)?.[1];
    const schedule = [when, time && 'at ' + time].filter(Boolean).join(' ');
    return { title: name, body: schedule ? schedule[0].toUpperCase() + schedule.slice(1) + '.' : body || 'See Activities for the schedule.' };
  }
  if (item.kind === 'birthday') {
    const birthdayName = name.replace(/[’']s birthday!?$/i, '');
    const birthdayWhen = today ? ' today' : tomorrow ? ' tomorrow' : date ? ' on ' + date : '';
    return { title: 'It’s ' + birthdayName + '’s birthday' + birthdayWhen + '!', body: 'Let’s wish them a blessed birthday!', emphasis: birthdayName };
  }
  if (item.kind === 'anniversary') {
    const wedding = /Wedding anniversary/i.test(body);
    const title = wedding && !/wedding anniversary/i.test(name) ? name + '’s wedding anniversary' : name;
    const anniversaryWhen = today ? ' today' : tomorrow ? ' tomorrow' : date ? ' on ' + date : '';
    return { title: (wedding ? 'It’s ' : '') + title + (wedding ? anniversaryWhen : ' is' + anniversaryWhen) + '!', body: wedding ? 'Let’s wish them a blessed wedding anniversary!' : 'Let’s give thanks together!', emphasis: name };
  }
  if (item.kind === 'recognition') {
    const achievement = /\s—\s(.+) on .+\.$/.exec(body)?.[1]
      || /Let[’']s celebrate (.+)!$/i.exec(body)?.[1]
      || /^Recognized for (.+)\. Let[’']s celebrate!$/i.exec(body)?.[1];
    return { title: /^Congratulations/i.test(name) ? name : 'Congratulations, ' + name + '!', body: achievement ? 'Recognized for ' + achievement : body || 'See Special Recognitions for details.' };
  }
  return { title: item.title, body };
}

export function notificationPreview(copy: { title: string; body: string }) {
  let body = copy.body.replace(/\s+/g, ' ').trim();
  const title = copy.title.replace(/[.!]+$/, '').trim();
  if (body.toLowerCase().startsWith(title.toLowerCase())) body = body.slice(title.length).replace(/^[\s:—–.!-]+/, '');
  if (!body) return '';
  const chars = Array.from(body);
  if (chars.length <= 110) return body;
  const excerpt = chars.slice(0, 110).join('');
  const boundary = excerpt.lastIndexOf(' ');
  return (boundary > 80 ? excerpt.slice(0, boundary) : excerpt) + '…';
}

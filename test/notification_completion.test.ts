import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceCompleted, philippineDate } from '../src/utils/serviceCompletion.ts';
import { notificationCopy, notificationDone } from '../src/utils/notificationPresentation.ts';
import type { AssignmentNotification } from '../src/services/assignmentNotifications.ts';

test('service completion uses Philippine time at noon, 8 PM and 7 PM, including edited setlist titles', () => {
  for (const [title, type, hour] of [['Sunday Service','sunday',12], ['Custom prayer title','prayer_meeting',20], ['Song Leaders & Choir Practice','',19]] as const) {
    const cutoff = Date.parse(`2026-11-22T${hour}:00:00+08:00`);
    assert.equal(serviceCompleted('2026-11-22',title,cutoff-1,type),false);
    assert.equal(serviceCompleted('2026-11-22',title,cutoff,type),true);
  }
  assert.equal(philippineDate(Date.parse('2026-11-21T18:00:00Z')),'2026-11-22');
});

const item = (override: Partial<AssignmentNotification> = {}): AssignmentNotification => ({
  id:'one',user_id:'user',setlist_id:null,kind:'event',title:'Service reminder: Sunday Service',
  body:'Sunday Service is on November 22 at 10 AM.',service_date:'2026-11-22',read_at:null,
  created_at:'2026-11-21T00:00:00Z',source_title:'Sunday Service',...override,
});
test('Activity copy shows an event heading and a short schedule message', () => {
  assert.deepEqual(notificationCopy(item(),new Date('2026-11-22T09:00:00+08:00')), {title:'Sunday Service',body:'Today at 10 AM.'});
  assert.deepEqual(notificationCopy(item(),new Date('2026-11-21T09:00:00+08:00')), {title:'Sunday Service',body:'Tomorrow at 10 AM.'});
  assert.deepEqual(notificationCopy(item({body:''}),new Date('2026-11-22T09:00:00+08:00')), {title:'Sunday Service',body:'Today.'});
  assert.deepEqual(notificationCopy(item({body:'Sunday Service is scheduled today at 10:00 AM.'}),new Date('2026-11-23T09:00:00+08:00')), {title:'Sunday Service',body:'On Nov 22, 2026 at 10:00 AM.'});
  assert.deepEqual(notificationCopy(item({kind:'assigned',title:'You’re on today’s setlist!',body:'You’re assigned as Presider.'}),new Date('2026-11-22T09:00:00+08:00')), {title:'You’re on today’s setlist!',body:'Presider'});
});
test('Done is distinct from read and keeps the card available after the event ends', () => {
  const unread=item();
  assert.equal(notificationDone(unread,Date.parse('2026-11-22T11:59:59+08:00')),false);
  assert.equal(notificationDone(unread,Date.parse('2026-11-22T12:00:00+08:00')),true);
  assert.equal(unread.read_at,null);
  assert.equal(notificationDone(item({kind:'announcement',service_date:null}),Date.parse('2026-11-22T01:00:00Z')),false);
  assert.equal(notificationDone(item({completed_at:'2026-11-22T01:00:00Z'})),true);
});

test('announcements expire after exactly seven days unless completed earlier', () => {
  const announcement=item({kind:'announcement',service_date:null,created_at:'2026-11-22T00:00:00Z'});
  assert.equal(notificationDone(announcement,Date.parse('2026-11-28T23:59:59Z')),false);
  assert.equal(notificationDone(announcement,Date.parse('2026-11-29T00:00:00Z')),true);
  assert.equal(notificationDone({...announcement,completed_at:'2026-11-22T01:00:00Z'},Date.parse('2026-11-22T01:00:00Z')),true);
});

test('first song leader assignment invites rehearsal; presiders and reminders do not', () => {
  const now = new Date('2026-11-22T09:00:00+08:00');
  const copy = notificationCopy(item({kind:'assigned', title:'You’re on today’s setlist!',body:'You’re assigned as Worship Song Leader.'}),now);
  assert.equal(copy.body,'Worship Song Leader · Listen and rehearse.');
  assert.doesNotMatch(notificationCopy(item({kind:'practice',title:'Assignment reminder: Song Leader'}),now).body,/rehearse/);
  assert.doesNotMatch(notificationCopy(item({kind:'assigned',title:'New assignment: Presider'}),now).body,/rehearse/);
});

test('missing lyrics identifies the performer instead of requiring a song title', () => {
  const copy = notificationCopy(item({kind:'missing_lyrics',source_title:'Youth Choir'}),new Date('2026-11-22T09:00:00+08:00'));
  assert.deepEqual(copy,{title:'Lyrics needed',body:'Please add lyrics for Youth Choir’s song number. Performance is today.'});
});

test('birthday uses a short heading and a separate greeting', () => {
  const copy=notificationCopy(item({kind:'birthday',source_title:'Sis Joy'}),new Date('2026-11-22T09:00:00+08:00'));
  assert.deepEqual(copy,{title:'It’s Sis Joy’s birthday today!',body:'Let’s wish them a blessed birthday!',emphasis:'Sis Joy'});
  const old=notificationCopy(item({kind:'birthday',source_title:'Sis Joy'}),new Date('2026-11-23T09:00:00+08:00'));
  assert.doesNotMatch(old.title,/today/,'an older birthday card never calls its past event today');
});

test('same-day setlist reminders give the recipient’s role under a short heading', () => {
  const today = new Date('2026-11-22T09:00:00+08:00');
  const expected = {title:'Setlist reminder',body:'You’re the Worship Song Leader today.'};
  const created_at = '2026-11-22T00:00:00Z';
  assert.deepEqual(notificationCopy(item({kind:'practice',created_at,title:'You’re on today’s setlist!',body:'You’re assigned as Worship Song Leader.'}),today),expected);
  assert.deepEqual(notificationCopy(item({kind:'practice',created_at,...expected}),today),expected);
  assert.equal(notificationCopy(item({kind:'practice',created_at,...expected}),new Date('2026-11-23T09:00:00+08:00')).body,'You were assigned as Worship Song Leader on Nov 22, 2026.');
});

test('removed assignments use the stored role and lyrics reminders use the actual performance date', () => {
  const now = new Date('2026-11-21T09:00:00+08:00');
  assert.equal(notificationCopy(item({kind:'removed',slot:'worship'}),now).body,'You’re no longer assigned as Worship Song Leader tomorrow');
  assert.equal(notificationCopy(item({kind:'removed'}),now).body,'You’re no longer on the setlist tomorrow');
  assert.equal(notificationCopy(item({kind:'missing_lyrics',source_title:'Youth Choir',service_date:'2026-11-24'}),now).body,
    'Please add lyrics for Youth Choir’s song number. Performance is on Nov 24, 2026.');
});

test('Saturday advance reminders become Done at Manila midnight while Sunday reminders stay active', () => {
  const saturday = item({kind:'practice',body:'You’re assigned as Worship Song Leader.',expires_at:'2026-11-22T04:00:00Z'});
  const sunday = item({kind:'practice',created_at:'2026-11-21T22:00:00Z',expires_at:'2026-11-22T04:00:00Z'});
  const midnight = Date.parse('2026-11-22T00:00:00+08:00');
  assert.equal(notificationDone(saturday,midnight-1),false);
  assert.equal(notificationDone(saturday,midnight),true);
  assert.equal(notificationDone(sunday,midnight+7*3600_000),false);
  assert.equal(notificationCopy(saturday,new Date(midnight)).body,'Worship Song Leader · Nov 22, 2026');
});

test('current server wording is shown as written, and a day-before event card says today on the day', () => {
  const event = item({kind:'event',service_date:'2026-12-13',created_at:'2026-12-12T10:00:00Z',title:'Tomorrow: D1YF Ladies Fellowship',body:'Sun, Dec 13. See you there!'});
  assert.deepEqual(notificationCopy(event,new Date('2026-12-12T20:00:00+08:00')),{title:'Tomorrow: D1YF Ladies Fellowship',body:'Sun, Dec 13. See you there!'});
  assert.deepEqual(notificationCopy(event,new Date('2026-12-13T09:00:00+08:00')),{title:'Today: D1YF Ladies Fellowship',body:'Sun, Dec 13. See you there!'});
  const prayer = item({kind:'event',service_date:'2026-12-16',title:'Midweek Prayer Meeting today',body:'Wed, Dec 16. Let’s pray together!'});
  assert.deepEqual(notificationCopy(prayer,new Date('2026-12-16T16:00:00+08:00')),{title:'Midweek Prayer Meeting today',body:'Wed, Dec 16. Let’s pray together!'});
  const practice = item({kind:'practice',slot:'presider',service_date:'2026-12-13',created_at:'2026-12-12T02:00:00Z',title:'You’re on tomorrow’s setlist!',body:'Presider · Sunday Service, Dec 13 at 8:00 AM. Tap to view the songs.'});
  assert.equal(notificationCopy(practice,new Date('2026-12-12T11:00:00+08:00')).body,'Presider · Sunday Service, Dec 13 at 8:00 AM. Tap to view the songs.');
  const serving = item({kind:'practice',slot:'presider',service_date:'2026-12-13',created_at:'2026-12-12T22:00:00Z',title:'You’re serving today!',body:'Presider · Sunday Service at 8:00 AM. God bless!'});
  assert.deepEqual(notificationCopy(serving,new Date('2026-12-13T06:00:00+08:00')),{title:'You’re serving today!',body:'Presider · Sunday Service at 8:00 AM. God bless!'});
  const lyrics = item({kind:'missing_lyrics',service_date:'2026-12-13',source_title:'Sis Joan',title:'Lyrics needed: Sis Joan’s song number',body:'Performance is tomorrow (Sun, Dec 13). Please add the lyrics so AVP can project them.'});
  assert.equal(notificationCopy(lyrics,new Date('2026-12-13T07:30:00+08:00')).body,'Performance is today (Sun, Dec 13). Please add the lyrics so AVP can project them.');
});

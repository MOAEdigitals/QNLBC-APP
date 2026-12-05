import * as presentation from "../src/utils/notificationPresentation.ts";
import { createUiTestLoader } from './ui_test_components.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { webcrypto } from 'node:crypto';

async function fixture(path: string, services: any, run: (exports: any, root: Root, dom: JSDOM) => Promise<void>) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/#home' });
  const keys = ['window','document','navigator','HTMLElement','Element','IS_REACT_ACT_ENVIRONMENT'];
  const prior = keys.map(key => Object.getOwnPropertyDescriptor(globalThis,key));
  keys.forEach(key => Object.defineProperty(globalThis,key,{configurable:true,value:key==='IS_REACT_ACT_ENVIRONMENT'?true:(dom.window as any)[key]}));
  const { createRoot } = await import('react-dom/client');
  const exports: any = {}, root = createRoot(document.getElementById('root')!);
  const ui = createUiTestLoader(dom, React);
  runInNewContext(ts.transpileModule(readFileSync(path,'utf8'), { compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true,target:ts.ScriptTarget.ES2022} }).outputText, {
    exports,window:dom.window,document:dom.window.document,crypto:webcrypto,requestAnimationFrame:(f:()=>void)=>f(),
    require:(name:string)=>name.endsWith('AnimatedIcons')?new Proxy({},{get:()=>()=>null}):name.includes("useLiveClock")?{useLiveClock:()=>Date.now()}:name.includes("notificationPresentation")?presentation:name.endsWith('SheetSelect')||name.endsWith('SheetDateField')||name.endsWith('BottomSheet')?ui(name):name==='react'?React:name==='lucide-react'?new Proxy({},{get:()=>()=>null}):name.includes('useBackLayer')?{useBackLayer:()=>{}}:services,
  });
  try { await run(exports,root,dom); }
  finally { await act(()=>root.unmount()); dom.window.close(); keys.forEach((key,i)=>{if(prior[i])Object.defineProperty(globalThis,key,prior[i]!);else delete (globalThis as any)[key];}); }
}
const label = (name:string) => document.querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!;

test('inbox history retries, survives refresh, and rejects a previous account’s late page', async () => {
  const newest = { id: 'newest', user_id: 'first', created_at: '2026-12-01T00:00:00Z', completed_at: null };
  const older = { ...newest, id: 'older', created_at: '2026-11-30T00:00:00Z' };
  const last = { ...newest, id: 'last', created_at: '2026-11-29T00:00:00Z' };
  const cursor = { id: 'newest', created_at: newest.created_at };
  const secondCursor = { id: 'older', created_at: older.created_at };
  let failOlder = true;
  let finishOldRequest: (() => void) | undefined;
  const fetchAssignmentNotifications = async (userId: string, after?: typeof cursor) => {
    if (userId === 'second') return { items: [], next: undefined };
    if (!after) return { items: [newest], next: cursor };
    if (after.id === newest.id) {
      if (failOlder) throw Error('Offline');
      return { items: [older], next: secondCursor };
    }
    await new Promise<void>(resolve => { finishOldRequest = resolve; });
    return { items: [last], next: undefined };
  };
  const channel = { on() { return this; }, subscribe() { return this; } };
  await fixture('src/hooks/useAssignmentNotifications.ts', {
    fetchAssignmentNotifications, fetchUnreadNotificationCount: async (userId: string) => userId === 'first' ? 2 : 0,
    supabase: { channel: () => channel, removeChannel: async () => {} },
    Capacitor: { isNativePlatform: () => false },
    listenForAssignmentPush: async () => () => {}, hasNewUnreadNotifications: () => false,
    completeNotifications: async () => { older.completed_at = '2026-12-01T01:00:00Z'; },
  }, async (exports, root) => {
    const open = () => {};
    let current: any;
    function Host({ userId }: { userId: string }) {
      current = exports.useAssignmentNotifications(userId, open, undefined, undefined, true);
      return null;
    }
    await act(() => root.render(React.createElement(Host, { userId: 'first' })));
    assert.deepEqual(Array.from(current.items, (item: any) => item.id), ['newest']);
    assert.equal(current.unreadCount, 2);
    await act(() => current.loadMore());
    assert.match(current.moreError, /load older/);
    assert.equal(current.hasMore, true);
    failOlder = false;
    await act(() => current.loadMore());
    assert.deepEqual(Array.from(current.items, (item: any) => item.id), ['newest', 'older']);
    await act(() => current.markDone(['older']));
    assert.ok(current.items.find((item: any) => item.id === 'older').completed_at, 'refresh keeps the older card and reconciles its changed state');
    let pending: Promise<void> | undefined;
    await act(() => { pending = current.loadMore(); });
    assert.equal(current.loadingMore, true);
    await act(() => root.render(React.createElement(Host, { userId: 'second' })));
    await act(async () => { finishOldRequest?.(); await pending; });
    assert.equal(current.items.length, 0);
    assert.equal(current.loadingMore, false);
    assert.equal(current.hasMore, false);
  });
});

test('the inbox exposes older history and an actionable pagination error', async () => {
  let attempts = 0;
  await fixture('src/components/NotificationInbox.tsx', {}, async (exports, root) => {
    const render = (moreError = '') => act(() => root.render(React.createElement(exports.NotificationInbox, {
      items: [], unreadCount: 1, loading: false, hasMore: true, loadingMore: false, moreError, pushStatus: 'web',
      loadMore: async () => { attempts++; },
    })));
    await render();
    assert.match(document.body.textContent ?? '', /1 unread/);
    assert.doesNotMatch(document.body.textContent ?? '', /No notifications yet/);
    await act(() => [...document.querySelectorAll('button')].find(button => button.textContent === 'Load older notifications')!.click());
    await render('Could not load older notifications.');
    assert.match(document.querySelector('[role="alert"]')?.textContent ?? '', /Could not load older/);
    await act(() => [...document.querySelectorAll('button')].find(button => button.textContent === 'Retry older notifications')!.click());
    assert.equal(attempts, 2);
  });
});

test('directory search and inline rename preserve failed edits and cancel additions without writing', async () => {
  const writes: unknown[][] = []; let fail = true;
  await fixture('src/components/DirectoryManagement.tsx', { saveDirectoryMember: async (...args: unknown[]) => { writes.push(args); if (fail) throw Error('Connection failed'); } }, async (exports, root, dom) => {
    await act(() => root.render(React.createElement(exports.DirectoryManagement, { members: [{ id: 'roger', name: 'ROGER', active: true, linked_user_id: 'account', account_active: true }, { id: 'ronnie', name: 'RONNIE', active: true, linked_user_id: null }], onRefresh: async () => {} })));
    const change = async (selector: string, value: string) => { const el = document.querySelector(selector)!; const key = Object.keys(el).find(k => k.startsWith('__reactProps$'))!; await act(() => (el as any)[key].onChange({ target: { value } })); };
    await change('[aria-label="Search directory"]', 'roger');
    assert.equal(document.querySelector('[aria-label="Rename RONNIE"]'), null);
    await act(() => label('Rename ROGER').click());
    await change('[aria-label="Directory name"]', 'ROGER UPDATED');
    const submit = async () => act(async () => document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    await submit();
    assert.equal((document.querySelector('[aria-label="Directory name"]') as HTMLInputElement).value, 'ROGER UPDATED');
    assert.match(document.querySelector('[role="alert"]')!.textContent!, /Connection failed/);
    fail = false; await submit();
    assert.deepEqual(Array.from(writes[1]), ['roger', 'ROGER UPDATED', true]);
    assert.equal(document.querySelector('form'), null);
    await act(() => Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Add person')!.click());
    await act(() => Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Cancel')!.click());
    assert.equal(writes.length, 2);
    assert.equal(document.querySelector('form'), null);
  });
});

test('personal notepad creates cards, preserves schedule whitespace and retains failed-save text', async()=>{
  const notes:any[]=[]; let writes=0,fail=false;
  const services={loadNotes:async()=>notes,saveNote:async(user_id:string,id:string,title:string,body:string)=>{
    writes++;if(fail)throw Error('Connection failed; note retained');const note={user_id,id,title,body,revision:1,deleted_at:null,updated_at:'2026-10-26T08:00:00Z'};notes.push(note);return note;
  }};
  await fixture('src/features/notepad/Notepad.tsx',services,async(exports,root,dom)=>{
    await act(async()=>root.render(React.createElement(exports.default,{userId:'owner',onClose(){}})));
    await act(()=>label('Add note').click());
    const title=()=>document.querySelector<HTMLInputElement>('[aria-label="Note title"]')!;
    const body=()=>document.querySelector<HTMLTextAreaElement>('[aria-label="Note text"]')!;
    const schedule='PRAYER ADVANCE\n\nFirst Part\n6:00 - 6:10 Singspiration\n\t6:10 - 6:20 Self Searching\n';
    await act(()=>{
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value')!.set!.call(title(),'PRAYER ADVANCE');title().dispatchEvent(new dom.window.Event('input',{bubbles:true}));
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(body(),schedule);body().dispatchEvent(new dom.window.Event('input',{bubbles:true}));
    });
    await act(async()=>{const save=Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='Save')!;save.click();save.click();});
    assert.equal(writes,1); assert.equal(notes[0].body,schedule);assert.equal(notes[0].user_id,'owner');
    await act(()=>Array.from(document.querySelectorAll('article button')).find(x=>x.textContent?.includes('PRAYER ADVANCE'))!.dispatchEvent(new dom.window.MouseEvent('click',{bubbles:true})));
    assert.equal(body().value,schedule);fail=true;
    await act(()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,'value')!.set!.call(body(),schedule+'More notes');body().dispatchEvent(new dom.window.Event('input',{bubbles:true}));});
    await act(async()=>Array.from(document.querySelectorAll('button')).find(x=>x.textContent==='Save')!.click());
    assert.equal(body().value,schedule+'More notes');assert.match(document.querySelector('[role="alert"]')!.textContent!,/retained/);
  });
});

test('an open note draft survives an Android network drop and can be saved after reconnect', async () => {
  const writes: string[] = [];
  const draft = 'Choir notes 🎵\nFirst line';
  await fixture('src/features/notepad/Notepad.tsx', {
    loadNotes: async () => [],
    saveNote: async (user_id: string, id: string, title: string, body: string) => {
      writes.push(body);
      return { user_id, id, title, body, revision: 1, updated_at: '2026-12-01T08:00:00Z' };
    },
  }, async (exports, root, dom) => {
    const render = (offline: boolean) => act(() => root.render(React.createElement(exports.default, {
      userId: 'owner', onClose() {}, offlineNotes: offline ? [] : undefined,
    })));
    await render(false);
    await act(() => label('Add note').click());
    const body = document.querySelector<HTMLTextAreaElement>('[aria-label="Note text"]')!;
    await act(() => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, 'value')!.set!.call(body, draft);
      body.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await render(true);
    assert.equal(body.value, draft);
    assert.equal(body.readOnly, true);
    assert.match(document.querySelector('[role="status"]')!.textContent!, /draft is still open/);
    assert.equal([...document.querySelectorAll('button')].some(button => button.textContent === 'Save'), false);
    assert.deepEqual(writes, []);
    await render(false);
    assert.equal(body.value, draft);
    assert.equal(body.readOnly, false);
    await act(() => [...document.querySelectorAll('button')].find(button => button.textContent === 'Save')!.click());
    assert.deepEqual(writes, [draft]);
  });
});

test('notification swipe deletes intentionally but preserves vertical scrolling, edge Back, cancelled drags and taps',async()=>{
  await fixture('src/components/NotificationInbox.tsx',{},async(exports,root,dom)=>{
    let deleted=0,opened=0;
    await act(()=>root.render(React.createElement(exports.SwipeNotification,{label:'Test',disabled:false,unread:true,onDelete:()=>deleted++,onOpen:()=>opened++},'Message')));
    const row=document.querySelector('#root > div')!;
    const pointer=(type:string,x:number,y:number)=>{const e=new dom.window.MouseEvent(type,{bubbles:true,clientX:x,clientY:y,button:0});Object.defineProperties(e,{isPrimary:{value:true},pointerId:{value:1}});row.dispatchEvent(e);};
    await act(()=>{pointer('pointerdown',150,100);pointer('pointermove',155,210);pointer('pointerup',155,210);});assert.equal(deleted,0);
    await act(()=>{pointer('pointerdown',10,100);pointer('pointermove',180,100);pointer('pointerup',180,100);});assert.equal(deleted,0);
    await act(()=>{pointer('pointerdown',150,100);pointer('pointermove',280,100);pointer('pointercancel',280,100);});assert.equal(deleted,0);
    await act(()=>{pointer('pointerdown',150,100);pointer('pointerup',150,100);(row.querySelector('button')!).click();});assert.equal(opened,1);
    await act(()=>{pointer('pointerdown',150,100);pointer('pointermove',280,100);pointer('pointerup',280,100);(row.querySelector('button')!).click();});assert.equal(deleted,1);assert.equal(opened,1);
  });
});

test('notification icons appear only on the three requested tabs, directly before Search, with Notepad on Setlists',async()=>{
  await fixture('src/components/Navbar.tsx',{useHeaderSearchContext:()=>({search:{value:'',label:'Find',placeholder:'Find',onChange(){},beforeSearch:React.createElement('button',{'aria-label':'Filter'},'Filter')}})},async(exports,root)=>{
    for(const tab of ['home','recognitions','special-numbers','songs','outlines']){
      await act(()=>root.render(React.createElement(exports.Navbar,{currentTab:tab,currentUser:null,onNavigateToSettings(){},onOpenNotifications(){},onOpenNotepad(){}})));
      const buttons=Array.from(document.querySelectorAll('header button')).map(x=>x.getAttribute('aria-label'));
      assert.equal(buttons.includes('Notepad'),tab==='home');assert.equal(buttons.includes('Notifications'),['home','recognitions','special-numbers'].includes(tab));
      if(buttons.includes('Notifications'))assert.equal(buttons.indexOf('Search'),buttons.indexOf('Notifications')+1);
    }
  });
});

test('admin notification schedules toggle alarm-style weekdays and save only on explicit submit', async () => {
  const writes: any[] = [];
  await fixture('src/components/NotificationScheduleSettings.tsx', {
    loadNotificationSchedules: async () => [{ kind: 'prayer', enabled: true, local_time: '16:00:00', days_before: 0, weekdays: [3] }],
    saveNotificationSchedule: async (row: any) => writes.push(row),
  }, async (exports, root, dom) => {
    await act(async () => root.render(React.createElement(exports.NotificationScheduleSettings)));
    assert.equal(label('Midweek prayer meeting Wed').getAttribute('aria-pressed'), 'true');
    await act(() => label('Midweek prayer meeting Fri').click());
    assert.equal(writes.length, 0, 'editing a weekday does not save implicitly');
    await act(async () => document.querySelector('form')!.dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true })));
    assert.deepEqual(Array.from(writes[0].weekdays), [3, 5]);
    assert.match(document.querySelector('[role="status"]')!.textContent!, /schedule saved/);
    await act(() => label('Midweek prayer meeting Wed').click());
    await act(() => label('Midweek prayer meeting Fri').click());
    assert.equal(Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Save schedule')!.disabled, true);
  });
});

test('notification panel marks a tapped card or all cards done without deleting history', async () => {
  const read: any[] = []; let opened = '';
  await fixture('src/components/NotificationInbox.tsx', { createNotificationReadTimer: () => { throw Error('Opening the inbox must not start automatic read timers'); } }, async (exports, root, dom) => {
    await act(async () => root.render(React.createElement(exports.NotificationInbox, {
      items: [{ id: 'one', title: 'Sunday Service', body: 'Service starts at 10 AM. Touch to see setlist.', kind: 'event', read_at: null, created_at: '2026-11-01T00:00:00Z' }],
      unreadCount: 1, loading: false, error: '', pushStatus: 'web', onComplete: async (ids?: string[]) => { read.push(ids); },
      onEnable: async () => {}, onRefresh: async () => {}, onOpen() {}, onCalendar: (kind: string) => { opened = kind; }, onClose() {},
    })));
    assert.equal(read.length, 0, 'opening the panel preserves unread notifications');
    await act(() => document.dispatchEvent(new dom.window.Event('visibilitychange')));
    assert.equal(read.length, 0, 'returning to the panel also preserves unread notifications');
    assert.match(document.querySelector('#root')!.textContent!, /Unread:/);
    assert.match(document.querySelector('#root')!.textContent!, /10 AM/);
    assert.doesNotMatch(document.querySelector('#root')!.textContent!, /Touch to see setlist/);
    await act(async () => Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes('Sunday Service'))!.click());
    assert.deepEqual(Array.from(read[0]), ['one']); assert.equal(opened, '', 'tapping completes without navigating');
    assert.equal(document.querySelector('[role="menu"]'), null, 'bulk action is hidden in the header menu');
    await act(() => label('Notification options').click());
    assert.ok(document.querySelector('[role="menu"]'));
    await act(() => document.getElementById('notifications-title')!.click());
    assert.equal(document.querySelector('[role="menu"]'), null, 'outside taps dismiss the menu');
    await act(() => label('Notification options').click());
    await act(async () => Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Mark all as done')!.click());
    assert.equal(read.length, 2); assert.equal(read[1], undefined);
    assert.equal(document.querySelector('[role="menu"]'), null);
    assert.match(document.querySelector('#root')!.textContent!, /Sunday Service/, 'read cards remain in history');
  });
});

test('failed marking keeps the notification unread and offers a retry', async () => {
  let attempts = 0;
  await fixture('src/components/NotificationInbox.tsx', {}, async (exports, root) => {
    await act(async () => root.render(React.createElement(exports.NotificationInbox, {
      items: [{ id: 'one', title: 'Reminder', body: 'Today', kind: 'custom', read_at: null, created_at: '2026-11-01T00:00:00Z' }],
      unreadCount: 1, loading: false, error: '', pushStatus: 'web',
      onComplete: async () => { attempts++; throw Error('Connection failed'); },
      onEnable: async () => {}, onRefresh: async () => {}, onOpen() {}, onClose() {},
    })));
    for (let attempt = 1; attempt <= 2; attempt++) {
      await act(() => label('Notification options').click());
      await act(async () => document.querySelector<HTMLButtonElement>('[role="menuitem"]')!.click());
      assert.equal(attempts, attempt);
      assert.match(document.querySelector('[role="alert"]')!.textContent!, /Connection failed/);
      assert.match(document.getElementById('root')!.textContent!, /Unread:/);
    }
  });
});

test('clearing a Manila day affects only its cards and Undo restores them', async () => {
  const updates: [string, boolean][] = [];
  const item = (id: string, created_at: string) => ({ id, created_at, title: id, body: id, kind: 'event', read_at: null });
  await fixture('src/components/NotificationInbox.tsx', {
    dismissNotification: async (id: string, dismissed: boolean) => { updates.push([id, dismissed]); },
  }, async (exports, root, dom) => {
    let expireUndo: (() => void) | undefined;
    const setTimeout = dom.window.setTimeout.bind(dom.window);
    dom.window.setTimeout = ((callback: () => void, delay: number) => {
      if (delay !== 2000) return setTimeout(callback, delay);
      expireUndo = callback;
      return 0;
    }) as typeof dom.window.setTimeout;
    await act(() => root.render(React.createElement(exports.NotificationInbox, {
      items: [item('Before midnight', '2026-11-11T15:59:00Z'), item('Morning', '2026-11-11T23:00:00Z'), item('After midnight', '2026-11-11T16:01:00Z')],
      unreadCount: 3, loading: false, error: '', pushStatus: 'web',
      onComplete: async () => {}, onEnable: async () => {}, onRefresh: async () => {}, onOpen() {}, onClose() {},
    })));
    const groups = document.querySelectorAll('section');
    assert.equal(groups.length, 2);
    assert.match(groups[0].textContent!, /Morning.*After midnight/);
    await act(() => groups[0].querySelector('button')!.click());
    assert.deepEqual(updates, [['Morning', true], ['After midnight', true]]);
    assert.equal(document.querySelectorAll('section').length, 1);
    assert.match(document.querySelector('section')!.textContent!, /Before midnight/);
    await act(() => Array.from(document.querySelectorAll('button')).find(button => button.textContent === 'Undo')!.click());
    assert.deepEqual(updates.slice(2), [['Morning', false], ['After midnight', false]]);
    assert.equal(document.querySelectorAll('section').length, 2);
    await act(() => document.querySelector('section button')!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));
    assert.ok(expireUndo);
    await act(() => expireUndo!());
    assert.doesNotMatch(document.querySelector('#root')!.textContent!, /Undo/);
  });
});

test('opening a supper reminder shows the saved note with delete inside its menu', async () => {
  const saved = { id: 'one', user_id: 'owner', title: 'Lord Supper', body: 'My service notes', revision: 1 };
  await fixture('src/features/notepad/Notepad.tsx', {loadNotes: async () => [saved], openSupperNote: async () => saved}, async (exports, root) => {
    await act(() => root.render(React.createElement(exports.default, {userId: 'owner', supperRequest: 1, onClose() {}})));
    assert.equal(document.querySelector<HTMLTextAreaElement>('textarea')?.value, saved.body);
    assert.ok(!document.body.textContent?.includes('Delete note'));
    await act(() => label('Note options').click());
    assert.ok(document.body.textContent?.includes('Delete note'));
  });
});

test('opening a Lyrics needed notification opens its exact Song Number even from Done history', async () => {
  const opened: string[] = [];
  const marked: string[] = [];
  const item = { id: 'reminder', kind: 'missing_lyrics', special_number_id: 'song-number', title: 'Lyrics needed',
    body: 'Add lyrics.', service_date: '2026-12-06', created_at: '2026-12-06T00:00:00Z', completed_at: '2026-12-06T01:00:00Z' };
  await fixture('src/components/NotificationInbox.tsx', {}, async (exports, root) => {
    const render = (completed_at: string | null) => act(() => root.render(React.createElement(exports.NotificationInbox, {
      items: [{ ...item, completed_at }], unreadCount: 0, pushStatus: 'web',
      onComplete: async (ids: string[]) => { marked.push(...ids); },
      onOpenItem: (notification: typeof item) => opened.push(notification.special_number_id),
    })));
    const click = () => Array.from(document.querySelectorAll('button')).find(button => button.textContent?.includes('Lyrics needed'))!.click();
    await render(null);
    await act(click);
    await render(item.completed_at);
    await act(click);
    assert.deepEqual(marked, ['reminder']);
    assert.deepEqual(opened, ['song-number', 'song-number']);
  });
});

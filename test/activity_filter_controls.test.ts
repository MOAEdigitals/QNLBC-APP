import * as completion from "../src/utils/serviceCompletion.ts";
import * as calendarOverlayModel from '../src/features/activities/calendarOverlays.ts';
import { createUiTestLoader } from './ui_test_components.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import * as model from '../src/features/activities/model.ts';
import * as monthOrder from '../src/utils/recognitionOrder.ts';

test('Schedules filter controls hide matching cards and calendar dots, including Midweek titles', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  dom.window.matchMedia = (() => ({ matches: true })) as any;
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'];
  const saved = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  keys.forEach(key => Object.defineProperty(globalThis, key, { configurable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : (dom.window as any)[key] }));
  const require = createRequire(import.meta.url), React = require('react');
  const { act } = React, root = require('react-dom/client').createRoot(document.getElementById('root'));
  const now = new Date(2026, 10, 17);
  class CalendarDate extends Date {
    constructor(...args: any[]) {
      super(args.length === 0 ? now.getTime() : args.length === 1 ? args[0] : new Date(args[0], args[1], args[2]).getTime());
    }
  }
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const items = ['Midweek Prayer Meeting', 'Sunday Service', 'Song Leaders & Choir Practice', 'Church Anniversary'].map((title, index) => ({ id: String(index), title, activityDate: day }));
  let updateHeader: (node: any) => void;
  let searchConfig: any;
  let birthdayLoads = 0;
  const loadBirthdays = async () => { birthdayLoads++; };
  const scrollTargets: HTMLElement[] = [];
  const exports: any = {}; const ui = createUiTestLoader(dom, React);
  runInNewContext(ts.transpileModule(readFileSync('src/features/activities/Activities.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText, {
    exports, document, window: dom.window, console, Date: CalendarDate,
    require: (name: string) => name.includes("useLiveClock") ? {useLiveClock:()=>now.getTime()} : name.includes("serviceCompletion") ? completion : (name.endsWith('BottomSheet') || name.endsWith('MonthSeparators')) ? ui(name) : name === 'react' ? React : name === './highlight' ? { highlightActivityCards: () => {}, scrollActivityBelowHeader: (target: HTMLElement) => scrollTargets.push(target) } : name === './calendarOverlays' ? calendarOverlayModel : name === './model' ? model : name.includes('recognitionOrder') ? monthOrder : name === './data' ? { fetchActivities: async () => items } : name.includes('HeaderSearch') ? { useHeaderSearch: (config: any) => { searchConfig = config; React.useEffect(() => updateHeader(config.beforeSearch), [config.beforeSearch]); } } : name.includes('MonthSeparators') ? { groupByMonth: (entries: any[]) => [{ key: day.slice(0, 7), label: 'This month', items: entries }] } : new Proxy({}, { get: () => () => null }),
  });
  function Harness() {
    const [header, setHeader] = React.useState(null); updateHeader = setHeader;
    return React.createElement(React.Fragment, null, header, React.createElement(exports.default, { currentUser: null, birthdays: [{ id: 'birthday-test', name: 'Test Celebrant', birthDate: `2000-${day.slice(5)}` }], onLoadBirthdays: loadBirthdays }));
  }
  try {
    await act(async () => { root.render(React.createElement(Harness)); });
    const cards = () => [...document.querySelectorAll('article[id^="activity-card-"]')].map(element => element.querySelector('h4')!.textContent);
    const visibleDateLabels = () => [...document.querySelectorAll(`article [aria-label="${day}"]`)].map(element => element.textContent);
    const checkFirstDateLabel = () => {
      const labels = visibleDateLabels();
      assert.equal(labels.length, cards().length);
      assert.ok(labels[0]?.startsWith(String(now.getDate())));
      assert.ok(labels.slice(1).every(text => text === ''));
    };
    assert.equal(cards().length, 3);
    const colors = () => [...document.querySelector<HTMLButtonElement>(`[aria-label="${day}, 3 activities"]`)!.querySelectorAll('[data-calendar-activity]')]
      .map(dot => dot.className.split(' ').find(name => name.startsWith('bg-')));
    assert.equal(new Set(colors()).size, 2, 'routine activities share blue; other events retain amber');
    checkFirstDateLabel();
    assert.ok(!cards().includes('Song Leaders & Choir Practice'));
    const filterButton = () => document.querySelector<HTMLButtonElement>('[aria-label="Filter activities"]')!;
    assert.equal(searchConfig.beforeSearch, undefined);
    assert.equal(filterButton().previousElementSibling, document.querySelector('[data-activity-results] h3'));
    await act(() => filterButton().click());
    assert.equal(document.querySelector('[aria-label="Filter activities"]')!.getAttribute('aria-expanded'), 'true');
    const checkbox = (label: string) => [...document.querySelectorAll('label')].find(element => element.textContent === label)!.querySelector('input')!;
    for (const [label, color] of [['Prayer meetings', 'bg-blue-500'], ['Sunday service', 'bg-blue-500'], ['Choir & song leader practice', 'bg-blue-500'], ['Other events', 'bg-amber-400']]) {
      assert.ok(checkbox(label).nextElementSibling?.classList.contains(color));
    }
    assert.equal(checkbox('Prayer meetings').checked, true);
    assert.equal(checkbox('Sunday service').checked, true);
    assert.equal(checkbox('Other events').checked, true);
    assert.equal(checkbox('Choir & song leader practice').checked, false);
    for (const label of ['PH holidays', 'Local holidays (Nueva Ecija)', 'Birthdays']) assert.equal(checkbox(label).checked, false);
    assert.equal(document.querySelectorAll('[data-calendar-overlay]').length, 0, 'all overlays start hidden');
    await act(() => checkbox('Birthdays').click());
    assert.equal(birthdayLoads, 1, 'birthdays load on demand, even when Recognitions has not been opened');
    assert.ok(document.querySelector('[data-calendar-overlay="birthday"]'));
    await act(() => document.querySelector<HTMLButtonElement>('[aria-label="Close Filter activities"]')!.click());
    await act(() => document.querySelector<HTMLButtonElement>(`[aria-label="${day}, 3 activities, 1 birthday"]`)!.click());
    assert.ok(document.querySelector('[role="dialog"]')?.textContent?.includes('Test Celebrant'), 'calendar tap reveals the birthday name');
    assert.ok(document.querySelector('[role="dialog"]')?.textContent?.includes('Midweek Prayer Meeting'), 'the date sheet also includes church activities on the same day');
    await act(() => document.querySelector<HTMLButtonElement>('[role="dialog"] [aria-label^="Close "]')!.click());
    await act(() => document.querySelector<HTMLButtonElement>('[aria-label="Filter activities"]')!.click());
    await act(() => checkbox('Birthdays').click());
    assert.equal(document.querySelector('[data-calendar-overlay="birthday"]'), null);

    await act(() => checkbox('Choir & song leader practice').click());
    assert.equal(cards().length, 4, 'practice can still be enabled manually');
    await act(() => checkbox('Prayer meetings').click());
    assert.ok(!cards().includes('Midweek Prayer Meeting'));
    checkFirstDateLabel();
    assert.ok(document.querySelector(`[aria-label="${day}, 3 activities"]`));
    await act(() => checkbox('Choir & song leader practice').click());
    assert.ok(!cards().includes('Song Leaders & Choir Practice'));
    await act(() => checkbox('Other events').click());
    assert.deepEqual(cards(), ['Sunday Service']);
    await act(() => checkbox('Sunday service').click());
    assert.equal(cards().length, 0);
    assert.ok(filterButton(), 'filters remain accessible when every activity is hidden');
    assert.ok(document.querySelector(`[aria-label="${day}"]`), 'calendar has no dots for filtered-out cards');
    await act(() => checkbox('Prayer meetings').click());
    assert.deepEqual(cards(), ['Midweek Prayer Meeting']);
    assert.equal(scrollTargets.length, 0, 'ordinary calendar/filter use does not scroll to search results');
    await act(() => searchConfig.onOpen());
    assert.equal(scrollTargets.at(-1), document.querySelector('[data-activity-results]'));
    await act(() => searchConfig.onChange('No such activity'));
    assert.equal(cards().length, 0);
    assert.equal(scrollTargets.length, 2, 'typing aligns the filtered or empty results instead of the calendar');
    assert.equal(scrollTargets.at(-1), document.querySelector('[data-activity-results]'));
    await act(() => root.render(React.createElement(exports.default, {
      currentUser: { id: 'offline-admin', role: 'admin', username: 'admin' },
      offlineItems: items,
    })));
    assert.ok(cards().includes('Sunday Service'));
    assert.equal(document.querySelector('[aria-label="Add activity"]'), null);

    const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const nextMonthDate = nextMonth.getFullYear() + '-' + String(nextMonth.getMonth() + 1).padStart(2, '0') + '-01';
    const nextMonthItem = { id: 'next-month', title: 'Sunday Service next month', activityDate: nextMonthDate };
    const completedItem = { id: 'completed-this-month', title: 'Completed November Event', activityDate: day.slice(0, 8) + '03' };
    await act(async () => root.render(React.createElement(exports.default, {
      currentUser: { id: 'offline-admin', role: 'admin', username: 'admin' },
      offlineItems: [...items, completedItem, nextMonthItem],
    })));
    const monthHeading = () => document.querySelector('[data-activity-results] h3')!.getAttribute('aria-label');
    const changeMonth = (label: string) => act(() => document.querySelector<HTMLButtonElement>('[aria-label="' + label + '"]')!.click());
    assert.notEqual(cards()[0], nextMonthItem.title);
    const completedArchive = document.querySelector<HTMLDetailsElement>('[data-completed-activities]')!;
    assert.equal(completedArchive.open, false);
    assert.ok(completedArchive.contains(document.getElementById('activity-card-' + completedItem.id)));
    assert.match(completedArchive.querySelector('summary')?.textContent || '', /November\s*· 1 activity/);
    await act(() => completedArchive.querySelector('summary')!.click());
    assert.equal(completedArchive.open, true);
    await act(() => completedArchive.querySelector('summary')!.click());
    await act(() => document.querySelector<HTMLButtonElement>('[aria-label="2026-11-03, 1 activity"]')!.click());
    assert.equal(completedArchive.open, true);
    await changeMonth('Next month');
    assert.equal(monthHeading(), nextMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
    assert.equal(cards()[0], nextMonthItem.title);
    assert.equal(cards().filter(title => title === nextMonthItem.title).length, 1);
    await changeMonth('Next month');
    assert.match(document.querySelector('[data-activity-results]')!.textContent!, /No activities this month/);
    await changeMonth('Previous month');
    assert.equal(cards()[0], nextMonthItem.title);

  } finally {
    await act(() => root.unmount()); dom.window.close();
    keys.forEach((key, index) => { if (saved[index]) Object.defineProperty(globalThis, key, saved[index]!); else delete (globalThis as any)[key]; });
  }
});

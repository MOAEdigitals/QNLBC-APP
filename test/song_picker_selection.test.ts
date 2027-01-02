import { createUiTestLoader } from './ui_test_components.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import ts from 'typescript';
import * as search from '../src/utils/songSearch.ts';
import * as tracks from '../src/utils/songTracks.ts';
import * as songSort from '../src/utils/songSort.ts';

test('searched songs select on a fresh tap after scrolling; drags, cancellations and duplicate clicks do not select', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  const names = ['window', 'document', 'navigator', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'];
  const saved = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, value: name === 'IS_REACT_ACT_ENVIRONMENT' ? true : (dom.window as any)[name] });
  const require = createRequire(import.meta.url), React = require('react'), { act } = React;
  const { createRoot } = require('react-dom/client');
  const NoResize = class { observe() {} disconnect() {} };
  dom.window.matchMedia = (() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as any;
  const exports: any = {}; const ui = createUiTestLoader(dom, React);
  runInNewContext(ts.transpileModule(fs.readFileSync('src/components/AutofillInput.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, {
    exports, window: dom.window, document: dom.window.document, CustomEvent: dom.window.CustomEvent, ResizeObserver: NoResize, setTimeout, clearTimeout,
    require: (name: string) => (name.endsWith('BottomSheet') || name.endsWith('useModalFocus')) ? ui(name) : name.includes('songSearch') ? search : name.includes('songTracks') ? tracks : name.includes('songSort') ? songSort : name.includes('pickerPlacement') ? { pickerPlacement: () => ({ top: 100, maxHeight: 300 }) } : name.includes('useBackLayer') ? { useBackLayer() {} } : require(name),
  });
  const root = createRoot(document.getElementById('root'));
  const selected: string[] = [];
  const songs = [
    { id: 'grace', title: 'Amazing Grace', lyrics: 'How sweet the sound', categories: [' '], createdAt: '2020-01-01' },
    { id: 'thanks', title: 'Give Thanks', lyrics: 'With a grateful heart', categories: [], category: 'Hymn' },
    { id: 'zulu', title: 'Zulu Grace', lyrics: '', categories: ['Hymn'], minusOneLink: 'https://example.com/track', createdAt: '2021-01-01' },
    { id: 'alpha', title: 'Alpha Grace', lyrics: '', categories: ['Choir'], createdAt: '2022-01-01' },
  ];
  const setlists = [{ date: '2020-01-01', welcomeSong: 'Amazing Grace' }, { date: '2021-01-01', welcomeSong: 'Zulu Grace' }];
  const { EditorDialog } = ui('EditorDialog');
  function Harness({ clearOnReselect = false, namesOnly = false }: { clearOnReselect?: boolean; namesOnly?: boolean } = {}) {
    const [value, setValue] = React.useState('');
    return React.createElement(EditorDialog, { label: 'Editor', className: 'ui-form-screen' },
      React.createElement(exports.AutofillInput, { value, onChange: setValue, clearOnReselect, selectedSongTitles: ['Alpha Grace'], songs: namesOnly ? undefined : songs, setlists, suggestions: namesOnly ? ['BRO ERIC', 'BRO JV'] : songs.map(s => s.title), showAllOnFocus: true, onSelectSuggestion: (title: string) => selected.push(title) }));
  }
  function pointer(target: Element, type: string, y = 100) {
    const event = new dom.window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: 40, clientY: y });
    Object.defineProperties(event, { pointerId: { value: 1 }, pointerType: { value: 'touch' } });
    target.dispatchEvent(event);
  }
  async function openAndSearch() {
    const field = document.querySelector('input')!;
    await act(() => { pointer(field, 'pointerdown'); });
    await act(() => { pointer(field, 'pointerup'); });
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Search songs"]')!;
    assert.ok(input, 'touch sheet opens');
    assert.ok(!input.closest('[inert]'), 'editor must allow interacting with its song picker');
    await act(() => input.click());
    await act(() => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, 'grace');
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    return [...document.querySelectorAll('[role="option"]')].find(row => row.textContent?.includes('Amazing Grace'))!;
  }
  try {
    await act(() => root.render(React.createElement(Harness)));
    let row = await openAndSearch(); assert.ok(row);
    const titles = () => [...document.querySelectorAll('[role="option"]')].map(row => row.textContent?.split('Last sung')[0]);
    const trigger = document.querySelector<HTMLButtonElement>('[aria-label^="Sort songs:"]')!;
    assert.equal(trigger.textContent, '', 'sort trigger displays only its icon');
    await act(() => trigger.click());
    assert.ok(document.querySelector('[role="listbox"]'), 'opening sort keeps the song list visible');
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(document.activeElement?.getAttribute('aria-checked'), 'true');
    await act(() => document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    assert.equal(document.activeElement?.textContent, 'Title: A–Z');
    await act(() => document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(document.querySelector('[role="menu"]'), null);
    assert.ok(document.querySelector('[role="listbox"]'), 'closing sort keeps the song list open');
    assert.ok(document.querySelector('[role="dialog"]'), 'Escape closes just the sort menu');
    await act(() => trigger.click());
    await act(() => document.querySelector('.ui-bottom-sheet-backdrop')!.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true })));
    assert.equal(document.querySelector('[role="menu"]'), null, 'outside pointer closes sort menu while leaving picker open');
    async function sortBy(value: string, firstTitle: string) {
      const labels: Record<string, string> = { az: 'Title: A–Z', za: 'Title: Z–A', 'tracks-first': 'Attached tracks first', 'recently-added': 'Recently added', 'most-sung': 'Most sung', 'recently-sung': 'Recently sung', 'least-recently-sung': 'Not sung recently', relevance: 'Relevance' };
      await act(() => document.querySelector<HTMLButtonElement>('[aria-label^="Sort songs:"]')!.click());
      assert.equal(document.querySelectorAll('[role="menuitemradio"]').length, 8, 'all seven library sorts plus relevance are offered');
      const option = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(button => button.textContent === labels[value])!;
      await act(() => option.click());
      assert.equal(document.querySelector('[role="menu"]'), null);
      assert.ok(titles()[0]?.startsWith(firstTitle), `${value} orders matching songs correctly`);
    }
    await sortBy('az', 'Alpha Grace');
    await sortBy('za', 'Zulu Grace');
    await sortBy('tracks-first', 'Zulu Grace');
    await sortBy('recently-added', 'Alpha Grace');
    await sortBy('recently-sung', 'Zulu Grace');
    // The never-sung Alpha Grace stays behind songs that were sung, as in the Songs tab.
    await sortBy('least-recently-sung', 'Amazing Grace');
    await sortBy('most-sung', 'Zulu Grace');
    const filter = (label: string) => [...document.querySelectorAll('button')].find(button => button.textContent === label)!;
    await act(() => filter('Uncategorized').click());
    assert.equal(titles().length, 1, 'only uncategorized songs match the filter');
    assert.ok(titles()[0]?.startsWith('Amazing Grace'));
    await act(() => filter('Hymn').click());
    const searchInput = document.querySelector<HTMLInputElement>('input[aria-label="Search songs"]')!;
    await act(() => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(searchInput, '');
      searchInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert.equal(titles().length, 2, 'legacy category remains categorized even when categories array is empty');
    await act(() => filter('All').click());
    await sortBy('relevance', 'Amazing Grace');
    row = [...document.querySelectorAll('[role="option"]')].find(row => row.textContent?.includes('Amazing Grace'))!;
    await act(() => window.dispatchEvent(new dom.window.Event('scroll')));
    await act(() => { pointer(row, 'pointerdown'); pointer(row, 'pointerup'); row.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 })); });
    assert.deepEqual(selected, ['Amazing Grace'], 'fresh tap commits once even during the old scroll cooldown');
    row = await openAndSearch();
    await act(() => { pointer(row, 'pointerdown'); pointer(row, 'pointermove', 130); pointer(row, 'pointerup', 130); row.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 })); });
    assert.equal(selected.length, 1, 'drag cannot select');
    await act(() => { pointer(row, 'pointerdown'); pointer(row, 'pointercancel'); row.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 })); });
    assert.equal(selected.length, 1, 'cancelled scroll cannot select');
    await act(() => row.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    assert.equal(selected.length, 2, 'keyboard selection is not blocked by prior gestures');
    assert.equal(selected.at(-1), 'Amazing Grace', 'ordinary pickers retain their existing selection behavior');
    await act(() => root.render(React.createElement(Harness, { clearOnReselect: true })));
    row = await openAndSearch();
    await act(() => { pointer(row, 'pointerdown'); pointer(row, 'pointerup'); row.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, detail: 1 })); });
    assert.equal(selected.at(-1), '', 'tapping the current song clears once, including its callback');
    assert.equal(document.querySelector<HTMLInputElement>('#root input')!.value, '');
    await openAndSearch();
    row = [...document.querySelectorAll('[role="option"]')].find(row => row.textContent?.includes('Alpha Grace'))!;
    await act(() => row.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    assert.equal(selected.at(-1), 'Alpha Grace', 'a song selected in another field still fills this field');
    row = await openAndSearch();
    await act(() => row.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    assert.equal(selected.at(-1), 'Amazing Grace', 'a different song replaces the current one');
    row = await openAndSearch();
    await act(() => row.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
    assert.equal(selected.at(-1), '', 'keyboard activation of the selected row also clears');

    await act(() => root.render(React.createElement(Harness, { key: 'names', clearOnReselect: true, namesOnly: true })));
    const openNames = async () => {
      const field = document.querySelector('#root input')!;
      await act(() => { pointer(field, 'pointerdown'); pointer(field, 'pointerup'); });
      return [...document.querySelectorAll('[role="option"]')].find(row => row.textContent?.includes('BRO ERIC'))!;
    };
    row = await openNames();
    assert.ok(!row.closest('[inert]'), 'name options must receive real pointer input');
    await act(() => { pointer(row, 'pointerdown'); pointer(row, 'pointerup'); });
    assert.equal(document.querySelector<HTMLInputElement>('#root input')!.value, 'BRO ERIC');
    row = await openNames();
    assert.ok(row.querySelector('[aria-label="Selected name"]'), 'current directory name has a checkmark');
    assert.equal(document.querySelectorAll('[aria-label="Selected name"]').length, 1);
    await act(() => { pointer(row, 'pointerdown'); pointer(row, 'pointerup'); });
    assert.equal(document.querySelector<HTMLInputElement>('#root input')!.value, '', 'reselecting a name clears the assignment');
    await openNames();
    assert.equal(document.querySelector('[aria-label="Selected name"]'), null, 'cleared names do not retain a checkmark');
    await act(() => document.querySelector<HTMLButtonElement>('[aria-label="Close picker"]')!.click());
    const field = document.querySelector<HTMLInputElement>('#root input')!;
    await act(() => field.focus());
    await act(() => field.click());
    const nameOption = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(option => option.textContent?.includes('BRO JV'))!;
    assert.ok(!nameOption.closest('[inert]'));
    await act(() => nameOption.click());
    assert.equal(field.value, 'BRO JV');
    assert.ok(!document.querySelector('[role="listbox"]'), 'returning focus after a click must leave the picker closed');

  } finally {
    await act(() => root.unmount()); dom.window.close();
    names.forEach((name, i) => { if (saved[i]) Object.defineProperty(globalThis, name, saved[i]!); else delete (globalThis as any)[name]; });
  }
});

import { createUiTestLoader } from './ui_test_components.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import ts from 'typescript';

test('uncontrolled song pickers offer categories, direct sorting and retain selection', async () => {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  const globals = ['window', 'document', 'navigator', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'];
  const saved = globals.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  for (const key of globals) Object.defineProperty(globalThis, key, { configurable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : (dom.window as any)[key] });
  const require = createRequire(import.meta.url);
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const { act } = React;
  const exports: any = {}; const ui = createUiTestLoader(dom, React);
  let selected = '';
  const root = createRoot(document.getElementById('root'));
  runInNewContext(ts.transpileModule(readFileSync('src/components/AutofillInput.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText, {
    exports, document, window: dom.window, CustomEvent: dom.window.CustomEvent, setTimeout, clearTimeout,
    ResizeObserver: class { observe() {} disconnect() {} },
    // Geometry is tested separately in picker_placement.test.ts.
    require: (name: string) => (name.endsWith('BottomSheet') || name.endsWith('useModalFocus')) ? ui(name) : name === 'react' ? React : name === 'react-dom' ? require('react-dom') : name === 'lucide-react' ? new Proxy({}, { get: () => (props: any) => React.createElement('svg', props) }) : name.includes('pickerPlacement') ? { pickerPlacement: () => ({ top: 144, maxHeight: 300 }) } : name.includes('songSearch') ? { fuzzyMatchString: () => ({ matches: false }), searchSong: () => ({ matches: true, score: 1 }), buildSongUsageMap: () => null } : new Proxy({}, { get: () => () => null }),
  });
  const songs = [{ id: 'z', title: 'Zion', category: 'Hymn' }, { id: 'a', title: 'Amazing Grace', category: 'Hymn', isStarred: true }, { id: 'b', title: 'Blessed', category: 'Choir' }];
  const titles = () => [...document.querySelectorAll('[class*="text-[14px]"]')].map(e => e.textContent);
  const markedTitles = () => [...document.querySelectorAll('[aria-label="Selected in this setlist"]')].map(element => element.parentElement!.textContent);
  const settleClose = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 280)); });
  const click = async (button: Element) => { await act(() => (button as HTMLButtonElement).click()); if (document.querySelector('[data-picker-closing]')) await settleClose(); };
  const sortBy = async (value: string) => {
    const trigger = document.querySelector<HTMLButtonElement>('[aria-label^="Sort songs:"]')!;
    if (trigger.getAttribute('aria-expanded') !== 'true') await act(() => trigger.click());
    assert.equal(trigger.textContent, '', 'sort button remains icon only');
    assert.ok(document.querySelector('[role="listbox"]'), 'opening sort keeps the song list visible');
    assert.equal(document.querySelectorAll('[role="menuitemradio"]').length, 7);
    const labels: Record<string, string> = { az: 'Title: A–Z', za: 'Title: Z–A', relevance: 'Relevance' };
    const option = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(button => button.textContent === labels[value])!;
    await act(() => option.click());
    assert.ok(document.querySelector('.ui-bottom-sheet[data-leaving]'), 'selection slides the sort sheet down');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 220)); });
    assert.equal(document.querySelector('[role="menu"]'), null, 'selecting a sort collapses its menu');
  };
  try {
    const renderDesktop = (selectedSongTitles: string[]) => root.render(React.createElement(exports.AutofillInput, { value: '', onChange: (value: string) => { selected = value; }, songs, suggestions: songs.map(s => s.title), selectedSongTitles }));
    await act(() => renderDesktop([' amazing GRACE ']));
    document.querySelector('input')!.getBoundingClientRect = () => ({ top: 100, bottom: 144, left: 20, right: 370, width: 350, height: 44, x: 20, y: 100, toJSON() {} });
    await act(() => document.querySelector('input')!.dispatchEvent(new dom.window.FocusEvent('focusin', { bubbles: true })));
    assert.deepEqual(titles(), ['Zion', 'Amazing Grace', 'Blessed']);
    assert.deepEqual(markedTitles(), ['Amazing Grace'], 'selected markers ignore case and surrounding spaces');
    const checkedTitle = document.querySelector('[aria-label="Selected in this setlist"]')!.parentElement!;
    assert.equal(checkedTitle.firstElementChild!.textContent, 'Amazing Grace');
    assert.equal(checkedTitle.nextElementSibling!.getAttribute('aria-label'), 'Starred', 'check is beside the title, before the separate star');
    await act(() => renderDesktop(['Zion']));
    assert.deepEqual(markedTitles(), ['Zion'], 'unsaved changes in another field update open pickers');
    await act(() => renderDesktop([]));
    assert.deepEqual(markedTitles(), [], 'removing the last use clears its marker');
    // A tap on the portalled sort backdrop must dismiss only that layer.
    for (const mode of ['mouse', 'touch']) {
      await act(() => document.querySelector<HTMLButtonElement>('[aria-label^="Sort songs:"]')!.click());
      const backdrop = document.querySelector('.ui-bottom-sheet-backdrop')!;
      await act(() => {
        if (mode === 'touch') {
          const start = new dom.window.Event('touchstart', { bubbles: true });
          Object.defineProperty(start, 'touches', { value: [{ clientX: 5, clientY: 5 }] });
          backdrop.dispatchEvent(start);
        } else backdrop.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true }));
        backdrop.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true }));
      });
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'outside sort tap never starts closing Songs');
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 220)); });
      if (mode === 'touch') await act(() => document.body.dispatchEvent(new dom.window.Event('touchend', { bubbles: true })));
      assert.equal(document.querySelector('[role="menu"]'), null, 'only Sort songs closes');
      assert.ok(document.querySelector('[role="listbox"]'), 'Songs remains open after sort backdrop closes');
      assert.deepEqual(titles(), ['Zion', 'Amazing Grace', 'Blessed']);
    }
    await sortBy('az');
    assert.deepEqual(titles(), ['Amazing Grace', 'Blessed', 'Zion']);
    await sortBy('za');
    assert.deepEqual(titles(), ['Zion', 'Blessed', 'Amazing Grace']);
    await act(() => document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })));
    assert.equal((document.querySelector('[data-picker-closing]') as HTMLElement).style.transform, 'translateY(100%)', 'outside click slides the sheet down on every device');
    await settleClose();
    assert.equal(document.querySelector('[role="listbox"]'), null);
    await act(() => document.querySelector('input')!.dispatchEvent(new dom.window.FocusEvent('focusin', { bubbles: true })));
    await click([...document.querySelectorAll('button')].find(b => b.textContent === 'Choir')!);
    assert.deepEqual(titles(), ['Blessed']);
    await click(document.querySelector('[class*="text-[14px]"]')!);
    assert.equal(selected, 'Blessed');

    // Touch browsing must not focus an editable field or change the saved value.
    const touch = async (input: Element, eventName: string, y = 100, x = 40) => act(() => {
      const event = new dom.window.Event(eventName, { bubbles: true, cancelable: true });
      Object.defineProperties(event, { pointerType: { value: 'touch' }, pointerId: { value: 1 }, button: { value: 0 }, clientX: { value: x }, clientY: { value: y } });
      input.dispatchEvent(event);
    });
    for (const kind of ['songs', 'names']) {
      selected = 'Original';
      await act(() => root.render(React.createElement(exports.AutofillInput, { key: kind, value: 'Original', onChange: (value: string) => { selected = value; }, ...(kind === 'songs' ? { songs, suggestions: songs.map(s => s.title), selectedSongTitles: [' Zion '] } : { suggestions: ['Bro Ronnie', 'Bro Joshua'] }) })));
      const input = document.querySelector('input')!;
      await touch(input, 'pointerdown');
      await touch(input, 'pointermove', 140);
      await touch(input, 'pointerup', 140);
      assert.equal(document.querySelector('[role="dialog"]'), null, 'scrolling past a field does not open the picker');
      await touch(input, 'pointerdown');
      await touch(input, 'pointerup');
      let dialog = document.querySelector('[role="dialog"]')!;
      assert.ok(dialog);
      let search = dialog.querySelector('input')!;
      assert.equal(search.readOnly, true);
      assert.notEqual(document.activeElement, search);
      assert.equal(selected, 'Original');
      assert.deepEqual(titles(), kind === 'songs' ? ['Zion', 'Amazing Grace', 'Blessed'] : ['Bro Ronnie', 'Bro Joshua']);
      assert.deepEqual(markedTitles(), kind === 'songs' ? ['Zion'] : [], 'mobile song lists show markers without changing name pickers');
      if (kind === 'songs') {
        assert.ok(dialog.querySelector('[aria-label^="Sort songs:"][aria-haspopup="menu"]'));
        await sortBy('az');
        assert.deepEqual(titles(), ['Amazing Grace', 'Blessed', 'Zion']);
        assert.equal(search.readOnly, true, 'sorting does not activate the keyboard');
        await sortBy('relevance');
      }
      const outsideTouch = async (type: string, y = 20) => act(() => {
        const event = new dom.window.Event(type, { bubbles: true });
        Object.defineProperty(event, 'touches', { value: [{ clientX: 20, clientY: y }] });
        document.body.dispatchEvent(event);
      });
      await outsideTouch('touchstart'); await outsideTouch('touchmove', 60); await outsideTouch('touchend', 60);
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'outside scrolling does not dismiss songs or names');
      await outsideTouch('touchstart'); await outsideTouch('touchcancel'); await outsideTouch('touchend');
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'cancelled outside gestures leave the list open');
      await outsideTouch('touchstart'); await outsideTouch('touchend');
      await act(() => document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })));
      assert.equal((document.querySelector('[data-picker-closing]') as HTMLElement).style.transform, 'translateY(100%)', 'outside tap slides songs and names down without compatibility mouse events interrupting');
      assert.equal(selected, 'Original');
      await settleClose();
      assert.equal(document.querySelector('[role="dialog"]'), null);
      await touch(input, 'pointerdown'); await touch(input, 'pointerup');
      const activeAfterOutside = document.querySelector('[role="dialog"]')!;
      await act(() => activeAfterOutside.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })));
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'clicking inside the list does not dismiss it');
      await act(() => document.body.dispatchEvent(new dom.window.MouseEvent('mousedown', { bubbles: true })));
      assert.equal((document.querySelector('[data-picker-closing]') as HTMLElement).style.transform, 'translateY(100%)', 'outside mouse click also slides a touch sheet down');
      await settleClose();
      await touch(input, 'pointerdown'); await touch(input, 'pointerup');
      dialog = document.querySelector('[role="dialog"]')!;
      search = dialog.querySelector('input')!;
      const header = dialog.querySelector('[data-picker-drag-header]')!;
      await touch(header, 'pointerdown', 200);
      await touch(header, 'pointermove', 180);
      await touch(header, 'pointerup', 180);
      assert.equal(dialog.getAttribute('data-picker-fullscreen'), 'false', 'short gestures snap back');
      await touch(header, 'pointerdown', 200);
      await touch(header, 'pointermove', 100, 200);
      await touch(header, 'pointerup', 100, 200);
      assert.equal(dialog.getAttribute('data-picker-fullscreen'), 'false', 'horizontal gestures are ignored');
      await touch(header, 'pointerdown', 200);
      await touch(header, 'pointermove', 100);
      await touch(header, 'pointercancel', 100);
      assert.equal(dialog.getAttribute('data-picker-fullscreen'), 'false', 'interrupted gestures do not expand');
      await touch(header, 'pointerdown', 200);
      await touch(header, 'pointermove', 100);
      await touch(header, 'pointerup', 100);
      assert.equal(dialog.getAttribute('data-picker-fullscreen'), 'true');
      assert.equal((dialog as HTMLElement).style.height, '100%', 'fullscreen follows the usable viewport, including an overlay keyboard');
      assert.equal(search.readOnly, true, 'expanding does not activate the keyboard');
      assert.equal(dialog.querySelector('[aria-label="Reduce list"]'), null, 'the separate Reduce button is removed');

      const top = (dialog.parentElement as HTMLElement).style.top;
      assert.equal(top, 'max(var(--form-viewport-top, 0px), var(--app-safe-top, 0px))', 'expanded picker covers the editor up to the system safe area');
      assert.equal((dialog.parentElement as HTMLElement).style.height, `calc(var(--form-viewport-height, ${window.innerHeight}px) - max(0px, calc(var(--app-safe-top, 0px) - var(--form-viewport-top, 0px))))`, 'safe top clearance is removed from available height so the bottom stays in view');
      await act(() => window.dispatchEvent(new dom.window.Event('resize')));
      assert.equal((dialog.parentElement as HTMLElement).style.top, top, 'sheet does not flip around the field');
      await click(search);
      assert.equal(search.readOnly, false);
      assert.equal(document.activeElement, search);
      await act(() => {
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(search, 'New custom name');
        search.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
      assert.equal(selected, 'Original', 'search is not an edit to the saved field');
      assert.ok([...dialog.querySelectorAll('button')].some(button => button.textContent === 'Use “New custom name”'), 'custom values remain available without committing the search');
      const viewport = dialog.closest('.ui-picker-viewport') as HTMLElement;
      const rect = { top: 24, bottom: 444, left: 0, right: 393, width: 393, height: 420, x: 0, y: 24, toJSON() {} };
      viewport.getBoundingClientRect = () => rect;
      dialog.getBoundingClientRect = () => rect;
      await act(() => (dialog.querySelector('[aria-label="Close picker"]') as HTMLButtonElement).click());
      assert.equal(viewport.style.top, '24px');
      assert.equal(viewport.style.height, '420px', 'closing freezes keyboard-adjusted viewport height before blur');
      assert.equal((dialog as HTMLElement).style.height, '420px');
      await act(() => window.dispatchEvent(new dom.window.Event('resize')));
      assert.equal(viewport.style.height, '420px', 'keyboard resize cannot stretch the departing sheet');
      assert.equal(viewport.style.transition, 'none');
      await settleClose();
      assert.equal(selected, 'Original', 'closing discards the search');
      assert.equal(document.querySelector('[role="dialog"]'), null);
      await touch(input, 'pointerdown');
      await touch(input, 'pointerup');
      assert.equal(document.querySelector('[role="dialog"] input')!.getAttribute('value'), '');
      const reopened = document.querySelector('[role="dialog"]')!;
      assert.equal(reopened.getAttribute('data-picker-fullscreen'), 'false');
      await click(reopened.querySelector('input')!);
      assert.equal(reopened.getAttribute('data-picker-fullscreen'), 'true', 'search activation expands without a manual swipe');
      const reopenedHeader = reopened.querySelector('[data-picker-drag-header]')!;
      await touch(reopenedHeader, 'pointerdown', 100);
      await touch(reopenedHeader, 'pointermove', 220);
      await touch(reopenedHeader, 'pointerup', 220);
      assert.ok(document.querySelector('[data-picker-closing]'), 'sheet stays mounted during its exit animation');
      assert.equal((reopened as HTMLElement).style.transform, 'translateY(100%)');
      await settleClose();
      assert.equal(document.querySelector('[role="dialog"]'), null, 'swipe down closes without changing the field');
      assert.equal(selected, 'Original');
      await touch(input, 'pointerdown');
      await touch(input, 'pointerup');
      let activeDialog = document.querySelector('[role="dialog"]')! as HTMLElement;
      let list = activeDialog.querySelector('.overflow-y-auto') as HTMLElement;
      const setGeometry = () => Object.defineProperties(list, { scrollHeight: { configurable: true, value: 1000 }, clientHeight: { configurable: true, value: 300 } });
      setGeometry();
      let gestureTime = 1000;
      const emitListTouch = async (name: string, x: number, y: number, time: number) => {
        const point = { clientX: x, clientY: y };
        const event = new dom.window.Event(name, { bubbles: true, cancelable: true });
        Object.defineProperties(event, { timeStamp: { value: time }, touches: { value: name === 'touchend' || name === 'touchcancel' ? [] : [point] }, changedTouches: { value: [point] } });
        await act(() => list.dispatchEvent(event));
        return event;
      };
      const swipeList = async (endY: number, endX = 40, reachTop = false, duration = 300, inspect?: () => void, pause = 10) => {
        gestureTime += 1000;
        await emitListTouch('touchstart', 40, 200, gestureTime);
        if (reachTop) list.scrollTop = 0;
        await emitListTouch('touchmove', endX, endY, gestureTime + duration);
        inspect?.();
        await emitListTouch('touchend', endX, endY, gestureTime + duration + pause);
      };
      list.scrollTop = 700;
      await swipeList(100);
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'scrolling past the bottom does not dismiss the list');
      await swipeList(300);
      assert.equal(activeDialog.style.transform, 'translateY(0px)', 'pulling down away from the top scrolls the list normally');
      await swipeList(300, 40, true);
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'the gesture that reaches the top does not dismiss the list');
      await swipeList(220, 40, false, 300, () => {
        assert.equal(activeDialog.style.transform, 'translateY(20px)', 'a slow pull follows the finger before release');
        assert.equal(activeDialog.style.transition, 'none', 'dragging has no lagging CSS transition');
      });
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'a short slow pull snaps back');
      assert.equal(activeDialog.style.transform, 'translateY(0px)');
      assert.match(activeDialog.style.transition, /transform 220ms/, 'snap-back animates after release');
      await swipeList(300, 200);
      assert.equal(activeDialog.style.transform, 'translateY(0px)', 'horizontal gestures do not move the panel');
      await swipeList(100);
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'scrolling toward later songs stays native');
      await swipeList(240, 40, false, 5, undefined, 150);
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'holding a short pull before release cancels flick momentum');
      // Cancellation and reversing upward must restore the sheet, without selecting.
      gestureTime += 1000;
      await emitListTouch('touchstart', 40, 200, gestureTime);
      const claimedMove = await emitListTouch('touchmove', 40, 300, gestureTime + 100);
      assert.equal(claimedMove.defaultPrevented, true, 'the non-passive listener owns a downward pull at the top');
      assert.equal(activeDialog.style.transform, 'translateY(100px)');
      await emitListTouch('touchcancel', 40, 300, gestureTime + 110);
      assert.equal(activeDialog.style.transform, 'translateY(0px)', 'interrupted pulls snap back');
      gestureTime += 1000;
      await emitListTouch('touchstart', 40, 200, gestureTime);
      await emitListTouch('touchmove', 40, 320, gestureTime + 100);
      await emitListTouch('touchmove', 40, 290, gestureTime + 150);
      await emitListTouch('touchend', 40, 290, gestureTime + 160);
      assert.equal(document.querySelector('[data-picker-closing]'), null, 'reversing upward cancels dismissal even after a long pull');
      assert.equal(activeDialog.style.transform, 'translateY(0px)');
      await swipeList(300, 40, false, 300, () => {
        assert.equal(activeDialog.style.transform, 'translateY(100px)', 'a long slow pull tracks its distance');
      });
      assert.ok(document.querySelector('[data-picker-closing]'), 'a deliberate slow pull closes');
      assert.match(activeDialog.style.transition, /transform 240ms/, 'a slow release has a smooth settling animation');
      await settleClose();
      assert.equal(document.querySelector('[role="dialog"]'), null);
      assert.equal(selected, 'Original', 'pulling down does not select a song or name');
      await touch(input, 'pointerdown'); await touch(input, 'pointerup');
      activeDialog = document.querySelector('[role="dialog"]')! as HTMLElement;
      list = activeDialog.querySelector('.overflow-y-auto') as HTMLElement;
      setGeometry();
      await swipeList(240, 40, false, 5, () => {
        assert.equal(activeDialog.style.transform, 'translateY(40px)', 'a quick flick also tracks the finger');
      });
      assert.ok(document.querySelector('[data-picker-closing]'), 'a short fast downward flick closes with momentum');
      assert.match(activeDialog.style.transition, /transform 100ms/, 'a fast release finishes faster than a slow pull');
      await settleClose();
      assert.equal(selected, 'Original');
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 60)); });
      await touch(input, 'pointerdown');
      await touch(input, 'pointerup');
      await click(document.querySelector('[class*="text-[14px]"]')!);
      assert.equal(selected, kind === 'songs' ? 'Zion' : 'Bro Ronnie');
      assert.equal(document.querySelector('[role="dialog"]'), null);
    }

    for (const current of ['Napakaligaya', 'Give Thanks', 'Previously selected theme']) {
      selected = current;
      await act(() => root.render(React.createElement(exports.AutofillInput, { key: current, value: current, defaultValue: current === 'Previously selected theme' ? undefined : current, onChange: (value: string) => { selected = value; }, songs, suggestions: songs.map(song => song.title), showAllOnFocus: true })));
      const field = document.querySelector('input')!;
      field.getBoundingClientRect = () => ({ top: 100, bottom: 144, left: 20, right: 370, width: 350, height: 44, x: 20, y: 100, toJSON() {} });
      await act(() => field.dispatchEvent(new dom.window.FocusEvent('focusin', { bubbles: true })));
      assert.deepEqual(titles(), ['Zion', 'Amazing Grace', 'Blessed'], 'saved/default songs do not become browse queries');
      assert.equal(selected, current, 'browsing does not overwrite the default');
      await click([...document.querySelectorAll('button')].find(button => button.textContent === 'Choir')!);
      assert.deepEqual(titles(), ['Blessed']);
      await act(() => field.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      await settleClose();
      await click(field);
      assert.deepEqual(titles(), ['Zion', 'Amazing Grace', 'Blessed'], 'reopening resets to All even while the field retains focus');
      await act(() => field.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      await settleClose();
      await touch(field, 'pointerdown'); await touch(field, 'pointerup');
      assert.deepEqual(titles(), ['Zion', 'Amazing Grace', 'Blessed']);
      assert.equal(document.querySelector<HTMLTextAreaElement>('[role="dialog"] input')!.value, '', 'mobile browse query is empty even when a saved value exists');
      await click([...document.querySelectorAll('button')].find(button => button.textContent === 'Choir')!);
      await click(document.querySelector('[aria-label="Close picker"]')!);
      await touch(field, 'pointerdown'); await touch(field, 'pointerup');
      assert.deepEqual(titles(), ['Zion', 'Amazing Grace', 'Blessed'], 'mobile reopen resets to All');
      assert.equal(selected, current);
      await click(document.querySelector('[aria-label="Close picker"]')!);
    }
  } finally {
    await act(() => root.unmount()); dom.window.close();
    globals.forEach((key, index) => { if (saved[index]) Object.defineProperty(globalThis, key, saved[index]!); else delete (globalThis as any)[key]; });
  }
});

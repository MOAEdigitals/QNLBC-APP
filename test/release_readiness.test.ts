import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import React, { act, useState } from 'react';
import ts from 'typescript';
import { validateReleaseConfig } from '../src/utils/releaseConfig.ts';
import { createUiTestLoader } from './ui_test_components.ts';

test('release config rejects missing, privileged, and incomplete staging settings', () => {
  const config = {
    VITE_SUPABASE_URL: 'https://stage.example.test',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    VITE_PUBLIC_APP_URL: 'https://app.example.test/preview/',
    VITE_MEDIA_WORKER_ORIGIN: 'https://media.example.test',
  };
  assert.doesNotThrow(() => validateReleaseConfig(config));
  assert.throws(() => validateReleaseConfig({}), /VITE_SUPABASE_URL/);
  assert.throws(() => validateReleaseConfig({ ...config, VITE_MEDIA_WORKER_ORIGIN: '' }), /VITE_MEDIA_WORKER_ORIGIN/);
  assert.throws(() => validateReleaseConfig({ ...config, VITE_MEDIA_WORKER_ORIGIN: 'https://qnlbc-media.aigems2026.workers.dev' }), /staging app and media URLs/);
  assert.throws(() => validateReleaseConfig({ ...config, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_fixture' }), /publishable/);
});

test('failed first section load stays retryable and a successful empty response is loaded', async () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const source = app.slice(app.indexOf('  const loadTabData = '), app.indexOf('  const loadCalendarBirthdays ='));
  const loadedSectionsRef = { current: new Set() };
  const updates: boolean[] = [];
  let fails = true;
  const empty = async () => [];
  const load = runInNewContext(ts.transpileModule(source + '\nloadTabData;', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    useCallback: (fn: Function) => fn,
    captureAccountScope: () => () => true,
    loadedSectionsRef, sectionLoadPromisesRef: { current: {} },
    lastLoadedData: { current: { birthdays: [] } },
    fetchBirthdays: async () => { if (fails) throw Error('connection'); return []; },
    fetchAnniversaries: empty, fetchVisitors: empty, fetchSpecialRecognitions: empty,
    setBirthdays() {}, setAnniversaries() {}, setVisitors() {}, setSpecialRecognitions() {},
    updateSectionResult: ([[tab, ok]]: [[string, boolean]]) => { updates.push(ok); if (ok) loadedSectionsRef.current.add(tab); },
  });
  await load('recognitions');
  assert.equal(loadedSectionsRef.current.has('recognitions'), false);
  fails = false;
  await load('recognitions');
  assert.equal(loadedSectionsRef.current.has('recognitions'), true);
  await load('recognitions');
  assert.deepEqual(updates, [false, true]);
});

test('editor and nested confirmation contain focus and restore it in order', async () => {
  const dom = new JSDOM('<div id="app"></div>', { url: 'https://example.test/' });
  const keys = ['window', 'document', 'navigator', 'IS_REACT_ACT_ENVIRONMENT'];
  const originals = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  keys.forEach(key => Object.defineProperty(globalThis, key, {
    configurable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' || (dom.window as any)[key],
  }));
  Object.defineProperty(dom.window.HTMLElement.prototype, 'getClientRects', { value: () => [{ width: 1 }] });
  Object.defineProperty(dom.window, 'matchMedia', { value: () => ({ matches: true }) });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(dom.window.document.getElementById('app')!);
  const load = createUiTestLoader(dom, React);
  const { EditorDialog } = load('EditorDialog');
  const { BottomSheet } = load('BottomSheet');
  const h = React.createElement;
  function Host() {
    const [editor, setEditor] = useState(false);
    const [sheet, setSheet] = useState(false);
    return h(React.Fragment, null,
      h('button', { id: 'open', onClick: () => setEditor(true) }, 'Open'),
      editor && h(EditorDialog, { label: 'Practice editor' },
        h('button', { id: 'close', 'data-dialog-close': '', onClick: () => setEditor(false) }, 'Close'),
        h('button', { id: 'confirm', onClick: () => setSheet(true) }, 'Confirm'),
        h(BottomSheet, { open: sheet, title: 'Confirm change', onClose: () => setSheet(false) },
          h('button', { id: 'cancel', 'data-sheet-focus': '' }, 'Cancel'))));
  }
  const doc = dom.window.document;
  const button = (id: string) => doc.getElementById(id) as HTMLButtonElement;
  const key = (key: string, shiftKey = false) => doc.activeElement!.dispatchEvent(
    new dom.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, shiftKey }),
  );
  try {
    await act(() => root.render(h(Host)));
    button('open').focus();
    await act(() => button('open').click());
    assert.ok(button('open').hasAttribute('inert'));
    assert.equal(doc.activeElement?.getAttribute('aria-label'), 'Practice editor');
    await act(() => { button('close').focus(); key('Tab', true); });
    assert.equal(doc.activeElement, button('confirm'));
    await act(() => button('confirm').click());
    assert.equal(doc.activeElement, button('cancel'));
    assert.ok(doc.getElementById('app')?.hasAttribute('inert'));
    await act(() => { key('Escape'); });
    assert.equal(doc.activeElement, button('confirm'));
    await act(() => { key('Escape'); });
    assert.equal(doc.activeElement, button('open'));
    assert.equal(button('open').hasAttribute('inert'), false);
  } finally {
    await act(() => root.unmount());
    dom.window.close();
    keys.forEach((key, index) => {
      if (originals[index]) Object.defineProperty(globalThis, key, originals[index]!);
      else delete (globalThis as any)[key];
    });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

test('an outline opened from a Setlist goes Back to Setlists, otherwise to Profile', () => {
  const exports: any = {};
  runInNewContext(ts.transpileModule(readFileSync('src/hooks/useAppExitGuard.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, require: () => ({}) });
  assert.equal(exports.backTarget('outlines'), 'settings');
  exports.setParentOverride('outlines', 'home');
  assert.equal(exports.backTarget('outlines'), 'home');
  exports.setParentOverride('outlines', null);
  assert.equal(exports.backTarget('outlines'), 'settings');
  assert.equal(exports.backTarget('songs'), 'special-numbers');
});

test('Sunday setlists link Pastor\'s outline for that date and list that week\'s celebrants', () => {
  const tab = readFileSync('src/components/SetlistsTab.tsx', 'utf8');
  assert.match(tab, /\(!item\.type \|\| item\.type === 'sunday'\) && <SetlistSundayExtras date=\{item\.date\} outlineId=\{outlineIdByDate\?\.\[item\.date\]\}/);
  const extras = readFileSync('src/components/SetlistSundayExtras.tsx', 'utf8');
  assert.match(extras, /weekCelebrants\(birthdays, anniversaries, parseDate\(date\)\)/);
  assert.match(extras, /Sermon outline/);
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /onOpenOutline=\{offlineReadOnly \? undefined : id => openOutline\(id, true\)\}/);
  assert.match(app, /setParentOverride\('outlines', outlineFromSetlists \? 'home' : null\)/);
  // Back is the top bar chevron (history Back), labelled for Setlists when the outline came from one.
  assert.match(app, /backLabel=\{currentTab === 'outlines' && outlineFromSetlists \? 'Back to Setlists' : 'Back'\}/);
});

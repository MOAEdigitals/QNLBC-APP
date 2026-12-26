import { dataReadContext } from './dataReadContext.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { cleanLeadingSongTitle, cleanEmptySectionLabels, cleanDuplicateChorusSections, uppercaseSectionLabels } from '../src/utils/songLyrics.ts';
import { songTitleCase } from '../src/utils/songTitleCase.ts';

function fixture(updateResult: any, reload?: (payload: any) => any, storedMetadata: any = {}) {
  const source = fs.readFileSync('src/services/supabaseData.ts', 'utf8');
  const fn = source.slice(source.indexOf('export async function saveSong('), source.indexOf('export async function deleteSong('));
  let queries = 0, payload: any;
  const filters: any[] = [], exports: any = {};
  const supabase = { from: () => {
    const index = queries++;
    const query: any = { select: () => query, update: (value: any) => { payload = value; return query; }, eq: (...args: any[]) => { filters.push(args); return query; }, single: async () => ({ data: { title: 'Mananatili', metadata: storedMetadata }, error: null }), maybeSingle: async () => index === 1 ? updateResult : reload!(payload) };
    query.insert = (value: any) => ({ select: () => ({ single: async () => ({ data: value, error: null }) }) });
    return query;
  } };
  const identity = (value: any) => value;
  runInNewContext(ts.transpileModule(fn, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, dataReadContext({ exports, supabase, isSupabaseConfigured: () => true, isUUID: () => true, mapSongFromDB: identity, cleanLeadingSongTitle, cleanEmptySectionLabels, cleanDuplicateChorusSections, uppercaseSectionLabels, songTitleCase, ConcurrencyConflictError: class extends Error {} }));
  return { payload: () => payload, save: (extra: any = {}) => exports.saveSong({ ...extra, id: 'song-id', title: 'Mananatili', lyrics: 'Existing lyrics', categories: ['Tagalog', 'Contemporary'], category: 'Tagalog, Contemporary', revision: 2 }), create: (title: string, lyrics: string) => exports.saveSong({ title, lyrics }, true), filters };
}

test('song creation saves a title in Title Case and uppercases labels only', async () => {
  const saved = await fixture(null).create(
    ' aMAZING gRaCe ',
    '[verse 1]:\r\nSome MIXED words\r\n\r\nchorus\r\nI sing the chorus\r\n\r\nbridge a (quietly)\r\nI sing\r\n\r\nending\r\namen',
  );
  assert.equal(saved.title, 'Amazing Grace');
  assert.equal(saved.lyrics, '[VERSE 1]:\r\nSome MIXED words\r\n\r\nCHORUS\r\nI sing the chorus\r\n\r\nBRIDGE A (quietly)\r\nI sing\r\n\r\nENDING\r\namen');
});

test('song update verifies a missing response row without ignoring the revision guard', async () => {
  const f = fixture({ data: null, error: null }, payload => ({ data: { ...payload, id: 'song-id', revision: 3, deleted_at: null, metadata: { attachments: [], previousTitles: [] } }, error: null }));
  const saved = await f.save();
  assert.deepEqual(Array.from(saved.categories), ['Tagalog', 'Contemporary']);
  assert.ok(f.filters.some(([key, value]) => key === 'revision' && value === 2));
});

test('song update rejects stale, missing or differently edited rows instead of reporting a false success', async () => {
  for (const reload of [() => ({ data: null, error: null }), (payload: any) => ({ data: { ...payload, revision: 2 }, error: null }), (payload: any) => ({ data: { ...payload, revision: 3, categories: ['Hymn'] }, error: null })]) {
    await assert.rejects(fixture({ data: null, error: null }, reload).save(), /song changed while you were editing/);
  }
});

test('song update preserves database errors instead of retrying or bypassing permissions', async () => {
  const error = new Error('Permission denied');
  await assert.rejects(fixture({ data: null, error }).save(), /Permission denied/);
});

test('About this song is saved, cleared, and kept when the caller does not know it', async () => {
  const save = async (extra: any) => {
    const f = fixture({ data: { id: 'song-id' }, error: null }, undefined, { about: 'Stored', aboutVerseEnglish: { reference: 'John 1:16', text: 'x' }, other: 1 });
    await f.save(extra);
    return f.payload().metadata;
  };
  assert.equal((await save({ about: ' New meaning ' })).about, 'New meaning');
  assert.equal((await save({ about: '' })).about, '');
  const untouched = await save({});
  assert.equal(untouched.about, 'Stored');
  assert.equal(untouched.other, 1);
  assert.equal((await save({ about: 'Edited' })).aboutVerseEnglish.reference, 'John 1:16');
});

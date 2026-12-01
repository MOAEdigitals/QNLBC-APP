import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { dataReadContext } from './dataReadContext.ts';
import { createClient } from '@supabase/supabase-js';
import { readAllPages } from '../src/services/readAllPages.ts';

test('failed part or attachment reads reject the whole practice snapshot rather than returning an incomplete success', async()=>{
  for(const failed of ['vocal_parts','practice-attachments','part-attachments']) {
    const db={from(table:string){let owner='';const query:any={select(){return query;},is(){return query;},order(){return query;},in(){return query;},eq(_:string,value:string){owner=value;return query;},range:async()=>{
      const key=table==='attachments'?`${owner==='practice'?'practice':'part'}-attachments`:table;
      if(key===failed)return {error:Error(`${key} unavailable`)};
      const data=table==='practice_entries'?[{id:'practice'}]:table==='vocal_parts'?[{id:'part'}]:[];
      return {data,count:data.length,error:null};
    }};return query;}};
    const exports:any={};const source=readFileSync('src/services/supabaseData.ts','utf8').replaceAll('import.meta.env','({})');
    runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,dataReadContext({exports,console:{error(){},warn(){}},require:(name:string)=>name==='../supabase'?{supabase:db,isSupabaseConfigured:()=>true}:{}}));
    await assert.rejects(exports.fetchPracticeEntries(),/unavailable/);
  }
});
test('pagination runs through the installed Supabase query builder, with stable order, ranges and exact counts', async()=>{
  const ranges:string[]=[];const rows=Array.from({length:1205},(_,id)=>({id}));
  const db=createClient('https://qnlbc-test.invalid','publishable-test',{auth:{persistSession:false},global:{fetch:async(input:any,options:any)=>{
    const url=new URL(String(input));assert.equal(url.searchParams.get('order'),'id.asc');
    const from=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit'));
    assert.equal(limit,500);assert.match(new Headers(options.headers).get('prefer')||'',/count=exact/);
    const data=rows.slice(from,from+limit);ranges.push(String(from));
    return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json','Content-Range':`${from}-${from+data.length-1}/${rows.length}`}});
  }}});
  const result=await readAllPages(()=>db.from('setlists').select('*',{count:'exact'}).order('id'));
  assert.equal(result.error,null);assert.equal(result.data?.length,1205);assert.deepEqual(ranges,['0','500','1000']);
});

test('practice saves use the atomic RPC, preserve track data, and release queued reads', { timeout: 3000 }, async () => {
  const practiceId = '12345678-1234-1234-1234-123456789abc';
  const trackId = '22345678-1234-1234-1234-123456789abc';
  const partId = '32345678-1234-1234-1234-123456789abc';
  let practice: Record<string, unknown> | undefined;
  let tracks: Record<string, unknown>[] = [];
  let parts: Record<string, unknown>[] = [];
  let revision = 0;
  const requests: Record<string, unknown>[] = [];
  const db = createClient('https://qnlbc-test.invalid', 'publishable-test', {
    auth: { persistSession: false },
    global: {
      fetch: async (input, options) => {
        const url = new URL(String(input));
        const table = url.pathname.split('/').pop();
        if (options?.method === 'POST') {
          assert.equal(table, 'save_practice_atomic');
          const payload = JSON.parse(String(options.body));
          requests.push(payload);
          if (revision === 0 || payload.p_expected_revision !== 0) {
            practice = { ...payload.p_parent, id: practiceId, revision: ++revision };
            if (payload.p_attachments) tracks = payload.p_attachments.map((track: object) => ({
              ...track, owner_type: 'practice', owner_id: practiceId,
            }));
            if (payload.p_parts) parts = payload.p_parts.map((part: object) => ({ ...part, practice_id: practiceId }));
          }
          if (requests.length === 1) throw new Error('Lost response after commit');
          return Response.json({ parent: practice, parts, attachments: tracks });
        }
        const rows = table === 'practice_entries' && practice ? [practice]
          : table === 'attachments' ? tracks : table === 'vocal_parts' ? parts : [];
        return Response.json(rows, {
          headers: { 'Content-Range': rows.length ? '0-0/1' : '*/0' },
        });
      },
    },
  });
  const exports: Partial<typeof import('../src/services/supabaseData.ts')> = {};
  const source = readFileSync('src/services/supabaseData.ts', 'utf8').replaceAll('import.meta.env', '({})');
  runInNewContext(
    ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    dataReadContext({ exports, require: (name: string) => name === '../supabase' ? { supabase: db, isSupabaseConfigured: () => true } : {} }),
  );
  const draft = {
    id: practiceId,
    songTitle: 'Practice song',
    vocalParts: [{ id: partId, partLabel: 'Custom' as const, customLabel: 'Tenor 1' }],
    customAttachments: [{ id: trackId, name: 'Guide', url: 'https://example.test/guide.mp3', type: 'audio' as const }],
  };

  await assert.rejects(exports.createPracticeEntry!(draft), { message: /Lost response after commit/ });
  const [created, initialSnapshot] = await Promise.all([
    exports.createPracticeEntry!(draft),
    exports.fetchPracticeEntries!(),
  ]);
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(requests[1].p_target_id, practiceId);
  assert.equal(requests[1].p_expected_revision, 0);
  assert.equal(created.revision, 1);
  assert.equal(created.customAttachments?.[0]?.id, trackId);
  assert.equal(created.vocalParts?.[0]?.partLabel, 'Tenor 1');
  assert.equal(initialSnapshot[0]?.id, practiceId);

  const updated = await exports.updatePracticeEntry!(practiceId, { id: practiceId, revision: created.revision, songTitle: 'Edited song' });
  assert.equal(updated.songTitle, 'Edited song');
  assert.equal(updated.revision, 2);
  assert.equal(updated.customAttachments?.[0]?.id, trackId);
  assert.equal(requests[2].p_expected_revision, 1);
  assert.equal(requests[2].p_attachments, null);

  const imported = await exports.savePracticeEntry!({ ...updated, songTitle: 'Restored song', parts: [{ id: partId, partLabel: 'Tenor', customLabel: 'Old name' }] });
  assert.equal(imported.revision, 3);
  assert.equal(imported.vocalParts?.[0]?.partLabel, 'Tenor');
  assert.equal(imported.vocalParts?.[0]?.customLabel, undefined);
  const [latest] = await exports.fetchPracticeEntries!();
  assert.equal(latest?.songTitle, 'Restored song');
});

test('Notes Trash refresh runs after the delete barrier closes rather than waiting on its own write', async()=>{
  let deleted=false;
  const supabase={from(){const query:any={delete(){deleted=true;return query;},select(){return query;},eq(){return query;},not(){return query;},order(){return query;},range:async()=>({data:[],count:0,error:null}),then(resolve:any){return Promise.resolve({error:null}).then(resolve);}};return query;}};
  const exports:any={};const source=readFileSync('src/features/notepad/data.ts','utf8');
  runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,dataReadContext({exports,require:()=>({supabase})}));
  let timer:ReturnType<typeof setTimeout>;
  try {
    const rows=await Promise.race([exports.purgeNotes('test-user'),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Notes refresh stalled')),1000);})]);
    assert.equal(deleted,true);assert.equal(rows.length,0);
  } finally { clearTimeout(timer!); }
});

test('sync replaces only the original audio reference and reports a concurrent change', async () => {
  const practiceId = '12345678-1234-1234-1234-123456789abc';
  const trackId = '22345678-1234-1234-1234-123456789abc';
  const previousUrl = 'indexeddb:test-audio';
  const cloudUrl = 'https://example.test/verified.mp3';
  let stale = true;
  const db = createClient('https://qnlbc-test.invalid', 'publishable-test', {
    auth: { persistSession: false },
    global: { fetch: async (input, options) => {
      const url = new URL(String(input));
      assert.ok(url.pathname.endsWith('/attachments'));
      assert.equal(url.searchParams.get('owner_id'), 'eq.' + practiceId);
      assert.equal(url.searchParams.get('id'), 'eq.' + trackId);
      assert.equal(url.searchParams.get('external_url'), 'eq.' + previousUrl);
      if (options?.method === 'PATCH') {
        assert.deepEqual(JSON.parse(String(options.body)), { external_url: cloudUrl });
        if (stale) return Response.json([]);
      }
      return Response.json([{ id: trackId }]);
    } },
  });
  const exports: Partial<typeof import('../src/services/supabaseData.ts')> = {};
  const source = readFileSync('src/services/supabaseData.ts', 'utf8').replaceAll('import.meta.env', '({})');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    dataReadContext({ exports, require: () => ({ supabase: db }) }));

  await assert.rejects(exports.replacePracticeAudioUrl!(practiceId, 'practice', trackId, previousUrl, cloudUrl),
    { name: 'ConcurrencyConflictError' });
  stale = false;
  await exports.replacePracticeAudioUrl!(practiceId, 'practice', trackId, previousUrl, cloudUrl);
});

test('bulk audio sync waits for the reference save and reports a failed save', async () => {
  const component = readFileSync('src/components/SpecialNumberTab.tsx', 'utf8');
  const start = component.indexOf('  const syncPracticeAudio =');
  const end = component.indexOf('  const syncPracticeAudioRef =', start);
  let rejectReference!: (error: Error) => void;
  let savingReference!: () => void;
  const reference = new Promise<void>((_, reject) => { rejectReference = reject; });
  const started = new Promise<void>(resolve => { savingReference = resolve; });
  const banners: { type: string; message: string }[] = [];
  const syncing: boolean[] = [];
  const exports: { sync?: (manual: boolean) => Promise<void> } = {};
  runInNewContext(ts.transpileModule(component.slice(start, end) + '\nexports.sync = syncPracticeAudio;', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports, readOnly: false, canSyncPracticeAudio: true, practiceAudioSyncRef: { current: false },
    practiceEntries: [{ id: 'practice', customAttachments: [{ id: 'track', url: 'indexeddb:track' }] }],
    onSyncPracticeAudio: () => { savingReference(); return reference; },
    syncLocalAudioToCloud: async () => 'https://example.test/guide.mp3',
    setSyncStatusBanner: (value: typeof banners[number]) => banners.push(value),
    setIsSyncingPracticeAudios: (value: boolean) => syncing.push(value),
  });

  const pending = exports.sync!(true);
  await started;
  assert.deepEqual(banners.map(banner => banner.type), ['syncing']);
  rejectReference(Error('Database unavailable'));
  await pending;
  assert.deepEqual(banners.map(banner => banner.type), ['syncing', 'info']);
  assert.match(banners[1].message, /1 could not be synced/);
  assert.deepEqual(syncing, [true, false]);
});

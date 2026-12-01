import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { readAllPages } from '../src/services/readAllPages.ts';

const remoteReference = 'https://pub-aaa45e93104541548f563b3496acae00.r2.dev/worship_media/recording';
const playbackGrant = 'https://qnlbc-media.aigems2026.workers.dev/media/worship_media/recording?expires=9876543210&sig=test';

function fixture(options: { failedTable?: string; missingAudio?: boolean; changed?: boolean; admin?: boolean; remote?: boolean; rowCap?: number } = {}) {
  const tables: Record<string, any[]> = {
    songs: Array.from({ length: 1105 }, (_, i) => ({ id: String(i), lyrics: 'Verse\n\nChorus', categories: ['Hymn'], url: 'https://example.com/song' })),
    church_activities: [{ id: 'event', description: 'First\nSecond' }],
    attachments: [{ id: 'audio', external_url: options.remote ? remoteReference : 'indexeddb:recording' }],
  };
  const reads: Record<string, number> = {};
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } } }) },
    from(table: string) {
      return { select() { return this; }, eq() { return this; },
        single: async () => ({ data: { active: true, role: options.admin === false ? 'user' : 'admin' } }),
        order() { return this; },
        abortSignal(signal: AbortSignal) { assert.ok(signal instanceof AbortSignal); return this; },
        async range(start: number, end: number) {
          reads[table] = (reads[table] || 0) + 1;
          if (table === options.failedTable) return { error: { message: 'offline' } };
          const source = tables[table] || [];
          const data = source.slice(start, Math.min(end + 1, start + (options.rowCap ?? 500)));
          if (options.changed && table === 'church_activities' && reads[table] > 1) return { data: [], count: 0 };
          return { data, count: source.length };
        },
      };
    },
  };
  const exports: any = {};
  const source = readFileSync('src/services/backup.ts', 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { exports, AbortSignal, fetch: async (url: string) => {
        assert.equal(url, playbackGrant);
        return { ok: !options.missingAudio, blob: async () => new Blob(['a']) };
      },
      FileReader: class {
        result = 'data:audio/webm;base64,YQ==';
        onload?: () => void;
        readAsDataURL() { this.onload?.(); }
      }, require: (name: string) => name === '../supabase' ? { supabase } : name === './readAllPages' ? { readAllPages } : name === './r2Media' ? {
        isManagedMediaUrl: (url: string) => url === remoteReference,
        getMediaPlaybackUrl: async (url: string) => { assert.equal(url, remoteReference); return playbackGrant; },
      } : {
      getAudioFromStorage: async () => options.missingAudio ? null : 'data:audio/webm;base64,YQ==',
    } });
  return () => exports.exportChurchArchive(() => {});
}

test('backup fetches all pages and unopened collections, retaining lyrics, categories, links and recordings', async () => {
  const result = await fixture({ rowCap: 175 })();
  assert.equal(result.tables.songs.length, 1105);
  assert.equal(result.tables.songs[0].lyrics, 'Verse\n\nChorus');
  assert.equal(result.tables.songs[0].categories[0], 'Hymn');
  assert.equal(result.tables.church_activities[0].description, 'First\nSecond');
  assert.ok(result.tables.sermon_outlines);
  assert.equal(result.assets['indexeddb:recording'], 'data:audio/webm;base64,YQ==');
  assert.equal(result.externalLinks[0], 'https://example.com/song');
});
test('backup fails visibly on a failed collection or missing recording', async () => {
  await assert.rejects(fixture({ failedTable: 'songs' }), /Export stopped at songs/);
  await assert.rejects(fixture({ missingAudio: true }), /Recording unavailable/);
});
test('backup rejects a changing dataset and non-admin access', async () => {
  await assert.rejects(fixture({ changed: true }), /data changed during backup/);
  await assert.rejects(fixture({ admin: false }), /Administrator access required/);
});
test('backup embeds owned R2 recordings and stops if their download fails', async () => {
  const result = await fixture({ remote: true })();
  assert.equal(result.assets[remoteReference], 'data:audio/webm;base64,YQ==');
  assert.ok(!result.externalLinks.includes(remoteReference));
  assert.ok(!JSON.stringify(result).includes(playbackGrant));
  await assert.rejects(fixture({ remote: true, missingAudio: true }), /Recording download failed/);
});

test('the legacy importer rejects church exports and empty files before starting a write', async () => {
  const settings = readFileSync('src/components/SettingsTab.tsx', 'utf8');
  const source = settings.slice(settings.indexOf('  const handleImportBackup ='), settings.indexOf('  // Batch Lyrics Import'));
  for (const [input, message] of [
    ['{"format":"qnlbc-database-archive"}', /church data export/],
    ['{"songs":[]}', /no supported legacy records/],
  ] as const) {
    const statuses: { success: boolean; message: string }[] = [];
    const importLock = { current: false };
    let reading: Promise<void> | undefined;
    const compiled = ts.transpileModule(source + '\nhandleImportBackup;', {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const handler = runInNewContext(compiled, {
      Error, importLock, exportLock: { current: false },
      setIsImporting() {},
      setImportStatus: (status: (typeof statuses)[number]) => statuses.push(status),
      FileReader: class {
        onload?: (event: unknown) => Promise<void>;
        readAsText() { reading = this.onload?.({ target: { result: input } }); }
      },
      onDataReset: () => assert.fail('An unsupported import should never complete'),
    });
    await handler({ target: { files: [{}], value: 'sample.json' } });
    await reading;
    assert.equal(statuses.at(-1)?.success, false);
    assert.match(statuses.at(-1)?.message ?? '', message);
    assert.equal(importLock.current, false);
    assert.equal(statuses.length, 2, 'Validation must precede the import status');
  }
});

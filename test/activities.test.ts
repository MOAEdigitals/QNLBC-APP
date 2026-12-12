import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';
import { dataReadContext } from './dataReadContext.ts';

const root = process.cwd();
const source = fs.readFileSync(path.join(root, 'src/features/activities/Activities.tsx'), 'utf8').replace(/\r\n/g, '\n');
const data = fs.readFileSync(path.join(root, 'src/features/activities/data.ts'), 'utf8').replace(/\r\n/g, '\n');
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261006_church_activities.sql'), 'utf8').replace(/\r\n/g, '\n');
const descriptionMigration = fs.readFileSync(path.join(root, 'supabase/migrations/20261007_activity_descriptions.sql'), 'utf8').replace(/\r\n/g, '\n');

test('activities show color-coded calendar dots by activity type', () => {
  assert.match(source, /data-calendar-activity=\{kind\}/);
  assert.match(source, /grid grid-cols-7/);
  assert.match(source, /Previous month/);
  assert.match(source, /Next month/);
  assert.match(source, /onClick=\{\(\) => showActivitiesForDate\(key\)\}/);
  assert.match(source, /scrollToActivity\(first\.id,/);
  assert.doesNotMatch(source, /onClick=\{\(\) => canAdd && openNew\(key\)\}/);
  assert.match(source, /setSelectedDate\(date\)/);
  assert.match(source, /isSelected \? 'bg-blue-600/);
});

test('activities use compact month-grouped cards and a minimal editor', () => {
  assert.match(source, /groupActivityMonths\(filteredItems, today, clock\)/);
  assert.match(source, /firstOfDay = group\.items\[index - 1\]\?\.activityDate !== item\.activityDate/);
  assert.doesNotMatch(source, /monthColors\[/);
  assert.match(source, />Title<input required/);
  assert.match(source, />Date<SheetDateField required/);
  assert.match(source, />\+ Add time</);
  assert.match(source, />\+ Add description</);
  assert.match(source, /expanded && <div data-activity-details/);
  assert.match(source, /No details yet\./);
});

test('activities persist through a permission-protected Supabase table', () => {
  assert.match(data, /from\('church_activities'\)/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /has_permission\('add'\)/);
  assert.match(migration, /has_permission\('edit'\)/);
  assert.match(migration, /has_permission\('delete'\)/);
  assert.match(descriptionMigration, /add column if not exists description text/);
  assert.match(data, /description: activity\.description\?\.trim\(\) \|\| null/);
});

test('activity deletion confirms the matching revision and rejects zero-row deletes', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const received: string[] = [];
  const db = createClient('https://qnlbc-test.invalid', 'publishable-test', {
    auth: { persistSession: false },
    global: { fetch: async (input, options) => {
      const query = new URL(String(input)).searchParams;
      assert.equal(options?.method, 'DELETE');
      assert.equal(query.get('id'), 'eq.' + id);
      assert.equal(query.get('select'), 'id');
      const revision = query.get('revision') || '';
      received.push(revision);
      return Response.json(revision === 'eq.2' ? [{ id }] : []);
    } },
  });
  const exports: Partial<typeof import('../src/features/activities/data.ts')> = {};
  runInNewContext(ts.transpileModule(data, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText,
    dataReadContext({ exports, require: () => ({ supabase: db }) }));

  await assert.rejects(exports.deleteActivity!(id, 1), { message: /changed or is unavailable/ });
  await exports.deleteActivity!(id, 2);
  assert.deepEqual(received, ['eq.1', 'eq.2']);
});

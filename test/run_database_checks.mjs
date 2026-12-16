import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const migrationsDir = 'supabase/migrations';
const migrationCheckpoints = {
  '20261216073500_bible_verse_notification_tagalog_label_and_gap.sql': ['bible_verse_labels.sql'],
  '20261212060000_clearer_notifications_and_spacing.sql': ['clearer_notifications.sql'],
  '20261208082358_bible_study_and_verse_notifications.sql': ['bible_notifications.sql'],
  '20261208083942_retire_special_recognition_notifications.sql': ['retire_special_recognition.sql'],
  '20261208050943_revised_notification_copy.sql': ['revised_notification_copy.sql'],
  '20261205223937_activity_notification_details.sql': ['activity_notification_details.sql'],
  '20261022090436_fix_setlist_song_position_swaps.sql': ['setlist_song_order.sql'],
  '20261022130428_optional_practice_group_name.sql': ['practice_optional_group.sql'],
  '20261025031548_assignment_notifications.sql': ['assignment_notifications.sql'],
  '20261026012319_narrow_announcement_admin_endpoints.sql': ['admin_announcements.sql'],
  '20261026065759_calendar_notification_reminders.sql': ['personal_notes_and_reminders.sql'],
  '20261028171857_security_hardening.sql': ['security_hardening.sql', 'optional_directory_accounts.sql'],
  '20261030161919_directory_profile_avatars.sql': ['profile_avatars.sql'],
  '20261031024932_service_reminders_and_notification_read.sql': ['notification_schedules.sql'],
  '20261102145656_recognition_reminders.sql': ['recognition_reminders.sql'],
  '20261204004016_lords_supper_reminder.sql': ['lords_supper.sql'],
  '20261201111437_account_recovery_and_device_revocation.sql': ['account_recovery.sql'],
};

function getMigrations() {
  const files = readdirSync(migrationsDir).filter(file => /^\d+_.+\.sql$/.test(file)).sort();
  // Several historical files share a date. Outline formatting and policies
  // depend on the outline table, so create the table before applying either.
  const index = files.indexOf('20261003_sermon_outlines.sql');
  const firstDependent = files.indexOf('20261003_sermon_formatting_and_files.sql');
  if (index > firstDependent && firstDependent >= 0) {
    const [table] = files.splice(index, 1);
    files.splice(files.indexOf('20261003_sermon_delete.sql'), 0, table);
  }
  return files;
}

function seedHistoricalRecipients() {
  const backup = readFileSync(`${migrationsDir}/20261115154929_backup_singer_setlist_notifications.sql`, 'utf8');
  const lyrics = readFileSync(`${migrationsDir}/20261122145148_notification_completion_and_missing_lyrics.sql`, 'utf8');
  const scheduled = readFileSync(`${migrationsDir}/20261122160001_scheduled_notification_copy_and_lyrics_reminders.sql`, 'utf8');
  const literals = source => [...source.matchAll(/'([a-z0-9_ ]+)'/g)].map(match => match[1]);
  const names = literals(backup.match(/foreach singer in array array\[([^\]]+)\]/)?.[1] ?? '');
  const handles = literals(lyrics.match(/username in \(([^)]+)\)/)?.[1] ?? '');
  const additionalHandles = literals(scheduled.match(/username in \(([^)]+)\)/)?.[1] ?? '');
  if (names.length !== 2 || handles.length !== 3 || additionalHandles.length !== 2) {
    throw new Error('Recipient migration prerequisites changed');
  }
  const records = [
    ...names.map((display_name, index) => ({ username: `migration.backup${index}`, display_name })),
    ...[...handles, ...additionalHandles].map((username, index) => ({ username, display_name: `Synthetic AVP ${index}` })),
  ];
  return `insert into auth.users(raw_user_meta_data) select value from jsonb_array_elements('${JSON.stringify(records)}'::jsonb);`;
}

export async function runDatabaseChecks({ file, sql, useCronFixture }) {
  await file('test/migration_replay_baseline.sql');
  if (useCronFixture) await file('test/migration_replay_cron_fixture.sql');
  await file('test/migration_replay_seed.sql');
  await sql(seedHistoricalRecipients(), 'historical migration account prerequisites');
  const migrations = getMigrations();
  for (const name of migrations) {
    await file(`${migrationsDir}/${name}`);
    for (const check of migrationCheckpoints[name] ?? []) await file(`test/${check}`);
  }
  await file('test/migration_replay_latest.sql');
  return migrations.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!['localhost', '127.0.0.1', '::1'].includes(process.env.PGHOST) || process.env.PGDATABASE !== 'qnlbc_migration_test') {
    throw new Error('Use the disposable qnlbc_migration_test database on localhost.');
  }
  const psql = (args, label) => {
    const result = spawnSync('psql', ['-X', '-v', 'ON_ERROR_STOP=1', ...args], { encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${label}\n${result.stdout}\n${result.stderr}`);
    console.log(`Passed ${label}`);
  };
  const count = await runDatabaseChecks({
    file: path => psql(['-f', path], path),
    sql: (query, label) => psql(['-c', query], label),
    useCronFixture: false,
  });
  console.log(`Replayed all ${count} repository migrations.`);
}

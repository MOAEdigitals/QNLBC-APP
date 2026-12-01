# QNLBC database recovery

## What to back up

Use the managed database backup or the Supabase CLI logical backup described in the provider guide. Restrict database dumps to authorized administrators and keep them encrypted outside the repository. Record the backup timestamp, source project, migration watermark, and SHA-256 digests alongside the backup. A database restore can recover application rows and Auth records as described in the provider guide. Supabase Storage object bytes and Cloudflare R2 recordings require separate copies. [Supabase database backups](https://supabase.com/docs/guides/platform/backups) · [Supabase CLI backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

Copy private sermon objects and R2 recordings to restricted backup storage with a manifest of object keys, sizes, and checksums. Coordinate the database and object backups in the same maintenance window or keep the versions referenced by the database snapshot. An inaccessible or missing object needs an explicit entry in the manifest. Keep the recovery inventory for Edge Function configuration, Auth settings, Realtime, Worker settings, and scheduled jobs separately. Store credentials in the approved secret store.

Settings provides a church data JSON export for selected tables, including member profiles and referenced media. Store it privately. The legacy importer is for older app archives. Use the managed or CLI database backup as the recovery source for sign-in identities, private notes, notifications, and other database state.

## Restore into an isolated project

1. Create a disposable destination and verify its project reference. Keep outbound notification dispatch disabled and use fixture accounts and test credentials for acceptance. Start with a synthetic archive for routine drills.
2. Restore the database using the provider's restore-to-new-project flow or the CLI sequence for roles, schema, and data. Follow the guide for extensions, connection mode, Vault, and migration history. Keep the recorded migration watermark with the restore log. Apply only subsequent approved migrations.
3. Copy the private Supabase Storage and R2 objects to the destination. Compare keys, sizes, and hashes with the manifest. Configure the staging Worker and Edge Functions to use destination services and keys.
4. Verify admin and member sign-in, disabled-account rejection, song and setlist relationships, Practice saves, and account isolation for notes and draft attachment access. Download a known file and play a known recording. Compare counts for key tables with the source snapshot.
5. Verify the Realtime publication and schedules in the destination. Exercise the scheduler with synthetic records and confirm delivery against a test device before enabling dispatch. Record the elapsed restore time, recovered timestamp, and any missing records or objects.

## Repository checks

The database job in `.github/workflows/assignment-notifications.yml` creates a disposable PostgreSQL 17 database with a synthetic pre-migration fixture. It applies all SQL files in `supabase/migrations`, runs checkpoints at their applicable versions, and tests restore into another empty database. It uses the real `pg_cron` extension with automatic execution disabled. The tests check registration and call reminder logic directly with controlled timestamps. The restore test covers database rows, relationships, SQL permissions and storage metadata.

The first checked-in migration assumes an existing schema and several historical filenames share the same version prefix. The runner orders the dependent sermon migrations explicitly and supplies synthetic account prerequisites for later notification migrations. Keep the historical filenames in place for the existing project. The fixture models the objects needed for checks. A hosted clean-install baseline still needs a reviewed schema-only snapshot from the actual project and an agreed migration watermark. Verify hosted Auth, Storage, R2, Realtime and notification dispatch in a disposable Supabase project before treating the entire recovery path as proven.

# Security and category UI update

Checkpoint: `codex/security-ui-checkpoint-2026-10-29` at b061cf3. Database/auth settings have their own checkpoint evidence outside the repository; reverting Git does not reverse those settings.

- Disable public Supabase self-registration; administrator account creation remains the supported path.
- New/reset passwords require 10 characters. Existing passwords still work. No account credentials were reset.
- Username login uses service-only shared database counters: eight attempts per normalized handle per minute and 120 total per minute. Limits apply before account lookup and fail closed on counter errors. Request bodies are capped at 4 KiB. Counters store hashes, not passwords or raw usernames; these hashes are not intended as anonymization. Supabase Auth's own limits remain in place.
- Revoke unnecessary table-wide privileges and anonymous privileged-function execution; preserve member RPC permissions. New accounts default to no media upload permission; existing account permissions are unchanged.
- Remove the unused unauthenticated Express/R2 server and its dependencies. Source export uses the public GitHub source archive. Publish browser assets only.
- Update affected dependencies within supported version ranges; pin Supabase client and CI action revisions. npm audit returned zero advisories at implementation time; this is not a security guarantee.
- Build a compatible CSP blocking unauthorized scripts, plugin objects and external base/form targets, with hashes for the existing startup script. It does not restrict every network/media destination. GitHub Pages response headers cannot be configured by this code.
- Disable Android backup/transfer of app data, narrow FileProvider access to the shared image cache, and keep image sharing in that directory. Device behavior still needs handset verification.
- Songs categories and the Schedules/Recognitions sub-tabs share neutral styling; only selection uses the existing blue theme accent. Preserve light/dark themes and filtering behavior.

Validation includes 255 app tests, typecheck, production build, focused login tests, SQL counter block/recovery tests and live member/anonymous access checks. No member records, songs, notes, or notifications were removed, and no push message was sent. No paid service was enabled. The optional paid leaked-password feature remains disabled.

## Source data cleanup on 1 December 2026

The working tree drops the historical song and setlist archive, replaces the historical birthday seed with a data-free migration marker, and removes Settings' source archive download action. Existing birthday records stay in the database. Use a restricted source for future imports and keep source exports outside release assets.

GitHub reports that the repository is public. A clean release commit does not remove earlier copies. Before rewriting shared history, coordinate the affected branches and tags, retain any required owner-only backup, and review cached archives and existing clones. The local restore tag still points to the pre-cleanup snapshot. [GitHub sensitive-data removal](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

## Account access prepared on 1 December 2026

Administrators create a member account or generate a reset code under **Settings → Members → Accounts**. The administrator shares the code privately, and the member selects **Use a setup or reset code** on the sign-in screen to choose a password. Codes expire after 15 minutes and work once. Generating a fresh code replaces the previous unused one. Existing username and password sign-in remains available through the shared endpoint.

Apply the account recovery migration and deploy the updated `admin-create-user`, `admin-update-user`, `admin-issue-account-code`, `username-auth`, and `assignment-notifications` functions before releasing the updated web app and Android build. Coordinate the rollout with administrators. Older installed builds require an update for password setup and reset.

On Android and the web app, the encrypted offline library is read-only for up to 24 hours after account verification. While an online account check is running, a copy up to 30 days old may show first, also read-only; a copy older than 24 hours closes if the check fails, and any copy closes if the account is disabled. The web app keeps its copy in the browser, and signing out deletes it. An open note draft stays in memory while the app reconnects. Signing out clears authenticated access on the device and queues push revocation if the device is offline. Lock-screen push alerts show a generic prompt, and the signed-in inbox displays the details.

---
name: qnlbc-release
description: Use when releasing the QNLBC app, shipping a new Android APK, publishing a GitHub release, deploying the web app, or asked what version is live. Covers pre-release checks, database and Edge Function rollout order, the "Build Android APK" workflow, and versioning.
---

# QNLBC release

The app ships two ways from `main`:

- **Web app** on GitHub Pages. `.github/workflows/deploy.yml` runs on every push to `main`: `npm ci`, lockfile audit, `npm run lint`, `npm test`, then `npm run build` with `QNLBC_RELEASE=true`, then deploys `dist/`.
- **Android app** (Capacitor, package `com.qnlbc.churchapp`). `.github/workflows/android-apk.yml` ("Build Android APK") is **manual only** (`workflow_dispatch`). It builds a signed APK and AAB and, with `publish_release` on (the default), publishes a GitHub release.

Read `docs/release-readiness.md` before any release that touches config, privacy, or Play Store work.

## Versioning

The version is the workflow's build number. Do not edit it by hand.

- `android/app/build.gradle` reads `ANDROID_VERSION_CODE` (set to `github.run_number`): `versionCode = run_number`, `versionName = 1.0.<run_number>`.
- The release tag is `v1.0.<run_number>` and the asset is `QNLBC-App-1.0.<run_number>.apk`.
- Every run of the workflow increments the number, including failed or cancelled runs, so gaps in versions are normal.
- The workflow refuses to overwrite an existing release tag. If a run fails after the release was created, re-run the workflow (new number) rather than deleting the release.
- `package.json` `version` (`0.0.0`) is not used for releases. Leave it alone.

To find the current version: `gh api repos/MOAEdigitals/QNLBC-APP/releases/latest --jq .tag_name`.

## Release steps

1. **Check the code on the branch.** Run and report results:
   ```bash
   npm ci
   npm audit --package-lock-only --audit-level=moderate
   npm run lint      # tsc --noEmit
   npm test          # node --test test/*.test.ts
   npm run build
   ```
   Re-run only what failed while fixing. Never skip or disable a test to get green.
2. **Roll out backend changes first**, if the release depends on them. The order is migrations, then Edge Functions, then web, then Android, because older installed APKs keep talking to the same backend.
   - New files in `supabase/migrations/` must be applied to the live project. Use the `supabase` skill. Inspect the live schema first, and take an administrator backup (`docs/database-recovery.md`) before any migration that changes or drops data. Applying to production needs Marius's explicit go-ahead.
   - Changed functions in `supabase/functions/` must be deployed. `assignment-notifications` runs with `verify_jwt = false` and checks its own secret (`docs/android-assignment-notifications.md`).
   - Changes to `cloudflare/media-worker.mjs` deploy separately (`cloudflare/README.md`).
3. **Merge to `main`** through a PR. Only Marius merges. The merge deploys the web app; check the "Deploy Vite App to GitHub Pages" run is green.
4. **Build the APK.** Run "Build Android APK" from `main`:
   ```bash
   gh api -X POST repos/MOAEdigitals/QNLBC-APP/actions/workflows/android-apk.yml/dispatches \
     -f ref=main -F 'inputs[publish_release]=true'
   ```
   Triggering a public release is outward-facing: do it only when Marius asks for a release. Set `publish_release=false` for a test build (artifacts only, kept 30 days).
5. **Verify.** Confirm the run is green, the release `v1.0.<n>` exists with the APK attached, and the `QNLBC-App` and `QNLBC-App-Bundle` artifacts uploaded. Give Marius the release link. Members install or update by downloading the APK on their phone and opening it.

## Secrets and signing

The workflow needs these, already set in the repo:

- Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and optionally `ANDROID_GOOGLE_SERVICES_JSON` (enables push; without it the build sets `VITE_ANDROID_PUSH_CONFIGURED=false`).
- Variables: `VITE_PUBLIC_APP_URL`, `VITE_MEDIA_WORKER_ORIGIN` (and `VITE_YOUTUBE_MP3_ENDPOINT` for web).

The signing key is permanent. Released APKs (v1.0.81 onward) were signed with it, so changing the key forces every member to uninstall and reinstall. Never replace or regenerate it, and never print or commit secret values. Never put a Supabase service-role key, R2 credentials, or database passwords in frontend code, `.env` files in the repo, or GitHub Pages variables.

`QNLBC_RELEASE=true` makes `vite.config.ts` run `validateReleaseConfig`, which fails the build if public release config is missing. Fix the config, don't unset the flag.

## Local Android build

Use Java 21 and the checked-in Gradle wrapper. `npm run build:android` builds with `--mode android` and runs `cap sync android`. `npm run android:apk` builds a debug APK and uses `gradlew.bat` (Windows only). Signed release builds come from the workflow, not local machines.

## Still open before a Play Store release

From `docs/release-readiness.md`: approved privacy notice and member terms, Play listing and Data safety form, reviewer test account, and an alert destination for notification delivery failures. Raise these if Marius asks about the Play Store.

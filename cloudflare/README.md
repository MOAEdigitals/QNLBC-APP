# QNLBC private recordings and setlist previews

## Worker bindings

- `PRIVATE_MEDIA_BUCKET` is a dedicated R2 bucket for new recordings and previews. Keep both public `r2.dev` access and public custom domains disabled.
- `AUDIO_BUCKET` is the legacy `worship-audio` bucket. The Worker uses it only as a read fallback for existing recording keys.
- `SUPABASE_PUBLISHABLE_KEY` is the QNLBC project's public publishable key.
- `MEDIA_SIGNING_SECRET` is a Worker secret with at least 32 characters of high-entropy random material. Keep it out of the client and repository. Rotation invalidates existing playback links.
- For staging, set `SUPABASE_URL`, `APP_URL`, and `MEDIA_WORKER_ORIGIN` on the Worker and the matching `VITE_MEDIA_WORKER_ORIGIN` in the client build.

Set an object lifecycle rule for the `setlist_previews_v3/` prefix to remove objects after their seven-day sharing window. Apply the rule only to that prefix.

## Recordings

`POST /api/upload-private-media` authenticates the caller and verifies Upload permission. It accepts audio or video up to 50 MiB and returns a stable Worker recording reference with a verified size and SHA-256 hash. The older upload route returns an update-required response.

`POST /api/media-access` checks that the caller is an active QNLBC member and issues a ten-minute playback link. These recordings belong to the shared ministry library. The grant authorizes only the specified object key and supports browser and Android byte-range requests. Apps save the stable reference in Supabase and request a fresh grant for streaming or downloading. Backups use grants to read bytes and retain the stable references. Only recording keys under `worship_media/` are routed.

## Setlist previews

The regular app link opens the saved record after sign-in. Publishing a separate preview is optional. The app lets the user review the public card, which shows the service type and date. The full setlist photo is a separate download or share action.

`/api/share-setlist` lets active members publish a preview for a setlist they can read through Supabase RLS. The image and metadata live in the private bucket. The preview page and image routes work for anyone with the link for seven days, unless revoked sooner. The creator or an administrator can list and revoke active links in the share dialog. Revocation stops future requests to the Worker. A recipient or messaging service can retain a copy already received.

## Deployment and cutover

1. Take a restricted backup and inventory the existing recording references and legacy preview objects. Confirm that legacy recording keys are inside `worship_media/`. The Git restore tag captures repository state only.
2. Provision the private bucket, lifecycle rule, and Worker secret. Deploy the Worker in staging. Test active and inactive accounts, byte-range seeking, native offline downloads, backups, and preview sharing and revocation with synthetic records.
3. Apply and verify any pending database migration needed by the client. Coordinate the deployed Worker, web release, and signed Android update. Old Android APKs use the former upload route and need updating.
4. Disable public delivery from the legacy bucket through both `r2.dev` and any public custom domains once users have an updated client. Verify old direct object URLs fail while the authorized Worker still serves the same recordings. Existing database URLs can be resolved through the Worker without a bulk rewrite. Older public previews are outside the new sharing lifecycle. Closing the legacy public delivery paths is necessary to withdraw direct access.
5. Test the public preview page and its PNG in Messenger. Verify revocation and expiry against the Worker even if Messenger retains a cached copy. Review prior exposure and purge any managed cache copies where possible.

[Cloudflare public bucket settings](https://developers.cloudflare.com/r2/buckets/public-buckets/) · [Cloudflare Worker R2 API](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)

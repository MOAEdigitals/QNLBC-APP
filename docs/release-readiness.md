# QNLBC release preparation

## Build configuration

Use npm and `package-lock.json` for release builds. The web and Android workflows run an audit of the lockfile and validate the public release configuration. Set `VITE_SUPABASE_URL` and a publishable or legacy anonymous key. For staging, also provide `VITE_PUBLIC_APP_URL` and `VITE_MEDIA_WORKER_ORIGIN`. Set the staging Worker's Supabase URL, app URL, and Worker origin to match and bind its own private buckets. Verify sign-in, Realtime, document access and media playback against that environment.

The Android workflow uses Java 21 and produces a signed APK for direct installation and a signed AAB for a Play internal track. Use the same Java major with the checked-in Gradle wrapper when building locally. Keep the appropriate upload key and configure Firebase for the destination environment. Verify native attachments, TalkBack, increased system text size, and offline sign-out on a test device.

Run **Build Android APK** from the Actions tab to ship an update. By default it publishes the signed APK as a public GitHub release named `v1.0.<run number>`, so members can download it from the Releases page. Untick *Publish the signed APK* for a test build that only uploads workflow artifacts. Every build must use the same keystore saved in the `ANDROID_KEYSTORE_*` and `ANDROID_KEY_*` secrets; keep an offline backup of the keystore file and its passwords, because a different key cannot update installed copies.

## Store privacy materials

Review the bundled privacy notice with the church administrator before publishing it. Confirm the official contact channel, retention periods, and handling of account deletion and backups. Publish a discoverable external request channel and verify the matching in-app path before submitting a Play listing. The current notice points members to their church administrator. No automated deletion flow is implied. [Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311)

Prepare the Data safety declaration from the deployed configuration. Review managed account information, church directory and assignments, member notes, uploaded files and recordings, the microphone permission, notifications, service providers, and public preview sharing. Provide reviewer access through a synthetic account with representative content. Obtain approval for the church’s terms and privacy contact before public distribution.

Draft member terms for review. Use your own church-issued account for ministry activities. Keep access codes and passwords private. Share recordings, files, and service plans only with the people intended to receive them. Ask your church administrator to correct account details, report improper access, or request account and data deletion.

## Monitoring

The app records bounded local diagnostic codes and offers a reload screen after a render failure. Members can copy diagnostics manually. Supabase delivery logs report aggregate send, retry and invalid counts. Configure a staging alert for repeated delivery failures and a persistent retry backlog, then verify with test notifications. Hosted telemetry and alert routing still require a destination owned by the church.

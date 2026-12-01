# Setlist sharing

The card menu shows the full setlist photo for download or photo sharing. That photo includes assignments. The share dialog defaults to the sign-in-required app link. Members can review and deliberately publish a separate public card containing the service type and date.

The app URL is `https://moaedigitals.github.io/QNLBC-APP/?setlist=<UUID>#home`. The public preview link serves its own image and directs visitors to the authenticated setlist. A public preview expires after seven days. Its creator or an administrator can revoke it from the share dialog. A messaging service may retain a copy it already received. [Worker setup and cutover](../cloudflare/README.md)

## Android readiness

Official Capacitor Share and Filesystem plugins are registered. Images are written to app cache for native sharing. The app listens for both cold-start and running-app URLs, but automatic HTTPS app opening is **not activated** until verified Android App Links are configured and an updated APK is installed.

GitHub Pages can remain the host. Domain verification must be served at the **host root**:
`https://moaedigitals.github.io/.well-known/assetlinks.json`

A file under `/QNLBC-APP/.well-known/` does not satisfy Android verification. Hosting the root file requires the account's root Pages site (normally the `moaedigitals.github.io` repository), or a later custom domain. The statement must name `com.qnlbc.churchapp` and the actual installed app's public SHA-256 signing-certificate fingerprint (Play App Signing's fingerprint for Play installs). Do not publish a keystore or signing password.

Once root hosting and the release certificate are available:
1. Publish the Digital Asset Links statement at that root URL over HTTPS, without redirects.
2. Add an `android:autoVerify="true"` VIEW/BROWSABLE/DEFAULT intent filter for HTTPS host `moaedigitals.github.io`, restricted to `/QNLBC-APP/`, in MainActivity's manifest entry.
3. Build and install the updated Android app, then verify link association on a device.
4. Test the same shared URL with the app installed, with it stopped/running, without it installed, and with a signed-out account. Messenger's in-app browser can still influence how it hands links to Android.

Documentation: https://developer.android.com/training/app-links/about and https://capacitorjs.com/docs/apis/share

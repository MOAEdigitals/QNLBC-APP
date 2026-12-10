# QNLBC interface standards

## UI rollback, November 8, 2026

The user restored the interface to `restore/qnlbc-before-ios-ui-2026-11-08` (`bccf16393c45d91ab3b724d57781ec3fd1333e3e`). Do not reintroduce the rejected floating navigation, grouped-settings redesign or compact grouped Activities/Recognitions/Choir rows without a new request. Keep the existing security protections and the corrected browser close/refresh warning: ordinary browsing/search and untouched editors do not warn; actual unsaved form edits do. Preserve the independent native/web Back/Exit confirmation. This rollback changes presentation only; live database records are not reverted.

- Use `SheetSelect` for selection fields; retain option values, disabled choices and required validation. Native HTML select menus are not part of the app UI.
- Use `SheetDateField` for date, local date/time and time fields. Its change values retain the existing ISO date and 24-hour time formats.
- Use `BottomSheet` for pickers and filtered lists on desktop and mobile. Include a handle, title, close action, clear selection states and optional search. Back, Escape and backdrop dismiss the top sheet; keyboard focus returns to the opener.
- Use `await confirmAction(message)` before a consequential action and return when it resolves false. Use `showAppMessage` for app notices. The app host renders these as sheets; do not use native alert/confirm/prompt dialogs.
- Dark colors: background `#0a0f1d`, surface `#131c31`, field `#0d1527`, border `#1f2d4a`, primary `#1d63ed`, white text, muted `#8e9bb0`. Use the shared CSS variables and existing primary/secondary button classes.
- Fields have labels above them and rounded, recessed surfaces. Sheet controls have at least 44px touch targets and respect safe areas, keyboard viewport height and reduced motion.
- Full-screen editors and action overflow menus remain distinct from selection fields. Preserve existing permissions, validation and save behavior when changing presentation.

## Navigation and gestures (December 10, 2026)

Bottom bar (Dec 10 UX review, Option A): Schedules, Setlists, Songs, Celebrants, Profile. Schedules is first and is where the app opens. Each tab has its own icon (Schedules calendar, Setlists list of songs, Songs note, Celebrants cake); "Celebrants" is the bar and header name of the Recognitions tab. The Profile tab icon is the signed-in person's photo (their initial when there is none). Profile is a page of its own: photo, name, role, tappable numbers (Duties, Outlines, Verses; Verses opens the Bible's My Study filtered to Collections, the saved verses it counts), Edit profile, a **This Sunday** card, tool tiles (Bible, Outlines, Notepad), a row of Bible tool tiles (My Study, Topics, Reading Plans, and Send verse for admins) and My upcoming duties. Each Bible tool tile opens that screen directly; its ← Profile link and Back return to Profile. The Bible reader no longer lists these tools; its sheet is Reading settings only. The This Sunday card (coming Sunday, or today on a Sunday, Manila date) has one tappable line per role: the Sunday setlist with the person's own roles and the presider (opens the setlist), this week's celebrants (Thursday to Wednesday window, opens Celebrants), Pastor's outline for that date (opens it in the reader), today's verse when one was sent, and Continue reading (next unread day of the started plan with most progress) or Start a reading plan. Settings is not on that page; the header gear opens it as a separate page that keeps the existing plain Settings list and screens.

Every new screen, sheet, search or open panel must register with `useBackLayer`, and every screen opened from another screen must be listed in `PARENT_SCREEN`, so Back always walks the real screen order (see docs/back-navigation.md). Never let Back skip to another tab.

- **Back** (Android button, edge gesture, browser Back, on-screen ← link): close the innermost thing first; then the parent screen; then Schedules; then ask Exit App?.
- **Swipe left/right** on a bottom-bar tab: next/previous sub-tab, then the next/previous tab. It does not wrap and never swipes into or out of Profile or the Bible. Swipes that start within 32px of a screen edge belong to the system Back gesture.
- **Swipe left/right in the Bible reader**: next/previous chapter.
- **Tap** a verse: select it and show its tools (bookmark, copy, share, highlight, note, collections, study). Tap again or Back to close.
- **Long-press**: native text selection for copying; it never navigates.
- Elements that handle their own horizontal gestures set `data-no-swipe`.
- Touch screens show a one-time tip on the bottom-bar tabs that swiping moves between sections and tabs (`SwipeTip`). "Got it" or the first successful swipe hides it for good.

Notifications: one bell, top right of the header, with the unread count, on every bottom-bar tab and the Profile page. It is hidden on detail pages (the Bible/Sermons screens and the Settings page) and there is no second Notifications button anywhere. Notification preferences (sound, daily verse on/off, time and language) live in Settings → Notifications. Admins send a Bible verse from Profile's Send verse tile.

A Sunday setlist, when expanded, shows a **Sermon outline** button when Pastor posted an outline for that date (opens it in the reader; Back and the ← link return to Setlists) and a **Celebrants this week** box for the presider (that Sunday's Thursday to Wednesday window; tap opens Celebrants).

Profile opens Bible and Sermon outlines as separate screens, so those screens have no Bible/Sermons switch; "Insert in outline" from a verse still jumps straight to Sermons.

Sermon outline reader: the **Project** button (presentation icon) opens a full-screen, black projection for the AVP laptop. The title slide comes first; headings start a slide, blank lines or rules end one, and long slides are cut into six blocks. Pasted sizes, fonts, backgrounds and dark text colors are dropped so text stays readable on the TV. Next: tap the right two-thirds, →, ↓, Space, Enter or Page Down. Previous: tap the left third, ←, ↑ or Page Up. Esc or Back closes it.

Songs: an open song shows **Coming up**, up to four places it is scheduled next (setlist, Song Number, Practice), soonest first. Each opens that entry: the setlist, the Song Number, or the Practice detail in Schedules.

Schedules sub-tabs: Activities, Song Numbers, Practice. The Choir sub-tab was removed on Dec 10 2026 at the owner's request; choir lyrics go straight into Songs. The `choir_entries` table and its data are kept, untouched.

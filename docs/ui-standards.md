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

Bottom bar (Dec 10 UX review, Option A): Schedules, Setlists, Songs, Celebrants, Profile. Schedules is first and is where the app opens. Each tab has its own icon (Schedules calendar, Setlists list of songs, Songs note, Celebrants cake); "Celebrants" is the bar and header name of the Recognitions tab. The Profile tab icon is the signed-in person's photo (their initial when there is none). Profile is a page of its own: photo, name, role, tappable numbers (Duties, Outlines, Verses; Verses opens the Bible's My Study filtered to Collections, the saved verses it counts), Edit profile, a **Sunday checklist** (coming Sunday, or today on a Sunday, Manila date) that lists only what is still missing, checked from the data: no setlist; setlist songs without a Minus One; no special number, or one without a song or lyrics; no choir song, or one without lyrics; no sermon outline for that date; and Read your Bible today (a chapter shown in the reader on this device today counts; tap continues the reading plan). Each line opens where it is fixed. No announcements or info (celebrants, events) go here. When nothing is missing it shows All set. Settings is not on that page; the header gear opens it as a separate page that keeps the existing plain Settings list and screens.

Every new screen, sheet, search or open panel must register with `useBackLayer`, and every screen opened from another screen must be listed in `PARENT_SCREEN`, so Back always walks the real screen order (see docs/back-navigation.md). Never let Back skip to another tab.

- **Back** (Android button, edge gesture, browser Back, on-screen ← link): close the innermost thing first; then the parent screen; then Schedules; then ask Exit App?.
- **Swipe left/right** on a bottom-bar tab: next/previous sub-tab, then the next/previous tab. It does not wrap and never swipes into or out of Profile or the Bible. Swipes that start within 32px of a screen edge belong to the system Back gesture.
- **Swipe left/right in the Bible reader**: next/previous chapter.
- **Tap** a verse: select it and show its tools (bookmark, copy, share, highlight, note, collections, study). Tap again or Back to close.
- **Long-press**: native text selection for copying; it never navigates.
- Elements that handle their own horizontal gestures set `data-no-swipe`.
- Touch screens show a one-time tip on the bottom-bar tabs that swiping moves between sections and tabs (`SwipeTip`). "Got it" or the first successful swipe hides it for good.

Notifications: one bell, top right of the header, with the unread count, on every bottom-bar tab and the Profile page. It is hidden on detail pages (the Bible/Sermons screens and the Settings page) and there is no second Notifications button anywhere. Notification preferences (sound, daily verse on/off, time and language) live in Settings → Notifications. There is no Send verse tool (removed Dec 10, 2026, so every member sees the same Bible tools); the daily verse notification still runs.

A Sunday setlist, when expanded, shows a **Sermon outline** button when Pastor posted an outline for that date (opens it in the reader; Back and the ← link return to Setlists) and a **Celebrants this week** box for the presider (that Sunday's Thursday to Wednesday window; tap opens Celebrants).

Profile opens Bible and Sermon outlines as separate screens, so those screens have no Bible/Sermons switch; "Insert in outline" from a verse still jumps straight to Sermons.

Sermon outline reader: the **Project** button (presentation icon) opens a full-screen, black projection for the AVP laptop. The title slide comes first; headings start a slide, blank lines or rules end one, and long slides are cut into six blocks. Pasted sizes, fonts, backgrounds and dark text colors are dropped so text stays readable on the TV. Next: tap the right two-thirds, →, ↓, Space, Enter or Page Down. Previous: tap the left third, ←, ↑ or Page Up. Esc or Back closes it.

Songs: an open song has no Coming up list (removed Dec 10, 2026 at Marius's request); the song list row still shows "Currently scheduled" with the next setlist date.

Profile back behaviour (Dec 10, 2026): Screens opened from Profile (Bible, Sermon outlines, Settings) have no in-page back link: Back is a chevron left of the title in the top bar, and it uses the same history step as the phone Back (a verse opened from a tool returns to that tool, then Profile; an outline opened from a Setlist returns to Setlists). The Bible reader controls row is hidden on tool screens. a verse opened from My Study, Topics or Reading Plans shows "← <tool>" and Back returns to that tool as it was left (search, open topic, scroll); the next Back returns to Profile. Setlists or Schedules opened from the Sunday checklist or a duty go Back to Profile. There is no Edit profile button on Profile (removed Dec 10, 2026); account details are in Settings (gear). The Bible book picker has no "Jump within" verse selector.

Profile "My upcoming duties" lists every future setlist where the person is presider or song leader (matched by display name or username), as a timeline (not cards): date and "In N days" above the role, the next one marked "Next" with a filled dot, all shown. Tapping one opens that setlist. Sunday checklist items clear only when the data is saved; "Read your Bible today" clears after a minute in the reader.

Profile tiles (Dec 10, 2026, Marius): one 3-column grid of same-size rectangle tiles, icon and name only, in this order: Bible, Reading Plans, Topics / My Study, Notes (Notepad), Outlines.

Notepad search (Dec 10, 2026, Marius): tapping search replaces the Notepad header row with a top-bar-style field (search icon, input, clear/close X), same as the app top bar search. No separate search row in the page body.

Search on Bible screens uses the app's top bar search (magnifier by the bell), like every tab: Bible text (a reference such as "Juan 3:16" offers "Open John 3:16"; 2+ letters list keyword results as you type), Topics (results as you type), My Study (notes, tags, collections). Reading Plans has no search. The top bar search registers in a layout effect so fast typing never drops letters.

Profile numbers (Dec 10, 2026, Marius): three personal counts. Verses = verses marked in the Bible (bookmark, highlight, note, tag or collection; same as My Study, synced), tap opens My Study. Plans = reading plans with every day checked, tap opens Reading Plans. Streak = days in a row with a Bible chapter read for a minute (this device), tap opens the Bible. No Duties count: the My upcoming duties timeline below already shows them.

Bible verse actions (Dec 10, 2026, Marius): tapping a verse opens a compact bottom sheet (light backdrop so the text stays readable) with the verse, a row of highlight colour dots and an icon grid: Share, Image, Note, Tags, Collection, Study, Outline (Outline only where inserting into an outline is possible). Note, Tags, Collection and Study open their fields only when tapped. Gestures (changed Dec 10 by Marius): tap opens the sheet right away (no double-tap). Hold a verse to start selecting; taps then add or remove verses, and the bottom bar (in place of chapter navigation) highlights, removes highlight, copies or shares all selected verses (consecutive verses join as ranges, e.g. Juan 3:16-18). Back or X clears the selection. Bookmark and highlight are one thing: there is no Bookmark button, and older bookmark-only verses show as yellow highlights and count under Highlights in My Study.

Bible book picker (Dec 10, 2026, Marius): one continuous scroll of all books, with an "Old Testament" header before Genesis and a "New Testament" header before Matthew (no tabs). Study panels show no "Source: ..." attribution lines. Verse study order: Scofield notes on top, shown open (1917 Scofield Reference Notes, chosen by Marius; replaced Matthew Henry, which is Presbyterian; only verses with a note show it), then Original word (was "Strong’s lookup", hint "Tap a word to see its Hebrew/Greek meaning."), then Cross-references last, collapsed with a count; "More cross-references" sits inside it. "See Scofield \"Book C:V\"" pointers are tappable ("Scofield note on Psalms 19:9") and open that main note inline, one level deep. Verses with a Scofield note show a small sky-blue dot after the text (and on the Study tile), from public/bible/study/notes-index.json.

Bible reference search (Dec 10, 2026, Marius): forgiving. "john 3 16", "jn 3.16", "JUAN 3:16" and "john 3:16-18" all open John 3:16. Book names accept any case, abbreviations, unique prefixes ("habb", "zeph"), Tagalog short names without "Mga Taga" ("filipos") and small typos ("ecclesiates", "habakuk", "deutoronomy"). While typing, up to 5 matching books show as tap chips under the top bar search (with the typed chapter/verse), so hard names need not be spelled out.

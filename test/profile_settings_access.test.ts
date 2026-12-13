import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { swipeDestination } from '../src/utils/swipeNavigation.ts';

test('Profile is the last bottom tab, shows the person\'s photo, and keeps Bible tools on its own page',()=>{
 const nav=readFileSync('src/components/BottomNav.tsx','utf8');
 const ids=[...nav.matchAll(/id: '([a-z-]+)' as AppTab/g)].map(match=>match[1]);
 assert.deepEqual(ids,['special-numbers','recognitions','songs','home','settings']);
 assert.match(nav,/label: 'Profile'/);
 assert.match(nav,/tab\.id === 'settings' && activeTab === 'outlines'/);
 assert.match(nav,/data-profile-avatar/);
 const profile=readFileSync('src/components/ProfileHome.tsx','utf8');
 for(const label of ['Bible','Reading Plans','Topics','My Study','Notes','Outlines']) assert.ok(profile.includes(`['${label}', `),label);
 for(const stat of ['Verses','Plans','Streak']) assert.ok(profile.includes(`['${stat}', `));
 assert.match(profile,/My upcoming duties/);
 assert.doesNotMatch(profile,/Appearance|People & Accounts|Sign out/);
 const app=readFileSync('src/App.tsx','utf8');
 assert.match(app,/currentTab === 'settings' && profileView === 'home' && <ProfileHome/);
 assert.match(app,/onOpenSettings=\{currentTab === 'settings' && profileView === 'home' \? \(\) => openSettingsPage\(\) : undefined\}/);
 assert.match(app,/useBackLayer\(currentTab === 'settings' && profileView === 'settings', \(\) => setProfileView\('home'\)\)/);
 assert.match(app,/currentTab === 'settings' && profileView === 'settings' && !offlineReadOnly && \(!loadedSectionsRef/);
 const header=readFileSync('src/components/Navbar.tsx','utf8');
 assert.match(header,/aria-label="Settings"/);
 assert.doesNotMatch(header,/User Profile & Settings/);
});

test('Back walks Bible to Profile to Schedules, and swipes stay within the bottom-bar tabs',()=>{
 // Behaviour of the parent map is exercised in app_exit_guard.test.ts.
 assert.match(readFileSync('src/hooks/useAppExitGuard.ts','utf8'),/PARENT_SCREEN: Record<string, string> = \{ outlines: 'settings' \}/);
 assert.equal(swipeDestination('home',undefined,1),null);
 assert.equal(swipeDestination('outlines',undefined,-1),null);
 const reader=readFileSync('src/features/bible/BibleReader.tsx','utf8');
 for(const layer of ["useBackLayer(mode !== 'Reader'","<BottomSheet open={!!sheetPosition}"]) assert.ok(reader.includes(layer),layer); // the verse actions sheet owns its Back layer
 // Bible search is the app's top bar search, whose own Back layer closes and clears it.
 assert.match(reader,/useHeaderSearch\(mode === 'Reader' \? \{ value: query/);
 assert.match(reader,/id="bible-chapter" data-no-swipe onTouchStart/);
});

test('one notification bell: header only, hidden on Bible and Settings pages; reminder settings live in Settings',()=>{
 const app=readFileSync('src/App.tsx','utf8');
 assert.match(app,/onOpenNotifications=\{offlineReadOnly \|\| currentTab === 'outlines' \|\| \(currentTab === 'settings' && profileView !== 'home'\) \? undefined/);
 const profile=readFileSync('src/components/ProfileHome.tsx','utf8');
 assert.doesNotMatch(profile,/>Notifications<\/button>/);
 const settings=readFileSync('src/components/SettingsTab.tsx','utf8');
 assert.match(settings,/aria-label="My account"/);
 assert.match(settings,/\['notifications', Bell, /);
 assert.match(settings,/settingsSection === 'notifications'[\s\S]*?<NotificationSoundSettings[\s\S]*?<BibleReminders [^\n]*show="daily"/);
 const reader=readFileSync('src/features/bible/BibleReader.tsx','utf8');
 // Send verse was removed so everyone sees the same Bible tools.
 assert.doesNotMatch(reader,/Send verse|BibleReminders/);
 assert.doesNotMatch(profile,/Send verse/);
});

test('Profile numbers are personal (Verses, Plans, Streak), and a one-time swipe tip explains swiping',()=>{
 const profile=readFileSync('src/components/ProfileHome.tsx','utf8');
 assert.doesNotMatch(profile,/\['Outlines', outlines|savedVerses/);
 const app=readFileSync('src/App.tsx','utf8');
 assert.match(app,/<SwipeTip tab=\{currentTab\} \/>/);
 const reader=readFileSync('src/features/bible/BibleReader.tsx','utf8');
 // My Study is the list of highlighted verses (Marius, Dec 11); it has no filter, so Profile's Verses opens straight to it.
 assert.doesNotMatch(reader,/setFilter|Filter study entries/);
 assert.match(reader,/return item\.bookmark \|\| item\.color;/);
 const swipe=readFileSync('src/components/SwipeNavigation.tsx','utf8');
 assert.match(swipe,/markSwipeTipSeen\(\);/);
 const nav=readFileSync('src/components/BottomNav.tsx','utf8');
 assert.match(nav,/label: 'Celebrants'.*icon: Cake/);
 assert.match(nav,/label: 'Setlists'.*icon: ListMusic/);
});

test('Bible tools are Profile tiles that open straight to the tool, with Back to Profile',()=>{
 const profile=readFileSync('src/components/ProfileHome.tsx','utf8');
 assert.match(profile,/aria-label="Bible tools"/);
 for(const tool of ['My Study','Topics','Reading Plans']) assert.ok(profile.includes(`['${tool}', `),tool);
 const app=readFileSync('src/App.tsx','utf8');
 assert.match(app,/onOpenBibleTool=\{mode => \{ handleNavigateTab\('outlines'\); setBibleModeRequest\(\{ mode \}\); \}\}/);
 assert.match(app,/onExitTool=\{\(\) => handleNavigateTab\('settings'\)\}/);
 const reader=readFileSync('src/features/bible/BibleReader.tsx','utf8');
 assert.match(reader,/useBackLayer\(mode !== 'Reader' && !onExitTool/);
 assert.doesNotMatch(reader,/modes\.slice\(1\)/);
});

test('Back from a verse opened in a Bible tool returns to that tool, and Profile-opened tabs return to Profile', () => {
  const reader = readFileSync('src/features/bible/BibleReader.tsx', 'utf8');
  assert.match(reader, /if \(mode !== 'Reader'\) \{ setReturnTo\(mode\);/);
  assert.match(reader, /useBackLayer\(mode === 'Reader' && !!returnTo, backToTool\)/);
  assert.match(reader, /<div hidden=\{mode === 'Reader'\}>/);
  const app = readFileSync('src/App.tsx', 'utf8');
  assert.match(app, /setParentOverride\(profileReturnTab, 'settings'\)/);
  assert.match(app, /onLeaveStartSection=\{settingsStartSection \? \(\) => setProfileView\('home'\) : undefined\}/);
  const picker = readFileSync('src/features/bible/BibleBookPicker.tsx', 'utf8');
  assert.doesNotMatch(picker, /Jump within/);
  assert.match(picker, /book.id === 'GEN' \? 'Old Testament' : book.id === 'MAT' \? 'New Testament'/);
  assert.doesNotMatch(picker, /role="tablist"/);
  const study = readFileSync('src/features/bible/VerseStudy.tsx', 'utf8');
  assert.doesNotMatch(study, /Source: |Strong’s lookup|Matthew Henry/);
  // Scofield, Robertson and Spurgeon came back as online-only choices (commentaries.json), not hard-coded sections.
  assert.doesNotMatch(study, /Scofield notes<\/h4>|Robertson’s Word Pictures<\/h4>|Treasury of David<\/summary>/);
  assert.ok(study.indexOf('<Commentaries reference') < study.indexOf('>Hebrew/Greek meaning</summary>') && study.indexOf('>Hebrew/Greek meaning</summary>') < study.indexOf('Cross-references <span'), 'Commentary, then Hebrew/Greek meaning, then cross-references');
  // Hebrew/Greek meaning (was "Original word") stays collapsed until opened (Marius, Dec 10).
  assert.match(study, /<details className="space-y-2" open=\{view.words\}[\s\S]{0,120}?<summary[^>]*>Hebrew\/Greek meaning/);
  assert.match(study, /<details className="space-y-2" open=\{view.crossRefs\}[\s\S]{0,120}?<summary[^>]*>Cross-references/);
  // Back from a verse opened in Study returns to that verse with Study open as it was (Marius, Dec 10).
  assert.match(reader, /useBackLayer\(mode === 'Reader' && studyDepth > 0, backToStudy\)/);
  // The verse sheet is Study itself now (Marius, Dec 13), so it reopens with the same sections open.
  assert.match(reader, /setStudyView\(last\.view\);\s*setOpenVerse\(last\.verse\)/);
  assert.match(study, /const open = \(ref: VerseRef\) => openVerse\(ref, \{ \.\.\.view, scroll:/);
  // Reading settings > Commentary: each account turns commentaries on or off; Study shows only those.
  // It moved out of Settings into the reader's Reading settings sheet (Marius, Dec 11).
  assert.doesNotMatch(readFileSync('src/components/SettingsTab.tsx', 'utf8'), /CommentarySettings|Bible commentary/);
  assert.match(reader, /<h3 id="reading-commentary"[^>]*>Commentary<\/h3>\s*\{panel === 'tools' && <CommentarySettings/);
  assert.match(study, /commentariesFor\(book\)\.filter\(item => enabled\.includes\(item\.id\)\)/);
});

test('commentary text has a clear hierarchy', () => {
  const study = readFileSync('src/features/bible/VerseStudy.tsx', 'utf8');
  for (const piece of ["kind: 'section'", "kind: 'footnote'", 'Read more', 'Show less', 'Note on {referenceLabel(seeRef)}', 'aria-label="Commentary"']) assert.ok(study.includes(piece), piece);
});

test('Tags and Collections are gone from the Bible UI (Marius, Dec 10)', () => {
  const reader = readFileSync('src/features/bible/BibleReader.tsx', 'utf8');
  assert.doesNotMatch(reader, /<option value="collections">|Search notes, tags, collections|item\.collections \?\? \[\]\)\]\.some/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { initialAppTab } from '../src/utils/tabNavigation.ts';

test('first open with no tab and unknown URLs default to Schedules', () => {
  for (const hash of ['', '#', '#unknown', '#constructor', '#Songs']) {
    assert.equal(initialAppTab(hash), 'special-numbers');
  }
});

test('refresh preserves each main tab from its URL', () => {
  for (const tab of ['home', 'recognitions', 'special-numbers', 'songs', 'outlines', 'settings']) {
    assert.equal(initialAppTab(`#${tab}`), tab);
  }
});

test('Bible lives in Profile, opens the reader first, and keeps Sermons out of Schedules', async()=>{
 const {readFileSync}=await import('node:fs');
 const nav=readFileSync('src/components/BottomNav.tsx','utf8');
 const ids=[...nav.matchAll(/id: '([^']+)' as AppTab/g)].map(match=>match[1]);
 assert.deepEqual(ids,['special-numbers','recognitions','songs','home','settings']);
 assert.match(readFileSync('src/components/ProfileHome.tsx','utf8'),/\['Bible', BookOpen, onOpenBible\]/);
 const schedules=readFileSync('src/components/SpecialNumberTab.tsx','utf8');
 assert.doesNotMatch(schedules,/setActiveSubTab\('outlines'\)|<SermonOutlines/);
 const app=readFileSync('src/App.tsx','utf8');
 assert.match(app,/useState<'sermons' \| 'bible'>\('bible'\)/);
 assert.match(app,/if \(newTab === 'outlines'\) \{\s*setOutlinesSection\('bible'\)/);
 // Profile opens Bible and Sermons separately, so there is no Bible/Sermons switch. Send to Outline is gone (Marius, Dec 11).
 assert.doesNotMatch(app,/aria-label="Bible sections"/);
 assert.doesNotMatch(app,/onInsertVerse|PendingOutlineVerse/);
 assert.match(app,/currentTab === 'outlines' && bibleMode !== 'Reader' \? bibleMode/);
 assert.match(app,/onModeChange=\{setBibleMode\}/);
 assert.match(app,/currentTab === 'outlines'[\s\S]*?<SermonOutlines [^\n]*readOnly=\{offlineReadOnly\} currentUser=\{currentUser\} collapseSignal=\{collapseSignals.outlines\}/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Profile is the last bottom tab and holds Bible, outlines, notepad and settings',()=>{
 const nav=readFileSync('src/components/BottomNav.tsx','utf8');
 assert.doesNotMatch(nav,/id: 'outlines'/);
 const ids=[...nav.matchAll(/id: '([a-z-]+)' as AppTab/g)].map(match=>match[1]);
 assert.deepEqual(ids,['home','recognitions','special-numbers','songs','settings']);
 assert.match(nav,/label: 'Profile'/);
 assert.match(nav,/tab\.id === 'settings' && activeTab === 'outlines'/);
 const profile=readFileSync('src/components/ProfileHome.tsx','utf8');
 for(const label of ['Bible','Sermon outlines','Notepad']) assert.ok(profile.includes(`['${label}',`));
 const app=readFileSync('src/App.tsx','utf8');
 assert.match(app,/currentTab === 'settings' && !isSettingsSectionOpen && <div className="mb-5"><ProfileHome/);
 assert.match(app,/← Profile<\/button>/);
 const header=readFileSync('src/components/Navbar.tsx','utf8');
 assert.match(header,/settings: 'Profile'/);
 assert.doesNotMatch(header,/User Profile & Settings/);
});

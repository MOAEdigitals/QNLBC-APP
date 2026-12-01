import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const practiceTab = readFileSync('src/components/SpecialNumberTab.tsx', 'utf8');
const trackRow = readFileSync('src/components/PracticeAudioTrackRow.tsx', 'utf8');
const app = readFileSync('src/App.tsx', 'utf8');

test('saved practices present vocal and backing audio in one mixer', () => {
  assert.match(practiceTab, /Audio mixer/);
  assert.match(practiceTab, /No rehearsal audio yet/);
  assert.match(practiceTab, /handleOpenAddVocalPartModal\(group, undefined, 'record'\)/);
  assert.match(practiceTab, /handleOpenAddTrackModal\(group\)/);
});

test('audio mixer rows stay compact on mobile and expose icon controls', () => {
  assert.match(trackRow, /if \(normalized\.startsWith\('soprano'\)\) return 'S'/);
  assert.match(trackRow, /if \(normalized\.startsWith\('alto'\)\) return 'A'/);
  assert.match(trackRow, /onClick=\{handleTogglePlay\}[\s\S]*?aria-label=\{`\$\{isCurrentlyPlaying \? 'Pause' : 'Play'\} \$\{badgeLabel\} track`\}/);
  assert.match(trackRow, /aria-label="Track options"/);
  assert.doesNotMatch(trackRow, /id=\{`play-btn-\$\{id\}`\}/);
  assert.doesNotMatch(trackRow, />Actions<\/span>/);
});

test('mixer uses one-line waveform rows without visible performer names or a lower player', () => {
  assert.match(trackRow, /const waveformBars = Array\.from\(\{ length: 36 \}/);
  assert.match(trackRow, /aria-label=\{`Seek \$\{badgeLabel\} track`\}/);
  assert.doesNotMatch(trackRow, /\{performerName\}\s*<\/h5>/);
  assert.doesNotMatch(trackRow, /id=\{`loop-btn-\$\{id\}`\}/);
});

test('practice details do not render a second expanded audio player below the mixer', () => {
  assert.doesNotMatch(practiceTab, /InlinePracticeAudioPlayer/);
  assert.doesNotMatch(practiceTab, /activeInlineTrack/);
});

test('track saves use a synchronous lock and a stable id so double taps and retries are idempotent', () => {
  assert.match(practiceTab, /const savingTrackRef = useRef\(false\)/);
  assert.match(practiceTab, /trackSubmissionIdRef\.current = generateUUID\(\)/);
  assert.match(practiceTab, /savingTrackRef\.current\) return/);
  assert.match(practiceTab, /disabled=\{isUploadingCloudMedia \|\| isSavingTrack \|\| !trackUrlOrData\.trim\(\)\}/);
  assert.match(practiceTab, /<span>\{isSavingTrack \? 'Saving…' : 'Syncing Cloud\.\.\.'\}<\/span>/);
  assert.doesNotMatch(practiceTab, /Track saved\./);
  assert.doesNotMatch(practiceTab, /trackSaveNotice/);
});

test('practice creation does not expose a separate practice date or time', () => {
  assert.doesNotMatch(practiceTab, /value=\{editingPractice\.practiceDate \|\| ''\}/);
  assert.doesNotMatch(practiceTab, /value=\{editingPractice\.practiceTime \|\| ''\}/);
  assert.doesNotMatch(practiceTab, /1\. Choose the song and practice details/);
  assert.match(practiceTab, /disabled=\{isSavingPractice\}[\s\S]*?Close practice form/);
});

test('saved practice cards open from the whole card and use icon-only header controls', () => {
  assert.match(practiceTab, /if \(!isSelected\) setSelectedPracticeId\(group\.id\)/);
  assert.match(practiceTab, /aria-label="Practice actions"/);
  assert.doesNotMatch(practiceTab, /aria-label="Close practice"/);
  assert.match(app, /aria-label="Close saved practice"/);
  assert.match(app, /data-practice-detail-header="true"/);
  assert.match(app, /<Users className="h-4 w-4[\s\S]*?<span>Practice<\/span>/);
  assert.match(app, /aria-label="Close saved practice"[\s\S]*?<X className="h-5 w-5"/);
  assert.match(app, /isPracticeDetailOpen \? \(/);
  assert.doesNotMatch(practiceTab, />Open<\/button>/);
  assert.doesNotMatch(practiceTab, /<summary>Actions<\/summary>/);
  assert.doesNotMatch(practiceTab, /← All practices/);
});

test('practice header shows the song and optional group without an event or leading date icon', () => {
  const start = practiceTab.indexOf('{/* Card Header */}', practiceTab.indexOf('id={`practice-card-'));
  const header = practiceTab.slice(start, practiceTab.indexOf('<div className="flex shrink-0 items-center gap-1">', start));
  assert.match(header, /min-w-0 flex-1/);
  assert.match(header, /group.songTitle/);
  assert.match(header, /group.groupName\?\.trim\(\)/);
  assert.doesNotMatch(header, /CardDate|assignedEvent|Worship Team/);
});

test('opened practice keeps lyrics expanded and hides its new-practice FAB', () => {
  const practiceSection = practiceTab.slice(practiceTab.indexOf("{activeSubTab === 'practice' && ("), practiceTab.indexOf("{activeSubTab === 'choir' && ("));
  assert.doesNotMatch(practiceSection, /View lyrics/);
  assert.doesNotMatch(practiceTab, /expandedLyricsGroupIds/);
  assert.match(practiceTab, /max-h-none overflow-visible whitespace-pre-wrap/);
  assert.match(practiceTab, /!\(activeSubTab === 'practice' && selectedPracticeId\)/);
});

test('practice cards and details omit audio-track totals', () => {
  assert.doesNotMatch(practiceTab, /\} audio track\{/);
  assert.doesNotMatch(practiceTab, /audio track\{\(\(group\.vocalParts/);
});

test('practice lyrics auto-grow without an expand control', () => {
  const autoGrow = readFileSync('src/components/AutoGrowTextarea.tsx', 'utf8');
  assert.match(practiceTab, /AutoGrowTextarea/);
  assert.match(autoGrow, /textarea\.style\.height = `\$\{textarea\.scrollHeight\}px`/);
  assert.match(autoGrow, /resize-none overflow-hidden/);
  assert.doesNotMatch(practiceTab, /setIsPracticeModalLyricsExpanded/);
  assert.doesNotMatch(practiceTab, /Edit lyrics full screen/);
  assert.match(practiceTab, /value=\{editingPractice\.lyrics \|\| ''\}/);
  assert.match(practiceTab, /setScheduledLyricsChanged\(true\)/);
  assert.match(practiceTab, /mode === 'select' \? 'Select song' : 'Create song'/);
  assert.match(practiceTab, /useState<'select' \| 'create'>\('select'\)/);
  assert.match(practiceTab, /lyricsSnapshot: lyrics/);
});

test('voice and backing-track forms no longer ask for a singer or track name', () => {
  assert.doesNotMatch(practiceTab, /placeholder="Enter member name\(s\)\.\.\."/);
  assert.doesNotMatch(practiceTab, /id="special-track-title"/);
  assert.doesNotMatch(practiceTab, />\s*Singer\(s\)\s*</);
});

test('practice and track menus close on outside taps', () => {
  assert.match(practiceTab, /details\.practice-actions\[open\]/);
  assert.match(practiceTab, /document\.addEventListener\('pointerdown', closeOpenPracticeMenus, true\)/);
  assert.match(trackRow, /document\.addEventListener\('pointerdown', handleClickOutside, true\)/);
});

test('existing audio cannot be replaced or re-recorded from its options menu', () => {
  assert.doesNotMatch(trackRow, /Upload \/ Replace Audio File/);
  assert.doesNotMatch(trackRow, /Re-record Voice Take/);
  assert.match(trackRow, /!hasAudioSource && <button/);
  assert.match(trackRow, /onRecordNewAudio && !hasAudioSource/);
});

test('voice recording labels do not include a saved-at timestamp', () => {
  assert.match(practiceTab, /setVocalPartFileName\(`Voice Recording - \$\{vocalPartLabel\}`\)/);
  assert.doesNotMatch(practiceTab, /Voice Recording - \$\{vocalPartLabel\} \(\$\{new Date\(\)\.toLocaleTimeString/);
});

test('Practice uses the same cards and audio rows offline, without a date separator', () => {
  assert.match(app, /<SpecialNumberTab\s+readOnly=\{offlineReadOnly\}/);
  assert.match(app, /offlineText\?\.practice \?\? \[\] : practiceEntries/);
  const practiceSection = practiceTab.slice(practiceTab.indexOf("{activeSubTab === 'practice' && ("), practiceTab.indexOf("{activeSubTab === 'choir' && ("));
  assert.match(practiceSection, /filteredPracticeEntries\)\.map/);
  assert.doesNotMatch(practiceSection, /monthList\(/);
  assert.equal([...practiceSection.matchAll(/<PracticeAudioTrackRow[\s\S]*?offline=\{readOnly\}/g)].length, 2);
});

test('mixer starts audio within the tap and retries supported sources inside the app', () => {
  const tap = trackRow.slice(trackRow.indexOf('const handleTogglePlay'), trackRow.indexOf('// Direct upload'));
  assert.match(tap, /if \(audio.error\) audio.load\(\);/);
  assert.match(tap, /startPlayback\(audio\);\s*onPlay\(\);/);
  assert.doesNotMatch(tap, /window.open/);
  assert.match(trackRow, /mediaHash\(await dataUrlToBlob\(cached\)\) === hash/);
  assert.match(trackRow, /localAudio\?\.src === resolvedAudioSrc \|\| expired \? cloud/);
  assert.match(trackRow, /await getMediaPlaybackUrl\(audioUrl\)/);
  assert.doesNotMatch(trackRow, /currentTime = 1e101/);
  assert.match(practiceTab, /setPlayingTrackId\(current => current === part.id \? null : current\)/);
});

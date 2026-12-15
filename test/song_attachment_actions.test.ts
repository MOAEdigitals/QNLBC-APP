import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync('src/components/SongsTab.tsx', 'utf8').replace(/\r\n/g, '\n');

test('only Minus One tracks have a leading button, including older link attachments', () => {
  const plusOne = source.slice(source.indexOf('{/* Plus One (+1) Section */}'), source.indexOf('{/* Minus One (-1) Section */}'));
  const minusOne = source.slice(source.indexOf('{/* Minus One (-1) Section */}'), source.indexOf('{/* Song Card Footer'));
  assert.doesNotMatch(plusOne, /MinusOneCopyLink|renderMinusOneLead|<Link2|<FileAudio|<FileVideo|<FileImage/);
  assert.match(minusOne, /renderMinusOneLead\(\{ id: `legacy-\$\{song\.id\}`[^)]*urlOrData: song\.minusOneLink/);
  assert.match(minusOne, /renderMinusOneLead\(att, song\.title\)/);
});

test('uploaded Minus One tracks get a download button; YouTube and web links keep the link button (Dec 15)', () => {
  const lead = source.slice(source.indexOf('const renderMinusOneLead'), source.indexOf('const renderAttachmentActions'));
  assert.match(lead, /if \(!isDownloadableAudio\(attachment\)\) \{\s*return <MinusOneCopyLink/);
  assert.match(lead, /convertTrack\(attachment, undefined, songTitle\)/);
  assert.match(lead, /<Download /);
});

test('Minus One copy uses the original web link without starting playback', () => {
  const helper = source.slice(source.indexOf('function MinusOneCopyLink('), source.indexOf('function SongExpansion('));
  const copied: string[] = [];
  const context = {
    React,
    Link2: () => null,
    copyWithFeedback: (url: string) => { copied.push(url); },
    CopyLink: (_props: { url: string; name: string }): React.ReactElement<{ onClick: (event: { stopPropagation(): void }) => void }> | null => null,
  };
  runInNewContext(ts.transpileModule(helper + '\nthis.CopyLink = MinusOneCopyLink;', {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);

  const url = 'https://youtu.be/abcdefghijk?t=20';
  const button = context.CopyLink({ url: ' ' + url + ' ', name: 'Track' });
  assert.equal(button?.type, 'button');
  let stopped = false;
  button?.props.onClick({ stopPropagation: () => { stopped = true; } });
  assert.equal(stopped, true);
  assert.deepEqual(copied, [url]);
  assert.equal(context.CopyLink({ url: 'indexeddb:recording', name: 'Local recording' }), null);
});

test('attached song tracks use a three-dot menu with edit and delete actions', () => {
  assert.match(source, /aria-label=\{`Actions for \$\{attachment\.name\}`\}/);
  assert.match(source, /<MoreHorizontal className="h-4 w-4"/);
  assert.match(source, /handleOpenEditAttachment\(attachment, event\)/);
  assert.match(source, />Edit<\/button>/);
  assert.match(source, />Delete<\/button>/);
  assert.match(source, /existingAttachment[\s\S]*?attachments: existingAttachment[\s\S]*?\.map\(/);
  assert.doesNotMatch(source, /title="Delete attachment"/);
});

test('a failed track upload or save stays visible in the attachment editor', () => {
  const handlers = source.slice(source.indexOf('const handleFileUpload'), source.indexOf('const handleDeleteAttachment'));
  assert.doesNotMatch(handlers, /FileReader|saveAudioToStorage/);
  assert.match(handlers, /catch \(err\) \{\s+setAttachmentError/);
  assert.match(handlers, /await onSaveSong\(updatedSong\);\s+setIsAddingAttachment\(false\)/);
  assert.match(source, /attachmentError && <p role="alert"/);
});

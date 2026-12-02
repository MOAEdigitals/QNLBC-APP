import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { audioVersion } from '../src/utils/audioVersion.ts';
import * as practiceDurationCache from '../src/utils/practiceDurationCache.ts';

test('practice playback converts local recordings to blobs and recovers a failed cloud stream on the recording device', async () => {
  const dom=new JSDOM('<div id="root"></div>',{url:'https://example.test'});
  const globals:any={window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true};
  const old=Object.keys(globals).map(key=>Object.getOwnPropertyDescriptor(globalThis,key));
  Object.entries(globals).forEach(([key,value])=>Object.defineProperty(globalThis,key,{configurable:true,value}));
  const native=createRequire(import.meta.url), root=native('react-dom/client').createRoot(document.getElementById('root'));
  const audios:any[]=[], revoked:string[]=[];
  let blobs=0, fetches=0, plays=0, pauses=0, grants=0;
  const cloud = 'https://media.test/worship_media/verified/' + 'a'.repeat(64);
  const replacement = 'https://media.test/worship_media/verified/' + 'b'.repeat(64);
  const signed = cloud + '?expires=' + (Math.floor(Date.now() / 1000) + 600) + '&sig=test';
  class Audio extends dom.window.EventTarget {
    src=''; currentTime=0; duration=0; loop=false; preload=''; error:any=null;
    constructor(){super();audios.push(this);}
    pause(){} load(){} play(){plays++;return Promise.resolve();}
  }
  const exports:any={};
  runInNewContext(ts.transpileModule(readFileSync('src/components/PracticeAudioTrackRow.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,{
    exports,window:dom.window,document:dom.window.document,Audio,AbortSignal,console,
    URL: class extends URL {
      static createObjectURL() { return `blob:recording-${++blobs}`; }
      static revokeObjectURL(value: string) { revoked.push(value); }
    },
    fetch:async(url:string)=>{assert.equal(url,signed);fetches++;return {ok:true,blob:async()=>new Blob(['recording'],{type:'audio/webm'})};},
    require:(name:string)=>name==='react'?React:name==='@capacitor/core'?{Capacitor:{getPlatform:()=> 'web'}}
      :name.includes('audioStorage')?{getAudioFromStorage:async()=>null,subscribeToAudioUpdates:()=>()=>{}}
      :name.includes('audioCoordinator')?{registerActiveAudio(){},notifyAudioStopped(){}}
      :name.includes('mediaUtils')?{resolveMediaUrl:(url:string)=>url||''}
      :name.includes('cloudMediaStorage')?{dataUrlToBlob:async()=>new Blob(['recording'],{type:'audio/webm'})}
      :name.includes('useTrackUpload')?{useTrackUpload:()=>({uploadPhase:null})}
      :name.includes('audioVersion')?{audioVersion}
      :name.includes('practiceDurationCache')?practiceDurationCache
      :name.includes('r2Media')?{
        isManagedMediaUrl:(url:string)=>url===cloud || url===replacement, verifiedMediaHash:()=> 'a'.repeat(64), mediaHash:async()=> 'a'.repeat(64),
        getMediaPlaybackUrl:async(url:string)=>{assert.ok(url===cloud || url===replacement);grants++;return signed.replace(cloud,url);},
      }
      :new Proxy({},{get:()=>()=>null}),
  });
  const props={id:'track',badgeLabel:'Tenor 1',badgeCategory:'vocal_part',performerName:'Bro Eric',isCurrentlyPlaying:false,onPlay(){},onPause(){pauses++;},
    practice:{accountId:'member',practiceId:'practice',songTitle:'Song'}};
  try {
    await act(async()=>root.render(React.createElement(exports.PracticeAudioTrackRow,{...props,audioUrl:'data:audio/webm;base64,YQ=='})));
    assert.equal(audios.at(-1).src,'blob:recording-1','local data URL is decoded as a Blob for WebView playback');
    await act(async()=>root.render(React.createElement(exports.PracticeAudioTrackRow,{...props,audioUrl:cloud})));
    assert.equal(grants,1,'a visible private track gets a grant to preload metadata');
    const play=document.querySelector<HTMLButtonElement>('[aria-label="Play Tenor 1 track"]')!;
    const failing=audios.at(-1);
    assert.equal(failing.src,signed);
    failing.duration=Infinity;
    await act(()=>failing.dispatchEvent(new dom.window.Event('loadedmetadata')));
    failing.currentTime=16;
    await act(()=>failing.dispatchEvent(new dom.window.Event('seeked')));
    assert.equal(failing.currentTime,0,'metadata discovery leaves the track at the beginning');
    assert.equal(document.querySelector('[title="Track duration"]')?.textContent, '00:16');
    assert.equal(plays,0,'metadata is shown before playback');
    await act(async()=>play.click());
    assert.equal(grants,1,'playing reuses the preloaded grant');
    failing.error={code:2};
    await act(async()=>{failing.dispatchEvent(new dom.window.Event('error'));failing.dispatchEvent(new dom.window.Event('error'));await new Promise(resolve=>setImmediate(resolve));});
    assert.equal(pauses,0,'duplicate error events do not cancel an in-flight recovery');
    assert.equal(fetches,1,'failed stream retries the same cloud recording as fetched bytes');
    assert.equal(audios.at(-1).src,'blob:recording-2');
    assert.ok(revoked.includes('blob:recording-1'));
    await act(()=>play.click());
    assert.equal(plays,2);
    const audio=audios.at(-1);
    audio.duration=Infinity;
    audio.currentTime=3;
    await act(()=>audio.dispatchEvent(new dom.window.Event('timeupdate')));
    assert.equal(document.querySelector('[title="Track duration"]')?.textContent, '00:16');
    audio.duration=12;
    audio.currentTime=3;
    await act(()=>audio.dispatchEvent(new dom.window.Event('timeupdate')));
    await act(()=>audio.dispatchEvent(new dom.window.Event('loadedmetadata')));
    assert.equal(document.querySelector('[title="Track duration"]')?.textContent, '00:12');
    await act(async()=>root.render(React.createElement(exports.PracticeAudioTrackRow,{...props,audioUrl:cloud,offline:true})));
    assert.equal(fetches,1,'offline mode does not attempt network recovery');
    assert.equal(document.querySelector('[title="Track duration"]')?.textContent, '00:12');

    const originalGrantCount=grants;
    await act(()=>root.render(null));
    await act(async()=>root.render(React.createElement(exports.PracticeAudioTrackRow,{...props,audioUrl:cloud})));
    assert.equal(document.querySelector('[title="Track duration"]')?.textContent, '00:12');
    assert.equal(grants,originalGrantCount,'a remounted row reads its duration from device storage without authorizing the audio');

    const waveform=document.querySelector<HTMLElement>('[role="slider"]')!;
    waveform.getBoundingClientRect=()=>({left:0,width:100} as DOMRect);
    await act(()=>{
      waveform.dispatchEvent(new dom.window.MouseEvent('mousedown',{bubbles:true,clientX:50}));
      dom.window.dispatchEvent(new dom.window.MouseEvent('mouseup'));
    });
    const cachedPlay=document.querySelector<HTMLButtonElement>('[aria-label="Play Tenor 1 track"]')!;
    await act(async()=>cachedPlay.click());
    assert.equal(grants,originalGrantCount+1,'private playback still gets a fresh grant');
    await act(async()=>root.render(React.createElement(exports.PracticeAudioTrackRow,{...props,audioUrl:cloud,isCurrentlyPlaying:true})));
    assert.equal(audios.at(-1).currentTime,6,'a seek selected before playback is applied after authorization');

    await act(async()=>root.render(React.createElement(exports.PracticeAudioTrackRow,{...props,audioUrl:replacement})));
    assert.equal(document.querySelector('[title="Track duration"]'),null,'a replacement never displays the previous file duration');
    assert.equal(grants,originalGrantCount+2,'a replacement reads its own metadata');
    audios.at(-1).duration=23;
    await act(()=>audios.at(-1).dispatchEvent(new dom.window.Event('loadedmetadata')));
    assert.equal(document.querySelector('[title="Track duration"]')?.textContent, '00:23');
    await act(async()=>root.render(React.createElement(exports.PracticeAudioTrackRow,{...props,audioUrl:replacement,practice:{...props.practice,accountId:'other-member'}})));
    assert.equal(document.querySelector('[title="Track duration"]'),null,'another account cannot reuse this duration cache');
  } finally {
    await act(()=>root.unmount());
    assert.ok(revoked.includes('blob:recording-2'));
    dom.window.close();Object.keys(globals).forEach((key,i)=>{if(old[i])Object.defineProperty(globalThis,key,old[i]!);else delete (globalThis as any)[key];});
  }
});

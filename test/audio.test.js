import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { audioUi, AudioEngine, isInitialAudioRecord, MUSIC_ENABLED, selectAnnouncerVoice } from "../js/audio.js";

const root=resolve(import.meta.dirname,"..");
const runtimeMusic=[
  ["title-ive-got-your-back-intro","title",false,11.636349,"ogg"],
  ["level-1-if-its-a-fight-you-want","level-1",true,88.047347,"ogg"],
  ["level-2-final-showdown","level-2",true,109.714286,"ogg"],
  ["boss-its-bossin-time","boss",false,70.736825,"ogg"],
  ["game-over-mission-over","game-over",false,4.35,"mp3"],
  ["level-clear-victory-all-clear","level-clear",false,6.65,"mp3"],
];
class Param{constructor(){this.value=0}setTargetAtTime(v){this.value=v}}
class Node{connect(n){this.connected=n;return n}}
class Source extends Node{constructor(){super();this.loop=false;this.started=0;this.stopped=0;this.onended=null}start(){this.started++}stop(){this.stopped++}}
class Context{
  constructor(){this.state="suspended";this.currentTime=1;this.destination=new Node();this.sources=[];this.gains=[]}
  addEventListener(){} async resume(){this.state="running"}
  createGain(){const n=new Node();n.gain=new Param();this.gains.push(n);return n}
  createBuffer(channels,length,rate){return{channels,length,rate}}
  async decodeAudioData(){return{duration:1}}
  createBufferSource(){const s=new Source();this.sources.push(s);return s}
}
const manifest={music:runtimeMusic.map(([id,role,loop,duration,ext])=>({id,role,loop,duration,gain:.8,runtime:true,src:`${id}.${ext}`})).concat([{id:"alternate",runtime:false,src:"alternate.mp3"}]),effects:[{id:"launch",src:"launch.wav"},{id:"boost-ignition",src:"ignite.wav"},{id:"boost-sustain",src:"sustain.wav"}]};

async function withWebAudio(run){
  const old={AudioContext:globalThis.AudioContext,webkitAudioContext:globalThis.webkitAudioContext,fetch:globalThis.fetch};
  const fetched=[];globalThis.AudioContext=Context;delete globalThis.webkitAudioContext;
  globalThis.fetch=async url=>{fetched.push(url);return url.includes("manifest")?{ok:true,json:async()=>manifest}:{ok:true,arrayBuffer:async()=>new ArrayBuffer(16)}};
  try{return await run(fetched)}finally{Object.assign(globalThis,old)}
}

test("music is enabled and UI/debug report its real state",async()=>{
  assert.equal(MUSIC_ENABLED,true);
  assert.equal(audioUi("running",false,true).status,"SFX ON · MUSIC ON");
  assert.equal(audioUi("running",false,false).status,"SFX ON · MUSIC READY");
  assert.equal(audioUi("running",true,true).status,"SFX MUTED · MUSIC MUTED");
  assert.equal(audioUi("suspended").status,"SFX SUSPENDED · MUSIC SUSPENDED");
  await withWebAudio(async()=>{const e=new AudioEngine();await e.load();assert.equal(e.debug().musicEnabled,true);assert.equal(e.debug().musicAlive,false);assert.equal(e.debug().musicBusGain,.9);assert.equal(e.debug().effectsBusGain,.48);assert.equal(e.debug().voiceBusGain,1.35);assert.equal(e.debug().effectiveEffectsGain,.88*.48);assert.equal(e.debug().effectiveVoiceGain,.88*1.35)});
});

test("required loading fetches every effect and selected runtime music once",async()=>withWebAudio(async fetched=>{
  const e=new AudioEngine();assert.equal(await Promise.all([e.load(),e.load()]).then(x=>x.every(Boolean)),true);
  assert.equal(new Set(fetched).size,fetched.length);
  assert.equal(fetched[0],"assets/audio/manifest.json");
  assert.deepEqual(new Set(fetched.slice(1)),new Set([...manifest.effects.map(x=>x.src),...manifest.music.filter(x=>x.runtime).map(x=>x.src)]));
  assert.equal(fetched.includes("alternate.mp3"),false);
  await e.unlock(false);assert.equal(e.pendingBuffers.size,0);assert.equal(e.buffers.size,9);
}));

test("mobile audio loads Wave 1 first and hydrates future music without duplicate fetches",async()=>withWebAudio(async fetched=>{
  const e=new AudioEngine();
  assert.equal(await e.loadInitial(),true);
  assert.equal(fetched.includes("level-1-if-its-a-fight-you-want.ogg"),false);
  assert.equal(fetched.includes("level-2-final-showdown.ogg"),false);
  assert.equal(fetched.includes("launch.wav"),true);
  assert.equal(await e.loadDeferred(),true);
  assert.equal(fetched.includes("level-1-if-its-a-fight-you-want.ogg"),true);
  assert.equal(fetched.includes("level-2-final-showdown.ogg"),true);
  assert.equal(new Set(fetched).size,fetched.length);
  assert.equal(e.loaded,true);
}));

test("mobile bootstrap contains only gameplay effects plus Wave 1 READY",async()=>{
  const realManifest=JSON.parse(await readFile(resolve(root,"assets/audio/manifest.json"),"utf8"));
  const selected=[...realManifest.effects,...realManifest.music.filter(record=>record.runtime)].filter(isInitialAudioRecord).map(record=>record.id).sort();
  assert.deepEqual(selected,[
    "big-explosion","boost-ignition","boost-sustain","dash-impact","explosion","explosion-electric",
    "explosion-small","impact","impact-armor","impact-electric","impact-light","incineration","launch",
    "missile","phase-change","pickup","pixel-death","player-damage","pulse-shot","repair","upgrade",
    "victory","warning","wave-ready-1",
  ].sort());
});

test("delayed Level 1 music begins automatically after bootstrap launch",async()=>withWebAudio(async()=>{
  const e=new AudioEngine();
  assert.equal(await e.loadInitial(),true);
  assert.equal(await e.start(),true);
  assert.equal(e.desiredMusicId,"level-1-if-its-a-fight-you-want");
  assert.equal(e.musicAlive,false);
  assert.equal(await e.loadDeferred(),true);
  assert.equal(e.musicAlive,true);
  assert.equal(e.musicId,"level-1-if-its-a-fight-you-want");
}));

test("first trusted title interaction and direct launch choose the right first track",async()=>withWebAudio(async()=>{
  const title=new AudioEngine();await title.load();assert.equal(title.ctx,null);assert.equal(title.musicAlive,false);await title.startTitle();assert.equal(title.musicId,"title-ive-got-your-back-intro");assert.equal(title.ctx.sources.at(-1).loop,false);
  const launch=new AudioEngine();await launch.load();await launch.start();assert.equal(launch.musicId,"level-1-if-its-a-fight-you-want");assert.equal(launch.ctx.sources.some(s=>s.buffer===launch.buffers.get("title-ive-got-your-back-intro")),false);
}));

test("mobile Web Audio is synchronously primed before async wallet launch",async()=>withWebAudio(async()=>{
  const e=new AudioEngine();
  await e.load();
  assert.equal(e.prime(),true);
  assert.equal(e.primed,true);
  assert.equal(e.ctx.sources.length,1);
  assert.equal(e.ctx.sources[0].started,1);
  assert.equal(await e.unlock(false),true);
  const main=await readFile(resolve(root,"js/main.js"),"utf8");
  assert.match(main,/function startTitleMusicOnGesture\(\)[\s\S]*?u\.prime\(\)[\s\S]*?u\.startTitle\(\)/);
  assert.match(main,/async function La\(\)\s*\{\s*u\.prime\(\);\s*return await launchWithWallet/);
}));

test("music transitions have one owner and the requested section loops",async()=>withWebAudio(async()=>{
  const e=new AudioEngine();await e.load();await e.start();const level1=e.musicSource;assert.equal(level1.loop,true);assert.equal(e.musicId,"level-1-if-its-a-fight-you-want");
  e.setSection("boss");const boss=e.musicSource,count=e.ctx.sources.length;assert.equal(level1.stopped,1);assert.equal(e.musicId,"boss-its-bossin-time");assert.equal(boss.loop,false);e.update("boss");assert.equal(e.musicSource,boss);assert.equal(e.ctx.sources.length,count);
  e.setSection("gameover");assert.equal(boss.stopped,1);assert.equal(e.musicId,"game-over-mission-over");assert.equal(e.musicSource.loop,false);const gameover=e.musicSource;
  e.setSection("victory");assert.equal(gameover.stopped,1);assert.equal(e.musicId,"level-clear-victory-all-clear");assert.equal(e.musicSource.loop,false);
  e.musicSource.onended();assert.equal(e.musicAlive,false);assert.equal(e.desiredMusicId,"");
  await e.loadDeferred();await e.decodePending();
  e.setSection("level2");assert.equal(e.musicId,"level-2-final-showdown");assert.equal(e.musicSource.loop,true);
  e.setSection("level1");assert.equal(e.musicId,"level-1-if-its-a-fight-you-want");assert.notEqual(e.musicSource,level1);
}));

test("music leads the effects mix while voice stays slightly above effects",async()=>withWebAudio(async()=>{
  const e=new AudioEngine();await e.load();await e.start();assert.notEqual(e.musicSource.connected,e.effectsGain);assert.equal(e.musicTrackGain.gain.value,.8);assert.equal(e.debug().effectiveMusicGain,.88*.9*.8);assert.ok(e.debug().effectiveMusicGain>e.debug().effectiveEffectsGain);assert.ok(e.debug().effectiveVoiceGain>e.debug().effectiveEffectsGain);e.buffers.set("wave-announcer-1",{});assert.equal(e.announce("wave-announcer-1"),true);assert.equal(e.voiceSource.connected,e.voiceGain);const source=e.musicSource;
  assert.equal(e.toggle(),true);assert.equal(e.master.gain.value,0);assert.equal(e.musicSource,source);assert.equal(e.toggle(),false);await Promise.resolve();assert.equal(e.master.gain.value,.88);assert.equal(e.musicSource,source);
  e.ctx.state="suspended";e.contextChanged();assert.equal(e.debug().state,"suspended");e.ctx.state="running";e.contextChanged();assert.equal(e.musicSource,source);
}));

test("HTMLAudio fallback loads selected tracks and never overlaps music",async()=>{
  class FakeAudio{constructor(src=""){this.src=src;this.loop=false;this.volume=1;this.muted=false;this.currentTime=0;this.paused=true;this.listeners={};FakeAudio.all.push(this)}addEventListener(type,fn){this.listeners[type]=fn}load(){queueMicrotask(()=>this.listeners.canplaythrough?.())}cloneNode(){return new FakeAudio(this.src)}play(){this.paused=false;return Promise.resolve()}pause(){this.paused=true}}FakeAudio.all=[];
  const old={AudioContext:globalThis.AudioContext,webkitAudioContext:globalThis.webkitAudioContext,Audio:globalThis.Audio,fetch:globalThis.fetch};delete globalThis.AudioContext;delete globalThis.webkitAudioContext;globalThis.Audio=FakeAudio;globalThis.fetch=async()=>({ok:true,json:async()=>manifest});
  try{const e=new AudioEngine();await e.load();assert.equal(e.elements.has("alternate"),false);assert.equal(await e.testSound(),true);const title=e.musicElement;assert.equal(title.loop,false);const effectsBefore=e.bufferStarts;assert.equal(e.toggleMusic(),true);assert.equal(title.muted,true);assert.equal(e.debug().musicMuted,true);assert.equal(e.debug().effectiveMusicGain,0);assert.ok(e.debug().effectiveEffectsGain>0);assert.equal(e.play("launch"),true);assert.equal(e.bufferStarts,effectsBefore+1);assert.equal(e.toggleMusic(),false);assert.equal(title.muted,false);assert.equal(e.toggle(),true);assert.equal(title.muted,true);assert.equal(e.toggle(),false);assert.equal(title.muted,false);e.setSection("level1");assert.equal(title.paused,true);assert.equal(e.musicElement.loop,true);const level=e.musicElement;e.setSection("boss");assert.equal(level.paused,true);const boss=e.musicElement;assert.equal(boss.loop,false);e.setSection("gameover");assert.equal(boss.paused,true);assert.equal(e.musicElement.loop,false);assert.equal(FakeAudio.all.filter(a=>!a.paused&&runtimeMusic.some(x=>a.src===`${x[0]}.${x[4]}`)).length,1)}finally{Object.assign(globalThis,old)}
});

test("synthesized announcements pin the installed male computer voice",()=>{
  const voices=[{name:"Samantha",lang:"en-US"},{name:"Daniel",lang:"en-GB"},{name:"Eddy (English (US))",lang:"en-US"},{name:"Fred",lang:"en-US"}];
  assert.equal(selectAnnouncerVoice(voices)?.name,"Eddy (English (US))");
  assert.equal(selectAnnouncerVoice(voices.filter(v=>!v.name.startsWith("Eddy")))?.name,"Daniel");
  assert.equal(selectAnnouncerVoice([{name:"Samantha",lang:"en-US"}]),null);
});

test("local READY and INCINERATED announcer clips are shipped for cross-device playback",async()=>{
  const audioManifest=JSON.parse(await readFile(resolve(root,"assets/audio/manifest.json"),"utf8"));
  const expected=new Map([
    ["announcer-ready","assets/audio/announcer/ready.wav"],
    ["announcer-incinerated","assets/audio/announcer/incinerated.wav"],
  ]);
  for(const[id,src]of expected){
    const record=audioManifest.effects.find(effect=>effect.id===id);
    assert.equal(record?.src,src,id);
    const bytes=await readFile(resolve(root,src));
    assert.equal(bytes.subarray(0,4).toString("ascii"),"RIFF",id);
    assert.ok((await stat(resolve(root,src))).size>1000,id);
  }
});

test("dynamic announcer speaks later canonical wave numbers without clipping to five",()=>{
  const oldSpeech=globalThis.speechSynthesis,oldUtterance=globalThis.SpeechSynthesisUtterance,calls=[];
  globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
  const voices=[{name:"Samantha",lang:"en-US"},{name:"Eddy (English (US))",lang:"en-US"}];
  globalThis.speechSynthesis={cancel(){calls.push("cancel")},speak(utterance){calls.push(utterance)},getVoices(){return voices}};
  try{const e=new AudioEngine();e.unlocked=true;assert.equal(e.announceText("Wave 6! Ready?"),true);assert.equal(calls[0],"cancel");assert.equal(calls[1].text,"Wave 6! Ready?");assert.equal(calls[1].voice,voices[1]);assert.equal(calls[1].rate,.9);assert.equal(calls[1].pitch,.78);assert.equal(calls[1].volume,1);e.muted=true;assert.equal(e.announceText("Wave 7! Ready?"),false);assert.equal(calls.length,2)}finally{globalThis.speechSynthesis=oldSpeech;globalThis.SpeechSynthesisUtterance=oldUtterance}
});

test("spoken announcements duck music until the full-volume line ends",async()=>withWebAudio(async()=>{
  const oldSpeech=globalThis.speechSynthesis,oldUtterance=globalThis.SpeechSynthesisUtterance,spoken=[];
  globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;this.onend=null;this.onerror=null}};
  const voice={name:"Eddy (English (US))",lang:"en-US"};
  globalThis.speechSynthesis={cancel(){},speak(utterance){spoken.push(utterance)},getVoices(){return[voice]}};
  try{
    const e=new AudioEngine();await e.start();
    assert.equal(e.musicGain.gain.value,.9);
    assert.equal(e.announceText("WARNING! INCOMING BOSS!"),true);
    assert.equal(spoken.length,1);
    assert.equal(spoken[0].volume,1);
    assert.ok(e.musicGain.gain.value<=.36,"music should sit clearly below speech");
    spoken[0].onend();
    assert.equal(e.musicGain.gain.value,.9);
  }finally{globalThis.speechSynthesis=oldSpeech;globalThis.SpeechSynthesisUtterance=oldUtterance}
}));

test("load failure is honest",async()=>{
  const old=globalThis.fetch;globalThis.fetch=async()=>({ok:false,status:503});try{const e=new AudioEngine();assert.equal(await e.load(),false);assert.equal(e.loaded,false);assert.equal(e.debug().state,"error")}finally{globalThis.fetch=old}
});

test("manifest selects exact user music and preserves inactive alternate",async()=>{
  const m=JSON.parse(await readFile(resolve(root,"assets/audio/manifest.json"),"utf8")),selected=m.music.filter(x=>x.runtime),alternate=m.music.find(x=>x.id==="game-over-fallen-in-battle");
  assert.deepEqual(selected.map(x=>[x.id,x.role,x.loop,x.duration,x.src.endsWith(".ogg")?"ogg":"mp3"]),runtimeMusic);
  assert.deepEqual([alternate.role,alternate.loop,alternate.runtime,alternate.duration],["game-over-alternate",false,false,9.7]);
  for(const item of m.music.filter(x=>x.src.startsWith("assets/audio/user/"))){const bytes=await readFile(resolve(root,item.src),{encoding:null}),ogg=item.src.endsWith(".ogg");assert.equal(item.sampleRate,44100);assert.equal(item.channels,ogg?2:1);assert.ok(item.gain>0&&item.gain<=1);assert.ok((await stat(resolve(root,item.src))).size>2500);assert.equal(bytes.subarray(0,ogg?4:3).toString(),ogg?"OggS":"ID3")}
});

test("all manifested SFX and announcers remain valid audible PCM WAV assets",async()=>{
  const manifest=JSON.parse(await readFile(resolve(root,"assets/audio/manifest.json"),"utf8"));
  const ids=manifest.effects.map(x=>x.id);
  assert.equal(new Set(ids).size,ids.length,"duplicate effect IDs");
  for(const required of["launch","pulse-shot","missile","impact-light","impact-armor","impact-electric","player-damage","explosion-small","big-explosion","pixel-death","boost-ignition","boost-sustain","wave-announcer-1","wave-announcer-2","wave-announcer-3","wave-announcer-4","wave-announcer-5","boss-announcer-exit-warden","boss-announcer-forge-regent","boss-announcer-fold-harvester","boss-announcer-relay-jaw","boss-announcer-volt-cantor","boss-announcer-kiln-matriarch","boss-announcer-briar-surgeon","critical-warning"])
    assert.ok(ids.includes(required),required);
  for(const item of manifest.effects){
    const b=await readFile(resolve(root,item.src));
    assert.equal(b.subarray(0,4).toString(),"RIFF",item.id);
    assert.equal(b.subarray(8,12).toString(),"WAVE",item.id);
    let offset=12,format=null,data=null;
    while(offset+8<=b.length){
      const id=b.subarray(offset,offset+4).toString(),size=b.readUInt32LE(offset+4),start=offset+8;
      assert.ok(start+size<=b.length,`${item.id} ${id} bounds`);
      if(id==="fmt ")format={kind:b.readUInt16LE(start),channels:b.readUInt16LE(start+2),rate:b.readUInt32LE(start+4),bits:b.readUInt16LE(start+14)};
      if(id==="data")data=b.subarray(start,start+size);
      offset=start+size+(size&1);
    }
    assert.deepEqual(format,{kind:1,channels:item.channels,rate:item.sampleRate,bits:16},item.id);
    assert.ok(data?.length>2000,item.id);
    const frames=data.length/(2*format.channels),measured=frames/format.rate;
    assert.ok(Math.abs(measured-item.duration)<.01,`${item.id} duration ${measured}`);
    let sum=0,peak=0,samples=0;
    for(let i=0;i<data.length;i+=2){const v=data.readInt16LE(i)/32768;sum+=v*v;peak=Math.max(peak,Math.abs(v));samples++}
    assert.ok(Math.sqrt(sum/samples)>.015,`${item.id} RMS`);
    assert.ok(peak>.12&&peak<1,`${item.id} peak ${peak}`);
  }
});

test("boost ownership remains bounded and separate",()=>{
  const e=new AudioEngine();e.ctx=new Context();e.ctx.state="running";e.setupContext();e.unlocked=true;e.buffers.set("boost-ignition",{});e.buffers.set("boost-sustain",{});assert.equal(e.startBoost(),true);assert.equal(e.startBoost(),false);assert.equal(e.ctx.sources.length,2);e.stopBoost();assert.equal(e.boostAlive,false);assert.equal(e.startBoost(),true);assert.equal(e.ctx.sources.length,4)
});

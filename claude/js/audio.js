// ============================================================
//  Mind & Venture — audio.js
//  BGM (OST + PSG chiptune fallback) + all SFX
//  Depends on: OPT (save.js), _gameState / _healFrac / _zoneIdx (globals)
// ============================================================

// ── BGM state ───────────────────────────────────────────────
let _bgmAC=null,_titleGain=null,_gameGain=null;
let _titleSrc=null,_gameSrc=null;
let _titleBuf=null,_gameBuf=null,_storyBuf=null;
let _openingAudioEl=null,_storyAudioEl=null;
let _gameAudioEl=null;
let _audioUnlocked=false;
let _activeBgmType=null;
let _gameLivesFrac=1;
let _healFrac=1;
let _titleMusicPlaying=false;
let _bgmHeldHidden=false;

const _mp3Pool={title:null,story:null,game:null};
const _mp3Failed={title:false,story:false,game:false};
const _bgmFailTries={title:0,story:0,game:0};
let _titleMusicPath=null,_storyMusicPath=null,_gameMusicPath=null;

// Web BGM lives in assets/bgm/*.mp3 as regular git files.
// The WAV masters stay in Git LFS — GitHub Pages cannot serve LFS, so the
// online build must use these MP3s or it falls back to the PSG chip.
//
// Chill → title / story. Dynamic → one locked track per stage (ZONES).
const NEW_MUSIC_TRACKS=[
  'assets/bgm/canopy-quest-gold.mp3',
  'assets/bgm/cartridge-cannon-bronze.mp3',
  'assets/bgm/crystal-cavern-drift-gold.mp3',
  'assets/bgm/crystal-memory-gate.mp3',
  'assets/bgm/lost-save-shrine-diam.mp3',
  'assets/bgm/lost-save-shrine-story.mp3',
  'assets/bgm/pixel-quasar-gold-boss.mp3',
  'assets/bgm/temple-canopy-drift.mp3',
  'assets/bgm/underground-crown-gold.mp3',
  'assets/bgm/underground-crown-plat.mp3',
  'assets/bgm/cache-fever-gold.mp3',
];
/** Soft / openers — title screen + storybook only. */
const TITLE_MUSIC_TRACKS=[
  'assets/bgm/crystal-memory-gate.mp3',
  'assets/bgm/temple-canopy-drift.mp3',
  'assets/bgm/lost-save-shrine-diam.mp3',
];
const STORY_MUSIC_TRACKS=[
  'assets/bgm/lost-save-shrine-story.mp3',
  'assets/bgm/underground-crown-plat.mp3',
  'assets/bgm/lost-save-shrine-diam.mp3',
];
/** One dynamic stage theme per ZONES index (loop; do not shuffle mid-run). */
const ZONE_MUSIC_TRACKS=[
  'assets/bgm/canopy-quest-gold.mp3',           // 0 Awdjoo Town
  'assets/bgm/cartridge-cannon-bronze.mp3',     // 1 Gauder Hills
  'assets/bgm/underground-crown-gold.mp3',      // 2 Knowl's Secret Garden
  'assets/bgm/crystal-cavern-drift-gold.mp3',   // 3 Corali Cavern
  'assets/bgm/cache-fever-gold.mp3',            // 4 Alitek Factory
  'assets/bgm/pixel-quasar-gold-boss.mp3',      // 5 Tradzkul's Lair
];

// ── Zone definitions (also used by PSG sequencer) ───────────
const ZONES=[
  {name:'Awdjoo Town',           sub:'a bucolic village'},
  {name:'Gauder Hills',          sub:'pampas slopes & peaks'},
  {name:"Knowl's Secret Garden", sub:'deep forest jungle'},
  {name:'Corali Cavern',         sub:'crystals & water'},
  {name:'Alitek Factory',        sub:'machines & circuits'},
  {name:"Tradzkul's Lair",       sub:'a sinister castle'},
];

// ── Track pickers ────────────────────────────────────────────
const _musicUrl=(p)=>encodeURI(p).replace(/#/g,'%23');
function _pickFromPool(pool,except){
  if(!pool.length) return null;
  let pick,guard=0;
  do{ pick=pool[Math.floor(Math.random()*pool.length)]; }
  while(pick===except&&pool.length>1&&++guard<16);
  return pick;
}
const INK_1GO='assets/bgm/kiyoki-senritsu-1go.mp3';
const INK_STORI='assets/bgm/kiyoki-senritsu-stori.mp3';
const GORE_TRACK='assets/bgm/chaos-theory.mp3';
const SNES_TRACK='assets/bgm/snes-awdjoo.mp3';
const SNES_TRACK_2='assets/bgm/snes-awdjoo-2.mp3';
const GENESIS_TRACK='assets/bgm/genesis-awdjoo.mp3';
function _filterMode(){
  try{
    const m=window.MV_CONSOLE&&MV_CONSOLE.mode;
    if(m) return m;
  }catch(e){}
  try{
    if(/[?&](selftest|ci=)/.test(location.search||'')) return 'off';
    const q=new URLSearchParams(location.search).get('console');
    if(q) return q;
    const v=localStorage.getItem('mv2.console');
    if(v) return v;
  }catch(e){}
  return 'off';   // Paulo, Nov 26: standard look by default; Ink & Vinyl is unlocked in play
}
// Ink & Vinyl keeps 清き旋律. GORE is Chaos Theory. SNES has two themes:
// the first on 1.1 and the title, the second (清き旋律 stori) on the
// story screen and from 1.2 on. Genesis keeps its own theme. POSH keeps the OST.
function _inkSound(){ return _filterMode()==='ink'; }
function _goreSound(){ return _filterMode()==='gore'; }
function _snesSound(){ return _filterMode()==='snes'; }
function _genesisSound(){ return _filterMode()==='md'; }
function _filterScore(type){
  if(_goreSound()) return GORE_TRACK;
  if(_inkSound()) return type==='story'?INK_STORI:INK_1GO;
  if(_snesSound()) return type==='story'?SNES_TRACK_2:SNES_TRACK;
  if(_genesisSound()) return GENESIS_TRACK;
  return null;
}
function _isFilterTrack(path){
  if(!path) return false;
  return path===GORE_TRACK||path===INK_1GO||path===INK_STORI||path===SNES_TRACK||path===SNES_TRACK_2||path===GENESIS_TRACK
    ||/chaos-theory|kiyoki-senritsu|snes-awdjoo|genesis-awdjoo/.test(String(path));
}
window.MV_INK_SOUND=_inkSound;
window.MV_GORE_SOUND=_goreSound;
window.MV_SNES_SOUND=_snesSound;
window.MV_GENESIS_SOUND=_genesisSound;
function _pickRandomNewMusic(except){ return _pickFromPool(NEW_MUSIC_TRACKS,except); }
function _pickTitleMusic(except){ const s=_filterScore('title'); if(s) return s; return _pickFromPool(TITLE_MUSIC_TRACKS,except)||_pickFromPool(STORY_MUSIC_TRACKS,except); }
// The storyline theme (Paulo, Oct 22): "The Knowl Tree" opens every story — the intro pages
// and the hero pick — always this song, never a random pick.
const STORY_THEME='assets/bgm/the-knowl-tree.mp3';
function _pickStoryMusic(except){ const s=_filterScore('story'); if(s) return s; return except!==STORY_THEME?STORY_THEME:(_pickFromPool(STORY_MUSIC_TRACKS,except)||_pickFromPool(TITLE_MUSIC_TRACKS,except)); }
function _zoneMusicPath(idx){
  const i=Math.max(0,Math.min(ZONE_MUSIC_TRACKS.length-1,(idx!=null?idx:_zoneIdx)|0));
  return ZONE_MUSIC_TRACKS[i]||ZONE_MUSIC_TRACKS[0];
}
function _pickGameMusic(except){
  const s=_filterScore('game'); if(s) return s;
  const path=_zoneMusicPath(typeof _zoneIdx!=='undefined'?_zoneIdx:0);
  if(path&&path!==except) return path;
  return path||_pickFromPool(ZONE_MUSIC_TRACKS,except);
}
function _pickBgmPath(type,except){
  if(type==='title') return _pickTitleMusic(except);
  if(type==='story') return _pickStoryMusic(except);
  return _pickGameMusic(except);
}
function _bgmVolFor(type){
  const mv=Math.max(0,Math.min(1,OPT.musicVol==null?0.75:OPT.musicVol));
  return type==='story'?mv*0.85:type==='game'?mv:mv;
}
function _bgmPathFor(type){
  return type==='game'?_gameMusicPath:type==='story'?_storyMusicPath:_titleMusicPath;
}

// ── Audio element management ─────────────────────────────────
function _silenceBgmEl(el){
  if(!el) return;
  try{ el.pause(); el.currentTime=0; }catch(e){}
}
function _stopProcBgm(){
  if(_titleSrc){try{_titleSrc.stop();}catch(e){}_titleSrc=null;}
  if(_gameSrc){try{_gameSrc.stop();}catch(e){}_gameSrc=null;}
}
function _stopAllBgm(){
  _stopProcBgm();
  _silenceBgmEl(_openingAudioEl);
  _silenceBgmEl(_storyAudioEl);
  _silenceBgmEl(_gameAudioEl);
  if(_mp3Pool){
    _silenceBgmEl(_mp3Pool.title);
    _silenceBgmEl(_mp3Pool.story);
    _silenceBgmEl(_mp3Pool.game);
  }
}
function _wireBgmElement(type,el){
  if(el._mvEndedFn) el.removeEventListener('ended',el._mvEndedFn);
  // Title/story + zone stage themes all loop. Never shuffle into a random OST mid-stage.
  el.loop=true;
  el._mvEndedFn=null;
}
function _loadBgmElement(type,path){
  if(!path) return null;
  if(type==='game') _gameMusicPath=path;
  else if(type==='story') _storyMusicPath=path;
  else _titleMusicPath=path;
  _silenceBgmEl(_mp3Pool[type]);
  if(type==='game') _silenceBgmEl(_gameAudioEl);
  else if(type==='story') _silenceBgmEl(_storyAudioEl);
  else _silenceBgmEl(_openingAudioEl);
  const el=new Audio();
  el.preload='auto';
  el.src=_musicUrl(path);
  // Paulo (Oct 22): the title theme comes in with the 2nd logo — never under the 1st
  const _logo1=typeof _gameState!=='undefined'&&_gameState==='splash'&&(!window.MV_SPLASH||MV_SPLASH.idx()<1);
  if(type==='title'&&!_logo1){
    el.autoplay=true;
    el.volume=(typeof OPT!=='undefined'&&OPT.musicVol!=null)?OPT.musicVol:0.75;
    const pr=el.play();
    if(pr&&typeof pr.catch==='function') pr.catch(()=>{});
  }
  _wireBgmElement(type,el);
  el.addEventListener('error',()=>_onBgmTrackError(type,path),{once:true});
  el.load();
  _mp3Pool[type]=el;
  if(type==='game') _gameAudioEl=el;
  else if(type==='story') _storyAudioEl=el;
  else _openingAudioEl=el;
  _mp3Failed[type]=false;
  return el;
}
function _onBgmTrackError(type,failedPath){
  _bgmFailTries[type]=(_bgmFailTries[type]||0)+1;
  if(OPT.musicMode==='psg'||_bgmFailTries[type]>10){
    _mp3Failed[type]=true;
    if(_activeBgmType===type) _startProcBgm(type,_bgmVolFor(type));
    return;
  }
  const next=_pickBgmPath(type,failedPath);
  if(!next) return;
  _loadBgmElement(type,next);
  if(_activeBgmType===type) _playBGM(type,_bgmVolFor(type));
}
function _pickAndSetGameMusic(){
  const path=_pickGameMusic(_gameMusicPath);
  if(!path) return;
  if(path===_gameMusicPath&&_gameAudioEl) return;
  _loadBgmElement('game',path);
}

// ── AudioContext ─────────────────────────────────────────────
function _ensureAC(){
  if(!_audioUnlocked) return null;
  if(!_bgmAC)try{_bgmAC=new(window.AudioContext||window.webkitAudioContext)();}catch(e){}
  return _bgmAC;
}
function ga(){return _ensureAC();}

function _preloadMp3Tracks(){
  if(!_titleMusicPath) _loadBgmElement('title',_pickTitleMusic());
  if(!_storyMusicPath) _loadBgmElement('story',_pickStoryMusic());   // the storyline theme
  if(!_gameMusicPath)  _loadBgmElement('game', _pickGameMusic(_storyMusicPath));
}
let _bgmPrimed=false;
function _primeBgmEls(){
  if(_bgmPrimed) return;
  const els=[_openingAudioEl,_storyAudioEl,_gameAudioEl];
  if(!els.some(Boolean)) return;
  _bgmPrimed=true;
  els.forEach((el)=>{
    if(!el) return;
    try{
      const p=el.play();
      if(p&&p.then) p.then(()=>{
        const live=(el===_gameAudioEl&&_activeBgmType==='game')||(el===_storyAudioEl&&_activeBgmType==='story')||(el===_openingAudioEl&&(_activeBgmType==='title'||_activeBgmType==='splash'));
        if(live) return;
        try{ el.pause(); el.currentTime=0; }catch(e){}
      }).catch(()=>{});
    }catch(e){}
  });
}
function _unlockAudio(){
  if(_audioUnlocked){
    const ac=_ensureAC();
    if(ac&&ac.state==='suspended') ac.resume().catch(()=>{});
    _primeBgmEls();
    return;
  }
  _audioUnlocked=true;
  try{
    _bgmAC=new(window.AudioContext||window.webkitAudioContext)();
    if(_bgmAC.state==='suspended') _bgmAC.resume().catch(()=>{});
  }catch(e){}
  _preloadMp3Tracks();
  _preloadSfxSamples();
  _primeBgmEls();
  try{sfx('ping');}catch(e){}
}

// ── PSG MUSIC SEQUENCER ──────────────────────────────────────
//  Pattern-based chiptune renderer: lead square + bass square +
//  LFSR noise drums, rendered offline into looping AudioBuffers.
//  Notes are MIDI numbers (0 = rest), one entry per 8th note.
//  Drums: K=kick  S=snare  H=hat  .=rest
const _PSG_SONGS={
  // Heroic A-minor march
  title:{bpm:112,
    bass:[45,45,40,40,41,41,43,43,45,45,40,40,41,43,45,45],
    lead:[69,72,76,72,69,72,76,79,77,76,74,76,72,71,69,0,
          69,72,76,72,69,72,76,79,81,79,77,76,74,72,71,0],
    drums:'K.H.S.H.K.HKS.HH'},
  // Slow lullaby for the storybook pages
  story:{bpm:76,
    bass:[48,0,43,0,45,0,41,0],
    lead:[64,0,67,0,72,0,71,0,69,0,67,0,64,0,62,0],
    drums:'......H.'},
  // Awdjoo Town — bright bouncy C major
  zone0:{bpm:132,
    bass:[48,48,43,43,45,45,41,41],
    lead:[64,67,72,67,64,67,72,74,76,74,72,67,69,67,64,0,
          64,67,72,67,64,67,72,74,76,79,76,74,72,74,72,0],
    drums:'K.H.S.H.'},
  // Gauder Hills — breezy G major folk
  zone1:{bpm:124,
    bass:[43,43,50,50,52,52,48,48],
    lead:[71,74,79,74,71,67,69,71,72,71,69,67,69,71,69,0,
          71,74,79,74,71,67,69,71,67,69,71,72,74,72,71,0],
    drums:'K..HS..H'},
  // Knowl's Secret Garden — sparse mysterious E minor
  zone2:{bpm:108,
    bass:[40,0,47,0,48,0,45,0],
    lead:[64,0,67,0,71,0,69,67,66,0,67,0,64,0,0,0],
    drums:'......H.'},
  // Corali Cavern — rippling D minor arpeggios
  zone3:{bpm:100,
    bass:[38,0,45,0,46,0,45,0],
    lead:[62,65,69,74,69,65,62,65,60,64,67,72,67,64,60,64],
    drums:'....S...'},
  // Alitek Factory — driving mechanical B minor
  zone4:{bpm:140,
    bass:[35,47,35,47,33,45,33,45],
    lead:[66,0,71,66,0,69,0,66,67,0,69,67,0,66,0,62],
    drums:'KHHKSHKH'},
  // Tradzkul's Lair — menacing C phrygian
  zone5:{bpm:120,
    bass:[36,0,37,0,36,0,43,0],
    lead:[72,0,73,72,0,70,0,67,68,0,67,0,65,0,64,0],
    drums:'K..KS..K'},
};
function _midiF(m){return 440*Math.pow(2,(m-69)/12);}
function _buildBGM(type){
  const ac=_ensureAC(); if(!ac)return null;
  const song=_PSG_SONGS[type]||_PSG_SONGS.title;
  const sr=ac.sampleRate;
  const step=60/song.bpm/2;           // 8th-note grid
  const steps=song.lead.length;
  const N=Math.ceil(sr*step*steps);
  const buf=ac.createBuffer(2,N,sr);
  const L=buf.getChannelData(0),R=buf.getChannelData(1);
  const q=v=>Math.round(Math.max(0,Math.min(1,v))*15)/15; // 16 volume levels
  // Square voice with stepped decay; slide in octaves over the note
  const sq=(t0,f,dur,amp,pan=0,slide=0)=>{
    const i0=Math.round(t0*sr),len=Math.min(Math.round(dur*sr),N-i0);
    for(let i=0;i<len;i++){
      const t=i/sr,k=(t-t0)/dur;
      const ff=f*Math.pow(2,slide*k);
      const s=Math.sign(Math.sin(2*Math.PI*ff*t));
      const v=s*q(1-k*0.75)*amp;
      L[i0+i]+=v*(0.5+pan*0.5);R[i0+i]+=v*(0.5-pan*0.5);
    }
  };
  // LFSR noise drum; `low` = slower sample-hold (deeper rumble)
  const noise=(t0,dur,amp,low)=>{
    const i0=Math.round(t0*sr),len=Math.min(Math.round(dur*sr),N-i0);
    let lfsr=0x8000,hold=0,cur=1;
    const period=low?24:4;
    for(let i=0;i<len;i++){
      if(--hold<=0){const b=((lfsr&1)^((lfsr>>3)&1));lfsr=(lfsr>>>1)|(b<<15);cur=(lfsr&1)?1:-1;hold=period;}
      const v=cur*q(1-i/len)*amp;
      L[i0+i]+=v;R[i0+i]+=v;
    }
  };
  for(let st=0;st<steps;st++){
    const t=st*step;
    const b=song.bass[st%song.bass.length];
    if(b)sq(t,_midiF(b),step*0.9,0.16,-0.2);
    const m=song.lead[st%song.lead.length];
    if(m)sq(t,_midiF(m),step*0.85,0.11,0.25);
    const d=song.drums?song.drums[st%song.drums.length]:'.';
    if(d==='K'){sq(t,110,0.09,0.2,0,-2);noise(t,0.05,0.1,true);}
    else if(d==='S')noise(t,0.09,0.15,false);
    else if(d==='H')noise(t,0.03,0.06,false);
  }
  // Hard clip — a PSG mixes flat, no analog warmth
  for(let i=0;i<N;i++){
    L[i]=Math.max(-0.85,Math.min(0.85,L[i]));
    R[i]=Math.max(-0.85,Math.min(0.85,R[i]));
  }
  return buf;
}

const _psgZoneBufs={};
function _procBuf(type){
  if(type==='game'){
    const k='zone'+Math.max(0,Math.min(5,_zoneIdx));
    return _psgZoneBufs[k]||(_psgZoneBufs[k]=_buildBGM(k));
  }
  if(type==='story') return _storyBuf||(_storyBuf=_buildBGM('story'));
  return _titleBuf||(_titleBuf=_buildBGM('title'));
}

// ── BGM playback ─────────────────────────────────────────────
function _startProcBgm(type,vol){
  if(!_audioUnlocked) return;
  _silenceBgmEl(_openingAudioEl);
  _silenceBgmEl(_storyAudioEl);
  _silenceBgmEl(_gameAudioEl);
  const ac=_ensureAC(); if(!ac)return;
  const isGame=type==='game';
  if(isGame){
    if(_gameSrc){try{_gameSrc.stop();}catch(e){} _gameSrc=null;}
    if(_gameAudioEl){_gameAudioEl.pause();_gameAudioEl.currentTime=0;}
  }else{
    if(_titleSrc){try{_titleSrc.stop();}catch(e){} _titleSrc=null;}
    if(_openingAudioEl){_openingAudioEl.pause();_openingAudioEl.currentTime=0;}
    if(_storyAudioEl){_storyAudioEl.pause();_storyAudioEl.currentTime=0;}
  }
  const buf=_procBuf(type); if(!buf)return;
  const node=ac.createBufferSource();
  node.buffer=buf; node.loop=true;
  let gain=isGame?_gameGain:_titleGain;
  if(!gain){gain=ac.createGain();gain.connect(ac.destination);if(isGame)_gameGain=gain;else _titleGain=gain;}
  gain.gain.value=vol;
  node.connect(gain);
  node.start(0);
  if(isGame)_gameSrc=node; else _titleSrc=node;
}
let _bgmPlayGen=0;
let _bgmKickTimer=0, _bgmKickN=0;
function _kickBgmSoon(){
  if(_bgmKickTimer) return;
  _bgmKickTimer=setTimeout(()=>{
    _bgmKickTimer=0;
    const gs=typeof _gameState!=='undefined'?_gameState:'';
    if(gs!=='title'&&gs!=='splash'&&gs!=='game'&&gs!=='story'&&gs!=='select') return;
    const ac=_bgmAC;
    if(ac&&ac.state==='suspended') ac.resume().catch(()=>{});
    const type=_activeBgmType;
    if(!type||!_audioUnlocked) return;
    // Paulo, Nov 28 (build 474): music already going (the stage player's track, the 1.2 blend, a menu song) is
    // never restarted from here. In a stage the remembered type is still the MENU song, whose element is
    // paused: kicking it stopped the stage theme and started that song from 0:00 on every return to the window.
    if(_allMusicEls().some(e=>!e.paused)) return;
    try{ const B=window.MV_BETA; if(B&&B.on&&(gs==='game'||gs==='paused'||gs==='options')){ if(window.MV_BETA_AUDIO&&MV_BETA_AUDIO.ensure) MV_BETA_AUDIO.ensure(); return; } }catch(e){}
    const el=type==='game'?_gameAudioEl:type==='story'?_storyAudioEl:_openingAudioEl;
    const proc=type==='game'?_gameSrc:_titleSrc;
    if(el&&!el.paused) return;
    if(proc&&ac&&ac.state==='running') return;
    if(!proc) _playBGM(type,_bgmVolFor(type));
    else _kickBgmSoon();
  }, 400);
}
document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='visible') _kickBgmSoon(); });
window.addEventListener('pageshow',()=>{ _kickBgmSoon(); });
function _playBGM(type,vol=0.7){
  _unlockAudio();
  const playGen=++_bgmPlayGen;
  _stopAllBgm();
  // T522: starting ANY legacy song must synchronously stop the beta stage/results
  // tracks too. The 250 ms musicGuard is only a backstop, not the authority.
  try{ if(window.MV_BETA_AUDIO&&window.MV_BETA_AUDIO.stopAll) window.MV_BETA_AUDIO.stopAll(); }catch(e){}
  _activeBgmType=type;
  if(typeof document!=='undefined'&&document.hidden&&!/[?&]selftest=/.test(location.search||'')){
    _bgmHeldHidden=true;
    return;
  }
  const useProc=()=>_startProcBgm(type,vol);
  if(OPT.musicMode==='psg'){ useProc(); return; }
  if(_mp3Failed[type]){ useProc(); return; }
  const playReadyEl=(el)=>{
    if(playGen!==_bgmPlayGen||_activeBgmType!==type) return;
    if(type==='game'&&_gameSrc){try{_gameSrc.stop();}catch(e){} _gameSrc=null;}
    else if(_titleSrc){try{_titleSrc.stop();}catch(e){} _titleSrc=null;}
    el.loop=true;
    el.currentTime=0;
    el.playbackRate=1;
    el.volume=Math.max(0,Math.min(1,vol));
    const p=el.play();
    if(p) p.then(()=>{
      if(type==='game'&&_gameSrc){try{_gameSrc.stop();}catch(e){} _gameSrc=null;}
      else if(_titleSrc){try{_titleSrc.stop();}catch(e){} _titleSrc=null;}
      if(type==='title') _titleMusicPlaying=true;
    }).catch((err)=>{
      const blocked=err&&(err.name==='NotAllowedError'||err.name==='AbortError');
      if(blocked){
        if(type==='title') _titleMusicPlaying=false;
        _kickBgmSoon();
        return;
      }
      if(el.readyState>=2){
        if(type==='title') _titleMusicPlaying=false;
        return;
      }
      _onBgmTrackError(type,_bgmPathFor(type));
    });
    else if(_activeBgmType===type) useProc();
  };
  let el=type==='game'?_gameAudioEl:type==='story'?_storyAudioEl:_openingAudioEl;
  if(!el) el=_mp3Pool[type];
  const score=_filterScore(type);
  const cur=_bgmPathFor(type);
  if(score){
    if(cur!==score) el=_loadBgmElement(type,score);
  }else if(_isFilterTrack(cur)){
    const path=_pickBgmPath(type,null);
    if(path&&path!==cur) el=_loadBgmElement(type,path);
  }
  if(!el){
    const path=_pickBgmPath(type,_bgmPathFor(type));
    if(path) el=_loadBgmElement(type,path);
  }
  if(el){
    if(type==='game') _gameAudioEl=el;
    else if(type==='story') _storyAudioEl=el;
    else _openingAudioEl=el;
    if(el.readyState>=2) playReadyEl(el);
    else{
      const ready=()=>{ el.removeEventListener('canplay',ready); el.removeEventListener('error',fail); if(playGen!==_bgmPlayGen) return; playReadyEl(el); };
      const fail=()=>{ el.removeEventListener('canplay',ready); _onBgmTrackError(type,el.src); };
      el.addEventListener('canplay',ready,{once:true});
      el.addEventListener('error',fail,{once:true});
    }
    return;
  }
  useProc();
}
function _stopBGM(type){
  if(!type){ _stopAllBgm(); return; }
  if(type==='title'){
    if(_titleSrc){try{_titleSrc.stop();}catch(e){}_titleSrc=null;}
    _silenceBgmEl(_openingAudioEl);
    _silenceBgmEl(_mp3Pool.title);
  }
  if(type==='story'){
    if(_titleSrc){try{_titleSrc.stop();}catch(e){}_titleSrc=null;}
    _silenceBgmEl(_storyAudioEl);
    _silenceBgmEl(_mp3Pool.story);
  }
  if(type==='game'){
    if(_gameSrc){try{_gameSrc.stop();}catch(e){}_gameSrc=null;}
    _silenceBgmEl(_gameAudioEl);
    _silenceBgmEl(_mp3Pool.game);
  }
}
function updateGameBgm(){
  if(window._mvOctave||window._mvVinyl||window._mvVinylSpin) return;
  if(_gameState!=='game')return;
  // Paulo Dec 8: beta owns the stage song — don't fight its rate (two writers = random speed warble)
  try{
    const BA=window.MV_BETA_AUDIO, B=window.MV_BETA;
    if(B&&B.on&&BA&&typeof BA.current==='function'&&BA.current()) return;
  }catch(e){}
  const f=Math.max(0.3,_healFrac);
  const mv=Math.max(0,Math.min(1,OPT.musicVol==null?0.75:OPT.musicVol));
  const presence=1+0.2*Math.max(0,1-f);   // hurt leans the theme forward, it does not quiet it
  const heard=mv<=0?0:Math.min(1,Math.max(0.05,mv*presence));
  if(_gameAudioEl){
    _gameAudioEl.volume=heard;
    const want=Math.min(1, window.MV_CONSOLE&&MV_CONSOLE.hurtRate?MV_CONSOLE.hurtRate():Math.max(0.85,f));
    try{ if('preservesPitch' in _gameAudioEl) _gameAudioEl.preservesPitch=false; }catch(e){}   // tape bend, no time-stretch smear
    const cur=_gameAudioEl.playbackRate||1, d=want-cur;
    if(Math.abs(d)>=0.012){ if(fr%3===0) _gameAudioEl.playbackRate=cur+d*0.25; }
    else if(Math.abs(d)>=0.004) _gameAudioEl.playbackRate=want;
    return;
  }
  if(!_gameGain)return;
  _gameGain.gain.value=heard;
  if(_gameSrc)_gameSrc.playbackRate.value=Math.min(1, window.MV_CONSOLE&&MV_CONSOLE.hurtRate?MV_CONSOLE.hurtRate():Math.max(0.85,f));
}
function _applyBgmVolumes(){
  const mv=Math.max(0,Math.min(1,OPT.musicVol==null?0.75:OPT.musicVol));
  if(_openingAudioEl&&!_openingAudioEl.paused) _openingAudioEl.volume=mv;
  if(_storyAudioEl&&!_storyAudioEl.paused) _storyAudioEl.volume=mv*0.55;
  if(_gameAudioEl&&!_gameAudioEl.paused) _gameAudioEl.volume=mv*0.75;
  if(_titleGain) _titleGain.gain.value=mv;
  if(_gameGain) _gameGain.gain.value=mv*0.75;
}
function _switchMusicMode(){
  if(!_audioUnlocked||!_activeBgmType) return;
  const mv=Math.max(0,Math.min(1,OPT.musicVol==null?0.75:OPT.musicVol));
  const vol=_activeBgmType==='story'?mv*0.55:_activeBgmType==='game'?mv*0.75:mv;
  _stopBGM(_activeBgmType);
  _playBGM(_activeBgmType,vol);
}
// Switching FILTER swaps the score. A stage already playing is beta's job; the title and story are this file's.
function _cueFilterMusic(){
  // A stage already running is beta's player. Retune it on the spot, and
  // stop the title/story/OST elements so they cannot keep the main theme going.
  try{
    const B=window.MV_BETA, A=window.MV_BETA_AUDIO;
    if(B&&B.on&&A&&typeof A.recure==='function'&&(typeof _gameState==='undefined'||_gameState==='game'||_gameState==='options'||_gameState==='paused')){
      if(A.recure()) return;
    }
  }catch(e){}
  if(!_audioUnlocked||!_activeBgmType) return;
  const type=_activeBgmType;
  const want=type==='story'?_pickStoryMusic(_storyMusicPath):type==='game'?_pickGameMusic(_gameMusicPath):_pickTitleMusic(_titleMusicPath);
  const have=_bgmPathFor(type);
  if(want&&want!==have) _switchMusicMode();
}
function _hookFilterMusic(){
  if(window.MV_CONSOLE&&MV_CONSOLE.on){ MV_CONSOLE.on(_cueFilterMusic); return; }
  setTimeout(_hookFilterMusic,200);
}
_hookFilterMusic();

// Paulo, Nov 27 (build 454): "the sound and music ... never get cut off". Hiding the window (minimise,
// another tab) used to stop the music and, on the way back, call _playBGM() with the last MENU song
// type: in a stage that stopped the stage theme (T522's stopAll) and started the title / story song
// from 0:00. Now the very elements that were playing (menu songs and the stage player's tracks,
// the 1.2 blend and the lift bed too) are paused where they are and resumed from that spot.
let _bgmHeldEls=[], _bgmHeldProc=null;
function _allMusicEls(){
  const L=[_openingAudioEl,_storyAudioEl,_gameAudioEl,_mp3Pool.title,_mp3Pool.story,_mp3Pool.game];
  try{ const A=window.MV_BETA_AUDIO; if(A&&A.els) for(const k in A.els) L.push(A.els[k]); }catch(e){}
  return L.filter((el,i)=>el&&L.indexOf(el)===i);
}
function _holdBgmHidden(){
  if(_bgmHeldHidden) return;
  _bgmHeldHidden=true;
  _bgmHeldEls=_allMusicEls().filter(el=>!el.paused);
  _bgmHeldEls.forEach((el)=>{ try{ el.pause(); }catch(e){} });
  _bgmHeldProc=(_titleSrc||_gameSrc)?_activeBgmType:null;
  if(_titleSrc){try{_titleSrc.stop();}catch(e){} _titleSrc=null;}
  if(_gameSrc){try{_gameSrc.stop();}catch(e){} _gameSrc=null;}
  if(_bgmAC&&_bgmAC.state==='running') _bgmAC.suspend().catch(()=>{});
}
function _releaseBgmVisible(){
  if(!_bgmHeldHidden) return;
  _bgmHeldHidden=false;
  if(_bgmAC&&_bgmAC.state==='suspended') _bgmAC.resume().catch(()=>{});
  if(!_audioUnlocked||!_activeBgmType) return;
  const held=_bgmHeldEls, proc=_bgmHeldProc; _bgmHeldEls=[]; _bgmHeldProc=null;
  held.forEach((el)=>{ try{ const pr=el.play(); if(pr&&pr.catch) pr.catch(()=>{}); }catch(e){} });   // pick up exactly where they were
  if(held.length&&!proc) return;
  // nothing was playing (a song was asked for while hidden): start it now, the stage's own theme in a stage
  if(!proc){ try{ const B=window.MV_BETA; if(B&&B.on&&_gameState==='game'&&window.MV_BETA_AUDIO&&B.music){ MV_BETA_AUDIO.play(B.music); return; } }catch(e){} }
  const mv=Math.max(0,Math.min(1,OPT.musicVol==null?0.75:OPT.musicVol));
  const vol=_activeBgmType==='story'?mv*0.55:_activeBgmType==='game'?mv*0.75:mv;
  _playBGM(_activeBgmType,vol);
}
function _syncBgmVisibility(){
  if(typeof document==='undefined') return;
  if(document.hidden) _holdBgmHidden();
  else _releaseBgmVisible();
}
if(typeof document!=='undefined'){
  document.addEventListener('visibilitychange',_syncBgmVisibility);
  window.addEventListener('pagehide',_holdBgmHidden);
  window.addEventListener('pageshow',_syncBgmVisibility);
}

// ── SFX SAMPLES ──────────────────────────────────────────────
const SFX_BUILD=3;
const SFX_SAMPLE_PATHS={
  enemy_shut:    'assets/SFX/enemy shut.wav',
  hit_enemy:     'assets/SFX/hit enemy.ogg',
  hook_latch:    'assets/SFX/grap attach.wav',
  player_hit:    'assets/SFX/hit.wav',
  jump_reg:      'assets/SFX/jump reg.wav',
  jump_spring:   'assets/SFX/jump good.wav',
  knowl_pickup:  'assets/SFX/Knowl.wav',
  shutdown:      'assets/SFX/shutdown.wav',
};
// MV2 SFX Studio (Paulo): local replacements win over the built-in sample paths.
if(window.MV_SFX_REPLACEMENTS) Object.assign(SFX_SAMPLE_PATHS, window.MV_SFX_REPLACEMENTS);
// Player Sound Lab registers blob: object URLs at runtime; those cannot take ?b= cache-busting.
const _sfxUrl=(p)=>String(p).indexOf('blob:')===0?p:(_musicUrl(p)+'?b='+SFX_BUILD);
// Runtime hooks for the Sound Lab (player-recorded sounds stored in the browser).
window.MV_SFX_SET_REPLACEMENT=function(name,path){
  SFX_SAMPLE_PATHS[name]=path;
  window.MV_SFX_REPLACEMENTS=window.MV_SFX_REPLACEMENTS||{};
  window.MV_SFX_REPLACEMENTS[name]=path;
  try{ if(_sfxPool[name]){ _sfxPool[name].src=''; delete _sfxPool[name]; } delete _sfxSampleFailed[name]; }catch(e){}
};
window.MV_SFX_CLEAR_REPLACEMENT=function(name){
  delete SFX_SAMPLE_PATHS[name];
  if(window.MV_SFX_REPLACEMENTS) delete window.MV_SFX_REPLACEMENTS[name];
  try{ if(_sfxPool[name]){ _sfxPool[name].src=''; delete _sfxPool[name]; } delete _sfxSampleFailed[name]; }catch(e){}
};
const _sfxPool={};
const _sfxSampleFailed={};
function _preloadSfxSamples(){
  for(const [k,path] of Object.entries(SFX_SAMPLE_PATHS)){
    const el=new Audio();
    el.preload='auto';
    el.src=_sfxUrl(path);
    el.addEventListener('error',()=>{_sfxSampleFailed[k]=true;},{once:true});
    el.load();
    _sfxPool[k]=el;
  }
}
function _playSfxSample(key,pitch=1){
  const path=SFX_SAMPLE_PATHS[key];
  if(!path||_sfxSampleFailed[key]) return false;
  let el=_sfxPool[key];
  if(!el){
    el=new Audio();
    el.preload='auto';
    el.src=_sfxUrl(path);
    el.addEventListener('error',()=>{_sfxSampleFailed[key]=true;},{once:true});
    el.load();
    _sfxPool[key]=el;
  }
  if(el.readyState<2) return false;
  try{
    const voices=el._voices||(el._voices=[]);
    let inst=voices.find(v=>v.paused||v.ended);
    if(!inst){
      if(voices.length<3){ inst=el.cloneNode(); voices.push(inst); }
      else { inst=voices.reduce((a,b)=>(a.currentTime>b.currentTime?a:b)); }
    }
    try{ inst.currentTime=0; }catch(e){}
    inst.volume=Math.max(0,Math.min(1,OPT.sfxVol||1));
    inst.playbackRate=Math.max(0.45,Math.min(1.5,pitch));
    const pr=inst.play();
    if(pr) pr.catch(()=>{});
    return true;
  }catch(e){
    _sfxSampleFailed[key]=true;
    return false;
  }
}

// ── PSG SFX ENGINE ───────────────────────────────────────────
let _psgNoiseBuf=null,_psgPerBuf=null;
function _psgBuffers(a){
  if(_psgNoiseBuf) return;
  const len=a.sampleRate|0;
  // White noise from a 16-bit LFSR, like the SN76489 noise channel
  _psgNoiseBuf=a.createBuffer(1,len,a.sampleRate);
  const d=_psgNoiseBuf.getChannelData(0);
  let lfsr=0x8000;
  for(let i=0;i<len;i++){
    const b=((lfsr&1)^((lfsr>>3)&1));
    lfsr=(lfsr>>>1)|(b<<15);
    d[i]=(lfsr&1)?0.6:-0.6;
  }
  // Periodic ("buzz") noise mode
  _psgPerBuf=a.createBuffer(1,len,a.sampleRate);
  const e=_psgPerBuf.getChannelData(0);
  for(let i=0;i<len;i++)e[i]=(i%96<6)?0.7:-0.12;
}
function _psgVol(v){return Math.round(Math.max(0,Math.min(1,v))*15)/15;} // 16 attenuation steps
// Every PSG voice lands on one limiter, so a crowd of chips and clangs ducks instead of clipping.
let _psgBus=null;
function _psgOut(a){
  if(_psgBus&&_psgBus.context===a) return _psgBus;
  const c=a.createDynamicsCompressor();
  c.threshold.value=-14; c.knee.value=8; c.ratio.value=12; c.attack.value=0.003; c.release.value=0.12;
  const g=a.createGain(); g.gain.value=0.9;
  g.connect(c); c.connect(a.destination);
  _psgBus=g;
  return g;
}
function _hitSfxPitch(hp,maxHp){
  if(!maxHp||maxHp<=0) return 1;
  return 0.6+0.4*Math.max(0,Math.min(1,hp/maxHp));
}

// ── SFX DISPATCHER ───────────────────────────────────────────
// Positional sounds (build 222): MV_SPATIAL_from(obj) marks where the next sound comes from
// (an object with x,y[,w,h] in world px); sfxAt(obj,name,...) is sfx() from there. beta_spatial.js
// turns that into distance, panning and walls in the way; without it they are plain sfx().
function MV_SPATIAL_from(o){ try{ if(o&&isFinite(o.x)&&isFinite(o.y)) window._sfxPos={x:o.x+(o.w||0)/2, y:o.y+(o.h||0)/2, fr:typeof fr==='number'?fr:0}; }catch(e){} }
function sfxAt(o){ MV_SPATIAL_from(o); return sfx.apply(this,Array.prototype.slice.call(arguments,1)); }
let _sfxN=0, _sfxFr=-1;
const _sfxLast={};
function _sfxAllow(t){
  const now=typeof fr==='number'?fr:0;
  if(_sfxFr!==now){ _sfxFr=now; _sfxN=0; }
  const crowd=t==='omniblock_chip'||t==='object_land'||t==='pushblock_clang'||t==='object_stumble'||t==='run_click'||t==='glass_tap'||t==='knowl_glass'||t==='debris'||t==='block_break'||t==='hit';
  if((crowd&&_sfxN>=1)||_sfxN>=6) return false;
  if(crowd){ const last=_sfxLast[t]; if(last!=null&&now-last>=0&&now-last<4) return false; _sfxLast[t]=now; }
  _sfxN++;
  return true;
}
// CPF voices: characters, players and foes speak in short formant syllables (no samples, no cost).
const _VOX={
  mind:{f:210, f1:640, f2:1180, type:'sawtooth', wob:0.06},
  venture:{f:290, f1:760, f2:1500, type:'sawtooth', wob:0.08},
  laitu:{f:150, f1:520, f2:980, type:'sawtooth', wob:0.12},
  tryn:{f:118, f1:900, f2:2100, type:'square', wob:0.02, ring:52},
  boss:{f:82, f1:420, f2:880, type:'sawtooth', wob:0.03, ring:31},
  elder:{f:130, f1:560, f2:1040, type:'triangle', wob:0.1}
};
const _VOWELS=[[1,1],[0.72,1.55],[1.15,0.7],[0.6,0.85],[0.9,1.25]];
function MV_VOX(who, mood, n){
  if(!_audioUnlocked||typeof OPT==='undefined'||OPT.sfxVol===0) return;
  if(!_sfxAllow('vox')) return;
  const a=ga(); if(!a) return;
  const v=_VOX[who]||_VOX.mind, sv=Math.max(0,Math.min(1,OPT.sfxVol==null?1:OPT.sfxVol));
  const out=_psgOut(a), t0=a.currentTime+0.005;
  const count=Math.max(1,Math.min(5,n||(mood==='talk'?2:1)));
  const shape={hup:[1.0,1.25,0.11], hah:[1.1,0.8,0.13], ow:[1.35,0.75,0.2], hey:[1.0,1.3,0.16], talk:[1,1,0.085], laugh:[1.3,1.1,0.07], hmm:[0.9,0.9,0.22]}[mood]||[1,1,0.09];
  let t=t0;
  for(let i=0;i<count;i++){
    const vw=_VOWELS[(Math.random()*_VOWELS.length)|0], d=shape[2]*(0.85+Math.random()*0.3);
    const f=v.f*(1+(Math.random()-0.5)*v.wob*2), fA=f*shape[0], fB=f*shape[1];
    const o=a.createOscillator(); o.type=v.type;
    o.frequency.setValueAtTime(fA,t); o.frequency.linearRampToValueAtTime(fB,t+d);
    const b1=a.createBiquadFilter(); b1.type='bandpass'; b1.frequency.value=v.f1*vw[0]; b1.Q.value=6;
    const b2=a.createBiquadFilter(); b2.type='bandpass'; b2.frequency.value=v.f2*vw[1]; b2.Q.value=8;
    const g=a.createGain(), peak=0.32*sv;
    g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(peak,t+0.012); g.gain.exponentialRampToValueAtTime(0.0001,t+d);
    o.connect(b1); o.connect(b2); b1.connect(g); b2.connect(g);
    if(v.ring){ const r=a.createOscillator(), rg=a.createGain(); r.frequency.value=v.ring; rg.gain.value=0.6; r.connect(rg); const m=a.createGain(); m.gain.value=0.5; g.connect(m); rg.connect(m.gain); m.connect(out); r.start(t); r.stop(t+d+0.02); }
    else g.connect(out);
    o.start(t); o.stop(t+d+0.02);
    t+=d+0.025;
  }
}
window.MV_VOX=MV_VOX;
function sfx(t){
  if(!_audioUnlocked) return;
  if(!window._sfxPassed&&!_sfxAllow(t)) return;
  window._sfxPassed=false;
  const pitchable=t==='player_hit'||t==='hurt'||t==='hit_enemy'||t==='hit'||t==='ouch'||t==='laser'||t==='laser_charged_fire'||t==='jump'||t==='jump_reg'||t==='jump_spring'||t==='jump_good'||t==='knowl_seed'||t==='enemy_shut'||t==='enemy_dead'||t==='tire_squeal';   // (build 405) foe shutdowns are pitched by how many times it's gone down; tire_squeal by heat; 'ouch' by the victim's remaining energy
  const pitch=(pitchable&&typeof arguments[1]==='number')?arguments[1]:1;
  const sampleAlias={
    jump:'jump_reg',
    hurt:'player_hit',
    knowl:'knowl_pickup',
  };
  // A direct replacement (e.g. 'jump') wins over the built-in alias (jump -> jump_reg).
  const sampleKey=SFX_SAMPLE_PATHS[t]?t:(sampleAlias[t]||t);
  // Paulo: the knowl pickup sample one octave lower (half playback rate).
  const samplePitch=(sampleKey==='knowl_pickup')?pitch*0.5:pitch;
  if(SFX_SAMPLE_PATHS[sampleKey]&&_playSfxSample(sampleKey,samplePitch)) return;
  const a=ga();if(!a)return;const n=a.currentTime;
  const sv=Math.max(0,Math.min(1,OPT.sfxVol||1));
  _psgBuffers(a);
  // Square tone: pitch + volume stepped at 60Hz like a PSG register write per frame
  const o=(f,ef,d,v,dt=0,type='square')=>{
    const osc=a.createOscillator(),g=a.createGain();
    osc.type=type;osc.connect(g);g.connect(_psgOut(a));
    const t0=n+dt,steps=Math.max(1,Math.round(d*60));
    for(let i=0;i<steps;i++){
      const tt=t0+d*i/steps,k=i/steps;
      osc.frequency.setValueAtTime(Math.max(20,f+(ef-f)*k),tt);
      g.gain.setValueAtTime(_psgVol(v*(1-k))*sv*0.5,tt);
    }
    g.gain.setValueAtTime(0,t0+d);
    osc.start(t0);osc.stop(t0+d+.01);
  };
  // Noise burst: white or periodic, stepped decay
  const nz=(d,v,periodic,rate,dt=0)=>{
    const src=a.createBufferSource(),g=a.createGain();
    src.buffer=periodic?_psgPerBuf:_psgNoiseBuf;
    src.loop=true;src.playbackRate.value=rate||1;
    src.connect(g);g.connect(_psgOut(a));
    const t0=n+dt,steps=Math.max(1,Math.round(d*60));
    for(let i=0;i<steps;i++)g.gain.setValueAtTime(_psgVol(v*(1-i/steps))*sv*0.5,t0+d*i/steps);
    g.gain.setValueAtTime(0,t0+d);
    src.start(t0);src.stop(t0+d+.02);
  };
  switch(t){
    case'jump':
    case'jump_reg':o(150*pitch,650*pitch,.09,.16);break;
    case'jump_spring':
    case'jump_good':o(110*pitch,420*pitch,.2,.16);o(220*pitch,80*pitch,.16,.1);break;
    case'land':nz(.06,.16);o(90,55,.05,.1);break;
    // Wheelspin / burnout screech (Paulo, Nov 18). `pitch` is the tire heat (0..1):
    // hotter = higher, louder, longer and grittier. The base/PSG voice mirrors the
    // posh one so the screech carries in every sound mode, not just Posh.
    case'tire_squeal':{
      const h=Math.max(0,Math.min(1,pitch));
      const f=820+780*h, f1=f*(1.16+0.22*h), d=0.24+0.14*h;
      o(f,f1,d,0.09+0.12*h,0,'sawtooth');
      o(f*1.006,f1*1.006,d*0.95,0.05+0.06*h,0.004,'sawtooth');
      nz(d*0.9,0.08+0.08*h,false,1.2+0.9*h);
      o(f*0.5,f*0.62,d*0.7,0.035+0.03*h,0.008,'square');
      break;
    }
    case'whistle':
      nz(.045,.04,false,2.4);
      o(680,1520,.15,.12,0.012,'sine');
      o(1520,1180,.11,.08,0.15,'sine');
      o(1880,1640,.16,.05,0.25,'triangle');
      break;
    case'brother_pop':
      nz(.07,.11,false,1.3);
      o(240,920,.1,.13,0,'triangle');
      o(680,420,.14,.08,0.05,'sine');
      break;
    case'punch':nz(.07,.18,false,0.75);o(165,52,.07,.13,0,'square');o(82,38,.05,.09,0.02,'triangle');break;
    case'hook':o(210,430,.16,.11,0,'triangle');o(130,290,.2,.07,0.03,'sine');nz(.14,.09,false,0.45);break;
    case'hook_charged':o(95,360,.14,.16,0,'triangle');o(55,220,.22,.1,0.04,'sine');nz(.16,.12,false,0.38);break;
    case'hook_latch':nz(.11,.24,false,0.32);o(118,52,.11,.15,0,'square');o(72,40,.08,.09,0.025,'triangle');break;
    case'laser':nz(.05,.24,false,1.6*pitch);o(1180*pitch,380*pitch,.13,.14,0,'sawtooth');o(760*pitch,160*pitch,.07,.08,0.04,'square');break;
    case'laser_bounce':{const r=arguments[1]||0,base=600*Math.pow(0.66,r);
      o(base*1.4,base*0.4,.08,.1*Math.pow(0.68,r));break;}
    // Paulo Dec 8: charge blip climbs with IHP drain / charge (kiritsuke-style rise)
    case'laser_charge':{const cf=Math.max(0,Math.min(1,arguments[1]||0));o(280+cf*1100,320+cf*1280,.055,.035+cf*.05);break;}
    case'laser_charged_fire':nz(.1,.2,false,1.2*pitch);o(920*pitch,120*pitch,.24,.18,0,'sawtooth');o(420*pitch,80*pitch,.18,.12,0.05,'square');o(1800*pitch,90*pitch,.12,.1,0.08,'triangle');break;
    case'xlr':o(200,640,.15,.14);break;
    case'mag':o(460,130,.12,.12);break;
    case'hit':o(240*pitch,90*pitch,.06,.1);nz(.04,.1);break;
    // 'ouch' (Paulo, Nov 18): a short descending, voice-like yelp, distinct from the
    // percussive hit thuds. `pitch` is the victim's remaining-energy multiplier —
    // lower hp gives a lower, sadder "ow". The base/PSG voice mirrors the posh one
    // so the cue carries in every sound mode, not just Posh.
    case'ouch':{
      const ouchP=Math.max(0.5,Math.min(1.4,pitch));
      o(520*ouchP,300*ouchP,.16,.16,0,'triangle');
      o(780*ouchP,450*ouchP,.12,.07,0.01,'square');
      o(260*ouchP,150*ouchP,.18,.08,0,'sine');
      nz(.07,.06,false,1.1*ouchP,0.02);
      break;
    }
    case'hit_enemy':o(240*pitch,90*pitch,.06,.1);nz(.04,.1);break;
    case'player_hit':o(340*pitch,90*pitch,.12,.12);nz(.08,.08,true,0.7*pitch);break;
    case'stomp':o(200,60,.08,.14);nz(.05,.12,true);break;
    case'hurt':o(340*pitch,90*pitch,.12,.12);nz(.08,.08,true,0.7*pitch);break;
    // Paulo: knowl seed / crystal tones one octave lower than the original.
    case'knowl':o(165,165,.06,.1);o(220,220,.06,.1,.06);o(330,330,.08,.09,.12);break;
    case'knowl_pickup':o(131,131,.06,.12);o(165,165,.06,.11,.06);o(196,196,.06,.1,.12);o(262,262,.1,.1,.18);break;
    case'knowl_seed':{
      const f0=131*pitch, f1=165*pitch, f2=196*pitch, f3=262*pitch;
      const tap=(dt,v)=>{ o(f0,f0,.06,v,dt); o(f1,f1,.06,v*.9,dt+.06); o(f2,f2,.06,v*.8,dt+.12); o(f3,f3,.1,v*.8,dt+.18); };
      tap(0,.12); tap(.2,.06); tap(.4,.03);
      break;
    }
    // Dump line 87 — knowl seed landing on the floor: a short, subtle, bright
    // glassy tap (inharmonic partials). Mirrors sfx_posh.js glass_tap so the cue
    // carries in every sound mode, including the plain/chip builds.
    case'glass_tap':
    case'knowl_glass':{
      o(1760,1760,.05,.07,0,'triangle');
      o(2640,2640,.04,.045,.003,'sine');
      o(3520,3520,.03,.03,.006,'sine');
      nz(.02,.03,false,2.4);
      break;
    }
    case'frag_fire':nz(.28,.2,false,0.6); o(180,70,.32,.16,0,'sawtooth'); o(640,220,.12,.08,0.02,'triangle'); nz(.08,.12,false,1.8,.05); nz(.06,.1,false,2.2,.1); break;
    case'run_click':o(148,92,.04,.12,0,'square'); o(74,70,.05,.08,0,'triangle'); break;
    case'ping':o(1100,1100,.06,.09);break;
    case'ropeSnap':o(300,820,.05,.13);break;
    case'hook_off':nz(.03,.32,false,0.85);o(860,160,.045,.16,0,'square');o(380,90,.05,.09,0,'triangle');break;
    case'ropeBreak':o(150,60,.1,.16);nz(.08,.14);break;
    case'crank':o(180,140,.03,.06);break;
    case'ropeSlack':o(180,90,.1,.07);break;
    // RCA reel ratchet fallback (chip / pre-posh): short ticks, not a smear
    case'reel_in':o(3000,1800,.014,.12,0,'square'); nz(.01,.08,false,2.2); break;
    case'reel_out':o(2300,1400,.016,.1,0,'square'); nz(.012,.07,false,1.8); break;
    case'click':o(980,980,.03,.06);break;
    case'chargeReady':o(392,392,.07,.11);o(523,523,.09,.1,.07);break;
    // Extra life / spare battery: a bright rising 1UP arpeggio, unmistakable
    // from the ordinary item blip (the old item_get call had no case = silence).
    case'extra_life':
      [659,784,988,1319].forEach((f,i)=>o(f,f,.12,.13,i*.085,'square'));
      o(1319,1319,.22,.1,.34,'triangle'); break;
    case'item_get':o(523,523,.07,.1);o(784,784,.11,.09,.07);break;
    case'unlock':[523,659,784,1047,1319].forEach((f,i)=>o(f,f,.1,.1,i*.09));break;
    case'item_enhanced':
      nz(.14,.22,true,0.2);
      o(82,164,.24,.2,0,'sine');
      o(123,246,.2,.12,0.04,'triangle');
      o(196,196,.12,.16,0.1,'square');
      o(247,294,.14,.14,0.18,'square');
      o(330,415,.16,.16,0.28,'sawtooth');
      o(392,523,.18,.17,0.4,'square');
      o(523,659,.22,.15,0.54,'triangle');
      break;
    case'omniblock_chip':nz(.05,.14,false,0.55);o(210,70,.05,.08,0,'triangle');break;
    case'pushblock_clang':
      // solid / indestructible push-pull punch (fallback if posh isn't loaded)
      nz(.03,.08,false,0.28);
      o(100,42,.14,.2,0,'sine');o(230,90,.06,.1,0,'triangle');o(880,420,.08,.05,0.02,'triangle');
      break;
    case'object_land':{
      const k=typeof arguments[1]==='number'?Math.max(0.15,Math.min(1,arguments[1])):0.45;
      nz(.04+k*.06,.12,false,0.4+k*0.3);
      o(110-k*40,40,.1+k*.1,.16+k*.1,0,'sine'); o(200-k*50,70,.06,.08,0,'triangle');
      break;}
    case'object_stumble':
      nz(.03,.08,false,0.25); o(150,80,.06,.1,0,'triangle'); o(80,40,.05,.08,0.03,'sine');
      break;
    case'omniblock_shatter':
      nz(.18,.28,false,0.38);nz(.12,.18,true,0.22,0.04);
      o(420,90,.14,.16,0,'square');o(180,48,.16,.14,0.03,'triangle');
      o(90,36,.2,.12,0.06,'sine');break;
    // Player: long CRT / monitor power-down
    case'shutdown':
      nz(.28,.22,true,0.28);
      o(420,90,.32,.2,0,'square');
      o(220,48,.38,.16,0.04,'triangle');
      o(110,28,.42,.14,0.08,'sine');
      o(880,140,.1,.08,0.18,'square');
      break;
    // Enemy: shorter, higher rival pop — not the player shutdown
    case'enemy_shut':{
      const sp=typeof arguments[1]==='number'?arguments[1]:1;
      nz(.12,.26,false,0.85*sp);
      nz(.1,.16,true,0.55*sp,0.04);
      o(980*sp,180*sp,.16,.2,0,'sawtooth');
      o(640*sp,90*sp,.14,.14,0.03,'square');
      o(160*sp,50*sp,.12,.12,0.06,'triangle');
      break;}
    case'enemy_dead':
      nz(.22,.2,true,0.22);
      o(220,40,.7,.2,0,'sawtooth');
      o(110,28,.85,.16,0.05,'triangle');
      o(55,24,.9,.14,0.1,'sine');
      o(70,70,.1,.12,0.72,'square');
      break;
  }
}

// ── Continuous tire screech fallback (Paulo, Nov 18) ──────────
// The one-shot case'tire_squeal' above still works for callers that fire it once.
// For a long skid, beta_feel drives THIS instead of retriggering that one-shot,
// so the squeal stays one smooth "schreeeeench" in every sound mode, even when
// sfx_posh.js isn't loaded. Mirrors the posh sustained voice, kept deliberately
// simple (no compressor / reverb send, scaled by sfxVol) and headed straight out.
let _scxA=null,_scxV=null,_scxOn=false,_scxT0=0,_scxDrift=0,_scxNoiseBuf=null;
function _scxVol(){ try{ return Math.max(0,Math.min(1,OPT.sfxVol||1)); }catch(e){ return 1; } }
function _scxNoise(a){
  if(!_scxNoiseBuf||_scxNoiseBuf.sampleRate!==a.sampleRate){
    _scxNoiseBuf=a.createBuffer(1,a.sampleRate*1.5,a.sampleRate);
    const d=_scxNoiseBuf.getChannelData(0);
    for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  }
  return _scxNoiseBuf;
}
function _scxBuild(a,heat,solid){
  const t=a.currentTime, h=Math.max(0,Math.min(1,heat||0)), s=solid!==false, k=_scxVol()*0.5;
  const master=a.createGain(); master.gain.value=0.0001; master.connect(a.destination);
  const s1=a.createOscillator(),s2=a.createOscillator(); s1.type=s2.type='sawtooth';
  const bp=a.createBiquadFilter(); bp.type='bandpass'; bp.frequency.value=(1400+1500*h)*(s?1:0.75); bp.Q.value=4.2;
  const sg=a.createGain(); sg.gain.value=(0.10+0.10*h)*k;
  s1.connect(bp); s2.connect(bp); bp.connect(sg); sg.connect(master);
  const gsrc=a.createBufferSource(); gsrc.buffer=_scxNoise(a); gsrc.loop=true;
  const grit=a.createBiquadFilter(); grit.type='bandpass'; grit.frequency.value=1400+1400*h; grit.Q.value=s?2.4:1.6;
  const gg=a.createGain(); gg.gain.value=((s?0.05:0.035)+0.07*h)*k;
  gsrc.connect(grit); grit.connect(gg); gg.connect(master);
  const body=a.createOscillator(); body.type='triangle';
  const bg=a.createGain(); bg.gain.value=(0.08+0.07*h)*k;
  body.connect(bg); bg.connect(master);
  const lfo=a.createOscillator(); lfo.frequency.value=0.6+Math.random()*0.7;
  const ld=a.createGain(); ld.gain.value=20+12*h; lfo.connect(ld); ld.connect(s1.detune); ld.connect(s2.detune);
  const lf=a.createGain(); lf.gain.value=90+130*h; lfo.connect(lf); lf.connect(grit.frequency);
  for(const o of [s1,s2,body,gsrc,lfo]) o.start(t);
  return {master,s1,s2,bp,sg,gsrc,grit,gg,body,bg,lfo,ld,lf};
}
function _scxSet(heat,solid){
  const v=_scxV; if(!v||!_scxOn) return;
  const a=_scxA,t=a.currentTime,h=Math.max(0,Math.min(1,heat||0)),s=solid!==false;
  const run=Math.max(0,Math.min(1,(t-_scxT0)/4));
  _scxDrift=Math.max(-0.12,Math.min(0.12,_scxDrift+(Math.random()-0.5)*0.03));
  const f=(780+860*h)*(1+0.11*run+_scxDrift)*(s?1:0.82);
  const set=(p,val,tc)=>{ try{ p.setTargetAtTime(val,t,tc); }catch(e){} };
  set(v.s1.frequency,f,0.06); set(v.s2.frequency,f*1.006,0.06);
  set(v.bp.frequency,(1400+1500*h+280*run)*(s?1:0.75),0.08);
  set(v.grit.frequency,f*1.65+300*run,0.08);
  set(v.body.frequency,96+80*h+18*run,0.12);
  set(v.sg.gain,(0.10+0.10*h)*_scxVol()*0.5,0.08);
  set(v.gg.gain,((s?0.05:0.035)+0.07*h)*_scxVol()*0.5,0.08);
  set(v.bg.gain,(0.08+0.07*h)*_scxVol()*0.5,0.1);
  set(v.lfo.frequency,0.6+0.7*h+0.25*Math.sin(t*0.7),0.2);
}
function _scxStart(heat,solid){
  const a=ga(); if(!a) return;
  if(_scxA!==a){ _scxA=a; _scxV=null; _scxOn=false; }
  if(!_scxV){ _scxV=_scxBuild(a,heat,solid); _scxT0=a.currentTime; _scxDrift=0; }
  _scxOn=true;
  const t=a.currentTime,g=_scxV.master.gain;
  try{ g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001,g.value),t); g.linearRampToValueAtTime(0.95,t+0.05); }catch(e){}
  _scxSet(heat,solid);
}
function _scxStop(){
  if(!_scxOn||!_scxV) return;
  _scxOn=false;
  const a=_scxA,t=a.currentTime,v=_scxV;
  try{
    const g=v.master.gain; g.cancelScheduledValues(t); g.setValueAtTime(Math.max(0.0001,g.value),t);
    g.linearRampToValueAtTime(0.0001,t+0.18);
    for(const o of [v.s1,v.s2,v.body,v.gsrc,v.lfo]) o.stop(t+0.22);
  }catch(e){}
  _scxV=null;
}
window.MV_TIRE_SCX={start:_scxStart,set:_scxSet,stop:_scxStop};

// Paulo Dec 8: TRS charge hum — pitch rises with drain/charge like the kiritsuke hum
let _trsHum=null;
function _trsChargeHum(h){
  let ctx=null; try{ ctx=typeof ga==='function'?ga():null; }catch(e){ return; }
  if(!ctx) return;
  const volK=()=>{ try{ return Math.max(0,Math.min(1,(typeof OPT!=='undefined'&&OPT.sfxVol!=null)?OPT.sfxVol:1)); }catch(e){ return 1; } };
  if(h<=0.02){
    if(_trsHum){ try{ const t=ctx.currentTime; _trsHum.g.gain.setTargetAtTime(0.0001,t,0.05); _trsHum.o.stop(t+0.25); _trsHum.o2.stop(t+0.25); }catch(e){} _trsHum=null; }
    return;
  }
  if(!_trsHum||_trsHum.a!==ctx){
    try{
      const o=ctx.createOscillator(), o2=ctx.createOscillator(), lp=ctx.createBiquadFilter(), g=ctx.createGain();
      o.type='sawtooth'; o2.type='sine'; lp.type='lowpass'; lp.frequency.value=700; g.gain.value=0.0001;
      o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(ctx.destination); o.start(); o2.start();
      _trsHum={a:ctx,o,o2,lp,g};
    }catch(e){ return; }
  }
  // h is 0 at full IHP → 1 at ≤1% IHP; ease so the held high tone only lands near empty
  const t=ctx.currentTime, u=Math.max(0,Math.min(1,h)), k=Math.pow(u,1.45);
  try{
    _trsHum.o.frequency.setTargetAtTime(90+420*k,t,0.08);
    _trsHum.o2.frequency.setTargetAtTime(180+780*k,t,0.08);
    _trsHum.lp.frequency.setTargetAtTime(550+2400*k,t,0.08);
    _trsHum.g.gain.setTargetAtTime((0.014+0.05*k)*volK(),t,0.08);
  }catch(e){}
}
window._trsChargeHum=_trsChargeHum;

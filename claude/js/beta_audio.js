// ============================================================
//  beta_audio.js — G · music + extra sounds for the L1 beta
//
//  Music: the stage theme (Awdjoo's Canopy Quest) plays through the level.
//  Picking up an item pauses it and plays a slower track under the item
//  window; closing the window picks the stage theme up where it left off.
//  Clearing the stage plays a synthesized house-drop celebration (build 260), then a calm track
//  under the results screen.
//  Sounds (synthesized, no files): cage-block blasts, rope creak/twang,
//  wheel sizzle on walls.
// ============================================================
(function(){
  'use strict';
  const TRACKS={
    stage:'assets/bgm/canopy-quest-gold.mp3',
    stage2:'assets/bgm/crystal-cavern-drift-gold.mp3',
    item:'assets/bgm/lost-save-shrine-diam.mp3',
    results:'assets/bgm/the-knowl-tree.mp3',               // (build 406) its own stage-complete song (it was the 1.2 gate's calm track, so nothing changed)
    boss:'assets/bgm/pixel-quasar-gold-boss.mp3',        // 1.3: the heptagon's arena
    calm:'assets/bgm/crystal-memory-gate.mp3'            // the slow, smooth track the exit gate plays once the level's source is down
  };
  const INK_1GO='assets/bgm/kiyoki-senritsu-1go.mp3';
  const INK_STORI='assets/bgm/kiyoki-senritsu-stori.mp3';
  const GORE_TRACK='assets/bgm/chaos-theory.mp3';
  const GORE_TRACK_2='assets/bgm/chaos-theory-2.mp3';
  // Paulo: each filter gets its OWN boss theme when the boss comes into view.
  // Ink & Vinyl and Gore boss songs are not composed yet — until they are, fall
  // back to the default boss track. Drop the file in and set the path below.
  const BOSS_THEMES={
    base:'assets/bgm/pixel-quasar-gold-boss.mp3',
    ink:null,   // TODO: Ink & Vinyl boss theme (e.g. 'assets/bgm/BOSS-ink.mp3')
    gore:null   // TODO: Gore boss theme (e.g. 'assets/bgm/BOSS-gore.mp3')
  };
  const SNES_TRACK='assets/bgm/snes-awdjoo.mp3';
  const SNES_TRACK_2='assets/bgm/snes-awdjoo-2.mp3';
  const GENESIS_TRACK='assets/bgm/genesis-awdjoo.mp3';
  const els={};
  let current=null, wantPlay=null, ensureN=0, held=null;
  const vol=()=>{ try{ return Math.max(0,Math.min(1,(typeof OPT!=='undefined'&&OPT.musicVol!=null)?OPT.musicVol:0.75)); }catch(e){ return 0.75; } };
  function pathOf(name){
    const base=TRACKS[name]||TRACKS.stage;
    // T503 (Paulo, Nov 12): "the music from the 3rd level is still not spawning from the boss." It was —
    // placed on the boss, louder near it — but under Ink & Vinyl the boss track WAS the stage song
    // (and under SNES / GORE the same as 1.3's stage track), so nothing changed when he came into
    // view. The boss always has its own theme now, in every filter.
    if(name==='boss'){
      // Per-filter boss theme: Ink > Gore > base. Falls back to the default boss
      // track until Paulo composes the I&V / Gore boss songs (null paths above).
      let tb=BOSS_THEMES.base||TRACKS.boss;
      try{
        if(window.MV_INK_SOUND&&MV_INK_SOUND()&&BOSS_THEMES.ink) tb=BOSS_THEMES.ink;
        else if(window.MV_GORE_SOUND&&MV_GORE_SOUND()&&BOSS_THEMES.gore) tb=BOSS_THEMES.gore;
      }catch(e){}
      return tb;
    }
    try{
      if(window.MV_GORE_SOUND&&MV_GORE_SOUND()){
        const music=window.MV_BETA&&MV_BETA.music;
        const later=name==='stage2'||name==='boss'||((name==='item'||name==='results'||name==='calm')&&(music==='stage2'||music==='boss'||current==='stage2'||current==='boss'));
        return later?GORE_TRACK_2:GORE_TRACK;
      }
      if(window.MV_INK_SOUND&&MV_INK_SOUND()){
        if(name==='item'||name==='results'||name==='calm') return INK_STORI;
        return INK_1GO;
      }
      if(window.MV_SNES_SOUND&&MV_SNES_SOUND()) return name==='stage'?SNES_TRACK:SNES_TRACK_2;
      if(window.MV_GENESIS_SOUND&&MV_GENESIS_SOUND()) return GENESIS_TRACK;
    }catch(e){}
    return base;
  }
  function el(name){
    const path=pathOf(name);
    let a=els[name];
    if(a&&a._path===path) return a;
    // Same element the Web Audio graph already captured. A new Audio()
    // would leave the old file running in that graph.
    if(!a){ a=new Audio(); a.preload='auto'; els[name]=a; }
    else if(a._baseVol==null) a._baseVol=1;
    try{ a.pause(); }catch(e){}
    a.loop=true; a.preload='auto'; a._path=path; a.src=encodeURI(path);
    try{ a.load(); }catch(e){}
    return a;
  }
  // A dialog, an item card, or the stage-clear screen used to stop the
  // song and start another one. That pause-and-play is the stutter. The
  // track that is already going stays put; it just sits a little quieter.
  const beds=new Set();
  let bedVol=null;
  function bed(key,on){
    if(on) beds.add(key); else beds.delete(key);
    const a=current&&els[current]; if(!a) return;
    if(bedVol==null) bedVol=a._baseVol==null?1:a._baseVol;
    const down=beds.size>0;
    a.volume=Math.max(0,Math.min(1,vol()*bedVol*(down?0.72:1)));
    a.muted=vol()<=0;
    if(!down) bedVol=null;
    if(a.paused&&vol()>0){ const pr=a.play(); if(pr&&pr.catch) pr.catch(()=>{}); }
  }
  // Dialog (Laitu and anyone else who sets B.talking): the stage track keeps its place.
  function talk(on){
    bed('talk',!!on);
  }
  let octaved=false, lastName=null, lastRate=1, vinylFrom=null;
  let vinylTouchFr=-999, vinylSpinFr=-999;   // Paulo Dec 8: never leave a brake/spin latch hanging
  function vinylBrake(fracLeft){
    if(octaved||window._mvOctave) return;
    const a=current&&els[current];
    if(!a||a.paused) return;
    if(vinylFrom==null) vinylFrom=a.playbackRate||1;
    const t=Math.max(0,Math.min(1,fracLeft));
    try{ a.playbackRate=Math.max(0.0625, vinylFrom*Math.pow(t,1.55)); }catch(e){}   // Chrome refuses < 1/16 (it threw out of update())
    window._mvVinyl=true;
    vinylTouchFr=(typeof fr==='number'?fr:0);
  }
  function vinylSpinUp(){
    window._mvVinyl=false;
    if(octaved||window._mvOctave){ vinylFrom=null; return; }
    const a=current&&els[current];
    if(a&&!a.paused) try{ a.playbackRate=Math.max(0.08, vinylFrom||a.playbackRate||0.2); }catch(e){}
    vinylFrom=null;
    window._mvVinylSpin=1;
    vinylSpinFr=(typeof fr==='number'?fr:0);
  }
  // The record has wound down. Pause it and clear the brake so the next track
  // starts at pitch, instead of the player spinning the dead one back up.
  function vinylHalt(){
    window._mvVinyl=false; window._mvVinylSpin=0;
    const a=current&&els[current];
    if(a){ try{ a.pause(); }catch(e){} a.playbackRate=1; }
    vinylFrom=null; current=null; wantPlay=null;
  }
  function vinylClear(){
    window._mvVinyl=false; window._mvVinylSpin=0;
    const a=current&&els[current];
    if(a&&!a.paused&&vinylFrom!=null) a.playbackRate=vinylFrom;
    vinylFrom=null;
  }
  function vinylToOctave(){
    const from=vinylFrom||lastRate||1;
    vinylFrom=null; window._mvVinyl=false; window._mvVinylSpin=0;
    octaved=true; window._mvOctave=true;
    const rate=Math.max(0.25, from*0.5);
    let any=false;
    for(const k in els){
      const a=els[k];
      if(!a||a.paused) continue;
      lastName=k; lastRate=from;
      a.playbackRate=rate; any=true;
    }
    if(!any){
      const name=lastName, a=name&&els[name];
      if(a){
        a.playbackRate=rate; current=name; wantPlay=name;
        try{ const pr=a.play(); if(pr&&pr.catch) pr.catch(()=>{}); }catch(e){}
      }
    }
  }
  // ── Paulo, Dec 2 (build 494): "in online rooms the audio must be seamless, never chopped or cut for any player,
  //   and the level music must play in sync for all players". In a linked room the stage song is SHARED: the
  //   host's song and position lead (MV_MUSIC.clock / follow, fed by the room heartbeat in mv2_net.js), and
  //   nothing one rider does swaps or bends it for him alone: the item window and Savrah's save dialog keep the
  //   stage song going (no swap), and a hit no longer slows it (the hurt tempo is a solo effect).
  function inRoom(){ try{ const N=window.MV_NET; return !!(N&&typeof N.isLinked==='function'&&N.isLinked()); }catch(e){ return false; } }
  let trim=1;                                         // follow()'s tempo trim (pitch kept), 1 = none
  function personal(name){ return name==='item'||(name==='calm'&&!!(window.MV_BETA&&MV_BETA.saveDlg)); }
  function play(name,opts){
    opts=opts||{};
    if(inRoom()&&personal(name)&&current&&els[current]&&!els[current].paused) return;   // a room's song is not swapped for one rider
    const restart=!!opts.restart, hasVol=opts.volume!=null, volume=hasVol?opts.volume:1;
    if(!restart&&current===name&&els[name]&&!els[name].paused&&els[name]._path===pathOf(name)){
      if(hasVol){
        const a=els[name];
        a._baseVol=volume;
        a.volume=Math.max(0,Math.min(1,vol()*volume));
        a.muted=vol()<=0;
      }
      return;
    }
    duoEnd();
    if(!TRACKS[name]) name='stage';
    // T426 (Paulo, Nov 11): "every time a song starts, the one that was playing previously stops" —
    // the title / story song (audio.js) used to keep going under the stage song
    try{ if(typeof _stopBGM==='function'){ _stopBGM('title'); _stopBGM('story'); } }catch(e){}
    const a=el(name);
    for(const k in els) if(k!==name&&els[k]&&els[k]!==a) try{ els[k].pause(); }catch(e){}
    if(restart) try{ a.currentTime=0; }catch(e){}
    octaved=false; window._mvOctave=false;
    a._baseVol=volume;
    a.volume=vol()*volume;
    a.muted=vol()<=0;
    current=name; wantPlay=name; aligned=null;           // a song (re)started: the room's next beat lines it up once
    try{ if(typeof _unlockAudio==='function') _unlockAudio(); }catch(e){}
    try{ const c=typeof ga==='function'?ga():null; if(c&&c.state==='suspended') c.resume(); }catch(e){}
    const pr=a.play();
    // (build 371) a play() cut off by the next switch rejects later; only retry it if it is
    // still the track we want — it used to reclaim the slot and ensure() ran two songs at once
    if(pr&&pr.then) pr.then(()=>{}).catch(()=>{ if(current===name) wantPlay=name; });
  }
  // the stage track is asked for after a level fetch, past the click that
  // unlocked sound — keep trying until the browser actually lets it play
  function ensure(){
    if(!wantPlay||!els[wantPlay]) return;
    if(current&&wantPlay!==current) wantPlay=current;
    const a=els[wantPlay];
    if(!a.paused) return;
    if(++ensureN%20) return;
    a.volume=vol()*(a._baseVol||1);
    try{ if(typeof _unlockAudio==='function') _unlockAudio(); }catch(e){}
    try{ const c=typeof ga==='function'?ga():null; if(c&&c.state==='suspended') c.resume(); }catch(e){}
    const pr=a.play();
    if(pr&&pr.catch) pr.catch(()=>{});
  }
  // A hit slows the theme. It does not duck it: while MIND is hurt the
  // track sits a little further forward (about 14% at the deepest dip),
  // then eases back to the slider as he recovers.
  function hurtTick(){
    const nowFr=(typeof fr==='number'?fr:0);
    // Paulo Dec 8: a vinyl brake left mid-way (dialog / pause / handoff flicker) used to freeze tempo forever
    if(window._mvVinyl&&(nowFr-vinylTouchFr)>12){
      window._mvVinyl=false; vinylFrom=null;
    }
    if(window._mvVinyl) return;
    if(octaved) return;
    if(!current||!els[current]||current==='item'||current==='results') return;
    const a=els[current], f=Math.max(0.3,typeof _healFrac!=='undefined'?_healFrac:1);
    const r=Math.min(1, window.MV_CONSOLE&&MV_CONSOLE.hurtRate?MV_CONSOLE.hurtRate():Math.max(0.5,f));   // HP phase → slower music, never faster than the record
    if(window._mvVinylSpin){
      a.playbackRate+=(r-a.playbackRate)*0.06;
      if(Math.abs(a.playbackRate-r)<0.02||(nowFr-vinylSpinFr)>90){
        a.playbackRate=r; window._mvVinylSpin=0;
      }
      return;
    }
    // only remember a settled rate (not a mid-glide) for octave / vinyl hand-offs
    if(current&&els[current]&&!els[current].paused&&Math.abs((a.playbackRate||1)-r)<0.03){
      lastName=current; lastRate=a.playbackRate||1;
    }
    const rr=inRoom()?trim:r;                          // in a room: the shared tempo (+ follow's trim), never the hurt slow-down
    // The hurt slow-down is a tape bend: pitch goes down with the speed (Paulo, Dec 4), so no time-stretch
    // (that smeared and warbled). It glides a few times a second, not a new rate every frame.
    const glide=(el)=>{
      try{ if('preservesPitch' in el) el.preservesPitch=inRoom(); }catch(e){}
      const cur=el.playbackRate||1, d=rr-cur;
      if(Math.abs(d)<0.004) return;
      if(Math.abs(d)<0.012){ el.playbackRate=rr; return; }
      if((typeof fr==='number'?fr:0)%3===0) el.playbackRate=cur+d*0.25;
    };
    if(!a._liftRate) glide(a);   // (build 404) the elevator tempo slide owns the rate while it runs
    if(beds.size||a._placed) return;
    if(vol()<=0){ a.volume=0; a.muted=true; return; }
    a.muted=false;
    const presence=1+0.2*Math.max(0,1-f);
    if(a._mix!=null){
      for(const k in els){
        const b=els[k]; if(!b||b._mix==null) continue;
        if(!window._mvVinylSpin&&!b._liftRate&&b!==a) glide(b);
        const mb=b._baseVol==null?1:b._baseVol;
        const g=vol()*mb*(b._mixRouted?1:b._mix)*presence;
        b.volume=Math.min(1,Math.max(0,g));
        b.muted=b.volume<=0.001;
      }
      return;
    }
    a.volume=Math.min(1,Math.max(0.05,vol()*(a._baseVol||1)*presence));
  }
  // Positional music (Paulo, Oct 22: "level 1.2's music source is the D enemy…"): a track can be
  // routed through Web Audio — low-pass (rock in between), stereo pan (MIND's ears), gain
  // (distance). place(name,{gain,pan,lp}) eases it there; unplace(name) puts it back to plain.
  const routed={};
  const smoothed={};
  function route(name){
    if(routed[name]) return routed[name];
    if(!els[name]) return null;
    // (build 371) sound16 owns every music element (it pipes them through the console chain),
    // so our own createMediaElementSource always failed and placement fell back to plain
    // element volume. Use the per-track gain / pan / low-pass sound16 gives each one.
    const S=window.MV_SOUND16;
    if(S&&S.routeEl&&!S.off){ const fx=S.routeEl(els[name]); if(fx) routed[name]=fx; return fx||null; }
    if(routed[name]===null) return null;
    const a=ac(); if(!a) return null;
    try{ const src=a.createMediaElementSource(els[name]), lp=a.createBiquadFilter(), pan=a.createStereoPanner(), g=a.createGain();
      lp.type='lowpass'; lp.frequency.value=20000; lp.Q.value=0.5; src.connect(lp); lp.connect(pan); pan.connect(g); g.connect(a.destination);
      routed[name]={lp,pan,g}; }catch(e){ routed[name]=null; window._mvRouteErr=String(e); }
    return routed[name];
  }
  function onPhone(){
    try{ return document.documentElement.classList.contains('phone-play')||!!window._phonePlay; }catch(e){ return false; }
  }
  // One eased value per frame. Scheduling a new ramp 60 times a second piles
  // up on a phone and the song drops out. On a phone the track stays on the
  // audio element itself, so a Web Audio blip cannot mute it.
  function place(name,{gain=1,pan=0,lp=20000}={}){
    if(!els[name]) el(name);
    const ael=els[name];
    let s=smoothed[name];
    if(!s) s=smoothed[name]={g:gain,p:pan,lp:lp};
    s.g+=(gain-s.g)*0.06; s.p+=(pan-s.p)*0.08; s.lp+=(lp-s.lp)*0.06;
    ael._placed=true;
    const base=ael._baseVol==null?1:ael._baseVol;
    const ctx=ac();
    if(ctx&&ctx.state==='suspended'){ const pr=ctx.resume(); if(pr&&pr.catch) pr.catch(()=>{}); }
    const phone=onPhone();
    const r=phone?null:route(name);
    if(!r||!ctx){
      const g=Math.max(0.08,Math.min(1,s.g));   // (build 370) far from the source it really is quiet (was never under 55%)
      ael.volume=Math.max(0,Math.min(1,vol()*base*g));
      ael.muted=vol()<=0;
      if(ael.paused&&vol()>0&&name===current){ const pr=ael.play(); if(pr&&pr.catch) pr.catch(()=>{}); }
      return;
    }
    ael.volume=Math.min(1,base);
    ael.muted=vol()<=0;
    r.g.gain.value=Math.max(0.0001,s.g*vol());
    r.pan.pan.value=Math.max(-1,Math.min(1,s.p));
    r.lp.frequency.value=Math.max(80,s.lp);
    if(ael.paused&&vol()>0&&name===current){ const pr=ael.play(); if(pr&&pr.catch) pr.catch(()=>{}); }
  }
  function unplace(name){
    const ael=els[name]; if(!ael) return;
    ael._placed=false; delete smoothed[name];
    // back to plain, without waking it up (build 371: this used to resume a paused track)
    const r=routed[name];
    if(r){ r.g.gain.value=1; r.pan.pan.value=0; r.lp.frequency.value=20000; }
    if(name!==current&&!ael.paused) try{ ael.pause(); }catch(e){}
  }
  // The room's music clock. clock() on the host goes into the heartbeat; every other rider calls
  // follow(clk, ageMs) when it arrives (ageMs: how long ago the host read it — RTT/2 + queue time, never wall clocks).
  // The first beat after a song starts (joining, a stage change) lines it up once, under the stage's own fade-in.
  // After that only the tempo moves: drift under 40 ms nothing, else a trim of at most 4% (pitch kept) — no seek,
  // so no gap. A seek again only if it is more than 3 s off AND the spot is already buffered (a seek into audio
  // not yet loaded stalls the song: a cut). Never a pause.
  function clock(){
    const a=current&&els[current];
    return {key:current||null, t:a?+(a.currentTime||0).toFixed(3):0, rate:a?+((a.playbackRate||1)/(trim||1)).toFixed(4):1, playing:!!(a&&!a.paused)};
  }
  function fadeSeek(a,to){
    const v=a.volume, steps=4; let k=0;
    const down=()=>{ k++; try{ a.volume=Math.max(0,v*(1-k/steps)); }catch(e){} if(k<steps) setTimeout(down,15); else { try{ a.currentTime=to; }catch(e){} k=0; setTimeout(up,15); } };
    const up=()=>{ k++; try{ a.volume=Math.min(1,v*(k/steps)); }catch(e){} if(k<steps) setTimeout(up,15); };
    down();
  }
  let followN=0, lastFollow=null, aligned=null;
  const isBuffered=(a,t)=>{ try{ const b=a.buffered; for(let i=0;i<b.length;i++) if(t>=b.start(i)&&t<=b.end(i)-0.25) return true; }catch(e){} return false; };
  function follow(clk,ageMs){
    if(!clk||!clk.key||!TRACKS[clk.key]) return null;
    followN++;
    const rate=clk.rate>0?clk.rate:1, want0=clk.t+Math.max(0,+ageMs||0)/1000*rate;
    if(current!==clk.key||!els[current]){ trim=1; play(clk.key); const a=els[clk.key]; if(a){ fadeSeek(a,Math.max(0,want0)); aligned=a; } return lastFollow={act:'switch'}; }
    const a=els[current], dur=a.duration>0?a.duration:0;
    const want=dur?((want0%dur)+dur)%dur:want0;
    if(a.paused){ if(clk.playing){ try{ a.currentTime=want; }catch(e){} const pr=a.play(); if(pr&&pr.catch) pr.catch(()=>{}); } return lastFollow={act:'resume'}; }
    let d=a.currentTime-want; if(dur){ if(d>dur/2) d-=dur; else if(d<-dur/2) d+=dur; }   // across the loop seam
    const ad=Math.abs(d);
    if(aligned!==a){ aligned=a; if(ad>0.15){ trim=1; fadeSeek(a,want); return lastFollow={act:'align',d:+d.toFixed(3)}; } }   // once per song start
    if(ad>3&&isBuffered(a,want)){ trim=1; fadeSeek(a,want); return lastFollow={act:'seek',d:+d.toFixed(3)}; }
    trim=ad<0.04?1:1-Math.max(-0.04,Math.min(0.04,d*0.15));          // ahead -> a hair slower, behind -> a hair faster
    try{ if(!a._liftRate) a.playbackRate=trim; if('preservesPitch' in a) a.preservesPitch=true; }catch(e){}   // in a room the shared tempo is 1 (no hurt bend), so the trim IS the rate
    return lastFollow={act:ad<0.04?'ok':'trim',d:+d.toFixed(3),trim:+trim.toFixed(4)};
  }
  window.MV_MUSIC={clock, follow, inRoom, state:()=>({n:followN, last:lastFollow, trim})};
  function stopAll(){
    duoEnd();
    beds.clear(); bedVol=null;
    if(current&&els[current]){ lastName=current; lastRate=els[current].playbackRate||lastRate; }
    for(const k in els) try{ els[k].pause(); }catch(e){} current=null; wantPlay=null;
  }
  // Game over: the track that is playing drops one octave and stays there.
  function octaveDown(){
    if(octaved) return;
    octaved=true; window._mvOctave=true;
    let any=false;
    for(const k in els){
      const a=els[k];
      if(!a||a.paused) continue;
      lastName=k; lastRate=a.playbackRate||1;
      a.playbackRate=Math.max(0.25,lastRate*0.5);
      any=true;
    }
    if(!any){
      const name=lastName, a=name&&els[name];
      if(a){
        a.playbackRate=Math.max(0.25,(lastRate||1)*0.5);
        current=name; wantPlay=name;
        try{ const pr=a.play(); if(pr&&pr.catch) pr.catch(()=>{}); }catch(e){}
        any=true;
      }
    }
    try{
      if(typeof _gameAudioEl!=='undefined'&&_gameAudioEl&&!_gameAudioEl.paused)
        _gameAudioEl.playbackRate=Math.max(0.25,(_gameAudioEl.playbackRate||1)*0.5);
    }catch(e){}
  }
  // browsers only allow sound after a click / key: retry then
  let duoOn=false;
  // Two scores at once. amt 0 is only `under`, 1 is only `over`. Equal-power
  // so the middle of a crossfade does not dip. Neither track is paused at a
  // threshold — the quiet one just sits at zero.
  function duo(under, over, amt){
    duoOn=true;
    amt=Math.max(0,Math.min(1,amt));
    const u=Math.cos(amt*Math.PI/2), o=Math.sin(amt*Math.PI/2);
    const au=el(under), ao=el(over);
    au._mix=u; ao._mix=o;
    const v=vol(), ctx=ac(), t=ctx?ctx.currentTime:0;
    for(const pair of [[under,au],[over,ao]]){
      const name=pair[0], a=pair[1], m=a._mix||0;
      const base=a._baseVol==null?1:a._baseVol;
      const r=routed[name];
      a._mixRouted=!!(r&&r.g);
      const presence=1+0.2*Math.max(0,1-(typeof _healFrac!=='undefined'?_healFrac:1));
      if(r&&r.g&&ctx) r.g.gain.setTargetAtTime(m, t, 0.18);
      a.volume=Math.max(0, Math.min(1, v*base*presence*(r&&r.g?1:m)));
      a.muted=v<=0||(r&&r.g?m<=0.001:a.volume<=0.001);
      if(a.paused&&v>0&&m>0.02){ const pr=a.play(); if(pr&&pr.catch) pr.catch(()=>{}); }
    }
    current=amt>=0.5?over:under; wantPlay=current;
  }
  function duoEnd(){
    if(!duoOn) return;
    duoOn=false;
    for(const k in els) if(els[k]) els[k]._mix=null;
  }
  const kick=()=>{
    if(duoOn){
      if(vol()<=0) return;
      for(const k in els){ const a=els[k]; if(a&&a._mix>0.02&&a.paused){ const pr=a.play(); if(pr&&pr.catch) pr.catch(()=>{}); } }
      return;
    }
    if(wantPlay&&els[wantPlay]&&els[wantPlay].paused){
      const a=els[wantPlay];
      const pr=a.play();
      if(pr&&pr.catch) pr.catch(()=>{});
    }
  };
  window.addEventListener('keydown',kick); window.addEventListener('pointerdown',kick);

  function ac(){ try{ return typeof ga==='function'?ga():null; }catch(e){ return null; } }
  // build 222: positional output (beta_spatial.js) for this one sound, else the speakers
  let _dOut=null;
  function D(a){ return _dOut||a.destination; }
  const spatial=fn=>function(){ const a=ac(); _dOut=(a&&window.MV_SPATIAL)?MV_SPATIAL.take(a):null; if(_dOut===false) _dOut=null; try{ return fn.apply(this,arguments); } finally{ _dOut=null; } };
  const sv=()=>{ try{ return Math.max(0,Math.min(1,OPT.sfxVol!=null?OPT.sfxVol:1)); }catch(e){ return 1; } };
  let noiseBuf=null;
  function noise(a){
    if(noiseBuf) return noiseBuf;
    noiseBuf=a.createBuffer(1,a.sampleRate*1.2,a.sampleRate);
    const d=noiseBuf.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
    return noiseBuf;
  }
  // a blast: noise burst through a falling low-pass + a sub thump; bigger when chained
  function boom(amp){
    const a=ac(); if(!a||a.state!=='running') return;
    const t=a.currentTime, k=Math.min(2.2,amp||1);
    const n=a.createBufferSource(); n.buffer=noise(a);
    const lp=a.createBiquadFilter(); lp.type='lowpass'; lp.frequency.setValueAtTime(2400,t); lp.frequency.exponentialRampToValueAtTime(140,t+0.5);
    const g=a.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.32*sv()*Math.min(1.4,0.7+0.3*k),t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+0.55+0.1*k);
    n.connect(lp); lp.connect(g); g.connect(D(a)); n.start(t); n.stop(t+0.8);
    const o=a.createOscillator(), og=a.createGain(); o.type='sine'; o.frequency.setValueAtTime(110,t); o.frequency.exponentialRampToValueAtTime(38,t+0.35);
    og.gain.setValueAtTime(0.4*sv(),t); og.gain.exponentialRampToValueAtTime(0.0001,t+0.4);
    o.connect(og); og.connect(D(a)); o.start(t); o.stop(t+0.45);
  }
  // One electro-block is a small pop. A pile of them, destroyed together, is one bigger blast.
  function cageBoom(n){
    const a=ac(); if(!a||a.state!=='running') return;
    const t=a.currentTime, count=Math.max(1,n|0);
    const k=count<=1?0.22:Math.min(3.2,0.4+0.48*(count-1));
    const dur=count<=1?0.12:Math.min(0.9,0.16+0.07*count);
    const ns=a.createBufferSource(); ns.buffer=noise(a);
    const lp=a.createBiquadFilter(); lp.type='lowpass';
    lp.frequency.setValueAtTime(count<=1?2800:2200,t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(70, count<=1?900:1400-count*80), t+dur);
    const g=a.createGain();
    const peak=(count<=1?0.07:Math.min(0.5,0.1+0.045*count))*sv();
    g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002,peak), t+0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
    ns.connect(lp); lp.connect(g); g.connect(D(a)); ns.start(t); ns.stop(t+dur+0.05);
    if(count>1){
      const o=a.createOscillator(), og=a.createGain(); o.type='sine';
      o.frequency.setValueAtTime(Math.max(36,150-count*8),t);
      o.frequency.exponentialRampToValueAtTime(32,t+dur);
      og.gain.setValueAtTime(Math.min(0.5,0.05*k)*sv(),t);
      og.gain.exponentialRampToValueAtTime(0.0001,t+dur);
      o.connect(og); og.connect(D(a)); o.start(t); o.stop(t+dur+0.02);
    }
  }
  // rope creak: a short scratchy squeak whose pitch climbs with tension
  let lastCreak=0;
  function creak(level){
    const a=ac(); if(!a||a.state!=='running') return;
    const t=a.currentTime; if(t-lastCreak<0.09) return; lastCreak=t;
    const o=a.createOscillator(), g=a.createGain(), bp=a.createBiquadFilter();
    o.type='sawtooth'; const f=180+level*520; o.frequency.setValueAtTime(f,t); o.frequency.linearRampToValueAtTime(f*1.18,t+0.07);
    bp.type='bandpass'; bp.frequency.value=f*2; bp.Q.value=6;
    g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.06*sv()*(0.4+level),t+0.01); g.gain.exponentialRampToValueAtTime(0.0001,t+0.08);
    o.connect(bp); bp.connect(g); g.connect(D(a)); o.start(t); o.stop(t+0.1);
  }
  // rope twang when it latches tight or snaps
  function twang(hi){
    const a=ac(); if(!a||a.state!=='running') return;
    const t=a.currentTime, o=a.createOscillator(), g=a.createGain();
    o.type='triangle'; o.frequency.setValueAtTime(hi?520:300,t); o.frequency.exponentialRampToValueAtTime(hi?180:120,t+0.25);
    g.gain.setValueAtTime(0.16*sv(),t); g.gain.exponentialRampToValueAtTime(0.0001,t+0.3);
    o.connect(g); g.connect(D(a)); o.start(t); o.stop(t+0.32);
  }
  // wheel sizzle on a wall
  let lastSizzle=0;
  function sizzle(heat){
    const a=ac(); if(!a||a.state!=='running') return;
    const t=a.currentTime; if(t-lastSizzle<0.12) return; lastSizzle=t;
    const n=a.createBufferSource(); n.buffer=noise(a);
    const hp=a.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=3500+heat*3000;
    const g=a.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.035*sv()*(0.3+heat),t+0.02); g.gain.exponentialRampToValueAtTime(0.0001,t+0.12);
    n.connect(hp); hp.connect(g); g.connect(D(a)); n.start(t,Math.random()*0.5); n.stop(t+0.14);
  }
  // stage-clear celebration (Paulo, Oct 22: "that little stage clear song is terrible, let's
  // have something way cooler"): a half-bar riser into a 2-bar house drop at 126 BPM —
  // four-on-the-floor kick, claps, off-beat hats, a ducking sub bassline, supersaw stabs on
  // Cm9 → Abmaj7 → Bb → G7, a portamento lead hook — then it resolves to a big C major
  // (the minor turns major: you made it) with a rising arp and a long tail.
  function fanfare(){
    const a=ac(); if(!a) return 0;
    if(a.state!=='running'&&!(typeof OfflineAudioContext!=='undefined'&&a instanceof OfflineAudioContext)) try{ const pr=a.resume(); if(pr&&pr.catch) pr.catch(()=>{}); }catch(e){}
    const v=sv(), out=a.createGain(); out.gain.value=0.48*v;
    const comp=a.createDynamicsCompressor(); comp.threshold.value=-14; comp.ratio.value=4; comp.attack.value=0.003; comp.release.value=0.12;
    out.connect(comp); comp.connect(D(a));
    // a little hall for the stabs and the lead
    const rev=a.createConvolver(); { const len=Math.round(a.sampleRate*1.6), ir=a.createBuffer(2,len,a.sampleRate); for(let c=0;c<2;c++){ const d=ir.getChannelData(c); for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3.2); } rev.buffer=ir; }
    const revG=a.createGain(); revG.gain.value=0.22; rev.connect(revG); revG.connect(out);
    const bpm=126, q=60/bpm, t0=a.currentTime+0.06, RIS=2*q, G0=t0+RIS;      // the drop lands after half a bar
    const N=n=>440*Math.pow(2,(n-69)/12);
    const nb=(()=>{ const b=a.createBuffer(1,a.sampleRate,a.sampleRate), d=b.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1; return b; })();
    const env=(g,s,peak,att,dec,sus,end,rel)=>{ g.gain.setValueAtTime(0.0001,s); g.gain.exponentialRampToValueAtTime(peak,s+att); g.gain.exponentialRampToValueAtTime(Math.max(0.0001,peak*sus),s+att+dec); g.gain.setValueAtTime(Math.max(0.0001,peak*sus),end); g.gain.exponentialRampToValueAtTime(0.0001,end+rel); };
    const noiseHit=(s,dur,type,f,qv,peak,dest)=>{ const n=a.createBufferSource(); n.buffer=nb; const fl=a.createBiquadFilter(); fl.type=type; fl.frequency.value=f; fl.Q.value=qv; const g=a.createGain(); g.gain.setValueAtTime(peak,s); g.gain.exponentialRampToValueAtTime(0.0001,s+dur); n.connect(fl); fl.connect(g); g.connect(dest||out); n.start(s,Math.random()*0.5); n.stop(s+dur+0.02); };
    // ── the riser: noise opening up, a saw climbing, a snare roll speeding up
    { const n=a.createBufferSource(); n.buffer=nb; n.loop=true; const hp=a.createBiquadFilter(); hp.type='bandpass'; hp.Q.value=1.2; hp.frequency.setValueAtTime(400,t0); hp.frequency.exponentialRampToValueAtTime(7000,G0);
      const g=a.createGain(); g.gain.setValueAtTime(0.0001,t0); g.gain.exponentialRampToValueAtTime(0.16,G0-0.02); g.gain.exponentialRampToValueAtTime(0.0001,G0+0.05); n.connect(hp); hp.connect(g); g.connect(out); n.start(t0); n.stop(G0+0.1);
      const o=a.createOscillator(); o.type='sawtooth'; o.frequency.setValueAtTime(N(48),t0); o.frequency.exponentialRampToValueAtTime(N(72),G0); const lp=a.createBiquadFilter(); lp.type='lowpass'; lp.frequency.setValueAtTime(500,t0); lp.frequency.exponentialRampToValueAtTime(5000,G0);
      const og=a.createGain(); og.gain.setValueAtTime(0.0001,t0); og.gain.exponentialRampToValueAtTime(0.05,G0-0.02); og.gain.exponentialRampToValueAtTime(0.0001,G0+0.03); o.connect(lp); lp.connect(og); og.connect(out); o.start(t0); o.stop(G0+0.05);
      let tt=t0, step=q/2; while(tt<G0-0.01){ noiseHit(tt,0.07,'bandpass',1800,0.9,0.05+0.12*((tt-t0)/RIS)); tt+=step; step=Math.max(q/8,step*0.8); } }
    // ── drums (2 bars)
    const kick=s=>{ const o=a.createOscillator(), g=a.createGain(); o.type='sine'; o.frequency.setValueAtTime(150,s); o.frequency.exponentialRampToValueAtTime(46,s+0.12); g.gain.setValueAtTime(0.0001,s); g.gain.exponentialRampToValueAtTime(0.85,s+0.004); g.gain.exponentialRampToValueAtTime(0.0001,s+0.42); o.connect(g); g.connect(out); o.start(s); o.stop(s+0.45);
      noiseHit(s,0.02,'highpass',2500,0.7,0.12); };
    const clap=s=>{ for(const d of [0,0.011,0.022]) noiseHit(s+d,0.09+(d?0:0.06),'bandpass',1300,1.6,0.32); noiseHit(s,0.25,'bandpass',1300,1.2,0.05,rev); };
    for(let b=0;b<8;b++){ const s=G0+b*q; kick(s); noiseHit(s+q/2,0.09,'highpass',8000,0.8,0.13); if(b%2===1) clap(s); noiseHit(s+q*0.75,0.03,'highpass',10000,0.8,0.05); }
    // ── sub bass with a kick duck (the pump)
    const bassNotes=[[36,0,0.75],[36,1,0.5],[48,1.5,0.5],[44,2,0.75],[44,3,0.5],[56,3.5,0.5],[46,4,0.75],[46,5,0.5],[58,5.5,0.5],[43,6,0.75],[43,7,0.5],[47,7.5,0.5]];
    for(const [n,b,d] of bassNotes){ const s=G0+b*q, e=s+d*q, o=a.createOscillator(), o2=a.createOscillator(), lp=a.createBiquadFilter(), g=a.createGain();
      o.type='sine'; o.frequency.value=N(n); o2.type='sawtooth'; o2.frequency.value=N(n); lp.type='lowpass'; lp.frequency.setValueAtTime(900,s); lp.frequency.exponentialRampToValueAtTime(220,e); lp.Q.value=3;
      const g2=a.createGain(); g2.gain.value=0.35; o2.connect(g2); g2.connect(lp); o.connect(lp); lp.connect(g); g.connect(out);
      env(g,s+0.03,0.42,0.02,0.1,0.75,e-0.02,0.06); for(const o3 of [o,o2]){ o3.start(s); o3.stop(e+0.1); } }
    // ── supersaw chord stabs (off-beat house stabs), with a filter snap and the hall
    const stab=(notes,s,len,peak)=>{ const f=a.createBiquadFilter(); f.type='lowpass'; f.Q.value=4; f.frequency.setValueAtTime(5200,s); f.frequency.exponentialRampToValueAtTime(900,s+len);
      const g=a.createGain(); env(g,s,peak,0.006,len*0.6,0.4,s+len,0.12); f.connect(g); g.connect(out); g.connect(rev);
      for(const n of notes) for(const dt of [-14,-5,5,14]){ const o=a.createOscillator(); o.type='sawtooth'; o.frequency.value=N(n); o.detune.value=dt; o.connect(f); o.start(s); o.stop(s+len+0.15); } };
    const CH=[[60,63,67,70,74],[56,60,63,67,72],[58,62,65,70,74],[55,59,62,65,71]];          // Cm9 · Abmaj7 · Bb(add9) · G7
    for(let c=0;c<4;c++) for(const off of [0.5,1.25,1.5]) stab(CH[c],G0+(c*2+off)*q,q*0.32,0.05);
    // ── the lead hook: square + pulse, portamento between notes
    const hook=[[67,0,0.5],[70,0.5,0.5],[72,1,1],[75,2,0.5],[74,2.5,0.5],[72,3,0.5],[70,3.5,0.5],[72,4,0.5],[74,4.5,0.5],[75,5,0.5],[77,5.5,0.5],[79,6,1.5],[83,7.5,0.5]];
    { const o=a.createOscillator(), o2=a.createOscillator(), f=a.createBiquadFilter(), g=a.createGain();
      o.type='square'; o2.type='sawtooth'; o2.detune.value=8; f.type='lowpass'; f.frequency.value=3200; f.Q.value=1.5;
      const vib=a.createOscillator(), vg=a.createGain(); vib.frequency.value=5.8; vg.gain.value=9; vib.connect(vg); vg.connect(o.detune); vg.connect(o2.detune);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(out); g.connect(rev); g.gain.setValueAtTime(0.0001,G0);
      for(const [n,b,d] of hook){ const s=G0+b*q, e=s+d*q; o.frequency.setTargetAtTime(N(n),s,0.012); o2.frequency.setTargetAtTime(N(n),s,0.012); g.gain.setTargetAtTime(0.075,s,0.005); g.gain.setTargetAtTime(0.03,e-0.04,0.02); }
      o.frequency.setValueAtTime(N(67),G0); o2.frequency.setValueAtTime(N(67),G0);
      const END=G0+8*q; g.gain.setTargetAtTime(0.0001,END,0.03);
      for(const x of [o,o2,vib]){ x.start(G0); x.stop(END+0.3); } }
    // ── the resolve: a big C major (it turns major — cleared!), crash, a rising arp, a long tail
    const R0=G0+8*q;
    kick(R0); stab([48,60,64,67,72,76,79],R0,q*3,0.07); noiseHit(R0,1.6,'highpass',5000,0.6,0.16); noiseHit(R0,1.8,'highpass',3000,0.5,0.06,rev);
    { const o=a.createOscillator(), g=a.createGain(); o.type='sine'; o.frequency.value=N(36); env(g,R0,0.4,0.01,0.4,0.6,R0+1.4,0.5); o.connect(g); g.connect(out); o.start(R0); o.stop(R0+2); }
    [72,76,79,84,88,91,96].forEach((n,i)=>{ const s=R0+0.08+i*q/4, o=a.createOscillator(), g=a.createGain(); o.type='triangle'; o.frequency.value=N(n); env(g,s,0.07,0.004,0.12,0.3,s+0.12,0.5); o.connect(g); g.connect(out); g.connect(rev); o.start(s); o.stop(s+0.8); });
    return (R0-a.currentTime+2.2)*1000;
  }

  // T429 (Paulo, Nov 11): "When we get shut down there should be a little sad tune ... the same kind
  // of tune that plays when we clear a level, but instead of being happy it's sad." The stage-clear
  // song's own voices (detuned saw chords in a hall, the square + saw lead with vibrato, a sine sub)
  // at about two thirds of its pace, falling instead of rising: Cm -> Ab -> Fm -> G, the lead sighing down and
  // bending flat, ending on a hollow C minor that fades. About 4 s, no drums.
  function sadTune(){
    const a=ac(); if(!a) return 0;
    if(a.state!=='running') try{ const pr=a.resume(); if(pr&&pr.catch) pr.catch(()=>{}); }catch(e){}
    const v=sv(), out=a.createGain(); out.gain.value=0.42*v;
    const comp=a.createDynamicsCompressor(); comp.threshold.value=-16; comp.ratio.value=3; out.connect(comp); comp.connect(D(a));
    const rev=a.createConvolver(); { const len=Math.round(a.sampleRate*2.2), ir=a.createBuffer(2,len,a.sampleRate); for(let c=0;c<2;c++){ const d=ir.getChannelData(c); for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.6); } rev.buffer=ir; }
    const revG=a.createGain(); revG.gain.value=0.34; rev.connect(revG); revG.connect(out);
    const q=60/96, t0=a.currentTime+0.05, N=n=>440*Math.pow(2,(n-69)/12);
    const env=(g,s,peak,att,end,rel)=>{ g.gain.setValueAtTime(0.0001,s); g.gain.exponentialRampToValueAtTime(peak,s+att); g.gain.setValueAtTime(peak,Math.max(s+att,end)); g.gain.exponentialRampToValueAtTime(0.0001,end+rel); };
    const pad=(notes,s,len,peak)=>{ const f=a.createBiquadFilter(); f.type='lowpass'; f.Q.value=1.2; f.frequency.setValueAtTime(2400,s); f.frequency.exponentialRampToValueAtTime(700,s+len);
      const g=a.createGain(); env(g,s,peak,0.04,s+len*0.8,0.5); f.connect(g); g.connect(out); g.connect(rev);
      for(const n of notes) for(const dt of [-9,9]){ const o=a.createOscillator(); o.type='sawtooth'; o.frequency.value=N(n); o.detune.value=dt; o.connect(f); o.start(s); o.stop(s+len+0.6); } };
    const CH=[[48,60,63,67],[44,56,60,63],[41,53,56,60],[43,55,59,62]];          // Cm · Ab · Fm · G
    CH.forEach((c,i)=>pad(c,t0+i*q,q*0.98,0.035));
    const E0=t0+4*q;
    pad([36,48,55,60,63],E0,q*2.2,0.04);                                          // the hollow C minor it ends on
    { const o=a.createOscillator(), g=a.createGain(); o.type='sine'; o.frequency.value=N(36); env(g,E0,0.3,0.03,E0+q*1.6,0.8); o.connect(g); g.connect(out); o.start(E0); o.stop(E0+q*2.6+0.9); }
    // the lead: a falling sigh, the last note bending down a semitone (the power running out)
    const lead=[[75,0,0.5],[74,0.5,0.5],[72,1,1],[68,2,0.5],[67,2.5,0.5],[65,3,0.5],[63,3.5,0.5],[60,4,2]];
    { const o=a.createOscillator(), o2=a.createOscillator(), f=a.createBiquadFilter(), g=a.createGain();
      o.type='square'; o2.type='sawtooth'; o2.detune.value=-7; f.type='lowpass'; f.frequency.value=1900; f.Q.value=1;
      const vib=a.createOscillator(), vg=a.createGain(); vib.frequency.value=4.6; vg.gain.value=12; vib.connect(vg); vg.connect(o.detune); vg.connect(o2.detune);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(out); g.connect(rev); g.gain.setValueAtTime(0.0001,t0);
      o.frequency.setValueAtTime(N(75),t0); o2.frequency.setValueAtTime(N(75),t0);
      for(const [n,b,d] of lead){ const s=t0+b*q, e=s+d*q; o.frequency.setTargetAtTime(N(n),s,0.03); o2.frequency.setTargetAtTime(N(n),s,0.03); g.gain.setTargetAtTime(0.06,s,0.01); g.gain.setTargetAtTime(0.025,e-0.06,0.03); }
      const END=t0+6*q;
      o.frequency.setTargetAtTime(N(59),END-q*0.9,0.25); o2.frequency.setTargetAtTime(N(59),END-q*0.9,0.25);   // bends flat as it fades
      g.gain.setTargetAtTime(0.0001,END-q*0.6,0.18);
      for(const x of [o,o2,vib]){ x.start(t0); x.stop(END+0.4); } }
    return (t0+6*q-a.currentTime+0.6)*1000;
  }
  let sadWas=false;
  function sadWatch(){
    const shut=typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0&&typeof _gameState!=='undefined'&&_gameState==='game';
    if(shut&&!sadWas) try{ (window.MV_BETA_AUDIO&&MV_BETA_AUDIO.sadTune||sadTune)(); }catch(e){}
    sadWas=shut;
  }
  setInterval(sadWatch,50);                 // its own clock: the stage's per-frame rules pause while he is down

  // a splash: filtered noise whoosh + a little bloop, bigger for heavier things
  let lastSplash=0;
  function splash(k){
    const a=ac(); if(!a||a.state!=='running') return;
    const t=a.currentTime; if(t-lastSplash<0.06) return; lastSplash=t;
    const n=a.createBufferSource(); n.buffer=noise(a);
    const bp=a.createBiquadFilter(); bp.type='bandpass'; bp.frequency.setValueAtTime(1400,t); bp.frequency.exponentialRampToValueAtTime(500,t+0.25); bp.Q.value=1.2;
    const g=a.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.16*sv()*(0.3+k),t+0.02); g.gain.exponentialRampToValueAtTime(0.0001,t+0.3);
    n.connect(bp); bp.connect(g); g.connect(D(a)); n.start(t,Math.random()*0.5); n.stop(t+0.32);
    const o=a.createOscillator(), og=a.createGain(); o.type='sine'; o.frequency.setValueAtTime(380+Math.random()*120,t+0.03); o.frequency.exponentialRampToValueAtTime(900,t+0.12);
    og.gain.setValueAtTime(0.0001,t); og.gain.exponentialRampToValueAtTime(0.06*sv()*(0.3+k),t+0.05); og.gain.exponentialRampToValueAtTime(0.0001,t+0.16);
    o.connect(og); og.connect(D(a)); o.start(t+0.03); o.stop(t+0.18);
    // build 227: the spray — a bright "ffff" of droplets that hangs a moment after the hit
    const sp=a.createBufferSource(); sp.buffer=noise(a); const hp=a.createBiquadFilter(); hp.type='highpass'; hp.frequency.setValueAtTime(2600,t); hp.frequency.linearRampToValueAtTime(4200,t+0.45);
    const sg=a.createGain(); sg.gain.setValueAtTime(0.0001,t); sg.gain.exponentialRampToValueAtTime(0.09*sv()*(0.35+k),t+0.03); sg.gain.exponentialRampToValueAtTime(0.0001,t+0.35+0.3*k);
    sp.connect(hp); hp.connect(sg); sg.connect(D(a)); sp.start(t,Math.random()*0.5); sp.stop(t+0.7+0.3*k);
  }
  // the magnet locking onto the floor: a heavy metal CLANK, then a low hum
  // (two detuned square waves through a low-pass, wobbling) while it holds
  function magClank(){
    const a=ac(); if(!a||a.state!=='running') return;
    const t=a.currentTime;
    for(const [f,d,v] of [[180,0.18,0.18],[620,0.09,0.08],[1450,0.05,0.05]]){
      const o=a.createOscillator(), g=a.createGain(); o.type='square'; o.frequency.setValueAtTime(f,t); o.frequency.exponentialRampToValueAtTime(f*0.6,t+d);
      g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(v*sv(),t+0.005); g.gain.exponentialRampToValueAtTime(0.0001,t+d);
      o.connect(g); g.connect(D(a)); o.start(t); o.stop(t+d+0.02);
    }
    const n=a.createBufferSource(); n.buffer=noise(a); const hp=a.createBiquadFilter(); hp.type='bandpass'; hp.frequency.value=2400; hp.Q.value=3;
    const g=a.createGain(); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.1*sv(),t+0.004); g.gain.exponentialRampToValueAtTime(0.0001,t+0.08);
    n.connect(hp); hp.connect(g); g.connect(D(a)); n.start(t); n.stop(t+0.1);
  }
  let hum=null;
  function magHum(on){
    const a=ac(); if(!a) return;
    if(on&&!hum&&a.state==='running'){
      const g=a.createGain(), f=a.createBiquadFilter(); f.type='lowpass'; f.frequency.value=420; f.Q.value=4;
      const o1=a.createOscillator(), o2=a.createOscillator(), lfo=a.createOscillator(), lg=a.createGain();
      o1.type='square'; o2.type='square'; o1.frequency.value=55; o2.frequency.value=55.7; lfo.frequency.value=7; lg.gain.value=120;
      lfo.connect(lg); lg.connect(f.frequency);
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(D(a));
      const t=a.currentTime; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.05*sv(),t+0.08);
      o1.start(); o2.start(); lfo.start(); hum={g,os:[o1,o2,lfo]};
    }else if(!on&&hum){
      const t=a.currentTime, h=hum; hum=null;
      h.g.gain.cancelScheduledValues(t); h.g.gain.setValueAtTime(h.g.gain.value||0.03,t); h.g.gain.exponentialRampToValueAtTime(0.0001,t+0.12);
      h.os.forEach(o=>{ try{ o.stop(t+0.15); }catch(e){} });
    }
  }
  let eng=null;
  function engine(on, rev){
    const a=ac(); if(!a) return;
    const ev=Math.max(0,Math.min(1,(typeof OPT!=='undefined'&&OPT.engineVol!=null)?OPT.engineVol:0.8));
    if(on&&a.state==='running'){
      if(!eng){
        const g=a.createGain(), o=a.createOscillator(), o2=a.createOscillator(), lp=a.createBiquadFilter();
        o.type='sawtooth'; o2.type='square'; lp.type='lowpass'; lp.frequency.value=220;
        o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(D(a));
        g.gain.value=0.0001; o.start(); o2.start(); eng={g,o,o2,lp};
      }
      const t=a.currentTime, r=Math.max(0,Math.min(1,rev||0));
      eng.o.frequency.setTargetAtTime(46+r*110,t,0.05);
      eng.o2.frequency.setTargetAtTime(50+r*160,t,0.05);
      eng.lp.frequency.setTargetAtTime(160+r*1100,t,0.08);
      eng.g.gain.setTargetAtTime((0.028+0.08*r)*ev*sv(),t,0.05);
    }else if(eng){
      const t=a.currentTime, h=eng; eng=null;
      try{ h.g.gain.setTargetAtTime(0.0001,t,0.06); h.o.stop(t+0.22); h.o2.stop(t+0.22); }catch(e){}
    }
  }
  // T446 (Paulo, Nov 11): "when we clear a level, the sfx of the engine stays locked ... We want only
  // the clear course song on that part." The idle hum is switched by the stage's per-frame rules,
  // which stop on the results screen (and on pause, a popup, the ending): it was left running.
  setInterval(()=>{ try{
    if(!eng) return;
    const B=window.MV_BETA;
    const live=typeof _gameState!=='undefined'&&_gameState==='game'&&!(typeof _paused!=='undefined'&&_paused)&&!(B&&(B.results||B.ending||B.popup||B.trans||B.loading||B.saveDlg));
    if(!live) engine(false,0);
  }catch(e){} },100);
  function applyVol(){
    const v=vol();
    for(const k in els){
      const a=els[k]; if(!a) continue;
      a.muted=v<=0;
      const m=a._mix!=null?a._mix:1;
      a.volume=v<=0?0:v*(a._baseVol==null?1:a._baseVol)*m;
    }
    for(const k in routed){
      const r=routed[k]; if(!r||!r.g) continue;
      if(v<=0){ if(r._hold==null) r._hold=r.g.gain.value||1; r.g.gain.value=0; }
      else if(r._hold!=null){ r.g.gain.value=r._hold; r._hold=null; }
    }
  }
  function recure(){
    // The song that is playing swaps to this filter's soundtrack. Title and
    // story stay with audio.js when no stage track is running.
    if(!current||!els[current]) return false;
    const next=pathOf(current);
    if(els[current]._path!==next) play(current,{restart:true});
    return true;
  }
  // Outside the car, a long ride still leans the score toward Gore or Ink & Vinyl.
  // Inside the car the stage is almost silent and the HQ bed plays instead.
  let liftBed=null, liftKind='';
  let cab=null;
  const CAB_PROG=[[53,[57,60,64,67]],[50,[57,60,64,65]],[58,[57,62,65,69]],[55,[57,60,62,65]]];
  function cabNote(a,bus,m,t,len,vel){
    const f=440*Math.pow(2,(m-69)/12);
    const o=a.createOscillator(), g=a.createGain();
    o.type='sine'; o.frequency.value=f;
    o.connect(g); g.connect(bus);
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(0.07*vel,t+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,t+len);
    o.start(t); o.stop(t+len+0.02);
  }
  function cabBass(a,bus,m,t,len){
    const o=a.createOscillator(), g=a.createGain();
    o.type='triangle'; o.frequency.value=440*Math.pow(2,(m-12)/12);
    o.connect(g); g.connect(bus);
    g.gain.setValueAtTime(0.0001,t);
    g.gain.linearRampToValueAtTime(0.12,t+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,t+len);
    o.start(t); o.stop(t+len+0.02);
  }
  function schedCab(){
    if(!cab||!cab.on) return;
    const a=cab.a;
    if(cab.next<a.currentTime) cab.next=a.currentTime+0.05;
    const spb=60/96/2;
    while(cab.next<a.currentTime+0.35){
      const t=cab.next, s=cab.step%16, ch=CAB_PROG[cab.bar%CAB_PROG.length];
      if(s===0||s===10) cabNote(a,cab.bus,36,t,0.12,0.8);
      if(s===0) cabBass(a,cab.bus,ch[0],t,spb*4);
      if(s===0||s===8) ch[1].forEach((n,i)=>cabNote(a,cab.bus,n,t+i*0.012,spb*3,s===0?0.9:0.55));
      cab.next+=spb; cab.step++; if(cab.step%16===0) cab.bar++;
    }
  }
  function cabin(on){
    const a=typeof ga==='function'?ga():null; if(!a) return;
    if(!cab){
      const bus=a.createGain(); bus.gain.value=0; bus.connect(a.destination);
      cab={a,bus,on:false,timer:null,next:0,step:0,bar:0};
    }
    const v=vol();
    if(on){
      cab.on=true;
      cab.bus.gain.setTargetAtTime(0.2*v, a.currentTime, 0.45);
      if(!cab.timer){ cab.next=a.currentTime+0.08; cab.timer=setInterval(schedCab, 70); }
    }else if(cab.on||cab.timer){
      cab.on=false;
      cab.bus.gain.setTargetAtTime(0, a.currentTime, 0.35);
      if(cab.timer){ clearInterval(cab.timer); cab.timer=null; }
    }
  }
  // Paulo, Nov 12: phasing from one filter to another on the elevator ride, "the original theme song [should]
  // fade down in volume and fit its tempo to adapt to the new one that's being smoothly introduced." Tempos
  // (BPM, measured from the files with an onset autocorrelation) let the two songs meet at one tempo: the
  // old one slides toward the new one's beat as it fades, the new one comes in at the old beat and settles
  // to its own as it takes over. Ratios are folded by octaves (x2 / /2) to stay near 1; pitch is kept.
  const BPM={'canopy-quest-gold':99.2,'crystal-cavern-drift-gold':100.2,'pixel-quasar-gold-boss':129.2,'chaos-theory':130.8,'chaos-theory-2':94,
    'kiyoki-senritsu-1go':143.5,'kiyoki-senritsu-stori':91.5,'snes-awdjoo':105.5,'snes-awdjoo-2':107.8,'genesis-awdjoo':145.5,'crystal-memory-gate':92.2,'lost-save-shrine-diam':136};
  // Paulo: the dance must get more/less intense with the song's energy — GORE metal
  // and boss themes hit hard, calm tracks barely sway. Keyed by the SAME track name
  // as BPM, so there is still just one soundtrack and one tempo/energy source.
  const ENERGY={'canopy-quest-gold':0.45,'crystal-cavern-drift-gold':0.40,'pixel-quasar-gold-boss':0.95,
    'chaos-theory':1.0,'chaos-theory-2':0.92,'kiyoki-senritsu-1go':0.70,'kiyoki-senritsu-stori':0.32,
    'snes-awdjoo':0.60,'snes-awdjoo-2':0.65,'genesis-awdjoo':0.85,'crystal-memory-gate':0.28,'lost-save-shrine-diam':0.30,
    'the-knowl-tree':0.30};
  function bpmOf(path){ const m=/([^/]+)\.mp3/.exec(path||''); return m&&BPM[m[1]]||null; }
  function energyOf(path){ const m=/([^/]+)\.mp3/.exec(path||''); return m&&ENERGY[m[1]]!=null?ENERGY[m[1]]:0.5; }
  function tempoRatio(from,to){ const a=bpmOf(from), b=bpmOf(to); if(!a||!b) return 1; let r=b/a; while(r>1.41) r/=2; while(r<0.71) r*=2; return r; }
  function setRate(el,r){ if(!el) return; try{ if('preservesPitch' in el) el.preservesPitch=true; const v=Math.max(0.5,Math.min(2,r)); if(Math.abs((el.playbackRate||1)-v)>0.002) el.playbackRate=v; }catch(e){} }
  function liftTempo(stage,t){
    if(!stage||!liftBed) return;
    const r=tempoRatio(stage._path||stage.src,liftBed.src), e=t*t*(3-2*t);   // smoothstep
    if(!window._mvVinyl&&!octaved&&!window._mvOctave){ setRate(stage,1+(r-1)*e); stage._liftRate=true; }
    setRate(liftBed,(1/r)+(1-1/r)*e);
    if(window.MV_BETA) MV_BETA.liftTempo={r:+r.toFixed(3), old:+(stage.playbackRate||1).toFixed(3), now:+(liftBed.playbackRate||1).toFixed(3)};
  }
  function liftTempoOff(stage){ if(stage&&stage._liftRate){ stage._liftRate=false; if(!window._mvVinyl&&!octaved&&!window._mvOctave) setRate(stage,1); } }
  function liftMix(){
    const L=window.MV_LIFT, pull=L?(L.musicT||0)*(L.musicDir||1):0, inside=!!(L&&L.inside);   // build 404: the song changes only at floor 33 (musicT), not floor by floor
    const v=vol();
    const stage=current&&els[current];
    const base=stage?(stage._baseVol==null?1:stage._baseVol):1;
    if(inside){
      if(stage){
        stage._liftDuck=true;
        stage.volume=v*base*0.04*(stage._mix!=null?stage._mix:1);
        stage.muted=v<=0;
      }
      if(liftBed){ liftBed.volume=0; liftBed.muted=true; }
      cabin(true);
      return;
    }
    cabin(false);
    const t=Math.max(0,Math.min(1,Math.abs(pull)));
    if(t<0.02||!stage){
      liftTempoOff(stage);
      if(liftBed){ liftBed.volume=0; liftBed.muted=true; }
      if(stage&&stage._liftDuck){ const m=stage._mix!=null?stage._mix:1; stage.volume=v*base*m; stage.muted=v<=0; stage._liftDuck=false; }
      return;
    }
    stage._liftDuck=true;
    stage.volume=v*base*(1-t)*(stage._mix!=null?stage._mix:1);
    stage.muted=v<=0;
    const down=pull<0;
    const path=down?GORE_TRACK:INK_1GO;
    if(stage._path===path){
      liftTempoOff(stage);
      stage.volume=v*base;
      stage.muted=v<=0;
      if(liftBed){ liftBed.volume=0; liftBed.muted=true; }
      return;
    }
    if(!liftBed){ liftBed=new Audio(); liftBed.loop=true; liftBed.preload='auto'; }
    if(liftKind!==(down?'gore':'ink')){
      liftKind=down?'gore':'ink';
      liftBed.src=encodeURI(path);
      try{ liftBed.load(); }catch(e){}
    }
    if(liftBed.paused&&v>0){
      const pr=liftBed.play(); if(pr&&pr.catch) pr.catch(()=>{});
    }
    liftBed.volume=v*t;
    liftBed.muted=v<=0;
    liftTempo(stage,t);
  }
  // Paulo, Nov 13: "make sure that two soundtracks don't play at the same time (besides the elevator up/down
  // effect, which should be syncing both tracks together seamlessly)". A guard, four times a second: in a
  // stage only the current track (plus the 1.2 two-track blend and the elevator's phase bed) may sound; the
  // title / story songs (audio.js) and any other stage track left going are paused. Off a stage, the
  // stage tracks are silenced.
  let guardN=0;
  function musicGuard(){
    try{
      const Bq=window.MV_BETA, gs=typeof _gameState!=='undefined'?_gameState:'';
      const inStage=!!(Bq&&Bq.on&&(gs==='game'||gs==='paused'||gs==='options'));
      const live=a=>!!a&&!a.paused&&!a.muted&&a.volume>0.02;
      const legacy=[]; try{ for(const v of [typeof _gameAudioEl!=='undefined'?_gameAudioEl:null, typeof _storyAudioEl!=='undefined'?_storyAudioEl:null, typeof _openingAudioEl!=='undefined'?_openingAudioEl:null]) if(v) legacy.push(v); if(typeof _mp3Pool!=='undefined'&&_mp3Pool) for(const k in _mp3Pool) if(_mp3Pool[k]&&legacy.indexOf(_mp3Pool[k])<0) legacy.push(_mp3Pool[k]); }catch(e){}
      if(inStage){
        const keep=current&&els[current];
        if(keep&&keep.paused&&vol()>0&&!keep.muted){
          try{ const pr=keep.play(); if(pr&&pr.catch) pr.catch(()=>{}); }catch(e){}
        }
        for(const k in els){ const a=els[k]; if(!a||a===keep||(duoOn&&a._mix!=null)) continue; if(live(a)){ try{ a.pause(); }catch(e){} guardN++; } }
        if(keep) for(const a of legacy) if(a!==keep&&live(a)){ try{ a.pause(); }catch(e){} guardN++; }
        const L=window.MV_LIFT; if(liftBed&&live(liftBed)&&!(L&&Math.abs(L.pull||0)>=0.02&&!L.inside)){ liftBed.volume=0; liftBed.muted=true; guardN++; }
      }else{
        // T522: off a stage, no beta/results track may sound. The old code only
        // paused us when it happened to detect a live legacy element, so the
        // stage-complete song could keep playing under the title. Silence
        // ourselves unconditionally; this is a backstop, not the only gate.
        for(const k in els) if(live(els[k])){ try{ els[k].pause(); }catch(e){} guardN++; }
        if(liftBed&&live(liftBed)){ liftBed.volume=0; liftBed.muted=true; }
      }
    }catch(e){}
  }
  setInterval(musicGuard,250);
  // T525: a READ-ONLY analyser tap on the title track's existing Web Audio source.
  // It does not reconnect the audible path and never starts a second track.
  let _titleAn=null;
  function titleEnergy(){
    try{
      const ac=_bgmAC; if(!ac||!_titleSrc) return 0;
      if(!_titleAn){ _titleAn=ac.createAnalyser(); _titleAn.fftSize=128; _titleSrc.connect(_titleAn); }
      const b=new Uint8Array(_titleAn.frequencyBinCount); _titleAn.getByteFrequencyData(b);
      let s=0; for(let i=0;i<16;i++) s+=b[i];
      return Math.min(1,s/(16*255));
    }catch(e){ return 0; }
  }
  // ── dance clock ──────────────────────────────────────────────────────────
  // Paulo: "really make sure the dance animations are synced to the BPM of the
  // track that is playing." This is the ONE clock every dancer reads (player in
  // render.js, foes in beta_enemies.js / beta_foes.js). Phase is derived from the
  // live track's playback position, not a free-running game frame counter, so it
  // is locked to the song and re-locks by itself on a track change / crossfade.
  // The BPM comes from the SAME table the crossfades use (no duplicated table).
  //
  // A track's beats are fixed in *source* time: after `currentTime` seconds of
  // media have sounded, exactly `currentTime * baseBpm / 60` beats have passed,
  // whatever the playbackRate — playbackRate only changes how fast currentTime
  // advances in wall-clock time. Multiplying by playbackRate again here would
  // double-count and make the dance drift during elevator / vinyl tempo slides
  // (the opposite of staying locked). We DO report the effective tempo as
  // bpm = baseBpm * playbackRate: that is the rate the dancers follow in real time.
  // One reused result object: the render/FX hot path calls this every frame and
  // must not allocate. Consumers read the fields immediately (never retain it).
  // Energy eases toward the new track's value over ~0.5 s so a crossfade never
  // makes the dance snap. Time-based (not call-count based): render reads this
  // clock several times per frame (player, foes, world FX).
  let _energyCur=0.5, _energyAt=0, _energyName=null;
  const _clockOut={phase:0,beats:0,bpm:112,base:0,rate:1,t:0,name:null,locked:true,energy:0.5};
  function danceClock(){
    const name=current, a=name&&els[name];
    if(!a||a.paused||!isFinite(a.currentTime)||a.currentTime<0) return null;
    const path=a._path||a.src||'';
    const base=bpmOf(path);
    if(!base) return null;                         // track has no BPM (e.g. the knowl tree) -> no lock
    const rate=(isFinite(a.playbackRate)&&a.playbackRate>0)?a.playbackRate:1;
    const beats=a.currentTime*base/60;
    const now=Date.now();
    const target=energyOf(path);
    if(name!==_energyName){ _energyName=name; _energyAt=now; }
    const dt=Math.max(0,Math.min(250,now-_energyAt));
    _energyCur+=(target-_energyCur)*(1-Math.exp(-dt/180));
    _energyAt=now;
    _clockOut.phase=beats*Math.PI*2; _clockOut.beats=beats; _clockOut.bpm=base*rate;
    _clockOut.base=base; _clockOut.rate=rate; _clockOut.t=a.currentTime; _clockOut.name=name;
    _clockOut.energy=_energyCur;                   // ADDITIONAL field: old phase/bpm fields untouched
    return _clockOut;
  }
  function beat(){ const c=danceClock(); return c?c.phase:null; }
  window.MV_BETA_AUDIO={play, titleEnergy, musicGuard, guarded:()=>guardN, place, unplace, stopAll, ensure, hurtTick, talk, bed, pathOf, recure, liftMix, duo, duoEnd, octaveDown, vinylBrake, vinylSpinUp, vinylHalt, vinylClear, vinylToOctave, applyVol, boom:spatial(boom), cageBoom, creak:spatial(creak), twang:spatial(twang), sizzle:spatial(sizzle), fanfare, sadTune, splash:spatial(splash), magClank:spatial(magClank), magHum, engine, engineOn:()=>!!eng, current:()=>current, els, bpmOf, energyOf, danceClock, beat, placedAt:n=>smoothed[n]?{g:+smoothed[n].g.toFixed(2),pan:+smoothed[n].p.toFixed(2),routed:!!routed[n]}:null};
})();

// ============================================================
//  beta_music.js — where the music comes from (Paulo, Oct 22)
//
//  "Level 1.2's music source is the highest triangle, chosen when the stage
//   loads. The music follows it. Once it's shut down, the level music stops,
//   and the slow smooth track starts; its source is the exit gate. D is not
//   the speaker. Level 1.1 stays on the living-room gramophone (beta_ambience).
//   Level 1.3's music source is the Heptagon. Distance to its centre crossfades
//   the boss theme over the stage score — full up close, the old song far
//   away, and a smooth ramp between, with no on/off cut. The Heptagon's
//   lines wait until MIND is standing in the middle of the bowl under it.
//   When we eliminate the boss, that very frame freezes
//   the whole scene and zooms in to our character for a second while a glorious
//   song plays; after a couple of seconds the game unfreezes."
//
//  A director picks the track each frame and places it on its source:
//  louder near it, quieter and duller far off, panned to MIND's ears (his
//  facing), muffled when rock is in between (beta_audio.js place()).
//  It sets B.music too, so the item window and the rest hand back the right one.
// ============================================================
(function(){
  'use strict';
  const B=window.MV_BETA; if(!B) return;
  const T=32, A=()=>window.MV_BETA_AUDIO;
  const on=()=>B.on&&typeof _gameState!=='undefined'&&_gameState==='game';
  let lastTrack=null, placed=null, stageMusic=null, stageId=null, triSpeaker=null, triDown=false;
  let bowl=null, mixS=0, brake=null, handed=false, srcBoss=null;

  // ── the sources ──
  const ctr=e=>({x:e.x+e.w/2, y:e.y+e.h/2});
  const gatePos=()=>B.gate?{x:B.gate.x+B.gate.w/2, y:B.gate.y+B.gate.h/2}:null;
  function bossClose(boss){                                       // on the screen, or just off it
    const vw=typeof camViewW==='function'?camViewW():(typeof W==='number'?W:1024);
    const vh=typeof camViewH==='function'?camViewH():(typeof H==='number'?H:768);
    const vx=typeof camX==='number'?camX:0, vy=typeof camY==='number'?camY:0, m=200;
    return boss.x+boss.w>vx-m&&boss.x<vx+vw+m&&boss.y+boss.h>vy-m&&boss.y<vy+vh+m;
  }
  function bossInView(boss){
    const vw=typeof camViewW==='function'?camViewW():(typeof W==='number'?W:1024);
    const vh=typeof camViewH==='function'?camViewH():(typeof H==='number'?H:768);
    const vx=typeof camX==='number'?camX:0, vy=typeof camY==='number'?camY:0;
    const cx=boss.x+boss.w/2, cy=boss.y+boss.h/2;
    return cx>vx&&cx<vx+vw&&cy>vy&&cy<vy+vh;
  }
  // The flat of the stone bowl under the heptagon: the run of floor directly
  // below its home. The lines play only in a circle at the middle of that floor.
  function bowlSpot(boss){
    if(bowl) return bowl;
    const hx=boss.homeX!=null?boss.homeX:boss.x+boss.w/2;
    const hy=boss.homeY!=null?boss.homeY:boss.y+boss.h/2;
    if(typeof gridWorldSolid!=='function') return {x:hx, y:hy+520, r:160};
    let y=hy, limit=hy+1600;
    while(y<limit&&!gridWorldSolid(hx,y)) y+=8;
    if(y>=limit) return {x:hx, y:hy+520, r:160};
    const row=Math.floor(y/T);
    const solid=c=>gridWorldSolid(c*T+T*0.5, row*T+T*0.5);
    const open=c=>!gridWorldSolid(c*T+T*0.5, (row-1)*T+T*0.5);
    let c=Math.floor(hx/T), L=c, R=c;
    while(L>1&&solid(L-1)&&open(L-1)) L--;
    while(R<400&&solid(R+1)&&open(R+1)) R++;
    bowl={x:(L+R+1)*T*0.5, y:row*T, r:160};
    return bowl;
  }
  // 0 far (stage score only) → 1 on top of the boss (theme at full).
  // Standing on the bowl is roughly 400–600px under a floating heptagon,
  // so full volume includes that spot. The ramp is long on purpose.
  function bossMix(boss){
    const ox=p.x+SW/2, oy=p.y+FEET_OFF-40;
    const d=Math.hypot((boss.x+boss.w/2)-ox, (boss.y+boss.h/2)-oy);
    const NEAR=640, FAR=1400;
    let t=d<=NEAR?1:d>=FAR?0:(FAR-d)/(FAR-NEAR);
    t=t*t*(3-2*t);
    mixS+=(t-mixS)*0.04;
    if(mixS<0.003) mixS=0;
    if(mixS>0.997) mixS=1;
    return mixS;
  }
  function onBowl(boss){
    const spot=bowlSpot(boss);
    const feet=p.y+FEET_OFF, cx=p.x+SW/2;
    return Math.hypot(cx-spot.x, feet-spot.y)<spot.r;
  }
  // 1.2: the triangle on the center house roof. Height wins, and among
  // the high ones the one nearest the middle of the pack is the roof.
  // Locked after the first sighting. Shutting that one down is calm from the gate.
  function triOnStage(){
    const list=(typeof ENEMS!=='undefined'?ENEMS:[]).filter(e=>e&&e._ai==='tri');
    if(triSpeaker&&(list.indexOf(triSpeaker)>=0||triSpeaker._gone)) return triSpeaker;   // (fallen into the pit: still the one)
    if(!list.length) return null;
    let minX=1e9, maxX=-1e9;
    for(const e of list){ if(e.x<minX) minX=e.x; if(e.x>maxX) maxX=e.x; }
    const mid=(minX+maxX)*0.5;
    let best=null, score=1e9;
    for(const e of list){
      if(!e.alive) continue;
      const s=e.y+Math.abs(e.x-mid)*0.2;
      if(s<score){ score=s; best=e; }
    }
    if(best) triSpeaker=best;
    return best?triSpeaker:null;
  }
  function pick(){
    const sid=B.stageId;
    if(sid==='1.2'){
      const tri=triOnStage();
      if(!tri) return null;                                          // not spawned yet — leave the track alone
      // Paulo, Nov 4 (build 359): shutting him down hands the song off to the calm track at the
      // 1.3 exit gate, and it stays there for the rest of the stage, even if he boots back up.
      // T447 (Paulo, Nov 11): it goes down twice and boots back up before it is shut down for good;
      // only the permanent shutdown hands the song to the calm track (a short or a first down doesn't)
      if(tri._gone||tri._permOff||(tri._stayDown&&!tri.alive)) triDown=true;
      if(triDown) return {track:'calm', at:gatePos(), handoff:true};
      return {track:stageMusic, at:ctr(tri)};
    }
    if(sid==='1.3'){
      // Paulo, Nov 4 (build 370): 1.3's music comes from the boss itself (no crossfade with the
      // stage score); shut it down and the track stops like a vinyl, then the calm one plays
      // from the exit gate.
      const boss=(typeof ENEMS!=='undefined'?ENEMS:[]).find(e=>e&&e._boss);
      if(boss) srcBoss=boss;
      if(B.bossDown||!boss||!boss.alive){ B.bossMeet=false; mixS=0; return {track:'calm', at:gatePos(), handoff:true}; }
      const see=bossClose(boss);
      B.bossOn=see;
      // T453 / T461 (Paulo, Nov 11): the boss theme starts, and its dialog opens, the first time the
      // boss is really in view (on the screen, no margin) — before that the stage music plays
      if(!B.bossSeenOnce&&bossInView(boss)) B.bossSeenOnce=true;
      if(B.bossSeenOnce&&!B.bossNearOnce&&typeof p!=='undefined'&&p){
        const bc=ctr(boss), dx=Math.abs(bc.x-(p.x+32)), dy=Math.abs(bc.y-(p.y+48));
        if(dx<340+(boss.w||0)/2&&dy<240) B.bossNearOnce=true;
      }
      B.bossMeet=!!B.bossNearOnce;
      // Paulo, Nov 13 (later): "1.3's music theme should play the Awdjoo soundtrack. The boss theme song only
      // starts when we see the boss." Awdjoo's own theme until the boss is first really in view; then its theme,
      // placed at the boss.
      if(!B.bossSeenOnce) return {track:'stage'};
      if(see&&!boss.awake){ boss.awake=true; B.shake=Math.max(B.shake||0,4); }
      B.bossMix=1;
      return {track:'boss', at:ctr(boss)};
    }
    return null;
  }
  // how it sounds from where MIND is
  function solidAt(x,y){ return typeof gridWorldSolid==='function'&&gridWorldSolid(x,y); }
  // Paulo: "with the music sources and doors, make sure the doors also muffle the sound."
  // A CLOSED door on the straight line between MIND and the source swallows some of
  // the song (a low-pass you can hear through a shut door, not an on/off cut).
  // Liang–Barsky segment / axis-aligned-rect — all scalars, so hear() allocates nothing.
  function segRect(x0,y0,x1,y1,ax,ay,bx,by){
    const dx=x1-x0, dy=y1-y0; let lo=0, hi=1;
    if(dx===0){ if(x0<ax||x0>bx) return false; }
    else{ let a=(ax-x0)/dx, b=(bx-x0)/dx; if(a>b){ const s=a; a=b; b=s; } if(a>lo)lo=a; if(b<hi)hi=b; if(lo>hi) return false; }
    if(dy===0){ if(y0<ay||y0>by) return false; }
    else{ let a=(ay-y0)/dy, b=(by-y0)/dy; if(a>b){ const s=a; a=b; b=s; } if(a>lo)lo=a; if(b<hi)hi=b; if(lo>hi) return false; }
    return hi>0.12&&lo<0.88;                    // ignore the listener's and the speaker's own tile
  }
  function doorHits(x0,y0,x1,y1){
    let n=0;
    // 1.1's house doors (beta_doors). Guard the stage: that module keeps its last
    // list after you leave 1.1, so stale shut doors must not muffle 1.2 / 1.3.
    if(B.stageId==='1.1'&&window.MV_DOORS){
      const ds=window.MV_DOORS.doors;
      if(ds) for(let i=0;i<ds.length;i++){ const d=ds[i];
        if(d.st!=='shut'&&d.st!=='closing') continue;
        if(segRect(x0,y0,x1,y1,d.c*T,d.r0*T,(d.c+1)*T,(d.r1+1)*T)&&++n>=3) return n;
      }
    }
    // 1.3's elevator cabs (beta_city). m.door → 1 when the cab is shut.
    if(B.stageId==='1.3'&&B.platforms){
      const ps=B.platforms;
      for(let i=0;i<ps.length;i++){ const m=ps[i];
        if(!m.vert||!(m.door>0.55)) continue;
        if(segRect(x0,y0,x1,y1,m.x,m.y-4*T+6,m.x+(m.w||32),m.y)&&++n>=3) return n;
      }
    }
    return n;
  }
  function phones(){ return !!(typeof OPT!=='undefined'&&OPT&&OPT.headphones); }
  // Headphones: the song stays full and clear, and sits between the brothers'
  // ears. It does not thin out with distance the way a speaker in the room does.
  function headHear(){
    let x=0.5;
    try{
      const cw=camViewW(), sxOf=q=>Math.max(0,Math.min(1,(q.x+SW/2-camX)/cw));
      x=sxOf(p);
      const pair=typeof _coopPair==='function'&&_coopPair();
      if(pair&&p2&&!(OPT&&OPT.mutePartner)) x=(x+sxOf(p2))/2;
      if(pair&&typeof _coopSplitWanted==='function'&&_coopSplitWanted()) x=(OPT&&OPT.mutePartner)?0.25:0.5;
    }catch(e){}
    return {gain:1, pan:Math.max(-0.94,Math.min(0.94,(x-0.5)*2)), lp:20000};
  }
  function hear(at){
    const ox=p.x+SW/2, oy=p.y+FEET_OFF-50, dx=at.x-ox, dy=at.y-oy, d=Math.hypot(dx,dy);
    const near=Math.max(0,1-d/1500);
    let rock=0; const n=Math.min(40,Math.ceil(d/T));
    for(let i=1;i<n;i++){ if(solidAt(ox+dx*i/n,oy+dy*i/n)) rock++; }
    const occ=Math.min(1,rock/12);
    const doors=doorHits(ox,oy,at.x,at.y), muffle=doors>0?1-0.42*Math.min(1,doors/2):1;
    // Loudest on the source, still clearly on across the stage. A floor under
    // about half was reading as the song switching off inside the house.
    // (build 370) the source is where the music is: full on it, faint far off (it was never under 62%)
    return {gain:(0.1+0.9*Math.pow(near,1.6)*(1-0.45*occ))*muffle,
            pan:Math.max(-0.9,Math.min(0.9,dx/520)),
            lp:Math.max(600,(2600+15400*Math.pow(near,1.3))*(1-0.55*occ)*muffle)};
  }
  function direct(){
    if(!on()||!p||!A()) return;
    if(B.stageId!==stageId){ stageId=B.stageId; stageMusic=B.music||'stage'; lastTrack=null; triSpeaker=null; triDown=false; bowl=null; mixS=0; brake=null; handed=false; if(placed&&A().unplace) A().unplace(placed); placed=null; if(A().duoEnd) A().duoEnd(); }
    // Paulo Dec 8: don't freeze a mid-brake vinyl latch under a dialog — finish or clear it
    if(B.popup||B.talking||B.results||B.trans||B.ending||B.freeze||B.saveDlg){
      if(brake&&A()){
        if(brake.t<brake.dur){
          brake.t++;
          if(A().vinylBrake) A().vinylBrake(Math.max(0,1-brake.t/brake.dur));
        }else{
          if(A().vinylHalt) A().vinylHalt(); else if(A().vinylClear) A().vinylClear();
          brake=null;
        }
      }
      return;  // dialogs / results / boss moment play their own track
    }
    const want=pick(); if(!want) return;
    if(want.blend&&A().duo){
      B.music=want.blend.amt>=0.5?want.blend.over:want.blend.under;
      A().duo(want.blend.under, want.blend.over, want.blend.amt);
      lastTrack=B.music;
      return;
    }
    if(A().duoEnd) A().duoEnd();
    if(!want.track) return;
    if(want.handoff){
      B.music='calm';
      if(!handed){
        if(!brake){
          const cur=A().current();
          if(cur&&cur!=='calm'&&A().vinylBrake){ brake={from:cur, t:0, dur:100}; A().vinylBrake(1); }
          else brake={from:null, t:100, dur:100};
        }
        if(brake.t<brake.dur){
          brake.t++;
          if(A().vinylBrake) A().vinylBrake(Math.max(0,1-brake.t/brake.dur));
          const src=B.stageId==='1.3'?srcBoss:triOnStage();       // the record winds down where it was playing from
          if(brake.from&&src&&A().place){ placed=brake.from; A().place(brake.from, hear(ctr(src))); }
          return;
        }
        if(A().vinylHalt) A().vinylHalt();
        A().play('calm',{restart:true});
        handed=true; lastTrack='calm'; brake=null;
      }
      if(want.at&&A().place){ if(placed&&placed!=='calm'&&A().unplace) A().unplace(placed); placed='calm'; A().place('calm', phones()?headHear():hear(want.at)); }
      return;
    }
    if(handed||brake){ handed=false; brake=null; if(A().vinylClear) A().vinylClear(); }
    B.music=want.track;
    if(A().current()!==want.track){ A().play(want.track,{restart:want.track!==lastTrack}); lastTrack=want.track; }
    if(want.at){ if(placed&&placed!==want.track&&A().unplace) A().unplace(placed); placed=want.track; A().place(want.track,phones()?headHear():hear(want.at)); }
  }

  // ── the boss falls: the scene freezes, the camera closes in on MIND, the glory song ──
  const FREEZE=150;                                                // ~2.5 s
  let bossWasAlive=false;
  function watchBoss(){
    if(B.stageId!=='1.3'){ bossWasAlive=false; return; }
    const boss=(typeof ENEMS!=='undefined'?ENEMS:[]).find(e=>e&&e._boss);
    const alive=!!(boss&&boss.alive);
    if(bossWasAlive&&!alive&&!B.freeze){
      B.freeze={t:0, dur:FREEZE, z0:typeof camZoom!=='undefined'&&camZoom?camZoom:1, brake:true};
      glory();                                                      // (build 370) the boss's own track winds down like a record (below), not a hard cut
    }
    bossWasAlive=alive;
  }
  const _up=window.update;
  window.update=function(){
    if(B.on&&B.freeze){
      const F=B.freeze; F.t++;
      if(F.brake&&A()){ const BR=70; if(F.t<BR){ if(A().vinylBrake) A().vinylBrake(1-F.t/BR); } else { if(A().vinylHalt) A().vinylHalt(); else A().stopAll(); F.brake=false; } }
      if(F.t>=F.dur){ if(F.brake&&A()) A().stopAll(); B.freeze=null; lastTrack=null; }
      return;                                                       // the whole scene holds still
    }
    const r=_up.apply(this,arguments);
    try{ watchBoss(); direct(); }catch(e){}
    return r;
  };
  // the camera: in close on MIND for the moment (past the usual 1.5 cap), then back out
  const _cz=window._updateCamZoom;
  if(typeof _cz==='function') window._updateCamZoom=function(){
    if(B.on&&B.freeze){
      const F=B.freeze, k=Math.min(1,F.t/50), out=Math.max(0,(F.t-(F.dur-30))/30), z=2.3;
      const tgt=F.z0+(z-F.z0)*(k*k*(3-2*k))*(1-out);
      try{ camZoom+=(tgt-camZoom)*0.25; camZoomTgt=tgt; }catch(e){}
      return;
    }
    return _cz.apply(this,arguments);
  };
  // …centred on his body (not the usual feet-at-40% follow point)
  const _cf=window._cameraFollowTarget;
  if(typeof _cf==='function') window._cameraFollowTarget=function(pl){
    if(B.on&&B.freeze&&pl===p&&typeof camViewW==='function'){ const vw=camViewW(), vh=camViewH(); return {x:p.x+SW/2-vw/2, y:p.y+FEET_OFF-48-vh/2}; }
    return _cf.apply(this,arguments);
  };
  // a glow round MIND and a title while it holds
  const _hud=window.drawHUD;
  if(typeof _hud==='function') window.drawHUD=function(){
    const r=_hud.apply(this,arguments);
    try{ if(B.on&&B.freeze) drawGlory(B.freeze); }catch(e){}
    return r;
  };
  function drawGlory(F){
    const u=F.t/F.dur, a=Math.min(1,F.t/10)*Math.min(1,(F.dur-F.t)/20);
    const W=ctx.canvas.width, H=ctx.canvas.height;
    ctx.save();
    if(F.t<8){ ctx.fillStyle='rgba(255,250,230,'+(0.7*(1-F.t/8))+')'; ctx.fillRect(0,0,W,H); }     // the flash
    const g=ctx.createRadialGradient(W*0.5,H*0.5,20,W*0.5,H*0.5,W*0.6);
    g.addColorStop(0,'rgba(255,230,150,'+(0.22*a)+')'); g.addColorStop(0.5,'rgba(255,190,90,'+(0.08*a)+')'); g.addColorStop(1,'rgba(20,8,30,'+(0.45*a)+')');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<12;i++){ const an=i/12*Math.PI*2+u*0.6; ctx.fillStyle='rgba(255,220,140,'+(0.05*a)+')'; ctx.beginPath(); ctx.moveTo(W*0.5,H*0.5); ctx.lineTo(W*0.5+Math.cos(an-0.06)*W,H*0.5+Math.sin(an-0.06)*W); ctx.lineTo(W*0.5+Math.cos(an+0.06)*W,H*0.5+Math.sin(an+0.06)*W); ctx.fill(); }
    ctx.globalCompositeOperation='source-over'; ctx.globalAlpha=a;
    if(typeof drawTextC==='function'){ drawTextC('THE HEPTAGON FALLS',W/2,H*0.74,'#ffe39a',3); if(F.t>40) drawTextC('THE WAY TO 2.1 OPENS ONCE EVERY KNOWL IS IN',W/2,H*0.74+44,'#fff4d8',1); }
    ctx.restore();
  }

  // ── the glory song: brass on C – F – G – C, timpani, a choir pad, a trumpet line ──
  function glory(){
    const a=typeof ga==='function'?ga():null; if(!a) return;
    try{ if(a.state!=='running') a.resume(); }catch(e){}
    const sv=(()=>{ try{ return Math.max(0,Math.min(1,OPT.musicVol!=null?OPT.musicVol:0.75)); }catch(e){ return 0.75; } })();
    const t0=a.currentTime+0.03, out=a.createGain(); out.gain.value=0.5*sv;
    const comp=a.createDynamicsCompressor(); comp.threshold.value=-16; comp.ratio.value=3.5; out.connect(comp); comp.connect(a.destination);
    const rev=a.createConvolver(); { const len=Math.round(a.sampleRate*2.2), ir=a.createBuffer(2,len,a.sampleRate); for(let c=0;c<2;c++){ const d=ir.getChannelData(c); for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,2.6); } rev.buffer=ir; }
    const rg=a.createGain(); rg.gain.value=0.35; rev.connect(rg); rg.connect(out);
    const F=n=>440*Math.pow(2,(n-69)/12);
    // brass: three detuned saws per note through a filter that opens as it swells
    function brass(notes,t,dur,vel){
      for(const n of notes) for(const det of [-7,0,6]){
        const o=a.createOscillator(), f=a.createBiquadFilter(), g=a.createGain();
        o.type='sawtooth'; o.frequency.value=F(n); o.detune.value=det;
        f.type='lowpass'; f.frequency.setValueAtTime(500,t); f.frequency.linearRampToValueAtTime(3200,t+0.12); f.frequency.linearRampToValueAtTime(1800,t+dur);
        g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.045*vel,t+0.06); g.gain.setValueAtTime(0.045*vel,t+dur-0.08); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.25);
        o.connect(f); f.connect(g); g.connect(out); g.connect(rev); o.start(t); o.stop(t+dur+0.3);
      }
    }
    // a choir pad under it: soft detuned triangles, slow attack
    function choir(notes,t,dur){
      for(const n of notes) for(const det of [-10,10]){
        const o=a.createOscillator(), g=a.createGain(); o.type='triangle'; o.frequency.value=F(n); o.detune.value=det;
        g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.03,t+0.4); g.gain.setValueAtTime(0.03,t+dur); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.8);
        o.connect(g); g.connect(rev); g.connect(out); o.start(t); o.stop(t+dur+0.9);
      }
    }
    function timp(t,f,vel){ const o=a.createOscillator(), g=a.createGain(); o.type='sine'; o.frequency.setValueAtTime(f*1.6,t); o.frequency.exponentialRampToValueAtTime(f,t+0.08);
      g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.32*vel,t+0.005); g.gain.exponentialRampToValueAtTime(0.0001,t+0.7);
      o.connect(g); g.connect(out); g.connect(rev); o.start(t); o.stop(t+0.75); }
    function cymbal(t,dur){ const len=Math.round(a.sampleRate*dur), b=a.createBuffer(1,len,a.sampleRate), d=b.getChannelData(0); for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
      const s=a.createBufferSource(), hp=a.createBiquadFilter(), g=a.createGain(); s.buffer=b; hp.type='highpass'; hp.frequency.value=6000;
      g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.09,t+0.03); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
      s.connect(hp); hp.connect(g); g.connect(out); g.connect(rev); s.start(t); s.stop(t+dur); }
    function trumpet(n,t,dur){ const o=a.createOscillator(), f=a.createBiquadFilter(), g=a.createGain(), lfo=a.createOscillator(), lg=a.createGain();
      o.type='sawtooth'; o.frequency.value=F(n); lfo.frequency.value=5.5; lg.gain.value=F(n)*0.006; lfo.connect(lg); lg.connect(o.frequency);
      f.type='bandpass'; f.frequency.value=F(n)*2.2; f.Q.value=1.2;
      g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.13,t+0.04); g.gain.setValueAtTime(0.11,t+dur-0.05); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+0.2);
      o.connect(f); f.connect(g); g.connect(out); g.connect(rev); o.start(t); lfo.start(t); o.stop(t+dur+0.25); lfo.stop(t+dur+0.25); }
    // timpani roll into the first chord
    for(let i=0;i<10;i++) timp(t0+i*0.035,65,0.25+i*0.06);
    cymbal(t0+0.35,2.6);
    const b=0.42;                                                  // one beat
    brass([48,52,55,60],t0+0.35,b*1.6,1);   choir([60,64,67],t0+0.35,b*1.6);   timp(t0+0.35,65,1);
    brass([53,57,60,65],t0+0.35+b*1.6,b,0.9); timp(t0+0.35+b*1.6,87,0.8);
    brass([55,59,62,67],t0+0.35+b*2.6,b,0.95); timp(t0+0.35+b*2.6,98,0.85);
    brass([48,52,55,60,64,67,72],t0+0.35+b*3.6,b*3.4,1.1); choir([60,64,67,72],t0+0.35+b*3.6,b*3.4); timp(t0+0.35+b*3.6,65,1.1); cymbal(t0+0.35+b*3.6,3);
    // the trumpet: G C E | F E D | G — C
    const mel=[[67,0,0.5],[72,0.5,0.5],[76,1,0.6],[77,1.6,0.33],[76,1.93,0.33],[74,2.26,0.34],[79,2.6,0.9],[84,3.6,3.2]];
    for(const [n,s,d] of mel) trumpet(n,t0+0.35+s*b,d*b);
  }
  B.glory=glory;
})();

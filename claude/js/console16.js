// ============================================================
//  console16.js — the "console" the game runs on
//
//  Paulo, Oct 2026: it has to look, sound and feel like 1994 — like playing
//  Super Mario World, Street Fighter II, Donkey Kong Country or ISS on a tube
//  TV — with an Options switch between A = SNES and B = Mega Drive.
//
//  Every frame goes through the console's video hardware, in two layers:
//   · the world is resampled to the console's own resolution
//       SNES 256x224 · Mega Drive 320x224
//     (pixels come out a little wider than tall, as they did on a 4:3 TV),
//     with the camera snapped to whole console pixels so scrolling is clean;
//   · HUD, menus and text use the double-resolution text layer (512/640 x 448,
//     like the SNES hi-res mode some RPGs used for text) so they stay legible.
//  Then the colours go through the console's palette:
//       SNES 15-bit RGB (32 levels a channel, smooth gradients)
//       Mega Drive 9-bit RGB (8 non-linear DAC levels a channel) with the
//       ordered dithering MD games used — the TV's blur blends it back.
//  Transitions match the hardware: SNES mosaic + brightness steps, Mega Drive
//  stepped palette fades. The CRT pass (crt_room.js) reads the mode for its
//  224 scanlines, its blur and the Model 1 "jailbars". Sound: sound16.js.
//
//  Unfiltered (mode 'off'): none of the console treatment — full resolution,
//  full colour, smooth, clean sound. A/B are nostalgia switches. The CRT TV is
//  independent: switching filters never turns it on or off.
//
//  Mode: Options menu (FILTER). Storage key stays mv2.console.
//  Player-facing names: Unfiltered / A / B / Ink & Vinyl / Gore.
//  Ink & Vinyl / Gore stay hidden until unlock (secret Options code, or ±33 on the 1.3 lift).
//  Unlock keys: mv2.gore='1', mv2.ink='1'. Standard boot is always Unfiltered (off).
// ============================================================
(function(){
  'use strict';
  const MODES={
    snes:{name:'A', w:256, h:224, hw:512, hh:448},
    md:  {name:'B', w:320, h:224, hw:640, hh:448}
  };
  const LABELS={off:'UNFILTERED',snes:'A',md:'B',ink:'INK & VINYL',gore:'GORE'};
  const qs=(()=>{ try{ return new URLSearchParams(location.search).get('console'); }catch(e){ return null; } })();
  // 'ink' (Ink & Vinyl, Oct 23): no console treatment here — ink_vinyl.js finishes the frame as a woodblock print
  const plain=m=>m==='off'||m==='ink'||m==='gore';
  const goreOn=()=>{ try{ return localStorage.getItem('mv2.gore')==='1'; }catch(e){ return false; } };
  // T425 (Paulo, Nov 11): every boot starts the same way, and a filter picked in Options lasts for that
  // session only. He first asked for Ink & Vinyl on every boot (build 382), then the same day: no filter.
  // ?console= still wins (labs, QA). Selftest stays clean.
  // Paulo, Nov 26 (build 415): the game starts on the standard look; Ink & Vinyl is found in play
  // (ride the 1.3 lift up to the 33rd floor). Unlock kept in localStorage 'mv2.ink'='1'.
  // T601 / T602 (Paulo, Nov 27): cycle/set must NOT offer ink/gore until unlocked — never default-on.
  // DO NOT UNDO (build 417 once listed Ink in Filters for everyone; 430/431 put the lock back).
  // Paulo's decision, Nov 26: start on the standard theme "so the player can find the Ink & Vinyl theme
  // through gameplay". Ink stays out of Filters until it is unlocked (33rd floor or the secret code).
  // PLAY uses root index.html — keep its MV_BUILD + ?v= in sync with build.txt or the lock never ships.
  const inkUnlocked=()=>{ try{ return localStorage.getItem('mv2.ink')==='1'; }catch(e){ return false; } };
  const allowed=m=>{
    if(MODES[m]||m==='off') return true;
    if(m==='ink') return inkUnlocked();
    if(m==='gore') return goreOn();
    return false;
  };
  const cycleList=()=>{
    const L=['off','snes','md'];
    if(inkUnlocked()) L.push('ink');
    if(goreOn()) L.push('gore');
    return L;
  };
  let mode=(()=>{
    if(/[?&](selftest|ci=)/.test(location.search||'')) return 'off';
    // labs / QA may force any mode via ?console= without earning the unlock
    if(qs&&(MODES[qs]||plain(qs)||qs==='gore')) return qs;
    try{
      const v=localStorage.getItem('mv2.console');
      // earned unlock only — a leftover 'ink'/'gore' from older builds never boots locked filters on
      if(v&&allowed(v)) return v;
    }catch(e){}
    return 'off';   // Unfiltered (was 'ink' since T580)
  })();
  const listeners=[];
  const api={
    get mode(){ return mode; },
    get name(){ return LABELS[mode]||'UNFILTERED'; },
    label(m){ return LABELS[m]||String(m||''); },
    cycleModes:cycleList,
    inkUnlocked,
    goreUnlocked:goreOn,
    unlockInk(){ if(inkUnlocked()) return false; try{ localStorage.setItem('mv2.ink','1'); }catch(e){}
      try{ uiShowToast('INK & VINYL UNLOCKED'); }catch(e){} try{ sfx('confirm'); }catch(e){} syncUi(); return true; },
    set(m){
      if(!(MODES[m]||plain(m))||m===mode) return;
      // Options cycle / normal set: locked filters stay locked. Lift unlocks first, then set.
      // ?console= boot is the only path that starts locked-mode without unlock (labs).
      if((m==='ink'||m==='gore')&&!allowed(m)) return;
      mode=m;
      try{ if(window.MV_LIFT&&MV_LIFT.setFilterVibe) MV_LIFT.setFilterVibe(m); }catch(e){}   // T547: GORE = -33, I&V = +33
      try{ localStorage.setItem('mv2.console',m); }catch(e){} listeners.forEach(f=>{ try{ f(m); }catch(e){} }); intro(); syncUi(); syncHue();
    },
    cycle(dir){
      const L=cycleList();
      // If a leftover locked mode is active (labs / stale tab), snap into the unlocked list first
      let i=L.indexOf(mode); if(i<0){ api.set(L[0]); i=0; }
      api.set(L[(i+(dir<0?L.length-1:1))%L.length]);
    },
    on(f){ listeners.push(f); },
    mosaic:1, fade:0, fadeStep:0, // set by transitions (beta stage travel)
    MODES, LABELS
  };
  api._crushPaths={cpu:crushCPU, gl:crushGL};   // probe-perf-audio.mjs checks the GPU crush against the CPU one
  window.MV_CONSOLE=api;
  try{ if(mode==='gore'||mode==='ink'){ if(window.MV_LIFT&&MV_LIFT.setFilterVibe) MV_LIFT.setFilterVibe(mode); } }catch(e){}  // T547: boot with the picked filter on the scale
  function syncHue(){
    const c=document.getElementById('c');
    if(c) c.style.filter='';
  }
  syncHue();

  // ── palette tables ──────────────────────────────────────────────
  const LUT_SNES=new Uint8ClampedArray(256);
  for(let v=0;v<256;v++) LUT_SNES[v]=Math.round(Math.round(v*31/255)*255/31);
  const MD_DAC=[0,52,87,116,144,172,206,255];
  const BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
  const LUT_MD=[];                                        // [bayer index][value]
  for(let b=0;b<16;b++){
    const t=new Uint8ClampedArray(256), d=(BAYER[b]/16-0.47)*24;
    for(let v=0;v<256;v++){ const x=v+d; let best=0,bd=1e9; for(const L of MD_DAC){ const e=Math.abs(L-x); if(e<bd){ bd=e; best=L; } } t[v]=best; }
    LUT_MD.push(t);
  }

  // ── work canvases ───────────────────────────────────────────────
  const mk=(w,h)=>{ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; };
  let lo=null, hi=null, mos=null;
  function surfaces(M){
    if(!lo||lo.width!==M.w){ lo=mk(M.w,M.h); lo.g=lo.getContext('2d',{willReadFrequently:cpuPalette}); }
    if(!hi||hi.width!==M.hw){ hi=mk(M.hw,M.hh); hi.g=hi.getContext('2d'); }
  }
  function resample(dst,smooth){
    const g=dst.g; g.imageSmoothingEnabled=smooth; if(smooth&&g.imageSmoothingQuality) g.imageSmoothingQuality='low';
    g.clearRect(0,0,dst.width,dst.height); g.drawImage(cv,0,0,dst.width,dst.height);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha=1; ctx.globalCompositeOperation='copy'; ctx.imageSmoothingEnabled=false;
    ctx.drawImage(dst,0,0,W,H); ctx.restore();
  }
  const cpuPalette=/[?&]palette=cpu/.test(location.search);
  const gpu=()=>!!(window.MV_TV&&MV_TV.gl);       // the display shader does palette + text layer
  function palettize(c,dither){                     // CPU palette (fallback path only, small canvases)
    const g=c.g, img=g.getImageData(0,0,c.width,c.height), d=img.data, w=c.width;
    if(!dither){ for(let i=0;i<d.length;i+=4){ d[i]=LUT_SNES[d[i]]; d[i+1]=LUT_SNES[d[i+1]]; d[i+2]=LUT_SNES[d[i+2]]; } }
    else for(let y=0,i=0;y<c.height;y++){ const row=(y&3)<<2; for(let x=0;x<w;x++,i+=4){ const t=LUT_MD[row|(x&3)]; d[i]=t[d[i]]; d[i+1]=t[d[i+1]]; d[i+2]=t[d[i+2]]; } }
    g.putImageData(img,0,0);
  }
  // World layer: the frame so far, at the console's real resolution
  let baked=false, inFrame=false;
  let worldFr=-1, drawFr=0;
  api.worldLayer=()=>(worldFr===drawFr&&lo&&MODES[mode]&&!(api.mosaic>1))?lo:null;   // the display shader keeps text off the world (crt_room.js)
  function bake(){
    if(baked||!inFrame) return; baked=true;
    const M=MODES[mode]; if(!M) return;
    surfaces(M);
    resample(lo,/[?&]px=soft/.test(location.search)); worldFr=drawFr;   // nearest: crisp console pixels, like real pixel art; palette: the display shader (or ?palette=cpu on machines without one)
    if(!gpu()&&cpuPalette){ palettize(lo,mode==='md'); ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.globalCompositeOperation='copy'; ctx.imageSmoothingEnabled=false; ctx.drawImage(lo,0,0,W,H); ctx.restore(); }
  }
  // Whole frame: mosaic, then (fallback only) the text-layer grid + stepped fade
  function finish(){
    const M=MODES[mode]; if(!M){ api.fadeStep=0; return; }
    surfaces(M);
    const m=Math.max(1,Math.round(api.mosaic||1));
    if(m>1){                                                   // SNES mosaic: blocks of m console pixels
      const mw=Math.max(1,Math.round(M.w/m)), mh=Math.max(1,Math.round(M.h/m));
      if(!mos||mos.width!==mw||mos.height!==mh){ mos=mk(mw,mh); mos.g=mos.getContext('2d'); }
      resample(mos,false);
    }
    const f=api.fade||0;
    api.fadeStep=f<=0?0:mode==='snes'?Math.ceil(f*15)/15:Math.ceil(f*7)/7;   // SNES 16 brightness steps, MD 8 palette steps
    if(gpu()) return;
    if(cpuPalette) resample(hi,true);       // no GPU: the text layer stays smooth (saves two full-frame copies)
    if(api.fadeStep>0){ ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.globalAlpha=api.fadeStep; ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H); ctx.restore(); }
  }

  // ── hooks ───────────────────────────────────────────────────────
  // Camera on whole console pixels (render camera only; physics untouched)
  const _snap=window._snapRenderCam;
  if(typeof _snap==='function'){
    window._snapRenderCam=function(){
      _snap.apply(this,arguments);
      const M=MODES[mode]; if(!M) return;
      const px=W/M.w, py=H/M.h;
      _rcamX=Math.round(_rcamX/px)*px; _rcamY=Math.round(_rcamY/py)*py;
    };
  }
  // The world is done once the first HUD / text overlay starts
  for(const name of ['drawItemTutorial','drawHUD']){
    const orig=window[name]; if(typeof orig!=='function') continue;
    window[name]=function(){ if(MODES[mode]) bake(); return orig.apply(this,arguments); };
  }
  // ── damage bit-crush (Paulo, Oct 20): HP 0–100 in 5 phases of 20. Full
  //   health is clean; every phase lost crushes the whole picture harder —
  //   bigger pixels, fewer colours, and at the end it starts to tear.
  // HP phase 5 = posh and clean · 4..1 = more crushed, darker, slower music · 0 HP = shut down (phase 1)
  // T428 (Paulo, Nov 11): the screen gets darker as MIND weakens; almost shut down, it is almost black
  // and only MIND stays fully lit (redrawMind below). (Was 0.16 / 0.26 / 0.34 / 0.42.)
  const CRUSH=[null,{f:7,lv:4,tear:1,dark:0.88,rate:0.52},{f:5,lv:5,tear:0.75,dark:0.62,rate:0.64},{f:4,lv:7,tear:0.45,dark:0.4,rate:0.76},{f:3,lv:10,tear:0.2,dark:0.2,rate:0.88},{dark:0,rate:1}];
  const DITH=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>v/16-0.47);   // ordered dither so dark shades survive the crush
  const JOLT_FR=28; let jolt=0, lastHp=null;          // a hit: a short burst of full crush, tear and a red flash
  let crushC=null, crushK=null; const crushBySize=new Map();
  function crushCPU(src,lv){
    const w=src.width, h=src.height;
    if(!crushK||crushK.width!==w||crushK.height!==h){ crushK=mk(w,h); crushK.g=crushK.getContext('2d',{willReadFrequently:true}); }
    const g=crushK.g; g.clearRect(0,0,w,h); g.drawImage(src,0,0);
    const img=g.getImageData(0,0,w,h), d=img.data, q=255/(lv-1);
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){ const t=DITH[(y&3)*4+(x&3)];
      d[i]=Math.min(255,Math.round(d[i]/q+t)*q); d[i+1]=Math.min(255,Math.round(d[i+1]/q+t)*q); d[i+2]=Math.min(255,Math.round(d[i+2]/q+t)*q); }
    g.putImageData(img,0,0);
    return crushK;
  }
  let GLc=null, GL=null, GLp=null, GLu=null, GLt=null, GLfail=/[?&]crush=cpu/.test(location.search);
  function crushGL(src,lv){
    if(GLfail) return null;
    try{
      if(!GL){
        GLc=mk(src.width,src.height);
        GL=GLc.getContext('webgl',{premultipliedAlpha:false,preserveDrawingBuffer:true,antialias:false});
        if(!GL){ GLfail=true; return null; }
        const sh=(t,src)=>{ const o=GL.createShader(t); GL.shaderSource(o,src); GL.compileShader(o); if(!GL.getShaderParameter(o,GL.COMPILE_STATUS)) throw new Error(GL.getShaderInfoLog(o)); return o; };
        GLp=GL.createProgram();
        GL.attachShader(GLp,sh(GL.VERTEX_SHADER,'attribute vec2 a;varying vec2 v;void main(){v=a*0.5+0.5;gl_Position=vec4(a,0.,1.);}'));
        GL.attachShader(GLp,sh(GL.FRAGMENT_SHADER,
          'precision highp float;varying vec2 v;uniform sampler2D s;uniform float q;uniform vec2 n;'+
          'float d(vec2 p){p=mod(floor(p),4.);float i=p.y*4.+p.x;'+                       // the same 4x4 table as DITH, row-major
          'float t=i<1.?0.:i<2.?8.:i<3.?2.:i<4.?10.:i<5.?12.:i<6.?4.:i<7.?14.:i<8.?6.:i<9.?3.:i<10.?11.:i<11.?1.:i<12.?9.:i<13.?15.:i<14.?7.:i<15.?13.:5.;return t/16.-0.47;}'+
          // the CPU path stores into a Uint8ClampedArray, which rounds half to even (127.5 -> 128, 42.5 -> 42): same here
          'float u8(float x){float r=floor(x+0.5);if(abs(x-floor(x)-0.5)<1e-4&&mod(r,2.)>0.5)r-=1.;return r;}'+
          'void main(){vec2 px=vec2(gl_FragCoord.x,n.y-gl_FragCoord.y);vec4 c=texture2D(s,v);float t=d(px);'+
          'vec3 k=min(vec3(255.),floor(floor(c.rgb*255.+0.5)/q+t+0.5)*q);gl_FragColor=vec4(u8(k.r)/255.,u8(k.g)/255.,u8(k.b)/255.,c.a);}'));
        GL.linkProgram(GLp); if(!GL.getProgramParameter(GLp,GL.LINK_STATUS)) throw new Error('link');
        GL.useProgram(GLp);
        const b=GL.createBuffer(); GL.bindBuffer(GL.ARRAY_BUFFER,b); GL.bufferData(GL.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),GL.STATIC_DRAW);
        const a=GL.getAttribLocation(GLp,'a'); GL.enableVertexAttribArray(a); GL.vertexAttribPointer(a,2,GL.FLOAT,false,0,0);
        GLt=GL.createTexture(); GL.bindTexture(GL.TEXTURE_2D,GLt);
        for(const [k,v] of [[GL.TEXTURE_MIN_FILTER,GL.NEAREST],[GL.TEXTURE_MAG_FILTER,GL.NEAREST],[GL.TEXTURE_WRAP_S,GL.CLAMP_TO_EDGE],[GL.TEXTURE_WRAP_T,GL.CLAMP_TO_EDGE]]) GL.texParameteri(GL.TEXTURE_2D,k,v);
        GL.pixelStorei(GL.UNPACK_FLIP_Y_WEBGL,true);
        GLu={q:GL.getUniformLocation(GLp,'q'), n:GL.getUniformLocation(GLp,'n')};
      }
      if(GLc.width<src.width||GLc.height<src.height){ GLc.width=Math.max(GLc.width,src.width); GLc.height=Math.max(GLc.height,src.height); }   // grow only: a resize reallocates the GL surface
      GL.viewport(0,0,src.width,src.height);
      GL.texImage2D(GL.TEXTURE_2D,0,GL.RGBA,GL.RGBA,GL.UNSIGNED_BYTE,src);   // canvas -> texture stays on the GPU
      GL.uniform1f(GLu.q,255/(lv-1)); GL.uniform2f(GLu.n,src.width,src.height);
      GL.drawArrays(GL.TRIANGLE_STRIP,0,4);
      return GLc;
    }catch(e){ GLfail=true; console.warn('MV crush: WebGL path off',e); return null; }
  }
  // Paulo Dec 8: sticky phase so music doesn't warble when HP sits on a 20% boundary
  let _hurtPhaseSticky=5;
  function hpPhase(){
    if(typeof _gameState==='undefined'||_gameState!=='game'||typeof p==='undefined'||!p){ _hurtPhaseSticky=5; return 5; }
    if(typeof _shutdownTimer!=='undefined'&&_shutdownTimer>0){ _hurtPhaseSticky=1; return 1; }
    const f=Math.max(0,Math.min(1,(p.hp||0)/(p.maxHp||100)));
    const raw=Math.max(1,Math.min(5,Math.ceil(f*5-1e-6)));
    // leave a sticky band: only step down when clearly into the lower fifth, step up when clearly into the higher
    if(raw<_hurtPhaseSticky){
      const floor=(_hurtPhaseSticky-1)/5;
      if(f<=floor-0.02) _hurtPhaseSticky=raw;
    }else if(raw>_hurtPhaseSticky){
      const ceil=_hurtPhaseSticky/5;
      if(f>=ceil+0.02) _hurtPhaseSticky=raw;
    }
    return _hurtPhaseSticky;
  }
  api.hpPhase=hpPhase;
  function hitWatch(){
    if(typeof _gameState==='undefined'||_gameState!=='game'||typeof p==='undefined'||!p){ lastHp=null; jolt=0; return; }
    if(lastHp!=null&&p.hp<lastHp) jolt=JOLT_FR;
    lastHp=p.hp; if(jolt>0) jolt--;
  }
  // music speed for audio.js / beta_audio.js: the phase rate, dipped hard right after a hit
  // Paulo (Dec 7): "it keeps distorting, and changing the soundtracks' speed". No per-hit dip any more:
  // the music steps with the HP phase only, and the players glide to it (beta_audio.js / audio.js).
  api.hurtRate=function(){ return CRUSH[hpPhase()].rate; };
  api.hurtDark=function(){ return CRUSH[hpPhase()].dark; };
  api.jolt=()=>jolt/JOLT_FR;
  // darker screen per phase (replaces ui.js drawDamageOverlay's soft ramp)
  // T428: the darkening on its own (Ink & Vinyl uses it too, without the crush); true when it drew
  function darken(noRed){
    if(typeof _gameState==='undefined'||_gameState!=='game'||!p) return false;
    const j=jolt/JOLT_FR, dark=Math.min(0.94,CRUSH[hpPhase()].dark+j*0.2);
    if(dark<0.02&&j<=0) return false;
    ctx.save(); ctx.globalCompositeOperation='source-over';
    ctx.fillStyle='rgba(2,0,8,'+dark.toFixed(3)+')'; ctx.fillRect(0,0,W,H);
    const vg=ctx.createRadialGradient(W/2,H/2,H*0.25,W/2,H/2,H*0.8);   // closing-in edges
    vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(0,0,0,'+Math.min(0.9,dark*1.3).toFixed(3)+')');
    ctx.fillStyle=vg; ctx.fillRect(0,0,W,H);
    if(j>0&&!noRed){ ctx.fillStyle='rgba(200,10,40,'+(0.35*j).toFixed(3)+')'; ctx.fillRect(0,0,W,H); }
    ctx.restore();
    return true;
  }
  api.darkOverlay=function(){};     // no more damage darkening or crush (see drawDamageOverlay)
  // Paulo, Dec 4 (build 495 feedback): "ugly and pixelated when we're almost shut down. I don't want the music or
  // visuals bit crushed when we get damaged. Only slow and pitch down the music." The picture is no longer crushed,
  // torn or dimmed here: the dimming is the head light (mv2_light.js); the music slows through hurtRate().
  window.drawDamageOverlay=function(){
    const j=jolt/JOLT_FR;
    if(j>0&&typeof _gameState!=='undefined'&&_gameState==='game'){ ctx.save(); ctx.fillStyle='rgba(200,10,40,'+(0.22*j).toFixed(3)+')'; ctx.fillRect(0,0,W,H); ctx.restore(); }
    return;
    if(!darken()) return;
    // Paulo (Oct 21): only the world glitches — this runs after the world and before the
    // HUD, so the top and bottom bars stay readable; MIND is drawn again on top, clear
    // (his eye and cracked bulb show the damage instead, render.js drawHead)
    try{ crush(); }catch(e){}
    try{ redrawMind(); }catch(e){}
  };
  function redrawMind(){
    if(typeof drawCharacter!=='function'||!p) return;
    const B=window.MV_BETA;
    if(B&&B.inWater&&B.inWater(p.x+SW/2,p.y+FEET_OFF-50)) return;   // under water he stays under the water
    if(typeof _worldZoomBegin==='function') _worldZoomBegin();
    try{ drawCharacter(); } finally{ if(typeof _worldZoomEnd==='function') _worldZoomEnd(); }
  }
  function crush(){
    let ph=hpPhase(); if(jolt>0) ph=Math.max(1,ph-2);   // a hit crushes two phases deeper for a moment
    if(ph>=5) return;
    const c=CRUSH[ph], w=Math.max(16,Math.round(W/c.f)), h=Math.max(12,Math.round(H/c.f));
    // (build 494, perf) a hit jolts the crush two levels deeper and back, which changes this size: one work
    // canvas per size is kept (it used to be thrown away and rebuilt, and the GL canvas resized, on every jolt)
    const key=w+'x'+h; crushC=crushBySize.get(key);
    if(!crushC){ crushC=mk(w,h); crushC.g=crushC.getContext('2d'); crushBySize.set(key,crushC); }
    const g=crushC.g; g.imageSmoothingEnabled=true; g.clearRect(0,0,w,h); g.drawImage(cv,0,0,w,h);
    // Paulo, Nov 28 (build 473): "highest framerate as possible". The crush used to read the frame back
    // from the GPU (getImageData) every frame while he is hurt: ~25% of the frame in 1.3, the frame rate
    // fell exactly when he got hit. The same quantize + ordered dither now runs as a tiny WebGL pass on
    // the GPU (crushGL); the CPU loop stays as the fallback where WebGL is missing.
    const gl=crushGL(crushC,c.lv), out=gl||crushCPU(crushC,c.lv);
    ctx.save(); ctx.setTransform(1,0,0,1,0,0); ctx.globalCompositeOperation='copy'; ctx.imageSmoothingEnabled=false;
    if(gl) ctx.drawImage(gl,0,gl.height-h,w,h,0,0,W,H);   // the GL canvas only grows; the picture is its bottom-left w x h
    else ctx.drawImage(out,0,0,W,H);
    if(c.tear&&(jolt>0||Math.random()<c.tear*0.5)){                  // a torn signal: a few rows slip sideways
      ctx.globalCompositeOperation='source-over';
      for(let k=0;k<1+(c.tear*3|0);k++){ const y=Math.random()*H|0, hh=4+Math.random()*24|0, dx=(Math.random()-0.5)*40*c.tear|0; ctx.drawImage(cv,0,y,W,hh,dx,y,W,hh); }
    }
    ctx.restore();
  }
  const _draw=window.draw;
  window.draw=function(){
    baked=false; drawFr++; inFrame=(typeof _gameState!=='undefined'&&_gameState==='game');
    introTick();
    try{ return _draw.apply(this,arguments); }
    finally{ inFrame=false; if(MODES[mode]) try{ finish(); }catch(e){ console.warn('MV console pass',e); } try{ hitWatch(); }catch(e){} }
  };

  // ── power-on / stage-start transition ──────────────────────────
  let introT=0, lastKey='';
  function intro(){ introT=1; }
  function introTick(){
    const gs=typeof _gameState!=='undefined'?_gameState:'';
    const key=(gs==='game'?'game':'menu')+'|'+(window.MV_BETA&&MV_BETA.on?MV_BETA.stageId:'')+'|'+(typeof _zoneIdx!=='undefined'?_zoneIdx:'');
    if(key!==lastKey){ const was=lastKey; lastKey=key; if(gs==='game'||!was) intro(); }
    if(window.MV_BETA&&MV_BETA.trans){ introT=0; return; }    // the beta's travel runs its own
    if(introT>0){
      const k=Math.min(1,introT/36);                          // 0 → 1 over ~0.6 s
      if(mode==='snes'){ api.mosaic=1+Math.round((1-k)*15); api.fade=(1-k)*0.9; }
      else{ api.mosaic=1; api.fade=1-k; }
      introT++; if(introT>36){ introT=0; api.mosaic=1; api.fade=0; }
    }
  }

  // Labs keep the A/B/C strip under the picture. The live game sets those
  // in Options, so the strip is not drawn there.
  let bar=null;
  function syncUi(){
    if(!bar) return;
    bar.querySelectorAll('button[data-m]').forEach(b=>{ const on=b.dataset.m===mode; b.setAttribute('aria-pressed',on); b.style.background=on?'#2a1650':'#120a22'; b.style.color=on?'#ffe39a':'#9c8cc8'; b.style.borderColor=on?'#f0d070':'#3a2878'; });
  }
  function buildUi(){
    if(document.documentElement.classList.contains('phone-play')) return;
    if(document.querySelector('.mv-controls')||window.MV_BETA_START) return;
    const anchor=document.querySelector('.mv-room')||document.getElementById('gameWrap')||document.getElementById('c');
    if(!anchor||!anchor.parentNode) return;
    bar=document.createElement('div'); bar.className='mv-console-bar';
    bar.style.cssText='display:flex;gap:6px;justify-content:center;align-items:center;margin:8px auto 2px;font:700 11px/1 system-ui,sans-serif;letter-spacing:.12em;color:#7868a0';
    bar.innerHTML='<span>FILTER</span>'+cycleList().map(m=>'<button type="button" data-m="'+m+'" style="all:unset;cursor:pointer;padding:6px 10px;border-radius:8px;border:1px solid #3a2878">'+(LABELS[m]||m)+'</button>').join('');
    if(window.MV_TV){ bar.insertAdjacentHTML('beforeend','<span style="width:14px"></span><button type="button" class="mv-tvbtn" aria-pressed="'+MV_TV.on+'">'+(MV_TV.on?'CRT TV: ON':'CRT TV: OFF')+'</button>'); }
    bar.addEventListener('click',e=>{ const b=e.target.closest('button'); if(!b) return;
      if(b.classList.contains('mv-tvbtn')){ MV_TV.toggle(); const c=document.getElementById('c'); if(c&&c.focus) c.focus(); return; }
      api.set(b.dataset.m); const c=document.getElementById('c'); if(c&&c.focus) c.focus(); });
    anchor.parentNode.insertBefore(bar,anchor.nextSibling);
    syncUi();
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',buildUi); else buildUi();
})();

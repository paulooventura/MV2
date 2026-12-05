// Circle foe (Paulo, Dec 2026). A white ball with a red rim that goes black with a
// green rim as its HP falls. Three phases, fire pellets, and a shutdown that
// stays a basketball you can still push. Loaded after beta_enemies.js.
(function(){
  const B=window.MV_BETA; if(!B) return;
  const PELS=[];
  const LINES={
    ink:{
      mock:['OOPSIE! YOU OKAY?','TEE HEE, GOT YOU!','BONK! SORRY!'],
      miss:['HA HA, SO CLOSE!','NICE TRY, FRIEND!','I DUCKED!'],
      scare:['OH! YOU LOOK SERIOUS!','EEP!'],
      talk:['I\'M JUST A LITTLE BALL.','WANT TO PLAY?','I LIKE THIS SONG.'],
      dodge:['WOAH!','HEY!']
    },
    mid:{
      mock:['HA. STAY DOWN.','TOO SLOW, SPEAKER.','GOT YOU.'],
      miss:['HA! YOU MISSED.','SWING AGAIN.','NOT EVEN CLOSE.'],
      scare:['...OKAY.','I SEE THAT.'],
      talk:['STILL HERE.','COME ON, THEN.','YOUR MOVE.'],
      dodge:['WHOA.','HEY!']
    },
    gore:{
      mock:['EAT THE FLOOR.','HA. PATHETIC.','STAY DOWN, PLUG.'],
      miss:['YOU SWING LIKE A DEAD CORD.','MISSED, IDIOT.','TRY AIMING.'],
      scare:['OH YOU WANNA GO.','TRY IT.'],
      talk:['I\'LL BURN YOU DOWN.','COME CLOSER.','THIS ENDS BAD FOR YOU.'],
      dodge:['THE HELL?','WATCH IT.']
    }
  };
  function tone(){
    try{
      if(typeof window.MV_FOE_MOOD==='function'){ const m=MV_FOE_MOOD(); if(m==='gore') return 'gore'; if(m==='cute') return 'ink'; }
      if(window.MV_INK) return 'ink';
      if(window.MV_CONSOLE&&MV_CONSOLE.mode==='gore') return 'gore';
    }catch(e){}
    return 'mid';
  }
  function say(e,kind){
    const L=(LINES[tone()]||LINES.mid)[kind]||LINES.mid.talk;
    e._line=L[(e._ln=(e._ln|0)+1)%L.length];
    e._lineT=150;
  }
  function hero(){ try{ return (typeof p!=='undefined'&&p)?p:null; }catch(e){ return null; } }
  function centre(e){ return {x:e.x+e.w/2, y:e.y+e.h/2}; }
  function phaseOf(e){ const r=e.hp/(e.mhp||1); return r>2/3?1:r>1/3?2:3; }
  function threat(){
    const h=hero(); if(!h) return false;
    if(h.pCharging||h.pt>0) return true;
    if(h.laserCharging&&(h.laserCharge||0)>8) return true;
    return false;
  }
  function loadedPunch(){
    const h=hero(); if(!h) return false;
    let loadF=20;
    try{ if(typeof _heroPunch==='function') loadF=_heroPunch(h).loadF; }catch(e){}
    return (h.pCharge||0)>loadF||(h.pCd>4);
  }
  function overlap(e,a){
    if(!a) return false;
    const cx=e.x+e.w/2, cy=e.y+e.h/2;
    const ax=(a.x||0)+(a.w?a.w/2:16), ay=(a.y||0)+(a.h?a.h/2:28);
    return Math.hypot(cx-ax, cy-ay)<(e.w/2+18);
  }
  function circleDmg(dmg){
    const shot=window._shotHitNow;
    if(shot) return shot.charged?50:20;
    if(dmg>=48) return 50;
    const h=hero();
    const punching=!!(h&&(h.pt>0||h.pCharging));
    if(!punching&&dmg>=18&&dmg<=28) return 20;
    if(punching) return loadedPunch()?34:11.5;
    return dmg;
  }
  if(typeof window._damageEnemy==='function'&&!window._damageEnemy._circleMind){
    const real=window._damageEnemy;
    window._damageEnemy=function(e,dmg,fx,fy,kb){
      if(e&&e._ai==='circle'){
        if(!e.alive) return false;
        dmg=circleDmg(dmg);
        e._face='hit'; e._faceT=22;
      }
      const r=real.call(this,e,dmg,fx,fy,kb);
      if(e&&e._ai==='circle'&&!e.alive){ e._permOff=true; e._cDrive=''; e._cSt=''; e._face='dead'; }
      return r;
    };
    window._damageEnemy._circleMind=true;
  }
  if(B.energize&&!B.energize._circleMind){
    const en=B.energize;
    B.energize=function(e,why){
      if(e&&e._ai==='circle'){
        if(why==='tree'){
          if(!e.alive) return;
          e.hp=e.mhp; e._glowF=40; return;
        }
        if(why==='knowl'){
          let kind='seed', i;
          if(typeof KDROP!=='undefined'){
            const c=centre(e);
            for(i=0;i<KDROP.length;i++){
              const k=KDROP[i]; if(!k) continue;
              if(Math.hypot((k.x||0)-c.x,(k.y||0)-c.y)<46){ kind=k.kind||'seed'; break; }
            }
          }
          const add=(kind==='crystal'||kind==='echo')?50:10;
          if(!e.alive){ e.alive=true; e._permOff=false; e.hp=0; e.shutF=0; e._face=''; }
          e.hp=Math.min(e.mhp||50,(e.hp||0)+add);
          e._glowF=36;
          try{ if(typeof sfx==='function') sfx('knowl_pickup'); }catch(err){}
          return;
        }
      }
      return en.apply(this,arguments);
    };
    B.energize._circleMind=true;
  }
  function hurtHero(dmg,e){
    const h=hero(); if(!h||typeof applyPlayerHit!=='function') return;
    const c=centre(e);
    applyPlayerHit((h.x+16)-c.x, -2.2, dmg);
  }
  function deflectShots(e,dir){
    const c=centre(e);
    function kick(s){
      if(!s) return;
      if(Math.hypot((s.x||0)-c.x,(s.y||0)-c.y)>78) return;
      const sp=Math.hypot(s.vx||0,s.vy||0)||3;
      s.vx=dir*Math.abs(sp);
      s.vy=-Math.abs(s.vy||1.2);
    }
    try{ if(hero()&&hero().shots) hero().shots.forEach(kick); }catch(err){}
    if(typeof ESHOTS!=='undefined') ESHOTS.forEach(kick);
    for(let i=0;i<PELS.length;i++){ const s=PELS[i]; if(s.mode==='fly') kick(s); }
  }
  function doPush(e){
    const h=hero(); if(!h) return;
    const c=centre(e), dir=Math.sign((h.x+16)-c.x)||(e.dir||1);
    const dx=Math.abs((h.x+16)-c.x), dy=Math.abs((h.y+28)-c.y);
    if(dx<118&&dy<70){ h.vx=(h.vx||0)+dir*7.2; h.vy=Math.min(h.vy||0,-2.4); h.og=false; }
    deflectShots(e,dir);
    e._pushAt=(typeof fr!=='undefined'?fr:0)+220;
  }
  function spawnPellet(e){
    const h=hero(), c=centre(e);
    const dir=h&&h.x>=c.x?1:-1;
    const a=dir>0?-Math.PI/4:Math.PI+Math.PI/4;
    const sp=6.6;
    PELS.push({x:c.x+Math.cos(a)*e.w*0.4, y:c.y+Math.sin(a)*e.w*0.2, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp, mode:'fly', t:0, owner:e, flame:0, ash:0});
  }
  function burn(who){
    if(!who||(who._flameT||0)>0) return;
    who._flameT=180; who._flameN=0;
  }
  function burnStep(who){
    if(!who||!(who._flameT>0)) return;
    const age=180-who._flameT;
    if(age===0||age===60||age===120){
      if(who._ai||who._betaEnemy){
        if(who.alive&&typeof window._damageEnemy==='function'){
          const real=who._ai==='circle'?5:5;
          who.hp=Math.max(0,(who.hp||0)-real);
          who.hitF=8;
          if(who.hp<=0){ who.alive=false; if(who._ai==='circle') who._permOff=true; }
        }
      }else{
        who.hp=Math.max(0,(who.hp||0)-5);
        who.hitF=8; who.flashF=8;
      }
    }
    who._flameT--;
  }
  function solidAt(x,y){ return typeof gridWorldSolid==='function'&&gridWorldSolid(x,y); }
  function pelletTick(){
    for(let i=PELS.length-1;i>=0;i--){
      const s=PELS[i];
      if(s.mode==='ash'){ if(--s.ash<=0) PELS.splice(i,1); continue; }
      if(s.mode==='flame'){ if(--s.flame<=0){ s.mode='ash'; s.ash=600; } continue; }
      s.t++; s.vy=(s.vy||0)+0.16; s.x+=s.vx; s.y+=s.vy;
      if(s.t>100){ s.mode='ash'; s.ash=600; s.vx*=0.2; s.vy*=0.2; continue; }
      if(s.t<8) continue;
      let hit=false;
      const h=hero();
      if(h&&Math.hypot(s.x-(h.x+16), s.y-(h.y+30))<20){ burn(h); hit=true; }
      if(!hit&&typeof p2!=='undefined'&&p2&&!p2._netPuppet&&Math.hypot(s.x-(p2.x+16),s.y-(p2.y+30))<20){ burn(p2); hit=true; }
      if(!hit&&typeof ENEMS!=='undefined'){
        for(let k=0;k<ENEMS.length;k++){
          const e=ENEMS[k]; if(!e) continue;
          const rad=e===s.owner?e.w*0.42:e.w*0.55;
          if(Math.hypot(s.x-(e.x+e.w/2),s.y-(e.y+e.h/2))<rad){ burn(e); hit=true; break; }
        }
      }
      if(!hit&&typeof BWALLS!=='undefined'){
        for(let b=0;b<BWALLS.length;b++){
          const w=BWALLS[b]; if(!w||w.hp<=0) continue;
          if(s.x>w.x&&s.x<w.x+w.w&&s.y>w.y&&s.y<w.y+w.h){ burn(w); hit=true; break; }
        }
      }
      if(!hit&&solidAt(s.x,s.y)) hit=true;
      if(hit){ s.mode='flame'; s.flame=180; s.vx=0; s.vy=0; }
    }
  }
  function fieldPellets(){
    const h=hero(); if(!h) return;
    const pull=!!h.magOn, push=!!h.xlrOn;
    if(!pull&&!push) return;
    const sign=push?1:-1, ox=h.x+20, oy=h.y+28;
    for(let i=0;i<PELS.length;i++){
      const s=PELS[i]; if(s.mode!=='fly') continue;
      const dx=s.x-ox, dy=s.y-oy, d=Math.hypot(dx,dy)||1;
      if(d>170) continue;
      s.vx+=sign*(dx/d)*0.85; s.vy+=sign*(dy/d)*0.85;
    }
  }
  function prep(e){
    if(!e.alive){ e._cDrive=''; e._cSt=''; e._permOff=true; return; }
    e._cPhase=phaseOf(e);
    if((e._spinCd||0)>0) e._spinCd--;
    if(e._cSt==='wind') e._cDrive='wind';
    else if(e._cSt==='launch') e._cDrive='launch';
    else if(e._cSt==='dazzle') e._cDrive='dazzle';
    else e._cDrive='';
    const h=hero(); if(!h||e._cDrive) return;
    const c=centre(e), dx=Math.abs((h.x+16)-c.x), dy=Math.abs((h.y+28)-c.y);
    if(e._cPhase===1&&e.og&&threat()&&dx<150&&dy<90&&!(e._hopCd>0)){
      const away=h.x<c.x?1:-1;
      e._hop={n:0,dir:away}; e.vy=-6.4; e.vx=away*3.4; e.og=false; e._falling=true; e._hopCd=100;
      e._face='laugh'; e._faceT=36; say(e,'dodge');
    }else if(e._cPhase>=2&&e.og&&!(e._hopCd>0)&&dx<80&&dy<120){
      const dir=h.x>=c.x?1:-1;
      e._hop={n:0,dir:dir}; e.vy=-7.6; e.vx=dir*2.4; e.og=false; e._falling=true; e._hopCd=80; e._headAtk=1;
    }
    if(!e._cSt&&e._cPhase===3&&(e._spinCd||0)<=0&&dx<340){
      e._cSt='wind'; e._wind=42; e._cDrive='wind';
    }
  }
  function after(e){
    if(!e.alive){ e._permOff=true; e._cDrive=''; return; }
    const h=hero();
    if(e._cSt==='wind'){
      e._wind=(e._wind|0)-1;
      if(e._wind<=0){
        const dir=h&&h.x>=e.x?1:-1;
        e._cSt='launch'; e._lvx=dir*8.6; e._cDrive='launch'; e._launchT=50;
      }
    }else if(e._cSt==='launch'){
      e._launchT=(e._launchT|0)-1;
      if(e._cHitWall){ e._cHitWall=0; e._cSt='dazzle'; e._daz=120; e._stars=120; e._cDrive='dazzle'; e._face='hit'; e._faceT=120; }
      else if(h&&overlap(e,h)){
        hurtHero(20,e); say(e,'mock');
        const mE=6, mH=9.5;
        e.vx=-(e._lvx||0)*(mH/(mH+mE));
        e._cSt=''; e._cDrive=''; e._spinCd=220;
      }else if((e._launchT||0)<=0){ e._cSt=''; e._cDrive=''; e._spinCd=160; }
    }else if(e._cSt==='dazzle'){
      e._daz=(e._daz|0)-1; e._stars=Math.max(0,e._daz);
      if(e._daz<=0){ e._cSt=''; e._cDrive=''; e._pelletCd=0; e._volley=0; doPush(e); }
    }
    if(e._headAtk&&h&&(e.vy||0)>1.2&&overlap(e,h)){ hurtHero(15,e); e._headAtk=0; e.vy=-3.6; say(e,'mock'); }
    if(e.og) e._headAtk=0;
    if(e._faceT>0) e._faceT--; else if(e._face!=='dead') e._face='';
    if(threat()&&(e._face!=='hit')){ e._face='scare'; e._faceT=8; }
    const f=typeof fr!=='undefined'?fr:0;
    if(h&&h.pt>0){
      if(!e._whiffArm&&!overlap(e,h)){
        const c=centre(e), fx=h.fistWX||h.x+16, fy=h.fistWY||h.y+28;
        if(Math.hypot(fx-c.x,fy-c.y)<88){ e._whiffArm=1; e._face='laugh'; e._faceT=40; say(e,'miss'); }
      }
    }else e._whiffArm=0;
    if((e._lineT||0)>0) e._lineT--;
    if(e.aware&&f>(e._talkAt||0)){
      if(e._talkAt) say(e,'talk');
      e._talkAt=f+480+Math.floor(Math.random()*360);
    }
    if(e._cPhase===1&&e.aware&&!e._cSt&&h&&f>=(e._pushAt||0)){
      const c=centre(e);
      if(Math.abs((h.x+16)-c.x)<110&&Math.abs((h.y+28)-c.y)<64) doPush(e);
      else e._pushAt=f+30;
    }
    if(e._cSt==='dazzle'||e._cSt==='wind') return;
    if((e._pelletCd||0)>0) e._pelletCd--;
    else if(e.aware){ e._volley=3; e._pelletCd=600; e._nextPel=0; }
    if((e._volley||0)>0){
      if((e._nextPel||0)<=0){ spawnPellet(e); e._volley--; e._nextPel=20; }
      else e._nextPel--;
    }
  }
  function treeTop(){
    if(!B.decor) return;
    let tree=null;
    for(let i=0;i<B.decor.length;i++) if(B.decor[i]&&B.decor[i].kind==='tree'){ tree=B.decor[i]; break; }
    if(!tree||typeof T==='undefined') return;
    const tx=tree.x+T/2, ty=tree.y-200;
    function near(x,y){ return Math.hypot(x-tx,y-ty)<300; }
    const h=hero();
    if(h&&h.hp>0&&near(h.x+16,h.y+28)) h.hp=h.maxHp||h.hp;
    try{
      if(typeof p2!=='undefined'&&p2&&!p2._netPuppet&&p2.hp>0&&near(p2.x+16,p2.y+28)) p2.hp=p2.maxHp||p2.hp;
    }catch(e){}
    if(typeof ENEMS==='undefined') return;
    for(let i=0;i<ENEMS.length;i++){
      const e=ENEMS[i];
      if(!e||!e.alive) continue;
      if(near(e.x+e.w/2,e.y+e.h/2)) e.hp=e.mhp||e.hp;
    }
  }
  function knowlHero(){
    if(typeof KDROP==='undefined') return;
    const h=hero();
    for(let i=0;i<KDROP.length;i++){
      const k=KDROP[i];
      if(!k||k._carried||!(k._fly||k._moved)||(k._healCd||0)>0) continue;
      const add=(k.kind==='crystal'||k.kind==='echo')?50:10;
      const hit=(a)=>{
        if(!a||Math.hypot((k.x||0)-(a.x+16),(k.y||0)-(a.y+28))>28) return false;
        a.hp=Math.min(a.maxHp||a.hp||add,(a.hp||0)+add);
        k._healCd=50; k.vx=(k.vx||0)*-0.4; k.vy=-2;
        return true;
      };
      if(h&&hit(h)) continue;
      try{ if(typeof p2!=='undefined'&&p2&&!p2._netPuppet) hit(p2); }catch(e){}
    }
    for(let i=0;i<KDROP.length;i++) if(KDROP[i]&&KDROP[i]._healCd>0) KDROP[i]._healCd--;
  }
  if(B.enemyAITick&&!B.enemyAITick._circleMind){
    const tick=B.enemyAITick;
    B.enemyAITick=function(){
      if(typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length;i++) if(ENEMS[i]&&ENEMS[i]._ai==='circle') prep(ENEMS[i]);
      const r=tick.apply(this,arguments);
      if(typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length;i++) if(ENEMS[i]&&ENEMS[i]._ai==='circle') after(ENEMS[i]);
      pelletTick(); fieldPellets();
      const h=hero(); burnStep(h);
      try{ if(typeof p2!=='undefined'&&p2) burnStep(p2); }catch(e){}
      if(typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length;i++) burnStep(ENEMS[i]);
      if(typeof BWALLS!=='undefined') for(let i=0;i<BWALLS.length;i++) burnStep(BWALLS[i]);
      treeTop(); knowlHero();
      return r;
    };
    B.enemyAITick._circleMind=true;
  }
  function lerp(a,b,t){ return a+(b-a)*t; }
  function hex(c){ return '#'+[c[0]|0,c[1]|0,c[2]|0].map(function(n){ return n.toString(16).padStart(2,'0'); }).join(''); }
  function mix(a,b,t){ return [lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)]; }
  function face(e,s){
    const g=ctx;
    const mood=!e.alive?'dead':(e._faceT>0?e._face:'');
    const k=e.alive?Math.max(0,Math.min(1,1-e.hp/(e.mhp||1))):1;
    g.lineCap='round'; g.lineWidth=Math.max(2,s*0.07);
    g.strokeStyle=e.alive?hex(mix([150,40,36],[20,20,20],k)):'#3a3a3a';
    g.fillStyle=g.strokeStyle;
    if(mood==='dead'||!e.alive){
      g.beginPath(); g.moveTo(-s*0.22,-s*0.12); g.lineTo(-s*0.08,-s*0.28); g.moveTo(-s*0.22,-s*0.28); g.lineTo(-s*0.08,-s*0.12); g.stroke();
      g.beginPath(); g.moveTo(s*0.08,-s*0.12); g.lineTo(s*0.22,-s*0.28); g.moveTo(s*0.08,-s*0.28); g.lineTo(s*0.22,-s*0.12); g.stroke();
      g.beginPath(); g.arc(0,s*0.16,s*0.12,0.15*Math.PI,0.85*Math.PI); g.stroke();
      return;
    }
    const angry=k>0.55||e._cPhase===3;
    const scare=mood==='scare';
    const laugh=mood==='laugh';
    const hit=mood==='hit'||e._cSt==='dazzle';
    const ey=scare?-s*0.22:-s*0.16;
    if(hit){
      const spin=(e._stars||e._faceT||0)*0.3;
      g.save(); g.rotate(spin);
      g.beginPath(); g.arc(-s*0.16,ey,s*0.07,0,Math.PI*2); g.stroke();
      g.beginPath(); g.arc(s*0.16,ey,s*0.07,0,Math.PI*2); g.stroke();
      g.restore();
    }else if(angry){
      g.beginPath(); g.moveTo(-s*0.28,-s*0.30); g.lineTo(-s*0.06,-s*0.18); g.moveTo(s*0.28,-s*0.30); g.lineTo(s*0.06,-s*0.18); g.stroke();
      g.beginPath(); g.arc(-s*0.16,ey,s*0.045,0,Math.PI*2); g.arc(s*0.16,ey,s*0.045,0,Math.PI*2); g.fill();
    }else{
      g.beginPath(); g.arc(-s*0.16,ey,scare?s*0.07:s*0.05,0,Math.PI*2); g.arc(s*0.16,ey,scare?s*0.07:s*0.05,0,Math.PI*2); g.fill();
    }
    g.beginPath();
    if(laugh){ g.arc(0,s*0.08,s*0.14,0.1*Math.PI,0.9*Math.PI); }
    else if(scare){ g.arc(0,s*0.18,s*0.08,0,Math.PI*2); }
    else if(angry){ g.arc(0,s*0.22,s*0.12,1.15*Math.PI,1.85*Math.PI); }
    else { g.arc(0,s*0.1,s*0.12,0.15*Math.PI,0.85*Math.PI); }
    g.stroke();
  }
  function paint(e){
    if(typeof ctx==='undefined'||typeof sx!=='function') return;
    const k=e.alive?Math.max(0,Math.min(1,1-e.hp/(e.mhp||1))):1;
    const fill=e.alive?hex(mix([255,255,255],[12,12,12],k)):'#8a8a8a';
    const ink=e.alive?hex(mix([196,40,36],[40,170,70],k)):'#5c5c5c';
    const cx=sx(e.x+e.w/2), cy=sy(e.y+e.h/2), s=sw(e.w);
    ctx.save();
    ctx.translate(cx,cy);
    ctx.beginPath(); ctx.arc(0,0,s/2-0.5,0,Math.PI*2);
    ctx.fillStyle=fill; ctx.fill();
    ctx.lineWidth=Math.max(3,s*0.09); ctx.strokeStyle=ink; ctx.stroke();
    face(e,s);
    ctx.restore();
    if((e._stars||0)>0&&e._cSt==='dazzle'){
      ctx.save();
      for(let i=0;i<3;i++){
        const a=(e._stars*0.15)+i*2.1, x=cx+Math.cos(a)*s*0.85, y=cy-s*0.55+Math.sin(a)*s*0.25;
        ctx.fillStyle='#ffe14a'; ctx.beginPath(); ctx.arc(x,y,Math.max(2,s*0.08),0,Math.PI*2); ctx.fill();
      }
      ctx.restore();
    }
    if(e._line&&e._lineT>0){
      const x=cx, y=cy-s*0.85-sw(16);
      ctx.save();
      ctx.fillStyle='rgba(255,252,245,0.94)'; ctx.strokeStyle='#1a120c'; ctx.lineWidth=2;
      ctx.font=Math.round(Math.max(10,sw(11)))+'px "MV Pixel", monospace';
      const w=Math.min(sw(168),ctx.measureText(e._line).width+sw(14));
      ctx.beginPath(); ctx.roundRect?ctx.roundRect(x-w/2,y-sw(12),w,sw(18),4):ctx.rect(x-w/2,y-sw(12),w,sw(18));
      ctx.fill(); ctx.stroke();
      ctx.fillStyle='#1a120c'; ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.fillText(e._line,x,y-sw(2));
      ctx.restore();
    }
  }
  let drawn=-1;
  function paintPels(){
    const f=typeof fr!=='undefined'?fr:0;
    if(drawn===f) return; drawn=f;
    if(typeof ctx==='undefined'||typeof sx!=='function') return;
    for(let i=0;i<PELS.length;i++){
      const s=PELS[i], x=sx(s.x), y=sy(s.y);
      if(s.mode==='flame'||(s.mode==='fly'&&s.t<80)){
        ctx.fillStyle=s.mode==='flame'?'#ff6a1a':'#ffb020';
        ctx.beginPath(); ctx.arc(x,y,sw(s.mode==='flame'?7:5),0,Math.PI*2); ctx.fill();
        ctx.fillStyle='rgba(255,220,80,0.8)'; ctx.beginPath(); ctx.arc(x,y-sw(2),sw(2.2),0,Math.PI*2); ctx.fill();
      }else{
        ctx.fillStyle='#6a6a6e'; ctx.beginPath(); ctx.arc(x,y,sw(3),0,Math.PI*2); ctx.fill();
      }
    }
    const h=hero();
    if(h&&h._flameT>0){ ctx.fillStyle='rgba(255,90,20,0.75)'; ctx.beginPath(); ctx.arc(sx(h.x+16),sy(h.y+24),sw(10),0,Math.PI*2); ctx.fill(); }
  }
  if(typeof window.drawEnemy==='function'&&!window.drawEnemy._circleMind){
    const draw=window.drawEnemy;
    window.drawEnemy=function(e){
      const r=draw.apply(this,arguments);
      if(e&&e._ai==='circle') paint(e);
      try{ paintPels(); }catch(err){}
      return r;
    };
    window.drawEnemy._circleMind=true;
  }
  window.MV_CIRCLE={pellets:PELS, phase:phaseOf, tone:tone};
})();

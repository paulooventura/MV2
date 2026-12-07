// TrynGlow, foe B (Paulo, Dec 7 2026). Stumble, pellets from the lifted
// lower node, a phase-Y rope, rare comments, and knowl heals.
// Specials 11 and 12 are blank on purpose.
(function(){
  const B=window.MV_BETA; if(!B||typeof B.mkAiEnemy!=='function') return;
  const PELS=[];
  const LINES={
    ink:{
      mock:['OOPS! YOU OKAY?','BONK! SORRY, FRIEND!','I GOT YOU. TEE HEE.'],
      miss:['HA HA, SO CLOSE!','I DUCKED!','NICE TRY!'],
      dodge:['WOAH!','HEY, NICE MOVE!'],
      talk:['I LIKE THIS SONG.','WANT TO PLAY?','COME ON, THEN.'],
      scare:['OH! YOU LOOK SERIOUS!','EEP!']
    },
    mid:{
      mock:['HA. STAY DOWN.','TOO SLOW.','GOT YOU.'],
      miss:['HA! YOU MISSED.','NOT EVEN CLOSE.','SWING AGAIN.'],
      dodge:['WHOA.','HEY!'],
      talk:['STILL HERE.','YOUR MOVE.','COME CLOSER.'],
      scare:['...OKAY.','I SEE THAT.']
    },
    gore:{
      mock:['EAT THE FLOOR.','HA. PATHETIC.','STAY DOWN, PLUG.'],
      miss:['YOU SWING LIKE A DEAD CORD.','MISSED, IDIOT.','TRY AIMING.'],
      dodge:['THE HELL?','WATCH IT.'],
      talk:['I WILL CRACK YOU.','COME CLOSER.','THIS ENDS BAD FOR YOU.'],
      scare:['OH YOU WANNA GO.','TRY IT.']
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
    const f=typeof fr!=='undefined'?fr:0;
    if(kind!=='talk'&&(e._sayAt||0)>f) return;
    const L=(LINES[tone()]||LINES.mid)[kind]||LINES.mid.talk;
    e._line=L[(e._ln=(e._ln|0)+1)%L.length];
    e._lineT=120;
    e._sayAt=f+90;
    if(kind==='miss'){ e._face='laugh'; e._faceT=36; }
    else if(kind==='dodge'){ e._face='scare'; e._faceT=28; }
    else if(kind==='mock'){ e._face='laugh'; e._faceT=32; }
  }
  const mk=B.mkAiEnemy;
  B.mkAiEnemy=function(ai,cx,feet,opts){
    const e=mk(ai,cx,feet,opts);
    if(!e||ai!=='tri') return e;
    const w=60, h=52;
    e.w=w; e.h=h;
    e.x=Math.round(cx-w/2); e.y=Math.round(feet-h); e.baseY=e.y;
    e.hp=180; e.mhp=180;
    e._tryn=1; e._name='TrynGlow'; e._mood='curious'; e._mat='cement';
    e._cPhase=1; e._phaseName='X';
    return e;
  };
  const dmg0=window._damageEnemy;
  if(typeof dmg0==='function'&&!dmg0._tryn){
    window._damageEnemy=function(e,amount,fx,fy,kb){
      if(e&&e._tryn&&e.alive){
        const shot=window._shotHitNow;
        if(shot) amount=shot.charged?48:18;
        else if(window._trynPunch) amount=window._trynPunch==='charged'?20:9;
        e._face='hit'; e._faceT=16;
      }
      const r=dmg0.call(this,e,amount,fx,fy,kb);
      if(e&&e._tryn&&!e.alive){ e._face='dead'; e._lineT=0; e._rca=null; e._trynAway=0; }
      return r;
    };
    window._damageEnemy._tryn=true;
  }
  function hero(){ try{ return (typeof p!=='undefined'&&p)?p:null; }catch(e){ return null; } }
  function solidAt(x,y){ return typeof gridWorldSolid==='function'&&gridWorldSolid(x,y); }
  function blocked(x0,y0,x1,y1){
    const n=Math.ceil(Math.hypot(x1-x0,y1-y0)/8)||1;
    for(let i=1;i<n;i++){ if(solidAt(x0+(x1-x0)*i/n,y0+(y1-y0)*i/n)) return true; }
    return false;
  }
  function phaseOf(e){ const r=(e.hp||0)/(e.mhp||1); return r>2/3?1:r>1/3?2:3; }
  function nodeTip(e,side){
    const ang=e.ang||0, cOff=e.h/6, lift=e._lift||0;
    const lx=side===0?0:side*e.w/2;
    const ly=side===0?-e.h/2:e.h/2;
    const py=ly-cOff;
    const rx=lx*Math.cos(ang)-py*Math.sin(ang);
    const ry=lx*Math.sin(ang)+py*Math.cos(ang);
    return {x:e.x+e.w/2+rx, y:e.y+e.h/2+cOff-lift+ry};
  }
  function spawnPellet(e,tip,h){
    const dx=(h.x+16)-tip.x, dy=(h.y+28)-tip.y, d=Math.hypot(dx,dy)||1;
    const sp=6.4;
    PELS.push({x:tip.x,y:tip.y,vx:dx/d*sp,vy:dy/d*sp-0.6,t:0,owner:e,heat:1,r:12,rest:0,cool:{}});
    const f=typeof fr!=='undefined'?fr:0;
    if(!(e._volleyUntil>f)) e._volleyUntil=f+300;
  }
  function hurtBurn(who){
    if(!who||(who._trynBurn||0)>0) return;
    who._trynBurn=260; who._trynBurnN=0;
  }
  function burnTick(who){
    if(!who||!(who._trynBurn>0)) return;
    const age=260-who._trynBurn;
    if((age===0||age===80||age===160)&&who._trynBurnN!==age){
      who._trynBurnN=age;
      if(who===hero()&&typeof applyPlayerHit==='function') applyPlayerHit(0,-0.6,10);
      else if(who._ai||who._betaEnemy){
        if(who.alive){ who.hp=Math.max(0,(who.hp||0)-10); who.hitF=8; if(who.hp<=0){ who.alive=false; who._face='dead'; } }
      }else{
        who.hp=Math.max(0,(who.hp||0)-10);
        who.flashF=8;
      }
    }
    who._trynBurn--;
  }
  const PEL_R=12;
  function movePellet(s){
    const dist=Math.hypot(s.vx||0,s.vy||0);
    const n=Math.max(1,Math.ceil(dist/6));
    const sx=(s.vx||0)/n, sy=(s.vy||0)/n;
    for(let k=0;k<n;k++){
      const nx=s.x+sx;
      if(sx&&solidAt(nx+Math.sign(sx)*PEL_R,s.y)){ s.vx=-(s.vx||0)*0.32; break; }
      s.x=nx;
      const ny=s.y+sy, down=sy>=0;
      if(solidAt(s.x,ny+(down?PEL_R:-PEL_R))){
        if(down){ let g=0; while(solidAt(s.x,s.y+PEL_R)&&g++<16) s.y-=1; s.vy=(s.vy>2.2)?-s.vy*0.28:0; s.vx*=0.9; s.ground=1; }
        else s.vy=Math.abs(s.vy||0)*0.3;
        break;
      }
      s.y=ny; s.ground=0;
    }
  }
  function pelletHits(s,a,rad){
    if(!a) return false;
    const ax=(a.x||0)+(a.w?a.w/2:16), ay=(a.y||0)+(a.h?a.h/2:28);
    return Math.hypot(s.x-ax,s.y-ay)<PEL_R+rad;
  }
  function pelletTick(){
    const h=hero();
    for(let i=PELS.length-1;i>=0;i--){
      const s=PELS[i];
      s.t=(s.t||0)+1;
      if(s.pop){ s.pop++; if(s.pop>16) PELS.splice(i,1); continue; }
      const hot=s.t<300;
      s.heat=hot?Math.max(0.08,1-s.t/300):0;
      if(s.t>=300+1800){ s.pop=1; s.vx=0; s.vy=0; continue; }
      if(s.y>8000){ PELS.splice(i,1); continue; }
      if(hot||Math.hypot(s.vx||0,s.vy||0)>1.2) s.vy=(s.vy||0)+0.24;
      movePellet(s);
      if(hot&&s.ground&&Math.hypot(s.vx||0,s.vy||0)>0.4){ s.trail=s.trail||[]; s.trail.push({x:s.x,y:s.y,life:36}); if(s.trail.length>18) s.trail.shift(); }
      if(!hot&&h&&pelletHits(s,h,18)){
        const hx=h.x+16, hy=h.y+24, dx=s.x-hx, dy=s.y-hy, d=Math.hypot(dx,dy)||1;
        const push=Math.hypot(h.vx||0,h.vy||0);
        s.vx=dx/d*(2.1+push*0.5); s.vy=dy/d*1.6-1.1; s.ground=false;
      }
      if(!hot&&typeof ENEMS!=='undefined'){
        for(let k=0;k<ENEMS.length;k++){
          const e=ENEMS[k]; if(!e||e===s.owner) continue;
          if(!pelletHits(s,e,(e.w||24)*0.35)) continue;
          const dx=s.x-(e.x+e.w/2), dy=s.y-(e.y+e.h/2), d=Math.hypot(dx,dy)||1;
          s.vx=dx/d*2.2; s.vy=dy/d*1.4-0.8; s.ground=false; break;
        }
      }
      if(!hot&&s.ground&&Math.hypot(s.vx||0,s.vy||0)<1.1){ s.vx=0; s.vy=0; }
      if(s.trail) for(let q=s.trail.length-1;q>=0;q--){ if(--s.trail[q].life<=0) s.trail.splice(q,1); }
      const speed=Math.hypot(s.vx||0,s.vy||0);
      const canHurt=hot||speed>5.5;
      if(canHurt&&s.t>6&&h&&pelletHits(s,h,16)){
        if(hot) hurtBurn(h); else if(typeof applyPlayerHit==='function') applyPlayerHit(Math.sign(s.vx||1)*2,-0.4,8);
        s.vx*=-0.35; s.vy=-Math.abs(s.vy||1)*0.35;
        if(s.owner&&s.owner.alive) say(s.owner,'mock');
      }else if(s.t>10&&h&&!s._dodged&&Math.hypot(s.x-(h.x+16),s.y-(h.y+28))<48&&Math.abs(h.vy||0)>1.2){
        s._dodged=1; if(s.owner&&s.owner.alive) say(s.owner,'dodge');
      }
      if(canHurt&&typeof ENEMS!=='undefined'){
        for(let k=0;k<ENEMS.length;k++){
          const e=ENEMS[k]; if(!e||e===s.owner||!e.alive) continue;
          if(pelletHits(s,e,e.w*0.3)){ if(hot) hurtBurn(e); else if(typeof _damageEnemy==='function') _damageEnemy(e,8,s.x,s.y,0.3); s.vx*=-0.3; break; }
        }
      }
    }
    if(h){
      const pull=!!h.magOn, push=!!h.xlrOn;
      if(pull||push){
        const sign=push?1:-1, ox=h.x+20, oy=h.y+28;
        for(let i=0;i<PELS.length;i++){
          const s=PELS[i], dx=s.x-ox, dy=s.y-oy, d=Math.hypot(dx,dy)||1;
          if(d>170||blocked(ox,oy,s.x,s.y)) continue;
          s.vx+=sign*(dx/d)*0.42; s.vy+=sign*(dy/d)*0.42;
        }
      }
    }
  }
  function boxOk(bw){
    if(!bw||bw.hp<=0||bw._carried) return false;
    if(bw.only==='pull') return true;
    if(bw.cube&&!bw.only) return true;
    return false;
  }
  function ropeThink(e){
    if(e._cPhase<2||e._rca||e.tumble||!e.alive) return;
    const f=typeof fr!=='undefined'?fr:0;
    if((e._ropeCd||0)>f) return;
    const h=hero(); if(!h) return;
    const tip=nodeTip(e,0);
    let box=null, bd=220;
    if(typeof BWALLS!=='undefined'){
      for(let i=0;i<BWALLS.length;i++){
        const bw=BWALLS[i]; if(!boxOk(bw)) continue;
        const x=bw.x+bw.w/2, y=bw.y+bw.h/2, d=Math.hypot(x-tip.x,y-tip.y);
        if(d<bd&&!blocked(tip.x,tip.y,x,y)){ bd=d; box=bw; }
      }
    }
    const hx=h.x+16, hy=h.y+28, hd=Math.hypot(hx-tip.x,hy-tip.y);
    if(box){
      const x=box.x+box.w/2, y=box.y+box.h/2;
      const d=Math.hypot(x-tip.x,y-tip.y)||1;
      e._rca={st:'fly',x:tip.x,y:tip.y,vx:(x-tip.x)/d*11,vy:(y-tip.y)/d*11,box:box,t:0};
    }else if(hd<300&&!blocked(tip.x,tip.y,hx,hy)){
      const d=hd||1;
      e._rca={st:'fly',x:tip.x,y:tip.y,vx:(hx-tip.x)/d*11,vy:(hy-tip.y)/d*11,hero:1,t:0};
    }
  }
  function ropeStep(e){
    const r=e._rca; if(!r||!e.alive){ e._rca=null; return; }
    r.t=(r.t||0)+1;
    const tip=nodeTip(e,0);
    if(r.st==='fly'){
      const nx=r.x+r.vx, ny=r.y+r.vy;
      if(solidAt(nx,ny)||r.t>48){ e._rca=null; e._ropeCd=(typeof fr!=='undefined'?fr:0)+120; return; }
      r.x=nx; r.y=ny;
      if(r.box&&boxOk(r.box)&&Math.hypot(r.x-(r.box.x+r.box.w/2),r.y-(r.box.y+r.box.h/2))<18){ r.st='hold'; r.t=0; }
      else if(r.hero){
        const h=hero();
        if(h&&Math.hypot(r.x-(h.x+16),r.y-(h.y+28))<18){ r.st='yank'; r.t=0; }
      }
      return;
    }
    if(r.st==='hold'&&r.box){
      r.x=r.box.x+r.box.w/2; r.y=r.box.y+r.box.h/2;
      if(blocked(tip.x,tip.y,r.x,r.y)){ e._rca=null; return; }
      if(r.t>8){
        const h=hero(); if(!h||typeof B.throwCube!=='function'){ e._rca=null; return; }
        const dx=(h.x+16)-r.x, dy=(h.y+28)-r.y, d=Math.hypot(dx,dy)||1;
        const m=B.weightOf?B.weightOf('cube',r.box):3;
        const sp=10*(3/Math.max(1.2,m));
        B.throwCube(r.box,dx/d*sp,dy/d*sp-1.2);
        r.box._trynWatch=(typeof fr!=='undefined'?fr:0)+50;
        r.box._trynHit=0;
        e._rca=null; e._ropeCd=(typeof fr!=='undefined'?fr:0)+300;
      }
      return;
    }
    if(r.st==='yank'){
      const h=hero();
      if(!h){ e._rca=null; return; }
      r.x=h.x+16; r.y=h.y+28;
      if(blocked(tip.x,tip.y,r.x,r.y)){ e._rca=null; e._ropeCd=(typeof fr!=='undefined'?fr:0)+80; return; }
      const dx=(e.x+e.w/2)-r.x, dy=(e.y+e.h/2)-r.y, d=Math.hypot(dx,dy)||1;
      h.vx=(h.vx||0)+(dx/d)*1.15; h.vy=(h.vy||0)+(dy/d)*0.55; h.og=false;
      if(r.t>16){
        e._yankUntil=(typeof fr!=='undefined'?fr:0)+40;
        if(typeof B.startTumble==='function') B.startTumble(e,dx<0?-1:1,true);
        e._rca=null; e._ropeCd=(typeof fr!=='undefined'?fr:0)+320;
      }
    }
  }
  function watchBoxes(){
    if(typeof BWALLS==='undefined') return;
    const h=hero(), f=typeof fr!=='undefined'?fr:0;
    if(!h) return;
    for(let i=0;i<BWALLS.length;i++){
      const bw=BWALLS[i];
      if(!bw||!bw._trynWatch||bw._trynHit||f>bw._trynWatch) continue;
      const sp=Math.hypot(bw.vx||0,bw.vy||0);
      const hit=Math.abs((bw.x+bw.w/2)-(h.x+16))<bw.w*0.6+14 && Math.abs((bw.y+bw.h/2)-(h.y+28))<bw.h*0.6+16;
      if(hit&&sp>4.8&&typeof applyPlayerHit==='function'){
        bw._trynHit=1;
        applyPlayerHit((bw.vx||0)*1.6,(bw.vy||0)*0.8-2,50);
      }
    }
  }
  function squash(e){
    const f=typeof fr!=='undefined'?fr:0;
    if(!(e._yankUntil>f)||!e.tumble) return;
    const h=hero(); if(!h) return;
    const hit=Math.abs((e.x+e.w/2)-(h.x+16))<e.w*0.55 && Math.abs((e.y+e.h/2)-(h.y+28))<e.h*0.7;
    if(hit&&!e._squashed&&typeof applyPlayerHit==='function'){
      e._squashed=1; e._yankUntil=0;
      const dir=Math.sign((h.x+16)-(e.x+e.w/2))||1;
      applyPlayerHit(dir*8,-3.2,50);
      say(e,'mock');
    }
  }
  function prep(e){
    if(!e._tryn) return;
    if(!e.alive){ e._face='dead'; e._trynAway=0; e._trynFire=0; return; }
    e._cPhase=phaseOf(e);
    e._phaseName=e._cPhase===1?'X':e._cPhase===2?'Y':'Z';
    const h=hero(), f=typeof fr!=='undefined'?fr:0;
    if((e._lineT||0)>0) e._lineT--;
    if(e._faceT>0) e._faceT--; else if(e._face==='hit'||e._face==='laugh'||e._face==='talk') e._face='';
    if(!h){ e._trynAway=0; e._trynFire=0; return; }
    const dx=(h.x+16)-(e.x+e.w/2), dy=(h.y+28)-(e.y+e.h/2), dist=Math.hypot(dx,dy);
    const see=!blocked(e.x+e.w/2,e.y+e.h/2,h.x+16,h.y+28);
    if(e.aware&&!e._saw){ e._saw=1; }
    if(!e.aware) e._saw=0;
    if(h.pt>0&&dist>e.w*0.7){
      const fx=h.fistWX||h.x+16, fy=h.fistWY||h.y+28;
      if(!e._whiff&&Math.hypot(fx-(e.x+e.w/2),fy-(e.y+e.h/2))<100){ e._whiff=1; say(e,'miss'); }
    }else e._whiff=0;
    if(e.aware&&f>(e._talkAt||0)){
      if(e._talkAt) say(e,'talk');
      e._talkAt=f+720+((Math.random()*380)|0);
    }
    if(e._volleyUntil&&f>e._volleyUntil){
      const gap=e._cPhase===1?420:e._cPhase===2?240:140;
      e._nextVolley=f+gap; e._volleyUntil=0;
    }
    if(e.tumble) return;
    const melee=dist<e.w*0.85&&Math.abs(dy)<e.h;
    const inVolley=(e._volleyUntil||0)>f;
    const canStart=f>=(e._nextVolley||0);
    const charging=(h.pCharging&&(h.pCharge||0)>8)||(h.laserCharging&&(h.laserCharge||0)>8);
    e._trynAway=0; e._trynFire=0;
    if(see&&e.og&&!e._rca){
      if(melee&&!inVolley) e._trynAway=0;
      else if(inVolley||(canStart&&dist>68)){ e._trynAway=1; e._trynFire=1; }
      else if(e._cPhase===1&&charging&&dist<190) e._trynAway=1;
    }
  }
  function after(e){
    if(!e._tryn||!e.alive) return;
    if(e.tumble&&e._trynFire&&!e.tumble._pel&&(e._lift||0)>e.h*0.11){
      const side=-e.tumble.dir||-(e.dir||1);
      const tip=nodeTip(e,side<0?-1:1);
      const h=hero();
      if(h&&!blocked(tip.x,tip.y,h.x+16,h.y+28)){
        spawnPellet(e,tip,h);
        e.tumble._pel=1;
      }
    }
    ropeThink(e);
    ropeStep(e);
    squash(e);
    if(!e.tumble) e._squashed=0;
  }
  function nearestKnowl(e){
    if(typeof KDROP==='undefined') return null;
    const cx=e.x+e.w/2, cy=e.y+e.h/2;
    let best=null, bd=52;
    for(let i=0;i<KDROP.length;i++){
      const k=KDROP[i]; if(!k||k._carried) continue;
      const d=Math.hypot((k.x||0)-cx,(k.y||0)-cy);
      if(d<bd){ bd=d; best=k; }
    }
    return best;
  }
  function homeKnowl(k){
    if(!k||!k._home) return;
    k.x=k.ox=k._home.x; k.y=k.oy=k._home.y;
    k._anchored=true; k._fly=false; k._moved=false; k.got=false; k._carried=false;
    k.vx=k.vy=0; k.spin=0; k.rot=0; k._rest=0;
  }
  if(B.energize&&!B.energize._tryn){
    const en=B.energize;
    B.energize=function(e,why){
      if(why==='knowl'&&e&&!e._shorted){
        const k=nearestKnowl(e);
        if(k){
          const add=(k.kind==='crystal'||k.kind==='echo')?50:10;
          if(!e.alive){ e.alive=true; e.hp=0; e.shutF=0; e._face=''; e._mindOff=null; }
          e.hp=Math.min(e.mhp||50,(e.hp||0)+add);
          e._glowF=36; e._knowlCd=90;
          homeKnowl(k);
          try{ if(typeof sfx==='function') sfx('knowl_pickup'); }catch(err){}
          return;
        }
      }
      return en.apply(this,arguments);
    };
    B.energize._tryn=true;
  }
  if(B.enemyAITick&&!B.enemyAITick._tryn){
    const tick=B.enemyAITick;
    B.enemyAITick=function(){
      if(typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length;i++) if(ENEMS[i]&&ENEMS[i]._tryn) prep(ENEMS[i]);
      const r=tick.apply(this,arguments);
      if(typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length;i++) if(ENEMS[i]&&ENEMS[i]._tryn) after(ENEMS[i]);
      pelletTick(); watchBoxes();
      burnTick(hero());
      try{ if(typeof p2!=='undefined'&&p2) burnTick(p2); }catch(e){}
      if(typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length;i++) burnTick(ENEMS[i]);
      return r;
    };
    B.enemyAITick._tryn=true;
  }
  function flame(x,y,ang,len,hot){
    if(hot<0.04||typeof ctx==='undefined') return;
    const f=typeof fr!=='undefined'?fr:0;
    const wob=Math.sin(f*0.5+x)*0.7;
    const nx=Math.cos(ang), ny=Math.sin(ang), px=-ny, py=nx;
    const L=len*(0.65+0.35*hot);
    const w=Math.max(2,L*0.42);
    ctx.beginPath();
    ctx.moveTo(x+px*w,y+py*w);
    ctx.quadraticCurveTo(x+nx*L*0.5+px*wob*8,y+ny*L*0.45+py*wob*8,x+nx*L,y+ny*L);
    ctx.quadraticCurveTo(x+nx*L*0.5-px*wob*8,y+ny*L*0.45-py*wob*8,x-px*w,y-py*w);
    ctx.fillStyle='rgba(255,90,16,'+(0.55*hot)+')'; ctx.fill();
    ctx.beginPath(); ctx.arc(x,y,Math.max(3,w*0.55),0,Math.PI*2);
    ctx.fillStyle='rgba(255,220,140,'+(0.8*hot)+')'; ctx.fill();
  }
  function paintPellet(s){
    const x=sx(s.x), y=sy(s.y), r=sw(s.r||12);
    if(s.pop){
      const k=s.pop/16;
      ctx.strokeStyle='rgba(186,196,206,'+(1-k)+')'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(x,y,r*(1+k*2.4),0,Math.PI*2); ctx.stroke();
      return;
    }
    if(s.trail){
      for(let i=0;i<s.trail.length;i++){
        const m=s.trail[i], a=Math.max(0,m.life/36);
        ctx.fillStyle='rgba(255,110,24,'+(0.4*a)+')';
        ctx.beginPath(); ctx.ellipse(sx(m.x),sy(m.y)+sw(5),sw(8*a+2),sw(3),0,0,Math.PI*2); ctx.fill();
      }
    }
    const hot=s.heat==null?1:s.heat;
    if(hot>0.04){
      const trail=Math.atan2(-(s.vy||0),-(s.vx||0.01));
      const tall=6+hot*30;
      for(let i=0;i<4;i++) flame(x,y,-Math.PI/2+i*0.22-0.3,sw(tall*(1-i*0.16)),hot*(1-i*0.14));
      if(Math.hypot(s.vx||0,s.vy||0)>0.6) flame(x,y,trail,sw(tall*0.7),hot*0.8);
    }
    const g=ctx.createRadialGradient(x-r*0.35,y-r*0.35,r*0.08,x,y,r);
    if(hot>0.04){ g.addColorStop(0,'#fff1c4'); g.addColorStop(0.45,'#ff7a18'); g.addColorStop(1,'#4a1008'); }
    else { g.addColorStop(0,'#f7f9fc'); g.addColorStop(0.42,'#9aa4b0'); g.addColorStop(1,'#242b32'); }
    ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  }
  function paintLine(e){
    if(!e._line||!(e._lineT>0)||typeof ctx==='undefined') return;
    const x=sx(e.x+e.w/2), y=sy(e.y)-sw(18);
    ctx.save();
    ctx.font=Math.round(Math.max(11,sw(13)))+'px "MV Pixel", monospace';
    const w=Math.min(sw(180),ctx.measureText(e._line).width+sw(16));
    ctx.fillStyle='rgba(255,252,245,0.94)'; ctx.strokeStyle='#1a120c'; ctx.lineWidth=2;
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(x-w/2,y-sw(14),w,sw(20),4); else ctx.rect(x-w/2,y-sw(14),w,sw(20));
    ctx.fill(); ctx.stroke();
    ctx.fillStyle='#1a120c'; ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(e._line,x,y-sw(3));
    ctx.restore();
  }
  function paintRope(e){
    const r=e._rca; if(!r||typeof ctx==='undefined') return;
    const a=nodeTip(e,0);
    ctx.save(); ctx.lineCap='round';
    ctx.strokeStyle='#141414'; ctx.lineWidth=5;
    ctx.beginPath(); ctx.moveTo(sx(a.x),sy(a.y)); ctx.lineTo(sx(r.x),sy(r.y)); ctx.stroke();
    ctx.strokeStyle='#b7bcc4'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(sx(a.x),sy(a.y)); ctx.lineTo(sx(r.x),sy(r.y)); ctx.stroke();
    ctx.restore();
  }
  let drawn=-1;
  function paintWorld(){
    const f=typeof fr!=='undefined'?fr:0;
    if(drawn===f||typeof ctx==='undefined'||typeof sx!=='function') return;
    drawn=f;
    for(let i=0;i<PELS.length;i++) paintPellet(PELS[i]);
    if(typeof ENEMS!=='undefined') for(let i=0;i<ENEMS.length;i++) if(ENEMS[i]&&ENEMS[i]._tryn) paintRope(ENEMS[i]);
  }
  if(typeof window.drawEnemy==='function'&&!window.drawEnemy._tryn){
    const draw=window.drawEnemy;
    window.drawEnemy=function(e){
      const r=draw.apply(this,arguments);
      if(e&&e._tryn) paintLine(e);
      try{ paintWorld(); }catch(err){}
      return r;
    };
    window.drawEnemy._tryn=true;
  }
  window.MV_TRYN={pellets:PELS};
})();

// ============================================================
//  beta_mirror.js — enemy D, the player mirror (Paulo, Oct 21)
//
//  Looks like MIND but menacing (his hat and speaker body, a red wheel and a
//  red, pulsing eye), carries the same four jacks and does what MIND does:
//  punches, TRS shots, the RCA rope, XLR and MAG, jumps. It is the old rival
//  AI (enemies.js _updateMindEnemy) with stage rules on top:
//   - it hunts only once it has seen MIND ('!'), loses him after a while
//     out of sight ('?') and goes back to patrolling its stretch;
//   - it shuts down like the other enemies (greyed out, no sign): back up in about two seconds,
//     off for good after three shutdowns, or at once in water;
//   - it never spawns minions (the old rival did).
// ============================================================
(function(){
  'use strict';
  const B=window.MV_BETA; if(!B) return;
  const T=32, LOSE_FR=110, REBOOT_MS=700, DOWNS=3;

  B.mkMirror=function(cx,feet,range){
    const e=_mkMindEnemy('square',cx,feet,{campaignAi:true, kit:[0,1,2,3], mn:Math.floor(cx-range), mx:Math.floor(cx+range)});
    e.mirror=true; e._awdjooKeep=true; e._betaEnemy='mirror';
    e.minionCd=1e9; e._downs=0; e._seenT=0; e.aware=false; e.mark=null;
    return e;
  };

  // Paulo, Dec 4: a defeated mirror leaves no item crate behind
  const _dropE=window._dropEnemyItems;
  if(typeof _dropE==='function') window._dropEnemyItems=function(e){ if(e&&e.mirror){ e._held=[]; e.item=-1; e.xlrOn=false; e.magOn=false; if(e.hook) e.hook.st='idle'; return; } return _dropE.apply(this,arguments); };

  // no minions from the mirror
  const _spawn=window._tickRivalMinionSpawn;
  if(typeof _spawn==='function') window._tickRivalMinionSpawn=function(e){ if(e&&e.mirror) return; return _spawn.apply(this,arguments); };

  // sees MIND: on screen and a clear line between them
  function sees(e){
    if(window.MV_LIFT&&MV_LIFT.sealed) return false;       // shut in an elevator: out of sight (build 360)
    if(e&&e._inCab) return false;
    if(typeof _enemyLineClear==='function'&&!_enemyLineClear(e)) return false;
    const vx0=typeof _rcamX==='number'?_rcamX:camX, vy0=typeof _rcamY==='number'?_rcamY:camY;
    const vw=typeof camViewW==='function'?camViewW():W, vh=typeof camViewH==='function'?camViewH():H;
    return e.x+e.w>vx0-T&&e.x<vx0+vw+T&&e.y+e.h>vy0-T&&e.y<vy0+vh+T;
  }
  // The D room is a short floor with rock on the left. A patrol bound that
  // runs into that rock plants D inside the wall, and walking into it
  // spits MIND out the far side, into the shaft.
  function bodyClear(e,x){
    if(typeof gridWorldSolid!=='function') return true;
    const y1=e.y+14, y2=e.y+Math.min(e.h*0.5,52);
    return !gridWorldSolid(x+10,y1)&&!gridWorldSolid(x+e.w-10,y1)&&!gridWorldSolid(x+e.w*0.5,y2);
  }
  function floorUnder(e,x){
    if(typeof gridWorldSolid!=='function') return true;
    const feet=e.y+(typeof FEET_OFF==='number'?FEET_OFF:e.h-6), cx=x+e.w*0.5;
    return gridWorldSolid(cx,feet+8)||gridWorldSolid(cx,feet+22);
  }
  function fitMirror(e){
    if(typeof gridWorldSolid!=='function') return;
    if(typeof _gridReady==='function'&&!_gridReady()) return;
    if(e._spawnX==null) e._spawnX=e.x;
    if(!e._fit){
      let L=e.mn, R=e.mx, g=0;
      while(g++<64&&L<e._spawnX&&(!bodyClear(e,L)||!floorUnder(e,L))) L+=8;
      g=0;
      while(g++<64&&R>e._spawnX+e.w&&(!bodyClear(e,R-e.w)||!floorUnder(e,R-e.w))) R-=8;
      if(R<L+e.w+8) R=L+e.w+8;
      e.mn=L; e.mx=R; e._fit=true;
    }
    if(!bodyClear(e,e.x)||!floorUnder(e,e.x)){
      let best=null, bd=1e9;
      for(let x=e.mn;x<=e.mx-e.w;x+=4){
        if(!bodyClear(e,x)||!floorUnder(e,x)) continue;
        const d=Math.abs(x-e._spawnX); if(d<bd){ bd=d; best=x; }
      }
      if(best!=null){ e.x=best; e.vx=0; }
    }else e.x=Math.max(e.mn,Math.min(e.mx-e.w,e.x));
  }
  // patrol only: walk its stretch, no items, no chasing
  function patrol(e){
    const ex0=e.x;
    e.xlrOn=false; e.magOn=false; if(e.hook) e.hook.st='idle';
    if(Math.abs(e.vx||0)<0.12) e.vx=(e.spd||1)*(e.dir||1)*0.8;
    if(e.x<=e.mn||e.x+e.w>=e.mx){ e.dir=-(e.dir||1); e.vx=(e.spd||1)*e.dir*0.8; }
    // Paulo, Nov 12: "enemies glitching when we get in the elevator (looping their movement)". The two D's
    // on 1.3 share a floor; shut in a car MIND is out of sight, both go back to patrolling, walk into each
    // other and push forever (1-3 px back and forth). A foe in the way, or no headway, turns it around.
    { const d=e.dir||1; let blocked=(e._stuckF|0)>=10;
      if(!blocked) for(const o of ENEMS){ if(!o||o===e||o._betaHeld||(o.alive===false&&!o.mind)) continue;
        const gap=d>0?o.x-(e.x+e.w):e.x-(o.x+(o.w||32)); if(gap>-e.w*0.5&&gap<4&&Math.abs((o.y+(o.h||32))-(e.y+e.h))<48){ blocked=true; break; } }
      if(blocked){ e.dir=-d; e.vx=(e.spd||1)*e.dir*0.8; e._stuckF=0; B.mirrorTurns=(B.mirrorTurns|0)+1; } }
    e.fc=e.vx>0; e.aimDX+=((e.fc?1:-1)-e.aimDX)*0.1; e.aimDY*=0.9;
    e.pupilX+=((e.fc?3:-3)-e.pupilX)*0.1; e.pupilY*=0.9;
    if(e.og&&typeof _enemyNeedStepJump==='function'&&_enemyNeedStepJump(e)&&typeof _enemyStartJump==='function') _enemyStartJump(e,18);
    if((e.jf||0)>0){ e.vy=Math.max((e.vy||0)-(typeof JHH==='undefined'?0.4:JHH),typeof JMX==='undefined'?-11:JMX); e.jf--; }
    e.vy=Math.min((e.vy||0)+GRAV*0.55,11);
    _applyMindEnemyPhysics(e);
    e.x=Math.max(e.mn,Math.min(e.mx-e.w,e.x));
    e._stuckF=Math.abs(e.x-ex0)<0.05?(e._stuckF|0)+1:0;
    if(e.og){ const edx=e.x-ex0; if(Math.abs(edx)>=0.01) e.wheelAngle=(e.wheelAngle||0)+edx/WHEEL_R; }
    e._armPose=computeConnectorArmPose(e);
  }
  const _upd=window._updateMindEnemy;
  if(typeof _upd==='function') window._updateMindEnemy=function(e){
    if(!B.on||!e||!e.mirror) return _upd.apply(this,arguments);
    fitMirror(e);
    if(sees(e)){
      e._seenT=LOSE_FR;
      if(!e.aware){ e.aware=true; e.mark={c:'!',t:0}; try{ sfxAt(e,'enemy_alert'); }catch(_e){} }
    }else if(e._seenT>0&&--e._seenT===0&&e.aware){
      e.aware=false; e.mark={c:'?',t:0}; try{ sfxAt(e,'enemy_huh'); }catch(_e){}
    }
    window._mirrorActing=e;
    try{ if(e.aware) return _upd.apply(this,arguments); patrol(e); } finally{ window._mirrorActing=null; }
  };

  // Paulo (Oct 21): when D hits MIND, the jack he has in hand is knocked loose. It
  // flies off and lies there like an item out of a crate; until he picks it up again
  // he can't use it (it's gone from the top bar too).
  const _hit=window.applyPlayerHit;
  if(typeof _hit==='function') window.applyPlayerHit=function(){
    const src=window._mirrorActing||(window._hitShotSrc&&window._hitShotSrc.mirror?window._hitShotSrc:null);
    const hp0=p?p.hp:0, inv0=p?(p.inv||0):0;
    const r=_hit.apply(this,arguments);
    // Paulo, Dec 4: D no longer knocks our jack loose (too hard to beat); only a shock drops the item (beta_items shockDrop)
    void hp0; void inv0; void src;
    return r;
  };
  let lastKnock=-999, lastLevel=null;
  const lost=new Set();                                   // knocked loose and not picked up yet
  // leaving or restarting the stage with a jack still lying there gives it back
  // (the loose one goes with the old stage)
  function lostTick(){
    for(const i of [...lost]) if(_itemUnlocked(i)) lost.delete(i);
    if(B.level!==lastLevel){ if(lastLevel) for(const i of lost) _unlockedMask|=ITEM_UNLOCK_BITS[i]; lost.clear(); lastLevel=B.level; }
  }
  function knockItem(e){
    if(fr-lastKnock<90) return;
    const idx=typeof ITEM!=='undefined'?ITEM:-1;
    if(idx<0||idx>3||typeof _itemUnlocked!=='function'||!_itemUnlocked(idx)) return;
    if(typeof ITEM_UNLOCK_BITS==='undefined'||typeof ITEM_DROPS==='undefined') return;
    lastKnock=fr;
    if(idx===1&&p.hook&&p.hook.st!=='idle'&&typeof _detachPlayerRope==='function') _detachPlayerRope(p.hook);
    p.xlrOn=false; p.magOn=false; p.laserCharging=false; p.laserCharge=0;
    _unlockedMask&=~ITEM_UNLOCK_BITS[idx];
    const enh=typeof _itemEnhanced!=='undefined'&&!!_itemEnhanced[idx];
    // hold the next jack he still has (top bar order), or nothing
    let next=-1; for(const i of [2,1,0,3]) if(_itemUnlocked(i)){ next=i; break; }
    ITEM=next;
    // T490 (Paulo, Nov 12): the knocked-loose jack used to land between MIND and D, where it caught the
    // lasers shot at D. Now it arcs over D and lands on D's far side (behind him), out of the line of fire.
    const cx=p.x+SW/2, cy=p.y+FEET_OFF-50, dir=Math.sign((e.x+(e.w||SW)/2)-cx)||1;
    const d={item:idx, enhanced:enh, x:cx-16, y:cy-16, w:32, h:32, got:false, bob:0, _knocked:true,
      _box:{hp:0, broken:true, shake:0, glow:0, item:{x:cx, y:cy, vx:dir*(6.5+Math.random()*1.5), vy:-9, rot:0, vr:dir*0.3, og:false, noPick:45}}};
    ITEM_DROPS.push(d); lost.add(idx);
    try{ sfxAt(e,'item_clink'); sfxAt(e,'enemy_alert'); }catch(_e){}
    for(let k=0;k<12;k++){ const a=Math.random()*Math.PI*2; PFXS.push({x:cx,y:cy,vx:Math.cos(a)*3,vy:Math.sin(a)*3-1,life:16,maxLife:16,r:2,col:'#ffd070'}); }
    const names=['TRS','RCA','XLR','MEG'];
    if(typeof uiShowToast==='function') uiShowToast('D KNOCKED YOUR '+names[idx]+' LOOSE - GRAB IT BACK!');
  }

  // shutdowns: quick reboot, three strikes, water is final
  B.mirrorTick=function(){
    if(!B.on) return;
    if(typeof ITEM_UNLOCK_BITS!=='undefined') lostTick();
    for(const e of ENEMS){
      if(!e.mirror) continue;
      if(e.mark&&++e.mark.t>60) e.mark=null;
      if(e._wasAlive&&!e.alive){ e._downs++; e.aware=false; e._seenT=0; if(e._downs>=DOWNS) e._stayDown=true; }
      if(e._permOff) e._stayDown=true;
      if(e._mindOff==='cooldown') e._cooldownEnd=Math.min(e._cooldownEnd||0,Date.now()+REBOOT_MS);
      e._wasAlive=e.alive;
    }
  };

  // the '!' / '?' over its head
  const _draw=window.drawMindEnemy;
  // Shut down it just goes grey, like the other enemies (Paulo, Oct 21: no OFF sign over its head)
  if(typeof _draw==='function') window.drawMindEnemy=function(e){
    if(!e||!e.mirror) return _draw.apply(this,arguments);
    const off=!e.alive;
    const MIR=window.__MV_MIRROR_IMG||(window.__MV_MIRROR_IMG=(()=>{ const im=new Image(); im.src='assets/foes/foe-d-mirror.png'; return im; })());
    if(MIR.complete && MIR.naturalWidth){
      // Build 595: the still picture moves again like the old code rival: it leans into its
      // roll, bobs over the wheel, lunges on a punch, and its wheel spins with the ground it covers.
      ctx.save();
      if(off) ctx.globalAlpha*=0.55;
      const x=sx(e.x), y=sy(e.y), w=sw(typeof SW!=='undefined'?SW:64), h=sw(typeof SH!=='undefined'?SH:96);
      const dir=e.fc?1:-1, vx=off?0:(e.vx||0), rolling=!off&&e.og&&Math.abs(vx)>0.3;
      const lean=off?0:Math.max(-0.16,Math.min(0.16,vx*0.025+(e.og?0:(e.vy||0)*-0.006*dir)));
      const bob=rolling?Math.round(Math.abs(Math.sin((e.wheelAngle||0)*1.5))*2):0;
      const lunge=(!off&&(e.pt||0)>0)?Math.round(6*Math.sin((e.pt/7)*Math.PI)):0;
      ctx.translate(Math.round(x+w/2+dir*lunge), Math.round(y+h));        // pivot: where the wheel meets the floor
      ctx.rotate(lean);
      ctx.translate(0,-bob);
      if(!(e.fc)) ctx.scale(-1,1);
      const sm=ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled=false;
      ctx.drawImage(MIR, -w/2, -h, w, h);
      ctx.imageSmoothingEnabled=sm;
      if(!off){                                                           // the wheel (art rows 80-96) turns
        const wa=(e.wheelAngle||0)*(e.fc?1:-1), rx=w*13/64, ry=h*7/96, wy=-h*8/96;
        ctx.strokeStyle='#9aa0ad'; ctx.lineWidth=Math.max(1,sw(1.5)); ctx.beginPath();
        for(let i=0;i<3;i++){ const a=wa+i*Math.PI/3, c=Math.cos(a), s2=Math.sin(a); ctx.moveTo(-c*rx*0.8,wy-s2*ry*0.8); ctx.lineTo(c*rx*0.8,wy+s2*ry*0.8); }
        ctx.stroke();
      }
      ctx.restore();
      if(B.drawEnemyMark&&e.mark) B.drawEnemyMark({mark:e.mark, alive:e.alive, x:e.x, y:e.y+(typeof FEET_OFF!=='undefined'?FEET_OFF:88)-(typeof STAND_H!=='undefined'?STAND_H:70)-(typeof WHEEL_R!=='undefined'?WHEEL_R:20)-30, w:typeof SW!=='undefined'?SW:64});
      return;
    }
    // T490 (Paulo, Nov 11): no hat (only Mind has the wide brim) and a black / chrome look
    window._mirrorHat=false; window._mirrorDraw=true; window._mirrorOff=off; window._mindOffNoLabel=off; window._hatDirOverride=e.fc?1:-1;
    ctx.save();
    // (build 410, frame rate) no canvas filter: a filter on every frame was the elevator area's slowdown (a D by the
    // right elevator, shut down). Off, it's just drawn faded and dark (its palette is black / chrome already).
    if(off) ctx.globalAlpha*=0.55;
    try{ _draw.apply(this,arguments); } finally{ ctx.restore(); window._mirrorHat=false; window._mirrorDraw=false; window._mirrorOff=false; window._mindOffNoLabel=false; window._hatDirOverride=0; }
    if(B.drawEnemyMark&&e.mark) B.drawEnemyMark({mark:e.mark, alive:e.alive, x:e.x, y:e.y+FEET_OFF-STAND_H-WHEEL_R-30, w:SW});
  };
})();

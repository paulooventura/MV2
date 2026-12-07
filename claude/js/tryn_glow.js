// TrynGlow, foe B (Paulo, Dec 7 2026). The triangle. Twice foe A's size,
// solid cement, curious, stumbles. Full spec: HOMEBASE staging/briefs/tryn-glow-2026-12-07.md
// This file stamps identity, weight, and the four hero hits. Pellets, the RCA
// rope, and the two blank specials are not in this build.
(function(){
  const B=window.MV_BETA; if(!B||typeof B.mkAiEnemy!=='function') return;
  const mk=B.mkAiEnemy;
  B.mkAiEnemy=function(ai,cx,feet,opts){
    const e=mk(ai,cx,feet,opts);
    if(!e||ai!=='tri') return e;
    const w=60, h=52;
    e.w=w; e.h=h;
    e.x=Math.round(cx-w/2); e.y=Math.round(feet-h); e.baseY=e.y;
    e.hp=180; e.mhp=180;
    e._foe='tryn'; e._name='TrynGlow'; e._mood='curious'; e._mat='cement';
    e._cPhase=1; e._phaseName='X';
    return e;
  };
  if(typeof B.weightOf==='function'){
    const wof=B.weightOf;
    B.weightOf=function(kind,ref){
      const n=wof(kind,ref);
      if(kind==='enemy'&&ref&&ref._foe==='tryn') return Math.round(n*1.8*10)/10;
      return n;
    };
  }
  const dmg=window._damageEnemy;
  if(typeof dmg==='function'){
    window._damageEnemy=function(e,amount,fx,fy,kb){
      if(e&&e._foe==='tryn'&&e.alive){
        const shot=window._shotHitNow;
        if(shot) amount=shot.charged?48:18;
        else if(window._trynPunch) amount=window._trynPunch==='charged'?20:9;
        e._face='hit'; e._faceT=16;
      }
      return dmg.call(this,e,amount,fx,fy,kb);
    };
  }
})();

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
    for(let i=0;i<PELS.length;i++) kick(PELS[i]);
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
    PELS.push({x:c.x+Math.cos(a)*e.w*0.4, y:c.y+Math.sin(a)*e.w*0.2, vx:Math.cos(a)*sp, vy:Math.sin(a)*sp, t:0, owner:e, heat:1, ground:0, rest:0, cool:{}});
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
  const PEL_R=6;
  function solidAt(x,y){ return typeof gridWorldSolid==='function'&&gridWorldSolid(x,y); }
  // A pellet is a solid ball for its whole life. A hit knocks it off the shape
  // it met; it keeps falling, cools, sits on the floor, then goes out.
  function bodyNormal(s, part, sh){
    if(part&&part.k==='c'){
      const nx=s.x-part.x, ny=s.y-part.y, d=Math.hypot(nx,ny)||0.001;
      return {nx:nx/d, ny:ny/d, pen:Math.max(0.8,(part.r||0)+PEL_R-d)};
    }
    if(part&&part.v){
      const v=part.v;
      let best=1e12, px=s.x, py=s.y;
      for(let i=0,j=v.length-1;i<v.length;j=i++){
        const ax=v[j][0], ay=v[j][1], bx=v[i][0], by=v[i][1];
        const dx=bx-ax, dy=by-ay, L2=dx*dx+dy*dy||1;
        let t=((s.x-ax)*dx+(s.y-ay)*dy)/L2;
        if(t<0) t=0; else if(t>1) t=1;
        const qx=ax+dx*t, qy=ay+dy*t, ddx=s.x-qx, ddy=s.y-qy, d2=ddx*ddx+ddy*ddy;
        if(d2<best){ best=d2; px=qx; py=qy; }
      }
      const d=Math.sqrt(best)||0.001;
      let nx=(s.x-px)/d, ny=(s.y-py)/d;
      const inside=window.MV_SHAPES&&MV_SHAPES.hitPoint&&MV_SHAPES.hitPoint([part],s.x,s.y);
      if(inside){ nx=-nx; ny=-ny; }
      return {nx, ny, pen:inside?d+PEL_R:Math.max(0.8,PEL_R-d)};
    }
    const b=sh&&window.MV_SHAPES?MV_SHAPES.bounds(sh):null;
    const cx=b?b.x+b.w/2:s.x-(s.vx||1), cy=b?b.y+b.h/2:s.y-(s.vy||1);
    const nx=s.x-cx, ny=s.y-cy, d=Math.hypot(nx,ny)||1;
    return {nx:nx/d, ny:ny/d, pen:PEL_R};
  }
  function bounceOff(s, part, sh){
    const n=bodyNormal(s, part, sh);
    s.x+=n.nx*(n.pen+0.6); s.y+=n.ny*(n.pen+0.6);
    const vn=s.vx*n.nx+s.vy*n.ny;
    if(vn<0){ s.vx-=1.62*vn*n.nx; s.vy-=1.62*vn*n.ny; }
    s.struck=1; s.ground=0; s.rest=0;
  }
  function shapeHit(sh, s){
    const S=window.MV_SHAPES;
    if(!S||!sh) return null;
    return S.hit(sh,[{k:'c',x:s.x,y:s.y,r:PEL_R}]);
  }
  function scorch(s, id, who){
    s.cool=s.cool||{};
    if((s.cool[id]||0)>0) return;
    s.cool[id]=18;
    burn(who);
  }
  function strike(s){
    if(s.t<8) return;
    const S=window.MV_SHAPES;
    const h=hero();
    if(h&&isFinite(h.x)&&h.x>-9000){
      const sh=S&&S.of?S.of(h):null;
      const hit=shapeHit(sh,s);
      if(hit){ bounceOff(s,hit.a,sh); scorch(s,'h',h); return; }
      if(!sh&&Math.hypot(s.x-(h.x+16),s.y-(h.y+30))<20){
        bounceOff(s,{k:'c',x:h.x+16,y:h.y+30,r:16},null); scorch(s,'h',h); return;
      }
    }
    if(typeof p2!=='undefined'&&p2&&!p2._netPuppet&&isFinite(p2.x)){
      const sh=S&&S.of?S.of(p2):null;
      const hit=shapeHit(sh,s);
      if(hit){ bounceOff(s,hit.a,sh); scorch(s,'p2',p2); return; }
      if(!sh&&Math.hypot(s.x-(p2.x+16),s.y-(p2.y+30))<20){
        bounceOff(s,{k:'c',x:p2.x+16,y:p2.y+30,r:16},null); scorch(s,'p2',p2); return;
      }
    }
    if(typeof ENEMS!=='undefined'){
      for(let k=0;k<ENEMS.length;k++){
        const e=ENEMS[k]; if(!e||(e===s.owner&&s.t<14)) continue;
        const sh=S&&S.of?S.of(e):null;
        const hit=shapeHit(sh,s);
        if(hit){ bounceOff(s,hit.a,sh); scorch(s,'e'+k,e); return; }
        const rad=e===s.owner?e.w*0.42:e.w*0.55;
        if(!sh&&Math.hypot(s.x-(e.x+e.w/2),s.y-(e.y+e.h/2))<rad){
          bounceOff(s,{k:'c',x:e.x+e.w/2,y:e.y+e.h/2,r:rad},null); scorch(s,'e'+k,e); return;
        }
      }
    }
    if(typeof BWALLS!=='undefined'){
      for(let b=0;b<BWALLS.length;b++){
        const w=BWALLS[b]; if(!w||w.hp<=0) continue;
        const key=S&&S.bwKey?S.bwKey(w):null;
        const rect={x:w.x,y:w.y,w:w.w,h:w.h};
        const sh=S&&key&&S.objShape?S.objShape(key,rect):[{k:'p',v:[[w.x,w.y],[w.x+w.w,w.y],[w.x+w.w,w.y+w.h],[w.x,w.y+w.h]]}];
        const hit=shapeHit(sh,s);
        if(hit){ bounceOff(s,hit.a,sh); scorch(s,'w'+b,w); return; }
      }
    }
  }
  function movePellet(s){
    const dist=Math.hypot(s.vx||0,s.vy||0);
    const n=Math.max(1,Math.ceil(dist/6));
    const sx=(s.vx||0)/n, sy=(s.vy||0)/n;
    s.ground=0;
    for(let k=0;k<n;k++){
      const nx=s.x+sx;
      if(sx&&(solidAt(nx+Math.sign(sx)*PEL_R,s.y)||solidAt(nx,s.y))){ s.vx=-(s.vx||0)*0.62; break; }
      s.x=nx;
      const ny=s.y+sy, down=sy>=0, lead=ny+(down?PEL_R:-PEL_R);
      if(solidAt(s.x,lead)||solidAt(s.x,ny)){
        if(down){
          let g=0; while(solidAt(s.x,s.y+PEL_R)&&g++<20) s.y-=1;
          const impact=s.vy||0;
          s.vy=impact>1.35?-impact*0.5:0;
          s.vx=(s.vx||0)*0.9;
          s.ground=1;
        }else s.vy=Math.abs(s.vy||0)*0.35;
        break;
      }
      s.y=ny;
    }
    if(solidAt(s.x,s.y)){
      let g=0; while(solidAt(s.x,s.y)&&g++<24) s.y-=2;
      if((s.vy||0)>0) s.vy=0;
      s.ground=1;
    }
    if(s.ground&&Math.abs(s.vx||0)<0.18) s.vx=0;
  }
  function pelletTick(){
    for(let i=PELS.length-1;i>=0;i--){
      const s=PELS[i];
      s.t=(s.t||0)+1;
      if(s.heat==null) s.heat=1;
      s.heat=Math.max(0,s.heat-((s.struck||s.ground)?0.008:0.003));
      if(s.cool) for(const id in s.cool){ s.cool[id]--; if(s.cool[id]<=0) delete s.cool[id]; }
      if(s.y>8000||s.t>900){ PELS.splice(i,1); continue; }
      s.vy=(s.vy||0)+0.22;
      movePellet(s);
      strike(s);
      if(s.ground&&s.heat<=0&&Math.abs(s.vx||0)<0.4&&Math.abs(s.vy||0)<0.4){
        s.rest=(s.rest||0)+1;
        if(s.rest>140) PELS.splice(i,1);
      }else s.rest=0;
    }
  }
  function fieldPellets(){
    const h=hero(); if(!h) return;
    const pull=!!h.magOn, push=!!h.xlrOn;
    if(!pull&&!push) return;
    const sign=push?1:-1, ox=h.x+20, oy=h.y+28;
    for(let i=0;i<PELS.length;i++){
      const s=PELS[i];
      const dx=s.x-ox, dy=s.y-oy, d=Math.hypot(dx,dy)||1;
      if(d>170) continue;
      s.vx+=sign*(dx/d)*0.85; s.vy+=sign*(dy/d)*0.85;
      s.rest=0;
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
  function paint(e){
    if(typeof ctx==='undefined'||typeof sx!=='function') return;
    const cx=sx(e.x+e.w/2), cy=sy(e.y+e.h/2), s=sw(e.w);
    // The body and the ink face are the foe's own drawing. This only adds the
    // stars and the line, which the old sprite does not have.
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
      const heat=s.heat==null?1:s.heat;
      const fade=(s.rest||0)>60?Math.max(0,1-((s.rest||0)-60)/80):1;
      const r=sw(6);
      const lit=(window.MV_LIGHT&&MV_LIGHT.sample)?MV_LIGHT.sample(x,y):{x:-0.3,y:-0.7,lum:0.8};
      const gr=ctx.createRadialGradient(x+lit.x*r*0.45,y+lit.y*r*0.45,r*0.1,x,y,r);
      if(heat<=0.08){ gr.addColorStop(0,'#d0d0d4'); gr.addColorStop(1,'#3a3a40'); }
      else if(heat>0.45){ gr.addColorStop(0,'#fff6d0'); gr.addColorStop(0.45,'#ff7a18'); gr.addColorStop(1,'#6a1408'); }
      else { gr.addColorStop(0,'#ffe0a0'); gr.addColorStop(0.5,'#c45a12'); gr.addColorStop(1,'#3a140c'); }
      ctx.save(); ctx.globalAlpha=fade;
      ctx.fillStyle=gr; ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
      ctx.restore();
      if(heat>0.2&&window.MV_LIGHT) MV_LIGHT.extra.push({x:x,y:y,f:0.9*heat,R:sw(78),warm:1});
    }
    const h=hero();
    if(h&&h._flameT>0){
      const x=sx(h.x+16), y=sy(h.y+18), R=sw(12);
      const g=ctx.createRadialGradient(x,y-R*0.3,1,x,y,R);
      g.addColorStop(0,'rgba(255,230,140,0.9)'); g.addColorStop(0.5,'rgba(255,90,20,0.55)'); g.addColorStop(1,'rgba(255,40,0,0)');
      ctx.fillStyle=g; ctx.beginPath(); ctx.arc(x,y,R,0,Math.PI*2); ctx.fill();
    }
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

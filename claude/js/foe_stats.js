// Foe stats Paulo edits in foe-editor.html (assets/catalog/foe-stats.json): energy (hp), size and how hard each foe hits the
// heroes. Applied when a foe is made (hp + size, kept on its feet and centre) and whenever it hurts a hero (MV_FD scales the
// damage). No file / no entry for a foe = the game exactly as before. Shared with the editor so both agree on the defaults.
(function(){
  const DEFAULTS={
    circle:{name:'A · Circle',  hp:50,  w:30,  h:30},
    tri:   {name:'B · Triangle',hp:50,  w:74,  h:64},
    square:{name:'C · Square',  hp:50,  w:80,  h:80},
    eye:   {name:'E · The Eye', hp:30,  w:110, h:114},
    cube:  {name:'F · The Cube',hp:90,  w:122, h:122},
    boss:  {name:'Heptagon boss',hp:360,w:112, h:112}
  };
  const LIM={hp:[1,9998],w:[8,400],h:[8,400],dmg:[0,500]};
  let CFG=null;
  function load(){
    if(CFG) return CFG; CFG={};
    try{ const x=new XMLHttpRequest(); x.open('GET','assets/catalog/foe-stats.json?t='+Date.now(),false); x.send();
      if(x.status===200){ const j=JSON.parse(x.responseText); if(j&&j.foes) CFG=clean(j.foes); } }catch(e){}
    return CFG;
  }
  function clean(foes){
    const out={};
    for(const k of Object.keys(DEFAULTS)){
      const s=foes&&foes[k]; if(!s||typeof s!=='object') continue;
      const o={};
      for(const f of ['hp','w','h','dmg']){ const v=Number(s[f]); if(isFinite(v)){ o[f]=Math.round(Math.max(LIM[f][0],Math.min(LIM[f][1],v))); } }
      if(Object.keys(o).length) out[k]=o;
    }
    return out;
  }
  function get(k){ const d=DEFAULTS[k]; if(!d) return null; const c=load()[k]||{}; return {hp:c.hp!=null?c.hp:d.hp, w:c.w!=null?c.w:d.w, h:c.h!=null?c.h:d.h, dmg:c.dmg!=null?c.dmg:100}; }
  // fit a freshly made foe: its energy and size (centre and feet stay where the level put it)
  function fit(e,k){
    try{
      const c=load()[k]; if(!c||!e) return e;
      if(c.w!=null&&c.w!==e.w){ e.x=Math.round(e.x+(e.w-c.w)/2); if(e.homeX!=null&&k!=='boss') e.homeX=e.x; e.w=c.w; }
      if(c.h!=null&&c.h!==e.h){ const dy=e.h-c.h; e.y=Math.round(e.y+dy); if(e.baseY!=null) e.baseY+=dy; if(e.homeY!=null) e.homeY+=dy; e.h=c.h; }
      if(c.hp!=null){ e.hp=e.mhp=c.hp; }
    }catch(er){ console.warn('foe stats',er); }
    return e;
  }
  // damage a foe of kind k deals to a hero, after Paulo's percent
  window.MV_FD=function(k,n){ const c=load()[k]; if(!c||c.dmg==null||c.dmg===100) return n; return Math.max(0,Math.round(n*c.dmg/100)); };
  window.MV_FOESTATS={DEFAULTS,LIM,clean,get,fit,load};
  const B=window.MV_BETA;
  if(B&&B.mkAiEnemy){ const mk=B.mkAiEnemy; B.mkAiEnemy=function(ai){ const e=mk.apply(this,arguments); return DEFAULTS[ai]?fit(e,ai):e; }; }
})();

// ============================================================
//  mv2_liquids.js — Liquids Engine, milestone 1: the material registry
//  Paulo, Dec 4 2026. Data only: no solver here, no behaviour change.
//  water / blood / ink are profiles. The water grid (beta_water.js), the blood
//  spray (beta_gore.js) and ink read their numbers from here as they migrate.
//  Spec: docs/liquids-spec (MV2_Liquids_Engine_Project), plan in AUDIT-AND-PLAN.md.
// ============================================================
(function(root){
  'use strict';
  const FIELDS={                       // name -> [type, min, max]
    density:['number',0.1,20],         // relative to water = 1
    viscosity:['number',0,1],          // 0 thin .. 1 syrup (flow damping)
    surfaceTension:['number',0,1],     // how fast a surface levels and how round a drop stays
    drag:['number',0,1],               // pull on bodies moving through it
    evaporate:['number',0,1],          // thin film loss per second
    stain:['number',0,1],              // how much it leaves on surfaces it touches
    sprayCount:['number',0,4],         // droplet multiplier (scaled down on slow devices)
    waveDamping:['number',0.5,0.999],  // surface wave speed kept per step (lower = settles faster)
    waveViscosity:['number',0,0.5],    // neighbours drag each other's wave speed (kills needle spikes)
    levelRate:['number',0,0.5]         // how fast the top layer evens out
  };
  const store=new Map(), emitters=new Map(); let order=[], frozen=false;
  function validate(p){
    const errs=[];
    if(!p||typeof p!=='object') return ['profile must be an object'];
    if(typeof p.id!=='string'||!/^[a-z][a-z0-9_]*$/.test(p.id)) errs.push('id must be a lowercase word');
    if(!Array.isArray(p.color)||p.color.length!==3||p.color.some(v=>typeof v!=='number'||v<0||v>255)) errs.push('color must be [r,g,b] 0..255');
    for(const k in FIELDS){ const [t,lo,hi]=FIELDS[k], v=p[k];
      if(typeof v!==t||v!==v||v<lo||v>hi) errs.push(k+' must be a number '+lo+'..'+hi); }
    if(p.mixesWith!=null&&!Array.isArray(p.mixesWith)) errs.push('mixesWith must be a list of ids');
    return errs;
  }
  const L={
    version:1,
    FIELDS,
    validate,
    register(p){ const e=validate(p); if(e.length) throw new Error('liquid '+(p&&p.id)+': '+e.join('; '));
      if(store.has(p.id)) throw new Error('liquid '+p.id+' is already registered');
      if(frozen) throw new Error('liquids are locked');
      store.set(p.id,Object.freeze(Object.assign({mixesWith:[]},p,{mixesWith:Object.freeze((p.mixesWith||[]).slice())}))); order.push(p.id); return store.get(p.id); },
    get(id){ return store.get(id)||null; },
    has(id){ return store.has(id); },
    list(){ return order.slice(); },
    // do two liquids blend (true) or stay as separate layers/stains (false)? symmetric, a liquid always joins itself
    mixes(a,b){ if(a===b) return store.has(a); const A=store.get(a), B=store.get(b); return !!(A&&B&&A.mixesWith.includes(b)&&B.mixesWith.includes(a)); },
    // which liquid the player's BLOOD/INK SPILL option puts in hits and sprays ('off' = none)
    spillMaterial(){ const m=root.MV_SPILL?root.MV_SPILL.mode:'off'; return m==='blood'||m==='gore'?'blood':m==='ink'?'ink':null; },
    // Milestone 4: one door for droplets. Each system that throws a liquid registers an emitter; callers say
    // WHICH liquid and how much, and the emitter keeps its own look. Every droplet it makes carries `mat`.
    registerEmitter(id,e){ if(!store.has(id)) throw new Error('unknown liquid '+id); if(!e||typeof e.spray!=='function') throw new Error('emitter needs spray()'); emitters.set(id,e); },
    spray(id,x,y,amount,opts){ const e=emitters.get(id); if(!e||!isFinite(x)||!isFinite(y)||!(amount>0)) return false; return e.spray(x,y,amount,opts||{})!==false; },
    dropCount(id){ const e=emitters.get(id); return e&&e.count?e.count():0; },
    emitters(){ return Array.from(emitters.keys()); },
    lock(){ frozen=true; },
    shutdown(){ emitters.clear(); store.clear(); order=[]; frozen=false; },
    defaults(){
      L.register({id:'water',color:[58,124,190],density:1,viscosity:0.05,surfaceTension:0.55,drag:0.35,evaporate:0.01,stain:0.05,sprayCount:1,waveDamping:0.935,waveViscosity:0.12,levelRate:0.45,mixesWith:['water','blood']});
      L.register({id:'blood',color:[168,22,34],density:1.06,viscosity:0.3,surfaceTension:0.4,drag:0.5,evaporate:0.002,stain:0.8,sprayCount:1.2,waveDamping:0.9,waveViscosity:0.25,levelRate:0.3,mixesWith:['blood','water']});
      L.register({id:'ink',color:[18,16,40],density:1.02,viscosity:0.18,surfaceTension:0.5,drag:0.4,evaporate:0.001,stain:1,sprayCount:1,waveDamping:0.92,waveViscosity:0.18,levelRate:0.38,mixesWith:['ink']});
    }
  };
  L.defaults();
  root.MV_LIQUID=L;
  if(typeof module!=='undefined'&&module.exports) module.exports=L;
})(typeof window!=='undefined'?window:globalThis);

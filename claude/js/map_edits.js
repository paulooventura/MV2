// Applies the Map Editor's saved collision edits (assets/catalog/map-edits.json) to a stage's grid right after the game
// builds it, so walls, floors and the liquids (which read the grid) follow what Paulo drew. Keeps the untouched grid
// as MV_GRID.base for the editor. No file or a stage with no edits = the game exactly as before.
(function(){
  let ALL=null;
  function load(){
    if(ALL) return ALL;
    ALL={};
    try{
      const x=new XMLHttpRequest(); x.open('GET','assets/catalog/map-edits.json?t='+Date.now(),false); x.send();
      if(x.status===200){ const j=JSON.parse(x.responseText); if(j&&j.stages) ALL=j.stages; }
    }catch(e){}
    return ALL;
  }
  function stageId(){ try{ return (window.MV_BETA&&MV_BETA.stageId)||null; }catch(e){ return null; } }
  function applyTo(g,live){
    if(!g||!g.data) return 0;
    g.base=g.data.map(r=>r.slice()); g.edited=0;
    const id=live?stageId():null; if(!id) return 0;   // only the beta stages (applyLdtkGrid) take edits; the old tile-map builds never do
    const st=load()[id]; if(!st||!st.ops||!st.ops.length) return 0;
    const ops=MV_MAPOPS.clean(st.ops);
    const before=g.data.map(r=>r.slice());
    g.edited=MV_MAPOPS.apply(g.data,ops);
    for(let r=0;r<g.rows;r++) for(let c=0;c<g.cols;c++) if(g.data[r][c]!==before[r][c]) gridSet(c,r,g.data[r][c]);   // keeps the slope tables in step
    console.info('MV map edits:',id,ops.length,'ops,',g.edited,'cells changed');
    return g.edited;
  }
  const orig=window.buildCollisionGridFromTmj;
  if(typeof orig==='function') window.buildCollisionGridFromTmj=function(){ const g=orig.apply(this,arguments); try{ applyTo(MV_GRID); }catch(e){ console.warn('map edits failed',e); } return g; };
  const origL=window.applyLdtkGrid;                                               // the live stages (1.1, 1.2, 1.3 ...) build their grid here
  if(typeof origL==='function') window.applyLdtkGrid=function(){ const r=origL.apply(this,arguments); try{ applyTo(MV_GRID,true); }catch(e){ console.warn('map edits failed',e); } return r; };
  window.MV_MAPEDITS={load,applyTo,reload(){ ALL=null; return load(); }};
})();

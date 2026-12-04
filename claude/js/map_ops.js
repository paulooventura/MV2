// Map collision edits (Paulo, Dec 4 2026): a small list of operations laid over a stage's collision grid.
// Shared by the game (map_edits.js) and the Map Editor page, so what Paulo sees is what the game gets.
//   {op:'fill', c,r,w,h, t}              set every cell in the rect to t (0 air, 1 solid, 2 one-way, 3 breakable, 4/5 slope)
//   {op:'move', sc,sr,sw,sh, dc,dr,dw,dh} lift the source rect (cleared) and stamp it into the destination rect, stretched
(function(root){
  const I=(v)=>Math.round(+v)||0;
  function clean(ops,cols,rows){
    const out=[];
    for(const o of (ops||[])){
      if(!o||typeof o!=='object') continue;
      if(o.op==='fill'){
        const t=I(o.t); if(t<0||t>5) continue;
        const w=Math.max(1,I(o.w)), h=Math.max(1,I(o.h));
        out.push({op:'fill',c:I(o.c),r:I(o.r),w,h,t});
      }else if(o.op==='move'){
        out.push({op:'move',sc:I(o.sc),sr:I(o.sr),sw:Math.max(1,I(o.sw)),sh:Math.max(1,I(o.sh)),dc:I(o.dc),dr:I(o.dr),dw:Math.max(1,I(o.dw)),dh:Math.max(1,I(o.dh))});
      }
      if(out.length>=400) break;
    }
    return out;
  }
  // data[r][c] is changed in place. Returns how many cells changed.
  function apply(data,ops){
    const R=data.length, C=R?data[0].length:0; let n=0;
    const put=(c,r,t)=>{ if(c<0||r<0||c>=C||r>=R) return; if(data[r][c]!==t){ data[r][c]=t; n++; } };
    for(const o of (ops||[])){
      if(o.op==='fill'){ for(let r=o.r;r<o.r+o.h;r++) for(let c=o.c;c<o.c+o.w;c++) put(c,r,o.t); }
      else if(o.op==='move'){
        const src=[]; for(let r=0;r<o.sh;r++){ const row=[]; for(let c=0;c<o.sw;c++){ const rr=o.sr+r, cc=o.sc+c; row.push(rr>=0&&cc>=0&&rr<R&&cc<C?data[rr][cc]:0); } src.push(row); }
        for(let r=0;r<o.sh;r++) for(let c=0;c<o.sw;c++) put(o.sc+c,o.sr+r,0);
        for(let r=0;r<o.dh;r++) for(let c=0;c<o.dw;c++){
          const v=src[Math.min(o.sh-1,Math.floor(r*o.sh/o.dh))][Math.min(o.sw-1,Math.floor(c*o.sw/o.dw))];
          if(v) put(o.dc+c,o.dr+r,v);
        }
      }
    }
    return n;
  }
  root.MV_MAPOPS={clean,apply};
})(typeof window!=='undefined'?window:globalThis);

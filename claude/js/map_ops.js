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
        const m={op:'move',sc:I(o.sc),sr:I(o.sr),sw:Math.max(1,I(o.sw)),sh:Math.max(1,I(o.sh)),dc:I(o.dc),dr:I(o.dr),dw:Math.max(1,I(o.dw)),dh:Math.max(1,I(o.dh))};
        if(Array.isArray(o.seed)&&o.seed.length===2) m.seed=[I(o.seed[0]),I(o.seed[1])];   // lift only the connected mass that includes this cell
        out.push(m);
      }
      if(out.length>=400) break;
    }
    return out;
  }
  // the whole connected piece of rock/ramp that contains (c,r): 4-way flood over solid, breakable and slope cells
  function mass(data,c,r,lim){
    const R=data.length, C=R?data[0].length:0, sol=(v)=>v===1||v===3||v===4||v===5, out=new Set();
    if(c<0||r<0||c>=C||r>=R||!sol(data[r][c])) return out;
    const st=[[c,r]]; out.add(r*C+c);
    while(st.length){ const [x,y]=st.pop(); for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ const nx=x+dx, ny=y+dy; if(nx<0||ny<0||nx>=C||ny>=R) continue; if(lim&&(nx<lim.c||ny<lim.r||nx>=lim.c+lim.w||ny>=lim.r+lim.h)) continue; const k=ny*C+nx; if(out.has(k)||!sol(data[ny][nx])) continue; out.add(k); st.push([nx,ny]); } }
    return out;
  }
  // data[r][c] is changed in place. Returns how many cells changed.
  function apply(data,ops){
    const R=data.length, C=R?data[0].length:0; let n=0;
    const put=(c,r,t)=>{ if(c<0||r<0||c>=C||r>=R) return; if(data[r][c]!==t){ data[r][c]=t; n++; } };
    for(const o of (ops||[])){
      if(o.op==='fill'){ for(let r=o.r;r<o.r+o.h;r++) for(let c=o.c;c<o.c+o.w;c++) put(c,r,o.t); }
      else if(o.op==='move'){
        const M=o.seed?mass(data,o.seed[0],o.seed[1],{c:o.sc,r:o.sr,w:o.sw,h:o.sh}):null;
        const src=[]; for(let r=0;r<o.sh;r++){ const row=[]; for(let c=0;c<o.sw;c++){ const rr=o.sr+r, cc=o.sc+c; row.push(rr>=0&&cc>=0&&rr<R&&cc<C&&(!M||M.has(rr*C+cc))?data[rr][cc]:0); } src.push(row); }
        for(let r=0;r<o.sh;r++) for(let c=0;c<o.sw;c++){ const rr=o.sr+r, cc=o.sc+c; if(!M||M.has(rr*C+cc)) put(cc,rr,0); }
        for(let r=0;r<o.dh;r++) for(let c=0;c<o.dw;c++){
          const v=src[Math.min(o.sh-1,Math.floor(r*o.sh/o.dh))][Math.min(o.sw-1,Math.floor(c*o.sw/o.dw))];
          if(v) put(o.dc+c,o.dr+r,v);
        }
      }
    }
    return n;
  }
  root.MV_MAPOPS={clean,apply,mass};
})(typeof window!=='undefined'?window:globalThis);

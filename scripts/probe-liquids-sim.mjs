import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ldtk': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const srv = createServer(async (req, res) => { try { let path = decodeURIComponent((req.url || '/').split('?')[0]); if (path === '/') path = '/index.html';
  const data = await readFile(join(ROOT, path.replace(/^\//, '').replace(/\.\./g, ''))); res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' }); res.end(data); } catch { res.writeHead(404); res.end(); } });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const lvl = '1.3';
const page = await browser.newPage({ viewport: { width: 1209, height: 788 } });
const errs = []; page.on('pageerror', (e) => errs.push(String(e && e.message || e)));
await page.route(/\.(mp3|ogg|m4a)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof mkP === 'function', null, { timeout: 30000 });
await page.evaluate(async (id) => { try { if (window.MV_SIBLING) MV_SIBLING.on = false; } catch (e) {} await startBetaLab(id, 15, { fresh: true }); }, lvl);
await page.waitForFunction((id) => window.MV_BETA && MV_BETA.on && MV_BETA.stageId === id && !MV_BETA.loading && _gameState === 'game' && MV_GRID && MV_GRID.ready && p, lvl, { timeout: 30000 });
const info = await page.evaluate(() => ({ waters: (MV_BETA.waters || []).map((w) => ({ c0: w.c0, c1: w.c1, r0: w.r0, r1: w.r1, plug: w.plug })), boss: ENEMS.filter((e) => /hept|b_/.test(String(e.type || e._ai || ''))).map((e) => [e.type, Math.round(e.x), Math.round(e.y)]), rows: MV_GRID.rows, cols: MV_GRID.cols, filter: window.MV_CONSOLE && MV_CONSOLE.mode }));
console.log(JSON.stringify(info));


let bad=0; const ok=(c,m,v)=>{ if(!c){bad++;console.log('FAIL',m,v!==undefined?JSON.stringify(v):'');} else console.log('ok  ',m,v!==undefined?JSON.stringify(v):''); };
const snap=()=>page.evaluate(()=>{const F=MV_BETA.fluid,r=F.rects[0],NX=F.NX;
  let rock=0,tw=MV_BETA.fluidTotal(); for(let i=0;i<F.M.length;i++) if((F.BLK[i]&1)&&F.M[i]>0.02) rock+=F.M[i];
  let wmax=0; for(let x=r.c0*2;x<=r.c1*2;x++) wmax=Math.max(wmax,Math.abs(F.WH[x]));
  const lv=[]; for(let x=r.c0*2+3;x<=r.c1*2-3;x++){ for(let y=r.r0*2-2;y<=r.r1*2+2;y++){ const i=y*NX+x; if(F.BLK[i]&1) break; if(F.M[i]>0.02&&!F.BLK[i-NX]){ lv.push(y+1-Math.min(1,F.M[i])); break; } } }
  
  const med=[...lv].sort((a,b)=>a-b)[lv.length>>1]; lv.splice(0,lv.length,...lv.filter(v=>Math.abs(v-med)<3)); window.__lv=lv; let adj=0; for(let k=1;k<lv.length;k++) adj=Math.max(adj,Math.abs(lv[k]-lv[k-1])); return {water:tw.water,lost:tw.lost,rock,wmax,spread:Math.max(...lv)-Math.min(...lv),adj,far:Math.abs(F.WH[window.__far])}; });
await page.waitForTimeout(1500);
const a=await snap();
await page.evaluate(()=>{const F=MV_BETA.fluid,r=F.rects[0],mid=((r.c0+r.c1)>>1)*2;for(let x=mid-3;x<=mid+3;x++){for(let y=r.r0*2;y<r.r1*2;y++){const i=y*F.NX+x;if(!F.BLK[i]&&F.M[i]<0.05){F.M[i]=1;break;}}} window.__w0=MV_BETA.fluidTotal().water; });
await page.evaluate(()=>{const F=MV_BETA.fluid,r=F.rects[0];const w=[];for(let x=r.c0*2;x<=r.c1*2;x++) if(F._tops[x]>=0&&F._tops[x]<125) w.push(x); window.__pk=w[2]; window.__far=w[w.length-3]; F.WV[w[2]]+=8; });
let farMax=0; for(let k=0;k<12;k++){ await page.waitForTimeout(150); const s=await snap(); farMax=Math.max(farMax,s.far); }
const early=await snap();
await page.waitForTimeout(6000);
const late=await snap();
const w0=await page.evaluate(()=>window.__w0);
ok(Math.abs(late.water-w0)/w0<0.005,'mass conserved in a closed pool (0.5%)',{before:w0,after:late.water});
ok(late.lost<0.5,'nothing lost off the world',late.lost);
ok(late.rock<0.05,'no water held inside rock',late.rock);
ok(farMax>0.05,'a wave poked at one end reaches the far end',farMax);
ok(late.wmax<0.15,'waves die out (viscous settling)',{early:early.wmax,late:late.wmax});
ok(early.wmax>late.wmax*3,'wave energy decays',{early:early.wmax,late:late.wmax});
ok(late.adj<0.12,'no cliff between neighbouring column tops',late.adj);
ok(late.spread<0.8,'surface settles level (spread in cells)',late.spread);
console.log(JSON.stringify((await page.evaluate(()=>window.__lv)).map(v=>+v.toFixed(2))));
const dry=await page.evaluate(()=>{const F=MV_BETA.fluid;let n=0,mx=0;for(let x=F.bb.x0;x<=F.bb.x1;x++){ if(F._tops[x]<0){ n++; mx=Math.max(mx,Math.abs(F.WH[x])); } }return {dryCols:n,maxWave:mx};});
ok(dry.maxWave<0.001,'no wave rides on a column without a free surface (walls reflect)',dry);
ok(errs.length===0,'no page errors',errs);
console.log(bad?'LIQUIDS SIM FAIL':'LIQUIDS SIM PASS');
await browser.close(); srv.close(); process.exit(bad?1:0);

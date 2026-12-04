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
await page.addInitScript(()=>{ localStorage.setItem('mv2.gore','1'); localStorage.setItem('mv2.spill','blood'); });
await page.route(/\.(mp3|ogg|m4a)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof mkP === 'function', null, { timeout: 30000 });
await page.evaluate(async (id) => { try { if (window.MV_SIBLING) MV_SIBLING.on = false; } catch (e) {} await startBetaLab(id, 15, { fresh: true }); }, lvl);
await page.waitForFunction((id) => window.MV_BETA && MV_BETA.on && MV_BETA.stageId === id && !MV_BETA.loading && _gameState === 'game' && MV_GRID && MV_GRID.ready && p, lvl, { timeout: 30000 });
const info = await page.evaluate(() => ({ waters: (MV_BETA.waters || []).map((w) => ({ c0: w.c0, c1: w.c1, r0: w.r0, r1: w.r1, plug: w.plug })), boss: ENEMS.filter((e) => /hept|b_/.test(String(e.type || e._ai || ''))).map((e) => [e.type, Math.round(e.x), Math.round(e.y)]), rows: MV_GRID.rows, cols: MV_GRID.cols, filter: window.MV_CONSOLE && MV_CONSOLE.mode }));
console.log(JSON.stringify(info));




let bad=0; const ok=(c,m,v)=>{ if(!c){bad++;console.log('FAIL',m,v!==undefined?JSON.stringify(v):'');} else console.log('ok  ',m,v!==undefined?JSON.stringify(v):''); };
await page.evaluate(()=>{ window.__top=()=>{const F=MV_BETA.fluid,r=F.rects[0];const w=[];for(let x=r.c0*2;x<=r.c1*2;x++) if(F._tops[x]>=0&&F._tops[x]<125) w.push(x); const m=w.map(x=>F._tops[x]).sort((a,b)=>a-b)[w.length>>1]; for(let k=w.length-1;k>=0;k--) if(Math.abs(F._tops[w[k]]-m)>2) w.splice(k,1);const x=w[Math.floor(w.length/2)];return {x,y:F._tops[x]*F.CS,w}}; });
await page.waitForTimeout(4000);
const T=await page.evaluate(()=>__top());
console.log(JSON.stringify(T).slice(0,200));
// 1. buoyancy: dropped into the middle of the pool, the hero floats/sinks gently and is in water
await page.evaluate((t)=>{ p.x=(t.x+0.5)*MV_BETA.fluid.CS-20; p.y=t.y+120; p.vx=0; p.vy=0; },T);
await page.waitForTimeout(1500);
const s1=await page.evaluate(()=>({inW:MV_BETA.inWater(p.x+20,p.y+30),vy:p.vy,y:p.y}));
ok(s1.inW,'hero is in the water',s1); ok(Math.abs(s1.vy)<=3,'swimming speed stays gentle',s1.vy);
// 2. hop out near the surface with jump
await page.evaluate((t)=>{ p.x=(t.x+0.5)*MV_BETA.fluid.CS-20; p.y=t.y-10; p.vx=0; p.vy=0; },T);
await page.keyboard.down('Space'); let rose=false, minY=1e9;
for(let k=0;k<20;k++){ await page.waitForTimeout(60); const y=await page.evaluate(()=>p.y); minY=Math.min(minY,y); }
await page.keyboard.up('Space');
ok(minY<T.y-20,'jumping near the surface lifts the hero above the water line',{minY,top:T.y});
// 3. dye rides along with gameplay-moved water (MAG takes water, dye leaves with it or stays; never exceeds water)
const added=await page.evaluate((t)=>{ let n=0; for(let k=0;k<8;k++) if(MV_BETA.addDye((t.x+0.5)*MV_BETA.fluid.CS+90+(k-4)*5,t.y+40,'blood',0.5)) n++; return n; },T);
ok(added>=1,'dye added next to the swimming hero',added);
await page.waitForTimeout(800);
const dv=await page.evaluate(()=>{const F=MV_BETA.fluid;let over=0;for(let i=0;i<F.D1.length;i++) if(F.D1[i]+F.D2[i]>F.M[i]+1e-3) over++;return {over,tot:MV_BETA.dyeTotal()}});
ok(dv.tot.blood>1,'dye is still there',dv.tot);
ok(dv.over===0,'dye never exceeds the water, with the hero stirring it',dv);
// 4. electricity: shocked water still reports and total water is kept
const w0=await page.evaluate(()=>MV_BETA.fluidTotal().water); await page.waitForTimeout(2000); const w1=await page.evaluate(()=>MV_BETA.fluidTotal().water);
ok(Math.abs(w1-w0)/w0<0.01,'water volume steady while the hero swims',{w0,w1});
// milestones 7 + 9: cost of the liquid step with dye in a busy pool, and the cheap look still draws
await page.evaluate((t)=>{ for(let k=0;k<30;k++) MV_BETA.addDye((t.x+0.5)*MV_BETA.fluid.CS+(k-15)*9,t.y+30+(k%5)*10,k%2?'ink':'blood',0.5); },T);
await page.waitForTimeout(4000);
const ms=await page.evaluate(()=>({ms:MV_BETA.liquidMs,q:MV_BETA.liquidQ}));
ok(ms.ms>0&&ms.ms<2,'liquid step cost under 2 ms/frame (desktop headless; phone budget is the same number)',ms);
await page.evaluate(()=>{ MV_BETA.liquidQ=0; }); await page.waitForTimeout(800);
const e2=errs.length; ok(e2===0,'cheap look (quality 0) draws without errors',errs);
// milestone 8 (environment): water poured/rained in from the air lands in the pool and is counted, nothing leaks
const pr0=await page.evaluate(()=>{const f=MV_BETA.fluidTotal();return f.water+f.drops;});
await page.evaluate((t)=>{ MV_LIQUID.spray('water',(t.x+0.5)*MV_BETA.fluid.CS,t.y-80,12,{n:12,power:3}); },T);
await page.waitForFunction(()=>MV_BETA.fluidTotal().drops<0.05,null,{timeout:12000}).catch(()=>{}); await page.waitForTimeout(500);   // (wait until the spray has landed, however slow the machine)
const pr1=await page.evaluate(()=>{const f=MV_BETA.fluidTotal();return {sum:f.water+f.drops,lost:f.lost};});
ok(Math.abs((pr1.sum-pr0)-12)<2.5,'12 units sprayed from above end up in the pool (mass in = mass counted)',{added:pr1.sum-pr0,lost:pr1.lost});
ok(errs.length===0,'no page errors',errs);
console.log(bad?'LIQUIDS PLAY FAIL':'LIQUIDS PLAY PASS');
await browser.close(); srv.close(); process.exit(bad?1:0);

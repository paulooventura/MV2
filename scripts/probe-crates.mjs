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
const lvl = process.argv[2]||'1.1';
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
const r=await page.evaluate(()=>{
  const B=MV_BETA, out={}; const L=B.crateList(); out.n=L.length; out.idxs=L.map(c=>c.idx);
  const c0=L.find(c=>c.idx>=0&&c.idx<=3); if(!c0) return out;
  const idx=c0.idx, bit=ITEM_UNLOCK_BITS[idx]; const save=_unlockedMask, sp2=p2, sext=MV_NET.extras;
  const fake=(own)=>({_netPuppet:true,_ownMask:own,x:0,y:0});
  const run=(label,hasP,others)=>{ _unlockedMask=hasP?(save|bit):(save&~bit); p2=null; MV_NET.extras=()=>others;
    const o=c0.o; o.got=false; o._box=null;
    const want=B.crateWanted(idx); const b=B.crateList().find(c=>c.o===o); B.damageCrate(b,999,0,5,'punch');
    const items=(o._box&&o._box.items||[]).length; out[label]={want,items,got:!!o.got}; };
  run('solo lacks',false,[]);
  run('solo has',true,[]);
  run('5 players none have',false,[fake(0),fake(0),fake(0),fake(0)]);
  run('5 players, me + 1 have',true,[fake(bit),fake(0),fake(0),fake(0)]);
  run('5 players all have',true,[fake(bit),fake(bit),fake(bit),fake(bit)]);
  // an AI brother who has nothing counts as a player who lacks it
  p2={_aiBro:true,_ownMask:0,x:0,y:0,item:-1}; _unlockedMask=save|bit; MV_NET.extras=()=>[]; out.broWantsWhileHeroHas=B.crateWanted(idx);
  // pick-up rule
  out.heroOwnsRefuses=!B.actorOwns(p,idx)===false; out.broOwns=B.actorOwns(p2,idx);
  _unlockedMask=save; p2=sp2; MV_NET.extras=sext; out.idx=idx; return out; });
console.log(JSON.stringify(r));
ok(r.n>0,'the stage has item crates',r.idxs);
const g=(k)=>r[k]||{};
ok(g('solo lacks').items===1,'a lone player without the item gets one jack',g('solo lacks'));
ok(g('solo has').items===0&&g('solo has').got,'a lone player who has it gets none (empty crate)',g('solo has'));
ok(g('5 players none have').items===5,'5 players, none have it: 5 jacks',g('5 players none have'));
ok(g('5 players, me + 1 have').items===3,'5 players, 2 have it: 3 jacks',g('5 players, me + 1 have'));
ok(g('5 players all have').items===0,'5 players all have it: none',g('5 players all have'));
ok(r.broWantsWhileHeroHas===1,'the AI brother (starts with nothing) wants one even when the hero has it',r.broWantsWhileHeroHas);
ok(r.heroOwnsRefuses&&r.broOwns===false,'owners refuse, non-owners accept');
ok(errs.length===0,'no page errors',errs);
await page.evaluate(()=>{ const c=MV_BETA.crateList().find(c=>c.idx<=3); p.x=c.cx-80; p.y=c.bottom-120; window.__c=c; });
await page.waitForTimeout(2500); await page.screenshot({ path: process.env.TEMP + '/crate.png' });
console.log(bad?'CRATE PROBE FAIL':'CRATE PROBE PASS');
await browser.close(); srv.close(); process.exit(bad?1:0);

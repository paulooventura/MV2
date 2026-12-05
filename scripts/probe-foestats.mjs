// Foe editor -> game: foe_stats.js applies energy, size and damage percent from assets/catalog/foe-stats.json.
// Serves the repo, fakes the JSON in the page (no file written), starts stage 1.3 and checks the makers and MV_FD.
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
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
async function run(stats) {
  const page = await browser.newPage({ viewport: { width: 1209, height: 788 } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e && e.message || e)));
  await page.route(/\.(mp3|ogg|m4a)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.route(/foe-stats\.json/, (r) => stats ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ foes: stats }) }) : r.fulfill({ status: 404, body: '' }));
  await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof mkP === 'function', null, { timeout: 30000 });
  await page.evaluate(async () => { try { if (window.MV_SIBLING) MV_SIBLING.on = false; } catch (e) {} await startBetaLab('1.3', 15, { fresh: true }); });
  await page.waitForFunction(() => window.MV_BETA && MV_BETA.on && MV_BETA.stageId === '1.3' && !MV_BETA.loading && _gameState === 'game' && MV_GRID && MV_GRID.ready && p, null, { timeout: 60000 });
  const r = await page.evaluate(() => {
    const mk = (ai) => { const e = MV_BETA.mkAiEnemy(ai, 400, 600, {}); return { hp: e.hp, mhp: e.mhp, w: e.w, h: e.h, feet: e.y + e.h, cx: e.x + e.w / 2 }; };
    const boss = ENEMS.find((e) => e.type === 'b_boss');
    return { circle: mk('circle'), tri: mk('tri'), square: mk('square'), eye: mk('eye'), cube: mk('cube'),
      boss: boss ? { hp: boss.hp, w: boss.w, h: boss.h, feet: boss.y + boss.h, cx: boss.x + boss.w / 2 } : null,
      fdBoss: MV_FD('boss', 75), fdEye: MV_FD('eye', 100), fdCube: MV_FD('cube', 6), fdCircle: MV_FD('circle', 12) };
  });
  await page.close();
  return { r, errs };
}
const base = await run(null);
ok(base.errs.length === 0, 'no page errors without a stats file');
ok(base.r.circle.hp === 50 && base.r.circle.w === 30 && base.r.eye.hp === 30 && base.r.cube.hp === 9999 && base.r.boss && base.r.boss.hp === 360 && base.r.boss.w === 112, 'no file = normal energy and sizes');
ok(base.r.fdBoss === 75 && base.r.fdEye === 100, 'no file = damage untouched');
const ed = await run({ circle: { hp: 80, w: 40, h: 40 }, eye: { hp: 77, dmg: 0 }, cube: { dmg: 200 }, boss: { hp: 500, w: 140, h: 140, dmg: 50 }, square: { w: 99999, hp: -4 } });
ok(ed.errs.length === 0, 'no page errors with edits');
ok(ed.r.circle.hp === 80 && ed.r.circle.mhp === 80 && ed.r.circle.w === 40 && ed.r.circle.h === 40, 'circle gets its energy and size');
ok(ed.r.circle.feet === 600 && ed.r.circle.cx === 400, 'a resized foe keeps its feet and centre');
ok(ed.r.eye.hp === 77 && ed.r.fdEye === 0, 'eye energy edited, its damage 0%');
ok(ed.r.fdCube === 12 && ed.r.cube.hp === 9999, 'cube damage 200%, energy untouched');
ok(ed.r.boss && ed.r.boss.hp === 500 && ed.r.boss.w === 140 && ed.r.boss.h === 140 && ed.r.fdBoss === 38, 'boss energy, size and 50% damage');
ok(ed.r.boss && Math.abs(ed.r.boss.cx - base.r.boss.cx) <= 1, 'boss stays centred where the level put it');
ok(ed.r.square.w <= 400 && ed.r.square.hp >= 1, 'silly numbers are clamped');
await browser.close(); srv.close();
console.log(fails ? 'FOE STATS: ' + fails + ' FAILED' : 'FOE STATS: all passed');
process.exit(fails ? 1 : 0);

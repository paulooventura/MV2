// Headless: a pool that looks empty can still be a floor film that skids the wheel.
// A TRS shot aimed at that film (above the wet sliver, or into the brick) must
// evaporate the whole film. A shot over a real pool must not delete the pool.
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ldtk': 'application/json', '.css': 'text/css', '.png': 'image/png' };
const srv = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent((req.url || '/').split('?')[0]);
    if (path === '/') path = '/index.html';
    const data = await readFile(join(ROOT, path.replace(/^\//, '').replace(/\.\./g, '')));
    res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1209, height: 788 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e && e.message || e)));
await page.route(/\.(mp3|ogg|m4a)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof mkP === 'function', null, { timeout: 30000 });
await page.evaluate(async (id) => { try { if (window.MV_SIBLING) MV_SIBLING.on = false; } catch (e) {} await startBetaLab(id, 15, { fresh: true }); }, '1.2');
await page.waitForFunction(() => window.MV_BETA && MV_BETA.on && MV_BETA.fluid && MV_BETA.fluid.ready && _gameState === 'game' && p, null, { timeout: 30000 });

let bad = 0;
const ok = (c, m, v) => { if (!c) { bad++; console.log('FAIL', m, v !== undefined ? JSON.stringify(v) : ''); } else console.log('ok  ', m, v !== undefined ? JSON.stringify(v) : ''); };

const shot = (x, y) => ({ type: 'laser', x, y, vx: 0, vy: 0, life: 40, bounces: 0, charged: false, enhanced: false, power: 1, owner: 'mind' });

const overPool = await page.evaluate(() => {
  const F = MV_BETA.fluid, r = F.rects[0];
  if (!r) return { skip: true };
  const x = ((r.c0 + r.c1) >> 1) * 2, NX = F.NX;
  let top = null, yi = -1;
  for (let y = r.r0 * 2; y <= r.r1 * 2 + 2 && y < F.NY; y++) {
    const i = y * NX + x;
    if (F.BLK[i] & 1) break;
    if (F.M[i] >= 0.55 && (y === 0 || F.M[i - NX] < 0.05)) { top = y * F.CS; yi = i; break; }
  }
  if (top == null) return { skip: true };
  const w0 = MV_BETA.fluidTotal().water;
  const s = { type: 'laser', x: (x + 0.5) * F.CS, y: top - 48, vx: 0, vy: 0, life: 40, bounces: 0, charged: false, power: 1, owner: 'mind' };
  p.shots.push(s);
  MV_BETA.waterTick();
  const w1 = MV_BETA.fluidTotal().water;
  const still = p.shots.indexOf(s) >= 0 && !s._evap;
  if (p.shots.indexOf(s) >= 0) p.shots.splice(p.shots.indexOf(s), 1);
  const wMid = MV_BETA.fluidTotal().water;
  const s2 = { type: 'laser', x: (x + 0.5) * F.CS, y: top + F.CS * 0.5, vx: 0, vy: 0, life: 40, bounces: 0, charged: false, power: 1, owner: 'mind' };
  p.shots.push(s2);
  MV_BETA.waterTick();
  const w2 = MV_BETA.fluidTotal().water;
  if (p.shots.indexOf(s2) >= 0) p.shots.splice(p.shots.indexOf(s2), 1);
  return { skip: false, drop: w0 - w1, still, w0, boiled: wMid - w2, left: w2 };
});
ok(overPool.skip || (overPool.drop < 2 && overPool.still), 'a shot above a real pool does not evaporate it', overPool);
ok(overPool.skip || (overPool.boiled > 5 && overPool.boiled < 40 && overPool.left > overPool.w0 * 0.9), 'a TRS shot inside a pool boils some of it and leaves the rest', overPool);

const film = await page.evaluate(() => {
  const F = MV_BETA.fluid, NX = F.NX, NY = F.NY, CS = F.CS;
  const px = Math.floor((p.x + 24) / CS), py = Math.floor((p.y + 40) / CS);
  let shelf = null;
  for (let y = 3; y < NY - 3 && !shelf; y++) {
    for (let x = 3; x < NX - 40 && !shelf; x++) {
      if (Math.abs(x - px) < 10 && Math.abs(y - py) < 10) continue;
      let okShelf = true, deep = false;
      for (let k = 0; k < 36; k++) {
        const i = y * NX + x + k, b = i + NX;
        if (x + k >= NX || b >= F.M.length || (F.BLK[i] & 1) || !(F.BLK[b] & 1) || F.M[i] > 0.001) { okShelf = false; break; }
      }
      if (!okShelf) continue;
      for (let dy = -6; dy <= 3 && !deep; dy++) for (let dx = -8; dx < 44 && !deep; dx++) {
        const j = (y + dy) * NX + (x + dx);
        if (j >= 0 && j < F.M.length && F.M[j] >= 0.5) deep = true;
      }
      if (!deep) shelf = { x, y };
    }
  }
  if (!shelf) return { skip: true };
  const i0 = shelf.y * NX + shelf.x;
  for (let k = 0; k < 36; k++) F.M[i0 + k] = 0.28;
  const wx = (shelf.x + 8.5) * CS, aimY = shelf.y * CS + 4;
  const surfBefore = MV_BETA.waterSurface(wx, aimY);
  const wetAim = !!MV_BETA.inWater(wx, aimY);
  const w0 = MV_BETA.fluidTotal().water;
  const s = { type: 'laser', x: wx, y: aimY, vx: 0, vy: 4, life: 40, bounces: 0, charged: false, power: 1, owner: 'mind' };
  p.shots.push(s);
  MV_BETA.waterTick();
  let left = 0;
  for (let k = -2; k < 40; k++) left += F.M[i0 + k] || 0;
  const surfAfter = MV_BETA.waterSurface(wx, aimY + CS);
  if (p.shots.indexOf(s) >= 0) p.shots.splice(p.shots.indexOf(s), 1);
  return { skip: false, surfBefore, wetAim, left, surfAfter, drop: w0 - MV_BETA.fluidTotal().water, evap: !!s._evap, vapor: F.vapor };
});
ok(!film.skip, 'found a dry shelf for a leftover film', film.skip ? film : { x: 'ok' });
if (!film.skip) {
  ok(film.surfBefore != null && !film.wetAim, 'film reports a surface but the aim point is not wet water', { surf: film.surfBefore, wet: film.wetAim });
  ok(film.evap && film.left < 0.05 && film.surfAfter == null, 'one TRS shot evaporates the whole skim, surface and all', film);
  ok(film.drop > 8 && film.drop < 16, 'the film became vapor and a standing pool was left alone', film);
}

const brick = await page.evaluate(() => {
  const F = MV_BETA.fluid, NX = F.NX, NY = F.NY, CS = F.CS;
  let spot = null;
  for (let y = 3; y < NY - 3 && !spot; y++) for (let x = 3; x < NX - 3 && !spot; x++) {
    const i = y * NX + x, b = i + NX;
    if (b >= F.M.length || (F.BLK[i] & 1) || !(F.BLK[b] & 1) || F.M[i] > 0.001) continue;
    let deep = false;
    for (let dy = -4; dy <= 2 && !deep; dy++) for (let dx = -4; dx <= 4 && !deep; dx++) {
      const j = (y + dy) * NX + x + dx;
      if (j >= 0 && j < F.M.length && F.M[j] >= 0.5) deep = true;
    }
    if (!deep) spot = { i, x, y };
  }
  if (!spot) return { skip: true };
  F.M[spot.i] = 0.22;
  F.M[spot.i + 1] = 0.22;
  F.M[spot.i - 1] = 0.22;
  const wx = (spot.x + 0.5) * CS, solidY = (spot.y + 1) * CS + CS * 0.5;
  const surfBefore = MV_BETA.waterSurface(wx, spot.y * CS + 4);
  const s = { type: 'laser', x: wx, y: solidY, vx: 0, vy: 6, life: 40, bounces: 0, charged: false, power: 1, owner: 'mind' };
  p.shots.push(s);
  updatePlayerShots();
  const left = (F.M[spot.i] || 0) + (F.M[spot.i + 1] || 0) + (F.M[spot.i - 1] || 0);
  const surfAfter = MV_BETA.waterSurface(wx, spot.y * CS + CS);
  return { skip: false, surfBefore, left, surfAfter, evap: !!s._evap, alive: p.shots.indexOf(s) >= 0 };
});
ok(!brick.skip && brick.surfBefore != null, 'brick-hit film still had a movement surface', brick);
ok(!brick.skip && !brick.alive && brick.evap && brick.left < 0.05 && brick.surfAfter == null, 'a TRS shot that dies in the brick evaporates the film on that floor', brick);
ok(errs.length === 0, 'no page errors', errs);
console.log(bad ? 'EVAPORATE FILM FAIL' : 'EVAPORATE FILM PASS');
await browser.close();
srv.close();
process.exit(bad ? 1 : 0);

#!/usr/bin/env node
/**
 * Chamber ships probe + screenshots (mv2_chamber_ships.js, build 595).
 * Headless, muted, own port. For each stage it loads index.html with &ships=now, waits for both
 * ships to hover, moves MIND under each one, opens it (MV_SHIPS.open) and checks:
 *   - each ship found open sky and came down (state hover), its deck height vs MIND's max jump
 *   - the GORE chamber holds a live Foe A; shutting it down releases the brothers onto the ground
 *   - the INK chamber's juice box gives exactly one life
 *   - the chamber cells are cleared after release; no page errors
 * Screenshots go to docs/ship-shots/ (with --shots). Usage:
 *   node scripts/probe-ships.mjs [--lvl=1.1,1.2,1.3] [--extra=light=real] [--shots] [--chrome=/path/to/chrome]
 * Exit 0 = pass.
 */
import { createServer } from 'http';
import { readFile, mkdir } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const LVLS = arg('lvl', '1.1,1.2,1.3').split(',');
const EXTRA = arg('extra', '') ? '&' + arg('extra', '') : '';
const SHOTS = process.argv.includes('--shots');
const TAG = arg('tag', EXTRA ? EXTRA.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') : 'default');
const CHROME = arg('chrome', process.env.CHROME || '');
const OUT = join(ROOT, 'docs', 'ship-shots');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ldtk': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const srv = createServer(async (req, res) => {
  try {
    let path = decodeURIComponent((req.url || '/').split('?')[0]); if (path === '/') path = '/index.html';
    const data = await readFile(join(ROOT, path.replace(/^\//, '').replace(/\.\./g, '')));
    res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const port = srv.address().port;
const browser = await chromium.launch({ headless: true, ...(CHROME ? { executablePath: CHROME } : {}), args: ['--mute-audio', '--no-proxy-server', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
if (SHOTS) await mkdir(OUT, { recursive: true });
const fails = [];
const errors = [];

async function stage(lvl) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 760 } });
  page.on('pageerror', (e) => errors.push(lvl + ': ' + String(e && e.message || e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) errors.push(lvl + ' console: ' + m.text()); });
  await page.route(/\.(mp3|ogg|m4a)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&ships=now${EXTRA}&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof mkP === 'function' && window.MV_SHIPS, null, { timeout: 30000 });
  await page.evaluate(async (id) => { try { if (window.MV_SIBLING) MV_SIBLING.on = false; } catch (e) {} await startBetaLab(id, 15, { fresh: true }); }, lvl);
  await page.waitForFunction((id) => window.MV_BETA && MV_BETA.on && MV_BETA.stageId === id && !MV_BETA.loading && _gameState === 'game' && MV_GRID && MV_GRID.ready && p, lvl, { timeout: 30000 });
  // Headless swiftshader starves rAF once chamber look (getImageData) runs. Pump update()
  // like the other MV2 probes so open / clear / release advance at a real 60 fps.
  const pump = (n) => page.evaluate((n) => {
    const B = MV_BETA;
    for (let i = 0; i < n; i++) {
      if (p) { p.hp = p.maxHp || 100; p.inv = 600; }
      B.popup = null; _zoneCardT = 0;
      if (B.laitu) B.laitu.opened = true;
      update();
    }
  }, n);
  const SHIPW = await page.evaluate(() => MV_SHIPS.cfg.shipW);
  const info = await page.evaluate(() => ({ maxJump: Math.round(MV_SHIPS.maxJumpPx()), cols: MV_GRID.cols, rows: MV_GRID.rows }));
  const waitHover = async (kind) => {
    await page.evaluate((k) => {
      for (let i = 0; i < 5000; i++) {
        if (p) { p.hp = p.maxHp || 100; p.inv = 600; }
        MV_BETA.popup = null; if (MV_BETA.laitu) MV_BETA.laitu.opened = true;
        update();
        const s = MV_SHIPS.state().find((q) => q.kind === k);
        if (s && (s.st === 'hover' || s.st === 'skip')) return;
      }
    }, kind);
    return await page.evaluate((k) => MV_SHIPS.state().find((q) => q.kind === k), kind);
  };
  for (const kind of ['gore', 'ink']) {
    const s = await waitHover(kind);
    const h = s.ground != null ? (s.ground - s.deck) * 32 : null;
    console.log(JSON.stringify({ lvl, kind, st: s.st, c0: s.c0, deck: s.deck, ground: s.ground, deckAboveGround: h, maxJump: info.maxJump, map: info.cols + 'x' + info.rows }));
    if (s.st !== 'hover') { fails.push(`${lvl} ${kind}: never hovered (${s.st})`); continue; }
    const f = h / info.maxJump;
    if (f < 0.8 || f > 0.95) fails.push(`${lvl} ${kind}: deck ${h}px = ${(f * 100).toFixed(0)}% of max jump ${info.maxJump}px`);
    // stand MIND on the ground under the ship and look
    // (for the picture: MIND a little way up under its middle, the stage card off)
    await page.evaluate((s) => { _zoneCardT = 0; const x = s.c0 * 32 - SW - 24; p.x = x; p.y = s.ground * 32 - FEET_OFF - 130; p.vx = p.vy = 0; p.og = false; if (typeof _snapCameraToPlayer === 'function') _snapCameraToPlayer(p); }, s);
    await pump(4);
    if (SHOTS) await page.screenshot({ path: join(OUT, `${lvl}-${kind}-ship-hover-${TAG}.png`) });
    const opened = await page.evaluate((k) => MV_SHIPS.open(k), kind);
    if (!opened) { fails.push(`${lvl} ${kind}: could not open ` + JSON.stringify(await page.evaluate(() => MV_SHIPS.state()))); continue; }
    await page.evaluate((k) => {
      for (let i = 0; i < 120; i++) {
        if (p) { p.hp = p.maxHp || 100; p.inv = 600; }
        MV_BETA.popup = null; _zoneCardT = 0;
        update();
        if (MV_SHIPS.state().find((q) => q.kind === k).st === 'inside') return;
      }
    }, kind);
    const inside = await page.evaluate((k) => { const s = MV_SHIPS.state().find((q) => q.kind === k); const P = { x: p.x + SW / 2, feet: p.y + FEET_OFF }; return { s, P, lives: MV_BETA.lives | 0 }; }, kind);
    if (inside.s.st !== 'inside') { fails.push(`${lvl} ${kind}: not inside (${inside.s.st})`); continue; }
    if (!(inside.s.room > 20)) fails.push(`${lvl} ${kind}: chamber walls ${inside.s.room}`);
    const R = { x0: inside.s.c0 * 32, x1: (inside.s.c0 + SHIPW) * 32, y0: inside.s.deck * 32, y1: (inside.s.deck + 6) * 32 };
    if (!(inside.P.x > R.x0 && inside.P.x < R.x1 && inside.P.feet > R.y0 && inside.P.feet <= R.y1)) fails.push(`${lvl} ${kind}: MIND not in the chamber ${JSON.stringify(inside.P)}`);
    if (kind === 'gore' && !inside.s.foeAlive) fails.push(`${lvl} gore: no live Foe A inside`);
    if (SHOTS) await page.screenshot({ path: join(OUT, `${lvl}-${kind}-chamber-${TAG}.png`) });
    // clear it: shut A down / walk MIND into the juice box
    const lives0 = inside.lives;
    console.log(`  ${lvl} ${kind} inside: ` + JSON.stringify(await page.evaluate((k) => { const S = MV_SHIPS.ships.find((q) => q.kind === k); return { st: S.st, t: S.t, empty: S.empty, clearT: S.clearT, life: S.life, lives: MV_BETA.lives, p: [Math.round(p.x), Math.round(p.y)] }; }, kind)));
    if (kind === 'gore') await page.evaluate(() => { const e = ENEMS.find((q) => q._chamberShip); if (e) { if (typeof _damageEnemy === 'function') _damageEnemy(e, 9999, e.x + e.w / 2, e.y + e.h / 2); e.alive = false; } });
    else await page.evaluate(() => { const S = MV_SHIPS.ships.find((q) => q.kind === 'ink'); if (S && S.life) { p.x = S.life.x - SW / 2; p.y = S.life.y + 50 - FEET_OFF; p.vx = p.vy = 0; } });
    await page.evaluate((k) => {
      for (let i = 0; i < 400; i++) {
        if (p) { p.hp = p.maxHp || 100; p.inv = 600; }
        MV_BETA.popup = null; _zoneCardT = 0;
        update();
        const s = MV_SHIPS.state().find((q) => q.kind === k);
        if (s.st === 'leave' || s.st === 'gone') return;
      }
    }, kind);
    const after = await page.evaluate((k) => { const s = MV_SHIPS.ships.find((q) => q.kind === k); let left = 0; for (let c = s.c0; c < s.c0 + MV_SHIPS.cfg.shipW; c++) for (let r = s.deck; r < s.deck + 6; r++) if (MV_GRID.data[r][c] !== 0) left++; return { st: s.st, left, lives: MV_BETA.lives | 0, feet: p.y + FEET_OFF, og: !!p.og, chamberFoes: ENEMS.filter((q) => q._chamberShip).length, ground: s.ground * 32 }; }, kind);
    if (after.st !== 'leave' && after.st !== 'gone') fails.push(`${lvl} ${kind}: did not release (${after.st})`);
    if (after.left) fails.push(`${lvl} ${kind}: ${after.left} chamber cells left in the grid`);
    if (Math.abs(after.feet - after.ground) > 24) fails.push(`${lvl} ${kind}: set down at feet ${Math.round(after.feet)}, ground ${after.ground}`);
    if (kind === 'ink' && after.lives !== lives0 + 1) fails.push(`${lvl} ink: lives ${lives0} -> ${after.lives}`);
    if (kind === 'gore' && after.chamberFoes) fails.push(`${lvl} gore: chamber foe still in ENEMS`);
    console.log(`  ${lvl} ${kind}: released=${after.st} cellsLeft=${after.left} lives ${lives0}->${after.lives} feet=${Math.round(after.feet)} ground=${after.ground}`);
  }
  await page.close();
}

for (const l of LVLS) { try { await stage(l); } catch (e) { fails.push(l + ': ' + (e && e.message || e)); } }
await browser.close(); srv.close();
for (const e of errors.slice(0, 20)) console.log('ERR ' + e);
if (errors.length) fails.push(errors.length + ' page errors');
if (fails.length) { console.log('SHIPS PROBE FAIL\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('SHIPS PROBE PASS');

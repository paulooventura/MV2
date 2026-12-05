/* Solo-clear probe (Paulo, 2026-12-05: "Full solo clear"). The hero stands still the whole time and never fights.
 * The AI brother starts with NO items and must: pick up an item from a crate, fight, gather the stage's seeds and
 * crystals (and fell the boss on 1.3) so the arch opens, within --seconds of game time. Muted headless Chromium.
 * Usage: node scripts/probe-aibro-solo.mjs [--lvl=1.1,1.2,1.3] [--seconds=240] [--json=out.json]
 * Exit 0 = every stage opened its arch with the hero idle, the brother armed himself, no teleports. */
import { createServer } from 'http';
import { readFile, writeFile } from 'fs/promises';
import { join, extname } from 'path';
import { fileURLToPath } from 'url';
import { chromium } from 'playwright';
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.find((s) => s.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const LVLS = arg('lvl', '1.1,1.2,1.3').split(','); const SECONDS = Number(arg('seconds', 240)); const JSONF = arg('json', '');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ldtk': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const srv = createServer(async (req, res) => { try { let path = decodeURIComponent((req.url || '/').split('?')[0]); if (path === '/') path = '/index.html';
  const data = await readFile(join(ROOT, path.replace(/^\//, '').replace(/\.\./g, ''))); res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data); } catch { res.writeHead(404); res.end(); } });
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
const errors = [], results = [];
for (const lvl of LVLS) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 825 } });
  page.on('pageerror', (e) => errors.push(lvl + ': ' + String(e && e.message || e)));
  await page.route(/\.(mp3|ogg|m4a|wav)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&aibro=solo&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof mkP === 'function' && window.MV_AIBRO, null, { timeout: 30000 });
  await page.evaluate(async (id) => { MV_SIBLING.on = true; _playerCount = 1; await startBetaLab(id, 15, { fresh: true }); }, lvl);
  await page.waitForFunction((id) => window.MV_BETA && MV_BETA.on && MV_BETA.stageId === id && !MV_BETA.loading && _gameState === 'game' && MV_GRID && MV_GRID.ready && p, lvl, { timeout: 30000 });
  const rep = await page.evaluate((secs) => {
    _loopAccT = -1e15; let gs = 3; Math.random = () => { gs = (gs * 1664525 + 1013904223) >>> 0; return gs / 4294967296; };
    const B = MV_BETA, out = { openAt: null, itemAt: null, modes: {}, teleports: 0, stats: null, need: B.need, got: null, line: [] };
    for (let i = 0; i < 4 && !MV_AIBRO.bro; i++) update();
    const items0 = MV_AIBRO.bro ? MV_AIBRO.bro.item : null; out.item0 = items0; out.own0 = MV_AIBRO.bro ? (MV_AIBRO.bro._ownMask | 0) : null;
    const px = p.x, py = p.y; const frames = secs * 60; let last = null;
    for (let f = 0; f < frames; f++) {
      p.x = px; p.y = py; p.vx = 0; p.vy = 0; p.hp = p.maxHp; B.lives = Math.max(B.lives | 0, 3); B.contScreen = null; if (_shutdownTimer > 0) _shutdownTimer = 0;
      const b0 = MV_AIBRO.bro; const x0 = b0 && b0.x, y0 = b0 && b0.y; const ev0 = MV_AIBRO.events.length;
      try { update(); } catch (e) { out.err = String(e && e.message || e); break; }
      const b = MV_AIBRO.bro; if (b && x0 != null && !MV_AIBRO.state().beacon && Math.hypot(b.x - x0, b.y - y0) > 120 && MV_AIBRO.events.length === ev0) out.teleports++;
      const m = MV_AIBRO.state().mode; out.modes[m] = (out.modes[m] || 0) + 1;
      if (out.itemAt == null && b && ((b._ownMask | 0) !== (out.own0 | 0) || b.item !== items0)) out.itemAt = f;
      if (B.open && out.openAt == null) { out.openAt = f; break; }
      if (f % 900 === 0 && b) out.line.push([f / 60 | 0, m, Math.round(b.x), Math.round(b.y), b.hp | 0]);
    }
    const c = (() => { let cr = 0, sd = 0; for (const k of KDROP) if (k.got && !k._carried) { if (k.kind === 'crystal') cr++; else if (k.kind !== 'echo') sd++; } return { cr, sd }; })();
    out.got = c; out.stats = MV_AIBRO.stats; out.bossDown = !!B.bossDown; out.kills = MV_AIBRO.stats.kills; { const q = MV_AIBRO.stats; out.st = { punches: q.punches, shots: q.shots, dodges: q.dodges, plans: q.plans, planFail: q.planFail, jumps: q.jumps, deaths: q.deaths, unlocks: q.unlocks, items: q.items, helps: q.helps }; } out.peek = MV_AIBRO.peek(); out.ownMask = MV_AIBRO.bro ? MV_AIBRO.bro._ownMask | 0 : null;
    return out;
  }, SECONDS);
  const ok = !rep.err && rep.openAt != null && rep.itemAt != null && rep.teleports === 0;
  results.push({ lvl, ok, ...rep, stats: undefined });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${lvl}: arch ${rep.openAt != null ? 'opened at ' + (rep.openAt / 60).toFixed(0) + ' s' : 'NOT opened'}, armed ${rep.itemAt != null ? 'at ' + (rep.itemAt / 60).toFixed(0) + ' s' : 'never'}, seeds ${rep.got.sd}/${rep.need.seeds} crystals ${rep.got.cr}/${rep.need.crystals}, kills ${rep.kills}, teleports ${rep.teleports}${rep.err ? ' ERR ' + rep.err : ''}`);
  console.log('   stats', JSON.stringify(rep.st)); console.log('   peek', JSON.stringify(rep.peek)); console.log('   modes', JSON.stringify(rep.modes)); console.log('   line', JSON.stringify(rep.line.slice(-6)));
  await page.close();
}
if (errors.length) console.log('page errors:', errors.slice(0, 5));
if (JSONF) await writeFile(JSONF, JSON.stringify(results, null, 1));
await browser.close(); srv.close();
process.exit(results.every((r) => r.ok) && !errors.length ? 0 : 1);

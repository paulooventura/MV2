/* A standing punch must land on a small foe at the hero's feet (Paulo, 2026-12-05: "make punchable").
 * Geometry check on the live engine: a 30 px ball on the floor in front of a standing hero is hit by the fist box using
 * _enemyPunchHB, was missed by the raw box; big foes keep their own box; the foe's feet never move. Muted headless Chromium.
 * Usage: node scripts/probe-punch-floor.mjs   (npm run selftest:punch) */
import { createServer } from 'http'; import { readFile } from 'fs/promises'; import { join, extname } from 'path'; import { fileURLToPath } from 'url'; import { chromium } from 'playwright';
const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ldtk': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = createServer(async (req, res) => { try { let path = decodeURIComponent((req.url || '/').split('?')[0]); if (path === '/') path = '/index.html'; const d = await readFile(join(ROOT, path.slice(1))); res.writeHead(200, { 'Content-Type': MIME[extname(path)] || 'application/octet-stream' }); res.end(d); } catch { res.writeHead(404); res.end(); } });
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] }); const page = await browser.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(String(e.message)));
await page.route(/\.(mp3|ogg|m4a|wav)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof _enemyPunchHB === 'function', null, { timeout: 30000 });
const r = await page.evaluate(async () => {
  await startBetaLab('1.1', 15, { fresh: true });
  const feet = 1000, cx = 500, y0 = feet - FEET_OFF;                       // a standing hero, feet at 1000
  const fist = (dir) => ({ x: cx + dir * AIM_LEN - 12, y: y0 + 20 - 12, w: 24, h: 24 });
  const hit = (f, h) => f.x < h.x + h.w && f.x + f.w > h.x && f.y < h.y + h.h && f.y + f.h > h.y;
  const ball = { x: cx + 30, y: feet - 30, w: 30, h: 30 };                // a 30 px ball on the floor, just in front
  const big = { x: cx + 30, y: feet - 122, w: 122, h: 122 };
  const hb = _enemyPunchHB(ball, { x: ball.x, y: ball.y, w: ball.w, h: ball.h }), hb2 = _enemyPunchHB(big, { x: big.x, y: big.y, w: big.w, h: big.h });
  return { rawHit: hit(fist(1), ball), punchHit: hit(fist(1), hb), feetKept: hb.y + hb.h === ball.y + ball.h, tall: hb.h, bigSame: hb2.h === big.h && hb2.y === big.y };
});
console.log(JSON.stringify(r));
const ok = !r.rawHit && r.punchHit && r.feetKept && r.tall === 64 && r.bigSame && !errs.length;
console.log(ok ? 'PASS punch lands on a floor foe' : 'FAIL ' + errs.join(';')); await browser.close(); srv.close(); process.exit(ok ? 0 : 1);

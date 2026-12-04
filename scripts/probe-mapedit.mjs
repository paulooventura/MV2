// Map Editor edits reach the game: ops unit tests, then a stage loaded with edits (served in place of map-edits.json).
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
let bad = 0; const ok = (c, m, v) => { if (!c) { bad++; console.log('FAIL', m, v !== undefined ? JSON.stringify(v) : ''); } else console.log('ok  ', m, v !== undefined ? JSON.stringify(v) : ''); };
async function run(edits, fn) {
  const page = await browser.newPage({ viewport: { width: 1209, height: 788 } });
  const errs = []; page.on('pageerror', (e) => errs.push(String(e && e.message || e)));
  await page.route(/\.(mp3|ogg|m4a)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
  await page.route(/map-edits\.json/, (r) => edits ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(edits) }) : r.fulfill({ status: 404, body: '' }));
  await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0&_=${Date.now()}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof startBetaLab === 'function' && typeof MV_MAPOPS === 'object', null, { timeout: 30000 });
  const out = await fn(page); out.errs = errs; await page.close(); return out;
}
const load = (id) => async (page) => {
  await page.evaluate(async (id) => { try { if (window.MV_SIBLING) MV_SIBLING.on = false; } catch (e) {} await startBetaLab(id, 15, { fresh: true }); }, id);
  await page.waitForFunction((id) => window.MV_BETA && MV_BETA.on && MV_BETA.stageId === id && !MV_BETA.loading && MV_GRID && MV_GRID.ready && MV_GRID.base, id, { timeout: 30000 });
  await page.waitForTimeout(1500);
  return page.evaluate(() => ({ edited: MV_GRID.edited, cols: MV_GRID.cols, d: (c, r) => 0, g: [[10, 10], [60, 5], [3, 3]].map(([c, r]) => MV_GRID.data[r][c]), b: [[10, 10], [60, 5], [3, 3]].map(([c, r]) => MV_GRID.base[r][c]), slopeAt: Object.keys(MV_GRID.slope || {}).length }));
};
// unit: fill + move with stretch
{ const page = await browser.newPage(); await page.goto(`http://127.0.0.1:${port}/index.html?ci=1&tv=0`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof MV_MAPOPS === 'object');
  const u = await page.evaluate(() => { const d = Array.from({ length: 6 }, () => Array(8).fill(0)); d[1][1] = 1; d[1][2] = 1;
    MV_MAPOPS.apply(d, [{ op: 'move', sc: 1, sr: 1, sw: 2, sh: 1, dc: 4, dr: 3, dw: 4, dh: 2 }]); return d.map((r) => r.join('')); });
  ok(u[1] === '00000000' && u[3] === '00001111' && u[4] === '00001111', 'move lifts the piece out and stretches it into the new place', u);
  const m = await page.evaluate(() => { const d = ['0000000000','0110110000','0110110000','0000000000'].map((r) => r.split('').map(Number));
    MV_MAPOPS.apply(d, [{ op: 'move', sc: 0, sr: 0, sw: 7, sh: 4, dc: 0, dr: 1, dw: 7, dh: 4, seed: [1, 1] }]); return d.map((r) => r.join('')); });
  ok(m[1] === '0000110000' && m[2] === '0110110000' && m[3] === '0110000000', 'mass pick-up lifts one connected piece and leaves the other rock where it was', m);
  const c = await page.evaluate(() => MV_MAPOPS.clean([{ op: 'fill', c: 1.2, r: 2, w: 0, h: 3, t: 9 }, { op: 'fill', c: 1, r: 2, w: 2, h: 3, t: 1 }, { op: 'bogus' }]));
  ok(c.length === 1 && c[0].t === 1, 'bad edits are dropped, good ones kept', c);
  await page.close(); }
// no edits: the game is untouched
const none = await run(null, load('1.1'));
ok(none.edited === 0 && JSON.stringify(none.g) === JSON.stringify(none.b), 'no map-edits file: the stage is exactly as before', none.g);
// edits: solid slab in the air, a hole punched in solid
const edits = { stages: { '1.1': { ops: [{ op: 'fill', c: 60, r: 5, w: 3, h: 1, t: 1 }, { op: 'fill', c: 3, r: 3, w: 1, h: 1, t: 1 }] } } };
const ed = await run(edits, load('1.1'));
ok(ed.edited > 0 && ed.g[1] === 1 && ed.b[1] !== 1, 'saved edit is in the live grid, base copy untouched', { g: ed.g, b: ed.b, edited: ed.edited });
// the liquids follow: a solid cell is rock to the fluid
const fl = await run(edits, async (page) => { await load('1.1')(page); return page.evaluate(() => { const T = MV_GRID.tile; return { solid: gridSolid(60, 5), pt: gridWorldSolid(60 * T + 4, 5 * T + 4) }; }); });
ok(fl.solid && fl.pt, 'walls and floors (the liquids read the same grid) follow the edit', fl);
// other stages unaffected by an edit meant for 1.1
const other = await run(edits, load('1.2'));
ok(other.edited === 0, 'an edit for one stage does not touch another', other.edited);
for (const r of [none, ed, fl, other]) ok(r.errs.length === 0, 'no page errors', r.errs);
console.log(bad ? 'MAPEDIT FAIL' : 'MAPEDIT OK');
await browser.close(); srv.close(); process.exit(bad ? 1 : 0);

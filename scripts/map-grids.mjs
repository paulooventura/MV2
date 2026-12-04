// Dump each stage's UNEDITED collision grid + what is placed on it, for the Map Editor (claude/map-editor.html).
//   node scripts/map-grids.mjs [baseUrl]    -> claude/assets/catalog/grids.json   (headless, muted)
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'claude');
const out = path.join(root, 'assets', 'catalog');
const base = process.argv[2] || 'http://127.0.0.1:8931/';
const b = await chromium.launch({ args: ['--mute-audio'] });
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
await page.route(/\.(mp3|ogg|m4a|wav)(\?|$)/, (r) => r.fulfill({ status: 404, body: '' }));
await page.goto(base + 'index.html?ci=1&tv=0', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => typeof startBetaLab === 'function', null, { timeout: 40000 });
const res = { at: new Date().toISOString(), build: null, stages: {} };
for (const st of ['1.1', '1.2', '1.3']) {
  await page.evaluate(async (st) => { try { if (window.MV_SIBLING) MV_SIBLING.on = false; } catch (e) {} await startBetaLab(st, 15, { fresh: true }); }, st);
  await page.waitForFunction((st) => window.MV_BETA && MV_BETA.stageId === st && !MV_BETA.loading && typeof MV_GRID !== 'undefined' && MV_GRID.ready && MV_GRID.base, st, { timeout: 40000 });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const G = MV_GRID, B = MV_BETA, T = G.tile;
    const box = (x, y, w, h, k) => ({ k, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });
    const ents = [];
    for (const e of ENEMS) ents.push(box(e.x, e.y, e.w, e.h, e.type || 'foe'));
    for (const w of BWALLS) ents.push(box(w.x, w.y, w.w, w.h, 'block'));
    for (const s of (B.shells || [])) ents.push(box(s.x - 8, s.y - 8, 16, 16, 'shell'));
    for (const w of (B.waters || [])) ents.push(box(w.c0 * T, w.r0 * T, (w.c1 - w.c0 + 1) * T, (w.r1 - w.r0 + 1) * T, 'water'));
    ents.push(box(p.x, p.y, p.w || 40, p.h || 70, 'hero'));
    return { cols: G.cols, rows: G.rows, tile: T, grid: G.base.map((row) => row.join('')), edited: G.edited || 0, ents, build: window.MV_BUILD };
  });
  res.build = r.build; res.stages[st] = r;
  console.log(st, r.cols + 'x' + r.rows, 'edited cells in play:', r.edited, 'ents', r.ents.length);
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'grids.json'), JSON.stringify(res));
await b.close();

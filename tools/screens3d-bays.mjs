// Visual check: working vehicles park in a lay-by next to the lane. Usage: npm run build && npx vite preview --port 4173, then node tools/screens3d-bays.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'review-shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
for (let i = 0; i < 8; i++) {
  await page.goto('http://localhost:4173/?e2e&fx');
  await page.waitForFunction(() => !!window.__openrescue?.scene, undefined, { timeout: 15000 }).catch(() => {});
  const a = await page.evaluate(() => window.__openrescue?.game?.loop?.frame ?? -1);
  await page.waitForTimeout(1200);
  const b = await page.evaluate(() => window.__openrescue?.game?.loop?.frame ?? -1);
  if (a >= 0 && b > a + 3) break;
}
await page.getByRole('button', { name: /Freeplay/ }).click();
await page.getByRole('button', { name: /Start Freeplay/ }).click();
await page.waitForFunction(() => window.__openrescue?.scene?.state === 'playing');
await page.evaluate(() => window.__openrescue.scene.setViewMode('3d'));
await page.waitForFunction(() => !!window.__openrescue.scene.renderer3d);
// send the first ambulance to a point on a road far away; it should stop in a lay-by
const r = await page.evaluate(() => {
  const o = window.__openrescue, w = o.world;
  const v = [...w.vehicles.values()].find(x => x.defId === 'ambulance');
  let best = null;
  for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) if (w.isRoad(x, y) && !w.isIntersection(x, y) && Math.hypot(x - v.x, y - v.y) > 12 && Math.hypot(x - v.x, y - v.y) < 25) { best = { x, y }; break; }
  w.orderMove([v.id], best.x + 0.5, best.y + 0.5);
  window.__v = v.id;
  return best;
});
await page.evaluate(() => window.__openrescue.scene.setSpeed(4));
await page.waitForFunction(() => { const v = window.__openrescue.world.vehicles.get(window.__v); return !v.path.length; }, undefined, { timeout: 120000 });
await page.evaluate(() => window.__openrescue.scene.setSpeed(1));
const info = await page.evaluate(() => { const o = window.__openrescue, w = o.world, v = w.vehicles.get(window.__v); o.scene.centerOn(v.x, v.y); o.scene.select([v.id]); return { x: v.x, y: v.y, bay: w.isBay(Math.floor(v.x), Math.floor(v.y)), angle: v.angle }; });
console.log('target', JSON.stringify(r), 'ambulance stopped', JSON.stringify(info));
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/bay.png` });
await browser.close();

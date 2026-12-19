// Visual check: a civilian pulls over to the pavement for a siren. Usage: npm run build && npx vite preview --port 4173, then node tools/screens3d-pullover.mjs [outDir]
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
// put a car ahead of the first ambulance on a straight street with room on the pavement; shoot while the ambulance passes
await page.evaluate(() => {
  const o = window.__openrescue, w = o.world;
  o.scene.setSpeed(1);
  const v = [...w.vehicles.values()].find(x => x.defId === 'ambulance');
  let r = null;
  for (let y = 0; y < w.h && !r; y++) for (let x = 0; x < w.w - 14; x++) {
    let ok = true;
    for (let k = 0; k < 13; k++) { const l = w.laneAt(x + k, y); if (!l || l.x !== 1 || !w.pavementFree(x + k, y, 1, 0)) { ok = false; break; } }
    if (ok) { r = { x, y }; break; }
  }
  const car = w.civilians.find(c => c.type === 'car');
  v.x = v.px = r.x + 0.5; v.y = v.py = r.y + 0.5; v.angle = 0;
  w.civilians.splice(0, w.civilians.length, car); // nobody else on the road
  car.x = car.px = r.x + 5.5; car.y = car.py = r.y + 0.5; car.angle = 0; car.v = 1; car.wait = 0; car.passUntil = 0; car.aside = null;
  car.path = Array.from({ length: 7 }, (_, i) => ({ x: r.x + 6 + i, y: r.y }));
  w.orderMove([v.id], r.x + 12.5, r.y + 0.5);
  window.__v = v.id; window.__c = car.id;
  o.scene.centerOn(r.x + 6, r.y + 0.5);
});
for (let i = 0; i < 60; i++) { const st = await page.evaluate(() => { const o = window.__openrescue, w = o.world, v = w.vehicles.get(window.__v), c = w.civilians.find(c => c.id === window.__c); const hit = !!(c.aside && c.aside.off > 0.6 && v.x > c.x - 1.6); if (hit) { o.scene.setSpeed(0); o.scene.centerOn(c.x, c.y); } return { hit, t: w.time.toFixed(1), vx: v.x.toFixed(1), vp: v.path.length, cx: c.x.toFixed(1), cy: c.y.toFixed(1), aside: c.aside, state: o.scene.state }; }); if (i % 5 === 0 || st.hit) console.log(JSON.stringify(st)); if (st.hit) break; await page.waitForTimeout(150); }
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/pull.png` });
await browser.close();

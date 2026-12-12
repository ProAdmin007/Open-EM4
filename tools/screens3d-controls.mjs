// Visual + input check of the new controls: equipment chips, control groups (Ctrl+digit / digit), hydrant order, double-click selection.
// Usage: npm run build && npx vite preview --port 4173, then node tools/screens3d-controls.mjs [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] ?? 'review-shots';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.on('console', m => { if (m.type() === 'error' && !/Vertex Shader|SHADER_NAME/.test(m.text())) console.log('CONSOLE', m.text().slice(0, 200)); });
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
await page.evaluate(() => { window.__openrescue.scene.setSpeed(1); });
await page.waitForTimeout(600);
const sel = () => page.evaluate(() => [...window.__openrescue.scene.selected]);
const shot = async n => { await page.screenshot({ path: `${out}/${n}.png` }); console.log('shot', n); };

// 1) select an engine: equipment chips
const ids = await page.evaluate(() => { const w = window.__openrescue.world; return { eng: [...w.vehicles.values()].filter(v => v.defId === 'fire_engine').map(v => v.id), amb: [...w.vehicles.values()].filter(v => v.defId === 'ambulance').map(v => v.id) }; });
await page.evaluate(id => window.__openrescue.scene.select([id]), ids.eng[0]);
await page.waitForTimeout(400);
await shot('c1-engine-panel');
// 2) groups via real keys
await page.evaluate(e => window.__openrescue.scene.select(e), ids.eng);
await page.keyboard.press('Control+1');
await page.evaluate(() => window.__openrescue.scene.select([]));
await page.keyboard.press('1');
console.log('after key 1 selected', JSON.stringify(await sel()), 'expected', JSON.stringify(ids.eng));
await page.evaluate(a => window.__openrescue.scene.select(a), ids.amb);
await page.keyboard.press('Control+2');
await page.keyboard.press('Escape');
await page.keyboard.press('2');
console.log('after key 2 selected', JSON.stringify(await sel()), 'expected', JSON.stringify(ids.amb));
await page.waitForTimeout(400);
await shot('c2-groups');
// 3) hydrant order by right-click
await page.evaluate(id => { const or = window.__openrescue; or.scene.select([id]); const w = or.world; const v = w.vehicles.get(id); const h = [...w.hydrants].sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y))[3]; window.__h = h; or.scene.centerOn(h.x, h.y); }, ids.eng[0]);
await page.waitForTimeout(400);
const scr = await page.evaluate(() => window.__openrescue.scene.tileToScreen(window.__h.x + 0.5, window.__h.y + 0.5));
const box = { x: 0, y: 0 };
await page.mouse.click(box.x + scr.x, box.y + scr.y, { button: 'right' });
await page.waitForTimeout(300);
console.log('engine after right-click on hydrant: path', await page.evaluate(id => window.__openrescue.world.vehicles.get(id).path.length, ids.eng[0]));
await page.evaluate(() => window.__openrescue.scene.setSpeed(4));
await page.waitForFunction(id => { const w = window.__openrescue.world; const v = w.vehicles.get(id); return !v.path.length && v.hydrant; }, ids.eng[0], { timeout: 90000 }).then(() => console.log('hooked up'), () => console.log('NOT hooked up'));
await page.evaluate(() => window.__openrescue.scene.setSpeed(1));
await page.evaluate(id => { const v = window.__openrescue.world.vehicles.get(id); window.__openrescue.scene.centerOn(v.x, v.y); window.__openrescue.scene.select([id]); }, ids.eng[0]);
await page.waitForTimeout(500);
await shot('c3-hydrant');
// 4) double-click selects same type
await page.evaluate(() => { const or = window.__openrescue, w = or.world; const v = [...w.vehicles.values()].find(v => v.defId === 'ambulance'); or.scene.centerOn(v.x, v.y); window.__amb = v.id; });
await page.waitForTimeout(400);
const s2 = await page.evaluate(() => { const w = window.__openrescue.world, v = w.vehicles.get(window.__amb); return window.__openrescue.scene.tileToScreen(v.x, v.y); });
await page.mouse.dblclick(box.x + s2.x, box.y + s2.y);
console.log('double-click selected', JSON.stringify(await sel()), 'ambulances', ids.amb.length);
await browser.close();

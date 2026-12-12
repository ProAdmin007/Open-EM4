import { describe, expect, it } from 'vitest';
import { newWorld } from './helpers';
import { Commands, type SelectionHost } from '../../src/game/selection';
import { HYDRANT_RANGE } from '../../src/sim/world';
import { EQUIPMENT } from '../../src/game/equipment';
import { loadBuiltinContent } from '../../src/data';

const host = (w: ReturnType<typeof newWorld>): SelectionHost => ({ world: w, state: 'playing', selected: new Set<number>(), inspect: null, audio: null });

describe('control groups and selection', () => {
  it('Ctrl+digit stores the selection, the digit recalls it, a second quick recall asks for the camera', () => {
    const w = newWorld(3);
    const h = host(w), c = new Commands(h);
    const ids = [...w.vehicles.values()].slice(0, 3).map(v => v.id);
    c.select(ids);
    c.setGroup(2);
    c.select([]);
    expect(c.recallGroup(2)).toBeNull(); // first press: selection only
    expect([...h.selected].sort()).toEqual([...ids].sort());
    const at = c.recallGroup(2); // second press quickly after: centre
    expect(at).toBeTruthy();
    expect(c.recallGroup(5)).toBe(false); // empty group
    expect(c.groupSummary()).toEqual([{ n: 2, count: 3 }]);
  });
  it('groups are shared through the host (2D and 3D handlers see the same groups)', () => {
    const w = newWorld(3);
    const shared = new Map<number, number[]>();
    const h = { ...host(w), groups: shared };
    const a = new Commands(h), b = new Commands(h);
    a.select([...w.vehicles.keys()].slice(0, 2));
    a.setGroup(1);
    expect(b.groupSummary()).toEqual([{ n: 1, count: 2 }]);
  });
  it('a group forgets units that no longer exist', () => {
    const w = newWorld(3);
    const c = new Commands(host(w));
    c.select([...w.vehicles.keys()].slice(0, 2));
    c.setGroup(4);
    const gone = [...w.vehicles.keys()][0];
    w.vehicles.delete(gone);
    expect(c.groupSummary()).toEqual([{ n: 4, count: 1 }]);
  });
  it('double-click on a vehicle selects every vehicle of that type', () => {
    const w = newWorld(3);
    const h = host(w), c = new Commands(h);
    const eng = [...w.vehicles.values()].find(v => v.defId === 'fire_engine')!;
    const same = [...w.vehicles.values()].filter(v => v.defId === eng.defId).length;
    c.leftClick(eng.x, eng.y, false);
    expect(h.selected.size).toBe(1);
    c.leftClick(eng.x, eng.y, false);
    expect(h.selected.size).toBe(same);
    expect([...h.selected].every(id => w.vehicles.get(id)!.defId === 'fire_engine')).toBe(true);
  });
});

describe('hydrants and hose length', () => {
  it('an engine ordered to a hydrant drives there and hooks up', () => {
    const w = newWorld(5);
    const eng = [...w.vehicles.values()].find(v => v.defId === 'fire_engine')!;
    expect(w.orderHydrant([eng.id])).toBe(1);
    for (let i = 0; i < 30 * 200 && eng.path.length; i++) w.tick();
    expect(eng.path.length).toBe(0);
    for (let i = 0; i < 40; i++) w.tick();
    const near = w.hydrants.some(h => Math.hypot(h.x + 0.5 - eng.x, h.y + 0.5 - eng.y) <= HYDRANT_RANGE);
    expect(near).toBe(true);
    expect(eng.hydrant).toBe(true);
  });
  it('right-click on a hydrant sends the selected engines there', () => {
    const w = newWorld(5);
    const eng = [...w.vehicles.values()].find(v => v.defId === 'fire_engine')!;
    const far = [...w.hydrants].sort((a, b) => Math.hypot(b.x - eng.x, b.y - eng.y) - Math.hypot(a.x - eng.x, a.y - eng.y))[0];
    w.contextOrder([eng.id], far.x + 0.5, far.y + 0.5);
    expect(eng.path.length).toBeGreaterThan(0);
    const end = eng.dest!;
    expect(Math.hypot(end.x + 0.5 - (far.x + 0.5), end.y + 0.5 - (far.y + 0.5))).toBeLessThanOrEqual(HYDRANT_RANGE);
  });
  it('extra hose sections cost money, lengthen the reach and stop at the maximum', () => {
    const w = newWorld(5);
    const eng = [...w.vehicles.values()].find(v => v.defId === 'fire_engine')!;
    const base = w.hoseLength(eng), budget = w.budget;
    expect(w.orderExtendHose([eng.id])).toBe(1);
    expect(w.hoseLength(eng)).toBe(base + 8);
    expect(w.budget).toBe(budget - 150);
    for (let i = 0; i < 10; i++) w.orderExtendHose([eng.id]);
    expect(w.hoseLength(eng)).toBe(40);
    expect(w.orderExtendHose([eng.id])).toBe(0);
    const amb = [...w.vehicles.values()].find(v => v.defId === 'ambulance')!;
    expect(w.orderExtendHose([amb.id])).toBe(0); // no hose on an ambulance
  });
});

describe('equipment picker', () => {
  it('every piece of equipment in the content has a name', () => {
    const c = loadBuiltinContent();
    for (const v of Object.values(c.vehicles)) for (const e of v.equipment) expect(EQUIPMENT[e], `${v.id}: ${e}`).toBeTruthy();
  });
  it('picking the medical kit lets the paramedics get out and treat a casualty', () => {
    const w = newWorld(9);
    const inc = w.spawnIncident('fall_injury', { severity: 2 })!;
    expect(inc).toBeTruthy();
    const amb = [...w.vehicles.values()].find(v => v.defId === 'ambulance')!;
    const h = host(w), c = new Commands(h);
    c.select([amb.id]);
    c.cmdEquipment('medical_kit');
    const out = amb.crew.filter(id => !w.responders.get(id)!.inVehicle);
    expect(out.length).toBeGreaterThan(0);
    expect(out.some(id => w.responders.get(id)!.task?.type === 'treat')).toBe(true);
    expect(h.selected.size).toBeGreaterThan(0);
  });
});

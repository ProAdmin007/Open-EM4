import type { World } from './world';
import { buildingHeightMeters, headingToYaw, modelId, tileToWorld3D, vehicleDimensions } from './space';
import type { Category } from './types';

/**
 * A renderer-agnostic, read-only view of the world for one frame, with positions interpolated between simulation ticks.
 * The 2D Phaser scene reads the world directly today; a 3D renderer (or a replay / network client) can consume this
 * instead, without knowing anything about the simulation internals. See docs/3d.md.
 */
export interface SnapVehicle {
  id: number;
  model: string;
  category: Category;
  /** tile units (interpolated) */
  x: number;
  y: number;
  /** metres, Y up */
  position: { x: number; y: number; z: number };
  heading: number;
  yaw: number;
  size: { length: number; width: number; height: number };
  lights: boolean;
  moving: boolean;
  /** a parked light unit with its mast floodlights on */
  flood: boolean;
  /** a helicopter that is in the air (flying) */
  air: boolean;
  /** helicopter model: rotors turn while the engine runs */
  heli: boolean;
  /** water in the tank / tank size (litres), hooked up to a hydrant, and the tile being sprayed by an aerial ladder crew */
  water: number;
  tank: number;
  hydrant: boolean;
  aerial: { x: number; y: number } | null;
  /** wrecks on the flatbed */
  cargo: number;
  /** rear doors open (crew is loading a patient) */
  open: boolean;
}
export interface SnapPerson {
  id: number;
  kind: 'responder' | 'victim' | 'suspect' | 'bystander' | 'pedestrian';
  /** responder covering a suspect with a drawn pistol */
  aiming?: boolean;
  model: string;
  x: number;
  y: number;
  position: { x: number; y: number; z: number };
  heading: number;
  /** only for people that are visible in the world (not inside a vehicle, building or hospital) */
  state: string;
  /** victims: condition for the renderer (pale skin, blood, blanket, stretcher) */
  info?: { health: number; treated: boolean; incidentKind: string; /** the paramedic carrying this casualty (tile position and heading) */ carrier?: { x: number; y: number; heading: number }; /** being slid into a vehicle: progress 0..1 and the vehicle */ loading?: { t: number; vehicleId: number } };
  /** a firefighter whose hose is connected: the vehicle the hose comes from, and (once deployed) the point being sprayed */
  hose?: { fromX: number; fromY: number; /** the laid route of the hose, vehicle first */ trail?: { x: number; y: number }[]; spray?: { x: number; y: number; buildingId: string } };
}
export interface SnapCar {
  id: number;
  model: string;
  type: 'car' | 'van' | 'bike';
  braking: boolean;
  /** turn indicator: -1 left, 0 none, 1 right */
  signal: number;
  speed: number;
  x: number;
  y: number;
  position: { x: number; y: number; z: number };
  heading: number;
}
export interface SnapBuilding {
  id: string;
  model: string;
  x: number;
  y: number;
  w: number;
  h: number;
  heightMeters: number;
  floors: number;
  roof: string;
  fire: number;
  wet: number;
  damage: number;
  destroyed: boolean;
}
export interface SnapIncident {
  id: number;
  kind: string;
  severity: number;
  x: number;
  y: number;
  secured: boolean;
  defusing: boolean;
  defused: boolean;
  /** a wreck is being lifted onto this tow truck: progress 0..1 */
  clearing?: { t: number; vehicleId: number };
  /** the front door of the building involved (for scene props) and the building's size in tiles */
  door?: { x: number; y: number };
  building?: { x: number; y: number; w: number; h: number };
}
export interface RenderSnapshot {
  time: number;
  /** 0 = east-west traffic has green, 1 = north-south */
  lightPhase: 0 | 1;
  /** all signals red (clearance interval) */
  lightsRed: boolean;
  vehicles: SnapVehicle[];
  people: SnapPerson[];
  cars: SnapCar[];
  buildings: SnapBuilding[];
  incidents: SnapIncident[];
  obstacles: { x: number; y: number; kind: string }[];
  hydrants: { x: number; y: number }[];
  /** wind direction (unit vector, tile space) and strength */
  wind: { x: number; y: number; strength: number };
  /** it is raining (visual weather; traffic drives slower) */
  raining: boolean;
  /** explosions of the last seconds (the renderer plays each id once) */
  explosions: { id: number; x: number; y: number; age: number }[];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Build a snapshot. `alpha` (0..1) is the fraction between the previous and the current simulation tick. */
export function createSnapshot(world: World, alpha = 1): RenderSnapshot {
  const ix = (e: { px: number; x: number }) => lerp(e.px, e.x, alpha);
  const iy = (e: { py: number; y: number }) => lerp(e.py, e.y, alpha);
  const snap: RenderSnapshot = { time: world.time, lightPhase: world.lightPhase, lightsRed: world.lightsRed, vehicles: [], people: [], cars: [], buildings: [], incidents: [], obstacles: [], hydrants: world.hydrants, wind: world.wind, raining: world.raining, explosions: world.explosions.filter(e => world.time - e.time < 8).map(e => ({ id: e.id, x: e.x, y: e.y, age: world.time - e.time })) };
  const aerial = new Map<number, { x: number; y: number }>();
  const defusing = new Set<number>();
  const loading = new Set<number>();
  for (const r of world.responders.values()) {
    const t = r.task;
    if ((t?.type === 'extinguish' || t?.type === 'cool') && t.deploy >= 2.5) {
      const v = world.vehicles.get(r.vehicleId), b = world.buildings.get(t.buildingId);
      if (v && b && world.vehicleDef(v).equipment.includes('aerial_ladder')) aerial.set(v.id, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
    }
    if (t?.type === 'defuse' && !r.inVehicle) defusing.add(t.incidentId);
    if (t?.type === 'load' && !r.inVehicle) loading.add(r.vehicleId);
  }

  for (const v of world.vehicles.values()) {
    const def = world.vehicleDef(v), x = ix(v), y = iy(v);
    snap.vehicles.push({
      id: v.id, model: modelId('vehicle', v.defId, def.model), category: v.category, x, y, position: tileToWorld3D(x, y), heading: v.angle, yaw: headingToYaw(v.angle),
      size: vehicleDimensions(def), lights: v.lights, moving: v.path.length > 0, air: !!def.flying && v.path.length > 0, heli: !!def.flying, flood: v.defId === 'light_unit' && !v.path.length && !v.returning && world.isNight,
      water: v.water, tank: def.tank ?? 0, hydrant: v.hydrant && !world.isParking(Math.floor(v.x), Math.floor(v.y)), aerial: aerial.get(v.id) ?? null, cargo: v.cargo, open: loading.has(v.id),
    });
  }
  for (const r of world.responders.values()) {
    if (r.inVehicle) continue;
    const x = ix(r), y = iy(r);
    const person: SnapPerson = { id: r.id, kind: 'responder', model: modelId('person', r.role, world.roleDef(r).model), x, y, position: tileToWorld3D(x, y), heading: r.angle, state: r.task?.type ?? 'idle', aiming: r.aiming !== null };
    if (r.task?.type === 'extinguish' || r.task?.type === 'cool') {
      const veh = world.vehicles.get(r.vehicleId);
      const b = world.buildings.get(r.task.buildingId);
      if (veh) {
        person.hose = { fromX: ix(veh), fromY: iy(veh) };
        if (b && r.task.deploy >= 2.5) person.hose.spray = { x: Math.max(b.x, Math.min(b.x + b.w, r.x)), y: Math.max(b.y, Math.min(b.y + b.h, r.y)), buildingId: b.id };
      }
    }
    if (r.trail && r.trail.length > 1) {
      const veh = world.vehicles.get(r.vehicleId);
      person.hose = { ...(person.hose ?? { fromX: veh ? ix(veh) : r.trail[0].x, fromY: veh ? iy(veh) : r.trail[0].y }), trail: r.trail.map(p => ({ x: p.x, y: p.y })) };
    }
    snap.people.push(person);
  }
  for (const v of world.victims.values()) {
    if (v.transport !== 'scene' && v.transport !== 'carried' && v.transport !== 'dead') continue;
    const x = ix(v), y = iy(v);
    snap.people.push({ id: v.id, kind: 'victim', model: modelId('person', v.transport === 'dead' ? 'victim_dead' : 'victim'), x, y, position: tileToWorld3D(x, y), heading: 0, state: v.transport, info: { health: v.health, treated: v.treated, incidentKind: world.incidents.get(v.incidentId)?.defId ?? '', carrier: v.transport === 'carried' && v.carriedBy !== null && world.responders.get(v.carriedBy) ? { x: ix(world.responders.get(v.carriedBy)!), y: iy(world.responders.get(v.carriedBy)!), heading: world.responders.get(v.carriedBy)!.angle } : undefined, loading: v.loadT > 0 && v.carriedBy !== null && world.responders.get(v.carriedBy) ? { t: v.loadT, vehicleId: world.responders.get(v.carriedBy)!.vehicleId } : undefined } });
  }
  for (const s of world.suspects.values()) { if (s.mode === 'boarded') continue; snap.people.push({ id: s.id, kind: 'suspect', model: modelId('person', 'suspect'), x: s.x, y: s.y, position: tileToWorld3D(s.x, s.y), heading: s.angle, state: s.arrested ? (s.mode === 'escorted' ? 'escorted' : 'arrested') : s.mode === 'flee' ? 'fleeing' : s.mode === 'surrender' ? 'surrender' : 'free' }); }
  for (const b of world.bystanders.values()) {
    const x = ix(b), y = iy(b);
    snap.people.push({ id: b.id, kind: 'bystander', model: modelId('person', `pedestrian_${b.color}`), x, y, position: tileToWorld3D(x, y), heading: b.angle, state: b.leaving ? 'leaving' : 'watching' });
  }
  for (const p of world.pedestrians) {
    const x = ix(p), y = iy(p);
    snap.people.push({ id: p.id, kind: 'pedestrian', model: modelId('person', `pedestrian_${p.color}`), x, y, position: tileToWorld3D(x, y), heading: p.angle, state: p.path.length ? 'walking' : 'idle' });
  }
  for (const c of world.civilians) {
    const x = ix(c), y = iy(c);
    snap.cars.push({ id: c.id, type: c.type, braking: c.braking, signal: c.signal, speed: c.v, model: modelId('vehicle', `civilian_${c.color}`), x, y, position: tileToWorld3D(x, y), heading: c.angle });
  }
  for (const b of world.buildings.values()) {
    const heightMeters = buildingHeightMeters(b);
    snap.buildings.push({
      id: b.id, model: modelId('building', `${b.type}_${b.roof ?? 'flat'}`), x: b.x, y: b.y, w: b.w, h: b.h, heightMeters, floors: b.floors ?? Math.max(1, Math.round(heightMeters / 3.2)),
      roof: b.roof ?? 'flat', fire: b.fire, wet: b.wet, damage: b.damage, destroyed: b.destroyed,
    });
  }
  const clearing = new Map<number, { t: number; vehicleId: number }>();
  for (const r of world.responders.values()) if (r.task?.type === 'clear' && !r.inVehicle) {
    const veh = world.vehicles.get(r.vehicleId);
    if (veh && world.vehicleDef(veh).id === 'tow_truck') clearing.set(r.task.incidentId, { t: Math.min(1, r.task.progress), vehicleId: veh.id });
  }
  for (const i of world.incidents.values()) snap.incidents.push({ id: i.id, kind: i.defId, severity: i.severity, x: i.x, y: i.y, secured: i.secured, defusing: defusing.has(i.id), defused: i.defused, clearing: clearing.get(i.id), ...(i.buildingId && world.buildings.get(i.buildingId) ? { door: world.buildings.get(i.buildingId)!.door, building: (({ x, y, w, h }) => ({ x, y, w, h }))(world.buildings.get(i.buildingId)!) } : {}) });
  for (const i of world.incidents.values()) for (const o of i.obstacle) snap.obstacles.push({ x: o.x, y: o.y, kind: i.defId });
  return snap;
}

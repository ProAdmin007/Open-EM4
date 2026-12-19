import { SIM_DT, World, type WorldOptions, type SaveGame, type OrderTarget } from '../sim/world';
import type { Ability, Content, GameEvent } from '../sim/types';
import type { AudioEngine } from './audio';
import { Commands, pickUnit, pickVehicle } from './selection';
import { Three3DRenderer } from './three-renderer';
import { createSnapshot } from '../sim/snapshot';

/**
 * The running game: owns the world, the frame loop (fixed-step simulation, events, audio), the keyboard and the
 * commands used by the HUD. Drawing, the camera and mouse input live in the 3D renderer (three-renderer.ts).
 */
export class Game {
  world: World | null = null;
  state: 'menu' | 'playing' | 'gameover' = 'menu';
  speed = 1;
  selected = new Set<number>();
  inspect: OrderTarget | null = null;
  edgeScroll = false;
  groups = new Map<number, number[]>();
  audio: AudioEngine | null = null;
  /** Frames drawn so far, and a smoothed frames-per-second figure. */
  frame = 0;
  fps = 60;
  readonly renderer: Three3DRenderer;
  private listeners: ((e: GameEvent) => void)[] = [];
  private acc = 0;
  private alpha = 1;
  private lastTime = -1;
  private commands = new Commands(this);

  constructor(readonly content: Content) {
    this.renderer = new Three3DRenderer(this);
    const resize = () => this.renderer.resize(window.innerWidth, window.innerHeight);
    window.addEventListener('resize', resize);
    resize();
    this.bindKeys();
    this.startWorld({ seed: 1, difficulty: 'normal', freeplay: false, traffic: true });
    const loop = (time: number) => {
      requestAnimationFrame(loop); // first, so one failing frame does not stop the game
      this.update(time);
    };
    requestAnimationFrame(loop);
  }

  onEvent(fn: (e: GameEvent) => void): void {
    this.listeners.push(fn);
  }

  // ---------- game lifecycle ----------
  startWorld(opts: WorldOptions, save?: SaveGame): void {
    this.world = save ? World.fromSave(this.content, save) : World.create(this.content, opts);
    this.selected.clear();
    this.inspect = null;
    this.acc = 0;
    this.renderer.load(this.world);
    const st = [...this.world.buildings.values()].find(b => b.type === 'station');
    if (st) this.centerOn(st.x + st.w / 2, st.y + st.h / 2);
  }

  begin(opts: WorldOptions, save?: SaveGame): void {
    this.startWorld({ ...opts, traffic: true }, save);
    this.state = 'playing';
    this.speed = 1;
    const first = [...this.world!.vehicles.values()][0];
    if (first) this.centerOn(first.x, first.y);
  }

  toMenu(): void {
    this.startWorld({ seed: Date.now() & 0xffff, difficulty: 'normal', freeplay: false, traffic: true });
    this.state = 'menu';
    this.speed = 1;
    this.centerOn(51, 36);
  }

  setSpeed(s: number): void {
    this.speed = s;
  }
  togglePause(): void {
    this.speed = this.speed === 0 ? 1 : 0;
  }

  // ---------- commands (used by input and HUD; shared with the renderer's mouse input, see selection.ts) ----------
  selectedVehicleIds(): number[] { return this.commands.selectedVehicleIds(); }
  selectedResponderIds(): number[] { return this.commands.selectedResponderIds(); }
  cmdDismount(): void { this.commands.cmdDismount(); }
  cmdReturn(): void { this.commands.cmdReturn(); }
  cmdCool(): void { this.commands.cmdCool(); }
  cmdBackup(defId: string): void { this.commands.cmdBackup(defId); }
  cmdPatrol(): void { this.commands.cmdPatrol(); }
  cmdDispatch(incidentId: number): void { this.commands.cmdDispatch(incidentId); }
  get prio(): 1 | 2 { return this.commands.prio; }
  set prio(p: 1 | 2) { this.commands.prio = p; }
  cmdDeploy(): void { this.commands.cmdDeploy(); }
  cmdHospital(): void { this.commands.cmdHospital(); }
  cmdBoard(): void { this.commands.cmdBoard(); }
  cmdStop(): void { this.commands.cmdStop(); }
  cmdHydrant(): void { this.commands.cmdHydrant(); }
  cmdExtendHose(): void { this.commands.cmdExtendHose(); }
  cmdEquipment(item: string): void { this.commands.cmdEquipment(item); }
  cmdAbility(a: Ability): void { this.commands.cmdAbility(a); }
  groupSummary(): { n: number; count: number }[] { return this.commands.groupSummary(); }
  setGroup(n: number): void { this.commands.setGroup(n); }
  /** Recall a control group (digit key or HUD chip); asking twice quickly centres the camera on it. */
  recallGroup(n: number): void {
    const at = this.commands.recallGroup(n);
    if (at) this.centerOn(at.x, at.y);
  }
  selectCrew(): void { this.commands.selectCrew(); }
  select(ids: number[], additive = false): void { this.commands.select(ids, additive); }
  pickVehicle(x: number, y: number): number | null { return pickVehicle(this.world!, x, y); }
  pickUnit(x: number, y: number): number | null { return pickUnit(this.world!, x, y); }

  // ---------- camera ----------
  centerOn(tx: number, ty: number): void { this.renderer.centerOn(tx, ty); }
  zoomBy(f: number): void { this.renderer.zoomBy(f); }
  /** Tile coordinates under a screen position (relative to the canvas). */
  screenToTile(sx: number, sy: number): { x: number; y: number } | null { return this.renderer.screenToTile(sx, sy); }
  /** Screen position (relative to the canvas) of a tile coordinate. Used by tests and the HUD. */
  tileToScreen(tx: number, ty: number): { x: number; y: number } { return this.renderer.tileToScreen(tx, ty); }

  // ---------- keyboard ----------
  private bindKeys(): void {
    const actions: Record<string, () => void> = {
      ' ': () => this.togglePause(),
      e: () => this.cmdDismount(),
      r: () => this.cmdBoard(),
      x: () => this.cmdStop(),
      h: () => this.cmdReturn(),
      z: () => this.cmdHospital(),
      b: () => this.cmdDeploy(),
      k: () => this.cmdCool(),
      p: () => this.cmdPatrol(),
      y: () => this.cmdHydrant(),
      f1: () => this.setSpeed(1),
      f2: () => this.setSpeed(2),
      f3: () => this.setSpeed(4),
      escape: () => { this.selected.clear(); this.inspect = null; },
      f: () => {
        const id = [...this.selected][0];
        const e = this.world!.vehicles.get(id) ?? this.world!.responders.get(id);
        if (e) this.centerOn(e.x, e.y);
      },
    };
    window.addEventListener('keydown', ev => {
      if (this.state !== 'playing' || !this.world) return;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes((ev.target as HTMLElement)?.tagName)) return;
      // control groups, as in Emergency 4: Ctrl (or Alt) + 1-9 stores the selection, 1-9 recalls it, twice quickly centres the camera on it
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(ev.code);
      if (m) {
        const n = Number(m[1]);
        if (ev.ctrlKey || ev.altKey || ev.metaKey) { ev.preventDefault(); this.setGroup(n); }
        else if (!ev.shiftKey && !ev.repeat) this.recallGroup(n);
        return;
      }
      if (ev.ctrlKey || ev.altKey || ev.metaKey) return; // browser shortcuts such as Ctrl+R
      const action = actions[ev.key.toLowerCase()];
      if (!action) return;
      ev.preventDefault(); // space must not also press the focused button; F1-F3 must not open browser help or search
      if (!ev.repeat) action();
    });
  }

  // ---------- per frame ----------
  private update(time: number): void {
    // real elapsed time: the simulation keeps real-time pace even when rendering is slow
    const dt = this.lastTime < 0 ? 0 : Math.min(Math.max((time - this.lastTime) / 1000, 0), 0.25);
    this.lastTime = time;
    this.frame++;
    if (dt > 0) this.fps += (1 / Math.max(dt, 1 / 240) - this.fps) * 0.05;
    const w = this.world;
    if (!w) return;
    if (this.speed > 0 && this.state !== 'gameover') {
      this.acc += dt * this.speed;
      let steps = 0;
      const t0 = performance.now();
      while (this.acc >= SIM_DT && steps < 40 && (steps < 2 || performance.now() - t0 < 40)) { w.tick(SIM_DT); this.acc -= SIM_DT; steps++; }
      if (this.acc >= SIM_DT) this.acc = 0; // cannot keep up: drop the backlog instead of a spiral of death
      this.alpha = Math.min(1, this.acc / SIM_DT);
      for (const e of w.drainEvents()) {
        if (this.state === 'playing') this.listeners.forEach(f => f(e));
        if ((e.type === 'game_over' || e.type === 'mission_complete') && this.state === 'playing') this.state = 'gameover';
      }
    }
    this.normaliseSelection();
    this.renderer.render(createSnapshot(w, this.alpha), dt);
    this.audio?.update(w, this.renderer.cameraTile(), this.state === 'playing', this.speed === 0);
  }

  private normaliseSelection(): void {
    const w = this.world!;
    let changed = false;
    const next = new Set<number>();
    for (const id of this.selected) {
      const r = w.responders.get(id);
      if (r) { if (r.inVehicle) { next.add(r.vehicleId); changed = true; } else next.add(id); }
      else if (w.vehicles.has(id)) next.add(id);
      else changed = true;
    }
    if (changed) this.selected = next;
  }
}

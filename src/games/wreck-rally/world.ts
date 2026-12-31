import { Box, Chain, Circle, Polygon, RevoluteJoint, WeldJoint, WheelJoint, World, type Body, type Fixture, type Joint, type Shape as PShape, type Vec2Value } from 'planck';
import type { SoundName } from '../../core/sound';
import { groundAt, groundNear, type Course, type Hazard } from './courses';
import type { Cause, Status } from './rules';
import { rideHeight, VEHICLES, type Seat, type Shape, type VehicleDef, type VehicleId } from './vehicles';

export const DT = 1 / 60;
/** Metres of course visible across the TV. */
export const VIEW_W = 40;
export const VIEW_H = (VIEW_W * 9) / 16;
const G = 10;

const CAT_TERRAIN = 1;
const CAT_PLAYER = 2;
const CAT_DEBRIS = 4;
const CAT_HAZARD = 8;
const CAT_GHOST = 16;
const MASK_PLAYER = CAT_TERRAIN | CAT_PLAYER | CAT_DEBRIS | CAT_HAZARD;
const MASK_DEBRIS = CAT_TERRAIN | CAT_PLAYER | CAT_DEBRIS | CAT_HAZARD;
const MASK_HAZARD = CAT_PLAYER | CAT_DEBRIS;

// Damage thresholds: velocity change (m/s) from a single impact, and joint strength in g.
export const HEAD_DV = 11;
export const TORSO_DV = 19;
export const LIMB_DV = 24;
export const NECK_G = 75;
export const BONE_G = 110;
export const SEAT_G = 26;
export const GRIP_G = 14;
const LIMB_DENSITY = 20;
const LEAN = 3.2;
const KILL_WINDOW = 3;
const START_GAP = 2.6;
const ACCEL = 11;
const STUCK_S = 8;

export type PartName = 'head' | 'torso' | 'uarmL' | 'larmL' | 'uarmR' | 'larmR' | 'thighL' | 'shinL' | 'thighR' | 'shinR';
const LIMBS: PartName[] = ['uarmL', 'larmL', 'uarmR', 'larmR', 'thighL', 'shinL', 'thighR', 'shinR'];

export interface Link {
  j: Joint;
  a: PartName | 'veh';
  b: PartName;
  limit: number;
  kind: 'bone' | 'seat' | 'grip';
}

export interface Rider {
  rig: Rig;
  kid: boolean;
  scale: number;
  parts: Partial<Record<PartName, Body>>;
  links: Link[];
  alive: boolean;
  /** Thrown off the vehicle (or ejected). */
  loose: boolean;
  impaled: number;
  lastCause: Cause;
}

export interface Rig {
  racer: Racer;
  def: VehicleDef;
  chassis: Body;
  wheels: Body[];
  motors: WheelJoint[];
  /** Drive torque per motor, capped so launches stay controllable. */
  torque: number;
  /** Wheel spin (rad/s) for top speed. */
  spin: number;
  rider: Rider;
  kid: Rider | null;
  bodies: Body[];
  mass: number;
  ghost: boolean;
}

export interface Racer {
  id: string;
  idx: number;
  color: string;
  vehicle: VehicleId;
  rig: Rig | null;
  corpses: Rig[];
  status: Status;
  place: number;
  respawnAt: number;
  ghostUntil: number;
  lowSince: number;
  /** Furthest chassis x and when it was reached, to rescue stuck riders. */
  bestX: number;
  bestAt: number;
  gas: number;
  lean: number;
  readyAt: number;
  thrustUntil: number;
  bounceAt: number;
  boostAt: number;
  lastHit: { by: string; t: number } | null;
  deaths: number;
  kills: number;
  progress: number;
  active: boolean;
}

export type FxColor = 'red' | 'green' | 'blue' | 'white' | 'fire' | 'melon' | 'smoke';
export type Fx =
  | { t: 'blood'; x: number; y: number; vx: number; vy: number; n: number; spread: number; c: FxColor }
  | { t: 'gib'; x: number; y: number; vx: number; vy: number; n: number; c: string }
  | { t: 'boom'; x: number; y: number; r: number }
  | { t: 'ring'; x: number; y: number; r: number }
  | { t: 'sound'; s: SoundName };

export interface DeathEvent {
  victim: string;
  killer: string | null;
  cause: Cause;
}

export type Tag =
  | { k: 'ground' }
  | { k: 'spike' }
  | { k: 'saw' }
  | { k: 'tramp' }
  | { k: 'crusher' }
  | { k: 'ball' }
  | { k: 'shot'; shot: Shot }
  | { k: 'barrel'; barrel: Barrel }
  | { k: 'part'; r: Rider; part: PartName }
  | { k: 'veh'; rig: Rig }
  | { k: 'blade'; rig: Rig };

export interface PartData {
  part: PartName;
  len: number;
  w: number;
  rider: Rider;
  acid?: boolean;
}

export interface Shot {
  body: Body;
  r: number;
  owner: string | null;
  melon: boolean;
  until: number;
  alive: boolean;
}

export interface Barrel {
  body: Body;
  alive: boolean;
  fuse: number;
  by: string | null;
}

export interface Mine {
  x: number;
  y: number;
  owner: string | null;
  armedAt: number;
  live: boolean;
  rearmAt: number;
}

interface Emitter {
  body: Body;
  local: Vec2Value;
  until: number;
  c: FxColor;
}

export interface Entrant {
  id: string;
  color: string;
  vehicle: VehicleId;
}

type V = { x: number; y: number };
const v = (x: number, y: number): V => ({ x, y });
const add = (a: V, b: V): V => v(a.x + b.x, a.y + b.y);
const sub = (a: V, b: V): V => v(a.x - b.x, a.y - b.y);
const mul = (a: V, s: number): V => v(a.x * s, a.y * s);
const len = (a: V) => Math.hypot(a.x, a.y);

function wrap(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Two-bone IK: the middle joint for a chain from `a` towards `t`. `bend` picks the side. */
function ik(a: V, t: V, l1: number, l2: number, bend: 1 | -1): { mid: V; end: V } {
  const d0 = len(sub(t, a));
  const d = Math.min(Math.max(d0, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.005);
  const base = Math.atan2(t.y - a.y, t.x - a.x);
  const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const ang = base + bend * Math.acos(Math.min(1, Math.max(-1, cos)));
  return { mid: add(a, v(Math.cos(ang) * l1, Math.sin(ang) * l1)), end: add(a, v(Math.cos(base) * d, Math.sin(base) * d)) };
}

function toShape(s: Shape): PShape {
  if (s.t === 'box') return new Box(s.w / 2, s.h / 2, v(s.x, s.y), s.a ?? 0);
  if (s.t === 'circle') return new Circle(v(s.x, s.y), s.r);
  return new Polygon(s.p.map(([x, y]) => v(x, y)));
}

const tagOf = (f: Fixture) => f.getUserData() as Tag | undefined;

export class RaceWorld {
  readonly world: World;
  readonly course: Course;
  readonly racers: Racer[] = [];
  readonly ground: Body;
  t = 0;
  started = false;
  /** Wall-clock (TV) time the race starts. */
  goAt = Infinity;
  paused = false;
  cam = { x: -6, cy: 6 };
  readonly saws: { h: Extract<Hazard, { t: 'saw' }>; body: Body }[] = [];
  readonly crushers: { h: Extract<Hazard, { t: 'crusher' }>; body: Body }[] = [];
  readonly balls: { h: Extract<Hazard, { t: 'ball' }>; body: Body }[] = [];
  readonly cannons: { h: Extract<Hazard, { t: 'cannon' }>; next: number; flash: number }[] = [];
  readonly spikes: Extract<Hazard, { t: 'spikes' }>[] = [];
  readonly boosts: Extract<Hazard, { t: 'boost' }>[] = [];
  readonly tramps: { h: Extract<Hazard, { t: 'tramp' }>; at: number }[] = [];
  readonly acids: Extract<Hazard, { t: 'acid' }>[] = [];
  readonly mines: Mine[] = [];
  readonly barrels: Barrel[] = [];
  readonly shots: Shot[] = [];
  fx: Fx[] = [];
  deaths: DeathEvent[] = [];
  finishes: string[] = [];
  private emitters: Emitter[] = [];
  private gone = new WeakSet<Joint>();
  private begins: [Fixture, Fixture, V | null][] = [];
  private hits: [Fixture, Fixture, number][] = [];
  private places = 0;
  private steps = 0;
  private last = 0;
  private acc = 0;

  constructor(course: Course, entrants: Entrant[]) {
    this.course = course;
    this.world = new World({ gravity: v(0, -G) });
    this.world.on('remove-joint', (j: Joint) => this.gone.add(j));
    this.world.on('begin-contact', (c) => {
      const fa = c.getFixtureA();
      const fb = c.getFixtureB();
      const ta = tagOf(fa);
      const tb = tagOf(fb);
      if (!ta || !tb || (!this.interesting(ta) && !this.interesting(tb))) return;
      const m = c.getWorldManifold(null);
      const p = m && m.points.length ? v(m.points[0].x, m.points[0].y) : null;
      this.begins.push([fa, fb, p]);
    });
    this.world.on('post-solve', (c, imp) => {
      const n = imp.normalImpulses;
      const total = (n[0] ?? 0) + (n[1] ?? 0);
      if (total < 1.5) return;
      const fa = c.getFixtureA();
      const fb = c.getFixtureB();
      const ta = tagOf(fa);
      const tb = tagOf(fb);
      if (!ta || !tb) return;
      if (ta.k === 'part' || tb.k === 'part' || ta.k === 'barrel' || tb.k === 'barrel' || ta.k === 'shot' || tb.k === 'shot') this.hits.push([fa, fb, total]);
    });

    this.ground = this.world.createBody({ type: 'static' });
    for (const chain of course.chains) {
      this.ground.createFixture({ shape: new Chain(chain.map(([x, y]) => v(x, y)), false), friction: 0.9, filterCategoryBits: CAT_TERRAIN, userData: { k: 'ground' } satisfies Tag });
    }
    for (const h of course.hazards) this.buildHazard(h);

    // Staggered start, the first entrant at the front.
    entrants.forEach((e, idx) => {
      const r: Racer = {
        id: e.id, idx, color: e.color, vehicle: e.vehicle, rig: null, corpses: [], status: 'ride', place: 0, respawnAt: 0, ghostUntil: 0, lowSince: 0, bestX: -Infinity, bestAt: 0,
        gas: 0, lean: 0, readyAt: 0, thrustUntil: 0, bounceAt: 0, boostAt: 0, lastHit: null, deaths: 0, kills: 0, progress: 0, active: true,
      };
      this.racers.push(r);
      r.rig = this.buildRig(r, -START_GAP * idx, false);
    });
    this.cam.x = -START_GAP * Math.max(0, entrants.length - 1) - 2.5;
    this.cam.cy = groundNear(course, 0, 2) + VIEW_H * 0.32;
  }

  private interesting(t: Tag): boolean {
    return t.k === 'part' || t.k === 'veh' || t.k === 'blade' || t.k === 'shot';
  }

  // ---------- building ----------

  private buildHazard(h: Hazard): void {
    const w = this.world;
    switch (h.t) {
      case 'saw': {
        const body = w.createBody({ type: 'kinematic', position: v(h.x, h.y), angularVelocity: -14 });
        body.createFixture({ shape: new Circle(h.r), isSensor: true, filterCategoryBits: CAT_HAZARD, filterMaskBits: MASK_HAZARD, userData: { k: 'saw' } satisfies Tag });
        this.saws.push({ h, body });
        break;
      }
      case 'spikes': {
        for (let x = h.x; x + 0.5 <= h.x + h.w + 0.01; x += 0.5) {
          this.ground.createFixture({
            shape: new Polygon([v(x, h.y), v(x + 0.5, h.y), v(x + 0.25, h.y + 0.75)]), filterCategoryBits: CAT_TERRAIN, friction: 0.9, userData: { k: 'spike' } satisfies Tag,
          });
        }
        this.spikes.push(h);
        break;
      }
      case 'crusher': {
        const body = w.createBody({ type: 'kinematic', position: v(h.x, h.y + h.h / 2 + h.rise) });
        body.createFixture({ shape: new Box(h.w / 2, h.h / 2), filterCategoryBits: CAT_HAZARD, filterMaskBits: MASK_HAZARD, friction: 0.6, userData: { k: 'crusher' } satisfies Tag });
        this.crushers.push({ h, body });
        break;
      }
      case 'ball': {
        const anchor = w.createBody({ type: 'static', position: v(h.x, h.y) });
        const body = w.createBody({ type: 'dynamic', position: v(h.x + Math.sin(h.swing) * h.len, h.y - Math.cos(h.swing) * h.len) });
        body.createFixture({ shape: new Circle(h.r), density: 25, restitution: 0.2, filterCategoryBits: CAT_HAZARD, filterMaskBits: MASK_HAZARD, userData: { k: 'ball' } satisfies Tag });
        w.createJoint(new RevoluteJoint({}, anchor, body, v(h.x, h.y)));
        this.balls.push({ h, body });
        break;
      }
      case 'cannon':
        this.ground.createFixture({ shape: new Box(0.6, 0.5, v(h.x, h.y - 0.6)), filterCategoryBits: CAT_TERRAIN, userData: { k: 'ground' } satisfies Tag });
        this.cannons.push({ h, next: 1, flash: -1 });
        break;
      case 'barrel': {
        const body = w.createBody({ type: 'dynamic', position: v(h.x, h.y) });
        const barrel: Barrel = { body, alive: true, fuse: 0, by: null };
        body.createFixture({ shape: new Box(0.3, 0.42), density: 4, friction: 0.6, filterCategoryBits: CAT_DEBRIS, filterMaskBits: MASK_DEBRIS, userData: { k: 'barrel', barrel } satisfies Tag });
        this.barrels.push(barrel);
        break;
      }
      case 'mine':
        this.mines.push({ x: h.x, y: h.y, owner: null, armedAt: 0, live: true, rearmAt: 0 });
        break;
      case 'boost':
        this.boosts.push(h);
        break;
      case 'tramp':
        this.ground.createFixture({ shape: new Box(h.w / 2, 0.12, v(h.x + h.w / 2, h.y + 0.12)), filterCategoryBits: CAT_TERRAIN, friction: 0.4, userData: { k: 'tramp' } satisfies Tag });
        this.tramps.push({ h, at: -9 });
        break;
      case 'acid':
        this.acids.push(h);
        break;
    }
  }

  private filterFor(ghost: boolean, group: number) {
    return { filterGroupIndex: group, filterCategoryBits: ghost ? CAT_GHOST : CAT_PLAYER, filterMaskBits: ghost ? CAT_TERRAIN : MASK_PLAYER };
  }

  /** Builds a vehicle with its rider standing at x. */
  private buildRig(racer: Racer, x: number, ghost: boolean): Rig {
    const def = VEHICLES[racer.vehicle];
    const group = -(racer.idx + 1);
    const filter = this.filterFor(ghost, group);
    const o = v(x, groundNear(this.course, x, 1.4) + rideHeight(def) + 0.12);
    const chassis = this.world.createBody({ type: 'dynamic', position: o, angularDamping: 0.4 });
    const rig = { racer, def, chassis, wheels: [], motors: [], bodies: [chassis], mass: 0, ghost } as unknown as Rig;
    for (const s of def.body) chassis.createFixture({ shape: toShape(s), density: def.density, friction: 0.6, restitution: 0.05, ...filter, userData: { k: 'veh', rig } satisfies Tag });
    if (def.blade) {
      const [bx, by, br] = def.blade;
      chassis.createFixture({ shape: new Circle(v(bx, by), br), isSensor: true, density: 0, ...filter, userData: { k: 'blade', rig } satisfies Tag });
    }
    const springs: WheelJoint[] = [];
    for (const wd of def.wheels) {
      const wheel = this.world.createBody({ type: 'dynamic', position: v(o.x + wd.x, o.y + wd.y), angularDamping: 0.2 });
      wheel.createFixture({ shape: new Circle(wd.r), density: 20, friction: 1.2, restitution: 0.1, ...filter, userData: { k: 'veh', rig } satisfies Tag });
      wheel.setUserData({ wheel: wd });
      const motor = this.world.createJoint(new WheelJoint({ enableMotor: wd.drive, maxMotorTorque: def.torque, motorSpeed: 0, frequencyHz: 5, dampingRatio: 0.75 }, chassis, wheel, wheel.getPosition(), v(0, 1)));
      if (motor) springs.push(motor);
      rig.wheels.push(wheel);
      rig.bodies.push(wheel);
      if (motor && wd.drive) rig.motors.push(motor);
    }
    rig.rider = this.buildRider(rig, def.rider, 1, o, filter);
    rig.kid = def.kid ? this.buildRider(rig, def.kid, 0.6, o, filter) : null;
    rig.mass = rig.bodies.reduce((m, b) => m + b.getMass(), 0);
    // planck derives spring stiffness from the (light) wheel mass, so pick a frequency that holds the real load with ~5 cm sag.
    const load = (rig.mass * 10) / Math.max(1, springs.length);
    const drive = def.wheels.filter((wd) => wd.drive);
    const r0 = drive.length ? drive[0].r : 0.3;
    rig.spin = def.speed / r0;
    rig.torque = Math.min(def.torque, (ACCEL * rig.mass * r0) / Math.max(1, drive.length));
    for (const j of springs) {
      const k = load / 0.05;
      const hz = Math.sqrt(k / j.getBodyB().getMass()) / (2 * Math.PI);
      j.setSpringFrequencyHz(Math.min(24, hz));
      j.setSpringDampingRatio(0.8);
    }
    return rig;
  }

  private buildRider(rig: Rig, seat: Seat, s: number, o: V, filter: ReturnType<RaceWorld['filterFor']>): Rider {
    const rider: Rider = { rig, kid: s < 1, scale: s, parts: {}, links: [], alive: true, loose: false, impaled: 0, lastCause: 'impact' };
    const hip = add(o, v(seat.hip[0], seat.hip[1]));
    const up = v(Math.sin(seat.tilt), Math.cos(seat.tilt));
    const neck = add(hip, mul(up, 0.55 * s));
    const shoulder = add(hip, mul(up, 0.5 * s));
    const torsoAngle = Math.atan2(up.y, up.x);

    const fixture = (body: Body, shape: PShape, part: PartName) =>
      body.createFixture({ shape, density: LIMB_DENSITY, friction: 0.7, restitution: 0.05, ...filter, userData: { k: 'part', r: rider, part } satisfies Tag });
    const limb = (part: PartName, a: V, b: V, w: number) => {
      const l = len(sub(b, a));
      const body = this.world.createBody({ type: 'dynamic', position: mul(add(a, b), 0.5), angle: Math.atan2(b.y - a.y, b.x - a.x), angularDamping: 0.6 });
      fixture(body, new Box(l / 2, w / 2), part);
      body.setUserData({ part, len: l, w, rider } satisfies PartData);
      rider.parts[part] = body;
      rig.bodies.push(body);
      return body;
    };
    limb('torso', hip, neck, 0.26 * s);
    const head = this.world.createBody({ type: 'dynamic', position: add(hip, mul(up, 0.69 * s)), angle: torsoAngle, angularDamping: 0.6 });
    fixture(head, new Circle(0.13 * s), 'head');
    head.setUserData({ part: 'head', len: 0.13 * s, w: 0.26 * s, rider } satisfies PartData);
    rider.parts.head = head;
    rig.bodies.push(head);

    const bone = (a: PartName, b: PartName, at: V, zero: number, lo: number, hi: number, strength: number) => {
      const A = rider.parts[a]!;
      const B = rider.parts[b]!;
      const raw = B.getAngle() - A.getAngle();
      const a0 = wrap(raw - zero);
      const j = this.world.createJoint(new RevoluteJoint({
        bodyA: A, bodyB: B, localAnchorA: A.getLocalPoint(at), localAnchorB: B.getLocalPoint(at),
        enableLimit: true, lowerAngle: Math.min(lo, a0), upperAngle: Math.max(hi, a0), referenceAngle: raw - a0,
        enableMotor: true, motorSpeed: 0, maxMotorTorque: 5 * s * s,
      }));
      if (j) rider.links.push({ j, a, b, limit: B.getMass() * G * strength, kind: 'bone' });
    };
    bone('torso', 'head', neck, 0, -0.5, 0.5, NECK_G);

    const chassis = rig.chassis;
    const attach = (b: PartName, at: V, kind: 'seat' | 'grip', limit: number) => {
      const B = rider.parts[b]!;
      const j = kind === 'seat'
        ? this.world.createJoint(new WeldJoint({}, chassis, B, at))
        : this.world.createJoint(new RevoluteJoint({}, chassis, B, at));
      if (j) rider.links.push({ j, a: 'veh', b, limit, kind });
    };

    for (const side of ['L', 'R'] as const) {
      const ua = 0.3 * s;
      const la = 0.3 * s;
      const target = seat.grip ? add(o, v(seat.grip[0], seat.grip[1])) : add(shoulder, v((side === 'L' ? 0.25 : 0.42) * s, (side === 'L' ? 0.2 : 0.05) * s));
      const arm = ik(shoulder, target, ua, la, -1);
      limb(`uarm${side}`, shoulder, arm.mid, 0.085 * s);
      limb(`larm${side}`, arm.mid, arm.end, 0.075 * s);
      bone('torso', `uarm${side}`, shoulder, -Math.PI, -1.2, 3, BONE_G);
      bone(`uarm${side}`, `larm${side}`, arm.mid, 0, 0, 2.6, BONE_G);

      const foot = add(o, v(seat.foot[0] + (side === 'L' ? -0.03 : 0.03) * s, seat.foot[1]));
      const leg = ik(hip, foot, 0.42 * s, 0.42 * s, 1);
      limb(`thigh${side}`, hip, leg.mid, 0.13 * s);
      limb(`shin${side}`, leg.mid, leg.end, 0.11 * s);
      bone('torso', `thigh${side}`, hip, -Math.PI, -0.6, 2.6, BONE_G);
      bone(`thigh${side}`, `shin${side}`, leg.mid, 0, -2.6, 0, BONE_G);

      const riderMass = 10 * s * s;
      if (seat.grip) attach(`larm${side}`, arm.end, 'grip', riderMass * G * GRIP_G);
      attach(`shin${side}`, leg.end, 'grip', riderMass * G * GRIP_G);
    }
    const riderMass = Object.values(rider.parts).reduce((m, b) => m + b!.getMass(), 0);
    attach('torso', hip, 'seat', riderMass * G * SEAT_G);
    return rider;
  }

  // ---------- clock ----------

  /** Runs the fixed-step simulation up to wall-clock `now` (ms). Safe to call from several loops. */
  advance(now: number): void {
    if (this.last === 0) this.last = now;
    const dt = Math.min(now - this.last, 200);
    this.last = now;
    if (this.paused || dt <= 0) return;
    this.acc += dt;
    let n = 0;
    while (this.acc >= DT * 1000 && n < 6) {
      if (!this.started && now >= this.goAt) this.started = true;
      this.step();
      this.acc -= DT * 1000;
      n++;
    }
    if (n === 6) this.acc = 0;
  }

  step(): void {
    const t = this.t;
    for (const r of this.racers) this.control(r);
    this.moveHazards();
    this.begins = [];
    this.hits = [];
    this.world.step(DT, 10, 4);
    this.t += DT;
    this.steps++;
    this.processBegins();
    this.processHits();
    this.checkJoints();
    this.zones();
    this.bleed();
    this.updateCamera();
    this.lifecycle(t);
    if (this.steps % 30 === 0) this.cleanup();
    if (this.fx.length > 3000) this.fx = this.fx.slice(-500);
  }

  // ---------- controls ----------

  private controlled(r: Racer): Rig | null {
    const rig = r.rig;
    if (!rig || !rig.rider.alive || rig.rider.loose || !r.active || (r.status !== 'ride' && r.status !== 'done')) return null;
    return rig;
  }

  private control(r: Racer): void {
    const rig = r.rig;
    if (!rig) return;
    const live = this.controlled(r);
    const c = rig.chassis;
    const cp = c.getPosition();
    const gl = groundAt(this.course, cp.x - 0.6), gr = groundAt(this.course, cp.x + 0.6);
    const slope = Number.isFinite(gl) && Number.isFinite(gr) ? Math.atan2(gr - gl, 1.2) : 0;
    const pitch = wrap(c.getAngle() - slope);
    const grounded = rig.wheels.some((w) => {
      for (let ce = w.getContactList(); ce; ce = ce.next) if (ce.contact.isTouching()) return true;
      return false;
    });
    for (const m of rig.motors) {
      if (!live) {
        m.setMaxMotorTorque(rig.torque * 0.05);
        m.setMotorSpeed(0);
      } else if (!this.started) {
        m.setMaxMotorTorque(rig.torque * 3);
        m.setMotorSpeed(0);
      } else {
        // Traction control: fade the throttle as the nose rises so holding gas alone does not loop the vehicle.
        const tc = r.gas > 0 && r.lean <= 0 && pitch > 0.25 ? Math.max(0, (0.7 - pitch) / 0.45) : 1;
        m.setMaxMotorTorque(r.gas === 0 ? rig.torque * 0.06 : rig.torque * tc);
        m.setMotorSpeed(r.gas > 0 ? -rig.spin : r.gas < 0 ? rig.spin * 0.6 : 0);
      }
    }
    if (!live) return;
    const lean = this.started ? r.lean : 0;
    if (rig.def.balance) {
      const ang = wrap(c.getAngle());
      if (Math.abs(ang) < 1.3) c.applyTorque((-(ang - lean * 0.35) * 70 - c.getAngularVelocity() * 14) * rig.mass * 0.25);
    } else if (lean !== 0 && c.getAngularVelocity() * lean < 4.5) {
      c.applyTorque(lean * LEAN * rig.mass);
    } else if (lean === 0 && grounded && Math.abs(pitch) < 1.4) {
      // Weak gyro so a hands-off ride stays upright; any lean input overrides it.
      c.applyTorque((-pitch * 6 - c.getAngularVelocity() * 1.5) * rig.mass);
    }
    if (this.t < r.thrustUntil) {
      const ext = rig.def.special === 'extinguisher';
      const d = c.getWorldVector(ext ? v(0.87, 0.5) : v(0.99, 0.12));
      c.applyForceToCenter(mul(d, rig.mass * (ext ? 15 : 24)));
      if (this.steps % 2 === 0) {
        const p = c.getWorldPoint(ext ? v(-0.3, 0.42) : v(-0.4, 0.02));
        const vel = c.getLinearVelocity();
        this.fx.push({ t: 'blood', x: p.x, y: p.y, vx: vel.x - d.x * 9, vy: vel.y - d.y * 9, n: 3, spread: 1.5, c: ext ? 'white' : 'fire' });
      }
    }
  }

  setInput(id: string, gas: number, lean: number): void {
    const r = this.racer(id);
    if (!r) return;
    r.gas = gas;
    r.lean = lean;
  }

  racer(id: string): Racer | undefined {
    return this.racers.find((r) => r.id === id);
  }

  /** The vehicle's special move. Returns whether it fired. */
  special(id: string): boolean {
    const r = this.racer(id);
    const rig = r && this.controlled(r);
    if (!r || !rig || !this.started || this.t < r.readyAt) return false;
    const c = rig.chassis;
    const vel = c.getLinearVelocity();
    const kick = (dv: V) => {
      for (const b of rig.bodies) {
        const bv = b.getLinearVelocity();
        b.setLinearVelocity(v(bv.x + dv.x, bv.y + dv.y));
      }
    };
    switch (rig.def.special) {
      case 'rocket':
      case 'extinguisher':
        r.thrustUntil = this.t + (rig.def.special === 'rocket' ? 1.3 : 2.2);
        this.sound('rocket');
        break;
      case 'jump':
        kick(v(0, 7.5));
        this.sound('boing');
        break;
      case 'hop':
        kick(v(4, 5));
        this.sound('boing');
        break;
      case 'flush': {
        kick(v(1, 11));
        c.setAngularVelocity(c.getAngularVelocity() + 2.5);
        const p = c.getWorldPoint(v(0.1, -0.3));
        this.fx.push({ t: 'blood', x: p.x, y: p.y, vx: vel.x, vy: -6, n: 40, spread: 4, c: 'blue' });
        this.sound('flush');
        break;
      }
      case 'melon': {
        const p = c.getWorldPoint(v(0.7, 0.5));
        const d = c.getWorldVector(v(0.98, 0.2));
        const body = this.world.createBody({ type: 'dynamic', position: p, bullet: true, angularVelocity: -6 });
        const shot: Shot = { body, r: 0.24, owner: r.id, melon: true, until: this.t + 5, alive: true };
        body.createFixture({ shape: new Circle(0.24), density: 12, restitution: 0.3, filterGroupIndex: -(r.idx + 1), filterCategoryBits: CAT_DEBRIS, filterMaskBits: MASK_DEBRIS, userData: { k: 'shot', shot } satisfies Tag });
        body.setLinearVelocity(v(vel.x + d.x * 16, vel.y + d.y * 16));
        this.shots.push(shot);
        this.sound('pop');
        break;
      }
      case 'mine': {
        if (this.mines.filter((m) => m.live && m.owner === r.id).length >= 3) return false;
        const p = c.getWorldPoint(v(-0.9, 0));
        this.mines.push({ x: p.x, y: groundNear(this.course, p.x, 0.3), owner: r.id, armedAt: this.t + 1, live: true, rearmAt: 0 });
        this.sound('beep');
        break;
      }
      case 'yeet': {
        const kid = rig.kid;
        if (!kid || kid.loose) return false;
        this.detach(kid);
        for (const b of Object.values(kid.parts)) b?.setLinearVelocity(v(vel.x + 11, vel.y + 7));
        this.sound('scream');
        break;
      }
      case 'honk': {
        const o = c.getPosition();
        for (const other of this.racers) {
          if (other === r || !other.rig) continue;
          for (const b of other.rig.bodies) {
            const d = sub(b.getPosition(), o);
            const dist = len(d);
            if (dist > 6 || dist < 0.01) continue;
            const f = (1 - dist / 6) * 11;
            const bv = b.getLinearVelocity();
            b.setLinearVelocity(v(bv.x + (d.x / dist) * f, bv.y + (d.y / dist) * f + f * 0.4));
          }
          if (len(sub(other.rig.chassis.getPosition(), o)) < 6) this.markHit(other, r.id);
        }
        this.fx.push({ t: 'ring', x: o.x, y: o.y, r: 6 });
        this.sound('honk');
        break;
      }
    }
    r.readyAt = this.t + rig.def.cooldown;
    return true;
  }

  eject(id: string): void {
    const r = this.racer(id);
    const rig = r && this.controlled(r);
    if (!r || !rig || !this.started) return;
    this.detach(rig.rider);
    const vel = rig.chassis.getLinearVelocity();
    for (const b of Object.values(rig.rider.parts)) b?.setLinearVelocity(v(vel.x + 3, vel.y + 9));
    this.sound('whoosh');
  }

  /** Give up and come back at the front of the pack. */
  respawnSoon(id: string): void {
    const r = this.racer(id);
    if (!r || !r.rig || r.status === 'done' || r.status === 'dead' || !this.started) return;
    if (r.status === 'loose') {
      r.respawnAt = Math.min(r.respawnAt, this.t + 0.5);
      return;
    }
    r.status = 'loose';
    r.respawnAt = this.t + 1.2;
  }

  // ---------- damage ----------

  private sound(s: SoundName): void {
    this.fx.push({ t: 'sound', s });
  }

  private markHit(victim: Racer, by: string): void {
    if (victim.id !== by) victim.lastHit = { by, t: this.t };
  }

  private ownerOf(tag: Tag): string | null {
    if (tag.k === 'part') {
      const rig = tag.r.rig;
      if (rig.racer.rig !== rig) return null;
      return tag.r.kid && !tag.r.loose ? null : rig.racer.id;
    }
    if (tag.k === 'veh' || tag.k === 'blade') return tag.rig.racer.rig === tag.rig ? tag.rig.racer.id : null;
    if (tag.k === 'shot') return tag.shot.owner;
    return null;
  }

  private causeOf(tag: Tag): Cause {
    switch (tag.k) {
      case 'saw': return 'saw';
      case 'spike': return 'spike';
      case 'crusher': return 'crush';
      case 'ball': return 'ball';
      case 'shot': return 'shot';
      case 'blade': return 'mower';
      case 'part':
      case 'veh':
        return 'player';
      default:
        return 'impact';
    }
  }

  private destroyJoint(j: Joint): void {
    if (this.gone.has(j)) return;
    this.gone.add(j);
    this.world.destroyJoint(j);
  }

  private destroyBody(b: Body): void {
    this.world.destroyBody(b);
  }

  /** Breaks a joint, with blood if it was a bone. */
  private breakLink(rider: Rider, link: Link): void {
    if (this.gone.has(link.j)) return;
    const at = link.j.getAnchorA();
    this.destroyJoint(link.j);
    if (link.kind === 'seat') {
      this.detach(rider);
      return;
    }
    if (link.kind !== 'bone') return;
    const child = rider.parts[link.b];
    const parent = link.a === 'veh' ? null : rider.parts[link.a];
    for (const body of [child, parent]) if (body) this.emitters.push({ body, local: body.getLocalPoint(at), until: this.t + 2.2, c: 'red' });
    const vel = (child ?? parent)?.getLinearVelocity() ?? v(0, 0);
    this.fx.push({ t: 'blood', x: at.x, y: at.y, vx: vel.x, vy: vel.y + 2, n: 26, spread: 4, c: 'red' });
    this.sound('crunch');
    if (link.b === 'head') this.kill(rider, rider.lastCause);
  }

  /** The rider loses their seat: no more control. */
  private detach(rider: Rider): void {
    if (rider.loose) return;
    rider.loose = true;
    for (const l of rider.links) if (l.a === 'veh') this.destroyJoint(l.j);
    if (rider.kid) return;
    const r = rider.rig.racer;
    if (r.rig !== rider.rig) return;
    if (r.status === 'ride') {
      r.status = 'loose';
      r.respawnAt = this.t + 3;
      this.sound('scream');
    }
  }

  private kill(rider: Rider, cause: Cause, by: string | null = null): void {
    if (!rider.alive) return;
    rider.alive = false;
    if (rider.kid) return;
    const r = rider.rig.racer;
    if (r.rig !== rider.rig) return;
    const recent = r.lastHit && this.t - r.lastHit.t < KILL_WINDOW ? r.lastHit.by : null;
    let killer = by ?? recent;
    if (killer === r.id) killer = null;
    const k = killer ? this.racer(killer) : undefined;
    if (k) k.kills++;
    r.deaths++;
    if (r.status !== 'done') {
      r.status = 'dead';
      r.respawnAt = this.t + 2.6;
    }
    this.deaths.push({ victim: r.id, killer: k ? k.id : null, cause });
  }

  private smashHead(rider: Rider, cause: Cause, by: string | null): void {
    const head = rider.parts.head;
    if (!head) return;
    const p = head.getPosition();
    const vel = head.getLinearVelocity();
    this.fx.push({ t: 'gib', x: p.x, y: p.y, vx: vel.x * 0.3, vy: vel.y * 0.3 + 3, n: 12, c: '#f2c6a0' });
    this.fx.push({ t: 'blood', x: p.x, y: p.y, vx: vel.x * 0.3, vy: 3, n: 50, spread: 6, c: 'red' });
    const torso = rider.parts.torso;
    if (torso) this.emitters.push({ body: torso, local: v(0.28 * rider.scale, 0), until: this.t + 3, c: 'red' });
    delete rider.parts.head;
    this.destroyBody(head);
    this.sound('splat');
    this.kill(rider, cause, by);
  }

  /** Cuts a part off at its parent joint (the torso falls apart completely). */
  private sever(rider: Rider, part: PartName, cause: Cause, by: string | null): void {
    rider.lastCause = cause;
    const links = rider.links.filter((l) => !this.gone.has(l.j) && l.kind === 'bone' && (part === 'torso' ? l.a === 'torso' : l.b === part));
    for (const l of links) this.breakLink(rider, l);
    if (part === 'torso') this.kill(rider, cause, by);
    if (links.length) this.sound('saw');
  }

  private impale(rider: Rider, part: PartName, at: V): void {
    const body = rider.parts[part];
    if (!body || rider.impaled >= 3) return;
    rider.impaled++;
    this.world.createJoint(new WeldJoint({}, this.ground, body, at));
    const vel = body.getLinearVelocity();
    this.fx.push({ t: 'blood', x: at.x, y: at.y, vx: vel.x * 0.2, vy: 3, n: 30, spread: 3, c: 'red' });
    this.emitters.push({ body, local: body.getLocalPoint(at), until: this.t + 4, c: 'red' });
    this.sound('splat');
    if (part === 'torso' || part === 'head') this.kill(rider, 'spike');
  }

  private damage(rider: Rider, part: PartName, impulse: number, other: Tag): void {
    const body = rider.parts[part];
    if (!body) return;
    const by = this.ownerOf(other);
    const r = rider.rig.racer;
    if (by && r.rig === rider.rig) this.markHit(r, by);
    const cause = this.causeOf(other);
    if (other.k !== 'ground' || rider.lastCause === 'impact') rider.lastCause = cause;
    const dv = impulse / body.getMass();
    if (dv > 7) {
      const p = body.getPosition();
      this.fx.push({ t: 'blood', x: p.x, y: p.y, vx: 0, vy: 2, n: Math.min(30, Math.round(dv)), spread: 3, c: 'red' });
    }
    if (part === 'head' && dv > HEAD_DV) this.smashHead(rider, cause, by);
    else if (part === 'torso' && dv > TORSO_DV) {
      this.kill(rider, cause, by);
      const p = body.getPosition();
      this.fx.push({ t: 'blood', x: p.x, y: p.y, vx: 0, vy: 3, n: 40, spread: 5, c: 'red' });
      this.sound('crunch');
    } else if (part !== 'head' && part !== 'torso' && dv > LIMB_DV) this.sever(rider, part, cause, by);
  }

  private processBegins(): void {
    for (const [fa, fb, p] of this.begins) {
      const ta = tagOf(fa)!;
      const tb = tagOf(fb)!;
      for (const [a, b] of [[ta, tb], [tb, ta]] as const) {
        if (a.k === 'part') {
          const rider = a.r;
          if (!rider.parts[a.part]) continue;
          if (b.k === 'saw') this.sever(rider, a.part, 'saw', null);
          else if (b.k === 'blade' && b.rig.racer.rig === b.rig && b.rig !== rider.rig) this.sever(rider, a.part, 'mower', b.rig.racer.id);
          else if (b.k === 'spike' && p) this.impale(rider, a.part, p);
          else if (b.k === 'tramp') this.bounce(rider.rig);
          const by = this.ownerOf(b);
          const r = rider.rig.racer;
          if (by && r.rig === rider.rig) this.markHit(r, by);
        } else if (a.k === 'veh') {
          if (b.k === 'tramp') this.bounce(a.rig);
          else if (b.k === 'saw' && this.steps % 4 === 0) this.sound('saw');
          const by = this.ownerOf(b);
          const r = a.rig.racer;
          if (by && r.rig === a.rig) this.markHit(r, by);
        } else if (a.k === 'shot' && a.shot.melon && a.shot.alive && b.k !== 'shot') {
          this.splatMelon(a.shot);
        }
      }
    }
  }

  private bounce(rig: Rig): void {
    const r = rig.racer;
    if (this.t - r.bounceAt < 0.6) return;
    r.bounceAt = this.t;
    for (const b of rig.bodies) {
      const bv = b.getLinearVelocity();
      b.setLinearVelocity(v(bv.x + 1, Math.max(bv.y, 14)));
    }
    this.sound('boing');
  }

  private splatMelon(shot: Shot): void {
    shot.alive = false;
    const p = shot.body.getPosition();
    const vel = shot.body.getLinearVelocity();
    this.fx.push({ t: 'blood', x: p.x, y: p.y, vx: vel.x * 0.3, vy: 2, n: 30, spread: 4, c: 'melon' });
    this.fx.push({ t: 'gib', x: p.x, y: p.y, vx: vel.x * 0.3, vy: 3, n: 6, c: '#16a34a' });
    this.sound('splat');
  }

  private processHits(): void {
    for (const [fa, fb, imp] of this.hits) {
      const ta = tagOf(fa)!;
      const tb = tagOf(fb)!;
      for (const [a, b] of [[ta, tb], [tb, ta]] as const) {
        if (a.k === 'part') this.damage(a.r, a.part, imp, b);
        else if (a.k === 'barrel' && a.barrel.alive && !a.barrel.fuse && imp > 9) {
          a.barrel.fuse = this.t + 0.05;
          a.barrel.by = this.ownerOf(b);
        }
      }
    }
  }

  private checkJoints(): void {
    for (const r of this.racers) {
      for (const rig of [r.rig, ...r.corpses]) {
        if (!rig) continue;
        for (const rider of rig.kid ? [rig.rider, rig.kid] : [rig.rider]) {
          for (const link of rider.links) {
            if (this.gone.has(link.j)) continue;
            if (link.j.getReactionForce(1 / DT).length() > link.limit) this.breakLink(rider, link);
          }
        }
      }
    }
  }

  explode(x: number, y: number, by: string | null, radius = 4.5): void {
    const seen = new Set<Body>();
    this.world.queryAABB({ lowerBound: v(x - radius, y - radius), upperBound: v(x + radius, y + radius) }, (f) => {
      seen.add(f.getBody());
      return true;
    });
    for (const b of seen) {
      if (!b.isDynamic() || !b.getFixtureList()) continue;
      const d = sub(b.getWorldCenter(), v(x, y));
      const dist = Math.max(0.3, len(d));
      if (dist > radius) continue;
      const f = (1 - dist / radius) * 20;
      const bv = b.getLinearVelocity();
      b.setLinearVelocity(v(bv.x + (d.x / dist) * f, bv.y + (d.y / dist) * f + f * 0.5));
      b.setAngularVelocity(b.getAngularVelocity() + (Math.random() - 0.5) * f);
      const tag = tagOf(b.getFixtureList()!);
      if (tag?.k === 'barrel' && tag.barrel.alive && !tag.barrel.fuse) {
        tag.barrel.fuse = this.t + 0.15;
        tag.barrel.by = by;
      }
      if (tag?.k !== 'part') continue;
      const rider = tag.r;
      const rr = rider.rig.racer;
      if (by && rr.rig === rider.rig) this.markHit(rr, by);
      rider.lastCause = 'boom';
      if (dist < radius * 0.5 && Math.random() < 0.6) {
        if (tag.part === 'head') this.smashHead(rider, 'boom', by);
        else this.sever(rider, tag.part, 'boom', by);
      }
      if (dist < radius * 0.45) this.kill(rider, 'boom', by);
    }
    this.fx.push({ t: 'boom', x, y, r: radius });
    this.fx.push({ t: 'blood', x, y, vx: 0, vy: 5, n: 30, spread: 8, c: 'fire' });
    this.fx.push({ t: 'blood', x, y, vx: 0, vy: 3, n: 20, spread: 5, c: 'smoke' });
    this.sound('explode');
  }

  // ---------- world ----------

  private moveHazards(): void {
    const t = this.t;
    for (const s of this.saws) {
      if (!s.h.period) continue;
      const k = (1 - Math.cos((2 * Math.PI * (t + DT)) / s.h.period)) / 2;
      const target = v(s.h.x + (s.h.dx ?? 0) * k, s.h.y + (s.h.dy ?? 0) * k);
      const p = s.body.getPosition();
      s.body.setLinearVelocity(mul(sub(target, p), 1 / DT));
    }
    for (const c of this.crushers) {
      const target = c.h.y + c.h.h / 2 + c.h.rise * crusherLift(((t + DT) / c.h.period + c.h.phase) % 1);
      c.body.setLinearVelocity(v(0, (target - c.body.getPosition().y) / DT));
    }
    for (const b of this.balls) {
      // Keeps a steady swing no matter what it hits.
      const p = sub(b.body.getPosition(), v(b.h.x, b.h.y));
      const ang = Math.atan2(p.x, -p.y);
      const speed2 = 2 * G * b.h.len * (Math.cos(ang) - Math.cos(b.h.swing));
      const vel = b.body.getLinearVelocity();
      const tan = v(Math.cos(ang), Math.sin(ang));
      const along = vel.x * tan.x + vel.y * tan.y;
      if (speed2 > 0.5) {
        const sp = Math.sqrt(speed2) * (along >= 0 ? 1 : -1);
        b.body.setLinearVelocity(mul(tan, sp));
      }
    }
    for (const c of this.cannons) {
      if (!this.started || t < c.next) continue;
      const inView = c.h.x > this.cam.x - 4 && c.h.x < this.cam.x + VIEW_W + 12;
      c.next = t + c.h.period;
      if (!inView) continue;
      const body = this.world.createBody({ type: 'dynamic', position: v(c.h.x - 1, c.h.y), bullet: true });
      const shot: Shot = { body, r: 0.32, owner: null, melon: false, until: t + 7, alive: true };
      body.createFixture({ shape: new Circle(0.32), density: 40, restitution: 0.25, filterCategoryBits: CAT_DEBRIS, filterMaskBits: MASK_DEBRIS, userData: { k: 'shot', shot } satisfies Tag });
      body.setLinearVelocity(v(-c.h.speed, 2.5));
      this.shots.push(shot);
      c.flash = t;
      this.fx.push({ t: 'blood', x: c.h.x - 1.2, y: c.h.y, vx: -4, vy: 1, n: 12, spread: 2, c: 'smoke' });
      this.sound('cannon');
    }
  }

  private zones(): void {
    const t = this.t;
    for (const r of this.racers) {
      const rig = r.rig;
      if (!rig) continue;
      const c = rig.chassis.getPosition();
      for (const b of this.boosts) {
        if (c.x < b.x || c.x > b.x + b.w || c.y < b.y - 0.5 || c.y > b.y + 2.5) continue;
        const vel = rig.chassis.getLinearVelocity();
        if (vel.x < 20) for (const body of rig.bodies) body.applyForceToCenter(v(body.getMass() * 45, 0));
        if (t - r.boostAt > 1) this.sound('zoom');
        r.boostAt = t;
      }
      for (const rider of rig.kid ? [rig.rider, rig.kid] : [rig.rider]) {
        for (const body of Object.values(rider.parts)) {
          if (!body) continue;
          const p = body.getPosition();
          for (const a of this.acids) {
            if (p.x < a.x || p.x > a.x + a.w || p.y > a.y + a.h) continue;
            const data = body.getUserData() as PartData;
            if (!data.acid) {
              data.acid = true;
              body.setLinearDamping(5);
              body.setGravityScale(0.2);
              this.fx.push({ t: 'blood', x: p.x, y: a.y + a.h, vx: 0, vy: 3, n: 14, spread: 2, c: 'green' });
              this.sound('sizzle');
            }
            rider.lastCause = 'acid';
            this.kill(rider, 'acid');
          }
        }
      }
      if (!r.rig || r.rig.ghost) continue;
      for (const m of this.mines) {
        if (!m.live || t < m.armedAt || m.owner === r.id) continue;
        const near = rig.bodies.some((b) => {
          const p = b.getPosition();
          return Math.abs(p.x - m.x) < 0.8 && p.y - m.y < 1.3 && p.y > m.y - 0.6;
        });
        if (!near) continue;
        m.live = false;
        m.rearmAt = m.owner ? Infinity : t + 25;
        this.explode(m.x, m.y + 0.2, m.owner);
      }
    }
    for (const m of this.mines) if (!m.live && t >= m.rearmAt) {
      m.live = true;
      m.armedAt = t;
    }
    for (const b of this.barrels) {
      if (!b.alive || !b.fuse || t < b.fuse) continue;
      b.alive = false;
      const p = b.body.getPosition();
      this.destroyBody(b.body);
      this.explode(p.x, p.y, b.by);
    }
    for (const s of this.shots) {
      if (s.alive && t < s.until) continue;
      this.destroyBody(s.body);
    }
    for (let i = this.shots.length - 1; i >= 0; i--) if (!this.shots[i].alive || t >= this.shots[i].until) this.shots.splice(i, 1);
  }

  private bleed(): void {
    if (this.steps % 3) return;
    this.emitters = this.emitters.filter((e) => this.t < e.until && e.body.getFixtureList());
    for (const e of this.emitters) {
      const p = e.body.getWorldPoint(e.local);
      const vel = e.body.getLinearVelocity();
      const k = (e.until - this.t) / 2;
      this.fx.push({ t: 'blood', x: p.x, y: p.y, vx: vel.x + (Math.random() - 0.5) * 3, vy: vel.y + 1.5 + Math.random() * 3 * Math.min(1, k), n: 2, spread: 0.6, c: e.c });
    }
  }

  /** The furthest rider still in the race (or null when nobody is riding). */
  leader(): Racer | null {
    let best: Racer | null = null;
    let bx = -Infinity;
    for (const r of this.racers) {
      if (r.status !== 'ride' || !r.rig) continue;
      const x = r.rig.chassis.getPosition().x;
      if (x > bx) {
        bx = x;
        best = r;
      }
    }
    return best;
  }

  private updateCamera(): void {
    const lead = this.leader();
    if (!lead || !this.started) return;
    const p = lead.rig!.chassis.getPosition();
    const want = Math.min(p.x - VIEW_W * 0.58, this.course.finishX + 12 - VIEW_W);
    if (want > this.cam.x) this.cam.x += Math.max(0.02, (want - this.cam.x) * 0.06);
    this.cam.cy += (p.y + 2.5 - this.cam.cy) * 0.04;
  }

  /** Where a rider comes back: the furthest respawn point behind the leader that's on screen. */
  spawnX(self: Racer): number {
    let lead = this.cam.x + VIEW_W * 0.55;
    const l = this.leader();
    if (l && l !== self) lead = l.rig!.chassis.getPosition().x;
    const max = lead - 3;
    const min = this.cam.x + 2;
    const spawns = this.course.spawns;
    let best = NaN;
    for (const s of spawns) if (s >= min && s <= max) best = s;
    if (Number.isFinite(best)) return best;
    // Nothing safe on screen behind the leader: take the next safe spot ahead rather than a gap.
    const ahead = spawns.find((s) => s >= min);
    return ahead ?? Math.max(spawns[spawns.length - 1] ?? 0, min);
  }

  private retire(rig: Rig): void {
    const r = rig.racer;
    for (const b of rig.bodies) {
      for (let f = b.getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: -(r.idx + 1), categoryBits: CAT_DEBRIS, maskBits: MASK_DEBRIS });
    }
    r.corpses.push(rig);
    while (r.corpses.length > 1) this.destroyRig(r.corpses.shift()!);
  }

  private destroyRig(rig: Rig): void {
    for (const b of rig.bodies) this.destroyBody(b);
  }

  respawn(r: Racer): void {
    if (r.rig) this.retire(r.rig);
    r.rig = this.buildRig(r, this.spawnX(r), true);
    r.status = 'ride';
    r.ghostUntil = this.t + 2;
    r.lastHit = null;
    r.thrustUntil = 0;
    r.lowSince = 0;
    r.bestX = -Infinity;
    r.bestAt = this.t;
    r.readyAt = Math.max(r.readyAt, this.t + 0.5);
  }

  private lifecycle(t: number): void {
    const bottom = this.cam.cy - VIEW_H / 2;
    for (const r of this.racers) {
      const rig = r.rig;
      if (!rig) continue;
      if (rig.ghost && t >= r.ghostUntil) {
        rig.ghost = false;
        const f = this.filterFor(false, -(r.idx + 1));
        for (const b of rig.bodies) {
          for (let fx = b.getFixtureList(); fx; fx = fx.getNext()) fx.setFilterData({ groupIndex: f.filterGroupIndex, categoryBits: f.filterCategoryBits, maskBits: f.filterMaskBits });
        }
      }
      const torso = rig.rider.parts.torso!;
      const p = torso.getPosition();
      if (r.status !== 'done' && rig.rider.alive && p.x >= this.course.finishX) {
        r.status = 'done';
        r.place = ++this.places;
        r.progress = 1;
        this.finishes.push(r.id);
        this.sound('fanfare');
        continue;
      }
      if (r.status === 'done' || !r.active) continue;
      r.progress = Math.max(r.progress, Math.min(0.999, (p.x - this.course.startX) / (this.course.finishX - this.course.startX)));
      if (!this.started) continue;
      if ((r.status === 'dead' || r.status === 'loose') && t >= r.respawnAt) {
        this.respawn(r);
        continue;
      }
      const cx = rig.chassis.getPosition().x;
      if (cx > r.bestX + 0.5) {
        r.bestX = cx;
        r.bestAt = t;
      } else if (r.status === 'ride' && t - r.bestAt > STUCK_S) {
        this.respawn(r);
        continue;
      }
      // Left behind by the camera: straight back to the pack.
      if (p.x < this.cam.x - 1.5 && !rig.ghost) {
        this.respawn(r);
        continue;
      }
      if (p.y < bottom - 3) {
        if (!r.lowSince) r.lowSince = t;
        if (t - r.lowSince > 0.8 && rig.rider.alive) {
          rig.rider.lastCause = 'fall';
          this.kill(rig.rider, 'fall');
          r.respawnAt = t + 1.2;
        }
      } else r.lowSince = 0;
    }
  }

  private cleanup(): void {
    const left = this.cam.x - 14;
    const low = this.cam.cy - VIEW_H / 2 - 30;
    const far = (b: Body) => {
      const p = b.getPosition();
      return p.x < left || p.y < low;
    };
    for (const r of this.racers) {
      r.corpses = r.corpses.filter((rig) => {
        if (!rig.bodies.every(far)) return true;
        this.destroyRig(rig);
        return false;
      });
    }
    for (const s of this.shots) if (far(s.body)) s.alive = false;
  }

  /** A player left: their rider vanishes. */
  remove(id: string): void {
    const r = this.racer(id);
    if (!r) return;
    r.active = false;
    r.gas = 0;
    r.lean = 0;
    for (const rig of [r.rig, ...r.corpses]) if (rig) this.destroyRig(rig);
    r.rig = null;
    r.corpses = [];
  }

  /** A player (re)joined mid-race. */
  join(e: Entrant): void {
    let r = this.racer(e.id);
    if (!r) {
      r = {
        id: e.id, idx: this.racers.length, color: e.color, vehicle: e.vehicle, rig: null, corpses: [], status: 'dead', place: 0, respawnAt: 0, ghostUntil: 0, lowSince: 0, bestX: -Infinity, bestAt: 0,
        gas: 0, lean: 0, readyAt: 0, thrustUntil: 0, bounceAt: 0, boostAt: 0, lastHit: null, deaths: 0, kills: 0, progress: 0, active: true,
      };
      this.racers.push(r);
    }
    if (r.active && r.rig) return;
    r.active = true;
    if (r.status !== 'done') this.respawn(r);
  }

  dispose(): void {
    this.paused = true;
    this.fx = [];
  }
}

/** Crusher height (0 = slammed, 1 = up) over one cycle. */
export function crusherLift(u: number): number {
  if (u < 0.12) return 1 - (u / 0.12) ** 2;
  if (u < 0.4) return 0;
  if (u < 0.85) return (u - 0.4) / 0.45;
  return 1;
}

/** Rider body parts drawn behind the vehicle, then in front of it. */
export const BACK_PARTS: PartName[] = ['uarmL', 'larmL', 'thighL', 'shinL'];
export const FRONT_PARTS: PartName[] = ['thighR', 'shinR', 'torso', 'head', 'uarmR', 'larmR'];
export { LIMBS };

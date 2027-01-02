import { BoliFight } from './boliFight';
import { PounceState } from './pounce';
import { SlidePunchState } from './slidePunch';
import { VanishState } from './vanish';

export const RUNNER_SCENE = 'KhadokPartTwo';
export const CHASE_MS = 270000;
export const FLIGHT_MS = 18000;
export const RUN_SPEED = 1.8;
export const MONTAGE_MS = 17500; // Step 4B: pursuit caption reading time
export const ARENA_ARRIVAL_MS = 11500;
export const HELICOPTER = { start: 145000, end: 200000 };
export type RunnerStage = 'montage' | 'intro' | 'chase' | 'rescue' | 'finale' | 'ending';
export type HazardKind =
  'box' | 'arch' | 'echo' | 'magic' | 'tanim' | 'shehzad' | 'sayhan' | 'babushka' | 'foam';
export interface RunnerSave {
  version: 1;
  routeMs?: number;
  takeoff?: number;
  stage: RunnerStage;
  clock: number;
  elapsed: number;
  seed: number;
  lane: number;
  fish: number;
  pressure: number;
  lastRow: number;
  bossPhase: number;
  bossTargets: number;
  bossHp?: number;
  assistedByTuki?: boolean;
  meat: 'rumour' | 'shared';
  montageSeen: boolean;
  collected?: number[];
  resolved?: number[];
  cooldowns?: { echo: number; pounce: number; punch: number; vanish: number };
}
export const freshRunner = (seed = Math.floor(Math.random() * 0x7fffffff)): RunnerSave => ({
  version: 1,
  routeMs: CHASE_MS,
  stage: 'montage',
  clock: 0,
  elapsed: 0,
  seed,
  lane: 0,
  fish: 0,
  pressure: 12,
  lastRow: -1,
  bossPhase: 0,
  bossTargets: 0,
  meat: 'rumour',
  montageSeen: false,
});
export function validateRunner(raw: unknown): RunnerSave | undefined {
  const r = raw as RunnerSave;
  if (
    !r ||
    r.version !== 1 ||
    (r.routeMs !== undefined && r.routeMs !== CHASE_MS) ||
    !['montage', 'intro', 'chase', 'rescue', 'finale', 'ending'].includes(r.stage)
  )
    return;
  for (const [key, min, max] of [
    ['clock', 0, 60000],
    ['elapsed', 0, r.routeMs ?? 510000],
    ['seed', 0, 0x7fffffff],
    ['lane', -1, 1],
    ['fish', 0, 10000],
    ['pressure', 0, 100],
    ['lastRow', -1, 1000],
    ['bossPhase', 0, 3],
    ['bossTargets', 0, 3],
  ] as const) {
    const v = r[key];
    if (!Number.isFinite(v) || v < min || v > max || !Number.isInteger(v)) return;
  }
  if (
    r.takeoff !== undefined &&
    (r.stage !== 'chase' ||
      r.takeoff > r.elapsed ||
      r.elapsed >= HELICOPTER.end ||
      ![...planeRows(r.seed), 37, 38, 39, 40, 41, 42, 44].some(
        (id) => 10500 + id * 2850 === r.takeoff,
      ))
  )
    return;
  if (typeof r.montageSeen !== 'boolean' || !['rumour', 'shared'].includes(r.meat)) return;
  if (
    r.collected !== undefined &&
    (!Array.isArray(r.collected) ||
      r.collected.length > 176 ||
      new Set(r.collected).size !== r.collected.length ||
      !r.collected.every((id) => Number.isInteger(id) && id >= 0 && id < 176))
  )
    return;
  if (
    r.resolved !== undefined &&
    (!Array.isArray(r.resolved) ||
      r.resolved.length > 176 ||
      new Set(r.resolved).size !== r.resolved.length ||
      !r.resolved.every((id) => Number.isInteger(id) && id >= 0 && id < 176))
  )
    return;
  if (r.cooldowns !== undefined) {
    if (!r.cooldowns || typeof r.cooldowns !== 'object') return;
    for (const [key, max] of [
      ['echo', 3000],
      ['pounce', 950],
      ['punch', 1200],
      ['vanish', 6500],
    ] as const) {
      const v = r.cooldowns[key];
      if (!Number.isFinite(v) || v < 0 || v > max) return;
    }
  }
  if (['rescue', 'finale', 'ending'].includes(r.stage) && r.elapsed !== (r.routeMs ?? 510000))
    return;
  if (
    r.bossHp !== undefined &&
    (!Number.isInteger(r.bossHp) ||
      r.bossHp < 0 ||
      r.bossHp > 120 ||
      !['finale', 'ending'].includes(r.stage))
  )
    return;
  if (r.assistedByTuki !== undefined && typeof r.assistedByTuki !== 'boolean') return;
  if (r.stage === 'ending' && (r.bossPhase !== 3 || r.meat !== 'shared')) return;
  if (r.meat === 'shared' && r.stage !== 'ending') return;
  // Legacy saves retain their fish, cooldowns and relative progress. Rebase row IDs once.
  if (r.routeMs === undefined) {
    const elapsed = Math.round((r.elapsed * CHASE_MS) / 510000);
    const rebase = (ids: number[] = []) => [
      ...new Set(ids.map((id) => Math.floor((id * CHASE_MS) / 510000))),
    ];
    return {
      ...r,
      routeMs: CHASE_MS,
      elapsed,
      lastRow: Math.max(-1, Math.floor((elapsed - 10500) / 2850)),
      collected: rebase(r.collected),
      resolved: rebase(r.resolved),
    };
  }
  return {
    ...r,
    ...(r.collected ? { collected: [...r.collected] } : {}),
    ...(r.resolved ? { resolved: [...r.resolved] } : {}),
    ...(r.cooldowns ? { cooldowns: { ...r.cooldowns } } : {}),
  };
}
function hash(seed: number, n: number) {
  let x = (seed ^ Math.imul(n + 13, 0x45d9f3b)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}
export function planeRows(seed: number) {
  return [27 + (hash(seed, 321) % 6), 33];
}
export const inPursuit = (ms: number) => ms >= HELICOPTER.start - 4000 && ms < HELICOPTER.end;
export interface RunnerRow {
  plane: boolean;
  gap: boolean;
  id: number;
  at: number;
  safe: number;
  lanes: { lane: number; kind: HazardKind; fromLane?: number }[];
  fishLane: number;
  bonus: boolean;
  helicopter: boolean;
}
/** Each row has an empty lane and 2.85 route-seconds between decisions.
 * At the faster pace, players see roughly 3.9 seconds ahead.
 * Moving cast stays inside its marked lane; crossing is visual only. */
export function runnerRow(seed: number, id: number): RunnerRow {
  const at = 10500 + id * 2850,
    roll = hash(seed, id),
    // Market and night runs weave across the street. Rain reverses the pattern.
    start = [20, 70, 83].find((first) => id >= first && id < first + 5),
    safe =
      start === undefined
        ? (roll % 3) - 1
        : (start === 70 ? -1 : 1) * (Math.abs(id - start - 2) - 1),
    helicopter = at >= HELICOPTER.start && at < HELICOPTER.end;
  const kinds: HazardKind[] = [
    'box',
    'arch',
    'echo',
    'magic',
    'tanim',
    'shehzad',
    'sayhan',
    'babushka',
  ];
  const blocked = [-1, 0, 1].filter((l) => l !== safe);
  const gap =
    !helicopter && (inPursuit(at) || (at >= HELICOPTER.end && at < HELICOPTER.end + 3500));
  const plane = planeRows(seed).includes(id);
  const count = gap || plane ? 0 : id < 4 ? 1 : (roll >>> 4) % 3 === 0 ? 1 : 2;
  return {
    id,
    at,
    safe,
    lanes: blocked.slice(0, count).map((lane, i) => ({
      lane,
      kind: helicopter ? 'foam' : kinds[((roll >>> 7) + id + i) % kinds.length],
      ...(!helicopter && id > 6 && ((roll >>> 7) + id + i) % kinds.length === 4
        ? { fromLane: lane === 0 ? -1 : 0 }
        : {}),
    })),
    plane,
    gap,
    fishLane: safe,
    bonus: start !== undefined,
    helicopter,
  };
}
export const routeSections = [
  { at: 0, key: 'runnerRoof', art: 0 },
  { at: 30000, key: 'runnerHome', art: 1 },
  { at: 62000, key: 'runnerMarket', art: 2 },
  { at: 94000, key: 'runnerAvenue', art: 3 },
  { at: 125000, key: 'runnerHarbor', art: 4 },
  { at: 200000, key: 'runnerRain', art: 5 },
  { at: 235000, key: 'runnerNight', art: 6 },
] as const;
export function routeSection(ms: number) {
  return routeSections.filter((s) => s.at <= ms).at(-1)!;
}
export interface RunnerUnlocks {
  echo: boolean;
  pounce: boolean;
  punch: boolean;
  vanish: boolean;
}
export class RunnerModel {
  x: number;
  companionX: number;
  companionVelocity = 0;
  distance = 0;
  jumpMs = 0;
  duckMs = 0;
  graceMs = 2500;
  readonly pounce = new PounceState();
  readonly punch = new SlidePunchState();
  readonly vanish = new VanishState();
  echoCooldown = 0;
  boostMs = 0;
  slowMs = 0;
  failed = false;
  resolved = new Set<number>();
  feedback = '';
  lastOutcome = '';
  outcomeId = 0;
  fight: BoliFight;
  constructor(
    readonly state: RunnerSave,
    readonly unlocked: RunnerUnlocks,
  ) {
    this.fight = new BoliFight(
      state.stage === 'ending'
        ? 0
        : (state.bossHp ?? Math.max(1, 120 - state.bossPhase * 40 - state.bossTargets * 13)),
      state.bossHp === undefined ? 100 : 100 - state.pressure,
    );
    this.fight.helped = !!state.assistedByTuki;
    this.x = this.companionX = state.lane;
    for (const id of state.resolved ?? []) this.resolved.add(id);
    state.collected ??= [];
    // Older long-flight saves land safely before the helicopter-only encounter.
    if (state.takeoff && (state.elapsed - state.takeoff >= FLIGHT_MS || inPursuit(state.elapsed)))
      delete state.takeoff;
    if (state.cooldowns) {
      this.echoCooldown = state.cooldowns.echo;
      this.pounce.cooldownMs = state.cooldowns.pounce;
      this.punch.cooldownMs = state.cooldowns.punch;
      this.vanish.cooldownMs = state.cooldowns.vanish;
    }
  }
  lane(direction: number) {
    if (this.state.takeoff || (this.state.stage !== 'chase' && this.state.stage !== 'finale'))
      return;
    this.state.lane = Math.max(-1, Math.min(1, this.state.lane + Math.sign(direction)));
  }
  jump() {
    if (this.state.stage === 'chase' && !this.state.takeoff && !this.jumpMs) {
      this.jumpMs = 850;
      this.duckMs = 0;
      return true;
    }
    return false;
  }
  duck() {
    if (this.state.stage === 'chase' && !this.state.takeoff && !this.duckMs) {
      this.duckMs = 950;
      this.jumpMs = 0;
      return true;
    }
    return false;
  }
  get jumpHeight() {
    return this.jumpMs ? Math.sin((1 - this.jumpMs / 850) * Math.PI) : 0;
  }
  upcoming() {
    const first = Math.max(0, Math.floor((this.state.elapsed - 10500) / 2850));
    return Array.from({ length: 4 }, (_, i) => runnerRow(this.state.seed, first + i)).filter(
      (r) =>
        r.at <= CHASE_MS && r.at > this.state.elapsed - 250 && r.at < this.state.elapsed + 7200,
    );
  }
  ability(name: 'echo' | 'pounce' | 'punch' | 'vanish') {
    if (this.state.stage !== 'chase' || this.state.takeoff) return false;
    let ok = false;
    if (name === 'echo' && this.unlocked.echo && !this.echoCooldown) {
      this.echoCooldown = 3000;
      ok = true;
    }
    if (name === 'pounce' && this.pounce.activate(this.unlocked.pounce, 1)) {
      this.boostMs = 1100;
      ok = true;
    }
    if (name === 'punch' && this.punch.activate(this.unlocked.punch, true, 1)) ok = true;
    if (name === 'vanish' && this.vanish.activate(this.unlocked.vanish)) ok = true;
    if (!ok) return false;
    this.feedback = name;

    const row = this.upcoming().find(
      (r) => r.at - this.state.elapsed < 2300 && r.at > this.state.elapsed,
    );
    const hazard = row?.lanes.find((h) => h.lane === this.state.lane);
    if (
      row &&
      hazard &&
      ((name === 'echo' && hazard.kind === 'echo') ||
        (name === 'punch' && ['magic', 'box'].includes(hazard.kind)) ||
        (name === 'pounce' && ['babushka', 'foam'].includes(hazard.kind)) ||
        name === 'vanish')
    ) {
      this.resolved.add(row.id);
      this.state.pressure = Math.max(0, this.state.pressure - 7);
      this.lastOutcome = 'ability';
      this.outcomeId++;
    }
    if (name === 'pounce') this.state.pressure = Math.max(0, this.state.pressure - 3);
    return true;
  }
  step(ms: number) {
    if (!Number.isFinite(ms) || ms <= 0 || this.failed) return;
    ms = Math.min(ms, 100);
    const s = this.state;
    this.pounce.step(ms);
    this.punch.step(ms);
    this.vanish.step(ms);
    this.echoCooldown = Math.max(0, this.echoCooldown - ms);
    this.boostMs = Math.max(0, this.boostMs - ms);
    this.slowMs = Math.max(0, this.slowMs - ms);
    this.graceMs = Math.max(0, this.graceMs - ms);

    this.jumpMs = Math.max(0, this.jumpMs - ms);
    this.duckMs = Math.max(0, this.duckMs - ms);
    this.x += (s.lane - this.x) * (1 - Math.exp(-ms / 85));
    const gap = this.x - this.companionX;
    this.companionVelocity += (gap * 5 - this.companionVelocity) * (1 - Math.exp(-ms / 100));
    this.companionX += (this.companionVelocity * ms) / 1000;
    s.clock =
      s.stage === 'chase'
        ? 0
        : s.stage === 'finale'
          ? (s.clock + Math.round(ms)) % 58500
          : Math.min(60000, s.clock + Math.round(ms));
    if (s.stage === 'montage' && s.clock >= MONTAGE_MS) {
      s.stage = 'intro';
      s.clock = 0;
      s.montageSeen = true;
    } else if (s.stage === 'intro' && s.clock >= 4500) {
      s.stage = 'chase';
      s.clock = 0;
    } else if (s.stage === 'rescue' && s.clock >= ARENA_ARRIVAL_MS) {
      s.stage = 'finale';
      s.clock = 0;
      s.pressure = 0;
      s.bossHp = this.fight.hp;
    }
    if (s.stage === 'chase') {
      const previous = s.elapsed;
      s.elapsed = Math.min(
        CHASE_MS,
        s.elapsed +
          Math.round(
            ms * RUN_SPEED * (s.takeoff ? 2 : this.pounce.active ? 1.15 : this.slowMs ? 0.75 : 1),
          ),
      );
      this.distance += s.elapsed - previous;
      if (s.takeoff && (s.elapsed - s.takeoff >= FLIGHT_MS || inPursuit(s.elapsed))) {
        s.lane = (hash(s.seed, s.takeoff) % 3) - 1;
        delete s.takeoff;
        this.graceMs = 1700;
        this.lastOutcome = 'landing';
        this.outcomeId++;
      }
      if (previous < HELICOPTER.end && s.elapsed >= HELICOPTER.end) {
        delete s.takeoff;
        s.elapsed = CHASE_MS - 10000;
        s.lastRow = Math.floor((s.elapsed - 10500) / 2850);
        this.graceMs = 6000;
      }
      for (let id = Math.max(0, s.lastRow + 1); id <= 180; id++) {
        const r = runnerRow(s.seed, id);
        if (r.at > s.elapsed) break;
        s.lastRow = id;
        if (r.gap) continue;
        if (r.plane && !s.takeoff && Math.abs(this.x - r.safe) < 0.5) {
          s.takeoff = r.at;
          this.jumpMs = this.duckMs = 0;
          this.outcomeId++;
          this.lastOutcome = 'takeoff';
          continue;
        }
        if (r.plane && !s.takeoff) continue;
        this.outcomeId++;
        if (this.resolved.has(id)) {
          this.lastOutcome = 'ability';
          continue;
        }
        const h =
          s.takeoff && !r.helicopter
            ? undefined
            : r.lanes.find((h) => Math.abs(this.x - h.lane) < 0.5);
        const avoided =
          !h ||
          (['box', 'foam'].includes(h.kind) && this.jumpHeight > 0.35) ||
          (h.kind === 'arch' && this.duckMs > 0) ||
          this.vanish.active ||
          this.graceMs > 0;
        const collected =
          !s.takeoff &&
          !r.helicopter &&
          !h &&
          Math.abs(this.x - r.fishLane) < 0.5 &&
          !s.collected!.includes(id);
        if (collected) {
          s.fish += r.bonus ? 6 : 3;
          s.collected!.push(id);
          this.lastOutcome = r.bonus ? 'bonus' : 'fish';
        }
        if (avoided) {
          s.pressure = Math.max(0, s.pressure - 1.8);
          if (!collected) this.lastOutcome = 'clear';
        } else {
          s.pressure = Math.min(100, s.pressure + (h.kind === 'babushka' ? 12 : 18));
          this.slowMs = h.kind === 'babushka' ? 1600 : 450;
          this.graceMs = 1300;
          this.lastOutcome = h.kind;
        }
      }
      s.pressure = Math.min(100, s.pressure + ms * 0.00045);
      if (s.pressure >= 100) this.failed = true;
      if (s.elapsed === CHASE_MS) {
        s.stage = 'rescue';
        s.clock = 0;
      }
    } else if (s.stage === 'finale') {
      const f = this.fight;
      f.step(ms);
      s.pressure = 100 - f.life;
      s.bossHp = f.hp;
      s.assistedByTuki = f.helped;
      s.bossPhase = f.phase;
      s.bossTargets = Math.min(2, Math.floor((120 - f.hp - f.phase * 40) / 13));
      if (!f.life) this.failed = true;
      if (f.victory >= 1500) {
        s.stage = 'ending';
        s.bossPhase = 3;
        s.bossTargets = 0;
        s.clock = 0;
        s.meat = 'shared';
      }
    }
  }
  skip() {
    const s = this.state;
    if (s.stage === 'ending') {
      s.clock = 60000;
      return;
    }
    if (s.stage === 'montage') {
      s.stage = 'intro';
      s.clock = 0;
      s.montageSeen = true;
    } else if (s.stage === 'intro') {
      s.stage = 'chase';
      s.clock = 0;
    } else if (s.stage === 'rescue') {
      s.stage = 'finale';
      s.clock = 0;
      s.pressure = 0;
      s.bossHp = this.fight.hp;
    }
  }
  retry() {
    this.failed = false;
    this.state.pressure = 15;
    this.state.clock = 0;
    this.graceMs = 3000;
    this.slowMs = this.boostMs = this.companionVelocity = 0;
    if (this.state.stage === 'finale') {
      this.fight = new BoliFight(120 - this.state.bossPhase * 40);
      this.state.bossHp = this.fight.hp;
      this.state.assistedByTuki = false;
      this.state.bossTargets = 0;
      this.state.pressure = 0;
    }
    this.x = this.companionX = this.state.lane;
    this.jumpMs = this.duckMs = 0;
    if (this.state.stage === 'chase') {
      const elapsed = this.state.elapsed;
      this.state.elapsed = inPursuit(elapsed)
        ? Math.max(HELICOPTER.start - 4000, Math.floor(elapsed / 15000) * 15000)
        : Math.floor(elapsed / 45000) * 45000;
      if (this.state.takeoff && this.state.elapsed < this.state.takeoff) delete this.state.takeoff;
      this.state.lastRow = Math.max(-1, Math.floor((this.state.elapsed - 10500) / 2850));
    }
    this.resolved.clear();
    this.pounce.cancel();
    this.punch.cancel();
    this.vanish.cancel();
  }
  // Persist a playable restart, never a terminal pressure value.
  checkpoint(): RunnerSave {
    const cp = this.snapshot();
    if (!this.failed) {
      if (cp.pressure === 100 && this.state.pressure < 100) cp.pressure = 99;
      return cp;
    }
    const restart = new RunnerModel(cp, this.unlocked);
    restart.retry();
    return restart.snapshot();
  }
  snapshot(): RunnerSave {
    return {
      ...this.state,
      resolved: [...this.resolved],
      collected: [...(this.state.collected ?? [])],
      cooldowns: {
        echo: this.echoCooldown,
        pounce: this.pounce.cooldownMs,
        punch: this.punch.cooldownMs,
        vanish: this.vanish.cooldownMs,
      },
      clock: Math.round(this.state.clock),
      elapsed: Math.round(this.state.elapsed),
      pressure: Math.round(this.state.pressure),
    };
  }
}

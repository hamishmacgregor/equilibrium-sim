// Particle motion for an ideal 2D gas in a square box:
//   - ballistic motion between collisions
//   - exact elastic collisions between particles (hard disks), found by solving for the
//     moment of contact within each substep, so fast particles can't pass through each other
//   - "thermal walls": the walls are held at the set temperature. A particle hitting a wall
//     leaves with a fresh velocity drawn from the wall's temperature. This thermostat
//     produces an exact 2D Maxwell–Boltzmann distribution in the gas.
//
// No DOM access here: this file must run headless under Node for testing.
//
// Units: sim length, sim mass, sim time (≈ seconds on screen at 1× speed), T in kelvin.
// The Boltzmann constant in sim units sets how fast dots move on screen:
//   kT (sim energy) = BOLTZMANN · T, and in 2D ⟨½mv²⟩ = kT per particle.
// With BOLTZMANN = 2, a particle of A (mass 1) at 450 K has rms speed √(2kT/m) ≈ 42 units/s,
// so it crosses the default 100-unit box in a couple of seconds.
(function (root) {
  "use strict";

  const BOLTZMANN = 2.0; // sim energy per kelvin
  const CELL_SIZE = 2.0; // spatial grid cell (sim units)
  const MAX_MOVE_PER_SUBSTEP = 0.4; // keeps every possible contact within neighbouring cells:
  // 2·maxRadius + 2·MAX_MOVE_PER_SUBSTEP must stay ≤ CELL_SIZE

  // ---------- random numbers (seedable, so tests are reproducible) ----------

  function makeRng(seed) {
    // mulberry32
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gaussian(rng) {
    // Box–Muller
    let u = 0;
    while (u === 0) u = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
  }

  // ---------- creating and editing the gas ----------

  // species: array of { mass, radius } (e.g. reaction.species)
  function create({ species, side, temperature, seed = 1, thermalWalls = true }) {
    const sim = {
      species,
      side,
      temperature,
      thermalWalls,
      rng: makeRng(seed),
      n: 0,
      capacity: 0,
      x: null,
      y: null,
      vx: null,
      vy: null,
      kind: null,
      time: 0,
      // Optional hook called on every particle–particle contact:
      //   collisionHandler(i, j, normalSpeed) → true to CONSUME the collision (no bounce;
      //   e.g. the pair reacts), anything else for a normal elastic bounce.
      // normalSpeed is the closing speed along the line of centres (> 0).
      // Do not add or remove particles inside the handler; queue changes for after step().
      collisionHandler: null,
      // Optional hook called at the end of every substep with its length h. This is the safe
      // place to add/remove particles (e.g. kinetics.js applying reactions).
      afterSubstep: null,
      pairCollisions: 0,
      wallHits: 0,
    };
    ensureCapacity(sim, 256);
    return sim;
  }

  function ensureCapacity(sim, needed) {
    if (needed <= sim.capacity) return;
    let cap = Math.max(256, sim.capacity);
    while (cap < needed) cap *= 2;
    const grow = (old, Type) => {
      const a = new Type(cap);
      if (old) a.set(old.subarray(0, sim.n));
      return a;
    };
    sim.x = grow(sim.x, Float64Array);
    sim.y = grow(sim.y, Float64Array);
    sim.vx = grow(sim.vx, Float64Array);
    sim.vy = grow(sim.vy, Float64Array);
    sim.kind = grow(sim.kind, Uint8Array);
    sim.capacity = cap;
  }

  // Standard deviation of each velocity component for species k at temperature T.
  function thermalSigma(sim, k) {
    return Math.sqrt((BOLTZMANN * sim.temperature) / sim.species[k].mass);
  }

  // Add one particle with given position and velocity. Returns its index.
  function addParticle(sim, k, x, y, vx, vy) {
    ensureCapacity(sim, sim.n + 1);
    const i = sim.n++;
    sim.x[i] = x;
    sim.y[i] = y;
    sim.vx[i] = vx;
    sim.vy[i] = vy;
    sim.kind[i] = k;
    return i;
  }

  // Remove particle i (the last particle is moved into slot i, so indices change).
  function removeParticle(sim, i) {
    const last = --sim.n;
    if (i !== last) {
      sim.x[i] = sim.x[last];
      sim.y[i] = sim.y[last];
      sim.vx[i] = sim.vx[last];
      sim.vy[i] = sim.vy[last];
      sim.kind[i] = sim.kind[last];
    }
  }

  // Add `count` particles of species k at random free positions with thermal velocities.
  function add(sim, k, count) {
    const r = sim.species[k].radius;
    for (let c = 0; c < count; c++) {
      let x;
      let y;
      for (let attempt = 0; attempt < 50; attempt++) {
        x = r + sim.rng() * (sim.side - 2 * r);
        y = r + sim.rng() * (sim.side - 2 * r);
        if (isFree(sim, x, y, r)) break; // (after 50 tries, accept: overlaps resolve themselves)
      }
      const s = thermalSigma(sim, k);
      addParticle(sim, k, x, y, s * gaussian(sim.rng), s * gaussian(sim.rng));
    }
  }

  function isFree(sim, x, y, r) {
    for (let i = 0; i < sim.n; i++) {
      const d = r + sim.species[sim.kind[i]].radius;
      const dx = sim.x[i] - x;
      const dy = sim.y[i] - y;
      if (dx * dx + dy * dy < d * d) return false;
    }
    return true;
  }

  // Remove up to `count` randomly chosen particles of species k.
  function remove(sim, k, count) {
    for (let c = 0; c < count; c++) {
      const candidates = [];
      for (let i = 0; i < sim.n; i++) if (sim.kind[i] === k) candidates.push(i);
      if (candidates.length === 0) return;
      removeParticle(sim, candidates[Math.floor(sim.rng() * candidates.length)]);
    }
  }

  // Change the temperature. Velocities are rescaled immediately so the change is visible at
  // once; the thermal walls then keep the gas at the new temperature.
  function setTemperature(sim, T) {
    const factor = Math.sqrt(T / sim.temperature);
    for (let i = 0; i < sim.n; i++) {
      sim.vx[i] *= factor;
      sim.vy[i] *= factor;
    }
    sim.temperature = T;
  }

  // Resize the (square) box, moving every particle proportionally with the walls.
  function setSide(sim, side) {
    const f = side / sim.side;
    sim.side = side;
    for (let i = 0; i < sim.n; i++) {
      const r = sim.species[sim.kind[i]].radius;
      sim.x[i] = Math.min(side - r, Math.max(r, sim.x[i] * f));
      sim.y[i] = Math.min(side - r, Math.max(r, sim.y[i] * f));
    }
  }

  // ---------- time stepping ----------

  // Advance the simulation by dt (sim time), in substeps short enough that no particle
  // moves more than MAX_MOVE_PER_SUBSTEP.
  function step(sim, dt) {
    let remaining = dt;
    while (remaining > 0) {
      let vmax2 = 0;
      for (let i = 0; i < sim.n; i++) {
        const v2 = sim.vx[i] * sim.vx[i] + sim.vy[i] * sim.vy[i];
        if (v2 > vmax2) vmax2 = v2;
      }
      const h = vmax2 > 0 ? Math.min(remaining, MAX_MOVE_PER_SUBSTEP / Math.sqrt(vmax2)) : remaining;
      substep(sim, h);
      remaining -= h;
    }
  }

  // Reusable buffers for the spatial grid and collision events.
  const scratch = {
    cellHead: new Int32Array(0),
    next: new Int32Array(0),
    used: new Uint8Array(0),
  };

  function substep(sim, h) {
    const { n, x, y, vx, vy, kind, species } = sim;
    const cells = Math.max(1, Math.ceil(sim.side / CELL_SIZE));

    // 1. Bin particles into grid cells (linked lists).
    if (scratch.cellHead.length < cells * cells) scratch.cellHead = new Int32Array(cells * cells);
    if (scratch.next.length < n) {
      scratch.next = new Int32Array(sim.capacity);
      scratch.used = new Uint8Array(sim.capacity);
    }
    const { cellHead, next, used } = scratch;
    cellHead.fill(-1, 0, cells * cells);
    const cellOf = (p) => Math.min(cells - 1, Math.max(0, Math.floor(p / CELL_SIZE)));
    for (let i = 0; i < n; i++) {
      const c = cellOf(x[i]) * cells + cellOf(y[i]);
      next[i] = cellHead[c];
      cellHead[c] = i;
    }

    // 2. Find every pair that comes into contact during this substep, and when.
    //    Relative position Δr, relative velocity Δv: contact when |Δr + Δv·t| = rᵢ + rⱼ.
    const events = [];
    for (let i = 0; i < n; i++) {
      const cx = cellOf(x[i]);
      const cy = cellOf(y[i]);
      const ri = species[kind[i]].radius;
      for (let gx = Math.max(0, cx - 1); gx <= Math.min(cells - 1, cx + 1); gx++) {
        for (let gy = Math.max(0, cy - 1); gy <= Math.min(cells - 1, cy + 1); gy++) {
          for (let j = cellHead[gx * cells + gy]; j !== -1; j = next[j]) {
            if (j <= i) continue;
            const dx = x[j] - x[i];
            const dy = y[j] - y[i];
            const dvx = vx[j] - vx[i];
            const dvy = vy[j] - vy[i];
            const b = dx * dvx + dy * dvy;
            if (b >= 0) continue; // moving apart
            const d = ri + species[kind[j]].radius;
            const c = dx * dx + dy * dy - d * d;
            const a = dvx * dvx + dvy * dvy;
            let t;
            if (c <= 0) {
              t = 0; // already touching/overlapping and closing
            } else {
              const disc = b * b - a * c;
              if (disc < 0) continue; // they miss
              t = (-b - Math.sqrt(disc)) / a;
            }
            if (t <= h) events.push({ i, j, t });
          }
        }
      }
    }

    // 3. Resolve contacts in time order. Each particle collides at most once per substep
    //    (substeps are short enough that a second collision is very rare).
    events.sort((p, q) => p.t - q.t);
    used.fill(0, 0, n);
    for (const { i, j, t } of events) {
      if (used[i] || used[j]) continue;
      used[i] = used[j] = 1;
      // Unit vector along the line of centres at the moment of contact.
      let nx = x[j] + vx[j] * t - (x[i] + vx[i] * t);
      let ny = y[j] + vy[j] * t - (y[i] + vy[i] * t);
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const vn = (vx[j] - vx[i]) * nx + (vy[j] - vy[i]) * ny; // < 0 when closing
      sim.pairCollisions++;
      if (sim.collisionHandler && sim.collisionHandler(i, j, -vn) === true) continue;

      // Elastic bounce: exchange momentum along the line of centres.
      const mi = species[kind[i]].mass;
      const mj = species[kind[j]].mass;
      const M = mi + mj;
      const dvix = ((2 * mj) / M) * vn * nx;
      const dviy = ((2 * mj) / M) * vn * ny;
      const dvjx = -((2 * mi) / M) * vn * nx;
      const dvjy = -((2 * mi) / M) * vn * ny;
      // Move with the old velocity until contact, then the new one: shift position by −Δv·t now,
      // and the global "x += v·h" below completes it.
      x[i] -= dvix * t;
      y[i] -= dviy * t;
      x[j] -= dvjx * t;
      y[j] -= dvjy * t;
      vx[i] += dvix;
      vy[i] += dviy;
      vx[j] += dvjx;
      vy[j] += dvjy;
    }

    // 4. Move everything, then handle the walls.
    const side = sim.side;
    for (let i = 0; i < n; i++) {
      x[i] += vx[i] * h;
      y[i] += vy[i] * h;
      const r = species[kind[i]].radius;
      if (x[i] < r) wall(sim, i, "x", +1, 2 * r - x[i]);
      else if (x[i] > side - r) wall(sim, i, "x", -1, 2 * (side - r) - x[i]);
      if (y[i] < r) wall(sim, i, "y", +1, 2 * r - y[i]);
      else if (y[i] > side - r) wall(sim, i, "y", -1, 2 * (side - r) - y[i]);
    }
    sim.time += h;
    if (sim.afterSubstep) sim.afterSubstep(h);
  }

  // Wall bounce for particle i on axis "x" or "y"; inward = +1 (low wall) or −1 (high wall).
  // reflectedPos mirrors the overshoot back inside the box.
  function wall(sim, i, axis, inward, reflectedPos) {
    const r = sim.species[sim.kind[i]].radius;
    const pos = axis === "x" ? sim.x : sim.y;
    const vNormal = axis === "x" ? sim.vx : sim.vy;
    const vTangent = axis === "x" ? sim.vy : sim.vx;
    pos[i] = Math.min(sim.side - r, Math.max(r, reflectedPos));
    sim.wallHits++;
    if (sim.thermalWalls) {
      // Leave with a velocity drawn from the wall's temperature. Particles leaving a wall at
      // temperature T have normal speed ~ v·exp(−mv²/2kT) (flux-weighted) and a Gaussian
      // tangential velocity.
      const s = thermalSigma(sim, sim.kind[i]);
      let u = 0;
      while (u === 0) u = sim.rng();
      vNormal[i] = inward * s * Math.sqrt(-2 * Math.log(u));
      vTangent[i] = s * gaussian(sim.rng);
    } else {
      vNormal[i] = inward * Math.abs(vNormal[i]); // perfectly reflecting (insulated) wall
    }
  }

  // ---------- measurements ----------

  function counts(sim) {
    const c = sim.species.map(() => 0);
    for (let i = 0; i < sim.n; i++) c[sim.kind[i]]++;
    return c;
  }

  function kineticEnergy(sim) {
    let ke = 0;
    for (let i = 0; i < sim.n; i++) {
      ke += 0.5 * sim.species[sim.kind[i]].mass * (sim.vx[i] * sim.vx[i] + sim.vy[i] * sim.vy[i]);
    }
    return ke;
  }

  // Temperature measured from the particles' motion: in 2D, ⟨½mv²⟩ = kT.
  function kineticTemperature(sim) {
    return sim.n > 0 ? kineticEnergy(sim) / (sim.n * BOLTZMANN) : sim.temperature;
  }

  // Fraction of the box area covered by particles (should stay small for an ideal gas).
  function areaFraction(sim) {
    let a = 0;
    for (let i = 0; i < sim.n; i++) a += Math.PI * sim.species[sim.kind[i]].radius ** 2;
    return a / (sim.side * sim.side);
  }

  const Particles = {
    BOLTZMANN,
    makeRng,
    gaussian,
    create,
    add,
    remove,
    addParticle,
    removeParticle,
    setTemperature,
    setSide,
    step,
    counts,
    kineticEnergy,
    kineticTemperature,
    areaFraction,
  };

  root.Particles = Particles;
  if (typeof module !== "undefined") module.exports = Particles;
})(globalThis);

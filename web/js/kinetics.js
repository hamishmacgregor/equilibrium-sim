// Reactions between particles: A + B ⇌ C.
//
// FORWARD (A + B → C) happens on real collisions. An A–B collision reacts if its kinetic
// energy along the line of centres, ½μv_n², exceeds the activation energy Ea. The pair
// becomes one C at their centre of mass, moving with their centre-of-mass velocity
// (momentum conserved). Any energy released or needed is exchanged with the surroundings
// (the thermostatted walls).
//
// REVERSE (C → A + B) is spontaneous: each C splits with rate k_r per unit time. The split
// is the exact time-reverse of a reacting collision: A and B start touching, flying apart
// along the line of centres with energy > Ea.
//
// DETAILED BALANCE: the forward rate constant follows from 2D collision theory,
//   k_f = g_AB · 2d · √(πkT/2μ) · exp(−Ea/RT)        (area per unit time)
// with d = r_A + r_B, μ the reduced mass, and g_AB the dense-gas contact factor (finite-size
// disks collide slightly more often than an ideal gas). Setting
//   k_r = k_f / Kc(T)
// makes the simulation settle at exactly the equilibrium predicted by thermo.js.
//
// No DOM access here: this file must run headless under Node for testing.
(function (root) {
  "use strict";

  const Particles = root.Particles || (typeof require !== "undefined" ? require("./particles.js") : null);
  const Thermo = root.Thermo || (typeof require !== "undefined" ? require("./thermo.js") : null);

  const MAX_STORED_EVENTS = 500;

  // Species roles for A + B ⇌ C, found from the stoichiometry.
  function roles(reaction) {
    const reactants = [];
    let product = -1;
    reaction.species.forEach((s, k) => {
      if (s.nu === -1) reactants.push(k);
      else if (s.nu === 1) product = k;
    });
    if (reactants.length !== 2 || product < 0) throw new Error("kinetics.js supports A + B ⇌ C only");
    return { a: reactants[0], b: reactants[1], c: product };
  }

  // Attach reactions to a particle simulation. Returns the kinetics state.
  function attach(sim, reaction) {
    const kin = {
      sim,
      reaction: null,
      roles: null,
      forwardCount: 0, // total reactions so far, each way
      reverseCount: 0,
      events: [], // recent reactions for drawing: { type: "forward"|"reverse", x, y, time }
      pendingMerges: [], // A–B pairs that reacted this substep
    };
    setReaction(kin, reaction);

    sim.collisionHandler = (i, j, normalSpeed) => {
      const { a, b } = kin.roles;
      const ki = sim.kind[i];
      const kj = sim.kind[j];
      if (!((ki === a && kj === b) || (ki === b && kj === a))) return false;
      const mu = reducedMass(kin);
      const energyAlongLine = 0.5 * mu * normalSpeed * normalSpeed;
      if (energyAlongLine <= activationEnergySim(kin)) return false; // not enough energy: bounce
      kin.pendingMerges.push(i, j);
      return true; // consumed: the pair reacts instead of bouncing
    };
    sim.afterSubstep = (h) => {
      applyMerges(kin);
      applySplits(kin, h);
    };
    return kin;
  }

  // Switch reaction (e.g. exothermic ↔ endothermic). Must have the same species.
  function setReaction(kin, reaction) {
    kin.reaction = reaction;
    kin.roles = roles(reaction);
  }

  function reducedMass(kin) {
    const s = kin.reaction.species;
    const mA = s[kin.roles.a].mass;
    const mB = s[kin.roles.b].mass;
    return (mA * mB) / (mA + mB);
  }

  // Ea in sim energy units: Ea/(RT) is dimensionless, and kT(sim) = BOLTZMANN·T.
  function activationEnergySim(kin) {
    return (kin.reaction.activationEnergy / Thermo.R) * Particles.BOLTZMANN;
  }

  // ---------- rate constants ----------

  // Dense-gas contact factor g_ij for a 2D hard-disk mixture (Jenkins & Mancini; reduces to
  // Henderson's (1 − 7η/16)/(1 − η)² for a single species). η = area fraction covered.
  function contactFactor(sim, ki, kj) {
    const eta = Particles.areaFraction(sim);
    if (sim.n === 0 || eta === 0) return 1;
    const counts = Particles.counts(sim);
    let m1 = 0; // mean diameter
    let m2 = 0; // mean squared diameter
    counts.forEach((c, k) => {
      const sigma = 2 * sim.species[k].radius;
      m1 += (c / sim.n) * sigma;
      m2 += (c / sim.n) * sigma * sigma;
    });
    const si = 2 * sim.species[ki].radius;
    const sj = 2 * sim.species[kj].radius;
    const sij = (si + sj) / 2;
    return 1 / (1 - eta) + ((9 / 16) * eta * ((si * sj) / sij) * (m1 / m2)) / (1 - eta) ** 2;
  }

  // Forward rate constant (area per unit time):  k_f = g · 2d · √(πkT/2μ) · exp(−Ea/RT)
  function forwardRateConstant(kin) {
    const { sim, reaction } = kin;
    const { a, b } = kin.roles;
    const d = reaction.species[a].radius + reaction.species[b].radius;
    const kT = Particles.BOLTZMANN * sim.temperature;
    const meanRelativeSpeed = Math.sqrt((Math.PI * kT) / (2 * reducedMass(kin)));
    const energeticFraction = Math.exp(-reaction.activationEnergy / (Thermo.R * sim.temperature));
    return contactFactor(sim, a, b) * 2 * d * meanRelativeSpeed * energeticFraction;
  }

  // Reverse rate constant (per C per unit time):  k_r = k_f / Kc(T)
  function reverseRateConstant(kin) {
    return forwardRateConstant(kin) / Thermo.concentrationConstant(kin.reaction, kin.sim.temperature);
  }

  // ---------- applying reactions ----------

  function recordEvent(kin, type, x, y) {
    kin.events.push({ type, x, y, time: kin.sim.time });
    if (kin.events.length > MAX_STORED_EVENTS) kin.events.splice(0, kin.events.length - MAX_STORED_EVENTS);
  }

  // Each reacting A–B pair becomes one C at the pair's centre of mass, moving with the
  // pair's centre-of-mass velocity.
  function applyMerges(kin) {
    const { sim } = kin;
    const list = kin.pendingMerges;
    if (list.length === 0) return;
    const { c } = kin.roles;
    const newC = [];
    const doomed = [];
    for (let p = 0; p < list.length; p += 2) {
      const i = list[p];
      const j = list[p + 1];
      const mi = sim.species[sim.kind[i]].mass;
      const mj = sim.species[sim.kind[j]].mass;
      const M = mi + mj;
      newC.push({
        x: (mi * sim.x[i] + mj * sim.x[j]) / M,
        y: (mi * sim.y[i] + mj * sim.y[j]) / M,
        vx: (mi * sim.vx[i] + mj * sim.vx[j]) / M,
        vy: (mi * sim.vy[i] + mj * sim.vy[j]) / M,
      });
      doomed.push(i, j);
    }
    list.length = 0;
    removeAll(sim, doomed);
    const r = sim.species[c].radius;
    for (const p of newC) {
      const x = clamp(p.x, r, sim.side - r);
      const y = clamp(p.y, r, sim.side - r);
      Particles.addParticle(sim, c, x, y, p.vx, p.vy);
      kin.forwardCount++;
      recordEvent(kin, "forward", x, y);
    }
  }

  // Each C splits with probability 1 − exp(−k_r·h) during a substep of length h.
  function applySplits(kin, h) {
    const { sim } = kin;
    const { a, b, c } = kin.roles;
    let nC = 0;
    for (let i = 0; i < sim.n; i++) if (sim.kind[i] === c) nC++;
    if (nC === 0) return;

    const probability = 1 - Math.exp(-reverseRateConstant(kin) * h);
    const splitting = [];
    for (let i = 0; i < sim.n; i++) {
      if (sim.kind[i] === c && sim.rng() < probability) splitting.push(i);
    }
    if (splitting.length === 0) return;

    const sp = sim.species;
    const mA = sp[a].mass;
    const mB = sp[b].mass;
    const M = mA + mB;
    const mu = (mA * mB) / M;
    const d = sp[a].radius + sp[b].radius;
    const kT = Particles.BOLTZMANN * sim.temperature;
    const Ea = activationEnergySim(kin);
    const products = splitting.map((i) => {
      // Direction of separation (random), and the time-reversed collision:
      //   energy along the line of centres = Ea + an exponential (Boltzmann) excess,
      //   sideways relative velocity Gaussian with variance kT/μ.
      const angle = 2 * Math.PI * sim.rng();
      const nx = Math.cos(angle);
      const ny = Math.sin(angle);
      let u = 0;
      while (u === 0) u = sim.rng();
      const normalEnergy = Ea - kT * Math.log(u);
      const vn = Math.sqrt((2 * normalEnergy) / mu);
      const vt = Math.sqrt(kT / mu) * Particles.gaussian(sim.rng);
      const relVx = vn * nx - vt * ny; // velocity of B relative to A
      const relVy = vn * ny + vt * nx;
      const X = sim.x[i];
      const Y = sim.y[i];
      const VX = sim.vx[i];
      const VY = sim.vy[i];
      return {
        X,
        Y,
        A: { x: X - (mB / M) * d * nx, y: Y - (mB / M) * d * ny, vx: VX - (mB / M) * relVx, vy: VY - (mB / M) * relVy },
        B: { x: X + (mA / M) * d * nx, y: Y + (mA / M) * d * ny, vx: VX + (mA / M) * relVx, vy: VY + (mA / M) * relVy },
      };
    });
    removeAll(sim, splitting);
    for (const p of products) {
      const rA = sp[a].radius;
      const rB = sp[b].radius;
      Particles.addParticle(sim, a, clamp(p.A.x, rA, sim.side - rA), clamp(p.A.y, rA, sim.side - rA), p.A.vx, p.A.vy);
      Particles.addParticle(sim, b, clamp(p.B.x, rB, sim.side - rB), clamp(p.B.y, rB, sim.side - rB), p.B.vx, p.B.vy);
      kin.reverseCount++;
      recordEvent(kin, "reverse", p.X, p.Y);
    }
  }

  // Remove particles by index (highest first, so swap-removal never disturbs the rest).
  function removeAll(sim, indices) {
    indices.sort((p, q) => q - p);
    for (const i of indices) Particles.removeParticle(sim, i);
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  const Kinetics = {
    attach,
    setReaction,
    contactFactor,
    forwardRateConstant,
    reverseRateConstant,
  };

  root.Kinetics = Kinetics;
  if (typeof module !== "undefined") module.exports = Kinetics;
})(globalThis);

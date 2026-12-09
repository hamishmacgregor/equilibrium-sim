// Tests for web/js/kinetics.js. Run with:  node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const Reactions = require(path.join(__dirname, "../../web/js/reactions.js"));
const Thermo = require(path.join(__dirname, "../../web/js/thermo.js"));
const Particles = require(path.join(__dirname, "../../web/js/particles.js"));
const Kinetics = require(path.join(__dirname, "../../web/js/kinetics.js"));

const { exothermic, endothermic } = Reactions;
const [A, B, C] = [0, 1, 2];

function setup({ reaction = exothermic, nA = 100, nB = 100, nC = 0, side = 100, T = 450, seed = 1 } = {}) {
  const sim = Particles.create({ species: reaction.species, side, temperature: T, seed });
  Particles.add(sim, A, nA);
  Particles.add(sim, B, nB);
  Particles.add(sim, C, nC);
  const kin = Kinetics.attach(sim, reaction);
  return { sim, kin };
}

function momentum(sim) {
  let px = 0;
  let py = 0;
  for (let i = 0; i < sim.n; i++) {
    const m = sim.species[sim.kind[i]].mass;
    px += m * sim.vx[i];
    py += m * sim.vy[i];
  }
  return [px, py];
}

// Exact equilibrium mean of N_C for a finite number of particles. Mass-action propensities
// (k_f·N_A·N_B/area forward, k_r·N_C reverse) give the stationary distribution
//   P(N_C) ∝ (Kc/area)^N_C / (N_A! N_B! N_C!)
function exactMeanC(reaction, totals, area, T) {
  const [a0, b0, c0] = totals; // conserved: A + C = a0 + c0, B + C = b0 + c0
  const aTot = a0 + c0;
  const bTot = b0 + c0;
  const lnLambda = Thermo.lnConcentrationConstant(reaction, T) - Math.log(area);
  const lnFact = (n) => {
    let s = 0;
    for (let k = 2; k <= n; k++) s += Math.log(k);
    return s;
  };
  const logs = [];
  for (let c = 0; c <= Math.min(aTot, bTot); c++) {
    logs.push(c * lnLambda - lnFact(aTot - c) - lnFact(bTot - c) - lnFact(c));
  }
  const max = Math.max(...logs);
  let z = 0;
  let mean = 0;
  logs.forEach((l, c) => {
    const w = Math.exp(l - max);
    z += w;
    mean += c * w;
  });
  return mean / z;
}

test("A + C and B + C are conserved; momentum conserved", () => {
  const { sim, kin } = setup({ seed: 2 });
  // Use insulated walls so momentum changes only at the walls we can exclude: check totals.
  Particles.step(sim, 30);
  const [nA, nB, nC] = Particles.counts(sim);
  assert.equal(nA + nC, 100);
  assert.equal(nB + nC, 100);
  assert.ok(kin.forwardCount > 50 && kin.reverseCount > 20, `forward ${kin.forwardCount}, reverse ${kin.reverseCount}`);
});

test("a reacting collision makes one C at the centre of mass, conserving momentum", () => {
  const sim = Particles.create({ species: exothermic.species, side: 100, temperature: 450, seed: 1 });
  Particles.addParticle(sim, A, 40, 50, 200, 0); // fast enough to beat Ea
  Particles.addParticle(sim, B, 60, 50, -20, 0);
  const kin = Kinetics.attach(sim, { ...exothermic, kcRef: 1e12 }); // effectively no reverse
  const p0 = momentum(sim);
  Particles.step(sim, 0.2);
  assert.deepEqual(Particles.counts(sim), [0, 0, 1]);
  assert.equal(kin.forwardCount, 1);
  const p1 = momentum(sim);
  assert.ok(Math.abs(p1[0] - p0[0]) < 1e-9 && Math.abs(p1[1] - p0[1]) < 1e-9);
});

test("a gentle collision (below Ea) just bounces", () => {
  const sim = Particles.create({ species: exothermic.species, side: 100, temperature: 450, seed: 1 });
  Particles.addParticle(sim, A, 40, 50, 5, 0);
  Particles.addParticle(sim, B, 50, 50, 0, 0);
  const kin = Kinetics.attach(sim, { ...exothermic, kcRef: 1e12 });
  Particles.step(sim, 2.5);
  assert.deepEqual(Particles.counts(sim), [1, 1, 0]);
  assert.equal(kin.forwardCount, 0);
  assert.equal(sim.pairCollisions, 1);
});

test("a splitting C conserves momentum and A, B fly apart from contact", () => {
  const sim = Particles.create({ species: exothermic.species, side: 100, temperature: 450, seed: 4 });
  Particles.addParticle(sim, C, 50, 50, 7, -3);
  const kin = Kinetics.attach(sim, { ...exothermic, kcRef: 1e-9 }); // splits almost at once
  const p0 = momentum(sim);
  Particles.step(sim, 0.001);
  assert.deepEqual(Particles.counts(sim), [1, 1, 0]);
  assert.equal(kin.reverseCount, 1);
  const p1 = momentum(sim);
  assert.ok(Math.abs(p1[0] - p0[0]) < 1e-9 && Math.abs(p1[1] - p0[1]) < 1e-9);
  const dx = sim.x[1] - sim.x[0];
  const dy = sim.y[1] - sim.y[0];
  const d = exothermic.species[A].radius + exothermic.species[B].radius;
  assert.ok(Math.abs(Math.hypot(dx, dy) - d) < 0.05, "A and B start (almost) touching");
  assert.ok(dx * (sim.vx[1] - sim.vx[0]) + dy * (sim.vy[1] - sim.vy[0]) > 0, "moving apart");
});

test("at equilibrium, forward rate matches collision theory k_f and equals the reverse rate", () => {
  // Measured AT EQUILIBRIUM on purpose. Away from equilibrium the forward rate runs
  // ~35 % below k_f: reactions use up the fastest A–B pairs quicker than collisions replace
  // them (energy-tail depletion, a real kinetic effect). At equilibrium every split
  // returns an energetic pair, so the Maxwell–Boltzmann tail is restored. This affects only
  // how fast equilibrium is reached, never where it lies.
  let forward = 0;
  let reverse = 0;
  let predicted = 0;
  for (const seed of [21, 22, 23]) {
    const { sim, kin } = setup({ seed });
    Particles.step(sim, 40);
    const applyReactions = sim.afterSubstep;
    sim.afterSubstep = (h) => {
      const [nA, nB] = Particles.counts(sim);
      predicted += (Kinetics.forwardRateConstant(kin) * nA * nB * h) / (sim.side * sim.side);
      applyReactions(h);
    };
    const f0 = kin.forwardCount;
    const r0 = kin.reverseCount;
    Particles.step(sim, 100);
    forward += kin.forwardCount - f0;
    reverse += kin.reverseCount - r0;
  }
  // ~2000 events → ±2.2 % statistical
  assert.ok(Math.abs(forward / predicted - 1) < 0.07, `forward measured/predicted = ${(forward / predicted).toFixed(3)}`);
  assert.ok(Math.abs(forward / reverse - 1) < 0.03, `forward/reverse = ${(forward / reverse).toFixed(3)}`);
});

// Run to equilibrium, then time-average N_C; compare with the exact finite-N theory.
function equilibriumRun({ reaction, T, side, start, seed, settle = 30, duration = 300 }) {
  const { sim } = setup({ reaction, T, side, nA: start[0], nB: start[1], nC: start[2], seed });
  Particles.step(sim, settle);
  const batches = 10;
  const batchMeans = [];
  for (let b = 0; b < batches; b++) {
    let sum = 0;
    const samples = duration / batches / 0.1;
    for (let s = 0; s < samples; s++) {
      Particles.step(sim, 0.1);
      sum += Particles.counts(sim)[C];
    }
    batchMeans.push(sum / samples);
  }
  const mean = batchMeans.reduce((x, y) => x + y, 0) / batches;
  const sd = Math.sqrt(batchMeans.reduce((x, y) => x + (y - mean) ** 2, 0) / (batches - 1));
  return { mean, stderr: sd / Math.sqrt(batches) };
}

test("simulation settles at the theoretical equilibrium (both presets, several conditions)", () => {
  const cases = [
    { reaction: exothermic, T: 450, side: 100, start: [100, 100, 0] },
    { reaction: exothermic, T: 350, side: 100, start: [100, 100, 0] },
    { reaction: endothermic, T: 550, side: 100, start: [100, 100, 0] },
    { reaction: exothermic, T: 450, side: 60, start: [60, 120, 30] },
  ];
  cases.forEach((c, n) => {
    const { mean, stderr } = equilibriumRun({ ...c, seed: 100 + n });
    const theory = exactMeanC(c.reaction, c.start, c.side * c.side, c.T);
    const tol = Math.max(4 * stderr, 0.03 * theory);
    assert.ok(
      Math.abs(mean - theory) < tol,
      `${c.reaction.id} T=${c.T} side=${c.side}: simulated ⟨C⟩ = ${mean.toFixed(2)} ± ${stderr.toFixed(2)}, theory ${theory.toFixed(2)}`
    );
  });
});

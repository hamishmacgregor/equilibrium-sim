// Tests for web/js/particles.js. Run with:  node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const Reactions = require(path.join(__dirname, "../../web/js/reactions.js"));
const Particles = require(path.join(__dirname, "../../web/js/particles.js"));

const species = Reactions.exothermic.species;
const [A, B] = [0, 1];
const kB = Particles.BOLTZMANN;

function makeGas({ nA = 100, nB = 100, side = 100, T = 450, seed = 1, thermalWalls = true } = {}) {
  const sim = Particles.create({ species, side, temperature: T, seed, thermalWalls });
  Particles.add(sim, A, nA);
  Particles.add(sim, B, nB);
  return sim;
}

function momentum(sim) {
  let px = 0;
  let py = 0;
  for (let i = 0; i < sim.n; i++) {
    const m = species[sim.kind[i]].mass;
    px += m * sim.vx[i];
    py += m * sim.vy[i];
  }
  return [px, py];
}

test("add, remove and counts", () => {
  const sim = makeGas({ nA: 30, nB: 20 });
  assert.deepEqual(Particles.counts(sim), [30, 20, 0]);
  Particles.remove(sim, A, 10);
  Particles.add(sim, 2, 5);
  assert.deepEqual(Particles.counts(sim), [20, 20, 5]);
  Particles.remove(sim, 2, 100); // removing more than exist just empties that species
  assert.deepEqual(Particles.counts(sim), [20, 20, 0]);
});

test("insulated box: kinetic energy conserved exactly by collisions", () => {
  const sim = makeGas({ thermalWalls: false });
  const ke0 = Particles.kineticEnergy(sim);
  Particles.step(sim, 20);
  assert.ok(sim.pairCollisions > 100, `only ${sim.pairCollisions} collisions`);
  const rel = Math.abs(Particles.kineticEnergy(sim) - ke0) / ke0;
  assert.ok(rel < 1e-9, `energy drift ${rel}`);
});

test("a single collision conserves momentum and kinetic energy", () => {
  const sim = Particles.create({ species, side: 100, temperature: 450 });
  Particles.addParticle(sim, A, 40, 50, 30, 0);
  Particles.addParticle(sim, B, 60, 50.3, -10, 0);
  const p0 = momentum(sim);
  const ke0 = Particles.kineticEnergy(sim);
  Particles.step(sim, 0.6);
  assert.equal(sim.pairCollisions, 1);
  const p1 = momentum(sim);
  assert.ok(Math.abs(p1[0] - p0[0]) < 1e-9 && Math.abs(p1[1] - p0[1]) < 1e-9);
  assert.ok(Math.abs(Particles.kineticEnergy(sim) - ke0) < 1e-9);
});

test("fast particles never pass through each other", () => {
  // Head-on at very high speed: must bounce, not tunnel.
  const sim = Particles.create({ species, side: 100, temperature: 450, thermalWalls: false });
  Particles.addParticle(sim, A, 30, 50, 500, 0);
  Particles.addParticle(sim, A, 70, 50, -500, 0);
  Particles.step(sim, 0.05);
  assert.equal(sim.pairCollisions, 1);
  assert.ok(sim.x[0] < sim.x[1], "particles swapped sides: tunnelled");
});

test("particles stay inside the box, including after shrinking it", () => {
  const sim = makeGas();
  Particles.step(sim, 5);
  Particles.setSide(sim, 50);
  Particles.step(sim, 5);
  for (let i = 0; i < sim.n; i++) {
    const r = species[sim.kind[i]].radius;
    assert.ok(sim.x[i] >= r - 1e-9 && sim.x[i] <= sim.side - r + 1e-9);
    assert.ok(sim.y[i] >= r - 1e-9 && sim.y[i] <= sim.side - r + 1e-9);
  }
});

test("gas stays fairly dilute in the smallest box with the default amounts", () => {
  // 100 A + 100 B, or all of it converted to 100 C: ≤ 10.5 % of the area covered
  // (the range over which the dense-gas contact factor is validated below).
  const sim = Particles.create({ species, side: 50, temperature: 450 });
  Particles.add(sim, A, 100);
  Particles.add(sim, B, 100);
  assert.ok(Particles.areaFraction(sim) <= 0.105, `A+B: ${Particles.areaFraction(sim)}`);
  const simC = Particles.create({ species, side: 50, temperature: 450 });
  Particles.add(simC, 2, 100);
  assert.ok(Particles.areaFraction(simC) <= 0.105, `C: ${Particles.areaFraction(simC)}`);
});

test("thermal walls bring the gas to the wall temperature", () => {
  const sim = makeGas({ T: 300 });
  Particles.setTemperature(sim, 600);
  for (let i = 0; i < sim.n; i++) {
    sim.vx[i] *= 0.5; // knock the gas well away from 600 K (now ≈ 150 K)
    sim.vy[i] *= 0.5;
  }
  Particles.step(sim, 40);
  // Time-average the measured temperature. With 200 particles the instantaneous value
  // fluctuates by ~7 %, so average over ~100 s (≈ 30 independent samples → ~1.3 %).
  let sum = 0;
  const samples = 1000;
  for (let s = 0; s < samples; s++) {
    Particles.step(sim, 0.1);
    sum += Particles.kineticTemperature(sim);
  }
  const Tmeasured = sum / samples;
  assert.ok(Math.abs(Tmeasured - 600) / 600 < 0.03, `measured ${Tmeasured.toFixed(1)} K`);
});

test("speeds follow the 2D Maxwell–Boltzmann distribution", () => {
  const T = 450;
  const sim = makeGas({ T, seed: 7 });
  Particles.step(sim, 20);
  // Collect speeds of A particles over many snapshots.
  const speeds = [];
  for (let s = 0; s < 300; s++) {
    Particles.step(sim, 0.2);
    for (let i = 0; i < sim.n; i++) if (sim.kind[i] === A) speeds.push(Math.hypot(sim.vx[i], sim.vy[i]));
  }
  const m = species[A].mass;
  const kT = kB * T;
  // 2D Maxwell–Boltzmann: ⟨v⟩ = √(πkT/2m), ⟨v²⟩ = 2kT/m, P(½mv² > E) = exp(−E/kT)
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  const meanSq = speeds.reduce((a, b) => a + b * b, 0) / speeds.length;
  const fracAbove2kT = speeds.filter((v) => 0.5 * m * v * v > 2 * kT).length / speeds.length;
  assert.ok(Math.abs(mean / Math.sqrt((Math.PI * kT) / (2 * m)) - 1) < 0.03, `⟨v⟩ ${mean}`);
  assert.ok(Math.abs(meanSq / ((2 * kT) / m) - 1) < 0.04, `⟨v²⟩ ${meanSq}`);
  assert.ok(Math.abs(fracAbove2kT - Math.exp(-2)) < 0.012, `P(E > 2kT) = ${fracAbove2kT}`);
});

test("A–B collision rate and energy fraction match 2D collision theory", () => {
  // This is the foundation for the forward reaction rate (CLAUDE.md rule 2):
  //   collisions per unit time = 2d·⟨v_rel⟩·N_A·N_B / area,  ⟨v_rel⟩ = √(πkT/2μ)
  //   fraction with energy along the line of centres > E0 = exp(−E0/kT)
  const T = 450;
  const side = 100;
  const sim = makeGas({ T, side, seed: 3 });
  Particles.step(sim, 10); // settle

  const mA = species[A].mass;
  const mB = species[B].mass;
  const mu = (mA * mB) / (mA + mB);
  const kT = kB * T;
  const E0 = 1.5 * kT;
  let abCollisions = 0;
  let abAboveE0 = 0;
  sim.collisionHandler = (i, j, normalSpeed) => {
    const ki = sim.kind[i];
    const kj = sim.kind[j];
    if ((ki === A && kj === B) || (ki === B && kj === A)) {
      abCollisions++;
      if (0.5 * mu * normalSpeed * normalSpeed > E0) abAboveE0++;
    }
    return false; // just observe; bounce normally
  };
  const duration = 150;
  Particles.step(sim, duration);

  const d = species[A].radius + species[B].radius;
  const vRel = Math.sqrt((Math.PI * kT) / (2 * mu));
  // Dense-gas contact factor (Henderson, 2D): disks of finite size collide a little more
  // often than an ideal gas would. eta = area fraction covered.
  const eta = Particles.areaFraction(sim);
  const g = (1 - (7 * eta) / 16) / (1 - eta) ** 2;
  const expected = (g * 2 * d * vRel * 100 * 100 * duration) / (side * side);
  const rateRatio = abCollisions / expected;
  const fraction = abAboveE0 / abCollisions;
  // Statistical error ≈ 1/√(~16 000) ≈ 0.8 %.
  assert.ok(Math.abs(rateRatio - 1) < 0.03, `collision rate ratio ${rateRatio.toFixed(3)} (${abCollisions} vs ${expected.toFixed(0)})`);
  assert.ok(Math.abs(fraction - Math.exp(-1.5)) < 0.02, `fraction above E0 ${fraction.toFixed(4)} vs ${Math.exp(-1.5).toFixed(4)}`);
});

// Tests for web/js/thermo.js with the toy reaction A + B ⇌ C.
// Run with:  node --test tests/js
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const Reactions = require(path.join(__dirname, "../../web/js/reactions.js"));
const Thermo = require(path.join(__dirname, "../../web/js/thermo.js"));

const { exothermic, endothermic } = Reactions;
const BOTH = [exothermic, endothermic];
const DEFAULT_AREA = 100 * 100;

function assertClose(actual, expected, relTol, msg) {
  const rel = Math.abs(actual - expected) / Math.abs(expected);
  assert.ok(rel <= relTol, `${msg ?? ""} expected ${expected}, got ${actual} (rel err ${rel.toExponential(2)})`);
}

// Independent closed-form equilibrium for A + B ⇌ C in area S (not using thermo.js's
// solver). With extent x:  (c0 + x)·S = K (a0 − x)(b0 − x), which is a quadratic in x.
function closedFormExtent(K, S, a0, b0, c0) {
  // K x² − (K(a0 + b0) + S) x + (K a0 b0 − S c0) = 0 ; physical root is the smaller one
  const qa = K;
  const qb = -(K * (a0 + b0) + S);
  const qc = K * a0 * b0 - S * c0;
  return (-qb - Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
}

test("species conserve mass (C = A + B) and Δn = −1", () => {
  const [A, B, C] = exothermic.species;
  assert.equal(C.mass, A.mass + B.mass);
  assert.equal(Thermo.deltaN(exothermic), -1);
});

test("Kc equals KcRef at TRef, and the presets have opposite ΔH at TRef", () => {
  for (const r of BOTH) {
    assertClose(Thermo.concentrationConstant(r, r.tRef), r.kcRef, 1e-12);
  }
  assertClose(Thermo.enthalpyChange(exothermic, exothermic.tRef), -20e3, 1e-12);
  assertClose(Thermo.enthalpyChange(endothermic, endothermic.tRef), 20e3, 1e-12);
  assert.equal(exothermic.forwardIs, "exothermic");
  assert.equal(endothermic.forwardIs, "endothermic");
});

test("van 't Hoff: d ln Kc / dT = ΔU / RT² (2D point particles)", () => {
  for (const r of BOTH) {
    for (const T of [300, 450, 600]) {
      const h = 1e-3;
      const slope = (Thermo.lnConcentrationConstant(r, T + h) - Thermo.lnConcentrationConstant(r, T - h)) / (2 * h);
      assertClose(slope, Thermo.internalEnergyChange(r, T) / (Thermo.R * T * T), 1e-6, `${r.id} T=${T}`);
    }
  }
});

test("Kc ∝ T^Δn · exp(−ΔE0/RT), as statistical mechanics requires", () => {
  // The prefactor Kc · T · exp(ΔE0/RT) must be independent of temperature.
  for (const r of BOTH) {
    const pref = (T) => Thermo.concentrationConstant(r, T) * T * Math.exp(r.energyChange / (Thermo.R * T));
    assertClose(pref(300), pref(600), 1e-12, r.id);
  }
});

test("equilibrium solver agrees with the closed-form quadratic and conserves atoms", () => {
  const starts = [[100, 100, 0], [150, 50, 20], [0, 0, 100], [30, 200, 60]];
  for (const r of BOTH) {
    for (const T of [300, 450, 600]) {
      for (const S of [2500, 10000, 40000]) {
        for (const s0 of starts) {
          const { counts, extent } = Thermo.equilibriumCounts(r, s0, S, T);
          const K = Thermo.concentrationConstant(r, T);
          const x = closedFormExtent(K, S, ...s0);
          assert.ok(Math.abs(extent - x) < 1e-8 * (1 + Math.abs(x)), `${r.id} T=${T} S=${S} start=${s0}`);
          // A + C and B + C are conserved
          assertClose(counts[0] + counts[2], s0[0] + s0[2], 1e-12);
          assertClose(counts[1] + counts[2], s0[1] + s0[2], 1e-12);
          counts.forEach((n) => assert.ok(n >= 0));
        }
      }
    }
  }
});

test("default conditions give ~50 % conversion (interesting starting point)", () => {
  for (const r of BOTH) {
    const c = Thermo.equilibriumCounts(r, [100, 100, 0], DEFAULT_AREA, r.tRef).counts[2];
    assert.ok(Math.abs(c - 50) < 1, `${r.id}: ${c}`);
  }
});

test("Le Chatelier: shifts go the right way", () => {
  const C = (counts) => counts[2];
  for (const r of BOTH) {
    const base = Thermo.equilibriumCounts(r, [100, 100, 0], DEFAULT_AREA, 450).counts;

    // Heating: exothermic → less C, endothermic → more C
    const hotter = Thermo.equilibriumCounts(r, base, DEFAULT_AREA, 550).counts;
    if (r === exothermic) assert.ok(C(hotter) < C(base), "exo, higher T");
    else assert.ok(C(hotter) > C(base), "endo, higher T");

    // Smaller box (higher pressure; fewer particles on the right) → more C
    const squeezed = Thermo.equilibriumCounts(r, base, DEFAULT_AREA / 4, 450).counts;
    assert.ok(C(squeezed) > C(base), "smaller box");

    // Adding A → more C
    const addA = Thermo.equilibriumCounts(r, [base[0] + 50, base[1], base[2]], DEFAULT_AREA, 450).counts;
    assert.ok(C(addA) > C(base), "add A");

    // Adding C → some of it splits up (extent negative)
    const addC = Thermo.equilibriumCounts(r, [base[0], base[1], base[2] + 50], DEFAULT_AREA, 450);
    assert.ok(addC.extent < 0, "add C");
  }
});

test("edge cases: only C, and nothing able to react", () => {
  const { counts } = Thermo.equilibriumCounts(exothermic, [0, 0, 100], DEFAULT_AREA, 450);
  assert.ok(counts[0] > 0 && counts[1] > 0 && counts[2] < 100);
  const none = Thermo.equilibriumCounts(exothermic, [100, 0, 0], DEFAULT_AREA, 450);
  assert.deepEqual(none.counts, [100, 0, 0]);
  assert.equal(none.extent, 0);
});

// Thermodynamics of an ideal 2D gas reaction: the equilibrium constant and the
// equilibrium composition ("theory line") for a given temperature and box area.
//
// No DOM access here: this file must run headless under Node for testing.
//
// Physics. Species are point particles moving in 2D, with no internal structure. Each
// one's partition function per unit area is ∝ T (2D translation), so the exact
// statistical-mechanics result is
//
//   Kc(T) = Π (q_i/A)^nu_i · exp(−ΔE0/RT)  ∝  T^Δn · exp(−ΔE0/RT)
//
// which is written relative to a reference point (KcRef at TRef) as
//
//   ln Kc(T) = ln KcRef + Δn ln(T/TRef) − (ΔE0/R)(1/T − 1/TRef)
//
// Consequences (per mole of reaction; each 2D particle carries kT of kinetic energy):
//   ΔU(T) = ΔE0 + Δn·RT            (van 't Hoff at constant area: d ln Kc/dT = ΔU/RT²)
//   ΔH(T) = ΔU + Δn·RT = ΔE0 + 2Δn·RT
//
// Amounts are particle counts and sizes are box areas (sim units). Kc has units area^−Δn.
(function (root) {
  "use strict";

  const R = 8.314462618; // gas constant, J K⁻¹ mol⁻¹

  // Δn = Σ nu_i (all species are gases)
  function deltaN(reaction) {
    return reaction.species.reduce((sum, s) => sum + s.nu, 0);
  }

  function lnConcentrationConstant(reaction, T) {
    const { kcRef, tRef, energyChange } = reaction;
    return Math.log(kcRef) + deltaN(reaction) * Math.log(T / tRef) - (energyChange / R) * (1 / T - 1 / tRef);
  }

  function concentrationConstant(reaction, T) {
    return Math.exp(lnConcentrationConstant(reaction, T));
  }

  // ΔU(T), J mol⁻¹: change in internal energy (kinetic + bond) per mole of reaction.
  function internalEnergyChange(reaction, T) {
    return reaction.energyChange + deltaN(reaction) * R * T;
  }

  // ΔH(T), J mol⁻¹. Negative = exothermic.
  function enthalpyChange(reaction, T) {
    return reaction.energyChange + 2 * deltaN(reaction) * R * T;
  }

  // ln Qc for counts (array ordered as reaction.species) in box area `area`.
  // Returns ±Infinity when a species is absent.
  function lnReactionQuotient(reaction, counts, area) {
    let lnQ = 0;
    reaction.species.forEach((s, i) => {
      lnQ += s.nu * Math.log(counts[i] / area);
    });
    return lnQ;
  }

  // Range of reaction extent ξ reachable from `counts` without any count going
  // negative. Counts after reaction are n_i + nu_i ξ.
  function extentBounds(reaction, counts) {
    let lo = -Infinity;
    let hi = Infinity;
    reaction.species.forEach((s, i) => {
      if (s.nu < 0) hi = Math.min(hi, counts[i] / -s.nu); // reactants run out going forward
      if (s.nu > 0) lo = Math.max(lo, -counts[i] / s.nu); // products run out going backward
    });
    return { lo, hi };
  }

  // Equilibrium counts for a closed box of fixed area at temperature T, starting from
  // `counts`. Solves  ln Qc(ξ) = ln Kc(T)  by bisection (ln Qc rises monotonically with ξ).
  // Returns { counts, extent }. Results are continuous (the mean-field equilibrium).
  function equilibriumCounts(reaction, counts, area, T) {
    const { lo, hi } = extentBounds(reaction, counts);
    if (!(hi > lo)) return { counts: counts.slice(), extent: 0 }; // nothing can react

    const target = lnConcentrationConstant(reaction, T);
    const after = (xi) => reaction.species.map((s, i) => counts[i] + s.nu * xi);
    const residual = (xi) => lnReactionQuotient(reaction, after(xi), area) - target;

    let a = lo;
    let b = hi;
    for (let iter = 0; iter < 200 && b - a > 1e-15 * (Math.abs(a) + Math.abs(b)); iter++) {
      const mid = 0.5 * (a + b);
      if (residual(mid) < 0) a = mid; // Q < K: reaction still goes forward
      else b = mid;
    }
    const extent = 0.5 * (a + b);
    return { counts: after(extent), extent };
  }

  function moleFractions(counts) {
    const n = counts.reduce((a, b) => a + b, 0);
    return counts.map((x) => (n > 0 ? x / n : 0));
  }

  const Thermo = {
    R,
    deltaN,
    lnConcentrationConstant,
    concentrationConstant,
    internalEnergyChange,
    enthalpyChange,
    lnReactionQuotient,
    extentBounds,
    equilibriumCounts,
    moleFractions,
  };

  root.Thermo = Thermo;
  if (typeof module !== "undefined") module.exports = Thermo;
})(globalThis);

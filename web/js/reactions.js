// Reaction definitions for the toy reaction  A + B ⇌ C  (all ideal 2D gases).
//
// Units (see docs/PLAN.md §3, "Simulation units"):
//   lengths  sim length units; the default box is 100 × 100, so area 10 000
//   masses   sim mass units (C = A + B, so momentum and mass are conserved on reacting)
//   amounts  particle counts (the theory solver treats them as continuous)
//   energies J mol⁻¹ (converted with R), temperatures K
//
// Stoichiometric coefficients ("nu") are negative for reactants, positive for products.
//
// Thermodynamics are those of point particles in 2D (see thermo.js):
//   Kc(T) = KcRef · (T/TRef)^Δn · exp[ −(ΔE0/R)(1/T − 1/TRef) ]
// where ΔE0 is the energy change of reaction at 0 K (bond energy difference),
// KcRef (units: area^−Δn) is Kc at TRef, and Δn = −1 for A + B ⇌ C.
(function (root) {
  "use strict";

  const species = [
    { id: "A", name: "A", nu: -1, mass: 1, radius: 0.25, drawRadius: 4, colour: "#0072B2" },
    { id: "B", name: "B", nu: -1, mass: 3, radius: 0.35, drawRadius: 5, colour: "#E69F00" },
    { id: "C", name: "C", nu: 1, mass: 4, radius: 0.45, drawRadius: 6.5, colour: "#009E73" },
  ];
  // radius:     COLLISION radius (sim units). Kept small so the gas stays dilute (ideal):
  //             100 A + 100 B (or 100 C) cover under 2.6 % of even the smallest box.
  // drawRadius: on-screen radius in CSS pixels (for a 600 px canvas), for visibility only.
  // colour:     Okabe–Ito palette (colour-blind safe); size differs too, as a second cue.

  // Shared reference point: at TRef both versions give the same Kc, then diverge
  // in opposite directions as temperature changes.
  const T_REF = 450; // K, middle of the temperature slider (300–600 K)
  const KC_REF = 200; // area units; ≈ 50 % conversion for 100 A + 100 B in the default box

  const R = 8.314462618;

  // Each version is specified by its enthalpy change ΔH at TRef, so the exothermic and
  // endothermic versions mirror each other. In 2D, ΔH = ΔE0 + 2Δn·RT (thermo.js), so
  // with Δn = −1:  ΔE0 = ΔH(TRef) + 2·R·TRef.
  function toy(kind, enthalpyAtRef, activationEnergy) {
    const energyChange = enthalpyAtRef + 2 * R * T_REF;
    return {
      id: kind,
      name: "A + B ⇌ C",
      equation: "A + B ⇌ C",
      forwardIs: enthalpyAtRef < 0 ? "exothermic" : "endothermic",
      species,
      enthalpyAtRef, // ΔH at TRef, J mol⁻¹
      energyChange, // ΔE0, J mol⁻¹ (energy change at 0 K: bond energy difference)
      kcRef: KC_REF,
      tRef: T_REF,
      activationEnergy, // forward Ea, J mol⁻¹ (used by the collision kinetics, M3)
    };
  }

  const Reactions = {
    // Forward reaction releases heat (ΔH = −20 kJ mol⁻¹ at TRef):
    // heating shifts equilibrium LEFT (less C).
    exothermic: toy("exothermic", -20e3, 10e3),
    // Forward reaction absorbs heat (ΔH = +20 kJ mol⁻¹ at TRef, ΔE0 ≈ +27.5 kJ mol⁻¹):
    // heating shifts equilibrium RIGHT (more C). Forward Ea must exceed ΔE0.
    endothermic: toy("endothermic", +20e3, 35e3),
  };

  root.Reactions = Reactions;
  if (typeof module !== "undefined") module.exports = Reactions;
})(globalThis);

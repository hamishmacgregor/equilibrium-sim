# Equilibrium Simulator: Project Plan

## 1. Goal

A browser app that shows a reversible gas reaction as moving, colliding, reacting dots,
and lets a GCSE student change **temperature**, **box size** and the **amount of each
substance** to see Le Chatelier's principle happen. The equilibrium the simulation settles
to must agree **quantitatively** with theory for the system being simulated.

## 2. The reaction: an idealised A + B ⇌ C

All three species are ideal gases, shown as single dots. Using a toy reaction rather than a
real one means the simulation and its theory describe the *same* world, a 2D ideal gas.
That lets the forward reaction come from real collisions and still give exactly the right
equilibrium.

- **Δn = −1** (two particles become one), so squeezing the box shifts equilibrium right.
- **Exothermic / endothermic toggle**: ΔH = −20 or +20 kJ mol⁻¹ at 450 K. Students see
  the temperature effect reverse direction.
- Masses A = 1, B = 3, C = 4 (C = A + B, so mass and momentum are conserved on reacting).
  Different masses give visibly different speeds.
- Both versions give the same equilibrium at 450 K (≈ 50 % conversion in the default box),
  then diverge in opposite directions with temperature.

Equilibrium % of A converted to C (start 100 A + 100 B; box area in sim units, default 10 000):

| | T / K | area 2 500 | area 10 000 | area 40 000 |
|---|------:|-----:|-----:|-----:|
| Exothermic  | 300 | 88 % | 78 % | 61 % |
|             | 450 | 70 % | 50 % | 27 % |
|             | 600 | 54 % | 31 % | 12 % |
| Endothermic | 300 | 20 % | 7 %  | 2 %  |
|             | 450 | 70 % | 50 % | 27 % |
|             | 600 | 85 % | 72 % | 53 % |

Every slider produces a large, visible shift.

## 3. Physics model

### 3.1 Thermodynamics (exact for 2D point particles): `thermo.js` ✅
Each species is a structureless point particle in 2D, so its translational partition
function per unit area is ∝ T. Statistical mechanics then gives

  Kc(T) = KcRef · (T/TRef)^Δn · exp[−(ΔE0/R)(1/T − 1/TRef)]

where ΔE0 is the energy change at 0 K (the bond-energy difference). Each 2D particle
carries kT of kinetic energy, so ΔU = ΔE0 + Δn·RT and ΔH = ΔE0 + 2Δn·RT. Concentrations
are particles per unit area, and Kc has units of area.

The **theory line** solves Qc(ξ) = Kc(T) for the current particle totals, box area and
temperature, by bisection on the reaction extent ξ. It is checked against the closed-form
quadratic in the tests.

### 3.2 Particle motion: `particles.js`
- Ballistic motion, elastic collisions with walls and between particles. A uniform grid
  keeps collision detection fast enough for ~200–600 particles.
- Contacts are found by solving for the exact time of contact within each substep, so
  fast particles cannot pass through each other.
- **Fairly dilute**: collision radii are 0.5–0.9 units. The default amounts cover 2.3 % of
  the default box and ~10 % of the smallest. Dots are drawn ~2× their collision radius.
- **Thermostat: thermal walls.** A particle hitting a wall leaves with a fresh velocity drawn
  from the wall temperature. This gives an exact 2D Maxwell–Boltzmann distribution, and the
  wall colour shows the temperature.
- **Measured (M2):** the A–B collision rate matches 2D theory × the dense-gas contact factor
  g(σ) = (1 − 7η/16)/(1 − η)² (Henderson), where η is the area fraction. The agreement is
  within 0.3 % from η = 0.15 % up to 9.3 % (the excess at 9.3 % is +16.4 %). `kinetics.js`
  uses the mixture version of this factor (Jenkins–Mancini) in k_f, and hence in k_r.

### 3.3 Reactions: `kinetics.js`
**Forward (A + B → C) happens on real collisions.** An A–B collision reacts if its
kinetic energy along the line of centres exceeds Ea. In 2D the rate constant is exact
and analytic:

  k_f(T) = 2d · √(πkT / 2μ) · exp(−Ea/RT)

where d = r_A + r_B and μ is the reduced mass. 2d·√(πkT/2μ) is the 2D collision rate,
and exp(−Ea/RT) is exactly the fraction of collisions with enough energy along the line
of centres (the same result as in 3D).

**Reverse (C → A + B) is spontaneous decay** at rate k_r(T) = k_f(T) / Kc(T) per C
particle. This is like real unimolecular decay, and it guarantees detailed balance. When
a C splits, A and B leave from its position with velocities chosen as the time-reverse of
a reacting collision.

**Activation energy and the surroundings (decided M3).** Ea = 5 kJ mol⁻¹ for both versions:
about 26 % of A–B collisions react at 450 K, and equilibrium is reached in a few seconds.
The energy an endothermic reaction takes in is supplied by the surroundings (the
thermostatted walls), so Ea doesn't have to exceed ΔH. With a realistic Ea > ΔE0, only
~1 in 10⁴ collisions would react. This is a deliberate simplification; it changes how
*fast* equilibrium is reached, never where it lies.

**Energy-tail depletion (measured M3).** Away from equilibrium the forward rate runs ~35 %
below k_f. Reactions use up the fastest A–B pairs quicker than collisions replace them,
which is a real effect in gas kinetics. At equilibrium, splits return energetic pairs and
the measured forward rate matches k_f (and equals the reverse rate) within statistics.
Only the approach to equilibrium is slower; the position is unaffected.

**Energy and momentum bookkeeping**:
- **Forming C:** C takes the pair's total momentum (centre-of-mass velocity). The relative
  kinetic energy plus the released bond energy goes to the heat bath (thermostat).
- **Splitting C:** the energy comes from the bath.
- **Reaction flashes:** each reaction shows an expanding ring. It is red where heat is
  given out (the exothermic direction) and blue where heat is taken in.

Time scale: Ea and the collision radii set how *fast* equilibrium is reached. That speed
is tuned for viewing (a few seconds). The *position* of equilibrium doesn't depend on it.

### 3.4 Simulation units
- Lengths are in sim units; the default box is 100 × 100. Masses are in sim units.
  Temperatures are real kelvin.
- Energies are in J mol⁻¹, divided by R to use with T.
- `Particles.BOLTZMANN = 2` (sim energy per kelvin) converts temperature into speed. A
  (mass 1) at 450 K has an rms speed of ≈ 42 units/s, crossing the default box in about 2 s.

### 3.5 Finite-size effects
With ~100–300 particles, counts fluctuate around the theory line by roughly √N. That is a
feature: it shows that equilibrium is **dynamic**. The theory line is the mean-field
(continuous) equilibrium. Time-averaged simulation counts should match it to within
statistical error, plus a small finite-N correction for small boxes.

## 4. Features (v1, GCSE: no maths in the default view)

1. **Reaction box.** Canvas showing coloured dots for A, B and C, with a legend. Reacting
   collisions flash.
2. **Controls.**
   - Temperature slider (300–600 K, shown in °C as well).
   - Box size slider: the box visibly shrinks and grows. Area ranges from 2 500 to 40 000.
   - Add / remove buttons for A, B and C (±10 particles).
   - Exothermic / endothermic switch.
   - Pause / reset / speed.
3. **Graphs (M4).**
   - **Line graph** of the number of A, B and C over the last 30 s. "Now" is at the right
     edge, and each line is labelled at its end. Dashed lines show the predicted equilibrium
     amounts, stepping when conditions change. Labelled markers for user changes
     ("heated to 277 °C", "smaller box", "+10 A") exist but are switched off for now
     (`SHOW_CHANGE_MARKERS` in main.js). Hovering shows the values
     at that moment. A "Show as numbers" table is the accessible twin.
   - **Position-of-equilibrium bar:** a single bar split into reactants (A, then B) and
     products (C). Each segment is as wide as its share of all particles, with labels
     "reactants (A + B) 73%" and "products (C) 27%". A dashed tick marks where the
     reactant/product boundary will be at equilibrium (predicted).
   - **Forward/reverse rate bar:** one track on a linear scale, with "forward" marked above
     and "reverse" below; numbers appear only on the scale. The markers meet at equilibrium.
     The scale is dynamic but moves in small steps (5s up to 50, then 10s, 25s, 50s). It is
     set by the largest rate visible in the last 30 s, shrinks only when clearly too big,
     and glides to each new size. Rates are smoothed in two stages (~3 s average, then
     ~1.5 s easing), so the markers glide rather than jump.
     A dashed tick marks the **expected rate at equilibrium**: k_f·N_A·N_B/area at the
     predicted equilibrium counts, which equals k_r·N_C there. It is shown on the bar only,
     not on the rate graph, and is included when sizing the scale.
   - **Rate graph:** a short moving graph of the forward (dark) and reverse (grey) rates on
     the same scale. It shares the particle graph's time axis and left/right padding, so
     the two line up.
   - No status text: the rate markers and the position bar carry the message (removed
     at the user's request).
   - The exothermic/endothermic choice shows ΔH (kJ/mol) at the current temperature.
   - Add 10 / Remove 10 buttons grey out at the limits: ≤ 300 of each species and ≤ 12 % of
     the area covered. The container can't be squeezed past the area limit.
4. **"What's real, what's simplified" note** in plain language: the equilibrium follows
   real physical laws for this pretend gas; time is sped up; the world is flat (2D).

### Advanced mode (hidden in v1, toggle later)
- Kc, Qc, a Q-vs-K gauge (log scale), ΔH and Ea values.
- Rate constants, and measured vs predicted collision rates.

All of these are computed internally from the start, so the toggle only exposes them.

### Later
- Insulated-box mode: no thermostat, so an exothermic reaction visibly heats the box.
- Catalyst slider: lowers Ea in both directions, so equilibrium is reached faster but the
  position doesn't move.
- A ⇌ B (Δn = 0) preset: changing the box size has no effect, a good contrast.
- Teacher notes / worksheet in `docs/`.

### Layout
Everything fits on one laptop screen (designed for ~1440 × 800 px, e.g. a MacBook Air)
with no scrolling. The container is on the left, sized to the screen height. On the right,
one panel holds the controls column and the three graphs stacked beside it. Narrow screens
stack everything.

## 5. Technology and repository structure

- **App:** plain HTML + CSS + JavaScript, using classic `<script>` files (no ES modules, no
  framework, no build step). It works from `file://` (double-click), from a zip file and from
  GitHub Pages. Charts are hand-drawn on canvas, so there are no dependencies and it works
  offline.
- **JS tests:** `node --test` (Node's built-in runner; no npm packages). Node is dev-only.
- **Python (uv), dev-only:** `tools/validate.py` runs an independent NumPy check of the
  2D collision rate and equilibrium, and makes validation plots. pytest runs the Python tests.

```
equilibrium_sim/
├── CLAUDE.md
├── README.md
├── LICENSE              MIT
├── .gitignore
├── .python-version      3.12 (uv-managed)
├── pyproject.toml       dev deps: numpy, pytest, matplotlib
├── uv.lock
├── web/                 ← the whole app; GitHub Pages serves this
│   ├── index.html
│   ├── css/style.css
│   └── js/{reactions,thermo,kinetics,particles,charts,ui,main}.js
├── tests/
│   ├── js/              thermo.test.js, kinetics.test.js, equilibrium.test.js
│   └── py/
├── tools/               validate.py
└── docs/                PLAN.md, physics.md, teacher-notes.md
```

## 6. Distribution

1. **Primary: GitHub Pages** at `hamishmacgregor.github.io/equilibrium-sim`. It runs in
   any browser, with nothing to install.
2. **Offline:** a zip of `web/` (attached to a GitHub Release); double-click `index.html`.
3. For now: `open web/index.html`.

## 7. Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | Scaffold: git, uv, README, licence, GitHub repo | ✅ |
| M1 | Thermo core: `reactions.js`, `thermo.js` + tests | ✅ Kc(T) matches 2D stat-mech and van 't Hoff checks; solver matches the closed form; Le Chatelier directions correct for both presets |
| M2 | Particle box: motion, collisions, thermostat, box-size slider | ✅ Tests pass: energy and momentum conservation, no tunnelling, thermostat, 2D Maxwell–Boltzmann speeds, collision rate matches theory |
| M3 | Reactions: collision-triggered forward, spontaneous reverse, add/remove buttons, exo/endo switch | ✅ Totals and momentum conserved; at equilibrium forward rate = k_f = reverse rate; time-averaged ⟨C⟩ matches exact finite-N theory to ~1 % (both presets, T 300–600 K, smallest to largest box) |
| M4 | Graphs, equilibrium bar, rate bar, theory line, limits | ✅ All displays live; markers at each user change; checked by screenshot |
| M5 | Validation | Headless runs over a (T, area, preset, start) grid: time-averaged counts within statistical error of theory (JS, and independently in Python) |
| M6 | Polish and ship | Plain-language note, accessibility and colour-blind pass, README screenshots, Pages live |

## 8. Open questions

1. **Small residual bias (found M3).** Across six fresh validation runs, the simulated ⟨C⟩
   was above the exact theory in every case, by ~0.5 particles (~1 %; combined ≈ 4σ).
   That is 10× smaller than the visible fluctuations, but it should be explained in M5.
   Candidates: a freshly split A–B pair recombining (correlation not in mass-action
   theory), the mixture contact factor, and wall clamping of products.

## 9. Decisions

- Audience: **GCSE**. No maths in the default UI; an advanced toggle comes later.
- Reaction: **toy A + B ⇌ C** in 2D, collision-driven forward and spontaneous reverse.
  Haber was dropped: a real 3D substance can't be reproduced faithfully by 2D collisions.
- Licence: **MIT**. Repo: **public** (`hamishmacgregor/equilibrium-sim`).
- Node (dev-only) for JS tests; uv manages Python 3.12 + dev deps.
- Particle sizes (M3): collision radii 2× the M2 values and dots drawn smaller, so dots are
  drawn ~2× their collision size. Slight visual overlap is fine.
- Endothermic energy comes from the surroundings, so Ea is low for both versions (M3).

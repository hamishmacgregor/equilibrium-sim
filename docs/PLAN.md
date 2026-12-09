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
- **Kept dilute**: collision radii are currently small (0.25–0.45 units, ≤ 2.6 % of the area
  in the smallest box). Dots are *drawn* larger than their collision radius.
- **Thermostat: thermal walls.** A particle hitting a wall leaves with a fresh velocity drawn
  from the wall temperature. This gives an exact 2D Maxwell–Boltzmann distribution, and the
  wall colour shows the temperature.
- **Measured (M2):** the A–B collision rate matches 2D theory × the dense-gas contact factor
  g(σ) = (1 − 7η/16)/(1 − η)² (Henderson), where η is the area fraction. The agreement is
  within 0.3 % from η = 0.15 % up to 9.3 % (the excess at 9.3 % is +16.4 %). So bigger,
  more visible collision radii are possible if k_r includes the same g(σ) factor
  (open question 1).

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

**Energy and momentum bookkeeping**:
- **Forming C:** C takes the pair's total momentum (centre-of-mass velocity). The relative
  kinetic energy plus the released bond energy goes to the heat bath (thermostat).
- **Splitting C:** the energy comes from the bath.
- **Exothermic flash:** a forming C could briefly flash warm, and an endothermic one cool.
  This is a visual cue only.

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
3. **Graphs.**
   - **Line graph** of the number of A, B and C over time. A vertical marker shows each
     time the user changed something, and a dashed line shows where equilibrium will end up.
   - **Position-of-equilibrium bar:** a stacked bar of the current mix, with markers at
     the predicted equilibrium mix.
   - **"Which way is it shifting?" indicator:** "more C forming", "more A and B forming" or
     "at equilibrium".
   - Readouts: % converted to C, temperature, relative pressure, and forward and reverse
     reaction counts, so students see the two rates become equal at equilibrium.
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
| M3 | Reactions: collision-triggered forward, spontaneous reverse, add/remove buttons, exo/endo switch | Particle totals conserved exactly; measured A–B reaction rate matches k_f(T) |
| M4 | Graphs, equilibrium bar, shift indicator, theory line | All displays live; markers at each user change |
| M5 | Validation | Headless runs over a (T, area, preset, start) grid: time-averaged counts within statistical error of theory (JS, and independently in Python) |
| M6 | Polish and ship | Plain-language note, accessibility and colour-blind pass, README screenshots, Pages live |

## 8. Open questions (raised in M2)

1. **Visual overlap vs ideal gas.** Dots are drawn ~5× their collision size, so they often
   overlap without bouncing. Option: enlarge the collision radii toward the drawn size and
   include Henderson's g(σ) in k_r, which keeps the equilibrium exact (validated above).
2. **Slow endothermic forward reaction.** Requiring Ea > ΔE0 (≈ 27.5 kJ mol⁻¹) means only
   ~1 in 10⁴ A–B collisions reacts at 450 K, so equilibrium would take minutes. Options:
   - (a) energy for the endothermic step comes from the surroundings (walls), so Ea can be
     low. This matches the GCSE wording "takes in energy from the surroundings", but
     departs from the "Ea > ΔH" energy-profile picture;
   - (b) keep a realistic Ea and accept slowness;
   - (c) use a smaller ΔH for the endothermic preset (weaker temperature effect).

## 9. Decisions

- Audience: **GCSE**. No maths in the default UI; an advanced toggle comes later.
- Reaction: **toy A + B ⇌ C** in 2D, collision-driven forward and spontaneous reverse.
  Haber was dropped: a real 3D substance can't be reproduced faithfully by 2D collisions.
- Licence: **MIT**. Repo: **public** (`hamishmacgregor/equilibrium-sim`).
- Node (dev-only) for JS tests; uv manages Python 3.12 + dev deps.

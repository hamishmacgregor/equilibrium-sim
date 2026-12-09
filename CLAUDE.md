# CLAUDE.md

Guidance for Claude Code (and humans) working in this repository.

## What this is

An educational web app: a 2D particle simulation of an idealised reversible gas reaction,
**A + B ⇌ C**, showing how temperature, box size and the amounts of each species shift the
position of equilibrium. An exothermic/endothermic switch flips the temperature effect.

The reaction is deliberately a toy. The simulation and its theory both describe the same
2D ideal gas, so collision-driven reactions give a quantitatively exact equilibrium. Don't
reintroduce real substances (e.g. Haber): a 2D simulation can't reproduce their 3D thermodynamics.

The audience is **GCSE** students and their teachers. The default UI uses plain language and
shows no equations, K, Q or logarithms: just numbers of particles, the position of
equilibrium, forward/reverse rates, ΔH in kJ/mol, and "which way it's shifting". The maths is still computed internally and will be
revealed later by an "advanced" toggle, so keep it in the code but out of the default view.

**Students and teachers must be able to run it with zero setup**
(open a link, or double-click `index.html`). Nothing a student needs may depend on
Python, Node, a build step or a server.

Full plan and milestones: [docs/PLAN.md](docs/PLAN.md).

## Non-negotiable design rules

1. **Quantitatively faithful.** The equilibrium the simulation settles to must match
   Kc(T) from `thermo.js` (exact 2D point-particle statistical mechanics), to within the
   statistical fluctuation expected for the particle count. Any change that touches
   thermodynamics or kinetics must keep the validation tests passing.
2. **Detailed balance.** The forward reaction happens on real A–B collisions with energy
   along the line of centres > Ea, whose analytic rate is
   `k_f = g_AB·2d·√(πkT/2μ)·exp(−Ea/RT)` (g_AB = dense-gas contact factor). Reverse is
   spontaneous decay of C at `k_r = k_f / Kc(T)`, as the exact time-reverse of a reacting
   collision. Never tune one without the other.
3. **Fairly dilute and thermostatted.** Area fraction ≲ 10 %, where the contact factor in
   `kinetics.js` is validated. Thermal walls keep a 2D Maxwell–Boltzmann distribution.
   Dots are drawn ~2× their collision radius; a little visual overlap is accepted.
   Energy released or needed by reactions is exchanged with the surroundings (walls), so
   Ea need not exceed ΔH (deliberate, documented simplification).
4. **Conserve what's conserved.** Mass (m_C = m_A + m_B) and momentum on every reaction.
   Reaction energy is exchanged with the heat bath.
5. **Be honest about what is and isn't real.** The equilibrium *position* is exact for this
   pretend 2D gas; the *time scale* is chosen for viewing. The UI and docs must say so.
6. **Simplicity over cleverness.** Plain HTML/CSS/JavaScript, no frameworks, no npm
   runtime dependencies, no build step for the app. Charts are drawn on canvas by hand.
7. **Physics core is separate from rendering.** `thermo.js`, `kinetics.js` and
   `particles.js` must not touch the DOM, so they can be tested headless.

## Repository layout

```
web/                 The app. Deployable as-is (GitHub Pages serves this folder).
  index.html
  css/style.css
  js/
    reactions.js     A + B ⇌ C definitions (exo/endo presets): masses, radii, colours, ΔH, Ea
    thermo.js        2D Kc(T), ΔU/ΔH, equilibrium solver (theory line)
    kinetics.js      Collision-triggered forward, spontaneous reverse (detailed balance)
    particles.js     Particle motion, wall/particle collisions, thermostat, spatial grid
    charts.js        Canvas line graph, position-of-equilibrium bar, forward/reverse rate bar
    ui.js            Sliders, buttons, readouts
    main.js          Wiring + animation loop
tests/js/            Headless JS tests (node --test). Dev-only.
tools/               Python dev tooling (independent validation, plots)
tests/py/            Python tests (pytest)
docs/                Plan, physics notes, teacher notes
```

## Limits

The container may hold at most 300 of each species, with at most 12 % of its area
covered (`MAX_PER_SPECIES`, `MAX_AREA_FRACTION` in main.js). Add buttons grey out at a
limit, and the container can't be squeezed past it. Keep these limits if the contact
factor or the particle sizes change.

## JavaScript conventions

- **Classic scripts, not ES modules.** ES modules don't load from `file://`, which would
  break double-click-to-open. Each file is an IIFE that attaches one namespace to
  `globalThis` and also sets `module.exports` when present, so Node tests can `require` it:
  ```js
  (function (root) {
    const Thermo = { /* ... */ };
    root.Thermo = Thermo;
    if (typeof module !== "undefined") module.exports = Thermo;
  })(globalThis);
  ```
- Script load order in `index.html` matters (`reactions` → `thermo` → `kinetics` →
  `particles` → `charts` → `ui` → `main`).
- Units: lengths and masses in sim units (default box 100 × 100), amounts as particle
  counts, temperature in K, energies in J mol⁻¹ (use with R). See docs/PLAN.md §3.4.
- Keep the code readable by a chemistry-literate non-programmer: name physical
  quantities explicitly (`kForward`, `boxArea`), comment the physics, not the syntax.

## Python tooling (uv)

Python is **dev-only**: it runs an independent validation of the collision rates and
equilibrium. It is never needed to use the app.

- Managed with **uv**: `pyproject.toml`, `uv.lock`, `.python-version`, local `.venv/`.
- Always use project commands: `uv add`, `uv sync`, `uv run ...`.
- **Never use `uv pip install` here.** The user's conda `base` env auto-activates, and
  `uv pip` targets an active conda env. Never touch any conda environment
  (`base`, `phd_legacy`, etc.).

## Commands

```bash
uv sync                                  # create/update .venv from uv.lock
uv run python -m http.server -d web 8000 # serve the app at http://localhost:8000
open web/index.html                      # or simply double-click it
uv run pytest                            # Python tests (validation)
node --test tests/js                     # JS physics tests (dev-only; needs Node)
```

## Git / GitHub

- Remote: `github.com/hamishmacgregor/equilibrium-sim`. Deployed via GitHub Pages from `web/`.
- Commit or push only when asked. Small, descriptive commits.
- Never commit `.venv/`, `__pycache__/`, `.DS_Store`.

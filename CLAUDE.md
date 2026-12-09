# CLAUDE.md

Guidance for Claude Code (and humans) working in this repository.

## What this is

An educational web app: a 2D particle simulation of a reversible gas-phase reaction
(starting with the Haber process, N2 + 3H2 ⇌ 2NH3) showing how temperature, volume
(box size) and the amounts of each species shift the position of equilibrium.

The audience is **GCSE** students and their teachers. The default UI uses plain language and
shows no equations, K, Q, Kc/Kp or logarithms: just amounts, "% ammonia", pressure and
"shifting left/right". The maths is still computed internally and will be revealed later by
an "advanced" toggle, so keep it in the code but out of the default view.

**Students and teachers must be able to run it with zero setup**
(open a link, or double-click `index.html`). Nothing a student needs may depend on
Python, Node, a build step or a server.

Full plan and milestones: [docs/PLAN.md](docs/PLAN.md).

## Non-negotiable design rules

1. **Quantitatively faithful thermodynamics.** The equilibrium the simulation settles to
   must match the real equilibrium constant K(T) for the ideal-gas reaction, to within
   the statistical fluctuation expected for the particle count. Any change that touches
   thermodynamics or kinetics must keep the validation tests passing.
2. **Detailed balance.** Forward and reverse rate constants are always linked by
   `k_f / k_r = Kc(T)`. Never tune one without the other.
3. **Be honest about what is and isn't real.** Equilibrium *position* is real; the
   *time scale* (how fast equilibrium is reached) is scaled for display. The UI and docs
   must say so.
4. **Simplicity over cleverness.** Plain HTML/CSS/JavaScript, no frameworks, no npm
   runtime dependencies, no build step for the app. Charts are drawn on canvas by hand.
5. **Physics core is separate from rendering.** `thermo.js`, `kinetics.js` and
   `particles.js` must not touch the DOM, so they can be tested headless.

## Repository layout

```
web/                 The app. Deployable as-is (GitHub Pages serves this folder).
  index.html
  css/style.css
  js/
    reactions.js     Reaction definitions: species, masses, colours, stoichiometry, thermo data
    thermo.js        K(T), Kp↔Kc conversion, analytic equilibrium solver (theory line)
    kinetics.js      Stochastic reaction events obeying detailed balance
    particles.js     Particle motion, wall/particle collisions, thermostat, spatial grid
    charts.js        Canvas time-series + equilibrium indicator
    ui.js            Sliders, buttons, readouts
    main.js          Wiring + animation loop
tests/js/            Headless JS tests (node --test). Dev-only.
tools/               Python dev tooling (thermo reference data, validation, dev server)
tests/py/            Python tests (pytest)
docs/                Plan, physics notes, teacher notes
```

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
- SI units internally (K, Pa, m³, mol, J). Convert to bar / L / °C only for display.
- Keep the code readable by a chemistry-literate non-programmer: name physical
  quantities explicitly (`kForward`, `volumeLitres`), comment the physics, not the syntax.

## Python tooling (uv)

Python is **dev-only**: it generates and checks reference thermodynamic data and runs
validation. It is never needed to use the app.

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
uv run pytest                            # Python tests (thermo reference, validation)
node --test tests/js                     # JS physics tests (dev-only; needs Node)
```

## Git / GitHub

- Remote: `github.com/hamishmacgregor/equilibrium-sim`. Deployed via GitHub Pages from `web/`.
- Commit or push only when asked. Small, descriptive commits.
- Never commit `.venv/`, `__pycache__/`, `.DS_Store`.

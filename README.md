# Equilibrium Simulator

An interactive particle simulation for learning about **reversible reactions and dynamic
equilibrium** (GCSE level). Watch particles of three gases move, collide and react:

A + B ⇌ C

Change the **temperature**, the **size of the container** and the **amount of each gas**,
and switch the forward reaction between **exothermic** and **endothermic**. Then see how
the position of equilibrium shifts, just as Le Chatelier's principle predicts.

> 🚧 Under construction. See [docs/PLAN.md](docs/PLAN.md).

## Using it

No installation needed:

- **Online:** *(link coming once GitHub Pages is enabled)*
- **Offline:** download this repository as a zip, unzip it, and double-click `web/index.html`.

## How accurate is it?

A, B and C are pretend gases living in a flat (2D) world. Within that world the simulation
is exact: reactions happen when particles really collide with enough energy, and the
equilibrium they settle to agrees with the laws of thermodynamics, which the tests check.
The *speed* at which equilibrium is reached is chosen so you can watch it happen.

## For developers

The app is plain HTML/CSS/JavaScript in `web/`. There is no build step. Python tooling
(independent validation) is managed with [uv](https://docs.astral.sh/uv/):

```bash
uv sync                                   # set up the dev environment
uv run python -m http.server -d web 8000  # serve at http://localhost:8000
uv run pytest                             # Python tests
node --test tests/js                      # JavaScript tests
```

See [CLAUDE.md](CLAUDE.md) for conventions.

## Licence

MIT. See [LICENSE](LICENSE).

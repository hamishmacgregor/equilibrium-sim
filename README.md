# Equilibrium Simulator

An interactive particle simulation for learning about **reversible reactions and dynamic
equilibrium** (GCSE level). Watch molecules of nitrogen, hydrogen and ammonia move,
collide and react in the Haber process:

N₂ + 3H₂ ⇌ 2NH₃

Change the **temperature**, the **size of the container** and the **amount of each gas**,
and see how the position of equilibrium shifts, just as Le Chatelier's principle predicts.

> 🚧 Under construction. See [docs/PLAN.md](docs/PLAN.md).

## Using it

No installation needed:

- **Online:** *(link coming once GitHub Pages is enabled)*
- **Offline:** download this repository as a zip, unzip it, and double-click `web/index.html`.

## How accurate is it?

The equilibrium the simulation settles to uses real thermodynamic data for the Haber
process, so the proportions of each gas are realistic for the chosen temperature and
pressure. The *speed* at which equilibrium is reached is sped up so you can watch it happen.

## For developers

The app is plain HTML/CSS/JavaScript in `web/`. There is no build step. Python tooling
(reference data and validation) is managed with [uv](https://docs.astral.sh/uv/):

```bash
uv sync                                   # set up the dev environment
uv run python -m http.server -d web 8000  # serve at http://localhost:8000
uv run pytest                             # Python tests
node --test tests/js                      # JavaScript tests
```

See [CLAUDE.md](CLAUDE.md) for conventions.

## Licence

MIT. See [LICENSE](LICENSE).

// Wiring and animation loop: creates the simulation, connects the controls, and draws
// the container every frame.
(function () {
  "use strict";

  const DEFAULTS = {
    reaction: Reactions.exothermic,
    temperatureK: 450,
    boxSide: 100, // sim units (area 10 000)
    startCounts: [100, 100, 0], // A, B, C
  };
  const MAX_BOX_SIDE = 200; // the largest box fills the canvas
  const REFERENCE_CANVAS_PX = 600; // drawRadius values are for a canvas this wide
  const MAX_FRAME_DT = 1 / 30; // don't jump ahead after a pause in the browser (e.g. hidden tab)
  const FLASH_DURATION = 0.4; // sim seconds a reaction flash stays visible
  const WARM = [217, 83, 79]; // heat given out
  const COOL = [74, 144, 217]; // heat taken in

  let reaction = DEFAULTS.reaction;
  const species = reaction.species; // same species in both versions
  let sim;
  let kin;
  let paused = false;
  let speed = 1;

  function newSimulation() {
    sim = Particles.create({
      species,
      side: DEFAULTS.boxSide,
      temperature: DEFAULTS.temperatureK,
      seed: (Math.random() * 2 ** 32) >>> 0,
    });
    DEFAULTS.startCounts.forEach((n, k) => Particles.add(sim, k, n));
    reaction = DEFAULTS.reaction;
    kin = Kinetics.attach(sim, reaction);
  }

  // ---------- drawing ----------

  const canvas = document.getElementById("box");
  const ctx = canvas.getContext("2d");

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const cssSize = canvas.clientWidth;
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Wall colour shows the temperature: cool blue at 300 K → warm red at 600 K.
  function wallColour(T) {
    const f = Math.min(1, Math.max(0, (T - 300) / 300));
    const cool = [74, 144, 217];
    const warm = [217, 83, 79];
    const c = cool.map((v, i) => Math.round(v + f * (warm[i] - v)));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }

  // A reaction gives out heat if it is the exothermic direction:
  // forward for the exothermic version, reverse for the endothermic one.
  function givesOutHeat(eventType) {
    return (eventType === "forward") === (reaction.forwardIs === "exothermic");
  }

  function draw() {
    const size = canvas.clientWidth;
    const margin = 8;
    const pxPerUnit = (size - 2 * margin) / MAX_BOX_SIDE;
    const boxPx = sim.side * pxPerUnit;
    const x0 = (size - boxPx) / 2; // box centred in the canvas
    const y0 = (size - boxPx) / 2;
    const dotScale = size / REFERENCE_CANVAS_PX;

    ctx.clearRect(0, 0, size, size);

    // Container
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x0, y0, boxPx, boxPx);
    ctx.lineWidth = 4;
    ctx.strokeStyle = wallColour(sim.temperature);
    ctx.strokeRect(x0 - 2, y0 - 2, boxPx + 4, boxPx + 4);

    // Particles, drawn one species at a time (fewer colour changes)
    for (let k = 0; k < species.length; k++) {
      ctx.fillStyle = species[k].colour;
      const r = species[k].drawRadius * dotScale;
      ctx.beginPath();
      for (let i = 0; i < sim.n; i++) {
        if (sim.kind[i] !== k) continue;
        const px = x0 + sim.x[i] * pxPerUnit;
        const py = y0 + (sim.side - sim.y[i]) * pxPerUnit; // y up
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, 2 * Math.PI);
      }
      ctx.fill();
    }

    // Reaction flashes: an expanding, fading ring where each reaction happened.
    ctx.lineWidth = 2;
    for (let e = kin.events.length - 1; e >= 0; e--) {
      const ev = kin.events[e];
      const age = sim.time - ev.time;
      if (age > FLASH_DURATION) break; // events are in time order
      if (age < 0) continue; // (from before a reset)
      const f = age / FLASH_DURATION;
      const [r, g, b] = givesOutHeat(ev.type) ? WARM : COOL;
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${1 - f})`;
      ctx.beginPath();
      ctx.arc(x0 + ev.x * pxPerUnit, y0 + (sim.side - ev.y) * pxPerUnit, (4 + 10 * f) * dotScale, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }

  // ---------- controls ----------

  newSimulation();
  const ui = Ui.init(species, {
    onTemperature: (T) => Particles.setTemperature(sim, T),
    onBoxSide: (side) => Particles.setSide(sim, side),
    onAdd: (k, n) => Particles.add(sim, k, n),
    onRemove: (k, n) => Particles.remove(sim, k, n),
    onEnergy: (id) => {
      reaction = Reactions[id];
      Kinetics.setReaction(kin, reaction);
    },
    onPauseToggle: () => (paused = !paused),
    onReset: () => {
      newSimulation();
      paused = false;
      speed = 1;
      ui.setControls(DEFAULTS);
    },
    onSpeed: (x) => (speed = x),
  });

  // ---------- animation loop ----------

  let lastTime = null;
  function frame(now) {
    const dt = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, MAX_FRAME_DT);
    lastTime = now;
    if (!paused && dt > 0) Particles.step(sim, dt * speed);
    draw();
    ui.update(Particles.counts(sim));
    requestAnimationFrame(frame);
  }

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
  draw(); // show the starting state straight away, before the first animation frame
  ui.update(Particles.counts(sim));
  requestAnimationFrame(frame);
})();

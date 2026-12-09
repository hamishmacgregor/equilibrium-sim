// Wiring and animation loop: creates the simulation, connects the controls, and draws
// the container and graphs every frame.
(function () {
  "use strict";

  const DEFAULTS = {
    reaction: Reactions.exothermic,
    temperatureK: 450,
    boxSide: 100, // sim units (area 10 000)
    startCounts: [100, 100, 0], // A, B, C
  };
  // Limits on how full the container may get. Above ~12 % of the area covered, the
  // dense-gas correction in kinetics.js is no longer validated.
  const MAX_AREA_FRACTION = 0.12;
  const MAX_PER_SPECIES = 300; // also keeps the simulation fast
  const ADD_STEP = 10;

  const MAX_BOX_SIDE = 200; // the largest box fills the canvas
  const REFERENCE_CANVAS_PX = 600; // drawRadius values are for a canvas this wide
  const MAX_FRAME_DT = 1 / 30; // don't jump ahead after a pause in the browser (e.g. hidden tab)
  const FLASH_DURATION = 0.4; // sim seconds a reaction flash stays visible
  // Reaction rates are smoothed in two stages: an average over ~3 s of reactions, then a
  // further ~1.5 s easing so the markers glide instead of stepping at every reaction.
  const RATE_AVERAGING = 3; // sim seconds
  const RATE_EASING = 1.5; // sim seconds
  const SCALE_EASING = 0.8; // sim seconds: the rate scale glides to each new size
  const SHOW_CHANGE_MARKERS = false; // label user changes on the particle graph (off for now)
  const WARM = [217, 83, 79]; // heat given out
  const COOL = [74, 144, 217]; // heat taken in

  let reaction = DEFAULTS.reaction;
  const species = reaction.species; // same species in both versions
  let sim;
  let kin;
  let history;
  let rates; // { forward, reverse } shown; { avgForward, avgReverse } first stage; last counts
  let paused = false;
  let speed = 1;
  let hoverX = null;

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
    history = Charts.createHistory({ windowSeconds: 30, sampleEvery: 0.1 });
    rates = { forward: 0, reverse: 0, avgForward: 0, avgReverse: 0, lastForward: 0, lastReverse: 0, scale: 10, targetScale: 10, expected: null };
  }

  // ---------- limits ----------

  function diskArea(k) {
    return Math.PI * species[k].radius ** 2;
  }
  function occupiedArea() {
    return Particles.areaFraction(sim) * sim.side * sim.side;
  }
  function canAdd(k, counts) {
    return counts[k] + ADD_STEP <= MAX_PER_SPECIES && occupiedArea() + ADD_STEP * diskArea(k) <= MAX_AREA_FRACTION * sim.side ** 2;
  }
  function smallestAllowedSide() {
    return Math.ceil(Math.sqrt(occupiedArea() / MAX_AREA_FRACTION));
  }

  // ---------- theory and derived quantities ----------

  function predictedCounts(counts) {
    return Thermo.equilibriumCounts(reaction, counts, sim.side * sim.side, sim.temperature).counts;
  }

  // Smoothed rate estimates (reactions per sim second).
  function updateRates(dt) {
    // Stage 1: exponentially weighted average of reaction counts
    const decay = Math.exp(-dt / RATE_AVERAGING);
    rates.avgForward = rates.avgForward * decay + (kin.forwardCount - rates.lastForward) / RATE_AVERAGING;
    rates.avgReverse = rates.avgReverse * decay + (kin.reverseCount - rates.lastReverse) / RATE_AVERAGING;
    rates.lastForward = kin.forwardCount;
    rates.lastReverse = kin.reverseCount;
    // Stage 2: ease the displayed value toward the average
    const ease = 1 - Math.exp(-dt / RATE_EASING);
    rates.forward += (rates.avgForward - rates.forward) * ease;
    rates.reverse += (rates.avgReverse - rates.reverse) * ease;

    // Scale: big enough for every rate visible in the graph's time window. It grows at once
    // when needed, shrinks only when clearly too big, and glides to each new size.
    let peak = Math.max(rates.forward, rates.reverse, rates.expected ?? 0);
    const tMin = sim.time - history.windowSeconds;
    for (const smp of history.samples) if (smp.time >= tMin) peak = Math.max(peak, smp.rates[0], smp.rates[1]);
    const target = Charts.rateScaleFor(peak);
    if (target > rates.targetScale || target < 0.85 * rates.targetScale) rates.targetScale = target;
    rates.scale += (rates.targetScale - rates.scale) * (1 - Math.exp(-dt / SCALE_EASING));
  }

  // ---------- markers for user changes ----------

  let markerBase = null; // { kind, value, lastTime }: value before the current change began
  function markChange(kind, before, after, label) {
    if (!SHOW_CHANGE_MARKERS) return;
    if (!markerBase || markerBase.kind !== kind || sim.time - markerBase.lastTime > 1) {
      markerBase = { kind, value: before };
    }
    markerBase.lastTime = sim.time;
    Charts.addMarker(history, sim.time, kind, label(markerBase.value, after));
  }

  // ---------- drawing ----------

  const canvases = ["box", "time-chart", "position-bar", "rate-bar", "rate-series"].map((id) => document.getElementById(id));
  const [boxCanvas, timeCanvas, positionCanvas, rateCanvas, rateSeriesCanvas] = canvases;
  const contexts = canvases.map((c) => c.getContext("2d"));
  const [ctx, timeCtx, positionCtx, rateCtx, rateSeriesCtx] = contexts;

  function resizeCanvases() {
    const dpr = window.devicePixelRatio || 1;
    canvases.forEach((c, i) => {
      c.width = Math.round(c.clientWidth * dpr);
      c.height = Math.round(c.clientHeight * dpr);
      contexts[i].setTransform(dpr, 0, 0, dpr, 0, 0);
    });
  }

  // Wall colour shows the temperature: cool blue at 300 K → warm red at 600 K.
  function wallColour(T) {
    const f = Math.min(1, Math.max(0, (T - 300) / 300));
    const c = COOL.map((v, i) => Math.round(v + f * (WARM[i] - v)));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }

  // A reaction gives out heat if it is the exothermic direction:
  // forward for the exothermic version, reverse for the endothermic one.
  function givesOutHeat(eventType) {
    return (eventType === "forward") === (reaction.forwardIs === "exothermic");
  }

  function drawBox() {
    const size = boxCanvas.clientWidth;
    const margin = 8;
    const pxPerUnit = (size - 2 * margin) / MAX_BOX_SIDE;
    const boxPx = sim.side * pxPerUnit;
    const x0 = (size - boxPx) / 2; // box centred in the canvas
    const y0 = (size - boxPx) / 2;
    const dotScale = size / REFERENCE_CANVAS_PX;

    ctx.clearRect(0, 0, size, size);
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
      if (age < 0) continue;
      const f = age / FLASH_DURATION;
      const [r, g, b] = givesOutHeat(ev.type) ? WARM : COOL;
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${1 - f})`;
      ctx.beginPath();
      ctx.arc(x0 + ev.x * pxPerUnit, y0 + (sim.side - ev.y) * pxPerUnit, (4 + 10 * f) * dotScale, 0, 2 * Math.PI);
      ctx.stroke();
    }
  }

  function drawEverything() {
    const counts = Particles.counts(sim);
    const predicted = predictedCounts(counts);
    Charts.record(history, sim.time, counts, predicted, [rates.forward, rates.reverse]);

    drawBox();
    Charts.drawTimeSeries(timeCtx, timeCanvas.clientWidth, timeCanvas.clientHeight, history, species, sim.time, hoverX);
    Charts.drawPositionBar(positionCtx, positionCanvas.clientWidth, positionCanvas.clientHeight, counts, predicted, species);
    // Expected rate at equilibrium: forward = reverse = k_f·N_A·N_B/area at the predicted counts.
    rates.expected = (Kinetics.forwardRateConstant(kin) * predicted[0] * predicted[1]) / (sim.side * sim.side);
    Charts.drawRateBar(rateCtx, rateCanvas.clientWidth, rateCanvas.clientHeight, rates.forward, rates.reverse, rates.scale, rates.expected);
    Charts.drawRateSeries(rateSeriesCtx, rateSeriesCanvas.clientWidth, rateSeriesCanvas.clientHeight, history, sim.time, rates.scale);

    ui.setButtons(
      species.map((_, k) => canAdd(k, counts)),
      counts.map((c) => c > 0)
    );
    ui.setNumbers(counts, predicted);
  }

  function showEnthalpies() {
    ui.setEnthalpies({
      exothermic: Thermo.enthalpyChange(Reactions.exothermic, sim.temperature) / 1000,
      endothermic: Thermo.enthalpyChange(Reactions.endothermic, sim.temperature) / 1000,
    });
  }

  // ---------- controls ----------

  const celsius = (T) => `${Math.round(T - 273.15)} °C`;
  newSimulation();
  const ui = Ui.init(species, {
    onTemperature: (T) => {
      markChange("temperature", sim.temperature, T, (from, to) => (to >= from ? `heated to ${celsius(to)}` : `cooled to ${celsius(to)}`));
      Particles.setTemperature(sim, T);
      showEnthalpies();
    },
    onBoxSide: (requested) => {
      const side = Math.max(requested, smallestAllowedSide());
      if (side !== sim.side) {
        markChange("box", sim.side, side, (from, to) => (to >= from ? "bigger box" : "smaller box"));
        Particles.setSide(sim, side);
      }
      return side;
    },
    onAdd: (k, n) => {
      const before = Particles.counts(sim)[k];
      if (!canAdd(k, Particles.counts(sim))) return;
      Particles.add(sim, k, n);
      markChange(`add-${k}`, before, before + n, (from, to) => `+${to - from} ${species[k].name}`);
    },
    onRemove: (k, n) => {
      const before = Particles.counts(sim)[k];
      Particles.remove(sim, k, n);
      const after = Particles.counts(sim)[k];
      markChange(`remove-${k}`, before, after, (from, to) => `−${from - to} ${species[k].name}`);
    },
    onEnergy: (id) => {
      reaction = Reactions[id];
      Kinetics.setReaction(kin, reaction);
      if (SHOW_CHANGE_MARKERS) Charts.addMarker(history, sim.time, "energy", id);
    },
    onPauseToggle: () => (paused = !paused),
    onReset: () => {
      newSimulation();
      paused = false;
      speed = 1;
      ui.setControls(DEFAULTS);
      showEnthalpies();
    },
    onSpeed: (x) => (speed = x),
  });

  timeCanvas.addEventListener("mousemove", (e) => (hoverX = e.offsetX));
  timeCanvas.addEventListener("mouseleave", () => (hoverX = null));

  // ---------- animation loop ----------

  let lastTime = null;
  function frame(now) {
    const dt = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, MAX_FRAME_DT);
    lastTime = now;
    if (!paused && dt > 0) {
      Particles.step(sim, dt * speed);
      updateRates(dt * speed);
    }
    drawEverything();
    requestAnimationFrame(frame);
  }

  resizeCanvases();
  window.addEventListener("resize", resizeCanvases);
  showEnthalpies();
  drawEverything(); // show the starting state straight away, before the first animation frame
  requestAnimationFrame(frame);
})();

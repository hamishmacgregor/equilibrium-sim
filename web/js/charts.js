// Canvas charts. Each function draws onto a 2D context it is given, at a given CSS size;
// no DOM queries here.
//
//   History           rolling record of counts and the predicted equilibrium over time
//   drawTimeSeries    number of each particle over time, with the prediction dashed
//   drawPositionBar   reactants vs products now, with the predicted equilibrium marked
//   drawRateBar       forward and reverse reaction rates on one shared scale
//   drawRateSeries    short moving graph of the two rates
(function (root) {
  "use strict";

  const INK = "#1f2328";
  const MUTED = "#5b636b";
  const GRID = "#e6e8eb";
  const MARKER = "#9aa0a6";
  const RATE_REVERSE = "#8a9199"; // reverse rate: lighter than forward (ink), always labelled
  const FONT = "12px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const SMALL_FONT = "11px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

  // ---------- history ----------

  // windowSeconds: how much past to show; sampleEvery: seconds between samples.
  function createHistory({ windowSeconds = 30, sampleEvery = 0.1 } = {}) {
    return { windowSeconds, sampleEvery, samples: [], markers: [], lastSampleTime: -Infinity };
  }

  // Record a sample if it's time. counts and predicted are arrays per species;
  // rates is [forward, reverse] (reactions per second).
  function record(history, time, counts, predicted, rates = [0, 0]) {
    if (time - history.lastSampleTime < history.sampleEvery) return;
    history.lastSampleTime = time;
    history.samples.push({ time, counts: counts.slice(), predicted: predicted.slice(), rates: rates.slice() });
    const cutoff = time - history.windowSeconds - 1;
    while (history.samples.length && history.samples[0].time < cutoff) history.samples.shift();
    while (history.markers.length && history.markers[0].time < cutoff) history.markers.shift();
  }

  // Mark a user change on the time axis. Repeated changes of the same kind within a second
  // (e.g. dragging a slider) update one marker instead of adding many.
  function addMarker(history, time, kind, label) {
    const last = history.markers[history.markers.length - 1];
    if (last && last.kind === kind && time - last.time < 1) {
      last.label = label;
      return;
    }
    history.markers.push({ time, kind, label });
  }

  // ---------- helpers ----------

  function niceCeil(x) {
    if (x <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(x)));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= x) return m * p;
    return 10 * p;
  }

  function hairline(ctx, x1, y1, x2, y2, colour) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5);
    ctx.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5);
    ctx.stroke();
  }

  // Spread labels vertically so none overlap (minimum gap in px), keeping them in [top, bottom].
  function spreadLabels(items, gap, top, bottom) {
    items.sort((a, b) => a.y - b.y);
    for (let i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + gap);
    const overflow = items.length ? items[items.length - 1].y - bottom : 0;
    if (overflow > 0) for (const it of items) it.y -= overflow;
    for (let i = items.length - 2; i >= 0; i--) items[i].y = Math.min(items[i].y, items[i + 1].y - gap);
    for (const it of items) it.y = Math.max(top, it.y);
    return items;
  }

  // ---------- number of particles over time ----------

  // species: [{ name, colour }]. hoverX: CSS px within the canvas, or null.
  function drawTimeSeries(ctx, width, height, history, species, now, hoverX) {
    ctx.clearRect(0, 0, width, height);
    const pad = { left: 40, right: 64, top: 22, bottom: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    // "Now" is always at the right edge, so the lines end next to their labels.
    const tMax = now;
    const tMin = tMax - history.windowSeconds;
    const samples = history.samples.filter((s) => s.time >= tMin);

    let yMaxData = 10;
    for (const s of samples) for (let k = 0; k < species.length; k++) yMaxData = Math.max(yMaxData, s.counts[k], s.predicted[k]);
    const yStep = niceCeil(yMaxData / 4); // ~4–5 gridlines
    const yMax = Math.ceil((yMaxData * 1.05) / yStep) * yStep;
    const xOf = (t) => pad.left + ((t - tMin) / (tMax - tMin)) * plotW;
    const yOf = (v) => pad.top + plotH - (v / yMax) * plotH;

    // Grid and y ticks
    ctx.font = FONT;
    ctx.fillStyle = MUTED;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let v = 0; v <= yMax + 1e-9; v += yStep) {
      hairline(ctx, pad.left, yOf(v), pad.left + plotW, yOf(v), v === 0 ? MARKER : GRID);
      ctx.fillText(String(v), pad.left - 6, yOf(v));
    }
    // x ticks every 5 s
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let t = Math.ceil(tMin / 5) * 5; t <= tMax; t += 5) {
      if (t < 0) continue;
      ctx.fillText(String(t), xOf(t), pad.top + plotH + 6);
    }
    ctx.fillText("time (s)", pad.left + plotW / 2, pad.top + plotH + 18);

    // User-change markers: solid hairline with a short label at the top
    ctx.font = SMALL_FONT;
    ctx.textBaseline = "bottom";
    let lastLabelRight = -Infinity;
    for (const m of history.markers) {
      if (m.time < tMin) continue;
      const x = xOf(m.time);
      hairline(ctx, x, pad.top, x, pad.top + plotH, MARKER);
      const w = ctx.measureText(m.label).width;
      if (x - w / 2 > lastLabelRight + 4) {
        ctx.fillStyle = MUTED;
        ctx.textAlign = "center";
        ctx.fillText(m.label, Math.min(Math.max(x, pad.left + w / 2), pad.left + plotW - w / 2), pad.top - 4);
        lastLabelRight = x + w / 2;
      }
    }

    if (samples.length < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top - 2, plotW, plotH + 4);
    ctx.clip();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    // Predicted equilibrium: dashed, stepped (it jumps when conditions change)
    for (let k = 0; k < species.length; k++) {
      ctx.strokeStyle = species[k].colour;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      samples.forEach((s, i) => {
        const x = xOf(s.time);
        const y = yOf(s.predicted[k]);
        if (i === 0) ctx.moveTo(x, y);
        else {
          ctx.lineTo(x, yOf(samples[i - 1].predicted[k]));
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    // Actual counts: solid 2px
    for (let k = 0; k < species.length; k++) {
      ctx.strokeStyle = species[k].colour;
      ctx.lineWidth = 2;
      ctx.beginPath();
      samples.forEach((s, i) => (i === 0 ? ctx.moveTo(xOf(s.time), yOf(s.counts[k])) : ctx.lineTo(xOf(s.time), yOf(s.counts[k]))));
      ctx.stroke();
    }
    ctx.restore();

    // End labels: coloured dot + "A 52" in text ink, spread so they never overlap
    const last = samples[samples.length - 1];
    const labels = spreadLabels(
      species.map((s, k) => ({ k, y: yOf(last.counts[k]) })),
      15,
      pad.top,
      pad.top + plotH
    );
    ctx.font = FONT;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const { k, y } of labels) {
      const xEnd = xOf(last.time);
      ctx.fillStyle = species[k].colour;
      ctx.beginPath();
      ctx.arc(xEnd, yOf(last.counts[k]), 4, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.fillText(`${species[k].name} ${last.counts[k]}`, pad.left + plotW + 10, y);
    }

    // Hover: crosshair and values at that moment
    if (hoverX != null && hoverX >= pad.left && hoverX <= pad.left + plotW) {
      const t = tMin + ((hoverX - pad.left) / plotW) * (tMax - tMin);
      let nearest = samples[0];
      for (const s of samples) if (Math.abs(s.time - t) < Math.abs(nearest.time - t)) nearest = s;
      const x = xOf(nearest.time);
      hairline(ctx, x, pad.top, x, pad.top + plotH, INK);
      const lines = [`${nearest.time.toFixed(1)} s`, ...species.map((s, k) => `${s.name}: ${nearest.counts[k]} (heading for ${Math.round(nearest.predicted[k])})`)];
      ctx.font = FONT;
      const boxW = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 16;
      const boxH = lines.length * 16 + 8;
      const bx = x + 10 + boxW > width ? x - 10 - boxW : x + 10;
      const by = pad.top + 4;
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.strokeStyle = GRID;
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, boxW, boxH);
      ctx.strokeRect(bx + 0.5, by + 0.5, boxW, boxH);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      lines.forEach((l, i) => {
        if (i > 0) {
          ctx.fillStyle = species[i - 1].colour;
          ctx.fillRect(bx + 8, by + 6 + i * 16 + 3, 8, 8);
        }
        ctx.fillStyle = INK;
        ctx.fillText(l, bx + (i > 0 ? 20 : 8), by + 4 + i * 16);
      });
    }
  }

  // ---------- position of equilibrium ----------

  // One bar split into reactants (left: A then B) and products (right: C), each segment as
  // wide as its share of all particles. A dashed tick marks where the reactant/product
  // boundary will sit at equilibrium (predicted).
  function drawPositionBar(ctx, width, height, counts, predicted, species) {
    ctx.clearRect(0, 0, width, height);
    const left = 2;
    const right = width - 2;
    const barTop = 22;
    const barH = 20;
    const total = counts.reduce((a, b) => a + b, 0);
    const reactantIdx = species.map((s, k) => k).filter((k) => species[k].nu < 0);
    const productIdx = species.map((s, k) => k).filter((k) => species[k].nu > 0);
    const share = (idx, arr) => {
      const t = arr.reduce((a, b) => a + b, 0);
      return t > 0 ? idx.reduce((a, k) => a + arr[k], 0) / t : 0;
    };

    // Group labels with their percentages
    const reactantShare = share(reactantIdx, counts);
    const productShare = share(productIdx, counts);
    const names = (idx) => idx.map((k) => species[k].name).join(" + ");
    ctx.font = FONT;
    ctx.fillStyle = INK;
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillText(`reactants (${names(reactantIdx)})  ${Math.round(100 * reactantShare)}%`, left, barTop - 5);
    ctx.textAlign = "right";
    ctx.fillText(`products (${names(productIdx)})  ${Math.round(100 * productShare)}%`, right, barTop - 5);

    if (total === 0) {
      ctx.fillStyle = GRID;
      roundRect(ctx, left, barTop, right - left, barH, 4);
      ctx.fill();
      return;
    }

    // Segments in order: reactants then products, 2px surface gap between them
    const order = [...reactantIdx, ...productIdx].filter((k) => counts[k] > 0);
    const gap = 2;
    const usable = right - left - gap * (order.length - 1);
    let x = left;
    order.forEach((k, i) => {
      const w = (counts[k] / total) * usable;
      ctx.fillStyle = species[k].colour;
      const rLeft = i === 0 ? 4 : 0;
      const rRight = i === order.length - 1 ? 4 : 0;
      segment(ctx, x, barTop, w, barH, rLeft, rRight);
      ctx.fill();
      x += w + gap;
    });

    // Predicted equilibrium boundary
    const xe = left + share(reactantIdx, predicted) * (right - left);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(xe, barTop - 3);
    ctx.lineTo(xe, barTop + barH + 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = SMALL_FONT;
    ctx.fillStyle = MUTED;
    ctx.textBaseline = "top";
    ctx.textAlign = clampAlign(xe, left, right);
    ctx.fillText("equilibrium", xe, barTop + barH + 6);
  }

  // Rectangle with independently rounded left and right ends.
  function segment(ctx, x, y, w, h, rLeft, rRight) {
    rLeft = Math.min(rLeft, w / 2);
    rRight = Math.min(rRight, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + rLeft, y);
    ctx.lineTo(x + w - rRight, y);
    ctx.arcTo(x + w, y, x + w, y + rRight, rRight);
    ctx.lineTo(x + w, y + h - rRight);
    ctx.arcTo(x + w, y + h, x + w - rRight, y + h, rRight);
    ctx.lineTo(x + rLeft, y + h);
    ctx.arcTo(x, y + h, x, y + h - rLeft, rLeft);
    ctx.lineTo(x, y + rLeft);
    ctx.arcTo(x, y, x + rLeft, y, rLeft);
    ctx.closePath();
  }

  // ---------- forward and reverse rates ----------

  // Top of the rate scale for a given rate: small, frequent steps (5s up to 50, 10s up to
  // 100, 25s up to 250, then 50s), with ~25 % headroom.
  function rateScaleFor(rate) {
    const target = Math.max(5, rate * 1.25);
    const step = target <= 50 ? 5 : target <= 100 ? 10 : target <= 250 ? 25 : 50;
    return Math.ceil(target / step) * step;
  }

  // Tick spacing giving ~4–5 ticks up to scaleMax.
  function rateTicks(scaleMax) {
    const step = niceCeil(scaleMax / 5);
    const ticks = [];
    for (let v = 0; v <= scaleMax + 1e-9; v += step) ticks.push(v);
    return ticks;
  }

  // One track, shared linear scale: forward marker above (pointing down), reverse below
  // (pointing up). Numbers appear only on the scale. expectedRate (optional) is the rate
  // both should settle at once equilibrium is reached, shown as a dashed tick.
  function drawRateBar(ctx, width, height, forwardRate, reverseRate, scaleMax, expectedRate = null) {
    ctx.clearRect(0, 0, width, height);
    const left = 16;
    const right = width - 16;
    const y = 36; // track centre: forward label above, reverse label + scale below
    const xOf = (r) => left + Math.min(1, Math.max(0, r / scaleMax)) * (right - left);

    ctx.fillStyle = GRID;
    roundRect(ctx, left, y - 4, right - left, 8, 4);
    ctx.fill();

    ctx.font = SMALL_FONT;
    ctx.fillStyle = MUTED;
    ctx.textBaseline = "top";
    for (const v of rateTicks(scaleMax)) {
      const x = xOf(v);
      hairline(ctx, x, y + 5, x, y + 9, MARKER);
      ctx.textAlign = v === 0 ? "left" : x > right - 12 ? "right" : "center";
      ctx.fillText(String(v), x, y + 30);
    }
    // Caption, plus a key for the dashed "expected at equilibrium" tick
    const caption = "reactions per second";
    const key = "expected at equilibrium";
    const keyGap = 26;
    const capW = ctx.measureText(caption).width;
    const keyW = ctx.measureText(key).width;
    const startX = (left + right) / 2 - (capW + keyGap + keyW) / 2;
    ctx.textAlign = "left";
    ctx.fillText(caption, startX, y + 44);
    if (expectedRate != null) {
      const gx = startX + capW + keyGap / 2 + 2;
      dashedTick(ctx, gx, y + 43, y + 55);
      ctx.fillStyle = MUTED;
      ctx.fillText(key, startX + capW + keyGap, y + 44);
      // The tick itself, across the track
      dashedTick(ctx, xOf(expectedRate), y - 9, y + 9);
    }

    // Forward (A + B → C): triangle above, pointing down at the track
    ctx.font = FONT;
    triangle(ctx, xOf(forwardRate), y - 6, -1, INK);
    ctx.fillStyle = INK;
    ctx.textBaseline = "bottom";
    ctx.textAlign = clampAlign(xOf(forwardRate), left, right);
    ctx.fillText("forward", xOf(forwardRate), y - 20);

    // Reverse (C → A + B): triangle below, pointing up at the track
    triangle(ctx, xOf(reverseRate), y + 6, +1, MUTED);
    ctx.fillStyle = MUTED;
    ctx.textBaseline = "top";
    ctx.textAlign = clampAlign(xOf(reverseRate), left, right);
    ctx.fillText("reverse", xOf(reverseRate), y + 18);
  }

  // Short moving graph of the two rates, on the same time axis (and the same left/right
  // padding) as the particle graph, and the same scale as the rate bar.
  function drawRateSeries(ctx, width, height, history, now, scaleMax) {
    ctx.clearRect(0, 0, width, height);
    const pad = { left: 40, right: 64, top: 6, bottom: 18 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const tMax = now;
    const tMin = tMax - history.windowSeconds;
    const xOf = (t) => pad.left + ((t - tMin) / (tMax - tMin)) * plotW;
    const yOf = (v) => pad.top + plotH - (Math.min(v, scaleMax) / scaleMax) * plotH;
    const samples = history.samples.filter((s) => s.time >= tMin);

    ctx.font = SMALL_FONT;
    ctx.fillStyle = MUTED;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const ticks = rateTicks(scaleMax);
    for (const v of [0, ticks[ticks.length - 1]]) {
      hairline(ctx, pad.left, yOf(v), pad.left + plotW, yOf(v), v === 0 ? MARKER : GRID);
      ctx.fillText(String(v), pad.left - 6, yOf(v));
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let t = Math.ceil(tMin / 5) * 5; t <= tMax; t += 5) {
      if (t >= 0) ctx.fillText(String(t), xOf(t), pad.top + plotH + 4);
    }
    if (samples.length < 2) return;

    const series = [
      { name: "forward", colour: INK, i: 0 },
      { name: "reverse", colour: RATE_REVERSE, i: 1 },
    ];
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top - 2, plotW, plotH + 4);
    ctx.clip();
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const { colour, i } of series) {
      ctx.strokeStyle = colour;
      ctx.beginPath();
      samples.forEach((s, n) => (n === 0 ? ctx.moveTo(xOf(s.time), yOf(s.rates[i])) : ctx.lineTo(xOf(s.time), yOf(s.rates[i]))));
      ctx.stroke();
    }
    ctx.restore();

    // End labels
    const last = samples[samples.length - 1];
    const labels = spreadLabels(
      series.map((s) => ({ ...s, y: yOf(last.rates[s.i]) })),
      13,
      pad.top + 4,
      pad.top + plotH
    );
    ctx.font = SMALL_FONT;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const l of labels) {
      ctx.fillStyle = l.colour;
      ctx.fillText(l.name, pad.left + plotW + 8, l.y);
    }
  }

  function dashedTick(ctx, x, y1, y2) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Tip at (x, tipY); direction −1 = pointing down (body above), +1 = pointing up (body below).
  function triangle(ctx, x, tipY, direction, colour) {
    const h = 12;
    const w = 8;
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x, tipY);
    ctx.lineTo(x - w, tipY - direction * -h);
    ctx.lineTo(x + w, tipY - direction * -h);
    ctx.closePath();
    ctx.fill();
  }

  function clampAlign(x, left, right) {
    if (x < left + 40) return "left";
    if (x > right - 40) return "right";
    return "center";
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  root.Charts = { createHistory, record, addMarker, niceCeil, rateScaleFor, drawTimeSeries, drawPositionBar, drawRateBar, drawRateSeries };
  if (typeof module !== "undefined") module.exports = root.Charts;
})(globalThis);

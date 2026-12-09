// Canvas charts. Each function draws onto a 2D context it is given, at a given CSS size;
// no DOM queries here.
//
//   History           rolling record of counts and the predicted equilibrium over time
//   drawTimeSeries    number of each particle over time, with the prediction dashed
//   drawPositionBar   where the mixture is now vs where equilibrium lies
//   drawRateBar       forward and reverse reaction rates on one shared scale
(function (root) {
  "use strict";

  const INK = "#1f2328";
  const MUTED = "#5b636b";
  const GRID = "#e6e8eb";
  const MARKER = "#9aa0a6";
  const FONT = "12px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  const SMALL_FONT = "11px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

  // ---------- history ----------

  // windowSeconds: how much past to show; sampleEvery: seconds between samples.
  function createHistory({ windowSeconds = 30, sampleEvery = 0.1 } = {}) {
    return { windowSeconds, sampleEvery, samples: [], markers: [], lastSampleTime: -Infinity };
  }

  // Record a sample if it's time. counts and predicted are arrays per species.
  function record(history, time, counts, predicted) {
    if (time - history.lastSampleTime < history.sampleEvery) return;
    history.lastSampleTime = time;
    history.samples.push({ time, counts: counts.slice(), predicted: predicted.slice() });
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

  // position, predicted: 0 (all A and B) … 1 (as much C as possible).
  function drawPositionBar(ctx, width, height, position, predicted) {
    ctx.clearRect(0, 0, width, height);
    const left = 16;
    const right = width - 16;
    const y = height / 2;
    const xOf = (p) => left + p * (right - left);

    // Track
    ctx.fillStyle = GRID;
    roundRect(ctx, left, y - 4, right - left, 8, 4);
    ctx.fill();

    ctx.font = FONT;
    ctx.fillStyle = MUTED;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText("mostly A + B", left, y + 30);
    ctx.textAlign = "right";
    ctx.fillText("mostly C", right, y + 30);

    // Predicted equilibrium: hollow ring above the track, labelled
    const xe = xOf(predicted);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(xe, y - 14);
    ctx.lineTo(xe, y + 9);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = MUTED;
    ctx.textAlign = clampAlign(xe, left, right);
    ctx.textBaseline = "bottom";
    ctx.fillText("equilibrium", xe, y - 16);

    // Now: filled dot with a surface ring
    const xn = xOf(position);
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(xn, y, 7, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textBaseline = "top";
    ctx.textAlign = clampAlign(xn, left, right);
    ctx.fillText("now", xn, y + 11);
  }

  // ---------- forward and reverse rates ----------

  // One track, shared scale: forward marker above (pointing down), reverse below (pointing up).
  function drawRateBar(ctx, width, height, forwardRate, reverseRate, scaleMax) {
    ctx.clearRect(0, 0, width, height);
    const left = 16;
    const right = width - 16;
    const y = height / 2 - 4;
    const xOf = (r) => left + Math.min(1, Math.max(0, r / scaleMax)) * (right - left);

    ctx.fillStyle = GRID;
    roundRect(ctx, left, y - 4, right - left, 8, 4);
    ctx.fill();

    // Scale ticks: 0, half, max (reactions per second)
    ctx.font = SMALL_FONT;
    ctx.fillStyle = MUTED;
    ctx.textBaseline = "top";
    for (const v of [0, scaleMax / 2, scaleMax]) {
      const x = xOf(v);
      hairline(ctx, x, y + 5, x, y + 9, MARKER);
      ctx.textAlign = v === 0 ? "left" : v === scaleMax ? "right" : "center";
      ctx.fillText(String(Math.round(v * 10) / 10), x, y + 34);
    }
    ctx.textAlign = "center";
    ctx.fillText("reactions per second", (left + right) / 2, y + 48);

    // Forward (A + B → C): triangle above, pointing down at the track
    triangle(ctx, xOf(forwardRate), y - 6, -1, INK);
    ctx.font = FONT;
    ctx.fillStyle = INK;
    ctx.textBaseline = "bottom";
    ctx.textAlign = clampAlign(xOf(forwardRate), left, right);
    ctx.fillText(`forward ${forwardRate.toFixed(1)}`, xOf(forwardRate), y - 20);

    // Reverse (C → A + B): triangle below, pointing up at the track
    triangle(ctx, xOf(reverseRate), y + 6, +1, MUTED);
    ctx.fillStyle = MUTED;
    ctx.textBaseline = "top";
    ctx.textAlign = clampAlign(xOf(reverseRate), left, right);
    ctx.fillText(`reverse ${reverseRate.toFixed(1)}`, xOf(reverseRate), y + 20);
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

  root.Charts = { createHistory, record, addMarker, niceCeil, drawTimeSeries, drawPositionBar, drawRateBar };
  if (typeof module !== "undefined") module.exports = root.Charts;
})(globalThis);

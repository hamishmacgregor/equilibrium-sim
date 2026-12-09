// Tests for the data handling in web/js/charts.js (drawing itself is checked by eye).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Charts = require(path.join(__dirname, "../../web/js/charts.js"));

test("niceCeil rounds up to 1, 2, 2.5, 5 × a power of ten", () => {
  assert.equal(Charts.niceCeil(7), 10);
  assert.equal(Charts.niceCeil(13), 20);
  assert.equal(Charts.niceCeil(21), 25);
  assert.equal(Charts.niceCeil(26), 50);
  assert.equal(Charts.niceCeil(0), 1);
});

test("history samples at the set interval and forgets data outside the window", () => {
  const h = Charts.createHistory({ windowSeconds: 10, sampleEvery: 0.5 });
  for (let t = 0; t <= 30; t += 0.1) Charts.record(h, t, [1, 2, 3], [1, 2, 3]);
  assert.ok(h.samples.length <= 24, `${h.samples.length} samples kept`);
  assert.ok(h.samples[0].time >= 30 - 11);
});

test("rapid changes of the same kind merge into one marker", () => {
  const h = Charts.createHistory();
  Charts.addMarker(h, 5.0, "temperature", "heated to 200 °C");
  Charts.addMarker(h, 5.5, "temperature", "heated to 250 °C");
  Charts.addMarker(h, 5.6, "box", "smaller box");
  Charts.addMarker(h, 8.0, "temperature", "cooled to 150 °C");
  assert.deepEqual(h.markers.map((m) => m.label), ["heated to 250 °C", "smaller box", "cooled to 150 °C"]);
});

"use strict";

/**
 * Extra rule-engine coverage for v2.4: member summaries, nearest-city
 * invariants, symptom content structure and impact-stat bounds.
 * Complements tests/rule-engine.test.js — run with `npm test`.
 */

const test = require("node:test");
const assert = require("node:assert/strict");

require("../rule-engine.js");

const E = globalThis.UAQEngine;

function stateWith(overrides) {
  return Object.assign(E.createDefaultState(), overrides);
}

test("memberSummary takes a member map, ignores unknown and false keys", () => {
  assert.equal(
    E.memberSummary({ pregnant: true, heart: true }),
    "a pregnant member, heart / cardiovascular sensitivity"
  );
  assert.equal(E.memberSummary({ children: false, asthma: false }), "a general household (no sensitive members selected)");
  assert.equal(E.memberSummary({ unknown: true }), "a general household (no sensitive members selected)");
  assert.equal(
    E.memberSummary({ children: true, elderly: true, other: true }),
    "children under 12, elderly (60+), other smoke / allergy sensitivities"
  );
});

test("findNearestCity returns a directory city with a sane distance", () => {
  // Exact directory coordinates resolve to distance zero.
  const hyd = E.findNearestCity(17.385, 78.4867);
  assert.equal(hyd.city.name, "Hyderabad");
  assert.equal(hyd.distKm, 0);

  // Far from every directory city, it still returns the closest one.
  const pacific = E.findNearestCity(0, -150);
  assert.equal(pacific.city.name, "Los Angeles");
  assert.ok(pacific.distKm > 1000, `expected a long distance, got ${pacific.distKm}`);

  // The returned city is always one of the 42 in the directory.
  const names = new Set(E.CITY_DB.map((c) => c.name));
  assert.ok(names.has(pacific.city.name));
  assert.ok(names.has(E.findNearestCity(48.85, 2.35).city.name));
});

test("buildSymptomsContent always returns all four parts with the disclaimer", () => {
  // Note: the first argument is a band INDEX (0-5), not an AQI value.
  for (const bandIdx of [0, 1, 2, 3, 4, 5]) {
    const content = E.buildSymptomsContent(bandIdx, { children: true, asthma: true });
    assert.deepEqual(Object.keys(content).sort(), [
      "disclaimer",
      "doctorTriggers",
      "precautions",
      "symptoms",
    ]);
    assert.ok(content.symptoms.length > 0, `symptoms at band ${bandIdx}`);
    assert.ok(content.precautions.length > 0, `precautions at band ${bandIdx}`);
    assert.ok(content.doctorTriggers.length > 0, `doctor triggers at band ${bandIdx}`);
    assert.match(content.disclaimer, /not medical advice/i);
  }
});

test("symptom content adapts to the band, not a fixed script", () => {
  const good = E.buildSymptomsContent(0, { children: true });
  const hazardous = E.buildSymptomsContent(5, { children: true });
  assert.deepEqual(good.symptoms, ["None expected — air quality is satisfactory."]);
  assert.ok(
    hazardous.symptoms.some((s) => s.includes("Severe breathlessness")),
    "Hazardous band must warn about severe breathlessness"
  );
  assert.notDeepEqual(
    good,
    hazardous,
    "Good and Hazardous content must differ"
  );
});

test("planAsText for a 500+ day names the beyond-index case and the emergency step", () => {
  const text = E.planAsText(stateWith({ aqi: 600 }));
  assert.match(text, /500\+/);
  assert.match(text, /emergency/i);
});

test("computeStats stays in bounds across the whole AQI range", () => {
  for (const aqi of [0, 45, 120, 220, 320, 450, 600]) {
    const stats = E.computeStats(stateWith({ aqi }));
    assert.ok(stats.exposure >= 0 && stats.exposure <= 65, `exposure at ${aqi}: ${stats.exposure}`);
    assert.ok(stats.outdoor >= 0, `outdoor minutes at ${aqi}: ${stats.outdoor}`);
    assert.ok(stats.co2 >= 0, `co2 at ${aqi}: ${stats.co2}`);
  }
  // The default Hyderabad household is the known reference point.
  assert.deepEqual(E.computeStats(E.createDefaultState()), {
    exposure: 26,
    co2: 0,
    outdoor: 55,
  });
});

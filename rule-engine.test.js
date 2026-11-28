"use strict";

/**
 * Tests for the Vayu rule engine (rule-engine.js).
 *
 * The engine is pure logic: Indian CPCB AQI bands, CPCB sub-index conversion
 * for live Open-Meteo readings, nearest-city lookup, day-plan generation,
 * impact statistics and the symptoms / precautions / doctor content.
 * No DOM or network is needed — run with `npm test` (node --test tests/).
 */

const test = require("node:test");
const assert = require("node:assert/strict");

require("../rule-engine.js");

const E = globalThis.UAQEngine;

function stateWith(overrides) {
  return Object.assign(E.createDefaultState(), overrides);
}

// ---------------------------------------------------------------------------
// AQI bands
// ---------------------------------------------------------------------------

test("bandFor maps every CPCB boundary to the right band", () => {
  const cases = [
    [0, 0], [50, 0], [51, 1], [100, 1], [101, 2], [200, 2],
    [201, 3], [300, 3], [301, 4], [400, 4], [401, 5], [500, 5],
  ];
  for (const [aqi, band] of cases) {
    assert.equal(E.bandFor(aqi), band, `AQI ${aqi} should be band ${band}`);
  }
});

test("bandFor clamps out-of-range and invalid input", () => {
  assert.equal(E.bandFor(501), 5);
  assert.equal(E.bandFor(999), 5);
  assert.equal(E.bandFor(-10), 0);
  assert.equal(E.bandFor(NaN), 0);
  assert.equal(E.bandFor("120"), 2);
});

test("isBeyond / displayAqi / bandLabel handle the 500+ case", () => {
  assert.equal(E.isBeyond(500), false);
  assert.equal(E.isBeyond(501), true);
  assert.equal(E.displayAqi(118), "118");
  assert.equal(E.displayAqi(500), "500");
  assert.equal(E.displayAqi(501), "500+");
  assert.equal(E.bandLabel(118), "Unhealthy for Sensitive Groups · CPCB 101–200");
  assert.match(E.bandLabel(501), /500\+ — Beyond Index/);
});

test("BANDS has six bands with exact Google brand colours", () => {
  assert.equal(E.BANDS.length, 6);
  const colors = new Set(E.BANDS.map((b) => b.color));
  assert.deepEqual([...colors].sort(), ["#34A853", "#EA4335", "#FBBC05"]);
  assert.equal(E.BANDS[0].name, "Good");
  assert.equal(E.BANDS[5].name, "Hazardous");
});

// ---------------------------------------------------------------------------
// CPCB sub-index conversion (live AQI)
// ---------------------------------------------------------------------------

test("cpcbSubIndexPM25 follows the CPCB breakpoint table", () => {
  const cases = [
    [0, 0], [12, 20], [30, 50], [31, 51], [35, 58], [60, 100],
    [61, 101], [90, 200], [91, 201], [120, 300], [121, 301],
    [250, 400], [251, 401], [500, 500], [600, 500],
  ];
  for (const [conc, aqi] of cases) {
    assert.equal(E.cpcbSubIndexPM25(conc), aqi, `PM2.5 ${conc} should be AQI ${aqi}`);
  }
});

test("cpcbSubIndexPM10 follows the CPCB breakpoint table", () => {
  const cases = [
    [0, 0], [50, 50], [51, 51], [100, 100], [101, 101], [250, 200],
    [251, 201], [350, 300], [351, 301], [430, 400], [431, 401], [1000, 500],
  ];
  for (const [conc, aqi] of cases) {
    assert.equal(E.cpcbSubIndexPM10(conc), aqi, `PM10 ${conc} should be AQI ${aqi}`);
  }
});

test("concentrationToAQI takes the max sub-index (verified live values)", () => {
  // Hyderabad 28 Nov 2026: PM2.5 38.4 / PM10 39.7 -> AQI 63 Moderate
  assert.equal(E.concentrationToAQI(38.4, 39.7), 63);
  // Delhi 28 Nov 2026: PM2.5 158.3 / PM10 160.2 -> AQI 329 Very Unhealthy
  assert.equal(E.concentrationToAQI(158.3, 160.2), 329);
  assert.equal(E.concentrationToAQI(12, 10), 20);
});

// ---------------------------------------------------------------------------
// City database and nearest city
// ---------------------------------------------------------------------------

test("CITY_DB has 42 unique cities, all with coordinates and presets", () => {
  assert.equal(E.CITY_DB.length, 42);
  assert.equal(new Set(E.CITY_DB.map((c) => c.name)).size, 42);
  for (const city of E.CITY_DB) {
    assert.equal(typeof city.lat, "number", `${city.name} needs lat`);
    assert.equal(typeof city.lon, "number", `${city.name} needs lon`);
    assert.ok(city.preset >= 0 && city.preset <= 500, `${city.name} preset out of range`);
  }
  assert.equal(E.QUICK_CITIES.length, 6);
  assert.equal(E.QUICK_CITIES[0].name, "Hyderabad");
});

test("findNearestCity returns the closest directory city", () => {
  assert.deepEqual(E.findNearestCity(17.385, 78.4867).city.name, "Hyderabad");
  assert.equal(E.findNearestCity(17.385, 78.4867).distKm, 0);
  assert.equal(E.findNearestCity(28.6139, 77.209).city.name, "Delhi");
  assert.equal(E.findNearestCity(51.5074, -0.1278).city.name, "London");
  const nearHyderabad = E.findNearestCity(18.0, 79.0);
  assert.equal(nearHyderabad.city.name, "Hyderabad");
  assert.ok(Number.isInteger(nearHyderabad.distKm));
});

// ---------------------------------------------------------------------------
// Household summary and default state
// ---------------------------------------------------------------------------

test("createDefaultState is Hyderabad on its preset", () => {
  const s = E.createDefaultState();
  assert.equal(s.city, "Hyderabad");
  assert.equal(s.aqi, 118);
  assert.equal(s.aqiSource, "preset");
  assert.equal(s.commute, "metro");
  assert.equal(s.planGenerated, false);
});

test("memberSummary describes the household in plain words", () => {
  assert.equal(E.memberSummary({}), "a general household (no sensitive members selected)");
  assert.equal(E.memberSummary(null), "a general household (no sensitive members selected)");
  assert.equal(E.memberSummary({ children: true }), "children under 12");
  assert.equal(
    E.memberSummary({ children: true, asthma: true }),
    "children under 12, asthma / respiratory condition"
  );
  assert.equal(E.memberSummary({ unknown: true }), "a general household (no sensitive members selected)");
});

// ---------------------------------------------------------------------------
// Impact statistics
// ---------------------------------------------------------------------------

test("computeStats for the default Hyderabad household", () => {
  assert.deepEqual(E.computeStats(E.createDefaultState()), { exposure: 26, co2: 0, outdoor: 55 });
});

test("computeStats for Delhi 354 on metro", () => {
  assert.deepEqual(E.computeStats(stateWith({ city: "Delhi", aqi: 354 })), {
    exposure: 46, co2: 0, outdoor: 130,
  });
});

test("computeStats prices the car commute and caps exposure at 65", () => {
  const car = E.computeStats(stateWith({ city: "Delhi", aqi: 354, commute: "car" }));
  assert.equal(car.co2, 2);
  assert.equal(car.exposure, 46);
  const maxed = E.computeStats(stateWith({
    aqi: 450,
    members: { asthma: true, children: true },
    purifier: "yes",
    fuel: "biomass",
  }));
  assert.equal(maxed.exposure, 65);
});

test("computeStats adds outdoor minutes for sensitive households", () => {
  const withAsthma = E.computeStats(stateWith({ city: "Delhi", aqi: 354, members: { asthma: true } }));
  assert.equal(withAsthma.outdoor, 145);
  assert.equal(withAsthma.exposure, 50);
});

// ---------------------------------------------------------------------------
// Day plan
// ---------------------------------------------------------------------------

test("buildPlan returns the five day sections in order", () => {
  const sections = E.buildPlan(E.createDefaultState());
  assert.deepEqual(
    sections.map((s) => s.key),
    ["morning", "commute", "indoor", "evening", "sustainable"]
  );
  for (const sec of sections) {
    assert.ok(sec.items.length > 0, `${sec.key} should have items`);
    for (const item of sec.items) {
      assert.ok(item.title && item.desc && item.impact, "every item needs title, desc and impact");
    }
  }
});

test("buildPlan adapts to children and asthma at Delhi 354", () => {
  const sections = E.buildPlan(stateWith({
    city: "Delhi", aqi: 354, members: { children: true, asthma: true },
  }));
  const morning = sections.find((s) => s.key === "morning").items;
  assert.ok(morning.some((i) => i.title.startsWith("Children:")), "children action expected");
  assert.ok(morning.some((i) => i.title.startsWith("Asthma:")), "asthma action expected");
  assert.ok(morning.some((i) => i.title.includes("no outdoor exertion")), "asthma hard rule expected");
});

test("buildPlan adds the 500+ emergency item above the scale", () => {
  const morning = E.buildPlan(stateWith({ aqi: 550 })).find((s) => s.key === "morning").items;
  assert.ok(morning.some((i) => i.title.includes("500+ Beyond Index")));
});

test("buildPlan keeps a Good day open and easy", () => {
  const morning = E.buildPlan(stateWith({ aqi: 30 })).find((s) => s.key === "morning").items;
  assert.ok(morning.some((i) => i.title.includes("Start with open windows")));
});

test("buildPlan pushes car commuters to metro at high AQI", () => {
  const commute = E.buildPlan(stateWith({ aqi: 354, commute: "car" }))
    .find((s) => s.key === "commute").items;
  assert.ok(commute.some((i) => i.title.includes("Switch today's drive to metro")));
});

test("planAsText renders a complete shareable plan", () => {
  const text = E.planAsText(stateWith({ city: "Delhi", aqi: 354, aqiSource: "live" }), "");
  assert.match(text, /VAYU — YOUR PERSONALISED DAY PLAN/);
  assert.match(text, /Delhi · AQI 354 \(Very Unhealthy/);
  assert.match(text, /Estimated impact: ~46% lower PM2.5 exposure/);
  assert.match(text, /MORNING ROUTINE/);
  const withSummary = E.planAsText(E.createDefaultState(), "hello summary");
  assert.match(withSummary, /hello summary/);
});

// ---------------------------------------------------------------------------
// Symptoms, precautions and doctor triggers
// ---------------------------------------------------------------------------

test("buildSymptomsContent always returns symptoms, precautions and triggers", () => {
  for (let band = 0; band <= 5; band++) {
    const c = E.buildSymptomsContent(band, {});
    assert.ok(c.symptoms.length > 0, `band ${band} needs symptoms`);
    assert.ok(c.precautions.length > 0, `band ${band} needs precautions`);
    assert.equal(c.doctorTriggers.length, 8, "eight doctor triggers expected");
    assert.match(c.disclaimer, /not medical advice/);
  }
});

test("buildSymptomsContent escalates with the band and the profile", () => {
  assert.deepEqual(
    E.buildSymptomsContent(0, {}).symptoms,
    ["None expected — air quality is satisfactory."]
  );
  const severe = E.buildSymptomsContent(5, {});
  assert.ok(severe.symptoms.some((s) => s.includes("Severe breathlessness")));
  const asthma = E.buildSymptomsContent(4, { asthma: true });
  assert.ok(asthma.symptoms.some((s) => s.startsWith("Asthma:")));
  assert.ok(asthma.precautions.some((p) => p.startsWith("Asthma:")));
  const triggers = E.buildSymptomsContent(2, {}).doctorTriggers;
  assert.ok(triggers.includes("Breathlessness at rest."));
  assert.ok(triggers.includes("Lips or fingernails turning blue."));
});

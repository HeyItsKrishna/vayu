"use strict";

/**
 * Tests for the Gemini layer (gemini.js).
 *
 * Covers the prompt the app sends to Gemini 3.5 Flash-Lite (model id,
 * endpoint, grounding rules, exact rule-engine numbers in the slots) and the
 * local fallback summary used when no API key is entered. No network calls.
 * Run with `npm test` (node --test tests/).
 */

const test = require("node:test");
const assert = require("node:assert/strict");

require("../rule-engine.js");
require("../gemini.js");

const E = globalThis.UAQEngine;
const G = globalThis.UAQGemini;

function stateWith(overrides) {
  return Object.assign(E.createDefaultState(), overrides);
}

function promptFor(state) {
  const sections = E.buildPlan(state);
  const stats = E.computeStats(state);
  return G.buildGeminiPrompt(state, sections, stats);
}

// ---------------------------------------------------------------------------
// Prompt construction
// ---------------------------------------------------------------------------

test("buildGeminiPrompt targets gemini-3.5-flash-lite", () => {
  const prompt = promptFor(E.createDefaultState());
  assert.equal(prompt.model, "gemini-3.5-flash-lite");
  assert.equal(G.MODEL_ID, "gemini-3.5-flash-lite");
  assert.match(prompt.endpoint, /gemini-3\.5-flash-lite:generateContent$/);
  assert.match(prompt.endpoint, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\//);
});

test("buildGeminiPrompt grounds Gemini to the rule-engine numbers only", () => {
  const prompt = promptFor(E.createDefaultState());
  assert.match(prompt.systemInstruction, /STRICT GROUNDING RULE/);
  assert.match(prompt.systemInstruction, /Do NOT compute, modify, or invent any AQI numbers/);
  assert.match(prompt.systemInstruction, /Never diagnose medical conditions/);
  assert.match(prompt.userPrompt, /RULE_ENGINE_STATS/);
  assert.match(prompt.userPrompt, /RULE_ENGINE_ACTIONS/);
  assert.match(prompt.userPrompt, /~26% lower PM2\.5 exposure/);
});

test("buildGeminiPrompt slots carry the exact household context", () => {
  const state = stateWith({ city: "Delhi", aqi: 354, aqiSource: "live", livePm25: 158.3, livePm10: 160.2 });
  const prompt = promptFor(state);
  assert.equal(prompt.slots.city, "Delhi");
  assert.equal(prompt.slots.aqi, "354");
  assert.match(prompt.slots.band, /Very Unhealthy/);
  assert.match(prompt.slots.aqiSource, /Open-Meteo CAMS model estimate/);
  assert.match(prompt.userPrompt, /live_pm25\s+= 158\.3/);
  assert.match(prompt.userPrompt, /live_pm10\s+= 160\.2/);
});

test("buildGeminiPrompt labels presets and beyond-index honestly", () => {
  const preset = promptFor(E.createDefaultState());
  assert.match(preset.slots.aqiSource, /indicative late-November preset/);
  const beyond = promptFor(stateWith({ aqi: 550 }));
  assert.match(beyond.slots.aqi, /500\+ \(raw input 550, clamped to Hazardous 401-500\)/);
  const userEntered = promptFor(stateWith({ aqi: 90, aqiSource: "user" }));
  assert.match(userEntered.slots.aqiSource, /entered by the user/);
});

test("buildGeminiPrompt request body is a valid generateContent payload", () => {
  const prompt = promptFor(E.createDefaultState());
  assert.equal(prompt.requestBody.generationConfig.temperature, 0.4);
  assert.equal(prompt.requestBody.generationConfig.maxOutputTokens, 350);
  assert.equal(prompt.requestBody.contents[0].role, "user");
  assert.match(prompt.requestBody.contents[0].parts[0].text, /RULE_ENGINE_STATS/);
  assert.match(prompt.requestBody.system_instruction.parts[0].text, /STRICT GROUNDING RULE/);
});

// ---------------------------------------------------------------------------
// Fallback summary (no API key)
// ---------------------------------------------------------------------------

test("buildFallbackSummary names the city, AQI and band", () => {
  const state = stateWith({ city: "Delhi", aqi: 354 });
  const summary = G.buildFallbackSummary(state, E.buildPlan(state), E.computeStats(state));
  assert.match(summary, /In Delhi, today's AQI of 354/);
  assert.match(summary, /Very Unhealthy/);
  assert.match(summary, /~46% lower PM2\.5 exposure/);
  assert.match(summary, /indicative preset/);
});

test("buildFallbackSummary switches advice by fuel and commute", () => {
  const biomass = stateWith({ fuel: "biomass" });
  const biomassSummary = G.buildFallbackSummary(biomass, E.buildPlan(biomass), E.computeStats(biomass));
  assert.match(biomassSummary, /LPG or induction/);

  const car = stateWith({ commute: "car" });
  const carSummary = G.buildFallbackSummary(car, E.buildPlan(car), E.computeStats(car));
  assert.match(carSummary, /metro\/bus or a carpool/);
  assert.match(carSummary, /kg CO₂ today/);
});

test("buildFallbackSummary labels live readings as model estimates", () => {
  const state = stateWith({ city: "Delhi", aqi: 354, aqiSource: "live" });
  const summary = G.buildFallbackSummary(state, E.buildPlan(state), E.computeStats(state));
  assert.match(summary, /live Open-Meteo CAMS model estimate/);
});

// ---------------------------------------------------------------------------
// generateSummary
// ---------------------------------------------------------------------------

test("generateSummary rejects without an API key", async () => {
  await assert.rejects(
    () => G.generateSummary("", { requestBody: {} }),
    /No Gemini API key provided/
  );
  await assert.rejects(
    () => G.generateSummary("   ", { requestBody: {} }),
    /No Gemini API key provided/
  );
});

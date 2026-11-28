# Problem Alignment — Vayu

How each part of PromptWars Challenge 06 ("Urban Air Quality Assistant")
is answered, and where the evidence lives.

## The challenge, in one line

A GenAI assistant that helps families and communities through winter
smog: low-emission daily routines, indoor-air hacks and sustainable
alternatives, tailored to where they live and how they live — while
clearly explaining the direct impact of their choices.

## Requirement → feature → evidence

| Challenge requirement | How Vayu answers it | Where |
|---|---|---|
| Tailored to where they live | 42-city database with per-city presets; worldwide city search; "Detect my location" (button only, no auto-prompt) picks the nearest of the 42 | `rule-engine.js` (`CITY_DB`, `findNearestCity`), `app.js` |
| Tailored to how they live | Household profile: children under 12, elderly, asthma / respiratory, pregnant, heart condition; commute mode, fuel, home type, purifier ownership | `index.html`, `rule-engine.js` (`memberSummary`, `buildPlan`) |
| Low-emission daily routines | Five-section day plan (morning, commute, midday, evening, night) that moves outdoor time, switches commute mode and shifts chores by AQI band | `rule-engine.js` (`buildPlan` + section builders) |
| Indoor-air hacks | Indoor section with window timing, purifier guidance and DIY options, adapted to home type and purifier ownership | `rule-engine.js`, `index.html` |
| Sustainable alternatives | Metro / walk / cycle alternatives priced against car commute, with the emissions and exposure saving shown | `rule-engine.js` (`computeStats`) |
| Direct impact of choices, explained | Every plan shows PM2.5 avoided, outdoor minutes avoided and cost, computed by the rule engine — never invented | `rule-engine.js` (`computeStats`), `index.html` |
| GenAI that explains, not invents | Gemini 3.5 Flash-Lite writes only the plain-language summary at the top of the plan, from rule-engine numbers passed in the prompt; the exact prompt is shown on the page | `gemini.js` (`buildGeminiPrompt`), `index.html` ("Exact prompt sent to Gemini") |
| Honest data | Live readings are labelled as Open-Meteo CAMS *model estimates*, not sensor readings; presets are labelled indicative; AQI uses the Indian CPCB scale everywhere | `app.js`, `rule-engine.js` (`concentrationToAQI`) |
| Health, handled carefully | Symptoms / precautions / when-to-see-a-doctor card adapts to band + household sensitivities, always with a not-medical-advice disclaimer | `rule-engine.js` (`buildSymptomsContent`) |
| Beyond the scale | AQI above 500 displays as "500+ — Beyond Index" and the plan clamps to the most protective (Hazardous) guidance | `rule-engine.js` (`isBeyond`, `displayAqi`) |

## What is deliberately out of scope

- Live AQI is a CAMS *model estimate*, not a sensor reading — the app
  says so on the page rather than pretending otherwise.
- No voice interface: voice is the direction for the separate
  Build with Google Gemini hackathon, not this challenge.
- The Gemini summary is optional: with no API key the rule-engine
  fallback summary is shown, and the plan is complete without it.

## Verification

- `npm test` — the rule engine, Gemini prompt grounding, plan
  adaptation and symptom content are all unit-tested
  (`tests/rule-engine.test.js`, `tests/gemini.test.js`).
- The live AQI conversion was verified against the real Open-Meteo API
  (Hyderabad PM2.5 38.4 / PM10 39.7 → CPCB AQI 63 Moderate;
  Delhi 158.3 / 160.2 → 329 Very Unhealthy).

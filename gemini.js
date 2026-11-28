(function (global) {
  "use strict";

  var MODEL_ID = "gemini-3.5-flash-lite";
  var ENDPOINT_BASE = "https://generativelanguage.googleapis.com/v1beta/models/" + MODEL_ID + ":generateContent";

  function buildGeminiPrompt(state, planSections, stats) {
    var E = global.UAQEngine;
    var bandIdx = E.bandFor(state.aqi);
    var band = E.BANDS[bandIdx];
    var beyond = E.isBeyond(state.aqi);

    var systemInstruction = [
      "You are a family air-quality coach helping households navigate winter smog using the Indian CPCB AQI scale.",
      "Write a concise, plain-language personalised plan summary (around 130–170 words) covering: (1) today's risk level for this household, (2) the single biggest exposure cut and morning-to-night priority, and (3) the commute or cooking switch that matters most.",
      "STRICT GROUNDING RULE: The rule engine computes every number. Do NOT compute, modify, or invent any AQI numbers, percentages, CO2 amounts, or durations — cite ONLY the exact numbers provided in RULE_ENGINE_STATS and RULE_ENGINE_ACTIONS below.",
      "SAFETY & HONESTY RULES: Never diagnose medical conditions. If asthma or heart sensitivity is present, include a calm reminder to keep medication ready and consult a doctor if symptoms worsen. Always state whether the AQI is user-entered, an indicative preset, or a live Open-Meteo CAMS model estimate, and describe all impact figures as planning estimates."
    ].join("\n");

    var actionLines = planSections.map(function (sec) {
      var items = sec.items.map(function (it) {
        return "    - " + it.title + " [" + it.impact + "]";
      }).join("\n");
      return "  " + sec.title + " (" + sec.when + "):\n" + items;
    }).join("\n");

    var aqiSourceLabel;
    if (state.aqiSource === "live") {
      aqiSourceLabel = "Live — Open-Meteo CAMS model estimate (not a ground-station sensor reading)";
    } else if (state.aqiSource === "preset") {
      aqiSourceLabel = "indicative late-November preset (not a live reading)";
    } else {
      aqiSourceLabel = "entered by the user";
    }

    var slots = {
      city: state.city,
      aqi: E.displayAqi(state.aqi) + (beyond ? " (raw input " + state.aqi + ", clamped to Hazardous 401-500)" : ""),
      band: band.name + " (" + band.cpcbName + ", " + band.min + "–" + band.max + ")",
      aqiSource: aqiSourceLabel,
      household: E.memberSummary(state.members),
      commute: E.COMMUTE_LABELS[state.commute],
      fuel: E.FUEL_LABELS[state.fuel],
      home: E.HOME_LABELS[state.home],
      purifier: state.purifier === "yes" ? "Yes (available)" : "No (suggest no-cost clean room)",
      statsSummary: "~" + stats.exposure + "% lower PM2.5 exposure; " +
        (stats.co2 > 0 ? "~" + stats.co2.toFixed(1) + " kg CO2 saved" : "0 kg extra commute CO2") +
        "; " + (stats.outdoor > 0 ? "~" + stats.outdoor + " min high-exposure outdoor time avoided" : "0 min outdoor restriction needed")
    };

    var liveConcentrations = "";
    if (state.aqiSource === "live" && state.livePm25 != null && state.livePm10 != null) {
      liveConcentrations = "\n  live_pm25       = " + state.livePm25.toFixed(1) + " µg/m³" +
        "\n  live_pm10       = " + state.livePm10.toFixed(1) + " µg/m³";
    }

    var userPrompt = [
      "HOUSEHOLD_CONTEXT (Indian CPCB scale):",
      "  city            = " + slots.city,
      "  aqi_today       = " + slots.aqi,
      "  cpcb_band       = " + slots.band,
      "  aqi_source      = " + slots.aqiSource,
      liveConcentrations ? liveConcentrations : null,
      "  household       = " + slots.household,
      "  commute         = " + slots.commute,
      "  cooking_fuel    = " + slots.fuel,
      "  home_type       = " + slots.home,
      "  air_purifier    = " + slots.purifier,
      "",
      "RULE_ENGINE_STATS (computed by rule engine — use these exact numbers only):",
      "  " + slots.statsSummary,
      "",
      "RULE_ENGINE_ACTIONS (computed by rule engine):",
      actionLines,
      "",
      "TASK: Write the plain-language personalised day plan summary for this family now."
    ].filter(function (l) { return l !== null; }).join("\n");

    var requestBody = {
      system_instruction: {
        parts: [{ text: systemInstruction }]
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userPrompt }]
        }
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: 350
      }
    };

    return {
      model: MODEL_ID,
      endpoint: ENDPOINT_BASE,
      systemInstruction: systemInstruction,
      userPrompt: userPrompt,
      slots: slots,
      requestBody: requestBody
    };
  }

  function buildFallbackSummary(state, _planSections, stats) {
    var E = global.UAQEngine;
    var bandIdx = E.bandFor(state.aqi);
    var band = E.BANDS[bandIdx];
    var beyond = E.isBeyond(state.aqi);
    var sourcePhrase;
    if (state.aqiSource === "live") {
      sourcePhrase = "a live Open-Meteo CAMS model estimate (not a ground-station sensor reading)";
    } else if (state.aqiSource === "preset") {
      sourcePhrase = "an indicative preset (not a live sensor reading)";
    } else {
      sourcePhrase = "a user-entered AQI reading";
    }

    var lead = "In " + state.city + ", today's AQI of " + E.displayAqi(state.aqi) + " (" + sourcePhrase + ") falls in the " +
      (beyond ? "500+ — Beyond Index range, clamped to " : "") + band.name + " (" + band.cpcbName + ") band on the Indian CPCB scale. ";

    var priority;
    if (bandIdx <= 1) {
      priority = "Air quality supports normal outdoor routines for " + E.memberSummary(state.members) + ", while keeping ventilation steady and avoiding indoor smoke.";
    } else if (bandIdx === 2) {
      priority = "For " + E.memberSummary(state.members) + ", shift walks and outdoor play to mid-morning after 9:30 am, keep road-facing windows closed at rush hours, and wrap errands before 6:30 pm.";
    } else {
      priority = "For " + E.memberSummary(state.members) + ", keep exercise and children's play indoors, wear a well-fitted N95/KN95 for essential trips, and turn one sealed bedroom into a clean-air zone" +
        (state.purifier === "yes" ? " with your air purifier running." : " using a rolled towel at the door gap and daily wet-mopping.");
    }

    var switchLine = "";
    if (state.fuel === "biomass" || state.fuel === "kerosene") {
      switchLine = " Your highest-impact indoor step is venting cooking smoke aggressively today and planning a permanent switch from " + E.FUEL_LABELS[state.fuel] + " to LPG or induction.";
    } else if (state.commute === "car") {
      switchLine = " Switching your 12 km round-trip car commute to metro/bus or a carpool is estimated to save ~" + stats.co2.toFixed(1) + " kg CO₂ today while trimming roadside smog.";
    } else if (state.commute === "bike" || state.commute === "auto" || state.commute === "walk") {
      switchLine = " On your " + E.COMMUTE_LABELS[state.commute] + " commute, shifting to metro/bus or quieter inner streets reduces peak tailpipe inhalation.";
    } else {
      switchLine = " Your low-emission " + E.COMMUTE_LABELS[state.commute] + " and " + E.FUEL_LABELS[state.fuel] + " setup already avoids extra combustion smoke.";
    }

    var estimateLine = " Overall planning estimate from the rule engine: ~" + stats.exposure + "% lower PM2.5 exposure and " +
      (stats.outdoor > 0 ? "~" + stats.outdoor + " high-exposure outdoor minutes avoided" : "no outdoor time cut required") + ".";

    return lead + priority + switchLine + estimateLine;
  }

  function generateSummary(apiKey, promptObj, signal) {
    var key = (apiKey || "").trim();
    if (!key) {
      return Promise.reject(new Error("No Gemini API key provided."));
    }
    var url = ENDPOINT_BASE + "?key=" + encodeURIComponent(key);
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(promptObj.requestBody),
      signal: signal
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          var errMsg = (data && data.error && data.error.message) ? data.error.message : ("HTTP " + res.status);
          throw new Error(errMsg);
        }
        var text = data &&
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts &&
          data.candidates[0].content.parts.map(function (p) { return p.text || ""; }).join("").trim();
        if (!text) {
          throw new Error("Gemini 3.5 Flash-Lite returned an empty response.");
        }
        return text;
      });
    });
  }

  global.UAQGemini = {
    MODEL_ID: MODEL_ID,
    ENDPOINT_BASE: ENDPOINT_BASE,
    buildGeminiPrompt: buildGeminiPrompt,
    buildFallbackSummary: buildFallbackSummary,
    generateSummary: generateSummary
  };
})(typeof window !== "undefined" ? window : globalThis);

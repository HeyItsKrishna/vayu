(function () {
  "use strict";

  const E = window.UAQEngine;
  const G = window.UAQGemini;
  const state = E.createDefaultState();
  const SESSION_KEY = "uaq_gemini_api_key";
  let currentSummaryText = "";
  let activeController = null;

  /* V2: live AQI cache — at most one fetch per city per session unless refresh pressed */
  const liveAqiCache = {};
  const OPEN_METEO_BASE = "https://air-quality-api.open-meteo.com/v1/air-quality";

  const ICONS = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    route: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M9 19h6.5a2.5 2.5 0 0 0 0-5h-7a2.5 2.5 0 0 1 0-5H15"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M9 21v-6h6v6"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 4 13c0-4 3-8 8-9 3.5-.7 7 0 7 0s-.3 4.5-1.5 8c-1.4 4-4 8-6.5 8z"/><path d="M4 21c4-6 8-9 12-11"/></svg>'
  };

  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getSavedKey() {
    try {
      return (sessionStorage.getItem(SESSION_KEY) || "").trim();
    } catch (_e) {
      return "";
    }
  }

  function setSavedKey(k) {
    try {
      if (k) sessionStorage.setItem(SESSION_KEY, k);
      else sessionStorage.removeItem(SESSION_KEY);
    } catch (_e) { /* ignore storage restrictions */ }
  }

  /* Keep the AQI slider (capped at 500) and number box in sync with state. */
  function syncAqiInputs() {
    $("aqiRange").value = Math.min(state.aqi, 500);
    $("aqiNumber").value = state.aqi;
  }

  /* Offer switching back to the cached live reading after a manual override. */
  function showUseLiveBtnIfAvailable() {
    if (state.liveAqi != null) {
      $("useLiveBtn").hidden = false;
    }
  }

  /* Forget the cached live reading (e.g. when another city is picked). */
  function resetLiveState() {
    state.liveAqi = null;
    state.livePm25 = null;
    state.livePm10 = null;
    state.liveUpdatedAt = null;
  }

  function applyTheme(idx) {
    const dark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const t = dark ? E.THEMES[idx].dark : E.THEMES[idx].light;
    const r = document.documentElement.style;
    r.setProperty("--band", t.band);
    r.setProperty("--band-strong", t.strong);
    r.setProperty("--band-soft", t.soft);
    r.setProperty("--accent-soft", t.soft);
    r.setProperty("--band-tint-1", t.tint1);
    r.setProperty("--band-tint-2", t.tint2);
    r.setProperty("--accent", t.band);
    r.setProperty("--bg", t.page);
    r.setProperty("--on-band", t.onBand);
    r.setProperty("--surface-2", t.soft);
    document.body.setAttribute("data-band", E.BANDS[idx].name);
  }

  function renderLegend() {
    const legend = $("aqiLegend");
    if (!legend) return;
    legend.innerHTML = E.BANDS.map(function (b) {
      return '<span class="legend-chip"><i style="background:' + b.color + '"></i>' + b.min + "–" + b.max + " " + b.name + "</span>";
    }).join("") + '<span class="legend-chip"><i style="background:#EA4335"></i>500+ Beyond Index</span>';
  }

  /** Render the band card, guidance, table and theme for the current AQI. */
  function renderBand() {
    const idx = E.bandFor(state.aqi);
    const band = E.BANDS[idx];
    const beyond = E.isBeyond(state.aqi);
    applyTheme(idx);

    $("bandNum").textContent = E.displayAqi(state.aqi);
    $("bandName").textContent = beyond ? "500+ — Beyond Index" : band.name;

    let sourceLabel;
    if (state.aqiSource === "live") {
      sourceLabel = " · Live — Open-Meteo model estimate" +
        (state.liveUpdatedAt ? ", updated " + state.liveUpdatedAt : "");
    } else if (state.aqiSource === "preset") {
      sourceLabel = " · indicative preset, not a live reading";
    } else {
      sourceLabel = " · AQI entered by you";
    }
    $("bandCity").textContent = state.city + sourceLabel +
      (beyond ? " · raw input " + state.aqi + " clamped to Hazardous (401–500)" : "");
    $("bandDesc").textContent = beyond
      ? "This reading is above the 500 Indian CPCB scale cap. No new band exists above 500 — the Hazardous (401–500) band applies at its most protective."
      : band.desc;
    $("beyondNote").hidden = !beyond;

    const cc = $("currentCityName");
    if (cc) cc.textContent = state.city;

    const bn = $("bandNum");
    bn.classList.remove("pop");
    void bn.offsetWidth;
    bn.classList.add("pop");

    $("bandGuidance").innerHTML = band.guidance.map(function (g) {
      return "<li>" + escapeHtml(g) + "</li>";
    }).join("");

    $("bandTable").innerHTML = E.BANDS.map(function (b, i) {
      return '<tr class="' + (i === idx ? "current" : "") + '"><td><span class="swatch" style="background:' + b.color + '"></span>' + escapeHtml(b.name) + ' <span style="color:var(--muted);font-weight:500;">(' + escapeHtml(b.cpcbName) + ')</span></td><td style="text-align:right">' + b.min + "–" + b.max + "</td></tr>";
    }).join("");
  }

  function getExactPromptText(promptObj) {
    return "MODEL: " + promptObj.model + "\n" +
      "ENDPOINT: " + promptObj.endpoint + "\n\n" +
      "SYSTEM_INSTRUCTION:\n" + promptObj.systemInstruction + "\n\n" +
      "USER_PROMPT:\n" + promptObj.userPrompt;
  }

  function renderPrompt() {
    const sections = E.buildPlan(state);
    const stats = E.computeStats(state);
    const promptObj = G.buildGeminiPrompt(state, sections, stats);

    const raw = getExactPromptText(promptObj);
    let escaped = escapeHtml(raw);
    Object.keys(promptObj.slots).forEach(function (k) {
      const val = escapeHtml(promptObj.slots[k]);
      if (val) {
        escaped = escaped.replace(val, '<span class="slot">' + val + "</span>");
      }
    });
    $("promptPreview").innerHTML = escaped;
    return { sections: sections, stats: stats, promptObj: promptObj };
  }

  function runGeminiLayer(sections, stats, promptObj, triggerLive) {
    const box = $("geminiBox");
    const statusEl = $("geminiStatus");
    const summaryEl = $("geminiSummary");
    const clearBtn = $("geminiClearBtn");
    const keyInput = $("geminiKeyInput");

    box.hidden = false;
    const apiKey = (keyInput.value || getSavedKey()).trim();
    clearBtn.hidden = !apiKey;

    const fallback = G.buildFallbackSummary(state, sections, stats);

    if (!apiKey || !triggerLive) {
      currentSummaryText = fallback;
      summaryEl.textContent = fallback;
      statusEl.textContent = apiKey
        ? "Rule-engine summary shown · tap \"Write with Gemini 3.5 Flash-Lite\" to refresh with live API"
        : "Rule-engine fallback (enter optional Gemini API key for live Gemini 3.5 Flash-Lite)";
      return;
    }

    setSavedKey(apiKey);
    if (activeController) {
      activeController.abort();
    }
    activeController = typeof AbortController !== "undefined" ? new AbortController() : null;

    statusEl.textContent = "Calling gemini-3.5-flash-lite…";
    summaryEl.textContent = fallback;

    G.generateSummary(apiKey, promptObj, activeController ? activeController.signal : undefined)
      .then(function (aiText) {
        currentSummaryText = aiText;
        summaryEl.textContent = aiText;
        statusEl.textContent = "Generated live by Gemini 3.5 Flash-Lite (grounded to rule-engine numbers)";
      })
      .catch(function (err) {
        if (err && err.name === "AbortError") return;
        currentSummaryText = fallback;
        summaryEl.textContent = fallback;
        statusEl.textContent = "Gemini 3.5 Flash-Lite unavailable (" + (err && err.message ? err.message : "error") + ") — showing rule-engine fallback";
      });
  }

  /* V2: render symptoms card */
  function renderSymptoms() {
    const card = $("symptomsCard");
    if (!state.planGenerated) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const idx = E.bandFor(state.aqi);
    const content = E.buildSymptomsContent(idx, state.members);

    $("symptomsList").innerHTML = content.symptoms.map(function (s) {
      return "<li>" + escapeHtml(s) + "</li>";
    }).join("");
    $("precautionsList").innerHTML = content.precautions.map(function (s) {
      return "<li>" + escapeHtml(s) + "</li>";
    }).join("");
    $("doctorList").innerHTML = content.doctorTriggers.map(function (s) {
      return "<li>" + escapeHtml(s) + "</li>";
    }).join("");
    $("symptomsDisclaimer").textContent = content.disclaimer;
    $("symptomsMeta").textContent = state.city + " · AQI " + E.displayAqi(state.aqi) + " · " +
      E.BANDS[idx].name + " · " + E.memberSummary(state.members) + ".";
  }

  /**
   * Render the full plan, stats and symptoms. When triggerGeminiLive is
   * true and an API key is saved, the summary is refreshed from Gemini.
   */
  function renderPlan(triggerGeminiLive) {
    const built = renderPrompt();
    const sections = built.sections;
    const stats = built.stats;
    const promptObj = built.promptObj;

    const html = sections.map(function (sec) {
      const items = sec.items.map(function (it) {
        return '<div class="plan-item"><div><h4>' + escapeHtml(it.title) + "</h4><p>" + escapeHtml(it.desc) + "</p>" +
          (it.why ? '<span class="why">Why it works: ' + escapeHtml(it.why) + "</span>" : "") +
          '</div><span class="impact' + (it.neutral ? " neutral" : "") + '">' + escapeHtml(it.impact) + "</span></div>";
      }).join("");
      return '<div class="plan-section"><div class="plan-sec-head"><div class="plan-sec-icon">' + ICONS[sec.icon] +
        "</div><div><h3>" + escapeHtml(sec.title) + '</h3><span class="when">' + escapeHtml(sec.when) + "</span></div></div>" +
        '<div class="plan-items">' + items + "</div></div>";
    }).join("");

    $("planBody").innerHTML = html;

    $("statsRow").hidden = false;
    $("statExposure").textContent = "~" + stats.exposure + "%";
    $("statCo2").textContent = stats.co2 > 0 ? "~" + stats.co2.toFixed(1) + " kg" : "0 kg";
    $("statOutdoor").textContent = stats.outdoor > 0 ? "~" + stats.outdoor + " min" : "None needed";

    $("planMeta").textContent = state.city + " · AQI " + E.displayAqi(state.aqi) + " (" + E.bandLabel(state.aqi) + ") · " +
      E.memberSummary(state.members) + " · " + E.COMMUTE_LABELS[state.commute] + " · " + E.FUEL_LABELS[state.fuel] + " · " + E.HOME_LABELS[state.home] + ".";
    $("planActions").hidden = false;
    state.planGenerated = true;

    runGeminiLayer(sections, stats, promptObj, !!triggerGeminiLive);
    renderSymptoms();
  }

  function refresh() {
    renderBand();
    renderPrompt();
    if (state.planGenerated) {
      renderPlan(false);
    }
    renderSymptoms();
  }

  /* ================= V2: Live AQI from Open-Meteo ================= */
  function showLiveBar(aqi, pm25, pm10, timeStr) {
    $("liveAqiBar").hidden = false;
    $("liveAqiVal").textContent = "CPCB AQI " + aqi;
    $("livePmDetail").textContent = "PM2.5: " + pm25.toFixed(1) + " µg/m³ · PM10: " + pm10.toFixed(1) + " µg/m³";
    $("liveTime").textContent = "Updated " + timeStr;
  }

  function hideLiveBar() {
    $("liveAqiBar").hidden = true;
  }

  function applyLiveAqi(aqi, pm25, pm10, timeStr) {
    state.liveAqi = aqi;
    state.livePm25 = pm25;
    state.livePm10 = pm10;
    state.liveUpdatedAt = timeStr;
    state.aqi = aqi;
    state.aqiSource = "live";
    syncAqiInputs();
    $("useLiveBtn").hidden = true;
    showLiveBar(aqi, pm25, pm10, timeStr);
    refresh();
  }

  /**
   * Fetch the live CPCB AQI for a city from Open-Meteo (CAMS model estimate).
   * At most one fetch per city per session unless bypassCache is set.
   * On failure, falls back to the city's indicative preset.
   */
  function fetchLiveAqi(cityName, bypassCache) {
    const cityObj = E.CITY_DB.find(function (c) { return c.name === cityName; });
    if (!cityObj) return;

    if (!bypassCache && liveAqiCache[cityName]) {
      const cached = liveAqiCache[cityName];
      applyLiveAqi(cached.aqi, cached.pm25, cached.pm10, cached.time);
      return;
    }

    const url = OPEN_METEO_BASE +
      "?latitude=" + cityObj.lat +
      "&longitude=" + cityObj.lon +
      "&current=pm2_5,pm10";

    fetch(url)
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || !data.current || data.current.pm2_5 == null || data.current.pm10 == null) {
          throw new Error("Missing data");
        }
        const pm25 = data.current.pm2_5;
        const pm10 = data.current.pm10;
        const aqi = E.concentrationToAQI(pm25, pm10);
        const now = new Date();
        const timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");

        liveAqiCache[cityName] = { aqi: aqi, pm25: pm25, pm10: pm10, time: timeStr };
        applyLiveAqi(aqi, pm25, pm10, timeStr);
      })
      .catch(function () {
        /* Fallback: use preset, label as preset */
        hideLiveBar();
        if (state.aqiSource === "live") {
          state.aqiSource = "preset";
          state.aqi = cityObj.preset;
          syncAqiInputs();
          refresh();
        }
      });
  }

  $("refreshLiveBtn").addEventListener("click", function () {
    fetchLiveAqi(state.city, true);
  });

  $("useLiveBtn").addEventListener("click", function () {
    if (state.liveAqi != null) {
      applyLiveAqi(state.liveAqi, state.livePm25, state.livePm10, state.liveUpdatedAt);
    }
  });

  /* ================= Quick-Pick Cities ================= */
  const cityRow = $("cityRow");
  E.QUICK_CITIES.forEach(function (c) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pill";
    b.textContent = c.name;
    const sub = document.createElement("span");
    sub.className = "pill-sub";
    sub.textContent = "AQI ~" + c.preset;
    b.appendChild(sub);
    b.setAttribute("aria-pressed", c.name === state.city ? "true" : "false");
    b.addEventListener("click", function () {
      selectCity(c);
    });
    cityRow.appendChild(b);
  });

  function syncQuickChips() {
    Array.prototype.forEach.call(cityRow.children, function (el, idx) {
      const cityObj = E.QUICK_CITIES[idx];
      el.setAttribute("aria-pressed", cityObj && cityObj.name === state.city ? "true" : "false");
    });
  }

  function selectCity(c) {
    state.city = c.name;
    state.aqi = c.preset;
    state.aqiSource = "preset";
    resetLiveState();
    syncAqiInputs();
    $("citySearch").value = c.name;
    $("citySuggest").hidden = true;
    $("cityNotFound").hidden = true;
    $("citySearch").setAttribute("aria-expanded", "false");
    $("presetCityName").textContent = c.name;
    syncQuickChips();
    hideLiveBar();
    refresh();
    /* V2: auto-fetch live AQI on city select */
    fetchLiveAqi(c.name, false);
  }

  $("presetBtn").addEventListener("click", function () {
    const found = E.CITY_DB.find(function (x) { return x.name === state.city; }) || E.QUICK_CITIES[0];
    state.aqi = found.preset;
    state.aqiSource = "preset";
    syncAqiInputs();
    showUseLiveBtnIfAvailable();
    refresh();
  });

  /* Slider drag: update the number, band colour and theme only. The full
     plan / prompt / symptoms re-render runs once on release (change), so the
     page does not reflow and jump up and down while dragging. */
  function previewAqi(v) {
    let num = Math.round(Number(v));
    if (isNaN(num)) return;
    num = Math.max(0, Math.min(999, num));
    state.aqi = num;
    state.aqiSource = "user";
    syncAqiInputs();
    showUseLiveBtnIfAvailable();
    renderBand();
  }

  function setAqi(v, source) {
    let num = Math.round(Number(v));
    if (isNaN(num)) return;
    num = Math.max(0, Math.min(999, num));
    state.aqi = num;
    state.aqiSource = source;
    syncAqiInputs();
    if (source === "user") showUseLiveBtnIfAvailable();
    refresh();
  }
  $("aqiRange").addEventListener("input", function () { previewAqi(this.value); });
  $("aqiRange").addEventListener("change", function () { setAqi(this.value, "user"); });
  $("aqiNumber").addEventListener("change", function () { setAqi(this.value, "user"); });
  $("aqiNumber").addEventListener("input", function () {
    if (this.value !== "") previewAqi(this.value);
  });

  Array.prototype.forEach.call(document.querySelectorAll("#memberRow .pill"), function (b) {
    b.addEventListener("click", function () {
      const key = b.getAttribute("data-member");
      const on = b.getAttribute("aria-pressed") !== "true";
      b.setAttribute("aria-pressed", on ? "true" : "false");
      state.members[key] = on;
      refresh();
    });
  });

  $("commuteSel").addEventListener("change", function () { state.commute = this.value; refresh(); });
  $("fuelSel").addEventListener("change", function () { state.fuel = this.value; refresh(); });
  $("homeSel").addEventListener("change", function () { state.home = this.value; refresh(); });
  $("purifierSel").addEventListener("change", function () { state.purifier = this.value; refresh(); });

  $("profileForm").addEventListener("submit", function (e) {
    e.preventDefault();
    const hasKey = !!($("geminiKeyInput").value || getSavedKey()).trim();
    renderPlan(hasKey);
    $("planCard").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  /* Gemini 3.5 Flash-Lite controls */
  const savedKey = getSavedKey();
  if (savedKey) {
    $("geminiKeyInput").value = savedKey;
    $("geminiClearBtn").hidden = false;
  }

  $("geminiRunBtn").addEventListener("click", function () {
    const k = $("geminiKeyInput").value.trim();
    if (!k) {
      $("geminiStatus").textContent = "Paste a Gemini API key first to call gemini-3.5-flash-lite live.";
      $("geminiKeyInput").focus();
      return;
    }
    setSavedKey(k);
    renderPlan(true);
  });

  $("geminiClearBtn").addEventListener("click", function () {
    $("geminiKeyInput").value = "";
    setSavedKey("");
    $("geminiClearBtn").hidden = true;
    renderPlan(false);
  });

  $("copyPromptBtn").addEventListener("click", function () {
    const built = renderPrompt();
    const exact = getExactPromptText(built.promptObj);
    const done = function () {
      $("copyPromptBtn").textContent = "Copied ✓";
      setTimeout(function () { $("copyPromptBtn").textContent = "Copy prompt"; }, 2000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(exact).then(done, done);
    } else {
      done();
    }
  });

  $("downloadBtn").addEventListener("click", function () {
    const blob = new Blob([E.planAsText(state, currentSummaryText)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "vayu-plan-" + state.city.toLowerCase().replace(/\s+/g, "-") + "-aqi" + state.aqi + ".txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  });

  $("copyBtn").addEventListener("click", function () {
    const done = function () {
      $("copyMsg").textContent = "Plan copied to clipboard.";
      $("copyBtn").textContent = "Copied ✓";
      setTimeout(function () { $("copyBtn").textContent = "Copy plan text"; }, 2200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(E.planAsText(state, currentSummaryText)).then(done, done);
    } else {
      done();
    }
  });

  if (window.matchMedia) {
    const schemeWatcher = window.matchMedia("(prefers-color-scheme: dark)");
    if (schemeWatcher.addEventListener) {
      schemeWatcher.addEventListener("change", function () { applyTheme(E.bandFor(state.aqi)); });
    }
  }

  /* Click ripple only — no cursor follower, no orb */
  (function () {
    const reduceMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    document.addEventListener("pointerdown", function (e) {
      if (reduceMotion && reduceMotion.matches) return;
      if (typeof e.button === "number" && e.button !== 0) return;
      const ripple = document.createElement("span");
      ripple.className = "click-ripple";
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.borderColor = E.BANDS[E.bandFor(state.aqi)].color;
      ripple.style.left = e.clientX + "px";
      ripple.style.top = e.clientY + "px";
      document.body.appendChild(ripple);
      setTimeout(function () {
        if (ripple.parentNode) ripple.parentNode.removeChild(ripple);
      }, 560);
    }, { passive: true });
  })();

  /* ================= V2: Geolocation Detector ================= */
  $("detectBtn").addEventListener("click", function () {
    const geoResult = $("geoResult");
    if (!navigator.geolocation) {
      geoResult.hidden = false;
      geoResult.textContent = "Location unavailable \u2014 showing Hyderabad";
      return;
    }
    geoResult.hidden = false;
    geoResult.textContent = "Detecting location\u2026";
    navigator.geolocation.getCurrentPosition(
      function (pos) {
        const result = E.findNearestCity(pos.coords.latitude, pos.coords.longitude);
        if (result.city) {
          geoResult.textContent = "Nearest city in directory: " + result.city.name + " (" + result.distKm + " km away)";
          selectCity(result.city);
        } else {
          geoResult.textContent = "Location unavailable \u2014 showing Hyderabad";
        }
      },
      function () {
        geoResult.textContent = "Location unavailable \u2014 showing Hyderabad";
      },
      { timeout: 8000 }
    );
  });

  /* ================= City Search (42 Cities) ================= */
  (function () {
    const input = $("citySearch");
    const box = $("citySuggest");
    const notFound = $("cityNotFound");
    let activeIdx = -1;
    let currentMatches = [];

    function closeBox() {
      box.hidden = true;
      input.setAttribute("aria-expanded", "false");
      activeIdx = -1;
    }

    function renderSuggestions() {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        closeBox();
        notFound.hidden = true;
        return;
      }
      currentMatches = E.CITY_DB.filter(function (c) {
        return c.name.toLowerCase().indexOf(q) !== -1 || c.region.toLowerCase().indexOf(q) !== -1;
      }).slice(0, 8);

      if (!currentMatches.length) {
        closeBox();
        notFound.hidden = false;
        return;
      }
      notFound.hidden = true;
      activeIdx = -1;
      box.innerHTML = currentMatches.map(function (c, i) {
        const b = E.BANDS[E.bandFor(c.preset)];
        const meta = c.region + " · " + b.name;
        return '<button type="button" role="option" data-idx="' + i + '"><span class="s-dot" style="background:' + b.color + '"></span><span><span class="s-name">' + escapeHtml(c.name) + '</span><br><span class="s-meta">' + escapeHtml(meta) + '</span></span><span class="s-aqi">AQI ~' + c.preset + "</span></button>";
      }).join("");

      Array.prototype.forEach.call(box.querySelectorAll("button"), function (btn) {
        btn.addEventListener("click", function () {
          selectCity(currentMatches[Number(btn.getAttribute("data-idx"))]);
        });
      });
      box.hidden = false;
      input.setAttribute("aria-expanded", "true");
    }

    input.addEventListener("input", renderSuggestions);
    input.addEventListener("focus", function () { if (input.value.trim()) renderSuggestions(); });
    input.addEventListener("keydown", function (e) {
      const btns = box.querySelectorAll("button");
      if (e.key === "Escape") { closeBox(); return; }
      if (box.hidden || !btns.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        activeIdx = e.key === "ArrowDown" ? Math.min(activeIdx + 1, btns.length - 1) : Math.max(activeIdx - 1, 0);
        Array.prototype.forEach.call(btns, function (b, i) {
          b.classList.toggle("active", i === activeIdx);
        });
      } else if (e.key === "Enter" && activeIdx >= 0 && currentMatches[activeIdx]) {
        e.preventDefault();
        selectCity(currentMatches[activeIdx]);
      }
    });
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".search-wrap")) closeBox();
    });
  })();

  /* Ticker content */
  (function () {
    const names = E.BANDS.map(function (b) { return b.name; }).join("  ✦  ");
    const half = "<span>" + names + "  ✦  VAYU  ✦  INDIAN CPCB SCALE  ✦  500+ BEYOND INDEX  ✦  </span>";
    $("tickerTrack").innerHTML = half + half;
  })();

  /* Initial render */
  renderLegend();
  renderBand();
  renderPrompt();
  /* V2: auto-fetch live AQI for default city on load */
  fetchLiveAqi(state.city, false);
})();

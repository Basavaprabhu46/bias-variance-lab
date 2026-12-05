/* UI state, text updates, and interaction wiring. */
(function () {
  "use strict";

  const D = window.BVDATA;
  const M = window.BVMODEL;
  const C = window.BVCHARTS;
  const $ = (sel, root) => (root || document).querySelector(sel);

  const state = {
    exampleId: "house",
    ex: null,
    sampleIndex: 0,
    train: [],
    test: [],
    degree: 2,
    tool: "move",
    model: "auto",
    fit: null,
    drawn: null,
    showTruth: true,
    showGhosts: false,
    sim: null,
    ghostData: null,
    hoverPoint: null,
    hoverKind: null,
    dragPoint: null,
    preview: [],
    hoverDegree: null,
    markerDisplay: 2,
    markerRaf: 0,
  };

  const els = {};
  const simCache = new Map();
  const ghostCache = new Map();
  let dragState = null;
  let drawStroke = null;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const HINTS = {
    move: "Drag any point. Training points refit the curve; test points grade it.",
    add: "Click to add a training point. <strong>Shift-click</strong> adds a test point.",
    draw: "Drag across the plot to draw your line. Changing the degree brings the auto-fit back.",
  };

  function fmt1(v) {
    return Number.isFinite(v) ? v.toFixed(1) : "—";
  }

  function getSimulation(ex) {
    if (simCache.has(ex.id)) return simCache.get(ex.id);
    const sim = M.simulate(ex);
    simCache.set(ex.id, sim);
    return sim;
  }

  function getGhosts(ex, degree) {
    const key = ex.id + "-" + degree;
    if (ghostCache.has(key)) return ghostCache.get(key);
    const data = M.ghostFits(ex, degree, 24);
    ghostCache.set(key, data);
    return data;
  }

  function cacheEls() {
    els.storyTabs = $("#storyTabs");
    els.plotTitle = $("#plotTitle");
    els.plotBlurb = $("#plotBlurb");
    els.plotLegend = $("#plotLegend");
    els.toolHint = $("#toolHint");
    els.tools = Array.from(document.querySelectorAll(".tool"));
    els.showTruth = $("#showTruth");
    els.showGhosts = $("#showGhosts");
    els.newSample = $("#newSample");
    els.reset = $("#reset");
    els.degree = $("#degree");
    els.degreeLabel = $("#degreeLabel");
    els.sliderTicks = $("#sliderTicks");
    els.modelControl = $(".model-control");
    els.drawingBadge = $("#drawingBadge");
    els.clearDrawing = $("#clearDrawing");
    els.plot = $("#plot");
    els.plotTooltip = $("#plotTooltip");
    els.curve = $("#curve");
    els.curveTooltip = $("#curveTooltip");
    els.trainValue = $("#trainValue");
    els.trainNote = $("#trainNote");
    els.testValue = $("#testValue");
    els.testNote = $("#testNote");
    els.verdict = $("#verdict");
    els.verdictNote = $("#verdictNote");
    els.expect = $(".stat.diagnosis .expect");
    els.sigmaValue = $("#sigmaValue");
    els.eqTest = $("#eqTest");
    els.eqBias = $("#eqBias");
    els.eqVar = $("#eqVar");
    els.eqNoise = $("#eqNoise");
    els.segBias = $("#segBias");
    els.segVar = $("#segVar");
    els.segNoise = $("#segNoise");
    els.shareBias = $("#shareBias");
    els.shareVar = $("#shareVar");
    els.shareNoise = $("#shareNoise");
    els.insight = $("#insight");
    els.simNote = $("#simNote");
    els.tradeoffSub = $("#tradeoffSub");
    els.curveSub = $("#curveSub");
    els.curveNote = $("#curveNote");
    els.live = $("#live");
  }

  function buildSliderTicks() {
    let html = "";
    const last = BVMODEL.MAX_DEG - 1;
    for (let d = 1; d <= BVMODEL.MAX_DEG; d++) {
      const f = (d - 1) / last;
      const pct = (f * 100).toFixed(4);
      const off = (f * 16).toFixed(4);
      html +=
        '<span style="left:calc(8px + ' + pct + "% - " + off + 'px)">' + d + "</span>";
    }
    els.sliderTicks.innerHTML = html;
  }

  function buildTabs() {
    const frag = document.createDocumentFragment();
    D.examples.forEach((ex, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "story-tab reveal";
      btn.dataset.id = ex.id;
      btn.setAttribute("aria-pressed", "false");
      btn.style.setProperty("--tab-delay", i * 55 + "ms");
      btn.innerHTML =
        '<svg class="story-spark" viewBox="0 0 62 30" aria-hidden="true"><path d="' +
        D.sparkPath(ex, 62, 30) +
        '"/></svg><span><span class="story-name">' +
        ex.name +
        '</span><span class="story-sub">' +
        ex.sub +
        "</span></span>";
      btn.addEventListener("click", () => selectExample(ex.id));
      frag.appendChild(btn);
    });
    els.storyTabs.appendChild(frag);
  }

  function updateTabs() {
    Array.from(els.storyTabs.children).forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.id === state.exampleId ? "true" : "false");
    });
  }

  function refit() {
    if (!state.ex) return;
    state.fit = M.makeFit(state.train, state.degree, state.ex);
  }

  function selectExample(id) {
    const ex = D.examples.find((e) => e.id === id);
    if (!ex) return;
    state.exampleId = id;
    state.ex = ex;
    state.sampleIndex = 0;
    state.degree = ex.defaultDegree;
    state.model = "auto";
    state.drawn = null;
    state.tool = "move";
    state.hoverPoint = null;
    state.hoverKind = null;
    state.hoverDegree = null;
    state.preview = [];
    state.ghostData = null;
    const sample = D.generateSample(ex, 0);
    state.train = sample.train;
    state.test = sample.test;
    state.sim = getSimulation(ex);
    state.markerDisplay = state.degree;
    syncGhosts();
    if (state.markerRaf) cancelAnimationFrame(state.markerRaf);
    state.markerRaf = 0;
    els.degree.min = "1";
    els.degree.max = String(BVMODEL.MAX_DEG);
    els.degree.value = String(state.degree);
    refit();
    updateTabs();
    setTool("move", true);
    updateAll();
    hideTooltip(els.plotTooltip);
    hideTooltip(els.curveTooltip);
    announce(ex.title + " loaded. Degree " + state.degree + ". " + els.testValue.textContent + " test RMSE.");
  }

  function updateAll() {
    updateText();
    updateStats();
    updateEquation();
    updateModelControl();
    updatePlotLegend();
    updateAria();
    drawAll();
  }

  function updateText() {
    const ex = state.ex;
    if (!ex) return;
    els.plotTitle.textContent = ex.title;
    els.plotBlurb.textContent = ex.blurb;
    els.sigmaValue.textContent = ex.noiseLabel;
  }

  function updateModelControl() {
    els.degree.value = String(state.degree);
    els.degreeLabel.textContent = "degree " + state.degree;
    els.modelControl.classList.toggle("is-drawn", state.model === "drawn");
    els.drawingBadge.hidden = state.model !== "drawn";
    els.showGhosts.disabled = state.model === "drawn";
  }

  function updatePlotLegend() {
    const n = state.train.length;
    const mas = state.test.length;
    const parts = [
      '<span class="legend-item"><i class="legend-dot train"></i>Train ' + n + "</span>",
      '<span class="legend-item"><i class="legend-dot test"></i>Test ' + mas + "</span>",
    ];
    if (state.model === "drawn") {
      parts.push('<span class="legend-item"><i class="legend-line drawn"></i>Your line</span>');
      parts.push('<span class="legend-item"><i class="legend-line ref"></i>Auto-fit</span>');
    } else {
      parts.push('<span class="legend-item"><i class="legend-line"></i>Fit</span>');
    }
    if (state.showTruth) {
      parts.push('<span class="legend-item"><i class="legend-line truth"></i>True</span>');
    }
    els.plotLegend.innerHTML = parts.join("");
  }

  function currentPredictor() {
    if (state.model === "drawn" && state.drawn) return state.drawn.predict;
    if (state.fit) return state.fit.predict;
    return () => 0;
  }

  function verdictFor(trainRMSE, testRMSE) {
    const ex = state.ex;
    const sigma = ex.sigma;
    if (state.model === "auto" && state.sim) {
      const row = state.sim.rows[state.degree - 1];
      const ratio = row.test / state.sim.bestTest;
      if (ratio <= 1.16) {
        return {
          key: "balanced",
          title: "Balanced",
          note:
            ratio < 1.005
              ? "Degree " + state.degree + " sits at the best expected error for this family."
              : "Within " + Math.round((ratio - 1) * 100) + "% of the best expected error for this family.",
        };
      }
      if (state.degree < state.sim.bestDegree) {
        return {
          key: "bias",
          title: "High bias",
          note: "Bias² is " + fmt1(row.bias) + "× the noise floor. The family is too stiff for this shape.",
        };
      }
      return {
        key: "variance",
        title: "High variance",
        note: "Variance is " + fmt1(row.variance) + "× the noise floor. A fresh sample would move this fit a lot.",
      };
    }

    if (trainRMSE == null || testRMSE == null) {
      return { key: "balanced", title: "—", note: "Add a few points to score this line." };
    }
    const gap = testRMSE - trainRMSE;
    if (trainRMSE > sigma * 1.4) {
      return {
        key: "bias",
        title: "High bias",
        note: "Training error is above the noise floor. The line is too stiff to follow the shape.",
      };
    }
    if (gap > Math.max(sigma * 0.8, trainRMSE * 0.22) && testRMSE > sigma * 1.3) {
      return {
        key: "variance",
        title: "High variance",
        note: "Test error is far above training error. The line is chasing noise.",
      };
    }
    return {
      key: "balanced",
      title: "Balanced",
      note: "Neither error is far enough above the noise floor to call it.",
    };
  }

  function updateStats() {
    const ex = state.ex;
    if (!ex) return;
    const predict = currentPredictor();
    const trainRMSE = M.rmse(state.train, predict);
    const testRMSE = M.rmse(state.test, predict);
    const v = verdictFor(trainRMSE, testRMSE);

    els.trainValue.textContent = trainRMSE == null ? "—" : ex.formatValue(trainRMSE);
    els.testValue.textContent = testRMSE == null ? "—" : ex.formatValue(testRMSE);
    els.trainNote.textContent = "on " + state.train.length + " points";
    els.testNote.textContent = "on " + state.test.length + " held-out points";
    els.verdict.textContent = v.title;
    els.verdictNote.textContent = v.note;
    els.verdict.classList.toggle("is-bad", v.key !== "balanced");
    els.trainValue.classList.toggle("is-bad", v.key === "bias");
    els.testValue.classList.toggle("is-bad", v.key === "variance");
    els.expect.textContent = state.model === "drawn" ? "for your line" : "in expectation";
  }

  function updateEquation() {
    if (!state.sim) return;
    const row = state.sim.rows[state.degree - 1];
    const total = row.test;
    const biasPct = Math.round((row.bias / total) * 100);
    const varPct = Math.round((row.variance / total) * 100);
    const noisePct = 100 - biasPct - varPct;

    els.eqTest.textContent = fmt1(row.test);
    els.eqBias.textContent = fmt1(row.bias);
    els.eqVar.textContent = fmt1(row.variance);
    els.eqNoise.textContent = fmt1(row.noise);
    els.segBias.style.width = (row.bias / total) * 100 + "%";
    els.segVar.style.width = (row.variance / total) * 100 + "%";
    els.segNoise.style.width = (row.noise / total) * 100 + "%";
    els.shareBias.textContent = biasPct + "%";
    els.shareVar.textContent = varPct + "%";
    els.shareNoise.textContent = noisePct + "%";

    const noiseShare = row.noise / total;
    const ratio = row.test / state.sim.bestTest;
    let insight;
    if (ratio <= 1.16) {
      insight = "Close to the optimum. Bias and variance are balanced against the noise floor.";
    } else if (row.bias > row.variance * 1.5 && row.bias > 0.2) {
      insight = "Bias is doing the damage. The model family is too stiff for this shape.";
    } else if (row.variance > row.bias * 1.5 && row.variance > 0.2) {
      insight = "Variance is doing the damage. A fresh sample would move this fit a lot.";
    } else if (noiseShare > 0.7) {
      insight = "Noise is most of the bill. Extra flexibility has little to win here.";
    } else {
      insight = "Bias and variance are in balance. The fit is close to the noise floor.";
    }
    if (state.model === "drawn") {
      insight = "Your line is scored on the left. This split describes the auto-fit family.";
    }
    els.insight.textContent = insight;
    els.simNote.textContent = "Auto-fit family · degree " + state.degree + " · " + M.SIMS + " datasets";
    els.tradeoffSub.textContent =
      state.model === "drawn"
        ? "Auto-fit family at degree " + state.degree + ", split into its sources."
        : "Expected test error, split into its sources.";
    els.curveSub.textContent = "Expected error, measured in σ².";
    els.curveNote.textContent =
      state.model === "drawn"
        ? "The U-curve describes the auto-fit family. Your drawn line is scored on the left."
        : "Lowest expected test error at degree " + state.sim.bestDegree + ". Click the chart to set a degree.";
  }

  function updateAria() {
    if (!state.ex) return;
    const row = state.sim.rows[state.degree - 1];
    els.plot.setAttribute(
      "aria-label",
      state.ex.title +
        " scatter plot. " +
        state.train.length +
        " training points, " +
        state.test.length +
        " test points. Polynomial degree " +
        state.degree +
        ". Training RMSE " +
        els.trainValue.textContent +
        ", test RMSE " +
        els.testValue.textContent +
        ". Diagnosis: " +
        els.verdict.textContent +
        "."
    );
    els.curve.setAttribute(
      "aria-label",
      "Expected test error by polynomial degree. Lowest at degree " +
        state.sim.bestDegree +
        ". Current degree " +
        state.degree +
        ": test error " +
        fmt1(row.test) +
        " times noise variance, bias squared " +
        fmt1(row.bias) +
        ", variance " +
        fmt1(row.variance) +
        ", irreducible noise 1."
    );
  }

  function announce(message) {
    els.live.textContent = message;
  }

  function drawPlotNow() {
    if (!state.ex) return;
    C.drawPlot(els.plot, {
      ex: state.ex,
      train: state.train,
      test: state.test,
      fit: state.fit,
      drawn: state.model === "drawn" ? state.drawn : null,
      showTruth: state.showTruth,
      showGhosts: state.showGhosts,
      ghostData: state.ghostData,
      hoverPoint: state.hoverPoint,
      dragPoint: state.dragPoint,
      preview: state.preview,
    });
  }

  function drawCurveNow() {
    if (!state.sim) return;
    C.drawCurve(els.curve, {
      sim: state.sim,
      degree: state.degree,
      markerDegree: state.markerDisplay,
      hoverDegree: state.hoverDegree,
    });
  }

  function drawAll() {
    drawPlotNow();
    drawCurveNow();
  }

  function syncGhosts() {
    if (state.showGhosts && state.model === "auto" && state.ex) {
      state.ghostData = getGhosts(state.ex, state.degree);
    } else {
      state.ghostData = null;
    }
  }

  function animateMarker(from, to) {
    if (state.markerRaf) cancelAnimationFrame(state.markerRaf);
    state.markerRaf = 0;
    if (reducedMotion.matches || Math.abs(to - from) < 0.001) {
      state.markerDisplay = to;
      drawCurveNow();
      return;
    }
    const start = performance.now();
    const duration = 240;
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - t, 3);
      state.markerDisplay = from + (to - from) * e;
      drawCurveNow();
      if (t < 1) state.markerRaf = requestAnimationFrame(step);
      else {
        state.markerRaf = 0;
        state.markerDisplay = to;
        drawCurveNow();
      }
    };
    state.markerRaf = requestAnimationFrame(step);
  }

  function setDegree(value, opts) {
    const options = opts || {};
    const d = D.clamp(Math.round(value), 1, BVMODEL.MAX_DEG);
    const wasDrawn = state.model === "drawn";
    if (wasDrawn) {
      state.model = "auto";
      state.drawn = null;
      state.preview = [];
    }
    const from = state.markerDisplay;
    state.degree = d;
    refit();
    syncGhosts();
    updateModelControl();
    updateStats();
    updateEquation();
    updatePlotLegend();
    updateAria();
    drawPlotNow();
    if (options.animate === false) {
      if (state.markerRaf) cancelAnimationFrame(state.markerRaf);
      state.markerRaf = 0;
      state.markerDisplay = d;
      drawCurveNow();
    } else {
      animateMarker(from, d);
    }
    if (wasDrawn) setTool("move", true);
    if (options.announce) {
      announce("Degree " + d + ". " + els.verdict.textContent + ". Test RMSE " + els.testValue.textContent + ".");
    }
  }

  function updateHint() {
    if (state.model === "drawn" && state.tool === "move") {
      els.toolHint.innerHTML =
        "Your hand-drawn line is being scored. <strong>Clear</strong> it or move the degree slider to return to auto-fit.";
      return;
    }
    els.toolHint.innerHTML = HINTS[state.tool];
  }

  function setTool(tool, silent) {
    state.tool = tool;
    els.tools.forEach((b) => {
      const on = b.dataset.tool === tool;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    updateHint();
    if (!dragState && !drawStroke) {
      els.plot.style.cursor = tool === "move" ? (state.hoverPoint ? "grab" : "default") : "crosshair";
    }
    if (!silent) {
      hideTooltip(els.plotTooltip);
      state.hoverPoint = null;
      state.hoverKind = null;
      drawPlotNow();
    }
  }

  function clearDrawing(silent) {
    state.model = "auto";
    state.drawn = null;
    state.preview = [];
    syncGhosts();
    updateModelControl();
    updateStats();
    updateEquation();
    updatePlotLegend();
    updateAria();
    setTool("move", true);
    drawAll();
    if (!silent) announce("Hand-drawn line cleared. Auto-fit restored.");
  }

  function newSample() {
    state.sampleIndex += 1;
    const sample = D.generateSample(state.ex, state.sampleIndex);
    state.train = sample.train;
    state.test = sample.test;
    state.hoverPoint = null;
    state.hoverKind = null;
    state.preview = [];
    hideTooltip(els.plotTooltip);
    refit();
    updateStats();
    updatePlotLegend();
    updateAria();
    drawPlotNow();
    announce(
      "New sample drawn. " +
        state.train.length +
        " training points, " +
        state.test.length +
        " test points. Test RMSE " +
        els.testValue.textContent +
        "."
    );
  }

  function resetAll() {
    state.sampleIndex = 0;
    const sample = D.generateSample(state.ex, 0);
    state.train = sample.train;
    state.test = sample.test;
    state.degree = state.ex.defaultDegree;
    state.model = "auto";
    state.drawn = null;
    state.tool = "move";
    state.showTruth = true;
    state.showGhosts = false;
    state.ghostData = null;
    state.hoverPoint = null;
    state.hoverKind = null;
    state.hoverDegree = null;
    state.preview = [];
    state.markerDisplay = state.degree;
    if (state.markerRaf) cancelAnimationFrame(state.markerRaf);
    state.markerRaf = 0;
    els.showTruth.checked = true;
    els.showGhosts.checked = false;
    refit();
    setTool("move", true);
    updateAll();
    hideTooltip(els.plotTooltip);
    hideTooltip(els.curveTooltip);
    announce("Reset. Degree " + state.degree + " restored.");
  }

  function hideTooltip(tip) {
    if (tip) tip.hidden = true;
  }

  function showPointTooltip(hit, event) {
    if (state.tool === "draw" || dragState) return;
    const wrap = els.plot.parentElement;
    const wrapRect = wrap.getBoundingClientRect();
    const plotRect = els.plot.getBoundingClientRect();
    const g = C.plotGeometry(els.plot, state.ex);
    const px = g.xScale(hit.point.x) + plotRect.left - wrapRect.left;
    const py = g.yScale(hit.point.y) + plotRect.top - wrapRect.top;
    const isTest = hit.kind === "test";
    els.plotTooltip.innerHTML =
      "<strong>" +
      (isTest ? "Test point" : "Training point") +
      "</strong><br>" +
      state.ex.formatX(hit.point.x) +
      " · " +
      state.ex.formatY(hit.point.y) +
      '<br><span class="tip-muted">' +
      (isTest ? "Held out — it grades the fit." : "Included — it refits the curve.") +
      "</span>";
    els.plotTooltip.hidden = false;
    const left = D.clamp(px, 100, Math.max(100, wrapRect.width - 100));
    els.plotTooltip.style.left = left + "px";
    els.plotTooltip.style.top = py + "px";
  }

  function showCurveTooltip(degree, event) {
    const row = state.sim.rows[degree - 1];
    const wrap = els.curve.parentElement;
    const wrapRect = wrap.getBoundingClientRect();
    const curveRect = els.curve.getBoundingClientRect();
    const g = C.curveGeometry(els.curve, state.sim);
    const px = g.xForDegree(degree) + curveRect.left - wrapRect.left;
    const py = g.yFor(row.test) + curveRect.top - wrapRect.top;
    els.curveTooltip.innerHTML =
      "<strong>Degree " +
      degree +
      "</strong><br>Test " +
      fmt1(row.test) +
      " · Train " +
      fmt1(row.train) +
      "<br>Bias² " +
      fmt1(row.bias) +
      " · Var " +
      fmt1(row.variance) +
      " · Noise 1.0";
    els.curveTooltip.hidden = false;
    const left = D.clamp(px, 105, Math.max(105, wrapRect.width - 105));
    els.curveTooltip.style.left = left + "px";
    els.curveTooltip.style.top = py + "px";
  }

  let curveGesture = null;

  function plotPos(event) {
    const rect = els.plot.getBoundingClientRect();
    return { px: event.clientX - rect.left, py: event.clientY - rect.top, rect };
  }

  function insidePlot(g, px, py) {
    return px >= g.pad.l - 2 && px <= g.w - g.pad.r + 2 && py >= g.pad.t - 2 && py <= g.h - g.pad.b + 2;
  }

  function hitPoint(px, py, radius) {
    if (!state.ex) return null;
    const reach = radius || 14;
    const g = C.plotGeometry(els.plot, state.ex);
    let best = null;
    for (const kind of ["train", "test"]) {
      for (const point of state[kind]) {
        const dx = g.xScale(point.x) - px;
        const dy = g.yScale(point.y) - py;
        const d2 = dx * dx + dy * dy;
        if (d2 <= reach * reach && (!best || d2 < best.d2)) best = { point, kind, d2 };
      }
    }
    return best;
  }

  function addPointAt(g, px, py, toTest) {
    const hit = hitPoint(px, py);
    if (hit && hit.d2 < 10 * 10) return;
    const x = D.clamp(g.invX(px), state.ex.domain[0], state.ex.domain[1]);
    const y = D.clamp(g.invY(py), state.ex.yRange[0], state.ex.yRange[1]);
    const set = toTest ? "test" : "train";
    state[set].push({ x, y });
    if (set === "train") refit();
    state.hoverPoint = null;
    state.hoverKind = null;
    hideTooltip(els.plotTooltip);
    updateStats();
    updatePlotLegend();
    updateAria();
    drawPlotNow();
    announce("Added a " + (toTest ? "test" : "training") + " point.");
  }

  function startDraw(event, px, py, g) {
    const x = D.clamp(g.invX(px), state.ex.domain[0], state.ex.domain[1]);
    const y = D.clamp(g.invY(py), state.ex.yRange[0], state.ex.yRange[1]);
    drawStroke = {
      pointerId: event.pointerId,
      samples: [{ x, y }],
      lastPx: px,
      lastPy: py,
    };
    state.preview = drawStroke.samples;
    state.hoverPoint = null;
    state.hoverKind = null;
    hideTooltip(els.plotTooltip);
    els.plot.setPointerCapture(event.pointerId);
    els.plot.style.cursor = "crosshair";
    drawPlotNow();
  }

  function finishDraw() {
    if (!drawStroke) return;
    const samples = drawStroke.samples;
    drawStroke = null;
    state.preview = [];
    const line = M.makeDrawnLine(samples, state.ex.domain);
    if (!line) {
      drawPlotNow();
      els.toolHint.innerHTML = "That stroke was too short. Draw across at least two-thirds of the plot.";
      window.setTimeout(() => {
        if (!drawStroke && state.tool === "draw") updateHint();
      }, 2400);
      return;
    }
    state.drawn = line;
    state.model = "drawn";
    state.hoverPoint = null;
    state.hoverKind = null;
    syncGhosts();
    setTool("move", true);
    updateModelControl();
    updateStats();
    updateEquation();
    updatePlotLegend();
    updateAria();
    drawAll();
    announce(
      "Hand-drawn line captured. Train RMSE " +
        els.trainValue.textContent +
        ", test RMSE " +
        els.testValue.textContent +
        ". " +
        els.verdict.textContent +
        "."
    );
  }

  function onPlotDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!state.ex) return;
    const { px, py } = plotPos(event);
    const g = C.plotGeometry(els.plot, state.ex);
    if (!insidePlot(g, px, py)) return;

    if (state.tool === "add") {
      addPointAt(g, px, py, event.shiftKey);
      return;
    }
    if (state.tool === "draw") {
      startDraw(event, px, py, g);
      return;
    }

    const hit = hitPoint(px, py, event.pointerType === "touch" ? 22 : 14);
    if (!hit) return;
    dragState = { point: hit.point, kind: hit.kind, pointerId: event.pointerId };
    state.dragPoint = hit.point;
    state.hoverPoint = null;
    state.hoverKind = null;
    hideTooltip(els.plotTooltip);
    els.plot.setPointerCapture(event.pointerId);
    els.plot.style.cursor = "grabbing";
    drawPlotNow();
  }

  function onPlotMove(event) {
    if (!state.ex) return;
    const { px, py } = plotPos(event);

    if (dragState && dragState.pointerId === event.pointerId) {
      const g = C.plotGeometry(els.plot, state.ex);
      dragState.point.x = D.clamp(g.invX(px), state.ex.domain[0], state.ex.domain[1]);
      dragState.point.y = D.clamp(g.invY(py), state.ex.yRange[0], state.ex.yRange[1]);
      if (dragState.kind === "train") refit();
      updateStats();
      updateAria();
      drawPlotNow();
      return;
    }

    if (drawStroke && drawStroke.pointerId === event.pointerId) {
      const dx = px - drawStroke.lastPx;
      const dy = py - drawStroke.lastPy;
      if (dx * dx + dy * dy < 6.25) return;
      const g = C.plotGeometry(els.plot, state.ex);
      const x = D.clamp(g.invX(px), state.ex.domain[0], state.ex.domain[1]);
      const y = D.clamp(g.invY(py), state.ex.yRange[0], state.ex.yRange[1]);
      drawStroke.samples.push({ x, y });
      drawStroke.lastPx = px;
      drawStroke.lastPy = py;
      drawPlotNow();
      return;
    }

    if (state.tool !== "move") {
      hideTooltip(els.plotTooltip);
      return;
    }

    const hit = hitPoint(px, py, event.pointerType === "touch" ? 20 : 14);
    const nextPoint = hit ? hit.point : null;
    if (nextPoint !== state.hoverPoint) {
      state.hoverPoint = nextPoint;
      state.hoverKind = hit ? hit.kind : null;
      drawPlotNow();
    }
    if (hit) showPointTooltip(hit, event);
    else hideTooltip(els.plotTooltip);
    els.plot.style.cursor = hit ? "grab" : "default";
  }

  function onPlotUp(event) {
    if (drawStroke && drawStroke.pointerId === event.pointerId) {
      const pointerId = drawStroke.pointerId;
      finishDraw();
      if (els.plot.hasPointerCapture(pointerId)) els.plot.releasePointerCapture(pointerId);
      return;
    }
    if (dragState && dragState.pointerId === event.pointerId) {
      if (els.plot.hasPointerCapture(event.pointerId)) els.plot.releasePointerCapture(event.pointerId);
      dragState = null;
      state.dragPoint = null;
      els.plot.style.cursor = state.tool === "move" ? "default" : "crosshair";
      updateStats();
      updateAria();
      drawPlotNow();
      announce("Point moved. Test RMSE " + els.testValue.textContent + ".");
    }
  }

  function cancelInteraction() {
    if (drawStroke) {
      if (els.plot.hasPointerCapture(drawStroke.pointerId)) els.plot.releasePointerCapture(drawStroke.pointerId);
      drawStroke = null;
      state.preview = [];
    }
    if (dragState) {
      if (els.plot.hasPointerCapture(dragState.pointerId)) els.plot.releasePointerCapture(dragState.pointerId);
      dragState = null;
      state.dragPoint = null;
    }
    hideTooltip(els.plotTooltip);
    drawPlotNow();
  }

  function onPlotLeave() {
    if (dragState || drawStroke) return;
    state.hoverPoint = null;
    state.hoverKind = null;
    hideTooltip(els.plotTooltip);
    drawPlotNow();
  }

  function curvePos(event) {
    const rect = els.curve.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const g = C.curveGeometry(els.curve, state.sim);
    const degree = D.clamp(Math.round(g.degreeForX(px)), 1, BVMODEL.MAX_DEG);
    return { px, py, g, degree };
  }

  function onCurveDown(event) {
    if (!state.sim) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const p = curvePos(event);
    curveGesture = {
      pointerId: event.pointerId,
      startX: p.px,
      startY: p.py,
      moved: false,
      degree: p.degree,
    };
    state.hoverDegree = p.degree;
    els.curve.setPointerCapture(event.pointerId);
    drawCurveNow();
    showCurveTooltip(p.degree, event);
  }

  function onCurveMove(event) {
    if (!state.sim) return;
    const p = curvePos(event);
    if (curveGesture && curveGesture.pointerId === event.pointerId) {
      const dx = p.px - curveGesture.startX;
      const dy = p.py - curveGesture.startY;
      if (!curveGesture.moved && dx * dx + dy * dy > 20) curveGesture.moved = true;
      curveGesture.degree = p.degree;
      if (curveGesture.moved) setDegree(p.degree, { animate: false });
      state.hoverDegree = p.degree;
      drawCurveNow();
      showCurveTooltip(p.degree, event);
      return;
    }
    if (p.degree !== state.hoverDegree) {
      state.hoverDegree = p.degree;
      drawCurveNow();
    }
    showCurveTooltip(p.degree, event);
  }

  function onCurveUp(event) {
    if (!curveGesture) return;
    const p = curvePos(event);
    const gesture = curveGesture;
    curveGesture = null;
    if (els.curve.hasPointerCapture(event.pointerId)) els.curve.releasePointerCapture(event.pointerId);
    setDegree(p.degree, { animate: !gesture.moved, announce: true });
    state.hoverDegree = p.degree;
    drawCurveNow();
    showCurveTooltip(p.degree, event);
  }

  function onCurveLeave() {
    if (curveGesture) return;
    state.hoverDegree = null;
    hideTooltip(els.curveTooltip);
    drawCurveNow();
  }

  function bindEvents() {
    els.tools.forEach((btn) => {
      btn.addEventListener("click", () => setTool(btn.dataset.tool));
    });
    els.showTruth.addEventListener("change", () => {
      state.showTruth = els.showTruth.checked;
      updatePlotLegend();
      drawPlotNow();
    });
    els.showGhosts.addEventListener("change", () => {
      state.showGhosts = els.showGhosts.checked;
      syncGhosts();
      drawPlotNow();
      announce(state.showGhosts ? "Showing 24 fits from fresh samples." : "Alternative fits hidden.");
    });
    els.newSample.addEventListener("click", newSample);
    els.reset.addEventListener("click", resetAll);
    els.clearDrawing.addEventListener("click", () => clearDrawing(false));
    els.degree.addEventListener("input", (event) => {
      setDegree(Number(event.target.value), { animate: false });
    });
    els.degree.addEventListener("change", () => {
      announce("Degree " + state.degree + ". " + els.verdict.textContent + ".");
    });

    els.plot.addEventListener("pointerdown", onPlotDown);
    els.plot.addEventListener("pointermove", onPlotMove);
    els.plot.addEventListener("pointerup", onPlotUp);
    els.plot.addEventListener("pointercancel", cancelInteraction);
    els.plot.addEventListener("pointerleave", onPlotLeave);

    els.curve.addEventListener("pointerdown", onCurveDown);
    els.curve.addEventListener("pointermove", onCurveMove);
    els.curve.addEventListener("pointerup", onCurveUp);
    els.curve.addEventListener("pointercancel", () => {
      curveGesture = null;
      state.hoverDegree = null;
      hideTooltip(els.curveTooltip);
      drawCurveNow();
    });
    els.curve.addEventListener("pointerleave", onCurveLeave);

    let resizeTimer = 0;
    window.addEventListener("resize", () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(drawAll, 90);
    });
    window.addEventListener("load", drawAll);
  }

  function addReveal() {
    const items = [
      [".intro h1", 0],
      [".intro .lede", 100],
      [".intro-aside", 175],
      [".stories .section-head", 225],
      [".plot-card", 300],
      [".dark-card", 380],
      [".curve-card", 450],
      [".explainer-head", 500],
      [".definitions", 555],
      [".explainer-grid", 610],
    ];
    for (const [selector, delay] of items) {
      const el = $(selector);
      if (el) {
        el.classList.add("reveal");
        el.style.setProperty("--delay", delay + "ms");
      }
    }
  }

  function precomputeSims() {
    let index = 0;
    const next = () => {
      if (index >= D.examples.length) return;
      const ex = D.examples[index++];
      if (!simCache.has(ex.id)) getSimulation(ex);
      window.setTimeout(next, 100);
    };
    window.setTimeout(next, 650);
  }

  function init() {
    cacheEls();
    addReveal();
    buildSliderTicks();
    buildTabs();
    bindEvents();
    selectExample("house");
    precomputeSims();
    requestAnimationFrame(drawAll);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(drawAll).catch(() => {});
    }
  }

  init();
})();

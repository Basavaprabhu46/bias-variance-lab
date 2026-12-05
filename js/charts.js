/* Canvas renderers for the scatter plot and the error-vs-complexity chart. */
(function () {
  "use strict";

  const FONT = '"IBM Plex Sans", system-ui, sans-serif';
  const TICK_SIZE = 10.5;

  function setupCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const pw = Math.max(1, Math.round(w * dpr));
    const ph = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function plotGeometry(canvas, ex) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const small = w < 520;
    const pad = { l: small ? 50 : 60, r: small ? 12 : 18, t: 16, b: 43 };
    const [x0, x1] = ex.domain;
    const [y0, y1] = ex.yRange;
    const pw = Math.max(10, w - pad.l - pad.r);
    const ph = Math.max(10, h - pad.t - pad.b);
    const xScale = (x) => pad.l + ((x - x0) / (x1 - x0)) * pw;
    const yScale = (y) => pad.t + (1 - (y - y0) / (y1 - y0)) * ph;
    const invX = (px) => x0 + ((px - pad.l) / pw) * (x1 - x0);
    const invY = (py) => y0 + (1 - (py - pad.t) / ph) * (y1 - y0);
    return {
      w, h, pad, pw, ph, xScale, yScale, invX, invY,
      xTicks: BVDATA.niceTicks(x0, x1, small ? 4 : 5),
      yTicks: BVDATA.niceTicks(y0, y1, 5),
      ex,
    };
  }

  function drawGrid(ctx, g) {
    const { pad, xScale, yScale, w, h, ex } = g;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.font = TICK_SIZE + "px " + FONT;
    ctx.fillStyle = "#6c7a70";

    ctx.strokeStyle = "#e4e9e2";
    for (const v of g.yTicks) {
      const y = Math.round(yScale(v)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(w - pad.r, y);
      ctx.stroke();
    }
    for (const v of g.xTicks) {
      const x = Math.round(xScale(v)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, h - pad.b);
      ctx.stroke();
    }

    ctx.strokeStyle = "#c8d2c7";
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t);
    ctx.lineTo(pad.l, h - pad.b + 0.5);
    ctx.lineTo(w - pad.r, h - pad.b + 0.5);
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const v of g.yTicks) {
      ctx.fillText(ex.tickY(v), pad.l - 9, yScale(v));
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const v of g.xTicks) {
      ctx.fillText(ex.tickX(v), xScale(v), h - pad.b + 9);
    }

    ctx.fillStyle = "#5d6b61";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText(ex.xLabel, pad.l + g.pw / 2, h - 3);
    ctx.save();
    ctx.translate(13, pad.t + g.ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(ex.yLabel, 0, 0);
    ctx.restore();
    ctx.restore();
  }

  function curvePath(ctx, xScale, yScale, fn, n) {
    const [x0, x1] = fn.domain;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const x = x0 + (i / n) * (x1 - x0);
      const px = xScale(x);
      const py = yScale(fn.f(x));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }

  function drawPlot(canvas, view) {
    const { ctx, w, h } = setupCanvas(canvas);
    const ex = view.ex;
    const g = plotGeometry(canvas, ex);
    drawGrid(ctx, g);

    const [x0, x1] = ex.domain;
    ctx.save();
    ctx.beginPath();
    ctx.rect(g.pad.l, g.pad.t, g.pw, g.ph);
    ctx.clip();

    if (view.showTruth) {
      const band = new Path2D();
      const n = 90;
      for (let i = 0; i <= n; i++) {
        const x = x0 + (i / n) * (x1 - x0);
        const px = g.xScale(x);
        const py = g.yScale(ex.f(x) + ex.sigma);
        if (i === 0) band.moveTo(px, py);
        else band.lineTo(px, py);
      }
      for (let i = n; i >= 0; i--) {
        const x = x0 + (i / n) * (x1 - x0);
        band.lineTo(g.xScale(x), g.yScale(ex.f(x) - ex.sigma));
      }
      band.closePath();
      ctx.fillStyle = "rgba(120, 136, 121, 0.10)";
      ctx.fill(band);
    }

    if (view.showGhosts && !view.drawn && view.ghostData) {
      const gd = view.ghostData;
      ctx.strokeStyle = "rgba(20, 107, 90, 0.085)";
      ctx.lineWidth = 1.05;
      for (const curve of gd.curves) {
        ctx.beginPath();
        for (let i = 0; i < gd.xs.length; i++) {
          const px = g.xScale(gd.xs[i]);
          const py = g.yScale(curve[i]);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }

    if (view.showTruth) {
      ctx.strokeStyle = "rgba(80, 95, 84, 0.55)";
      ctx.lineWidth = 1.45;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      for (let i = 0; i <= 90; i++) {
        const x = x0 + (i / 90) * (x1 - x0);
        const px = g.xScale(x);
        const py = g.yScale(ex.f(x));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (view.fit) {
      ctx.strokeStyle = view.drawn ? "rgba(20, 107, 90, 0.32)" : "#146b5a";
      ctx.lineWidth = view.drawn ? 1.4 : 2.6;
      ctx.lineJoin = "round";
      if (view.drawn) ctx.setLineDash([4, 5]);
      ctx.beginPath();
      for (let i = 0; i <= 180; i++) {
        const x = x0 + (i / 180) * (x1 - x0);
        const px = g.xScale(x);
        const py = g.yScale(view.fit.predict(x));
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (view.drawn) {
      ctx.strokeStyle = "#c24e35";
      ctx.lineWidth = 2.6;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      const pts = view.drawn.points;
      for (let i = 0; i < pts.length; i++) {
        const px = g.xScale(pts[i].x);
        const py = g.yScale(pts[i].y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    if (view.preview && view.preview.length) {
      ctx.strokeStyle = "#c24e35";
      ctx.lineWidth = 2.4;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i < view.preview.length; i++) {
        const px = g.xScale(view.preview[i].x);
        const py = g.yScale(view.preview[i].y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();

    /* points */
    const all = [];
    for (const p of view.train) all.push({ p, kind: "train" });
    for (const p of view.test) all.push({ p, kind: "test" });

    for (const item of all) {
      const { p, kind } = item;
      const px = g.xScale(p.x);
      const py = g.yScale(p.y);
      const active = view.hoverPoint === p || view.dragPoint === p;
      if (active) {
        ctx.beginPath();
        ctx.arc(px, py, kind === "test" ? 10.5 : 9.5, 0, Math.PI * 2);
        ctx.fillStyle = kind === "test" ? "rgba(194,78,53,0.12)" : "rgba(23,35,28,0.09)";
        ctx.fill();
      }
      ctx.beginPath();
      const r = (kind === "test" ? 4.5 : 4.2) + (active ? 0.9 : 0);
      ctx.arc(px, py, r, 0, Math.PI * 2);
      if (kind === "train") {
        ctx.fillStyle = "#17231c";
        ctx.fill();
        ctx.strokeStyle = "#fbfcf8";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      } else {
        ctx.fillStyle = "#fbfcf8";
        ctx.fill();
        ctx.strokeStyle = "#c24e35";
        ctx.lineWidth = 2.1;
        ctx.stroke();
      }
    }
    return g;
  }

  function curveGeometry(canvas, sim) {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const pad = { l: w < 360 ? 30 : 36, r: 10, t: 14, b: 32 };
    let peak = 0;
    for (const row of sim.rows) peak = Math.max(peak, row.test);
    const target = Math.max(2, peak * 1.06);
    const yTicks = BVDATA.niceTicks(0, target, 4);
    const yMax = Math.max(target, yTicks[yTicks.length - 1] || target);
    const pw = Math.max(10, w - pad.l - pad.r);
    const ph = Math.max(10, h - pad.t - pad.b);
    const xForDegree = (d) => pad.l + ((d - 1) / (BVMODEL.MAX_DEG - 1)) * pw;
    const degreeForX = (px) =>
      BVDATA.clamp(1 + ((px - pad.l) / pw) * (BVMODEL.MAX_DEG - 1), 1, BVMODEL.MAX_DEG);
    const yFor = (v) => pad.t + (1 - BVDATA.clamp(v, 0, yMax) / yMax) * ph;
    return { w, h, pad, pw, ph, yMax, yTicks, xForDegree, degreeForX, yFor };
  }

  function rowAt(sim, degree) {
    const d = BVDATA.clamp(Math.round(degree), 1, BVMODEL.MAX_DEG);
    return sim.rows[d - 1];
  }

  function testAt(sim, degree) {
    const d = BVDATA.clamp(degree, 1, BVMODEL.MAX_DEG);
    const lo = Math.floor(d);
    const hi = Math.min(BVMODEL.MAX_DEG, lo + 1);
    const a = rowAt(sim, lo).test;
    if (lo === hi) return a;
    return a + (rowAt(sim, hi).test - a) * (d - lo);
  }

  function drawCurve(canvas, view) {
    const { ctx } = setupCanvas(canvas);
    const sim = view.sim;
    const g = curveGeometry(canvas, sim);
    const { pad, pw, ph } = g;
    const step = pw / (BVMODEL.MAX_DEG - 1);

    ctx.save();
    ctx.font = TICK_SIZE + "px " + FONT;
    ctx.fillStyle = "#6c7a70";

    /* sweet-spot band */
    const bandHalf = step * 0.44;
    const bx = g.xForDegree(sim.bestDegree);
    ctx.fillStyle = "rgba(20, 107, 90, 0.055)";
    ctx.fillRect(bx - bandHalf, pad.t, bandHalf * 2, ph);

    /* grid */
    for (const v of g.yTicks) {
      const y = Math.round(g.yFor(v)) + 0.5;
      ctx.strokeStyle = v === 0 ? "#c8d2c7" : "#e7ebe5";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(g.w - pad.r, y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#6c7a70";
      ctx.fillText(String(v), pad.l - 6, y);
    }

    /* x ticks */
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let d = 1; d <= BVMODEL.MAX_DEG; d++) {
      const x = g.xForDegree(d);
      ctx.fillStyle = d === (view.degree || 0) ? "#17231c" : "#7d8a80";
      ctx.fillText(String(d), x, g.h - pad.b + 8);
    }
    ctx.fillStyle = "#6c7a70";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("polynomial degree", pad.l + pw / 2, g.h - 1);

    /* stacked areas */
    const lower = new Float64Array(BVMODEL.MAX_DEG);
    const upper = new Float64Array(BVMODEL.MAX_DEG);
    for (let d = 1; d <= BVMODEL.MAX_DEG; d++) lower[d - 1] = 0;
    const layers = [
      { key: "noise", fill: "#dbe1d9" },
      { key: "variance", fill: "#9bcdc2" },
      { key: "bias", fill: "#e7ab9d" },
    ];
    for (const layer of layers) {
      for (let d = 1; d <= BVMODEL.MAX_DEG; d++) {
        const row = sim.rows[d - 1];
        upper[d - 1] = lower[d - 1] + row[layer.key];
      }
      ctx.beginPath();
      for (let d = 1; d <= BVMODEL.MAX_DEG; d++) {
        const x = g.xForDegree(d);
        const y = g.yFor(upper[d - 1]);
        if (d === 1) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let d = BVMODEL.MAX_DEG; d >= 1; d--) {
        ctx.lineTo(g.xForDegree(d), g.yFor(lower[d - 1]));
      }
      ctx.closePath();
      ctx.fillStyle = layer.fill;
      ctx.fill();
      for (let d = 1; d <= BVMODEL.MAX_DEG; d++) lower[d - 1] = upper[d - 1];
    }

    /* train error line */
    ctx.beginPath();
    for (let d = 1; d <= BVMODEL.MAX_DEG; d++) {
      const x = g.xForDegree(d);
      const y = g.yFor(sim.rows[d - 1].train);
      if (d === 1) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "#fbfcf8";
    ctx.lineWidth = 3.6;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.strokeStyle = "#7d8a80";
    ctx.lineWidth = 1.45;
    ctx.stroke();
    ctx.setLineDash([]);

    /* test total line */
    ctx.beginPath();
    for (let d = 1; d <= BVMODEL.MAX_DEG; d++) {
      const x = g.xForDegree(d);
      const y = g.yFor(sim.rows[d - 1].test);
      if (d === 1) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "#17231c";
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "round";
    ctx.stroke();

    /* best dot */
    const bestY = g.yFor(sim.bestTest);
    ctx.beginPath();
    ctx.arc(bx, bestY, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = "#fbfcf8";
    ctx.fill();
    ctx.strokeStyle = "#146b5a";
    ctx.lineWidth = 1.8;
    ctx.stroke();

    /* hover guide */
    if (view.hoverDegree) {
      const hx = g.xForDegree(view.hoverDegree);
      ctx.strokeStyle = "rgba(23, 35, 28, 0.18)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(hx, pad.t);
      ctx.lineTo(hx, g.h - pad.b);
      ctx.stroke();
      ctx.setLineDash([]);
      const hy = g.yFor(rowAt(sim, view.hoverDegree).test);
      ctx.beginPath();
      ctx.arc(hx, hy, 3.6, 0, Math.PI * 2);
      ctx.fillStyle = "#fbfcf8";
      ctx.fill();
      ctx.strokeStyle = "#17231c";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    /* current marker */
    const marker = typeof view.markerDegree === "number" ? view.markerDegree : view.degree;
    const mx = g.xForDegree(marker);
    const my = g.yFor(testAt(sim, marker));
    ctx.strokeStyle = "rgba(23, 35, 28, 0.30)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mx, pad.t);
    ctx.lineTo(mx, g.h - pad.b);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mx, my, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = "#17231c";
    ctx.fill();
    ctx.strokeStyle = "#fbfcf8";
    ctx.lineWidth = 2.2;
    ctx.stroke();

    ctx.restore();
    return g;
  }

  window.BVCHARTS = {
    drawPlot,
    drawCurve,
    plotGeometry,
    curveGeometry,
    rowAt,
    testAt,
  };
})();

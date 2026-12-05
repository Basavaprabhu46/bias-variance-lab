/* Dataset definitions, formatters, and the sample generator. */
(function () {
  "use strict";

  const comma = new Intl.NumberFormat("en-US");

  const BV_EXAMPLES = [
    {
      id: "house",
      name: "House prices",
      sub: "Size → price",
      title: "House prices",
      blurb: "Bigger homes cost more, but each extra square foot adds a little less.",
      xLabel: "Size (sq ft)",
      yLabel: "Price ($k)",
      domain: [600, 3200],
      yRange: [80, 620],
      f: (x) => 60 + 0.28 * x - 0.00005 * x * x,
      sigma: 38,
      defaultDegree: 2,
      seed: 1201,
      tickX: (v) => comma.format(v),
      tickY: (v) => "$" + Math.round(v),
      formatX: (v) => comma.format(Math.round(v)) + " sq ft",
      formatY: (v) => "$" + comma.format(Math.round(v)) + "k",
      formatValue: (v) => "$" + comma.format(Math.round(v)) + "k",
      noiseLabel: "$38k",
    },
    {
      id: "crop",
      name: "Crop yield",
      sub: "Rain → yield",
      title: "Crop yield",
      blurb: "Rain helps until it doesn’t. Too much water washes nutrients away.",
      xLabel: "Rainfall (mm)",
      yLabel: "Yield (t/ha)",
      domain: [10, 120],
      yRange: [1, 8],
      f: (x) => 2 + 4.6 * Math.exp(-Math.pow((x - 70) / 40, 2)),
      sigma: 0.45,
      defaultDegree: 4,
      seed: 2202,
      tickX: (v) => String(Math.round(v)),
      tickY: (v) => v.toFixed(1),
      formatX: (v) => Math.round(v) + " mm",
      formatY: (v) => v.toFixed(1) + " t/ha",
      formatValue: (v) => v.toFixed(2) + " t/ha",
      noiseLabel: "0.45 t/ha",
    },
    {
      id: "study",
      name: "Study time",
      sub: "Hours → marks",
      title: "Study time",
      blurb: "Study pays off, then the returns start to flatten.",
      xLabel: "Study time (hours)",
      yLabel: "Score (marks)",
      domain: [0.5, 10],
      yRange: [30, 105],
      f: (x) => 35 + 55 * (1 - Math.exp(-x / 2.2)),
      sigma: 5,
      defaultDegree: 3,
      seed: 3303,
      tickX: (v) => String(Math.round(v)),
      tickY: (v) => String(Math.round(v)),
      formatX: (v) => v.toFixed(1) + " h",
      formatY: (v) => Math.round(v) + " marks",
      formatValue: (v) => Math.round(v) + " marks",
      noiseLabel: "5 marks",
    },
    {
      id: "power",
      name: "Electricity use",
      sub: "Temp → kWh",
      title: "Electricity use",
      blurb: "Mild weather is cheap. Cold snaps and heatwaves both send the meter up.",
      xLabel: "Outdoor temperature (°C)",
      yLabel: "Electricity (kWh)",
      domain: [0, 40],
      yRange: [20, 1280],
      f: (x) => 260 + 2 * (x - 20) * (x - 20),
      sigma: 70,
      defaultDegree: 2,
      seed: 4404,
      tickX: (v) => String(Math.round(v)),
      tickY: (v) => comma.format(Math.round(v)),
      formatX: (v) => Math.round(v) + "°C",
      formatY: (v) => comma.format(Math.round(v)) + " kWh",
      formatValue: (v) => comma.format(Math.round(v)) + " kWh",
      noiseLabel: "70 kWh",
    },
  ];

  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randn(rng) {
    let u = 0;
    let v = 0;
    while (!u) u = rng();
    while (!v) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function generateSample(ex, sampleIndex) {
    const rng = makeRng(ex.seed + sampleIndex * 104729);
    const [x0, x1] = ex.domain;
    const [y0, y1] = ex.yRange;
    const span = x1 - x0;
    const n = 24;
    const offset = (sampleIndex * 2) % 3;
    const train = [];
    const test = [];
    for (let i = 0; i < n; i++) {
      const jitter = (rng() - 0.5) * 0.6;
      const x = x0 + ((i + 0.5 + jitter) / n) * span;
      const y = clamp(ex.f(x) + randn(rng) * ex.sigma, y0 + 0.5, y1 - 0.5);
      const point = { x, y };
      if ((i - offset + 3) % 3 === 0) test.push(point);
      else train.push(point);
    }
    return { train, test };
  }

  function niceTicks(min, max, count) {
    const span = max - min;
    if (!(span > 0)) return [min];
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    let step;
    if (norm <= 1) step = 1;
    else if (norm <= 2) step = 2;
    else if (norm <= 2.5) step = 2.5;
    else if (norm <= 5) step = 5;
    else step = 10;
    step *= mag;
    const start = Math.ceil(min / step) * step;
    const ticks = [];
    for (let v = start; v <= max + step * 1e-6; v += step) {
      ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    }
    return ticks;
  }

  function sparkPath(ex, w, h) {
    const n = 56;
    const [x0, x1] = ex.domain;
    let lo = Infinity;
    let hi = -Infinity;
    const ys = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + (i / (n - 1)) * (x1 - x0);
      const y = ex.f(x);
      ys.push(y);
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    const padX = 2;
    const padY = 4;
    const span = hi - lo || 1;
    let d = "";
    for (let i = 0; i < n; i++) {
      const px = padX + (i / (n - 1)) * (w - padX * 2);
      const py = padY + (1 - (ys[i] - lo) / span) * (h - padY * 2);
      d += (i === 0 ? "M" : "L") + px.toFixed(2) + " " + py.toFixed(2);
    }
    return d;
  }

  window.BVDATA = {
    examples: BV_EXAMPLES,
    makeRng,
    randn,
    clamp,
    generateSample,
    niceTicks,
    sparkPath,
  };
})();

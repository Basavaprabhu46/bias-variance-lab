/* Least-squares polynomial fits and the Monte Carlo bias-variance simulation. */
(function () {
  "use strict";

  const MAX_DEG = 10;
  const SIMS = 160;
  const SIM_TRAIN = 16;
  const SIM_GRID = 49;
  const GHOST_GRID = 64;

  function chebBasis(t, n) {
    const T = new Float64Array(n);
    T[0] = 1;
    if (n > 1) T[1] = t;
    for (let k = 2; k < n; k++) T[k] = 2 * t * T[k - 1] - T[k - 2];
    return T;
  }

  /* Householder QR least squares on a Chebyshev design. Stable at degree 8. */
  function fitPoly(xs, ys, degree, domain) {
    const n = degree + 1;
    const m = xs.length;
    if (m < n || m === 0) return null;
    const cx = (domain[0] + domain[1]) / 2;
    const hx = (domain[1] - domain[0]) / 2;
    const A = new Array(m);
    for (let i = 0; i < m; i++) {
      A[i] = chebBasis((xs[i] - cx) / hx, n);
    }
    const b = Float64Array.from(ys);

    for (let k = 0; k < n; k++) {
      let norm = 0;
      for (let i = k; i < m; i++) norm += A[i][k] * A[i][k];
      norm = Math.sqrt(norm);
      if (norm < 1e-12) continue;
      if (A[k][k] > 0) norm = -norm;
      const v = new Float64Array(m);
      for (let i = k; i < m; i++) v[i] = A[i][k];
      v[k] -= norm;
      let vn = 0;
      for (let i = k; i < m; i++) vn += v[i] * v[i];
      if (vn < 1e-20) continue;
      const factor = 2 / vn;
      for (let j = k; j < n; j++) {
        let s = 0;
        for (let i = k; i < m; i++) s += v[i] * A[i][j];
        const g = factor * s;
        for (let i = k; i < m; i++) A[i][j] -= g * v[i];
      }
      let s = 0;
      for (let i = k; i < m; i++) s += v[i] * b[i];
      const g = factor * s;
      for (let i = k; i < m; i++) b[i] -= g * v[i];
      A[k][k] = norm;
    }

    const coeffs = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) {
      let s = b[i];
      for (let j = i + 1; j < n; j++) s -= A[i][j] * coeffs[j];
      const diag = A[i][i];
      coeffs[i] = Math.abs(diag) < 1e-12 ? 0 : s / diag;
    }
    return coeffs;
  }

  function predictPoly(coeffs, x, domain) {
    if (!coeffs) return 0;
    const t = (x - (domain[0] + domain[1]) / 2) / ((domain[1] - domain[0]) / 2);
    let b1 = 0;
    let b2 = 0;
    for (let k = coeffs.length - 1; k >= 1; k--) {
      const b0 = 2 * t * b1 - b2 + coeffs[k];
      b2 = b1;
      b1 = b0;
    }
    return coeffs[0] + t * b1 - b2;
  }

  function makeFit(points, degree, ex) {
    if (!points || points.length === 0) return null;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const coeffs = fitPoly(xs, ys, degree, ex.domain);
    if (!coeffs) return null;
    return {
      coeffs,
      predict: (x) => predictPoly(coeffs, x, ex.domain),
    };
  }

  function simulate(ex) {
    const rng = BVDATA.makeRng((ex.seed ^ 0x9e3779b9) >>> 0);
    const [x0, x1] = ex.domain;
    const grid = new Float64Array(SIM_GRID);
    const fGrid = new Float64Array(SIM_GRID);
    for (let g = 0; g < SIM_GRID; g++) {
      const x = x0 + ((g + 0.5) / SIM_GRID) * (x1 - x0);
      grid[g] = x;
      fGrid[g] = ex.f(x);
    }
    const s2 = ex.sigma * ex.sigma;
    const rows = [];
    const trainXs = new Array(SIM_TRAIN);
    for (let i = 0; i < SIM_TRAIN; i++) {
      trainXs[i] = x0 + ((i + 0.5) / SIM_TRAIN) * (x1 - x0);
    }

    for (let degree = 1; degree <= MAX_DEG; degree++) {
      const mean = new Float64Array(SIM_GRID);
      const meanSq = new Float64Array(SIM_GRID);
      let trainSSE = 0;
      let used = 0;

      for (let s = 0; s < SIMS; s++) {
        const xs = trainXs;
        const ys = new Array(SIM_TRAIN);
        for (let i = 0; i < SIM_TRAIN; i++) {
          ys[i] = ex.f(xs[i]) + BVDATA.randn(rng) * ex.sigma;
        }
        const coeffs = fitPoly(xs, ys, degree, ex.domain);
        if (!coeffs) continue;
        used++;
        for (let g = 0; g < SIM_GRID; g++) {
          const p = predictPoly(coeffs, grid[g], ex.domain);
          mean[g] += p;
          meanSq[g] += p * p;
        }
        for (let i = 0; i < SIM_TRAIN; i++) {
          const r = ys[i] - predictPoly(coeffs, xs[i], ex.domain);
          trainSSE += r * r;
        }
      }

      let bias2 = 0;
      let variance = 0;
      for (let g = 0; g < SIM_GRID; g++) {
        const m = mean[g] / used;
        bias2 += (m - fGrid[g]) * (m - fGrid[g]);
        variance += meanSq[g] / used - m * m;
      }
      bias2 /= SIM_GRID;
      variance /= SIM_GRID;
      const trainMSE = trainSSE / (used * SIM_TRAIN);

      rows.push({
        degree,
        bias: Math.max(0, bias2 / s2),
        variance: Math.max(0, variance / s2),
        noise: 1,
        test: (bias2 + variance + s2) / s2,
        train: trainMSE / s2,
      });
    }

    let best = rows[0];
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].test < best.test) best = rows[i];
    }
    return {
      rows,
      bestDegree: best.degree,
      bestTest: best.test,
      sigma2: s2,
      grid,
      fGrid,
    };
  }

  function ghostFits(ex, degree, count) {
    const n = count || 24;
    const rng = BVDATA.makeRng((ex.seed + degree * 8191 + 55) >>> 0);
    const [x0, x1] = ex.domain;
    const xs = new Float64Array(GHOST_GRID);
    for (let i = 0; i < GHOST_GRID; i++) {
      xs[i] = x0 + (i / (GHOST_GRID - 1)) * (x1 - x0);
    }
    const tx = new Array(SIM_TRAIN);
    for (let i = 0; i < SIM_TRAIN; i++) {
      tx[i] = x0 + ((i + 0.5) / SIM_TRAIN) * (x1 - x0);
    }
    const curves = [];
    for (let s = 0; s < n; s++) {
      const ty = new Array(SIM_TRAIN);
      for (let i = 0; i < SIM_TRAIN; i++) {
        ty[i] = ex.f(tx[i]) + BVDATA.randn(rng) * ex.sigma;
      }
      const coeffs = fitPoly(tx, ty, degree, ex.domain);
      if (!coeffs) continue;
      const curve = new Float64Array(GHOST_GRID);
      for (let i = 0; i < GHOST_GRID; i++) curve[i] = predictPoly(coeffs, xs[i], ex.domain);
      curves.push(curve);
    }
    return { xs, curves };
  }

  function rmse(points, predict) {
    if (!points.length) return null;
    let sse = 0;
    for (let i = 0; i < points.length; i++) {
      const r = points[i].y - predict(points[i].x);
      sse += r * r;
    }
    return Math.sqrt(sse / points.length);
  }

  function makeDrawnLine(points, domain) {
    if (!points || points.length < 2) return null;
    const sorted = points.slice().sort((a, b) => a.x - b.x);
    const span = domain[1] - domain[0];
    const merged = [];
    const tolerance = span * 0.006;
    for (const p of sorted) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(p.x - last.x) <= tolerance) {
        last.y = (last.y + p.y) / 2;
      } else {
        merged.push({ x: p.x, y: p.y });
      }
    }
    if (merged.length < 2) return null;
    if (merged[merged.length - 1].x - merged[0].x < span * 0.62) return null;
    const predict = (x) => {
      if (x <= merged[0].x) return merged[0].y;
      if (x >= merged[merged.length - 1].x) return merged[merged.length - 1].y;
      let lo = 0;
      let hi = merged.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (merged[mid].x <= x) lo = mid;
        else hi = mid;
      }
      const a = merged[lo];
      const b = merged[hi];
      const t = (x - a.x) / (b.x - a.x || 1);
      return a.y + t * (b.y - a.y);
    };
    return { points: merged, predict };
  }

  window.BVMODEL = {
    MAX_DEG,
    SIMS,
    SIM_TRAIN,
    fitPoly,
    predictPoly,
    makeFit,
    simulate,
    ghostFits,
    rmse,
    makeDrawnLine,
  };
})();

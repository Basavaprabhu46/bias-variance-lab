# Bias–Variance Lab

A single-page, self-contained lab for the bias–variance tradeoff.

**Live demo:** <https://basavaprabhu46.github.io/bias-variance-lab/>

Pick one of four synthetic stories, move or add points, and draw your own regression line. The left panel scores the line on training and held-out points; the right panel shows the expected error split into bias², variance, and irreducible noise.

## Run it

Open `index.html` directly, or serve the folder:

```sh
python3 -m http.server 4173
```

Then visit <http://127.0.0.1:4173/>.

No build step, no dependencies. Charts are drawn with the Canvas API; the polynomial fits and Monte Carlo simulation live in `js/model.js`.

## Files

- `index.html` — page structure and copy
- `styles.css` — layout, palette, typography, responsive rules
- `js/data.js` — dataset definitions and sample generation
- `js/model.js` — Chebyshev least-squares fits and the bias–variance simulation
- `js/charts.js` — scatter and error-vs-complexity renderers
- `js/app.js` — state, interactions, and text updates

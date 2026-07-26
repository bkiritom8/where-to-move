# Where To Move

An interactive atlas of U.S. prevailing wages. Rank every metro area for a
given occupation by its OFLC prevailing wage — adjusted for local cost of
living, and filtered by metro size and state politics.

Live data comes from the U.S. Department of Labor's OFLC wage files (underlying
BLS OEWS) joined to BEA Regional Price Parities. GitHub Pages serves it as a
fully static site; all filtering and ranking happen in the browser.

## How it works

```
OFLC CSVs  ──►  scripts/build_web_data.py  ──►  web/public/data/*.json  ──►  Vite + React app
 (~100 MB,        (run locally, once            (small, committed,            (client-side
  gitignored)      per wage year)                lazy-loaded)                  filter + rank)
```

- **`scripts/oflc_data.py`** — shared reference tables (political tiers, BEA
  RPP, MSA populations) and CSV loaders.
- **`scripts/oflc_wage_filter.py`** — the original CLI: emits a ranked
  `.xlsx` + `.csv` for one occupation.
- **`scripts/build_web_data.py`** — crunches the CSVs into the JSON the site
  consumes: `areas.json` (static metadata), `occupations.json` (picker
  manifest), and one `soc/<code>.json` per occupation.
- **`web/`** — the TypeScript/React front end. Pure filter/rank logic lives in
  `src/lib/filters.ts` (unit-tested); anime.js motion in `src/anim/motion.ts`.

## Rebuild the data

```bash
pip install pandas openpyxl requests xlsxwriter
# Put OFLC_Wages_<year>/ at the repo root (download from flag.dol.gov), then:
python scripts/build_web_data.py
```

## Run the site

```bash
cd web
npm install
npm run dev        # local dev server
npm test           # vitest — filter/rank logic
npm run build      # production build -> web/dist
```

## Deploy

Push to `main`; the `.github/workflows/deploy.yml` workflow builds `web/` and
publishes to GitHub Pages. One-time setup: repo **Settings → Pages → Source:
GitHub Actions**. The Vite `base` is `/where-to-move/`; change it in
`web/vite.config.ts` if the repo is renamed.

## Data & caveats

- Wage levels: L1 ≈ 17th percentile, L2 ≈ 34th, L3 ≈ median, L4 ≈ 67th.
  Annual = hourly × 2080.
- Cost of living uses BEA metro RPP where published, else a state-level proxy
  (flagged with `*`). RPP 100 = national average.
- The "Republican-trifecta" filter reflects governor + both legislative
  chambers held for the 2017–2025 window (Ballotpedia). It's on by default and
  can be turned off.

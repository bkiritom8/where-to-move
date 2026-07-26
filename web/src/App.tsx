import { useEffect, useMemo, useRef, useState } from "react";
import { OccupationPicker } from "./components/OccupationPicker";
import { Controls } from "./components/Controls";
import { RankTable } from "./components/RankTable";
import { collapse, rank } from "./lib/filters";
import { money } from "./lib/format";
import type {
  Area,
  County,
  FilterState,
  Meta,
  OccupationMeta,
  SocFile,
} from "./lib/types";

const BASE = import.meta.env.BASE_URL;

const DEFAULT_FILTERS: FilterState = {
  hideTrifecta: true, // opinionated, ON by default
  includePartial: false,
  keepTerritories: true,
  metroOnly: true,
  minMetroPop: null,
  level: "l3",
  costAdjust: true,
  ascending: false, // highest real wage first
};

const DEFAULT_SOC = "13-1111"; // Management Analysts

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [areas, setAreas] = useState<Area[]>([]);
  const [counties, setCounties] = useState<County[]>([]);
  const [occupations, setOccupations] = useState<OccupationMeta[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [soc, setSoc] = useState<SocFile | null>(null);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [limit, setLimit] = useState(50);
  const [error, setError] = useState<string | null>(null);
  const socCache = useRef<Map<string, SocFile>>(new Map());

  // bootstrap
  useEffect(() => {
    Promise.all([
      getJSON<Meta>("data/meta.json"),
      getJSON<Area[]>("data/areas.json"),
      getJSON<County[]>("data/counties.json"),
      getJSON<OccupationMeta[]>("data/occupations.json"),
    ])
      .then(([m, a, c, o]) => {
        setMeta(m);
        setAreas(a);
        setCounties(c);
        setOccupations(o);
        setCode(o.some((x) => x.code === DEFAULT_SOC) ? DEFAULT_SOC : o[0]?.code);
      })
      .catch((e) => setError(String(e)));
  }, []);

  // load the selected occupation's wages
  useEffect(() => {
    if (!code) return;
    const cached = socCache.current.get(code);
    if (cached) {
      setSoc(cached);
      return;
    }
    let live = true;
    getJSON<SocFile>(`data/soc/${code}.json`)
      .then((s) => {
        socCache.current.set(code, s);
        if (live) setSoc(s);
      })
      .catch((e) => setError(String(e)));
    return () => {
      live = false;
    };
  }, [code]);

  const ranked = useMemo(() => {
    if (!soc || areas.length === 0 || counties.length === 0 || !meta) return [];
    return rank(areas, soc.areas, counties, filters, meta.hoursPerYear);
  }, [soc, areas, counties, filters, meta]);

  const groups = useMemo(() => collapse(ranked), [ranked]);

  useEffect(() => setLimit(50), [code, filters]);

  const patch = (p: Partial<FilterState>) => setFilters((f) => ({ ...f, ...p }));

  const best = groups[0];
  const metric = filters.costAdjust ? "cost-adjusted" : "annual";

  return (
    <div className="app">
      <div className="contour" aria-hidden="true" />

      <header className="hero">
        <div className="hero-inner">
          <p className="eyebrow">OFLC prevailing wage · {meta?.wageYear ?? "…"}</p>
          <h1 className="title">
            <span className="title-line">Where</span>
            <span className="title-line title-line--accent">to move</span>
          </h1>
          <p className="lede">
            Rank every U.S. county by prevailing wage for a given occupation —
            labeled by the city it belongs to, adjusted for the local cost of
            living, and filtered by metro size and state politics.
          </p>
        </div>
      </header>

      {error && <div className="banner banner--error">Failed to load data: {error}</div>}

      <div className="toolbar">
        <OccupationPicker
          occupations={occupations}
          value={code}
          onChange={setCode}
        />
        {best && (
          <div className="stat-strip">
            <div className="stat">
              <span className="stat-k">Cities · counties</span>
              <span className="stat-v">
                {groups.length} · {ranked.length}
              </span>
            </div>
            <div className="stat">
              <span className="stat-k">Top {metric}</span>
              <span className="stat-v accent">
                {money(filters.costAdjust ? best.costAdjusted : best.annual)}
              </span>
            </div>
            <div className="stat stat--wide">
              <span className="stat-k">Leader</span>
              <span className="stat-v">{best.city}</span>
            </div>
          </div>
        )}
      </div>

      <main className="layout">
        <Controls filters={filters} onChange={patch} />

        <div className="results">
          {!soc && !error && <div className="loading">Loading wages…</div>}
          {soc && ranked.length === 0 && (
            <div className="loading">
              Every county was filtered out. Loosen a filter to see results.
            </div>
          )}
          {soc && groups.length > 0 && (
            <RankTable
              rows={groups}
              costAdjust={filters.costAdjust}
              occKey={`${code}`}
              limit={limit}
              onLimit={setLimit}
            />
          )}
        </div>
      </main>

      <footer className="foot">
        <p>
          Wages: U.S. DOL OFLC ({meta?.wageFile}, {meta?.wageYear}), underlying
          BLS OEWS. Cost of living: BEA Regional Price Parities {meta?.rppYear}.
          {meta && ` Built ${meta.generated}.`}
        </p>
        <p className="foot-dim">
          Prevailing-wage levels: L1 ≈ 17th percentile, L2 ≈ 34th, L3 ≈ median,
          L4 ≈ 67th. Annual = hourly × {meta?.hoursPerYear ?? 2080}.
        </p>
      </footer>
    </div>
  );
}

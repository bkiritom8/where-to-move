// Pure filter + rank pipeline. Mirrors the semantics of the Python CLI
// (scripts/oflc_wage_filter.py) so the site and the spreadsheet agree.

import type {
  Area,
  FilterState,
  RankedRow,
  SocWage,
  WageLevel,
} from "./types";

const TIER_A = "A - always R";
const TIER_B = "B - partly R";
const TERRITORY = "Territory";

/** Join per-area wages onto area metadata by area code. */
export function join(areas: Area[], wages: SocWage[]): (Area & SocWage)[] {
  const byArea = new Map(areas.map((a) => [a.area, a]));
  const out: (Area & SocWage)[] = [];
  for (const w of wages) {
    const a = byArea.get(w.area);
    if (a) out.push({ ...a, ...w });
  }
  return out;
}

/** Apply the political / rural / metro-size filters. */
export function applyFilters(
  rows: (Area & SocWage)[],
  f: FilterState,
): (Area & SocWage)[] {
  return rows.filter((r) => {
    if (f.hideTrifecta) {
      if (r.tier === TIER_A) return false;
      if (f.includePartial && r.tier === TIER_B) return false;
      if (!f.keepTerritories && r.tier === TERRITORY) return false;
    }
    if (f.metroOnly && r.nonmetro) return false;
    if (f.minMetroPop != null) {
      if (r.msaPop == null || r.msaPop < f.minMetroPop) return false;
    }
    return true;
  });
}

const hourlyAt = (r: SocWage, level: WageLevel): number => r[level];

/** Derive annual + cost-adjusted figures for the selected wage level. */
export function derive(
  rows: (Area & SocWage)[],
  level: WageLevel,
  hoursPerYear: number,
): RankedRow[] {
  return rows.map((r) => {
    const hourly = hourlyAt(r, level);
    const annual = Math.round(hourly * hoursPerYear);
    const costAdjusted =
      r.rpp != null ? Math.round(annual / (r.rpp / 100)) : null;
    return { ...r, hourly, annual, costAdjusted };
  });
}

/** Sort by nominal or cost-adjusted annual wage. Rows without a cost-adjusted
 *  value sort to the end regardless of direction. */
export function sortRows(rows: RankedRow[], f: FilterState): RankedRow[] {
  const dir = f.ascending ? 1 : -1;
  const key = (r: RankedRow): number | null =>
    f.costAdjust ? r.costAdjusted : r.annual;
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka == null && kb == null) return a.name.localeCompare(b.name);
    if (ka == null) return 1;
    if (kb == null) return -1;
    if (ka !== kb) return (ka - kb) * dir;
    return a.name.localeCompare(b.name);
  });
}

/** Full pipeline: join -> filter -> derive -> sort. */
export function rank(
  areas: Area[],
  wages: SocWage[],
  f: FilterState,
  hoursPerYear: number,
): RankedRow[] {
  const joined = join(areas, wages);
  const filtered = applyFilters(joined, f);
  const derived = derive(filtered, f.level, hoursPerYear);
  return sortRows(derived, f);
}

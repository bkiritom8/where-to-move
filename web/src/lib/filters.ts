// Pure filter + rank pipeline, at the county level. Each county inherits its
// metro area's wage and cost-of-living (OFLC sets one wage per area, shared by
// every county in it), but carries its own state's political tier.

import type {
  Area,
  County,
  FilterState,
  JoinedCounty,
  RankedRow,
  SocWage,
  WageLevel,
} from "./types";

const TIER_A = "A - always R";
const TIER_B = "B - partly R";
const TERRITORY = "Territory";

/** Join counties onto their area metadata and the occupation's wages. */
export function join(
  areas: Area[],
  wages: SocWage[],
  counties: County[],
): JoinedCounty[] {
  const areaMap = new Map(areas.map((a) => [a.area, a]));
  const wageMap = new Map(wages.map((w) => [w.area, w]));
  const out: JoinedCounty[] = [];
  for (const c of counties) {
    const a = areaMap.get(c.area);
    const w = wageMap.get(c.area);
    if (!a || !w) continue;
    out.push({
      area: c.area,
      city: a.city,
      county: c.name,
      state: c.state,
      tier: c.tier,
      nonmetro: a.nonmetro,
      msaPop: a.msaPop,
      rpp: a.rpp,
      rppSource: a.rppSource,
      l1: w.l1,
      l2: w.l2,
      l3: w.l3,
      l4: w.l4,
    });
  }
  return out;
}

/** Apply the political / rural / metro-size filters. */
export function applyFilters(
  rows: JoinedCounty[],
  f: FilterState,
): JoinedCounty[] {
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

const hourlyAt = (r: JoinedCounty, level: WageLevel): number => r[level];

/** Derive annual + cost-adjusted figures for the selected wage level. */
export function derive(
  rows: JoinedCounty[],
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

/** Stable tiebreak so counties of the same metro cluster by city then county. */
const tiebreak = (a: RankedRow, b: RankedRow): number =>
  a.city.localeCompare(b.city) ||
  a.state.localeCompare(b.state) ||
  a.county.localeCompare(b.county);

/** Sort by nominal or cost-adjusted annual wage. Rows without a cost-adjusted
 *  value sort to the end regardless of direction. */
export function sortRows(rows: RankedRow[], f: FilterState): RankedRow[] {
  const dir = f.ascending ? 1 : -1;
  const key = (r: RankedRow): number | null =>
    f.costAdjust ? r.costAdjusted : r.annual;
  return [...rows].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    if (ka == null && kb == null) return tiebreak(a, b);
    if (ka == null) return 1;
    if (kb == null) return -1;
    if (ka !== kb) return (ka - kb) * dir;
    return tiebreak(a, b);
  });
}

/** Full pipeline: join -> filter -> derive -> sort. */
export function rank(
  areas: Area[],
  wages: SocWage[],
  counties: County[],
  f: FilterState,
  hoursPerYear: number,
): RankedRow[] {
  const joined = join(areas, wages, counties);
  const filtered = applyFilters(joined, f);
  const derived = derive(filtered, f.level, hoursPerYear);
  return sortRows(derived, f);
}

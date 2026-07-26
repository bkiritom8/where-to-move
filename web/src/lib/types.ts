// Shapes mirror the JSON emitted by scripts/build_web_data.py.

export type Tier = "A - always R" | "B - partly R" | "Territory" | "Not red";

export type RppSource = "BEA metro" | "BEA state (proxy)" | "not published";

export interface Area {
  area: string;
  name: string; // full OFLC area name, e.g. "Boston-Cambridge-Newton, MA-NH"
  city: string; // representative / biggest city, e.g. "Boston"
  state: string;
  stateName: string;
  tier: Tier;
  nonmetro: boolean;
  msaPop: number | null;
  rpp: number | null;
  rppSource: RppSource;
  counties: number;
}

export interface County {
  area: string; // links to Area.area
  name: string; // county/town name, e.g. "Norfolk County"
  state: string; // the county's own state (metros can span states)
  tier: Tier; // political tier of the county's state
}

export interface SocWage {
  area: string;
  l1: number;
  l2: number;
  l3: number;
  l4: number;
}

export interface SocFile {
  code: string;
  title: string;
  areas: SocWage[];
}

export interface OccupationMeta {
  code: string;
  title: string;
  areas: number;
}

export interface Meta {
  wageYear: string;
  wageFile: string;
  hoursPerYear: number;
  generated: string;
  areaCount: number;
  occupationCount: number;
  rppYear: number;
  source: string;
}

export type WageLevel = "l1" | "l2" | "l3" | "l4";

// A county joined to its area's wage + cost-of-living, before deriving figures.
export interface JoinedCounty {
  area: string;
  city: string;
  metro: string; // full OFLC area name, e.g. "Boston-Cambridge-Newton, MA-NH"
  county: string;
  state: string;
  tier: Tier;
  nonmetro: boolean;
  msaPop: number | null;
  rpp: number | null;
  rppSource: RppSource;
  l1: number;
  l2: number;
  l3: number;
  l4: number;
}

// A ranked county row with derived annual / cost-adjusted figures.
export interface RankedRow extends JoinedCounty {
  hourly: number; // hourly wage at the selected level
  annual: number; // hourly * hoursPerYear
  costAdjusted: number | null; // annual / (rpp / 100), null if no RPP
}

export interface CountyRef {
  name: string;
  state: string;
  tier: Tier;
}

// Consecutive same-metro county rows collapsed into one group. Wage and
// cost-of-living are identical across the group; the counties are listed.
export interface GroupRow {
  area: string;
  city: string;
  metro: string;
  states: string[]; // distinct states present after filtering
  tier: Tier | "Mixed"; // uniform tier, or "Mixed" for a multi-state metro
  nonmetro: boolean;
  msaPop: number | null;
  rpp: number | null;
  rppSource: RppSource;
  hourly: number;
  annual: number;
  costAdjusted: number | null;
  counties: CountyRef[];
}

export interface FilterState {
  hideTrifecta: boolean; // drop tier-A (always Republican) states
  includePartial: boolean; // also drop tier-B (partly Republican) states
  keepTerritories: boolean;
  metroOnly: boolean; // drop OFLC nonmetropolitan areas
  minMetroPop: number | null; // require MSA population >= this (null = off)
  level: WageLevel;
  costAdjust: boolean; // rank on cost-adjusted wage instead of nominal
  ascending: boolean; // cheapest first
}

export const LEVEL_LABELS: Record<WageLevel, string> = {
  l1: "Level 1 · 17th pctile",
  l2: "Level 2 · 34th pctile",
  l3: "Level 3 · median",
  l4: "Level 4 · 67th pctile",
};

export const METRO_POP_OPTIONS: { label: string; value: number | null }[] = [
  { label: "Any metro", value: null },
  { label: "500K+", value: 500_000 },
  { label: "1M+", value: 1_000_000 },
  { label: "2.4M+ · Pittsburgh bar", value: 2_400_000 },
];

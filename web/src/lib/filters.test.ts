import { describe, expect, it } from "vitest";
import { applyFilters, collapse, derive, join, rank, sortRows } from "./filters";
import type {
  Area,
  County,
  FilterState,
  JoinedCounty,
  RankedRow,
  SocWage,
} from "./types";

const area = (over: Partial<Area>): Area => ({
  area: "0",
  name: "Test, XX",
  city: "Test",
  state: "XX",
  stateName: "Test",
  tier: "Not red",
  nonmetro: false,
  msaPop: null,
  rpp: 100,
  rppSource: "BEA metro",
  counties: 1,
  ...over,
});

const wage = (over: Partial<SocWage>): SocWage => ({
  area: "0",
  l1: 10,
  l2: 20,
  l3: 30,
  l4: 40,
  ...over,
});

const county = (over: Partial<County>): County => ({
  area: "0",
  name: "Test County",
  state: "XX",
  tier: "Not red",
  ...over,
});

const joined = (over: Partial<JoinedCounty>): JoinedCounty => ({
  area: "0",
  city: "Test",
  metro: "Test, XX",
  county: "Test County",
  state: "XX",
  tier: "Not red",
  nonmetro: false,
  msaPop: null,
  rpp: 100,
  rppSource: "BEA metro",
  l1: 10,
  l2: 20,
  l3: 30,
  l4: 40,
  ...over,
});

const filters = (over: Partial<FilterState>): FilterState => ({
  hideTrifecta: false,
  includePartial: false,
  keepTerritories: true,
  metroOnly: false,
  minMetroPop: null,
  level: "l3",
  costAdjust: false,
  ascending: true,
  ...over,
});

describe("join", () => {
  it("expands each area into its counties, inheriting area wage + metadata", () => {
    const areas = [area({ area: "1", city: "Boston" })];
    const wages = [wage({ area: "1", l3: 50 })];
    const counties = [
      county({ area: "1", name: "Norfolk County", state: "MA" }),
      county({ area: "1", name: "Rockingham County", state: "NH" }),
    ];
    const out = join(areas, wages, counties);
    expect(out).toHaveLength(2);
    expect(out.map((r) => r.county)).toEqual([
      "Norfolk County",
      "Rockingham County",
    ]);
    expect(out.every((r) => r.city === "Boston" && r.l3 === 50)).toBe(true);
  });

  it("keeps each county's own state tier (metros can span states)", () => {
    const out = join(
      [area({ area: "1" })],
      [wage({ area: "1" })],
      [
        county({ area: "1", state: "MA", tier: "Not red" }),
        county({ area: "1", state: "NH", tier: "B - partly R" }),
      ],
    );
    expect(out.map((r) => r.tier)).toEqual(["Not red", "B - partly R"]);
  });

  it("drops counties whose area has no wage for this occupation", () => {
    const out = join(
      [area({ area: "1" }), area({ area: "2" })],
      [wage({ area: "1" })],
      [county({ area: "1" }), county({ area: "2" })],
    );
    expect(out).toHaveLength(1);
    expect(out[0].area).toBe("1");
  });
});

describe("applyFilters", () => {
  const rows = [
    joined({ county: "a", tier: "A - always R" }),
    joined({ county: "b", tier: "B - partly R" }),
    joined({ county: "t", tier: "Territory" }),
    joined({ county: "n", tier: "Not red" }),
  ];

  it("hideTrifecta drops tier-A only by default", () => {
    const out = applyFilters(rows, filters({ hideTrifecta: true }));
    expect(out.map((r) => r.county).sort()).toEqual(["b", "n", "t"]);
  });

  it("includePartial also drops tier-B", () => {
    const out = applyFilters(
      rows,
      filters({ hideTrifecta: true, includePartial: true }),
    );
    expect(out.map((r) => r.county).sort()).toEqual(["n", "t"]);
  });

  it("keepTerritories=false drops territories when hiding", () => {
    const out = applyFilters(
      rows,
      filters({ hideTrifecta: true, keepTerritories: false }),
    );
    expect(out.map((r) => r.county).sort()).toEqual(["b", "n"]);
  });

  it("metroOnly drops nonmetropolitan counties", () => {
    const r = [
      joined({ county: "m", nonmetro: false }),
      joined({ county: "r", nonmetro: true }),
    ];
    const out = applyFilters(r, filters({ metroOnly: true }));
    expect(out.map((x) => x.county)).toEqual(["m"]);
  });

  it("minMetroPop drops small and unknown-population metros", () => {
    const r = [
      joined({ county: "big", msaPop: 3_000_000 }),
      joined({ county: "small", msaPop: 800_000 }),
      joined({ county: "unknown", msaPop: null }),
    ];
    const out = applyFilters(r, filters({ minMetroPop: 1_000_000 }));
    expect(out.map((x) => x.county)).toEqual(["big"]);
  });
});

describe("derive", () => {
  it("computes annual and cost-adjusted at the chosen level", () => {
    const [d] = derive([joined({ rpp: 125, l3: 50 })], "l3", 2080);
    expect(d.hourly).toBe(50);
    expect(d.annual).toBe(104_000);
    expect(d.costAdjusted).toBe(83_200); // 104000 / 1.25
  });

  it("leaves cost-adjusted null when RPP is missing", () => {
    expect(derive([joined({ rpp: null })], "l3", 2080)[0].costAdjusted).toBeNull();
  });
});

describe("sortRows", () => {
  const mk = (
    city: string,
    county: string,
    annual: number,
    costAdjusted: number | null,
  ): RankedRow => ({
    ...joined({ city, county }),
    hourly: 0,
    annual,
    costAdjusted,
  });

  it("sorts ascending by nominal annual", () => {
    const out = sortRows(
      [mk("B", "b", 200, 200), mk("A", "a", 100, 100)],
      filters({ ascending: true }),
    );
    expect(out.map((r) => r.annual)).toEqual([100, 200]);
  });

  it("sorts by cost-adjusted when requested", () => {
    const out = sortRows(
      [mk("A", "a", 100, 300), mk("B", "b", 200, 150)],
      filters({ costAdjust: true, ascending: true }),
    );
    expect(out.map((r) => r.city)).toEqual(["B", "A"]);
  });

  it("clusters equal-wage counties by city then county name", () => {
    const out = sortRows(
      [
        mk("Boston", "Suffolk County", 100, 100),
        mk("Boston", "Norfolk County", 100, 100),
        mk("Akron", "Summit County", 100, 100),
      ],
      filters({ ascending: true }),
    );
    expect(out.map((r) => `${r.city}/${r.county}`)).toEqual([
      "Akron/Summit County",
      "Boston/Norfolk County",
      "Boston/Suffolk County",
    ]);
  });

  it("pushes null cost-adjusted rows to the end regardless of direction", () => {
    const out = sortRows(
      [mk("A", "a", 100, null), mk("B", "b", 200, 150)],
      filters({ costAdjust: true, ascending: false }),
    );
    expect(out.map((r) => r.city)).toEqual(["B", "A"]);
  });
});

describe("collapse", () => {
  const row = (
    area: string,
    city: string,
    countyName: string,
    state: string,
    over: Partial<RankedRow> = {},
  ): RankedRow => ({
    ...joined({ area, city, county: countyName, state }),
    hourly: 30,
    annual: 62_400,
    costAdjusted: 62_400,
    ...over,
  });

  it("merges consecutive same-metro counties into one group", () => {
    const groups = collapse([
      row("1", "Boston", "Suffolk County", "MA"),
      row("1", "Boston", "Norfolk County", "MA"),
      row("2", "Akron", "Summit County", "OH"),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].city).toBe("Boston");
    expect(groups[0].counties.map((c) => c.name)).toEqual([
      "Suffolk County",
      "Norfolk County",
    ]);
    expect(groups[1].city).toBe("Akron");
    expect(groups[1].counties).toHaveLength(1);
  });

  it("aggregates distinct states and flags a mixed tier", () => {
    const [g] = collapse([
      row("1", "Boston", "Norfolk County", "MA", { tier: "Not red" }),
      row("1", "Boston", "Rockingham County", "NH", { tier: "B - partly R" }),
    ]);
    expect(g.states).toEqual(["MA", "NH"]);
    expect(g.tier).toBe("Mixed");
  });

  it("keeps a uniform tier when all counties share it", () => {
    const [g] = collapse([
      row("1", "Boston", "Norfolk County", "MA", { tier: "Not red" }),
      row("1", "Boston", "Suffolk County", "MA", { tier: "Not red" }),
    ]);
    expect(g.tier).toBe("Not red");
  });

  it("does not merge the same metro if separated by another (preserves rank order)", () => {
    const groups = collapse([
      row("1", "Boston", "Suffolk County", "MA"),
      row("2", "Akron", "Summit County", "OH"),
      row("1", "Boston", "Norfolk County", "MA"),
    ]);
    expect(groups.map((g) => g.city)).toEqual(["Boston", "Akron", "Boston"]);
  });
});

describe("rank (full pipeline)", () => {
  it("joins, filters red states, derives, and ranks counties cheapest-first", () => {
    const areas = [
      area({ area: "1", city: "Cheap", tier: "Not red", rpp: 100 }),
      area({ area: "2", city: "Red", tier: "A - always R", rpp: 100 }),
      area({ area: "3", city: "Pricey", tier: "Not red", rpp: 100 }),
    ];
    const wages = [
      wage({ area: "1", l3: 30 }),
      wage({ area: "2", l3: 10 }),
      wage({ area: "3", l3: 50 }),
    ];
    const counties = [
      county({ area: "1", name: "C1", state: "NY", tier: "Not red" }),
      county({ area: "2", name: "C2", state: "TX", tier: "A - always R" }),
      county({ area: "3", name: "C3", state: "CA", tier: "Not red" }),
    ];
    const out = rank(areas, wages, counties, filters({ hideTrifecta: true }), 2080);
    expect(out.map((r) => r.city)).toEqual(["Cheap", "Pricey"]);
    expect(out[0].annual).toBe(30 * 2080);
  });
});

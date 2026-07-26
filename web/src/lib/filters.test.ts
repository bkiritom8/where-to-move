import { describe, expect, it } from "vitest";
import { applyFilters, derive, join, rank, sortRows } from "./filters";
import type { Area, FilterState, RankedRow, SocWage } from "./types";

const area = (over: Partial<Area>): Area => ({
  area: "0",
  name: "Test, XX",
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
  it("matches wages to areas by code and drops unmatched wages", () => {
    const areas = [area({ area: "1" }), area({ area: "2" })];
    const wages = [wage({ area: "1" }), wage({ area: "99" })];
    const out = join(areas, wages);
    expect(out).toHaveLength(1);
    expect(out[0].area).toBe("1");
  });
});

describe("applyFilters", () => {
  const rows = [
    { ...area({ area: "a", tier: "A - always R" }), ...wage({ area: "a" }) },
    { ...area({ area: "b", tier: "B - partly R" }), ...wage({ area: "b" }) },
    { ...area({ area: "t", tier: "Territory" }), ...wage({ area: "t" }) },
    { ...area({ area: "n", tier: "Not red" }), ...wage({ area: "n" }) },
  ];

  it("hideTrifecta drops tier-A only by default", () => {
    const out = applyFilters(rows, filters({ hideTrifecta: true }));
    expect(out.map((r) => r.area).sort()).toEqual(["b", "n", "t"]);
  });

  it("includePartial also drops tier-B", () => {
    const out = applyFilters(
      rows,
      filters({ hideTrifecta: true, includePartial: true }),
    );
    expect(out.map((r) => r.area).sort()).toEqual(["n", "t"]);
  });

  it("keepTerritories=false drops territories when hiding", () => {
    const out = applyFilters(
      rows,
      filters({ hideTrifecta: true, keepTerritories: false }),
    );
    expect(out.map((r) => r.area).sort()).toEqual(["b", "n"]);
  });

  it("metroOnly drops nonmetropolitan areas", () => {
    const r = [
      { ...area({ area: "m", nonmetro: false }), ...wage({ area: "m" }) },
      { ...area({ area: "r", nonmetro: true }), ...wage({ area: "r" }) },
    ];
    const out = applyFilters(r, filters({ metroOnly: true }));
    expect(out.map((x) => x.area)).toEqual(["m"]);
  });

  it("minMetroPop drops small and unknown-population metros", () => {
    const r = [
      { ...area({ area: "big", msaPop: 3_000_000 }), ...wage({ area: "big" }) },
      { ...area({ area: "small", msaPop: 800_000 }), ...wage({ area: "small" }) },
      { ...area({ area: "unknown", msaPop: null }), ...wage({ area: "unknown" }) },
    ];
    const out = applyFilters(r, filters({ minMetroPop: 1_000_000 }));
    expect(out.map((x) => x.area)).toEqual(["big"]);
  });
});

describe("derive", () => {
  it("computes annual and cost-adjusted at the chosen level", () => {
    const rows = [{ ...area({ rpp: 125 }), ...wage({ l3: 50 }) }];
    const [d] = derive(rows, "l3", 2080);
    expect(d.hourly).toBe(50);
    expect(d.annual).toBe(104_000);
    expect(d.costAdjusted).toBe(83_200); // 104000 / 1.25
  });

  it("leaves cost-adjusted null when RPP is missing", () => {
    const rows = [{ ...area({ rpp: null }), ...wage({}) }];
    expect(derive(rows, "l3", 2080)[0].costAdjusted).toBeNull();
  });
});

describe("sortRows", () => {
  const mk = (name: string, annual: number, costAdjusted: number | null) =>
    ({ ...area({ name }), ...wage({}), hourly: 0, annual, costAdjusted }) as RankedRow;

  it("sorts ascending by nominal annual", () => {
    const out = sortRows(
      [mk("B", 200, 200), mk("A", 100, 100)],
      filters({ ascending: true }),
    );
    expect(out.map((r) => r.annual)).toEqual([100, 200]);
  });

  it("sorts by cost-adjusted when requested", () => {
    const out = sortRows(
      [mk("A", 100, 300), mk("B", 200, 150)],
      filters({ costAdjust: true, ascending: true }),
    );
    expect(out.map((r) => r.name)).toEqual(["B", "A"]);
  });

  it("pushes null cost-adjusted rows to the end regardless of direction", () => {
    const out = sortRows(
      [mk("A", 100, null), mk("B", 200, 150)],
      filters({ costAdjust: true, ascending: false }),
    );
    expect(out.map((r) => r.name)).toEqual(["B", "A"]);
  });
});

describe("rank (full pipeline)", () => {
  it("joins, filters, derives, and ranks cheapest-first", () => {
    const areas = [
      area({ area: "1", name: "Cheap, NY", tier: "Not red", rpp: 100 }),
      area({ area: "2", name: "Red, TX", tier: "A - always R", rpp: 100 }),
      area({ area: "3", name: "Pricey, CA", tier: "Not red", rpp: 100 }),
    ];
    const wages = [
      wage({ area: "1", l3: 30 }),
      wage({ area: "2", l3: 10 }),
      wage({ area: "3", l3: 50 }),
    ];
    const out = rank(areas, wages, filters({ hideTrifecta: true }), 2080);
    expect(out.map((r) => r.name)).toEqual(["Cheap, NY", "Pricey, CA"]);
    expect(out[0].annual).toBe(30 * 2080);
  });
});

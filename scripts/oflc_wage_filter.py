#!/usr/bin/env python3
"""
OFLC prevailing-wage extractor with political, rural, and metro-size filters.

Pulls the OFLC wage file for a given wage year, pulls out one SOC code, joins
every wage area to its constituent counties, applies three optional filters,
attaches BEA cost-of-living data, and writes a ranked xlsx + csv.

    pip install pandas openpyxl requests xlsxwriter
    python scripts/oflc_wage_filter.py

Everything you would normally want to change lives in the CONFIG block below.
No arguments needed for the default run. Reference tables (political tiers, BEA
RPP, MSA populations) live in oflc_data.py and are shared with the web builder.

Reproduces: SOC 13-1111, Level 2 + Level 3, non-Republican-trifecta states,
metro areas only, Pittsburgh-size or larger, sorted ascending by Level 3.
"""

import os
import sys

import pandas as pd

import oflc_data as ref

# =============================================================================
# CONFIG
# =============================================================================

SOC_CODE = "13-1111"          # Management Analysts. See oes_soc_occs.csv for others.
LEVELS = ["Level2", "Level3"] # any of Level1..Level4
SORT_BY = "Level3"            # column to rank on
ASCENDING = True              # True = cheapest first

# Which wage file: "ALC" = OES all-industries (standard LCA/PERM prevailing wage)
#                  "EDC" = ACWIA higher-education wages
WAGE_FILE = "ALC"

# --- Filter 1: political -----------------------------------------------------
# "A"  = drop states with a Republican trifecta for the entire post-2016
#        through post-2024 window
# "AB" = also drop states that had one for part of that window
# None = keep everything
POLITICAL_FILTER = "A"
KEEP_TERRITORIES = True       # PR, GU, VI - no state government to classify

# --- Filter 2: rural ---------------------------------------------------------
DROP_NONMETRO = True

# --- Filter 3: metro size ----------------------------------------------------
# Minimum MSA population. Set to None to keep every metro area. 2_400_000 is the
# "Pittsburgh bar"; 1_000_000 and 500_000 are the other common thresholds.
MIN_METRO_POP = 2_400_000

# --- Output ------------------------------------------------------------------
OUT_DIR = "."
OUT_STEM = f"oflc_{SOC_CODE}_filtered"


# =============================================================================
# TRANSFORM
# =============================================================================

def build():
    wage, geo = ref.load_tables(WAGE_FILE)

    w = wage[wage["SocCode"].str.strip() == SOC_CODE].copy()
    if w.empty:
        sys.exit(f"No rows for SOC {SOC_CODE}. Check oes_soc_occs.csv for valid codes.")
    for lvl in LEVELS:
        w[lvl] = pd.to_numeric(w[lvl], errors="coerce")

    # Rows flagged "High Wage" carry no level wages, only a capped average.
    n_high = (w.get("Label", pd.Series(dtype=str)) == "High Wage").sum()
    w = w.dropna(subset=LEVELS)
    if n_high:
        print(f"note: dropped {n_high} 'High Wage' rows with no level estimates")

    df = geo.merge(w[["Area"] + LEVELS], on="Area", how="inner")
    print(f"start: {df['Area'].nunique()} areas / {len(df)} county rows")

    df["Tier"] = df["StateAb"].map(ref.tier_of)

    # --- filter 1: political
    if POLITICAL_FILTER:
        drop = set(ref.TIER_A) | (set(ref.TIER_B) if "B" in POLITICAL_FILTER else set())
        if not KEEP_TERRITORIES:
            drop |= ref.TERRITORIES
        before = len(df)
        df = df[~df["StateAb"].isin(drop)]
        print(f"political filter: -{before - len(df)} rows -> {len(df)}")

    # --- filter 2: rural
    if DROP_NONMETRO:
        before = len(df)
        df = df[~df["AreaName"].str.contains("nonmetropolitan", case=False)]
        print(f"rural filter:     -{before - len(df)} rows -> {len(df)}")

    # --- filter 3: metro size
    df["MSA_pop"] = df["AreaName"].map(ref.METRO_POP)
    if MIN_METRO_POP:
        unknown = sorted(set(df.loc[df["MSA_pop"].isna(), "AreaName"]))
        before = len(df)
        df = df[df["MSA_pop"] >= MIN_METRO_POP]
        print(f"size filter:      -{before - len(df)} rows -> {len(df)}")
        if unknown:
            print(f"  ({len(unknown)} metros had no population on file and were "
                  f"dropped; first few: {', '.join(unknown[:5])} ...)")

    if df.empty:
        sys.exit("Every row was filtered out. Loosen a filter and retry.")

    # --- cost of living
    rpp = df["AreaName"].map(lambda n: ref.rpp_of(n, None)[0])
    fallback = rpp.isna()
    df["RPP"] = rpp
    df["RPP_source"] = "BEA metro"
    df.loc[fallback, "RPP"] = df.loc[fallback, "StateAb"].map(ref.STATE_RPP)
    df.loc[fallback, "RPP_source"] = "BEA state (proxy)"
    df.loc[df["RPP"].isna(), "RPP_source"] = "not published"

    # --- derived columns
    for lvl in LEVELS:
        df[f"{lvl}_annual"] = (df[lvl] * ref.HOURS_PER_YEAR).round(0)
    df[f"{SORT_BY}_cost_adj"] = (
        df[f"{SORT_BY}_annual"] / (df["RPP"] / 100)).round(0)

    return df


def rank(df):
    """Return (area-level, county-level) ranked frames."""
    group = ["AreaName", "StateAb", "Tier", "MSA_pop", "RPP", "RPP_source"]
    agg = {lvl: (lvl, "first") for lvl in LEVELS}
    agg |= {f"{lvl}_annual": (f"{lvl}_annual", "first") for lvl in LEVELS}
    agg[f"{SORT_BY}_cost_adj"] = (f"{SORT_BY}_cost_adj", "first")
    agg["Counties"] = ("CountyTownName", "nunique")

    area = (df.groupby(group, dropna=False, as_index=False)
              .agg(**agg)
              .sort_values(SORT_BY, ascending=ASCENDING)
              .reset_index(drop=True))
    area.insert(0, "Rank", area.index + 1)

    cols = (["CountyTownName", "StateAb", "Tier", "AreaName", "MSA_pop"]
            + LEVELS + [f"{l}_annual" for l in LEVELS]
            + ["RPP", "RPP_source", f"{SORT_BY}_cost_adj"])
    county = (df[cols]
              .sort_values([SORT_BY, "StateAb", "CountyTownName"],
                           ascending=[ASCENDING, True, True])
              .reset_index(drop=True))
    county.insert(0, "Rank", county.index + 1)
    return area, county


# =============================================================================
# WRITE
# =============================================================================

def write(area, county):
    os.makedirs(OUT_DIR, exist_ok=True)
    csv_path = os.path.join(OUT_DIR, f"{OUT_STEM}.csv")
    xlsx_path = os.path.join(OUT_DIR, f"{OUT_STEM}.xlsx")

    county.to_csv(csv_path, index=False)

    notes = pd.DataFrame({
        "Item": ["SOC code", "Wage year", "Wage file", "Sort",
                 "Political filter", "Rural filter", "Metro size filter",
                 "Annual conversion", "Wage levels", "Cost of living",
                 "'Within 1 hour'", "Wage source", "RPP source"],
        "Detail": [
            SOC_CODE,
            ref.WAGE_YEAR,
            f"{WAGE_FILE}_Export.csv",
            f"{SORT_BY}, {'ascending' if ASCENDING else 'descending'}",
            {"A": "dropped states with a Republican trifecta for the whole "
                  "2017-2025 window",
             "AB": "dropped states with a Republican trifecta for any part of "
                   "the 2017-2025 window",
             None: "none"}.get(POLITICAL_FILTER, str(POLITICAL_FILTER)),
            "dropped OFLC nonmetropolitan areas" if DROP_NONMETRO else "none",
            f"MSA population >= {MIN_METRO_POP:,}" if MIN_METRO_POP else "none",
            f"hourly x {ref.HOURS_PER_YEAR}, per OFLC convention",
            "Level 1 = 17th pctile, Level 2 = 34th, Level 3 = 50th, Level 4 = 67th",
            "BEA Regional Price Parities, all items, 2023. 100 = national average.",
            "MSA membership is the proxy: OMB defines an MSA as an urban core "
            "plus counties tied to it by commuting.",
            "OFLC, flag.dol.gov/wage-data/wage-data-downloads (BLS OEWS underlying)",
            "BEA news release 24-59, Tables 2 and 4",
        ],
    })

    with pd.ExcelWriter(xlsx_path, engine="xlsxwriter") as xl:
        area.to_excel(xl, sheet_name="Areas Ranked", index=False)
        county.to_excel(xl, sheet_name="Counties Ranked", index=False)
        notes.to_excel(xl, sheet_name="Notes", index=False)

        book = xl.book
        head = book.add_format({"bold": True, "font_color": "white",
                                "bg_color": "#1F3864", "text_wrap": True,
                                "valign": "vcenter", "font_name": "Arial"})
        money = book.add_format({"num_format": "$#,##0", "font_name": "Arial"})
        rate = book.add_format({"num_format": "$#,##0.00", "font_name": "Arial"})
        num = book.add_format({"num_format": "#,##0", "font_name": "Arial"})
        plain = book.add_format({"font_name": "Arial"})
        wrap = book.add_format({"text_wrap": True, "valign": "top",
                                "font_name": "Arial"})

        for name, frame in (("Areas Ranked", area), ("Counties Ranked", county)):
            ws = xl.sheets[name]
            ws.freeze_panes(1, 0)
            for i, col in enumerate(frame.columns):
                ws.write(0, i, col, head)
                if col in LEVELS:
                    fmt, width = rate, 12
                elif col.endswith(("_annual", "_cost_adj")):
                    fmt, width = money, 14
                elif col == "MSA_pop":
                    fmt, width = num, 14
                elif col in ("AreaName",):
                    fmt, width = plain, 44
                elif col in ("CountyTownName", "RPP_source"):
                    fmt, width = plain, 26
                else:
                    fmt, width = plain, 12
                ws.set_column(i, i, width, fmt)

        ws = xl.sheets["Notes"]
        ws.write(0, 0, "Item", head)
        ws.write(0, 1, "Detail", head)
        ws.set_column(0, 0, 22, plain)
        ws.set_column(1, 1, 100, wrap)

    return csv_path, xlsx_path


def main():
    df = build()
    area, county = rank(df)
    csv_path, xlsx_path = write(area, county)

    print(f"\n{len(area)} area rows / {len(county)} county rows")
    print(f"wrote {xlsx_path}\n      {csv_path}\n")

    show = ["Rank", "AreaName", "StateAb", f"{SORT_BY}_annual", "RPP",
            f"{SORT_BY}_cost_adj"]
    print(area[show].head(30).to_string(index=False))


if __name__ == "__main__":
    main()

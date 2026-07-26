#!/usr/bin/env python3
"""
Build the static JSON the web app consumes.

Reads the OFLC wage + geography CSVs once and emits, into web/public/data/:

    meta.json              generation metadata (wage year, hours/year, ...)
    areas.json             per-area static metadata (tier, RPP, MSA pop, ...)
    occupations.json       {code, title, areas} manifest for the picker
    soc/<code>.json        per-occupation hourly wages by area (lazy-loaded)

All filtering/ranking happens client-side; this step just crunches the CSVs
down to compact, joinable JSON.

    python scripts/build_web_data.py
"""

import json
import os
from datetime import date

import pandas as pd

import oflc_data as ref

WAGE_FILE = "ALC"                     # standard LCA/PERM prevailing wage
_HERE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(os.path.dirname(_HERE), "web", "public", "data")

# Genuine single cities whose own name contains a hyphen, so they must not be
# split on "-" when picking the lead city. OFLC uses a double hyphen ("--") to
# separate principal cities when one is itself hyphenated, which we handle
# separately; this set covers the remaining case where such a city leads.
HYPHEN_CITIES = {"Winston-Salem"}


def _num(series):
    return pd.to_numeric(series, errors="coerce")


def principal_city(area_name):
    """The lead / biggest city an OFLC area represents.

    "Boston-Cambridge-Newton, MA-NH"      -> "Boston"
    "Salt Lake City-Murray, UT"           -> "Salt Lake City"
    "Scranton--Wilkes-Barre, PA"          -> "Scranton"
    "Winston-Salem, NC"                   -> "Winston-Salem"
    "Sussex Delaware nonmetropolitan area"-> "Sussex Delaware (nonmetro)"
    """
    if "nonmetropolitan" in area_name.lower():
        region = area_name.rsplit(" nonmetropolitan area", 1)[0].strip()
        return f"{region} (nonmetro)"
    lead = area_name.split(",")[0]                 # drop the state suffix
    first = lead.split("--")[0] if "--" in lead else lead
    if first in HYPHEN_CITIES:
        return first
    return first.split("-")[0].strip()


def build_areas(geo):
    """One row per Area with static, SOC-independent metadata."""
    first = (geo.groupby("Area", as_index=False)
                .agg(name=("AreaName", "first"),
                     state=("StateAb", "first"),
                     stateName=("State", "first"),
                     counties=("CountyTownName", "nunique")))

    records = []
    for r in first.itertuples(index=False):
        rpp, rpp_src = ref.rpp_of(r.name, r.state)
        records.append({
            "area": r.Area,
            "name": r.name,
            "city": principal_city(r.name),
            "state": r.state,
            "stateName": r.stateName,
            "tier": ref.tier_of(r.state),
            "nonmetro": "nonmetropolitan" in r.name.lower(),
            "msaPop": ref.METRO_POP.get(r.name),
            "rpp": rpp,
            "rppSource": rpp_src,
            "counties": int(r.counties),
        })
    records.sort(key=lambda x: x["name"])
    return records


def build_counties(geo):
    """One row per county/town, linked to its area, with its own state's tier.
       A metro can span states (Boston = MA + NH), so tier is per county."""
    rows = geo[["Area", "CountyTownName", "StateAb"]].drop_duplicates()
    records = [{
        "area": r.Area,
        "name": r.CountyTownName,
        "state": r.StateAb,
        "tier": ref.tier_of(r.StateAb),
    } for r in rows.itertuples(index=False)]
    records.sort(key=lambda x: (x["state"], x["name"]))
    return records


def build_wages(wage, valid_areas):
    """(occupations manifest, {code: per-area wage rows}), limited to
       valid_areas (territories already dropped)."""
    w = wage.copy()
    for lvl in ("Level1", "Level2", "Level3", "Level4"):
        w[lvl] = _num(w[lvl])

    # "High Wage" rows carry only a capped average, no level estimates.
    label = w.get("Label", pd.Series("", index=w.index)).fillna("")
    w = w[label != "High Wage"]
    w = w[w["Area"].isin(valid_areas)]
    w = w.dropna(subset=["Level1", "Level2", "Level3", "Level4"])
    w["SocCode"] = w["SocCode"].str.strip()

    titles = (pd.read_csv(os.path.join(ref.DATA_DIR, "oes_soc_occs.csv"),
                          dtype=str)
                .set_index("soccode")["Title"].to_dict())

    per_soc, manifest = {}, []
    for code, grp in w.groupby("SocCode"):
        rows = [{
            "area": t.Area,
            "l1": round(float(t.Level1), 2),
            "l2": round(float(t.Level2), 2),
            "l3": round(float(t.Level3), 2),
            "l4": round(float(t.Level4), 2),
        } for t in grp.itertuples(index=False)]
        per_soc[code] = rows
        manifest.append({
            "code": code,
            "title": titles.get(code, code),
            "areas": len(rows),
        })

    manifest.sort(key=lambda x: x["title"])
    return manifest, per_soc


def main():
    print(f"reading OFLC {WAGE_FILE} data from {ref.DATA_DIR} ...")
    wage, geo = ref.load_tables(WAGE_FILE)

    # Drop U.S. territories (PR, GU, VI) everywhere.
    geo = geo[~geo["StateAb"].isin(ref.TERRITORIES)]
    valid_areas = set(geo["Area"])

    areas = build_areas(geo)
    counties = build_counties(geo)
    manifest, per_soc = build_wages(wage, valid_areas)

    soc_dir = os.path.join(OUT_DIR, "soc")
    os.makedirs(soc_dir, exist_ok=True)

    def dump(path, obj):
        with open(path, "w") as f:
            json.dump(obj, f, separators=(",", ":"))

    dump(os.path.join(OUT_DIR, "areas.json"), areas)
    dump(os.path.join(OUT_DIR, "counties.json"), counties)
    dump(os.path.join(OUT_DIR, "occupations.json"), manifest)
    dump(os.path.join(OUT_DIR, "meta.json"), {
        "wageYear": ref.WAGE_YEAR,
        "wageFile": WAGE_FILE,
        "hoursPerYear": ref.HOURS_PER_YEAR,
        "generated": date.today().isoformat(),
        "areaCount": len(areas),
        "countyCount": len(counties),
        "occupationCount": len(manifest),
        "rppYear": 2023,
        "source": "OFLC flag.dol.gov (BLS OEWS) + BEA RPP release 24-59",
    })
    for code, rows in per_soc.items():
        title = next((m["title"] for m in manifest if m["code"] == code), code)
        dump(os.path.join(soc_dir, f"{code}.json"),
             {"code": code, "title": title, "areas": rows})

    print(f"wrote {len(areas)} areas, {len(counties)} counties, "
          f"{len(manifest)} occupations ({len(per_soc)} soc files) -> {OUT_DIR}")


if __name__ == "__main__":
    main()

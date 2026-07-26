#!/usr/bin/env python3
"""
Shared OFLC reference data and loaders.

Both the CLI wage filter (oflc_wage_filter.py) and the web-data builder
(build_web_data.py) import from here so the reference tables live in exactly
one place.
"""

import io
import os
import sys
import zipfile

import pandas as pd

# =============================================================================
# CONSTANTS
# =============================================================================

WAGE_YEAR = "2026-27"          # 2021-22 through 2026-27 are published
HOURS_PER_YEAR = 2080          # OFLC hourly -> annual convention

# Location of the source data. Points at the extracted CSV directory by
# default; may be overridden with the OFLC_DATA_DIR environment variable.
_HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.environ.get(
    "OFLC_DATA_DIR",
    os.path.join(os.path.dirname(_HERE), f"OFLC_Wages_{WAGE_YEAR}"),
)

ZIP_URL = ("https://flag.dol.gov/sites/default/files/wages/"
           f"OFLC_Wages_{WAGE_YEAR}.zip")

# =============================================================================
# REFERENCE DATA
# =============================================================================

# Republican trifecta (governor + both legislative chambers), per Ballotpedia.
# Tier A: held it for the entire Jan-2017 through Jan-2025 window.
TIER_A = {"AL", "AR", "FL", "GA", "ID", "IN", "IA", "MS", "MO", "NE",
          "ND", "OH", "OK", "SC", "SD", "TN", "TX", "UT", "WV", "WY"}
# Tier B: held it for part of that window.
TIER_B = {"AK", "AZ", "KS", "KY", "LA", "MI", "MT", "NH", "NC", "NV", "WI"}
TERRITORIES = {"PR", "GU", "VI"}

# BEA Regional Price Parities, all items, 2023. 100 = national average.
# Source: BEA news release 24-59, Table 2.
# https://www.bea.gov/sites/default/files/2024-12/rpp1224.pdf
STATE_RPP = {
    "AK": 101.7, "AL":  90.0, "AR":  86.5, "AZ": 101.1, "CA": 112.6,
    "CO": 101.4, "CT": 103.7, "DC": 110.8, "DE":  99.3, "FL": 103.5,
    "GA":  96.7, "HI": 108.6, "IA":  88.8, "ID":  91.4, "IL":  98.9,
    "IN":  92.2, "KS":  90.0, "KY":  90.5, "LA":  88.3, "MA": 108.2,
    "MD": 104.0, "ME":  97.1, "MI":  94.2, "MN":  98.4, "MO":  91.8,
    "MS":  87.3, "MT":  90.2, "NC":  94.1, "ND":  88.6, "NE":  90.4,
    "NH": 105.3, "NJ": 108.9, "NM":  90.4, "NV":  97.0, "NY": 107.6,
    "OH":  91.8, "OK":  88.3, "OR": 104.7, "PA":  97.5, "RI": 101.4,
    "SC":  93.2, "SD":  88.1, "TN":  92.5, "TX":  97.2, "UT":  95.0,
    "VA": 100.7, "VT":  96.6, "WA": 108.6, "WI":  93.1, "WV":  89.8,
    "WY":  90.8,
}

# Same source, Table 4 (metro level), keyed to OFLC area names. Partial list -
# anything not listed falls back to its state RPP, flagged in the output.
METRO_RPP = {
    "Baltimore-Columbia-Towson, MD":                102.7,
    "Barnstable Town, MA":                          105.8,
    "Bay City, MI":                                  90.6,
    "Bloomington, IL":                               92.0,
    "Boston-Cambridge-Newton, MA-NH":               111.6,
    "Boulder, CO":                                   99.9,
    "Bridgeport-Stamford-Danbury, CT":              106.5,
    "Burlington-South Burlington, VT":              100.0,
    "Cape Girardeau, MO-IL":                         86.3,
    "Carson City, NV":                               94.1,
    "Charlotte-Concord-Gastonia, NC-SC":             97.0,
    "Chicago-Naperville-Elgin, IL-IN":              102.6,
    "Colorado Springs, CO":                          97.4,
    "Decatur, IL":                                   86.6,
    "Denver-Aurora-Centennial, CO":                 105.5,
    "Detroit-Warren-Dearborn, MI":                   98.0,
    "Durham-Chapel Hill, NC":                        96.6,
    "Fort Collins-Loveland, CO":                     96.6,
    "Goldsboro, NC":                                 89.7,
    "Hartford-West Hartford-East Hartford, CT":     102.6,
    "Hickory-Lenoir-Morganton, NC":                  89.2,
    "Kiryas Joel-Poughkeepsie-Newburgh, NY":        109.7,
    "Las Cruces, NM":                                89.3,
    "Las Vegas-Henderson-North Las Vegas, NV":       97.4,
    "Lewiston, ID-WA":                               87.2,
    "Lexington Park, MD":                           100.2,
    "Los Angeles-Long Beach-Anaheim, CA":           115.5,
    "Manchester-Nashua, NH":                        105.1,
    "Manhattan, KS":                                 90.3,
    "Minneapolis-St. Paul-Bloomington, MN-WI":      104.5,
    "Missoula, MT":                                  93.1,
    "Monroe, LA":                                    83.6,
    "New York-Newark-Jersey City, NY-NJ":           112.5,
    "Owensboro, KY":                                 90.0,
    "Philadelphia-Camden-Wilmington, PA-NJ-DE-MD":  103.5,
    "Phoenix-Mesa-Chandler, AZ":                    105.5,
    "Pittsburgh, PA":                                94.4,
    "Pittsfield, MA":                                93.0,
    "Portland-Vancouver-Hillsboro, OR-WA":          106.6,
    "Providence-Warwick, RI-MA":                    100.9,
    "Riverside-San Bernardino-Ontario, CA":         107.9,
    "Rochester, MN":                                 93.1,
    "Rockford, IL":                                  90.1,
    "Sacramento-Roseville-Folsom, CA":              108.9,
    "San Diego-Chula Vista-Carlsbad, CA":           111.5,
    "San Francisco-Oakland-Fremont, CA":            118.2,
    "San Jose-Sunnyvale-Santa Clara, CA":           112.9,
    "Santa Fe, NM":                                  93.4,
    "Seattle-Tacoma-Bellevue, WA":                  113.0,
    "Springfield, MA":                               98.4,
    "St. Louis, MO-IL":                              96.3,
    "State College, PA":                             93.2,
    "Topeka, KS":                                    85.9,
    "Washington-Arlington-Alexandria, DC-VA-MD-WV": 108.6,
    "Wilmington, NC":                                97.1,
    "Worcester, MA":                                102.0,
    "Yuba City, CA":                                103.6,
}

# Approximate MSA populations, US Census Bureau 2024 vintage, rounded.
# Complete only down to ~2.4M (Pittsburgh).
METRO_POP = {
    "New York-Newark-Jersey City, NY-NJ":           19_940_000,
    "Los Angeles-Long Beach-Anaheim, CA":           12_930_000,
    "Chicago-Naperville-Elgin, IL-IN":               9_410_000,
    "Dallas-Fort Worth-Arlington, TX":               8_340_000,
    "Houston-Pasadena-The Woodlands, TX":            7_800_000,
    "Miami-Fort Lauderdale-West Palm Beach, FL":     6_460_000,
    "Atlanta-Sandy Springs-Roswell, GA":             6_410_000,
    "Washington-Arlington-Alexandria, DC-VA-MD-WV":  6_390_000,
    "Philadelphia-Camden-Wilmington, PA-NJ-DE-MD":   6_310_000,
    "Phoenix-Mesa-Chandler, AZ":                     5_190_000,
    "Boston-Cambridge-Newton, MA-NH":                5_030_000,
    "Riverside-San Bernardino-Ontario, CA":          4_700_000,
    "San Francisco-Oakland-Fremont, CA":             4_650_000,
    "Detroit-Warren-Dearborn, MI":                   4_400_000,
    "Seattle-Tacoma-Bellevue, WA":                   4_150_000,
    "Minneapolis-St. Paul-Bloomington, MN-WI":       3_760_000,
    "Tampa-St. Petersburg-Clearwater, FL":           3_420_000,
    "San Diego-Chula Vista-Carlsbad, CA":            3_300_000,
    "Denver-Aurora-Centennial, CO":                  3_010_000,
    "Baltimore-Columbia-Towson, MD":                 2_860_000,
    "Orlando-Kissimmee-Sanford, FL":                 2_850_000,
    "Charlotte-Concord-Gastonia, NC-SC":             2_840_000,
    "St. Louis, MO-IL":                              2_800_000,
    "San Antonio-New Braunfels, TX":                 2_700_000,
    "Portland-Vancouver-Hillsboro, OR-WA":           2_510_000,
    "Austin-Round Rock-San Marcos, TX":              2_500_000,
    "Sacramento-Roseville-Folsom, CA":               2_430_000,
    "Pittsburgh, PA":                                2_420_000,
    "Las Vegas-Henderson-North Las Vegas, NV":       2_400_000,
}


# =============================================================================
# HELPERS
# =============================================================================

def tier_of(state_ab):
    """Political tier label for a state abbreviation."""
    if state_ab in TERRITORIES:
        return "Territory"
    if state_ab in TIER_A:
        return "A - always R"
    if state_ab in TIER_B:
        return "B - partly R"
    return "Not red"


def rpp_of(area_name, state_ab):
    """(RPP value, source label) for an area, metro first then state proxy."""
    if area_name in METRO_RPP:
        return METRO_RPP[area_name], "BEA metro"
    if state_ab in STATE_RPP:
        return STATE_RPP[state_ab], "BEA state (proxy)"
    return None, "not published"


def load_tables(wage_file="ALC"):
    """Return (wage_df, geography_df) from the CSV dir, a zip, or the DOL URL."""
    wage_name = f"{wage_file}_Export.csv"

    if os.path.isdir(DATA_DIR):
        read = lambda n: pd.read_csv(os.path.join(DATA_DIR, n), dtype=str)
        return read(wage_name), read("Geography.csv")

    if os.path.isfile(DATA_DIR) and DATA_DIR.endswith(".zip"):
        zf = zipfile.ZipFile(DATA_DIR)
    else:
        import requests
        print(f"downloading {ZIP_URL} ...")
        resp = requests.get(ZIP_URL, timeout=300)
        resp.raise_for_status()
        zf = zipfile.ZipFile(io.BytesIO(resp.content))

    def member(suffix):
        hits = [n for n in zf.namelist() if n.endswith(suffix)]
        if not hits:
            sys.exit(f"{suffix} not found in archive. Contents:\n  "
                     + "\n  ".join(zf.namelist()))
        return pd.read_csv(zf.open(hits[0]), dtype=str)

    return member(wage_name), member("Geography.csv")

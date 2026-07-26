import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { GroupRow, Tier } from "../lib/types";
import { money, pop, usd2 } from "../lib/format";
import { captureOffsets, countUp, flipRows, revealRows } from "../anim/motion";

const TIER_CLASS: Record<Tier, string> = {
  "A - always R": "tier tier--a",
  "B - partly R": "tier tier--b",
  Territory: "tier tier--t",
  "Not red": "tier tier--n",
};

const TIER_SHORT: Record<Tier, string> = {
  "A - always R": "Trifecta",
  "B - partly R": "Partly R",
  Territory: "Territory",
  "Not red": "Not red",
};

// color-only modifier for the small county dots (no base .tier pseudo-element)
const TIER_DOT: Record<Tier, string> = {
  "A - always R": "tier--a",
  "B - partly R": "tier--b",
  Territory: "tier--t",
  "Not red": "tier--n",
};

function TierChip({ tier }: { tier: Tier | "Mixed" }) {
  if (tier === "Mixed") return <span className="tier tier--mixed">Mixed</span>;
  return <span className={TIER_CLASS[tier]}>{TIER_SHORT[tier]}</span>;
}

/** Primary metric cell: manages its own count-up so React never fights anime
 *  over the text node. */
function Figure({ value }: { value: number | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value == null) {
      el.textContent = "—";
      prev.current = 0;
      return;
    }
    countUp(el, value, prev.current);
    prev.current = value;
  }, [value]);
  return <span className="fig fig--primary" ref={ref} />;
}

interface Props {
  rows: GroupRow[];
  costAdjust: boolean;
  occKey: string;
  limit: number;
  onLimit: (n: number) => void;
}

export function RankTable({ rows, costAdjust, occKey, limit, onLimit }: Props) {
  const visible = rows.slice(0, limit);
  const rowEls = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const prevOffsets = useRef<Map<string, number>>(new Map());
  const lastOcc = useRef<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useLayoutEffect(() => {
    const entries = visible
      .map((r) => ({ key: r.area, el: rowEls.current.get(r.area)! }))
      .filter((e) => e.el);

    if (lastOcc.current !== occKey) {
      revealRows(entries.map((e) => e.el));
      lastOcc.current = occKey;
    } else {
      flipRows(entries, prevOffsets.current);
    }
    prevOffsets.current = captureOffsets(entries);
  });

  const toggle = (area: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      next.has(area) ? next.delete(area) : next.add(area);
      return next;
    });

  const primary = (r: GroupRow): number | null =>
    costAdjust ? r.costAdjusted : r.annual;
  const secondary = (r: GroupRow): number | null =>
    costAdjust ? r.annual : r.costAdjusted;

  return (
    <div className="table-wrap">
      <table className="rank-table">
        <thead>
          <tr>
            <th className="col-rank">#</th>
            <th className="col-area">City · counties</th>
            <th className="col-num">Metro pop</th>
            <th className="col-num">RPP</th>
            <th className="col-num">Hourly</th>
            <th className={"col-num" + (costAdjust ? "" : " is-primary")}>
              Annual
            </th>
            <th className={"col-num" + (costAdjust ? " is-primary" : "")}>
              Cost-adjusted
            </th>
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => {
            const isOpen = expanded.has(r.area);
            const n = r.counties.length;
            return (
              <Fragment key={r.area}>
                <tr
                  className={"grp" + (isOpen ? " is-open" : "")}
                  ref={(el) => {
                    if (el) rowEls.current.set(r.area, el);
                    else rowEls.current.delete(r.area);
                  }}
                >
                  <td className="col-rank">
                    <span className="rank-num">{i + 1}</span>
                  </td>
                  <td className="col-area">
                    <span className="area-name">{r.city}</span>
                    <span className="area-meta">
                      <TierChip tier={r.tier} />
                      <button
                        type="button"
                        className="county-toggle"
                        aria-expanded={isOpen}
                        onClick={() => toggle(r.area)}
                      >
                        <span className={"chev" + (isOpen ? " is-open" : "")}>
                          ▸
                        </span>
                        {n} {n === 1 ? "county" : "counties"}
                      </button>
                      <span className="area-metro">{r.metro}</span>
                    </span>
                  </td>
                  <td className="col-num dim">{pop(r.msaPop)}</td>
                  <td className="col-num dim">
                    {r.rpp == null ? "—" : r.rpp.toFixed(1)}
                    {r.rppSource === "BEA state (proxy)" && (
                      <span className="rpp-proxy" title="State-level proxy">
                        *
                      </span>
                    )}
                  </td>
                  <td className="col-num dim">{usd2.format(r.hourly)}</td>
                  {costAdjust ? (
                    <>
                      <td className="col-num dim">{money(r.annual)}</td>
                      <td className="col-num">
                        <Figure value={primary(r)} />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className="col-num">
                        <Figure value={primary(r)} />
                      </td>
                      <td className="col-num dim">{money(secondary(r))}</td>
                    </>
                  )}
                </tr>
                {isOpen && (
                  <tr className="expand-row">
                    <td />
                    <td colSpan={6}>
                      <div className="county-chips">
                        {r.counties.map((c) => (
                          <span key={c.name + c.state} className="county-chip">
                            <span className={"dot " + TIER_DOT[c.tier]} />
                            {c.name}, {c.state}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      {rows.length > limit && (
        <button className="show-more" onClick={() => onLimit(limit + 50)}>
          Show more — {rows.length - limit} cities hidden
        </button>
      )}
      <p className="table-foot">
        Every county in a metro shares one OFLC wage — rows are grouped by city;
        expand to see the counties. * marks a state-level cost-of-living proxy.
        RPP 100 = national average.
      </p>
    </div>
  );
}

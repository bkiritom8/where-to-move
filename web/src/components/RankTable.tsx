import { useLayoutEffect, useRef } from "react";
import type { RankedRow, Tier } from "../lib/types";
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

const rowKey = (r: RankedRow): string => `${r.area}::${r.county}::${r.state}`;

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
  rows: RankedRow[];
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

  useLayoutEffect(() => {
    const entries = visible
      .map((r) => ({ key: rowKey(r), el: rowEls.current.get(rowKey(r))! }))
      .filter((e) => e.el);

    if (lastOcc.current !== occKey) {
      revealRows(entries.map((e) => e.el));
      lastOcc.current = occKey;
    } else {
      flipRows(entries, prevOffsets.current);
    }
    prevOffsets.current = captureOffsets(entries);
  });

  const primary = (r: RankedRow): number | null =>
    costAdjust ? r.costAdjusted : r.annual;
  const secondary = (r: RankedRow): number | null =>
    costAdjust ? r.annual : r.costAdjusted;

  return (
    <div className="table-wrap">
      <table className="rank-table">
        <thead>
          <tr>
            <th className="col-rank">#</th>
            <th className="col-area">City · county</th>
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
            const key = rowKey(r);
            return (
            <tr
              key={key}
              ref={(el) => {
                if (el) rowEls.current.set(key, el);
                else rowEls.current.delete(key);
              }}
            >
              <td className="col-rank">
                <span className="rank-num">{i + 1}</span>
              </td>
              <td className="col-area">
                <span className="area-name">{r.city}</span>
                <span className="area-meta">
                  <span className={TIER_CLASS[r.tier]}>{TIER_SHORT[r.tier]}</span>
                  <span className="area-counties">
                    {r.county}, {r.state}
                  </span>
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
            );
          })}
        </tbody>
      </table>

      {rows.length > limit && (
        <button className="show-more" onClick={() => onLimit(limit + 50)}>
          Show more — {rows.length - limit} counties hidden
        </button>
      )}
      <p className="table-foot">
        * cost-of-living uses a state-level proxy where no metro figure is
        published. RPP 100 = national average.
      </p>
    </div>
  );
}

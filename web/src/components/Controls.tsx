import {
  LEVEL_LABELS,
  METRO_POP_OPTIONS,
  type FilterState,
  type WageLevel,
} from "../lib/types";

interface Props {
  filters: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
}

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className={"toggle" + (disabled ? " is-disabled" : "")}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="toggle-track" aria-hidden="true">
        <span className="toggle-thumb" />
      </span>
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        {hint && <span className="toggle-hint">{hint}</span>}
      </span>
    </label>
  );
}

export function Controls({ filters, onChange }: Props) {
  return (
    <aside className="controls">
      <section className="control-group">
        <h3 className="control-title">Wage level</h3>
        <div className="segmented">
          {(Object.keys(LEVEL_LABELS) as WageLevel[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={"seg" + (filters.level === lvl ? " is-on" : "")}
              onClick={() => onChange({ level: lvl })}
            >
              {lvl.toUpperCase()}
            </button>
          ))}
        </div>
        <p className="control-note">{LEVEL_LABELS[filters.level]}</p>
      </section>

      <section className="control-group">
        <h3 className="control-title">Ranking</h3>
        <Toggle
          label="Adjust for cost of living"
          hint="Divide by BEA Regional Price Parity"
          checked={filters.costAdjust}
          onChange={(v) => onChange({ costAdjust: v })}
        />
        <div className="segmented segmented--wide">
          <button
            type="button"
            className={"seg" + (!filters.ascending ? " is-on" : "")}
            onClick={() => onChange({ ascending: false })}
          >
            Highest first
          </button>
          <button
            type="button"
            className={"seg" + (filters.ascending ? " is-on" : "")}
            onClick={() => onChange({ ascending: true })}
          >
            Lowest first
          </button>
        </div>
      </section>

      <section className="control-group">
        <h3 className="control-title">Filters</h3>
        <Toggle
          label="Hide Republican-trifecta states"
          hint="Governor + both chambers, 2017–2025"
          checked={filters.hideTrifecta}
          onChange={(v) => onChange({ hideTrifecta: v })}
        />
        <Toggle
          label="Also hide partly-Republican states"
          hint="Trifecta for part of that window"
          checked={filters.includePartial}
          disabled={!filters.hideTrifecta}
          onChange={(v) => onChange({ includePartial: v })}
        />
        <Toggle
          label="Metro areas only"
          hint="Drop rural / nonmetropolitan"
          checked={filters.metroOnly}
          onChange={(v) => onChange({ metroOnly: v })}
        />
      </section>

      <section className="control-group">
        <h3 className="control-title">Minimum metro size</h3>
        <div className="segmented segmented--stack">
          {METRO_POP_OPTIONS.map((opt) => (
            <button
              key={String(opt.value)}
              type="button"
              className={
                "seg" + (filters.minMetroPop === opt.value ? " is-on" : "")
              }
              onClick={() => onChange({ minMetroPop: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}

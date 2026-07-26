import { useEffect, useMemo, useRef, useState } from "react";
import type { OccupationMeta } from "../lib/types";

interface Props {
  occupations: OccupationMeta[];
  value: string | null;
  onChange: (code: string) => void;
}

export function OccupationPicker({ occupations, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  const current = occupations.find((o) => o.code === value);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = q
      ? occupations.filter(
          (o) =>
            o.title.toLowerCase().includes(q) || o.code.includes(q),
        )
      : occupations;
    return pool.slice(0, 60);
  }, [occupations, query]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const choose = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery("");
  };

  return (
    <div className="picker" ref={boxRef}>
      <button
        type="button"
        className="picker-trigger"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="picker-label">Occupation</span>
        <span className="picker-value">
          {current ? current.title : "Choose an occupation…"}
        </span>
        {current && <span className="picker-code">SOC {current.code}</span>}
      </button>

      {open && (
        <div className="picker-pop">
          <input
            autoFocus
            className="picker-search"
            placeholder="Search 846 occupations…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown")
                setActive((a) => Math.min(a + 1, matches.length - 1));
              else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
              else if (e.key === "Enter" && matches[active])
                choose(matches[active].code);
              else if (e.key === "Escape") setOpen(false);
            }}
          />
          <ul className="picker-list" role="listbox">
            {matches.map((o, i) => (
              <li
                key={o.code}
                role="option"
                aria-selected={o.code === value}
                className={
                  "picker-item" +
                  (i === active ? " is-active" : "") +
                  (o.code === value ? " is-selected" : "")
                }
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(o.code);
                }}
              >
                <span className="picker-item-title">{o.title}</span>
                <span className="picker-item-meta">{o.areas} areas</span>
              </li>
            ))}
            {matches.length === 0 && (
              <li className="picker-empty">No matches for “{query}”.</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

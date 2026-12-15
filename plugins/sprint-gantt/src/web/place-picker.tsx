import { Fragment, type KeyboardEvent, useState } from "react";

export type PlaceOption = { value: string; label: string; group: string };

type Props = {
  label: string;
  searchLabel: string;
  noMatch: string;
  value: string;
  options: readonly PlaceOption[];
  onChange: (value: string) => void;
};

// A dropdown of places for a new task, grouped by Sprint, that narrows as
// you type: with many tasks a plain list grows too long to scan.
export function PlacePicker(props: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const current = props.options.find((o) => o.value === props.value);
  const words = query.trim().toLowerCase();
  const shown = props.options.filter(
    (o) => !words || `${o.group} ${o.label}`.toLowerCase().includes(words),
  );

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
  };
  const pick = (value: string) => {
    props.onChange(value);
    close();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => Math.min(Math.max(a + step, 0), shown.length - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const option = shown[active];
      if (option) pick(option.value);
    }
  };

  return (
    <div
      className="ksg-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <button
        type="button"
        className="ksg-input ksg-picker-button ksg-truncate"
        aria-label={props.label}
        title={props.label}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {current?.label ?? ""}
      </button>
      {open && (
        <div className="ksg-picker-pop">
          <input
            className="ksg-input"
            aria-label={props.searchLabel}
            placeholder={props.searchLabel}
            // oxlint-disable-next-line jsx-a11y/no-autofocus -- the search box is what opening the picker is for
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <div
            className="ksg-picker-list"
            role="group"
            aria-label={props.label}
          >
            {shown.length === 0 && (
              <span className="ksg-muted ksg-picker-empty">
                {props.noMatch}
              </span>
            )}
            {shown.map((option, index) => (
              <Fragment key={option.value}>
                {(index === 0 || shown[index - 1]?.group !== option.group) && (
                  <span className="ksg-picker-group">{option.group}</span>
                )}
                <button
                  type="button"
                  aria-pressed={option.value === props.value}
                  className={`ksg-picker-option ksg-truncate${index === active ? " ksg-active" : ""}`}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => pick(option.value)}
                >
                  {option.label}
                </button>
              </Fragment>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

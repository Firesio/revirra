import type { ReactElement } from "react";

export interface TabOption<T extends string> {
  readonly id: T;
  readonly label: string;
}

/** One row of choices, used for panel tabs, dialog tabs and settings alike. */
export function Tabs<T extends string>(props: { readonly label: string; readonly options: readonly TabOption<T>[]; readonly value: T; readonly onChange: (next: T) => void }): ReactElement {
  return (
    <div className="tab-row" role="tablist" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={o.id === props.value} className={o.id === props.value ? "tab-btn active" : "tab-btn"} onClick={() => props.onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

"use client";

import { useId, useMemo, useState } from "react";
import type { ClientOption } from "./note-model";
import styles from "./notes.module.css";
import useKeyboardListNavigation from "@/lib/hooks/useKeyboardListNavigation";

export default function ClientPicker({ clients, value, onChange, disabled = false }: {
  clients: ClientOption[];
  value: number | null;
  onChange: (clientId: number | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const selected = clients.find((client) => client.id === value);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => clients.filter((client) => client.full_name.toLowerCase().includes(query.toLowerCase())).slice(0, 12), [clients, query]);
  const select = (client: ClientOption) => { onChange(client.id); setQuery(""); setOpen(false); };
  const { activeIndex, setActiveIndex, onKeyDown } = useKeyboardListNavigation({ items: matches, isOpen: open, onSelect: select });
  return <div className={styles.picker}>
    <label htmlFor={id}>Client</label>
    <input id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-options`} aria-autocomplete="list"
      aria-activedescendant={open && activeIndex >= 0 ? `${id}-${activeIndex}` : undefined}
      value={selected?.full_name ?? query} placeholder="Search client name" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} disabled={disabled}
      onChange={(event) => { setQuery(event.target.value); onChange(null); setOpen(true); setActiveIndex(-1); }}
      onFocus={() => { if (!selected) setOpen(true); }}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); else onKeyDown(event); }} />
    {open && <div id={`${id}-options`} role="listbox" className={styles.options}>
      {matches.map((client, index) => <button key={client.id} id={`${id}-${index}`} type="button" role="option" aria-selected={index === activeIndex}
        onMouseDown={(event) => event.preventDefault()} onClick={() => select(client)}>{client.full_name}</button>)}
      {!matches.length && <span>No matching clients.</span>}
    </div>}
  </div>;
}

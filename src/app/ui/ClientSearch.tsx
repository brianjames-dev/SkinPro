"use client";

import { useMemo, useState } from "react";
import useKeyboardListNavigation from "@/lib/hooks/useKeyboardListNavigation";
import Button from "./Button";
import Field from "./Field";
import SearchMenu from "./SearchMenu";
import styles from "../clients/clients.module.css";

type SearchClient = {
  id: number;
  full_name: string;
  primary_phone?: string | null;
};

type ClientSearchProps = {
  clients: SearchClient[];
  loading?: boolean;
  onSelect: (clientId: number) => void | Promise<void>;
  onClear?: () => void;
  onAddClient?: (initialName: string) => void;
};

/** Search text is independent of the caller's selected client and draft. */
export default function ClientSearch({ clients, loading = false, onSelect, onClear, onAddClient }: ClientSearchProps) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return normalized ? clients.filter((client) => client.full_name.toLowerCase().includes(normalized)) : clients;
  }, [clients, query]);
  const hasQuery = query.trim().length > 0;
  const select = (client: SearchClient) => {
    clear();
    // The owner decides when a client switch may proceed through its draft guard.
    void onSelect(client.id);
  };
  const { activeIndex, setActiveIndex, onKeyDown } = useKeyboardListNavigation({
    items: matches,
    isOpen: hasQuery,
    onSelect: select
  });
  const clear = () => {
    setQuery("");
    setActiveIndex(-1);
  };
  const search = () => setQuery((value) => value.trim());

  return <div className={styles.clientSearchPanel}>
    <div className={styles.clientSearchRow}>
      <Field>
        <input
          className={styles.input}
          name="search"
          placeholder="Search client name"
          value={query}
          aria-label="Search client name"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(event) => { setQuery(event.target.value); setActiveIndex(-1); }}
          onKeyDown={(event) => {
            if (onKeyDown(event)) return;
            if (event.key === "Enter") { event.preventDefault(); search(); }
          }}
        />
      </Field>
      <div className={styles.clientSearchActions}>
        <Button variant="secondary" type="button" onClick={search}>Search</Button>
        <Button variant="secondary" type="button" onClick={() => { clear(); onClear?.(); }} className={styles.cancelButton}>Clear</Button>
        {onAddClient && <Button type="button" onClick={() => { onAddClient(query.trim()); clear(); }}>Add Client</Button>}
      </div>
    </div>
    <SearchMenu
      show={hasQuery}
      loading={loading}
      loadingMessage="Loading clients..."
      emptyMessage="No clients found."
      items={matches}
      activeIndex={activeIndex}
      onActiveIndexChange={setActiveIndex}
      getKey={(client) => client.id}
      getLabel={(client) => client.full_name}
      getMeta={(client) => client.primary_phone || "No phone"}
      onSelect={select}
      containerClassName={styles.clientSearchResults}
      listClassName={styles.clientSearchList}
      itemClassName={styles.clientItem}
      itemActiveClassName={styles.clientItemSelected}
      labelClassName={styles.clientItemName}
      metaClassName={styles.notice}
      labelElement="div"
      metaElement="div"
    />
  </div>;
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./clients/clients.module.css";
import Button from "./ui/Button";
import ButtonLink from "./ui/ButtonLink";
import Field from "./ui/Field";
import Notice from "./ui/Notice";
import { formatAddress } from "@/lib/format";
import { onDataChanged } from "@/lib/clientEvents";
import { useActivePanel } from "./ui/ActivePanel";

type Client = {
  id: number;
  full_name: string;
  gender?: string | null;
  birthdate?: string | null;
  primary_phone?: string | null;
  start_date?: string | null;
  email?: string | null;
  address1?: string | null;
  address2?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
};

type ClientsResponse = {
  clients: Client[];
  error?: string;
};

export default function DashboardClients({
  rootTabs
}: {
  rootTabs: React.ReactNode;
}) {
  const router = useRouter();
  const active = useActivePanel();
  const [allClients, setAllClients] = useState<Client[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const loaded = useRef(false);
  const previousQuery = useRef(searchQuery);
  const scrolledSelection = useRef<number | null>(null);
  const tooltipId = useId();
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [cellTooltip, setCellTooltip] = useState<{
    anchor: HTMLSpanElement;
    value: string;
  } | null>(null);

  useEffect(() => {
    setCellTooltip(null);
  }, [active, allClients, searchQuery]);

  useLayoutEffect(() => {
    if (!active || !cellTooltip) return;
    const positionTooltip = () => {
      const tooltip = tooltipRef.current;
      if (!tooltip) return;
      const anchor = cellTooltip.anchor.getBoundingClientRect();
      const container = cellTooltip.anchor.closest("table")?.parentElement?.getBoundingClientRect();
      if (!cellTooltip.anchor.isConnected || anchor.bottom <= 0 || anchor.top >= window.innerHeight ||
        anchor.right <= 0 || anchor.left >= window.innerWidth ||
        (container && (anchor.bottom <= container.top || anchor.top >= container.bottom ||
          anchor.right <= container.left || anchor.left >= container.right))) {
        setCellTooltip(null);
        return;
      }
      const bounds = tooltip.getBoundingClientRect();
      const inset = 12;
      tooltip.style.left = `${Math.max(inset, Math.min(anchor.left, window.innerWidth - bounds.width - inset))}px`;
      const below = anchor.bottom - 1;
      const top = below + bounds.height <= window.innerHeight - inset
        ? below
        : anchor.top - bounds.height + 1;
      tooltip.style.top = `${Math.max(inset, top)}px`;
    };
    const dismissTooltip = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCellTooltip(null);
    };
    positionTooltip();
    window.addEventListener("resize", positionTooltip);
    window.addEventListener("scroll", positionTooltip, true);
    window.addEventListener("keydown", dismissTooltip);
    return () => {
      window.removeEventListener("resize", positionTooltip);
      window.removeEventListener("scroll", positionTooltip, true);
      window.removeEventListener("keydown", dismissTooltip);
    };
  }, [active, cellTooltip]);

  useEffect(() => onDataChanged(({ scope }) => {
    if (scope === "clients") setRevision((value) => value + 1);
  }), []);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const loadClients = async () => {
      setLoading(!loaded.current);
      try {
        const response = await fetch("/api/clients?limit=10000", { signal: controller.signal });
        const data = (await response.json()) as ClientsResponse;
        if (!response.ok) throw new Error(data.error ?? "Failed to load clients");
        if (controller.signal.aborted) return;
        const nextClients = data.clients ?? [];
        setAllClients(nextClients);
        // Only a deleted client invalidates a selection during revalidation.
        setSelectedClientId((id) => nextClients.some((client) => client.id === id) ? id : null);
        loaded.current = true;
        setError(null);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Unexpected error");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void loadClients();
    return () => controller.abort();
  }, [active, revision]);

  const filteredClients = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    if (!normalizedQuery) {
      return allClients;
    }
    return allClients.filter((client) =>
      client.full_name.toLowerCase().includes(normalizedQuery)
    );
  }, [allClients, searchQuery]);

  useEffect(() => {
    // Editing the search can deselect a row; a background profile update cannot.
    if (previousQuery.current === searchQuery) return;
    previousQuery.current = searchQuery;
    if (!selectedClientId) {
      return;
    }
    const stillVisible = filteredClients.some(
      (client) => client.id === selectedClientId
    );
    if (!stillVisible) {
      setSelectedClientId(null);
    }
  }, [filteredClients, searchQuery, selectedClientId]);

  useEffect(() => {
    if (!selectedClientId) {
      scrolledSelection.current = null;
      return;
    }
    if (!active || selectedClientId === scrolledSelection.current) {
      return;
    }
    scrolledSelection.current = selectedClientId;
    const row = document.getElementById(`client-row-${selectedClientId}`);
    if (row) {
      row.scrollIntoView({ block: "nearest" });
    }
  }, [active, selectedClientId]);

  const handleSearch = () => {
    setSearchQuery((prev) => prev.trim());
  };

  const handleSearchSelectClient = (clientId: number) => {
    setSelectedClientId(clientId);
  };

  const handleSearchOpenWorkspace = (clientId: number) => {
    handleSearchSelectClient(clientId);
    openWorkspace(clientId);
  };

  const handleClear = () => {
    setSearchQuery("");
  };

  const openWorkspace = (clientId: number) => {
    router.push(`/clients?clientId=${clientId}`, { scroll: false });
  };

  const handleOpenWorkspace = () => {
    if (selectedClientId) {
      openWorkspace(selectedClientId);
    }
  };

  const handleTableKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>
  ) => {
    if (filteredClients.length === 0) {
      return;
    }

    const currentIndex = filteredClients.findIndex(
      (client) => client.id === selectedClientId
    );

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex =
        currentIndex < 0
          ? 0
          : Math.min(currentIndex + 1, filteredClients.length - 1);
      setSelectedClientId(filteredClients[nextIndex].id);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      const nextIndex =
        currentIndex < 0
          ? filteredClients.length - 1
          : Math.max(currentIndex - 1, 0);
      setSelectedClientId(filteredClients[nextIndex].id);
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      setSelectedClientId(filteredClients[0].id);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      setSelectedClientId(filteredClients[filteredClients.length - 1].id);
      return;
    }

    if (event.key === "Enter" && selectedClientId) {
      event.preventDefault();
      openWorkspace(selectedClientId);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setSelectedClientId(null);
    }
  };

  const renderCell = (value: string, index: number, clientId: number) => {
    const cellId = `${tooltipId}-${clientId}-${index}`;
    const revealValue = (event: React.MouseEvent<HTMLSpanElement> | React.FocusEvent<HTMLSpanElement>) => {
      const anchor = event.currentTarget;
      if (anchor.scrollWidth > anchor.clientWidth) {
        setCellTooltip((current) => current?.anchor === anchor && current.value === value
          ? current
          : { anchor, value });
      } else {
        setCellTooltip(null);
      }
    };
    return (
      <td key={index}>
        <span
          id={cellId}
          className={styles.clientsCellValue}
          tabIndex={0}
          aria-describedby={cellTooltip?.anchor.id === cellId ? tooltipId : undefined}
          onMouseEnter={revealValue}
          onFocus={revealValue}
          onMouseLeave={(event) => {
            const anchor = event.currentTarget;
            if (document.activeElement === anchor ||
              (event.relatedTarget instanceof Node && tooltipRef.current?.contains(event.relatedTarget))) return;
            setCellTooltip((current) => current?.anchor === anchor ? null : current);
          }}
          onBlur={() => setCellTooltip(null)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && cellTooltip) {
              event.preventDefault();
              event.stopPropagation();
              setCellTooltip(null);
            }
          }}
        >
          {value}
        </span>
      </td>
    );
  };

  const renderRows = () => {
    if (loading) {
      return (
        <tr>
          <td className={styles.tableEmpty} colSpan={7}>
            Loading clients...
          </td>
        </tr>
      );
    }

    if (error && !loaded.current) {
      return (
        <tr>
          <td className={styles.tableEmpty} colSpan={7}>
            API error: {error}
          </td>
        </tr>
      );
    }

    if (filteredClients.length === 0) {
      return (
        <tr>
          <td className={styles.tableEmpty} colSpan={7}>
            No clients found.
          </td>
        </tr>
      );
    }

    return filteredClients.map((client) => (
      <tr
        key={client.id}
        id={`client-row-${client.id}`}
        className={
          selectedClientId === client.id ? styles.tableRowSelected : undefined
        }
        onClick={() => handleSearchSelectClient(client.id)}
        onFocus={() => handleSearchSelectClient(client.id)}
        onDoubleClick={() => {
          handleSearchOpenWorkspace(client.id);
        }}
        role="option"
        aria-selected={selectedClientId === client.id}
      >
        {[
          client.full_name || "-",
          client.gender || "-",
          client.birthdate || "-",
          client.primary_phone || "-",
          client.start_date || "-",
          client.email || "-",
          formatAddress(client) || "-"
        ].map((value, index) => renderCell(value, index, client.id))}
      </tr>
    ));
  };

  const addClientName = searchQuery.trim();
  const addClientHref = addClientName
    ? `/clients?newClient=1&overview=info&newClientName=${encodeURIComponent(
        addClientName
      )}`
    : "/clients?newClient=1&overview=info";

  return (
    <section
      className={`${styles.panel} ${styles.workspacePanel} ${styles.clientsTablePanel}`}
    >
      <div className={styles.section}>
        <div className={styles.sectionHeaderRow}>
          {rootTabs}
          <div className={styles.sectionHeaderActions}>
            <Button
              type="button"
              onClick={handleOpenWorkspace}
              disabled={!selectedClientId}
            >
              Open Workspace
            </Button>
          </div>
        </div>

        <div className={styles.searchBar}>
          <Field>
            <input
              className={styles.input}
              name="search"
              placeholder="Search client name"
              value={searchQuery}
              aria-label="Search client name"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" && filteredClients.length > 0) {
                  event.preventDefault();
                  const currentIndex = filteredClients.findIndex(
                    (client) => client.id === selectedClientId
                  );
                  const nextIndex =
                    currentIndex < 0
                      ? 0
                      : Math.min(currentIndex + 1, filteredClients.length - 1);
                  setSelectedClientId(filteredClients[nextIndex].id);
                  return;
                }

                if (event.key === "ArrowUp" && filteredClients.length > 0) {
                  event.preventDefault();
                  const currentIndex = filteredClients.findIndex(
                    (client) => client.id === selectedClientId
                  );
                  const nextIndex = currentIndex <= 0 ? 0 : currentIndex - 1;
                  setSelectedClientId(filteredClients[nextIndex].id);
                  return;
                }

                if (event.key === "Enter") {
                  event.preventDefault();
                  if (selectedClientId) {
                    handleSearchOpenWorkspace(selectedClientId);
                    return;
                  }
                  handleSearch();
                }
              }}
            />
          </Field>
          <Button variant="secondary" type="button" onClick={handleSearch}>
            Search
          </Button>
          <Button
            variant="secondary"
            type="button"
            onClick={handleClear}
            className={styles.cancelButton}
          >
            Clear
          </Button>
          <ButtonLink variant="secondary" href={addClientHref}>
            Add Client
          </ButtonLink>
        </div>

        {error && loaded.current && <Notice>Could not refresh clients: {error}</Notice>}

        <div
          className={styles.tableWrap}
          tabIndex={0}
          role="listbox"
          aria-label="Client directory"
          onKeyDown={handleTableKeyDown}
          onMouseDown={(event) => {
            if (!(event.target instanceof Element) || !event.target.closest("span[tabindex='0']")) {
              event.currentTarget.focus();
            }
          }}
        >
          <table className={styles.clientsTable}>
            <colgroup>
              <col className={styles.clientsNameColumn} />
              <col className={styles.clientsGenderColumn} />
              <col className={styles.clientsBirthdateColumn} />
              <col className={styles.clientsPhoneColumn} />
              <col className={styles.clientsStartDateColumn} />
              <col className={styles.clientsEmailColumn} />
              <col className={styles.clientsAddressColumn} />
            </colgroup>
            <thead>
              <tr>
                <th>Name</th>
                <th>Gender</th>
                <th>Birthdate</th>
                <th>Primary #</th>
                <th>Start Date</th>
                <th>Email</th>
                <th>Address</th>
              </tr>
            </thead>
            <tbody>{renderRows()}</tbody>
          </table>
        </div>
      </div>
      {active && cellTooltip && createPortal(
        <div
          ref={tooltipRef}
          id={tooltipId}
          role="tooltip"
          className={styles.clientsCellTooltip}
          onMouseLeave={() => {
            if (document.activeElement !== cellTooltip.anchor) setCellTooltip(null);
          }}
        >
          {cellTooltip.value}
        </div>,
        document.body
      )}
    </section>
  );
}

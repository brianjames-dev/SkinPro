"use client";

import { useState } from "react";
import Link from "next/link";
import ClientSearch from "./ui/ClientSearch";
import ClientNotesPanel from "./notes/ClientNotesPanel";
import useClients from "./notes/useClients";
import { useUnsavedChangesContext } from "./ui/UnsavedChangesContext";
import styles from "./clients/clients.module.css";
import noteStyles from "./notes/notes.module.css";

export default function DashboardNotes({ rootTabs }: { rootTabs: React.ReactNode }) {
  const { clients, loading, error } = useClients();
  const [clientId, setClientId] = useState<number | null>(null);
  const selectedClient = clients.find((client) => client.id === clientId);
  const guards = useUnsavedChangesContext();
  const select = (id: number | null) => {
    const guard = guards?.getEntry("dashboard-note-editor");
    if (id !== clientId && guard?.isDirty()) guard.requestExit(() => setClientId(id));
    else setClientId(id);
  };
  return <section className={`${styles.panel} ${styles.workspacePanel}`}>
    <div className={`${styles.section} ${noteStyles.notes}`}>
      <div className={styles.sectionHeaderRow}>{rootTabs}{clientId && <Link href={`/clients?clientId=${clientId}&tab=notes`}>Open client profile</Link>}</div>
      <ClientSearch clients={clients} loading={loading} onSelect={select} onClear={() => select(null)} />
      {error && <p role="alert">{error}</p>}
      {selectedClient && <h2 className={styles.sectionTitle}>{selectedClient.full_name}</h2>}
      {clientId ? <ClientNotesPanel key={clientId} clientId={clientId} guardKey="dashboard-note-editor" /> : <p className={noteStyles.muted}>Select a client to see their notes and follow-ups.</p>}
    </div>
  </section>;
}

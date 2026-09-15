"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { notifyDataChanged, onDataChanged } from "@/lib/clientEvents";
import { useActivePanel } from "./ui/ActivePanel";
import Button from "./ui/Button";
import Field from "./ui/Field";
import ConfirmDialog from "./ui/ConfirmDialog";
import NoteEditor from "./notes/NoteEditor";
import HighlightedNote from "./notes/HighlightedNote";
import { calendarDay, timeline, type NoteRecord } from "./notes/note-model";
import styles from "./clients/clients.module.css";
import noteStyles from "./notes/notes.module.css";

export default function DashboardQuickNotes({ rootTabs }: { rootTabs: React.ReactNode }) {
  const active = useActivePanel();
  const [records, setRecords] = useState<NoteRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editor, setEditor] = useState<{ record?: NoteRecord } | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const selected = records.find((note) => note.id === selectedId);
  useEffect(() => onDataChanged(({ scope }) => {
    if (scope === "clients" || scope === "quick-notes") setRevision((value) => value + 1);
  }), []);
  useEffect(() => {
    if (!active) return;
    const update = () => setNow(new Date());
    update(); const timer = window.setInterval(update, 30_000);
    window.addEventListener("focus", update); document.addEventListener("visibilitychange", update);
    return () => { clearInterval(timer); window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
  }, [active]);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/quick-notes", { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load Quick Notes.");
        if (controller.signal.aborted) return;
        const next = (data.quickNotes ?? []).map((note: NoteRecord) => ({ ...note, kind: "quick" as const }));
        setRecords(next); setLoaded(true); setError(null);
        setSelectedId((id) => next.some((note: NoteRecord) => note.id === id) ? id : null);
      } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load Quick Notes."); }
    })();
    return () => controller.abort();
  }, [active, revision]);
  const filtered = useMemo(() => records.filter((note) => `${note.full_name ?? ""} ${note.notes ?? ""} ${note.primary_phone ?? ""}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => (calendarDay(a.follow_up_date) ?? Infinity) - (calendarDay(b.follow_up_date) ?? Infinity) || a.id - b.id), [records, query]);
  const search = () => setQuery((value) => value.trim());
  const mutate = async (remove = false) => {
    if (!selected || busy) return;
    setBusy(true); setError(null); setStatus(null);
    try {
      const response = await fetch(`/api/quick-notes/${selected.id}`, { method: remove ? "DELETE" : "PATCH", headers: { "Content-Type": "application/json" }, ...(remove ? {} : { body: JSON.stringify({ done: true }) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update Quick Note.");
      setRecords((previous) => previous.filter((note) => note.id !== selected.id)); setSelectedId(null);
      setStatus(remove ? "Quick Note deleted." : "Marked done. This note is still in the client's history.");
      notifyDataChanged({ scope: "quick-notes", clientId: selected.client_id });
    } catch (error) { setError(error instanceof Error ? error.message : "Could not update Quick Note."); }
    finally { setBusy(false); }
  };
  return <section className={`${styles.panel} ${styles.workspacePanel}`}>
    <div className={`${styles.section} ${noteStyles.notes}`}>
      <div className={styles.sectionHeaderRow}>{rootTabs}{selected && <Link href={`/clients?clientId=${selected.client_id}&tab=notes`}>Open client profile</Link>}</div>
      {editor && <NoteEditor kind="quick" record={editor.record} guardKey="quick-note-editor" onClose={() => setEditor(null)} onSaved={() => { setEditor(null); setRevision((value) => value + 1); setStatus("Quick Note saved."); }} />}
      <div className={styles.clientSearchRow}>
        <Field>
          <input className={styles.input} type="search" aria-label="Search Quick Notes" placeholder="Search clients or notes" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); search(); } }} />
        </Field>
        <div className={styles.clientSearchActions}>
          <Button variant="secondary" type="button" onClick={search}>Search</Button>
          <Button variant="secondary" type="button" onClick={() => setQuery("")} className={styles.cancelButton}>Clear</Button>
          <Button type="button" disabled={Boolean(editor)} onClick={() => { setEditor({}); setStatus(null); }}>New Quick Note</Button>
        </div>
      </div>
      <div className={noteStyles.actions}>
        <Button variant="secondary" type="button" disabled={!selected || Boolean(editor) || busy} onClick={() => { if (selected) setEditor({ record: selected }); }}>Edit</Button>
        <Button variant="secondary" type="button" disabled={!selected || Boolean(editor) || busy} onClick={() => void mutate()}>Mark done</Button>
        <Button variant="secondary" danger type="button" disabled={!selected || Boolean(editor) || busy} onClick={() => setPendingDelete(true)}>Delete</Button>
      </div>
      {error && <p role="alert" className={noteStyles.error}>{error}</p>}
      {status && <p role="status">{status}</p>}
      {!loaded && !error && <p>Loading Quick Notes…</p>}
      {loaded && !filtered.length && <p className={noteStyles.muted}>{query ? "No matching Quick Notes." : "No active Quick Notes."}</p>}
      {filtered.length > 0 && <div className={noteStyles.tableWrap}><table className={noteStyles.table}>
        <thead><tr><th>Client</th><th>Phone</th><th>Initial</th><th>Follow up</th><th>Timeline</th><th>Notes</th></tr></thead>
        <tbody>{filtered.map((note) => { const label = timeline(note.follow_up_date, now); return <tr key={note.id} tabIndex={0} aria-selected={selectedId === note.id}
          onClick={() => setSelectedId(note.id)} onDoubleClick={() => { if (!editor) { setSelectedId(note.id); setEditor({ record: note }); } }}
          onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(note.id); } }}>
          <td>{note.full_name || `Client unavailable (#${note.client_id})`}</td><td>{note.primary_phone || "—"}</td><td>{note.initial_date || "—"}</td><td>{note.follow_up_date || "—"}</td><td className={label.includes("overdue") || label === "Due today" ? noteStyles.due : undefined}>{label}</td><td className={noteStyles.text}><HighlightedNote value={note.notes} /></td>
        </tr>; })}</tbody>
      </table></div>}
    </div>
    <ConfirmDialog open={pendingDelete} title="Delete Quick Note?" message="This note will also be removed from the client's history." confirmLabel="Delete" confirmDanger onCancel={() => setPendingDelete(false)} onConfirm={() => { setPendingDelete(false); void mutate(true); }} />
  </section>;
}

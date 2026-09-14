"use client";

import { useEffect, useState } from "react";
import { getTodayDateString } from "@/lib/format";
import { notifyDataChanged, onDataChanged } from "@/lib/clientEvents";
import Button from "../ui/Button";
import ConfirmDialog from "../ui/ConfirmDialog";
import { useActivePanel } from "../ui/ActivePanel";
import NoteEditor from "./NoteEditor";
import HighlightedNote from "./HighlightedNote";
import { createdDate, noteEndpoint, noteKey, type NoteKind, type NoteRecord } from "./note-model";
import styles from "./notes.module.css";

export default function ClientNotesPanel({ clientId, guardKey }: { clientId: number; guardKey: string }) {
  const active = useActivePanel();
  const [records, setRecords] = useState<NoteRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<{ kind: NoteKind; record?: NoteRecord; position?: number } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<NoteRecord | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => onDataChanged((change) => {
    if (!change.clientId || change.clientId === clientId) setRevision((value) => value + 1);
  }), [clientId]);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const results = await Promise.all([fetch(`/api/notes?client_id=${clientId}`, { signal: controller.signal }), fetch(`/api/quick-notes?client_id=${clientId}&include_done=1`, { signal: controller.signal })]);
        const [ordinary, quick] = await Promise.all(results.map((response) => response.json()));
        if (!results[0].ok || !results[1].ok) throw new Error(ordinary.error || quick.error || "Could not load notes.");
        if (controller.signal.aborted) return;
        const notes: NoteRecord[] = [...(ordinary.notes ?? []).map((note: NoteRecord) => ({ ...note, kind: "client" })), ...(quick.quickNotes ?? []).map((note: NoteRecord) => ({ ...note, kind: "quick" }))];
        notes.sort((a, b) => Number(Boolean(a.done_at)) - Number(Boolean(b.done_at)) || (b.created_at ?? "").localeCompare(a.created_at ?? "") || b.id - a.id);
        setRecords(notes); setLoaded(true); setError(null);
      } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Could not load notes."); }
    })();
    return () => controller.abort();
  }, [clientId, active, revision]);
  const mutate = async (note: NoteRecord, remove = false) => {
    setBusy(noteKey(note)); setError(null);
    try {
      const body = note.kind === "quick" ? { done: !note.done_at } : { done_at: note.done_at ? null : getTodayDateString() };
      const response = await fetch(noteEndpoint(note.kind, note.id), { method: remove ? "DELETE" : "PATCH", headers: { "Content-Type": "application/json" }, ...(remove ? {} : { body: JSON.stringify(body) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update note.");
      notifyDataChanged({ scope: note.kind === "quick" ? "quick-notes" : "notes", clientId });
    } catch (error) { setError(error instanceof Error ? error.message : "Could not update note."); }
    finally { setBusy(null); }
  };
  const displayedRecords = [...records];
  // Keep a paused edit mounted even if another view deletes its saved record.
  if (editor?.record && !displayedRecords.some((note) => noteKey(note) === noteKey(editor.record!))) {
    displayedRecords.splice(Math.min(editor.position ?? 0, displayedRecords.length), 0, editor.record);
  }
  const finishEditing = () => {
    setEditor(null);
    setRevision((value) => value + 1);
  };

  return <div className={styles.notes}>
    <div className={styles.actions}><Button type="button" disabled={Boolean(editor)} onClick={() => setEditor({ kind: "client" })}>Add Client Note</Button><Button type="button" variant="secondary" disabled={Boolean(editor)} onClick={() => setEditor({ kind: "quick" })}>Add Quick Note</Button></div>
    {editor && !editor.record && <NoteEditor key={`new-${editor.kind}`} kind={editor.kind} clientId={clientId} guardKey={guardKey} onClose={() => setEditor(null)} onSaved={finishEditing} />}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {!loaded && !error && <p>Loading notes…</p>}
    {loaded && !displayedRecords.length && <p className={styles.muted}>No notes yet.</p>}
    {displayedRecords.map((note, position) => {
      const editing = editor?.record && noteKey(editor.record) === noteKey(note);
      return <article key={noteKey(note)} className={editing ? undefined : styles.card} data-note-key={noteKey(note)}>
      {editing ? <NoteEditor kind={editor.kind} record={editor.record} clientId={clientId} guardKey={guardKey} onClose={() => setEditor(null)} onSaved={finishEditing} /> : <>
      <div className={styles.heading}><strong>{note.kind === "quick" ? "Quick Note" : "Client Note"}</strong><span className={note.done_at ? styles.done : styles.active}>{note.done_at ? "Done" : "Open"}</span></div>
      <dl className={styles.dates}><div><dt>Created</dt><dd>{createdDate(note.created_at)}</dd></div><div><dt>{note.kind === "quick" ? "Initial / contact" : "Date last seen"}</dt><dd>{(note.kind === "quick" ? note.initial_date : note.date_seen) || "—"}</dd></div><div><dt>Follow up</dt><dd>{note.follow_up_date || "—"}</dd></div>{note.done_at && <div><dt>Done date</dt><dd>{note.done_at}</dd></div>}</dl>
      <div className={styles.text}><HighlightedNote value={note.notes} /></div>
      <div className={styles.actions}><Button variant="secondary" type="button" disabled={Boolean(editor) || busy !== null} onClick={() => setEditor({ kind: note.kind, record: note, position })}>Edit</Button><Button variant="secondary" type="button" disabled={Boolean(editor) || busy !== null} onClick={() => void mutate(note)}>{note.done_at ? "Reopen" : "Mark done"}</Button><Button variant="secondary" danger type="button" disabled={Boolean(editor) || busy !== null} onClick={() => setPendingDelete(note)}>Delete</Button></div>
      </>}
    </article>;
    })}
    <ConfirmDialog open={Boolean(pendingDelete)} title="Delete note?" message="This note will be removed from every view." confirmLabel="Delete" confirmDanger onCancel={() => setPendingDelete(null)} onConfirm={() => { const note = pendingDelete; setPendingDelete(null); if (note) void mutate(note, true); }} />
  </div>;
}

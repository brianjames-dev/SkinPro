"use client";

import { useEffect, useId, useRef, useState } from "react";
import { getTodayDateString } from "@/lib/format";
import { toggleHighlightInRaw } from "@/lib/highlightText";
import { notifyDataChanged } from "@/lib/clientEvents";
import Button from "../ui/Button";
import DateInput from "../ui/DateInput";
import HighlightTextarea from "../ui/HighlightTextarea";
import LockableCheckbox from "../ui/LockableCheckbox";
import useUnsavedChangesGuard from "../ui/useUnsavedChangesGuard";
import { useUnsavedChangesRegistry } from "../ui/UnsavedChangesContext";
import UnsavedChangesPrompt from "../ui/UnsavedChangesPrompt";
import ClientPicker from "./ClientPicker";
import useClients from "./useClients";
import { createdDate, noteEndpoint, type NoteKind, type NoteRecord } from "./note-model";
import styles from "./notes.module.css";
import sharedStyles from "../clients/clients.module.css";

export default function NoteEditor({ kind, record, clientId, guardKey, onClose, onSaved }: {
  kind: NoteKind; record?: NoteRecord; clientId?: number; guardKey: string;
  onClose: () => void; onSaved: () => void;
}) {
  const textareaId = useId();
  const { clients, error: clientError } = useClients();
  const [draft, setDraft] = useState(() => ({
    client_id: record?.client_id ?? clientId ?? null,
    initial: (kind === "quick" ? record?.initial_date : record?.date_seen) ?? "",
    follow_up_date: record?.follow_up_date ?? "", notes: record?.notes ?? "",
    done_at: record?.done_at ?? ""
  }));
  const [completionUnlocked, setCompletionUnlocked] = useState(false);
  const [isDone, setIsDone] = useState(Boolean(record?.done_at));
  const snapshot = JSON.stringify({ draft, isDone });
  const initialSnapshot = useRef(snapshot);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedClient = clients.find((client) => client.id === draft.client_id);
  const change = (field: keyof typeof draft, value: string | number | null) => setDraft((previous) => ({ ...previous, [field]: value }));
  const save = async () => {
    if (saving) return false;
    if (!draft.client_id && (!record || draft.client_id !== record.client_id)) { setError("Select a client."); return false; }
    if (isDone && !draft.done_at) { setError("Enter a done date or clear Done to reopen the note."); return false; }
    setSaving(true); setError(null);
    try {
      const body: Record<string, unknown> = {
        ...(!record || draft.client_id !== record.client_id ? { client_id: draft.client_id } : {}),
        [kind === "quick" ? "initial_date" : "date_seen"]: draft.initial || (kind === "quick" ? null : ""),
        follow_up_date: draft.follow_up_date || null,
        notes: draft.notes
      };
      if (record && draft.done_at !== (record.done_at ?? "")) body.done_at = draft.done_at || null;
      if (record) {
        const initialField = kind === "quick" ? "initial_date" : "date_seen";
        if (draft.initial === (record[initialField] ?? "")) delete body[initialField];
        if (draft.follow_up_date === (record.follow_up_date ?? "")) delete body.follow_up_date;
        if (draft.notes === (record.notes ?? "")) delete body.notes;
        if (!Object.keys(body).length) { onClose(); return true; }
      }
      const response = await fetch(noteEndpoint(kind, record?.id), {
        method: record ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save note.");
      notifyDataChanged({ scope: kind === "quick" ? "quick-notes" : "notes", clientId: draft.client_id ?? undefined });
      onSaved(); return true;
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save note."); return false; }
    finally { setSaving(false); }
  };
  const guard = useUnsavedChangesGuard({ isEnabled: true, getSnapshot: () => snapshot, onSave: save, onDiscard: onClose });
  const didMark = useRef(false);
  useEffect(() => { if (!didMark.current) { guard.markSnapshot(); didMark.current = true; } }, [guard]);
  useUnsavedChangesRegistry(guardKey, { isDirty: guard.isDirty, requestExit: guard.requestExit });
  const highlight = () => {
    const area = document.getElementById(textareaId) as HTMLTextAreaElement | null;
    if (!area || area.selectionStart === area.selectionEnd) { setError("Select words in the note, then choose Highlight."); return; }
    change("notes", toggleHighlightInRaw(draft.notes, area.selectionStart, area.selectionEnd)); setError(null); area.focus();
  };
  return <>
    <form className={styles.editor} onSubmit={(event) => { event.preventDefault(); void save(); }} aria-label={`${record ? "Edit" : "New"} ${kind === "quick" ? "Quick Note" : "Client Note"}`}>
      <div className={styles.heading}><h3>{record ? "Edit" : "New"} {kind === "quick" ? "Quick Note" : "Client Note"}</h3>{snapshot !== initialSnapshot.current && <span className={styles.unsaved}>Unsaved</span>}</div>
      <fieldset disabled={saving}>
        {!clientId && (!record || (kind === "quick" && !selectedClient)) && <ClientPicker clients={clients} value={draft.client_id} onChange={(value) => change("client_id", value)} />}
        {draft.client_id && <div className={styles.contact}>
          <strong>{selectedClient?.full_name ?? record?.full_name ?? `Client #${draft.client_id}`}</strong>
          <label>Phone<input readOnly value={selectedClient?.primary_phone ?? ""} placeholder="No phone on file" /></label>
          <label>Email<input readOnly value={selectedClient?.email ?? ""} placeholder="No email on file" /></label>
        </div>}
        <div className={styles.fields}>
          <label>{kind === "quick" ? "Initial / contact date (optional)" : "Date last seen"}<DateInput aria-label={kind === "quick" ? "Initial / contact date" : "Date last seen"} value={draft.initial} onChange={(value) => change("initial", value)} required={kind === "client"} /></label>
          <label>Follow up (optional)<DateInput aria-label="Follow up" value={draft.follow_up_date} onChange={(value) => change("follow_up_date", value)} /></label>
          {record && <div className={styles.created}><span>Created</span><strong>{createdDate(record.created_at)}</strong></div>}
        </div>
        <label>Notes<HighlightTextarea value={draft.notes} onChange={(value) => change("notes", value)} textareaProps={{ id: textareaId, "aria-label": "Note text", rows: 5 }} /></label>
        {record && <div className={styles.completion}>
          <LockableCheckbox
            checked={isDone}
            disabled={isDone && !completionUnlocked}
            label="Done"
            onChange={(checked) => {
              setIsDone(checked);
              setCompletionUnlocked(false);
              change("done_at", checked ? getTodayDateString() : "");
            }}
            lockVisible={isDone}
            lockActive={completionUnlocked}
            onToggleLock={() => setCompletionUnlocked((value) => !value)}
            lockAriaLabel={completionUnlocked ? "Lock done date" : "Unlock done date"}
            className={sharedStyles.notesDoneToggle}
            labelClassName={sharedStyles.notesDoneLabel}
            lockButtonClassName={sharedStyles.notesLockButton}
            lockButtonActiveClassName={sharedStyles.notesLockButtonUnlocked}
            lockIconClassName={sharedStyles.notesLockIcon}
          />
          <DateInput aria-label="Done date" value={draft.done_at} disabled={!completionUnlocked || !isDone} onChange={(value) => change("done_at", value)} />
        </div>}
        {(error || clientError) && <p role="alert" className={styles.error}>{error || clientError}</p>}
        <div className={styles.actions}><Button type="submit">{saving ? "Saving…" : "Save note"}</Button><Button type="button" className={sharedStyles.highlightButton} onMouseDown={(event) => event.preventDefault()} onClick={highlight}>Highlight</Button><Button type="button" variant="secondary" onClick={() => guard.requestExit(onClose)}>Cancel</Button></div>
      </fieldset>
    </form>
    <UnsavedChangesPrompt open={guard.prompt.open} onSave={guard.prompt.onSave} onDiscard={guard.prompt.onDiscard} onStay={guard.prompt.onStay} />
  </>;
}

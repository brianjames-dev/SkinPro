# Notes, PDF editing, and navigation — feature plan

Product scope confirmed by the user on 2026-09-14. All eight workflow/PDF decisions are implemented on `codex/quick-notes-workflow`; verification and rollout details are in STATUS and DECISIONS. Descriptions of the previous implementation below are the planning baseline.

## Confirmed behavior

- Filing a Quick Note into history marks it Done and removes it from the active Quick Notes list. The user clarified that completion is the meaning of the earlier “Move” action.
- Active Quick Notes appear in their client's profile immediately. Both views edit/complete the same saved record. Clearing Done returns it to the active Quick Notes list.
- A Quick Note requires a client; phone number, Initial/contact date, and Follow Up date are optional. Selecting the client automatically fills their phone and other relevant known profile details.
- Keep the standalone **Client Notes** tab as a client-search shortcut to the shared profile notes view.
- Tab switching preserves drafts and selections while the app stays open. Persistence after a browser refresh or app restart is outside this first version.
- A Client Note's follow-up date appears on that note only in the first version. It does not automatically create a Quick Note or Alert.
- Timeline labels: future dates use `1 day remaining` / `2 days remaining`; today is `Due today`; past dates use `1 day overdue` / `2 days overdue`.
- Remove News completely from the application's code and navigation.
- Add note creation-date display, optional follow-up dates, editable completion dates, PDF title highlighting, missing-content warnings, and clearer Maintenance timeline labels.
- Combine Alerts and Maintenance into **Quick Notes**, automatically migrating every existing entry and preserving its original data.
- Highlight product names and both editable PDF column-header lines. Require correction of known missing content before saving the PDF, retaining the draft. Share a complete PDF for multipage prescriptions through the QR flow.

## Workflow and terminology

Confirmed visible names: **Alerts + Maintenance → Quick Notes**, **Notes → Client Notes**.

- **Quick Notes:** active client-related reminders or short follow-up notes.
- **Client Notes:** the client's note record, accessible from both the home dashboard and client profile. These two screens already use the same ordinary client-note records; extend them to show that client's active and completed Quick Notes by referencing their original records.
- **Alerts:** consolidated into Quick Notes. Due-date status indicates urgency; no new manual-priority control is needed in this release.

Confirmed flow:

`Create Quick Note → visible in the global active list and selected client's profile → Mark done → absent from the active list, retained in the client's history`

The action is **Mark done**, replacing the earlier proposed **Move to Client Notes**. Marking Done records today's date by default, with the requested ability to correct it. Clearing Done reopens the same Quick Note in the active list. Correcting a populated completion date does not reopen it.

One saved Quick Note is shown through different filters: global active work versus one client's active work/history. Editing or completing it in either place updates the same record. Ordinary Client Notes remain alongside Quick Notes, and an ordinary note's follow-up date does not automatically put it in the Quick Notes list.

Keep the standalone home Client Notes tab as a client-search shortcut to the same note view available inside a profile. Reuse note controls and saved records across both entry points.

Client selection automatically fills known details into relevant displayed fields, including phone number. Read these details from the selected client's profile so later profile corrections appear consistently; a missing optional value stays blank. Changing the selected client must replace the previous client's details completely, including clearing values the new client lacks. From a profile, creating a Quick Note can preselect that client. Do not infer contact/follow-up dates from unrelated dates or overwrite an existing note's text when profile details refresh.

## 1. Client Note dates

Current implementation: `client_notes` has `created_at`, `date_seen`, and `done_at`. Creation time is already recorded automatically but is not shown. Neither screen has a follow-up field. The API already accepts completion-date changes, but the UI only sets today or clears it.

Target behavior:

| Field | Meaning and behavior |
| --- | --- |
| Created | Show the existing automatic creation timestamp as a local calendar date; read-only. |
| Date last seen | Keep its current meaning; do not relabel it as creation date. |
| Follow up | Optional editable calendar date; visible on the note, without creating another reminder. |
| Done date | Checking Done defaults to today. Unlocking a completed note permits correcting the date. Clearing Done clears its completion date. |

Apply date display and completion-date editing consistently in the dashboard and profile views. Add/edit the follow-up date through the profile's existing note editor; the dashboard can link to that editor rather than duplicating a full editing workflow.

Created is the actual automatic, read-only creation timestamp. This release does not add a separate backdatable Note date.

Data work:

- Add nullable `follow_up_date` to client notes. Existing notes start with no follow-up date.
- Reuse existing `created_at` and `done_at`; preserve existing dates and text.
- Validate actual calendar dates on create/update. Keep timestamp handling separate from calendar dates and compare dates chronologically rather than sorting formatted date strings.
- Missing historical creation dates display as unknown, not an invented date.

Acceptance: creation date does not change after editing/completion; past completion dates can be corrected; dates survive reload; both views agree; blank follow-up dates work; impossible dates are rejected; original notes remain intact.

## 2. Quick Notes in client history

Current implementation: Maintenance is a separate table with client, Initial date, Follow Up date, and text. It has no creation timestamp or history/completion state. Its records are not currently shown in the profile's Notes view.

Confirmed interaction:

1. Create a Quick Note for a client. It appears in the global Quick Notes list and that client's profile Notes view immediately.
2. View/edit the same record from either place, retaining its text, highlights, and dates.
3. Choose **Mark done**. Set the editable completion date, remove it from the global active list, and retain it in the client's history.
4. Correcting its completion date keeps it completed. Clearing Done/reopening restores it to the active list and clears the completion date.

Implementation constraints:

- Keep a single canonical record for each Quick Note; completion is a status/date update, not an insert into a second table followed by deletion.
- Existing ordinary Client Notes can retain their current store. The profile can read them alongside Quick Notes through a shared presentation layer; a universal note-table migration is not required.
- Use source-qualified record identities when combining note types so equal numeric IDs cannot collide or edit the wrong record.
- Preserve text, highlights, original date meanings, and follow-up date. Do not silently turn the Initial/contact date into an actual creation timestamp or appointment date.
- Existing Quick Notes have no recorded creation timestamp. Display that original date as unknown. New Quick Notes can record their actual creation time going forward, and completion has its own date.
- Render unknown contact/creation dates and blank historical note text without inventing values to satisfy the existing ordinary Client Notes form validation. Route edits to the correct underlying record type.
- Keep both visible views synchronized after save/completion/reopening while preserving unrelated unsaved drafts.

The existing Alert → Maintenance conversion omits the required follow-up date, and both directions use separate create/delete requests. Consolidation retires these between-list conversion actions entirely. Mark done/reopen update the same Quick Note rather than transferring it.

Acceptance: one Quick Note appears once in each relevant view; editing either view updates the same record; completion creates no duplicate and loses no content; the completed item leaves the active queue but remains in history; reopening returns it; repeated completion is safe; ordinary Client Note follow-up dates do not add entries to Quick Notes. Selecting a client fills known profile details, missing phone does not block saving, switching clients clears stale details, and profile corrections appear consistently.

Repeated Mark done requests must preserve an already corrected completion date. A Quick Note without a follow-up date must save/reload successfully and continue to display `No follow-up date`.

## 2A. Alerts + Maintenance consolidation

Confirmed: combine Alerts and Maintenance into Quick Notes with automatic migration of every existing record.

One active **Quick Notes** list shows client, known contact details, optional Initial/contact date, optional Follow Up date, note text, and the same completion action for all entries. Keep original source identity internally. Imported Alerts do not gain an invented urgent flag; date-based status provides urgency for this release.

| Existing value | Destination |
| --- | --- |
| Alert `client_id` | Same client relationship |
| Alert `deadline` | Follow Up date |
| Alert `notes` | Exact note text, including highlight markers |
| Alert Initial/creation date | Unknown; do not substitute the deadline or migration date |
| Maintenance `client_id` | Same client relationship |
| Maintenance `last_talked_date` | Initial/contact date, preserving its meaning |
| Maintenance `follow_up_date` | Follow Up date |
| Maintenance `notes` | Exact note text, including highlight markers |
| Original table + original ID | Unique migration source reference; IDs can overlap between tables |

Automatic migration requirements:

1. Inspect actual schema versions and exercise the migration on a database copy before rollout. Do not infer old schema solely from current API code.
2. Create a consistent SQLite backup before changing a studio database, including committed WAL contents. Backup failure stops migration.
3. Use a versioned, transactional migration into one canonical store and gate application writes during migration/cutover, including concurrent app instances. A fresh install and a previously upgraded database must both work.
4. Import every source record exactly once, with a database-enforced unique source-table/source-ID reference. Do not deduplicate by client, text, or dates; similar entries may be intentional.
5. Preserve the exact original data and report malformed dates or unresolved client references for review. Do not silently omit rows through a client JOIN or drop records that fail newer validation rules.
6. Reconcile both source counts and field values, not just the final total. Failure rolls back; rerunning never creates a second import.
7. Switch all active readers/writers together, including dashboard and any client-profile Alert handlers and client-deletion cleanup. Old tab links route to the combined list; no parallel old writer may keep adding records outside it.
8. Retain the original tables as inactive migration sources during the initial rollout, plus the pre-migration backup. Cleanup is a later milestone. Restoring that backup is safe only before new edits; once the combined app accepts edits, rollback must preserve those new changes too.

Imported reminders stay active; migration never marks them completed. They also become visible in their clients' profiles immediately, referencing the same record. Completion later removes individual entries from the active queue. Existing ordinary client notes, appointments, prescriptions, and media retain their records and links.

New Quick Notes require a client and allow missing phone, Follow Up, and Initial/contact dates. Imported historical records must be retained regardless of new-entry validation.

Acceptance: source counts and full field comparisons match; overlapping IDs and similar notes remain separate; rerun is a no-op; interrupted migration rolls back; malformed/orphaned rows are accounted for; new Quick Note writes use only the canonical store; client cleanup, profile display, and completion work for both imported sources.

## 3. Timeline wording

The current Maintenance timeline mixes plain day counts with Upcoming, Tomorrow, Due Today, and Overdue labels.

Confirmed wording: use “remaining” only for future dates.

| Situation | Label |
| --- | --- |
| Future | `2 days remaining` |
| Tomorrow | `1 day remaining` |
| Today | `Due today` |
| Past due | `1 day overdue` / `2 days overdue` |

Invalid dates show an explicit date problem instead of a misleading countdown. An intentionally blank date shows `No follow-up date` and has no countdown. Recompute at local day boundaries and when returning to the tab, including after the computer sleeps. Keep existing urgency styling. Apply this wording to Quick Notes, including imported Alerts.

Acceptance: singular/plural, today, overdue, month/year boundaries, daylight-saving transitions, and midnight with the app left open.

## 4. Preserve work across tabs

Confirmed scope: the current open app session. A refresh/restart is not a draft-recovery feature in this version.

“No repaint” means returning immediately to the same content without a blank/loading reset; normal rendering when data changes is expected.

Preserve selected client, search/filter text, selected record, scroll position, editor mode, and unsaved field values. This should cover home tabs and the selected client's workspace tabs, plus returning between the dashboard and client workspace in the same app session.

Current causes: Home unmounts inactive dashboards. Workspace tab switching explicitly cancels several editors. The tab-routing hook remembers only the URL selection.

Implementation approach:

- Keep session state above the route boundary and scope client data/drafts by client identity. Lazily initialize panels when first visited; retain their state when inactive.
- Stop canceling editors merely because another tab is selected.
- Separate saved data from edit drafts. Refresh saved data in the background after relevant changes without overwriting unfinished work.
- Switching tabs with retained drafts needs no save/discard prompt. Keep protection when an action really discards work: explicit cancel, refresh/close, and switching clients if a draft cannot be retained safely.
- Consider drafts in inactive tabs when protecting against lost work. Provide a visible unsaved indicator for paused editing.
- Suspend inactive modal portals, focus effects, scrolling observers, and QR polling. A hidden tab must not open a dialog over another screen or move its scroll position.
- Invalidate related views after note edits, completion/reopening, completion-date changes, and client updates. Recompute live date labels on return.
- Use in-memory retention initially; no browser-storage copy of note text or database changes are required for the confirmed scope.

Acceptance: start a note or prescription, switch tabs, return with identical input; preserve separate unfinished forms; no loading flash on return; no hidden dialog/focus/scroll effects; changes made in one view appear in another without erasing its draft; client changes never mix records; browser back/forward remains coherent.

## 5. Highlight PDF headings

Current highlighting supports directions. The editor has two column-header lines and product-name fields; the document's main title is fixed in code.

Confirmed scope: highlight selected words in **both editable header lines and product names**, using the existing Highlight control. The fixed document title remains as it is.

Reuse the existing highlight markers and selection behavior. Count visible characters, not marker characters, for any limits. Render highlights with the field's existing font/alignment; formatting must survive templates, copies, save, and reopen without printing the markers themselves.

Acceptance: partial selection, toggle/clear, long headings, product names, and two-/three-/four-column layouts; inspect actual rendered PDFs.

## 6. Warn about missing PDF content

Confirmed implementation problems:

- Product names are wrapped and then truncated to two lines in `generatePrescription.ts`.
- An individual directions row can exceed the printable page height.
- Column headings lack width-constrained wrapping and can overlap adjacent columns.

Target behavior:

- Fix known preventable loss first: render all product-name lines and measure/wrap headings correctly.
- Use the PDF generator's own layout measurements to check for text that would be omitted or drawn outside its printable bounds. This is not a browser-textarea-size comparison or OCR feature.
- Before producing/replacing a PDF, return field-specific issues to the editor: for example, **Column 2, Step 4: directions are too long to fit on a page**.
- Show an actionable popup and let the user return directly to the affected field. Keep the entire draft and existing saved PDF intact.
- Require correction before replacing/exporting a PDF known to omit text. The warning has no **Save anyway** override; the entire draft remains available for correction.
- Multiple ordinary pages are valid and should not trigger a warning. Automatically wrap/paginate content that fits. If an individual step exceeds a printable page, identify it and ask the user to split/shorten it for this release.
- Cover create, update, and copy paths. Preflight must precede any destructive file overwrite; publish completed output only after generation succeeds.

Detection scope should be stated honestly: the check can identify modeled omissions and overflow, but cannot guarantee detection of every possible font or PDF-viewer rendering problem.

Current delivery gap: QR sharing renders only the first PDF page. Confirmed fix: a multipage prescription is delivered through the QR share flow as a **complete PDF**, with every page. Provide the correct file type/name and a mobile-friendly open/download action. Preserve the existing token expiry and authenticated staff issuance boundaries; the ordinary stored-file endpoint must not become public. Verify token consumption against the actual PDF-loading flow so download retries or viewer requests cannot leave a partial document. Single-page image sharing can retain its existing behavior.

Acceptance: product text requiring three or more lines; very long directions; wide headers; multiline highlighted text; normal multipage PDFs; failure preserves the old file and draft. Use synthetic text-extraction checks plus visual rendering to verify actual output.

For multipage QR delivery, verify the received PDF's page count and text on every page, plus mobile open/download behavior. Successful delivery must include the complete document.

## 7. Remove News completely

Remove the tab/import/rendering in Home, `dashboard-news.tsx`, `/api/news`, dedicated news CSS, exclusive `fast-xml-parser` dependency and lock entries, and News configuration/API documentation. Update current tracking documents; record retirement of the old News architecture decision when implemented.

Old `?tab=news` bookmarks should normalize to a valid dashboard tab. No News endpoint, feed fetch, ranking, article-image lookup, or cache-writing path should remain.

Previously generated `SkinProData/news/` and browser read-history keys can be cleaned separately if desired. Complete application-code removal does not require deleting user data folders or shared helpers.

Acceptance: no News navigation or network requests, no active News code/dependency/config references, authenticated `/api/news` returns 404, old bookmarks land usefully, and normal dashboard tabs still work.

## Delivery sequence

1. Implement and validate the automatic Alerts/Maintenance migration on a database copy, including rerun/failure and full-data reconciliation checks.
2. Add note dates and editable completion dates, with shared date validation and the Client Notes-only follow-up behavior.
3. Deliver the canonical Quick Notes list, client-profile autofill, shared profile/Client Notes display, Mark done/reopen actions, and timeline wording. Retire between-list conversion.
4. Preserve session state across home/workspace tabs and synchronize related views. Start with Notes, then verify all requested tabs.
5. Add PDF highlighting and layout preflight together because highlighting affects text measurement. Deliver complete PDFs for multipage QR shares.
6. Remove News independently; it can be delivered earlier alongside unrelated work.

Each milestone updates STATUS. Accepted architecture/storage choices are recorded in DECISIONS. Verify feature changes on the working branch and preserve the existing PIN fix as an identifiable change.

## Eight confirmed decisions — 2026-09-14

1. Combine Alerts and Maintenance into Quick Notes with automatic migration preserving every existing entry.
2. Show active Quick Notes in their client's profile immediately; editing/completion in either view changes the same record.
3. Reopening a completed Quick Note returns it to the active list.
4. Require a client; phone number and Initial/Follow Up dates are optional. Client selection fills the phone and other relevant known profile details automatically.
5. Keep the standalone Client Notes tab.
6. Highlight product names and both editable PDF header lines.
7. Require correction of known PDF omissions before saving, keeping the entire draft.
8. Share multipage prescriptions as complete PDFs through the QR flow.

No product questions remain open for this scope. Choose internal migration, validation, retry, and state-retention details to satisfy the requirements and acceptance checks above.

## Code map

- Automatic migration and note schema: `src/lib/migrations.ts`, `src/lib/clientNotesSchema.ts`
- Note endpoints: `src/app/api/notes/route.ts`, `src/app/api/notes/[id]/route.ts`
- Shared note controls: `src/app/notes/`; standalone shortcut: `src/app/dashboard-notes.tsx`
- Profile notes and prescription editor: `src/app/clients/clients-dashboard.tsx`
- Quick Notes: `src/app/dashboard-quick-notes.tsx`, `src/app/api/quick-notes/`, `src/lib/quickNotes.ts`
- Session/tab lifecycle: `src/app/application-session.tsx`, `src/app/ui/ActivePanel.tsx`, `src/app/home.tsx`, `src/lib/hooks/useQueryTabSync.ts`
- Draft protection: `src/app/ui/useUnsavedChangesGuard.ts`, `src/app/ui/UnsavedChangesContext.tsx`
- PDF generator: `src/lib/prescriptions/generatePrescription.ts`
- Shared image renderer: `src/scripts/render-pdf-to-png.mjs`
- Complete PDF sharing: `src/lib/prescriptions/deliverShare.ts`, `src/app/prescriptions/share/page.tsx`
- Verification: `src/tests/`, `src/tools/session-retention/`

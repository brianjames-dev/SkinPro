# Roadmap (condensed)

Feature work is implemented in [FEATURE_PLAN.md](FEATURE_PLAN.md) as of 2026-09-14: automatic Alerts/Maintenance consolidation into Quick Notes, shared client history and autofill, note dates, PDF highlighting/content checks and full multipage sharing, session tab retention, timeline labels, and News removal. Implementation and verification milestones are recorded in STATUS.

Now: Refactor + cleanup
- Move/confirm all web UI files under `src/`, remove legacy shims when safe.
- Extract shared UI from `clients-dashboard.tsx`:
  - Buttons + button row, tabs/pills, modals/confirm dialogs
  - Form fields (label/input/select/textarea), notice/empty states
  - Search dropdowns + keyboard nav, tree/list rows, tables
  - Badges/status chips, receipt-style detail blocks
- Extract shared hooks/utilities:
  - `useQueryTabSync` (home/workspace/overview)
  - `useKeyboardListNavigation`
  - formatters (date, phone, currency) + parsing helpers
  - API table ensure helpers (notes/products/current flag)
- Incremental migration: refactor one screen at a time (Dashboard → Clients Overview → Modals).

Extraction order (proposed, `src/app/ui` + `src/lib/hooks`)
1) Buttons + ButtonRow
   - `src/app/ui/Button.tsx`, `src/app/ui/ButtonRow.tsx`
2) Tabs/pills + tab routing hook
   - `src/app/ui/Tabs.tsx`, `src/lib/hooks/useQueryTabSync.ts`
3) Form fields + Notice/Empty states
   - `src/app/ui/Field.tsx`, `src/app/ui/Notice.tsx`
4) Modal + ConfirmDialog
   - `src/app/ui/Modal.tsx`, `src/app/ui/ConfirmDialog.tsx`
5) Search dropdown + keyboard nav hook
   - `src/app/ui/SearchMenu.tsx`, `src/lib/hooks/useKeyboardListNavigation.ts`
6) List/Treeview + table rows
   - `src/app/ui/List.tsx`, `src/app/ui/TreeList.tsx`
7) Badges/status chips + receipt/detail blocks
   - `src/app/ui/Badge.tsx`, `src/app/ui/Receipt.tsx`
8) Utilities consolidation
   - `src/lib/format.ts`, `src/lib/parse.ts`, `src/lib/api/ensureTables.ts`
9) Remaining bespoke UI cleanup
   - `src/app/ui/TogglePill.tsx` (replace notes toggle + photo compare toggle)
   - `src/app/ui/TreeToggle.tsx` (replace product group expand/collapse button)
   - `src/app/ui/IconButton.tsx` (replace icon-only action buttons)
   - `src/app/ui/LockableCheckbox.tsx` (notes Done toggle with lock)
   - prune unused CSS (e.g., `.expandableToggle*` if unused)

Later: Packaging + polish
- Optional desktop wrapper after refactor stabilizes.

Tab-to-endpoint mapping (current)
- Dashboard: `/` with `tab=quick-notes|notes|clients`
- Client overview: `/clients?clientId=...&tab=appointments|products|photos|prescriptions|notes&overview=info|health`
- API: `/api/clients`, `/api/clients/[id]`, `/api/clients/[id]/health`
- API: `/api/appointments`, `/api/photos`, `/api/prescriptions`, `/api/products`, `/api/notes`, `/api/quick-notes`
- Uploads: `/api/uploads/qr`, `/api/uploads/profile`

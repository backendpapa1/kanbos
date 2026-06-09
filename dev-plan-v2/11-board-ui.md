# Phase 11 — Board UI

v2 adds 4 new UI surfaces to the board. All are additive — existing components are unchanged.

## New components

### 1. `DeferredPanel` — `src/components/DeferredPanel.tsx`

A sidebar panel (togglable, same toggle pattern as `ActivityFeed`) listing all deferred tickets.

```tsx
// Data: GET /api/projects/:id/deferrals?status=active
// Shows: ticket title, original column, reason, revive trigger, time deferred
// Actions:
//   - "Revive" button → POST /api/deferrals/:id/revive
//   - "Re-defer" link → opens DeferralDialog with existing deferral prefilled
// Due items (status='due') highlighted in amber
```

### 2. `DeferralDialog` — `src/components/DeferralDialog.tsx`

Modal opened when the board user:
- Drops a ticket on the Deferred column (DnD intercept)
- Clicks "Re-defer" in DeferredPanel

```tsx
interface DeferralDialogProps {
  ticketId: string
  onConfirm: (reason: string, reviveWhen: ReviveWhen) => void
  onCancel: () => void
}

// Fields:
//   - Reason (textarea, required)
//   - Revival trigger: radio (Date / When ticket reaches column / Manual)
//     - Date: date input
//     - Event: ticket search + column dropdown
//     - Manual: no extra fields
```

When confirmed → `POST /api/tickets/:id/defer`.

### 3. `HistoryPanel` — `src/components/HistoryPanel.tsx`

Timeline panel opened from a "History" button on each `TicketCard` context menu (right-click or ⋯ menu).

```tsx
// Data: GET /api/projects/:id/history?ref_type=ticket&ref_id=<id>
// Renders events as a vertical timeline:
//   [icon] [event type label] [actor] [time]
//   [payload summary — one line]
//   [caused_by chain link if present]
// Event type → icon + color mapping (same pattern as ActivityFeed)
// "View full history" link → GET with ref_type=project (no filter)
```

### 4. `ResumePanel` — `src/components/ResumePanel.tsx`

Shown as a dismissable banner/panel at the top of the board when `wsStatus === 'connected'` AND a session was started.

```tsx
// Data: fetched once on connect from GET /api/sessions/:id (stored in Zustand)
// Shows:
//   - Previous session next_steps (most recent session's next_steps field)
//   - Open threads list
//   - Due deferrals count (link to DeferredPanel)
//   - Latest PRD/plan version + "view" link
// Dismissable — dismissed state stored in localStorage
```

---

## Board layout changes

### `App.tsx`

```tsx
// Add to state:
const [showDeferred, setShowDeferred] = useState(false)
const [showHistory, setShowHistory] = useState<string | null>(null) // ticket id

// Add Deferred column after Bug column in the column list
// (Deferred column shows minimized count, expands to DeferredPanel in sidebar)

// DnD: intercept drops onto Deferred column → open DeferralDialog
// instead of calling api.moveTicket() directly

// Add ResumePanel above the board columns (conditionally shown)

// Render DeferredPanel, HistoryPanel, DeferralDialog (same portal pattern as ForceClaimDialog)
```

### `Zustand store` additions (`src/store/board.ts`)

```ts
interface BoardState {
  // ... existing ...
  resumeBrief: ResumeBrief | null           // set on session start
  deferralDialog: { ticketId: string } | null
  historyTicketId: string | null
  showDeferredPanel: boolean
}

// Actions:
setResumeBrief(brief: ResumeBrief): void
openDeferralDialog(ticketId: string): void
closeDeferralDialog(): void
openHistoryPanel(ticketId: string): void
closeHistoryPanel(): void
toggleDeferredPanel(): void
```

### `applyWsEvent()` additions

```ts
case 'TICKET_DEFERRED':
  // Remove ticket from its current column in the snapshot
  // Add it to a 'deferred' virtual list
  break
case 'TICKET_REVIVED':
  // patchTicket(ticket_id) to fetch updated ticket and place it in new column
  break
case 'DEFERRAL_DUE':
  // Badge the DeferredPanel toggle button
  break
case 'SESSION_STARTED':
  // Board can display "Agent session active" indicator
  break
case 'SESSION_ENDED':
  // Refresh activity feed
  break
```

---

## API client additions (`src/api/client.ts`)

```ts
// New calls:
startSession: (projectId: string) =>
  fetchJson<{ session_id: string; resume_brief: ResumeBrief }>('/api/sessions/start', {
    method: 'POST', body: { project_id: projectId, actor: 'human' }
  }),

deferTicket: (ticketId: string, reason: string, reviveWhen: ReviveWhen) =>
  fetchJson('/api/tickets/' + ticketId + '/defer', { method: 'POST', body: { reason, revive_when: reviveWhen, deferred_by: 'human' } }),

reviveDeferral: (deferralId: string, targetCol?: string) =>
  fetchJson('/api/deferrals/' + deferralId + '/revive', { method: 'POST', body: { revived_by: 'human', target_col: targetCol } }),

getDeferrals: (projectId: string, status?: string) =>
  fetchJson('/api/projects/' + projectId + '/deferrals' + (status ? '?status=' + status : '')),

getHistory: (projectId: string, refType: string, refId: string) =>
  fetchJson(`/api/projects/${projectId}/history?ref_type=${refType}&ref_id=${refId}`),
```

---

## Build

`vite.config.ts` is unchanged — still outputs to `../daemon/dist/public/`.

No new dependencies needed: DnD is already `@dnd-kit/core`, state is Zustand, timeline is CSS only.

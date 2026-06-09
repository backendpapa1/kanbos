# Board UI Overhaul — Dev Plan

## Context

The current board is functional but minimal — flat cards with almost no information density,
no way to drill into a ticket, no visual hierarchy between epics and their work.
Jira's core UX insight: the **detail panel** is the board's most important surface.
Everything else radiates from it.

kanbos differs from Jira in one fundamental way: **Claude is the primary actor, humans observe**.
So we optimise for observability and oversight, not for human task creation.

## Design reference

`design.md` in this directory — visual system, layout, component anatomy.

---

## Phases

| # | Phase | Deliverable | Effort |
|---|-------|------------|--------|
| 1 | **Richer cards** | Priority badge, type icon, subtask progress, epic tag on every card | S |
| 2 | **Ticket detail panel** | Right drawer — description, subtasks, work log, session timeline | M |
| 3 | **Epic swimlanes** | Horizontal grouped rows with collapse, epic color bands | M |
| 4 | **Filter + search bar** | Sticky top bar — search, filter by epic / priority / type | S |
| 5 | **Activity timeline v2** | Session-grouped timeline replacing flat activity feed | M |

All phases are additive — no existing components are broken.
All are independent after Phase 1 (cards must land first).

---

## Shared design tokens

New file: `src/tokens.ts`

```ts
export const priority = {
  critical: { color: '#ef4444', label: 'Critical', icon: '⬆⬆' },
  high:     { color: '#f97316', label: 'High',     icon: '⬆'  },
  medium:   { color: '#eab308', label: 'Medium',   icon: '➡'  },
  low:      { color: '#6b7280', label: 'Low',      icon: '⬇'  },
} as const

export const ticketType = {
  feature:  { color: '#6366f1', label: 'Feature', icon: '◆' },
  bug:      { color: '#ef4444', label: 'Bug',     icon: '⬡' },
  task:     { color: '#3b82f6', label: 'Task',    icon: '◻' },
  subtask:  { color: '#8b5cf6', label: 'Subtask', icon: '◈' },
} as const

export const epicColors = [
  '#6366f1', '#3b82f6', '#06b6d4',
  '#10b981', '#f59e0b', '#ec4899',
] as const

export const surface = {
  bg:      '#0a0a0a',
  card:    '#111111',
  hover:   '#161616',
  border:  '#1f1f1f',
  muted:   '#2a2a2a',
} as const

export const text = {
  primary: '#e5e7eb',
  body:    '#9ca3af',
  muted:   '#6b7280',
  faint:   '#374151',
} as const

export const accent = {
  blue:    '#3b82f6',
  blueHover: '#2563eb',
} as const
```

---

## Phase 1 — Richer Cards

**File:** `src/components/TicketCard.tsx` (rewrite)

### Card anatomy

```
┌─ left-border (4px, type color) ─────────────────────────┐
│  KAN-042  ·  ◆ feature            [⬆] high priority     │
│                                                          │
│  Implement OAuth2 refresh token rotation                 │
│  with sliding window expiry                              │
│                                                          │
│  [auth] [backend]   ██████░░░░ 3/5 subtasks  2d ago     │
└──────────────────────────────────────────────────────────┘
```

**Layout:**
- Left 4px border: `ticketType[type].color`
- Top row: ticket ID (monospace, muted) + type pill + priority icon flush-right
- Title: 13px/500, 2-line clamp, primary text
- Epic tag pill (if has epic): colored background, epic name
- Bottom row: subtask progress bar + `x/y subtasks` count + time-ago

**New props on card:**
```ts
interface TicketCardProps {
  ticket: Ticket        // extended with: priority, type, epicId?, subtaskCount, subtaskDone
  onClick: () => void   // opens detail panel
  isDragging?: boolean
}
```

**Subtask progress bar:**
```tsx
// Only shown if subtaskCount > 0
<div className="h-1 rounded-full bg-surface-muted mt-2">
  <div
    className="h-1 rounded-full bg-blue-500"
    style={{ width: `${(subtaskDone / subtaskCount) * 100}%` }}
  />
</div>
```

**Data needed from API:**
- `priority`: add to `tickets` table (values: critical | high | medium | low, default medium)
- `type`: already exists on ticket? If not, add (feature | bug | task | subtask)
- `epic_id`: already on ticket
- `subtask_count`, `subtask_done_count`: computed in GET /api/board response

---

## Phase 2 — Ticket Detail Panel

**New file:** `src/components/TicketDetail.tsx`
**Store changes:** `src/store/board.ts` — `selectedTicketId: string | null`

### Layout

Right drawer, 440px, slides in over the board (board does not re-layout).

```
┌────────────────────────────────────────────┐
│  KAN-042                    [◆ feature] [×] │
│  ──────────────────────────────────────    │
│  Implement OAuth2 refresh token rotation   │
│                                            │
│  Status: [In Progress ▾]  Priority: [⬆ High ▾]   │
│  Epic:   [auth-system]    Type: [◆ feature]        │
│                                            │
│  ── Description ──────────────────────    │
│  Markdown rendered. Claude wrote this      │
│  when creating the ticket.                 │
│                                            │
│  ── Subtasks ─────────────────────────    │
│  ████████░░  3 / 5 complete                │
│  ✓ Implement refresh endpoint              │
│  ✓ Add sliding window logic                │
│  ✓ Write unit tests                        │
│  ○ Integration tests                       │
│  ○ Update docs                             │
│                                            │
│  ── Work Log ─────────────────────────    │
│  Session #4 · Jun 9 · 14:23               │
│    Implemented endpoint, wrote tests       │
│    Duration: 12 min · 3 tool calls         │
│                                            │
│  Session #3 · Jun 8 · 11:04               │
│    Set up token store, basic validation    │
│                                            │
└────────────────────────────────────────────┘
```

### Components

**`TicketDetail.tsx`**
```tsx
// Fetches: GET /api/tickets/:id/detail
// Returns: ticket + subtasks + work_logs grouped by session + full description
// Sections rendered as collapsible accordions
// Status and priority: inline dropdown (calls api.moveTicket / api.setPriority)
```

**`WorkLogTimeline.tsx`** — sub-component
```tsx
// Groups work log entries by session
// Each session: header row (session #, date, duration) + list of log entries
// Each entry: icon + text + tool call count badge
```

**API route needed:**
```
GET /api/tickets/:id/detail
→ {
    ticket: Ticket & { description: string },
    subtasks: Subtask[],
    work_logs: (WorkLog & { session_number: number })[],
  }
```

**Store:**
```ts
selectedTicketId: string | null
setSelectedTicket: (id: string | null) => void
```

**Keyboard:** `Escape` closes panel. Click on card opens it.

---

## Phase 3 — Epic Swimlanes

**Modified files:** `src/App.tsx`, `src/components/Column.tsx`
**New file:** `src/components/EpicSwimlane.tsx`

### Layout

Board switches from flat column layout to swimlane-per-epic layout when epics exist.

```
  Backlog    To Do    In Progress    In Review    QA    Done
  ──────────────────────────────────────────────────────────
▼ ◆ Auth System (8 tickets)                         [color band]
  [card]    [card]     [card]
  [card]               [card]

▼ ◈ Backend API (5 tickets)
  [card]               [card]         [card]

  No Epic (3 tickets)
  [card]    [card]
```

Toggle button in header: `[ By Epic ] [ Flat ]`

Each swimlane:
- Left label: epic color dot + name + count + collapse chevron
- Collapsible (state in localStorage per epic)
- Cards within a swimlane row flow left→right by column

**`EpicSwimlane.tsx`**
```tsx
interface EpicSwimlaneProps {
  epicId: string | null   // null = "No Epic" group
  epicName: string
  epicColor: string
  tickets: Record<ColumnName, Ticket[]>
  columns: ColumnName[]
  isCollapsed: boolean
  onToggle: () => void
}
```

---

## Phase 4 — Filter & Search Bar

**New file:** `src/components/FilterBar.tsx`
**Store:** add `filters: BoardFilters`

### Layout

Sticky bar directly above the column headers.

```
[ 🔍 Search tickets... ]  [ Epic ▾ ]  [ Priority ▾ ]  [ Type ▾ ]  [ × Clear ]
```

**`BoardFilters` type:**
```ts
interface BoardFilters {
  search: string
  epicIds: string[]
  priorities: Priority[]
  types: TicketType[]
}
```

Filter logic runs client-side — `useFilteredBoard()` hook that takes `snapshots` + `filters`
and returns filtered snapshots. No server round-trips needed.

**Dropdown pattern:**
- Each filter: pill button → popover with checkboxes → selected count badge on pill
- "Clear" only shown when any filter active

---

## Phase 5 — Activity Timeline v2

**Modified file:** `src/components/ActivityFeed.tsx` → replace internals

### Layout

Replace the current flat event list with a session-grouped timeline.

```
  ── Session #4 · Jun 9 · 14:23–14:35 (12 min) ──────────
  14:35  ✓ Completed subtask "Write unit tests"
  14:28  ▶ Started work on KAN-042
  14:24  ◆ Created ticket KAN-047 "Add rate limiting"
  14:23  ⚡ Session started

  ── Session #3 · Jun 8 · 11:04–11:51 (47 min) ──────────
  11:51  ✓ Moved KAN-038 → Done
  ...
```

Each session has a collapsed state (click header to expand/collapse).
Most recent session starts expanded.

Sessions come from `GET /api/projects/:id/sessions` (v2 endpoint).
Falls back to grouping `activity_log` entries by 30-min idle gap if sessions not available.

---

## File changes summary

| File | Change |
|------|--------|
| `src/tokens.ts` | New — design system constants |
| `src/types.ts` | Add `priority`, extended ticket fields |
| `src/components/TicketCard.tsx` | Rewrite with new anatomy |
| `src/components/TicketDetail.tsx` | New — detail side panel |
| `src/components/WorkLogTimeline.tsx` | New — session-grouped log |
| `src/components/EpicSwimlane.tsx` | New — swimlane row |
| `src/components/FilterBar.tsx` | New — search + filter |
| `src/components/ActivityFeed.tsx` | Rewrite internals — session grouping |
| `src/store/board.ts` | Add `selectedTicketId`, `filters`, `boardView` |
| `src/App.tsx` | Wire up panel, filter bar, swimlane toggle |
| `src/api/client.ts` | Add `getTicketDetail`, `setPriority` |
| `packages/daemon` | Add `GET /api/tickets/:id/detail` route |
| `packages/shared` | Add `priority` field to ticket schema |

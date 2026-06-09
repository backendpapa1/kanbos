# Phase 1 — Schema (Migration 002)

## Files

- `packages/daemon/src/db/index.ts` — add `MIGRATION_002` string constant, add to `MIGRATIONS` array
- `packages/shared/src/constants.ts` — add `'Deferred'` to `COLUMNS`, `COLUMN_TO_STATUS`, update `VALID_TRANSITIONS`
- `packages/shared/src/schemas.ts` — new Zod schemas for all v2 entities

---

## Migration 002 SQL

Add to `packages/daemon/src/db/index.ts` as `MIGRATION_002`:

```sql
/* ── Typed event stream ─────────────────────────────────────────── */
CREATE TABLE IF NOT EXISTS events (
  id             TEXT PRIMARY KEY,
  project_id     TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  seq            INTEGER NOT NULL,
  type           TEXT NOT NULL,
  payload        TEXT NOT NULL DEFAULT '{}',   -- JSON
  actor          TEXT NOT NULL,
  ref_type       TEXT,
  ref_id         TEXT,
  caused_by      TEXT REFERENCES events(id) ON DELETE SET NULL,
  correlation_id TEXT,
  created_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_project    ON events(project_id, seq);
CREATE INDEX IF NOT EXISTS idx_events_ref        ON events(ref_type, ref_id);
CREATE INDEX IF NOT EXISTS idx_events_caused_by  ON events(caused_by);
CREATE INDEX IF NOT EXISTS idx_events_corr       ON events(correlation_id);

/* Sequence counter per project */
CREATE TABLE IF NOT EXISTS event_seq (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  seq        INTEGER NOT NULL DEFAULT 0
);

/* ── Sessions ───────────────────────────────────────────────────── */
CREATE TABLE IF NOT EXISTS sessions (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  started_at   TEXT NOT NULL,
  ended_at     TEXT,
  auto_summary TEXT NOT NULL DEFAULT '{}',   -- JSON
  why          TEXT NOT NULL DEFAULT '',
  next_steps   TEXT NOT NULL DEFAULT '',
  open_threads TEXT NOT NULL DEFAULT '[]',   -- JSON array of strings
  actor        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_project ON sessions(project_id, started_at);

/* ── PRD versions ───────────────────────────────────────────────── */
CREATE TABLE IF NOT EXISTS prd_versions (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version    INTEGER NOT NULL,
  body       TEXT NOT NULL,
  diff       TEXT NOT NULL DEFAULT '',
  trigger_event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  authored_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(project_id, version)
);

CREATE INDEX IF NOT EXISTS idx_prd_versions_project ON prd_versions(project_id, version);

/* ── Plan versions ──────────────────────────────────────────────── */
CREATE TABLE IF NOT EXISTS plan_versions (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version    INTEGER NOT NULL,
  body       TEXT NOT NULL,
  diff       TEXT NOT NULL DEFAULT '',
  linked_refs TEXT NOT NULL DEFAULT '[]',    -- JSON: [{ref_type, ref_id, change}]
  trigger_event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  authored_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(project_id, version)
);

CREATE INDEX IF NOT EXISTS idx_plan_versions_project ON plan_versions(project_id, version);

/* ── Decisions ──────────────────────────────────────────────────── */
CREATE TABLE IF NOT EXISTS decisions (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  context     TEXT NOT NULL DEFAULT '',
  alternatives TEXT NOT NULL DEFAULT '[]',  -- JSON array of strings
  chosen      TEXT NOT NULL DEFAULT '',
  rationale   TEXT NOT NULL DEFAULT '',
  affects     TEXT NOT NULL DEFAULT '[]',   -- JSON: [{ref_type, ref_id}]
  decided_by  TEXT NOT NULL,
  decided_at  TEXT NOT NULL,
  superseded_by TEXT REFERENCES decisions(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'superseded'))
);

CREATE INDEX IF NOT EXISTS idx_decisions_project ON decisions(project_id, decided_at);

/* ── Deferrals ──────────────────────────────────────────────────── */
CREATE TABLE IF NOT EXISTS deferrals (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ticket_id       TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  reason          TEXT NOT NULL DEFAULT '',
  original_col    TEXT NOT NULL,
  deferred_by     TEXT NOT NULL,
  revive_type     TEXT NOT NULL DEFAULT 'manual' CHECK (
                    revive_type IN ('date', 'event', 'manual')
                  ),
  revive_date     TEXT,                     -- ISO date if revive_type='date'
  revive_ref_type TEXT,                     -- 'ticket' etc if revive_type='event'
  revive_ref_id   TEXT,
  revive_col      TEXT,                     -- column to watch for event trigger
  status          TEXT NOT NULL DEFAULT 'active' CHECK (
                    status IN ('active', 'due', 'revived', 'cancelled')
                  ),
  created_at      TEXT NOT NULL,
  due_at          TEXT,
  revived_at      TEXT
);

CREATE INDEX IF NOT EXISTS idx_deferrals_project ON deferrals(project_id, status);
CREATE INDEX IF NOT EXISTS idx_deferrals_ticket  ON deferrals(ticket_id);

/* ── Add 'Deferred' to tickets.col constraint ───────────────────── */
/* SQLite can't ALTER CHECK constraints; we rename and recreate */
ALTER TABLE tickets RENAME TO tickets_v1;

CREATE TABLE IF NOT EXISTS tickets (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  epic_id      TEXT REFERENCES epics(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  criteria     TEXT NOT NULL DEFAULT '',
  type         TEXT NOT NULL DEFAULT 'ticket' CHECK (type IN ('ticket', 'bug', 'qa')),
  status       TEXT NOT NULL DEFAULT 'backlog' CHECK (
                 status IN ('backlog','todo','in_progress','in_review','qa','done','deferred')
               ),
  col          TEXT NOT NULL DEFAULT 'Backlog' CHECK (
                 col IN ('Backlog','To Do','In Progress','In Review','QA','Done','Bug','Deferred')
               ),
  assignee     TEXT CHECK (assignee IN ('agent', 'human')),
  claimed_at   TEXT,
  heartbeat_at TEXT,
  parent_id    TEXT REFERENCES tickets(id) ON DELETE CASCADE,
  source       TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

INSERT INTO tickets SELECT *, NULL FROM tickets_v1; -- columns match; no new cols
-- Actually: exact column copy since we only changed the CHECK constraint
INSERT INTO tickets
  SELECT id, project_id, epic_id, title, criteria, type, status, col,
         assignee, claimed_at, heartbeat_at, parent_id, source, created_at, updated_at
  FROM tickets_v1;

DROP TABLE tickets_v1;

/* Recreate indexes on new tickets table */
CREATE INDEX IF NOT EXISTS idx_tickets_project   ON tickets(project_id);
CREATE INDEX IF NOT EXISTS idx_tickets_epic      ON tickets(epic_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status    ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_assignee  ON tickets(assignee);
CREATE INDEX IF NOT EXISTS idx_tickets_heartbeat ON tickets(heartbeat_at);
CREATE INDEX IF NOT EXISTS idx_subtasks_ticket   ON subtasks(ticket_id);
```

> **Implementation note**: the tickets table rename+recreate must be wrapped in a transaction (which `db.transaction()` handles).

---

## shared/constants.ts changes

```ts
// Add to COLUMNS tuple:
export const COLUMNS = [
  'Backlog', 'To Do', 'In Progress', 'In Review', 'QA', 'Done', 'Bug', 'Deferred'
] as const

// Add to TICKET_STATUSES:
export const TICKET_STATUSES = [
  'backlog', 'todo', 'in_progress', 'in_review', 'qa', 'done', 'deferred'
] as const

// Update COLUMN_TO_STATUS:
export const COLUMN_TO_STATUS: Record<string, TicketStatus> = {
  // ... existing ...
  Deferred: 'deferred',
}

// Update VALID_TRANSITIONS — any active column can go to Deferred:
export const VALID_TRANSITIONS: Record<string, string[]> = {
  Backlog:       ['To Do', 'Deferred'],
  'To Do':       ['In Progress', 'Backlog', 'Deferred'],
  'In Progress': ['In Review', 'To Do', 'Deferred'],
  'In Review':   ['QA', 'In Progress', 'Deferred'],
  QA:            ['Done', 'In Progress', 'Deferred'],
  Done:          [],
  Bug:           ['Done', 'Deferred'],
  Deferred:      [],  // can only leave via revive_ticket
}

// New event types:
export const EventType = {
  // v1 events (previously in activity_log only)
  TICKET_CREATED:     'TicketCreated',
  TICKET_MOVED:       'TicketMoved',
  TICKET_CLAIMED:     'TicketClaimed',
  TICKET_RELEASED:    'TicketReleased',
  TICKET_STARTED:     'TicketStarted',
  SUBTASK_DONE:       'SubtaskCompleted',
  BUG_RAISED:         'BugRaised',
  QA_OPENED:          'QAOpened',
  QA_SUBMITTED:       'QASubmitted',
  RELEASE_REQUESTED:  'ReleaseRequested',
  RELEASE_GRANTED:    'ReleaseGranted',
  RELEASE_DECLINED:   'ReleaseDeclined',
  WORK_LOGGED:        'WorkLogged',
  CLAIM_EXPIRED:      'ClaimExpired',
  // v2 events
  SESSION_STARTED:    'SessionStarted',
  SESSION_ENDED:      'SessionEnded',
  DECISION_RECORDED:  'DecisionRecorded',
  DECISION_SUPERSEDED:'DecisionSuperseded',
  PRD_VERSIONED:      'PRDVersioned',
  PLAN_VERSIONED:     'PlanVersioned',
  TICKET_DEFERRED:    'TicketDeferred',
  TICKET_REVIVED:     'TicketRevived',
  DEFERRAL_DUE:       'DeferralDue',
  DECISION_SKELETON:  'DecisionSkeletonDetected',
} as const
```

---

## shared/schemas.ts additions

New Zod schemas to add (types inferred as usual):

```ts
export const SessionSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  started_at: z.string(),
  ended_at: z.string().nullable(),
  auto_summary: z.record(z.unknown()),     // parsed JSON
  why: z.string(),
  next_steps: z.string(),
  open_threads: z.array(z.string()),
  actor: z.string(),
})

export const PrdVersionSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  version: z.number().int(),
  body: z.string(),
  diff: z.string(),
  trigger_event_id: z.string().nullable(),
  authored_by: z.string(),
  created_at: z.string(),
})

export const PlanVersionSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  version: z.number().int(),
  body: z.string(),
  diff: z.string(),
  linked_refs: z.array(z.object({ ref_type: z.string(), ref_id: z.string(), change: z.string() })),
  trigger_event_id: z.string().nullable(),
  authored_by: z.string(),
  created_at: z.string(),
})

export const DecisionSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  title: z.string(),
  context: z.string(),
  alternatives: z.array(z.string()),
  chosen: z.string(),
  rationale: z.string(),
  affects: z.array(z.object({ ref_type: z.string(), ref_id: z.string() })),
  decided_by: z.string(),
  decided_at: z.string(),
  superseded_by: z.string().nullable(),
  status: z.enum(['active', 'superseded']),
})

export const DeferralSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  ticket_id: z.string(),
  reason: z.string(),
  original_col: z.string(),
  deferred_by: z.string(),
  revive_type: z.enum(['date', 'event', 'manual']),
  revive_date: z.string().nullable(),
  revive_ref_type: z.string().nullable(),
  revive_ref_id: z.string().nullable(),
  revive_col: z.string().nullable(),
  status: z.enum(['active', 'due', 'revived', 'cancelled']),
  created_at: z.string(),
  due_at: z.string().nullable(),
  revived_at: z.string().nullable(),
})

// Updated NoticesSchema (extend existing):
export const NoticesSchema = z.object({
  release_requests: z.array(/* ... same as v1 ... */),
  ticket_changes: z.array(/* ... same as v1 ... */),
  // NEW:
  decision_skeletons: z.array(z.object({
    event_id: z.string(),
    hint: z.string(),        // the sentence that triggered detection
    created_at: z.string(),
  })),
  due_deferrals: z.array(z.object({
    deferral_id: z.string(),
    ticket_id: z.string(),
    ticket_title: z.string(),
    reason: z.string(),
    due_at: z.string(),
  })),
})
```

---

## Migration 002 in db/index.ts

```ts
const MIGRATION_002 = `/* ... full SQL above ... */`

const MIGRATIONS = [
  { version: 1, sql: MIGRATION_001 },
  { version: 2, sql: MIGRATION_002 },
]
```

The existing `runMigrations()` function handles sequencing automatically.

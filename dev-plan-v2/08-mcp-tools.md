# Phase 8 — MCP Tools (all 8 new tools)

All tools follow the same pattern as v1:
- Try daemon first; fall back to WAL if daemon unreachable
- Always return `notices: ctx.wal.buildNotices(project_id)` (v2 notices include skeletons + due deferrals)
- Registered in `packages/mcp-server/src/tools/index.ts`

---

## Tool registry update

`packages/mcp-server/src/tools/index.ts`:

```ts
// Add to registerTools():
registerStartSession(server, ctx)
registerEndSession(server, ctx)
registerRecordDecision(server, ctx)
registerVersionPrd(server, ctx)
registerVersionPlan(server, ctx)
registerDeferTicket(server, ctx)
registerReviveTicket(server, ctx)
registerGetHistory(server, ctx)
```

---

## 1. `start_session`

**File:** `tools/start-session.ts`

```ts
tool('start_session', {
  description: 'Open a new work session. Returns a resume brief: previous next-steps, open threads, due deferrals, latest PRD/plan versions, and anything claimed by agents. Call this at the start of every agent run.',
  inputSchema: z.object({
    actor: z.string().optional().describe("Identifier for this agent run. Defaults to 'agent'."),
  }),
  async execute({ actor = 'agent' }) {
    const { daemon, wal } = await makeClient()
    const project = await resolveProject(...)

    let result: { session_id: string; resume_brief: object }
    if (daemon) {
      result = await daemon.post('/api/sessions/start', { project_id: project.project_id, actor })
    } else {
      result = wal.startSession(project.project_id, actor)
    }

    // Store session_id for subsequent calls (module-level var)
    setSessionId(result.session_id)

    return {
      ...result,
      notices: wal.buildNotices(project.project_id),
    }
  }
})
```

---

## 2. `end_session`

**File:** `tools/end-session.ts`

```ts
tool('end_session', {
  description: 'Close the current session. Provide WHY the session made the choices it did, and NEXT STEPS for the following session. The daemon auto-drafts what was done; you supply only the judgment.',
  inputSchema: z.object({
    why: z.string().min(1).describe('Rationale for the session\'s key choices.'),
    next_steps: z.string().min(1).describe('What the next session should do first.'),
    open_threads: z.array(z.string()).optional().describe('Unresolved questions to carry forward.'),
  }),
  async execute({ why, next_steps, open_threads = [] }) {
    const sessionId = getSessionId()
    if (!sessionId) return { error: 'no active session', notices: wal.buildNotices(...) }

    if (daemon) {
      return daemon.post(`/api/sessions/${sessionId}/end`, { why, next_steps, open_threads })
    } else {
      wal.endSession(sessionId, why, next_steps, open_threads)
      return { session_id: sessionId, notices: wal.buildNotices(...) }
    }
  }
})
```

---

## 3. `record_decision`

**File:** `tools/record-decision.ts`

```ts
tool('record_decision', {
  description: 'Capture a consequential decision with its alternatives and rationale. Use whenever you chose an approach over alternatives. Decisions are permanent — a reversed decision is a new one that supersedes the old.',
  inputSchema: z.object({
    title: z.string().describe('Short title, e.g. "Use SQLite over Postgres"'),
    context: z.string().describe('Problem being solved and constraints.'),
    alternatives: z.array(z.string()).min(2).describe('All options considered.'),
    chosen: z.string().describe('The alternative that was selected.'),
    rationale: z.string().describe('Why the chosen option was selected.'),
    affects: z.array(z.object({
      ref_type: z.enum(['ticket', 'epic', 'prd', 'plan']),
      ref_id: z.string(),
    })).optional().describe('Tickets, epics, PRD, or plan versions this decision influenced.'),
    supersedes: z.string().optional().describe('ID of a prior decision this reverses.'),
  }),
  async execute(input) {
    // POST /api/projects/:id/decisions
    // Returns: { decision_id, notices }
  }
})
```

---

## 4. `version_prd`

**File:** `tools/version-prd.ts`

```ts
tool('version_prd', {
  description: 'Save a new version of the project PRD. Provide the full PRD body; a diff is computed automatically. Link to the event that triggered this change (e.g. a decision id) for causal traceability.',
  inputSchema: z.object({
    body: z.string().min(1).describe('Full PRD body in markdown.'),
    trigger_event_id: z.string().optional().describe('Event ID (e.g. decision) that caused this version.'),
  }),
  async execute({ body, trigger_event_id }) {
    // POST /api/projects/:id/prd/versions
    // Returns: { prd_version_id, version_number, diff, notices }
  }
})
```

---

## 5. `version_plan`

**File:** `tools/version-plan.ts`

```ts
tool('version_plan', {
  description: 'Save a new version of the dev plan. Include linked_refs to record which tickets/epics were added, removed, or reordered by this plan change.',
  inputSchema: z.object({
    body: z.string().min(1).describe('Full dev plan body in markdown.'),
    linked_refs: z.array(z.object({
      ref_type: z.enum(['ticket', 'epic']),
      ref_id: z.string(),
      change: z.enum(['added', 'removed', 'reordered', 'deferred']),
    })).optional(),
    trigger_event_id: z.string().optional(),
  }),
  async execute(input) {
    // POST /api/projects/:id/plan/versions
    // Returns: { plan_version_id, version_number, diff, notices }
  }
})
```

---

## 6. `defer_ticket`

**File:** `tools/defer-ticket.ts`

```ts
tool('defer_ticket', {
  description: 'Move a ticket to the Deferred column with a reason and an optional revival trigger. Deferred tickets resurface automatically when their trigger fires — date, another ticket reaching a column, or manual.',
  inputSchema: z.object({
    ticket_id: z.string(),
    reason: z.string().min(1).describe('Why this is being deferred.'),
    revive_when: z.discriminatedUnion('type', [
      z.object({ type: z.literal('date'), date: z.string().describe('ISO date YYYY-MM-DD') }),
      z.object({
        type: z.literal('event'),
        ref_id: z.string().describe('Ticket ID to watch'),
        col: z.string().describe('Column that ticket must reach to trigger revival'),
      }),
      z.object({ type: z.literal('manual') }),
    ]).optional().default({ type: 'manual' }),
  }),
  async execute({ ticket_id, reason, revive_when }) {
    // POST /api/tickets/:id/defer
    // Returns: { deferral_id, notices }
  }
})
```

---

## 7. `revive_ticket`

**File:** `tools/revive-ticket.ts`

```ts
tool('revive_ticket', {
  description: 'Revive a deferred ticket and return it to an active column. Defaults to the column it was in when deferred.',
  inputSchema: z.object({
    deferral_id: z.string(),
    target_col: z.string().optional().describe('Override the revival column. Default: original column.'),
  }),
  async execute({ deferral_id, target_col }) {
    // POST /api/deferrals/:id/revive
    // Returns: { ticket_id, col, notices }
  }
})
```

---

## 8. `get_history`

**File:** `tools/get-history.ts`

```ts
tool('get_history', {
  description: 'Get the causal event timeline for any entity — ticket, epic, PRD, plan, session, decision, or deferral. Shows what happened to it, what caused those events, and what they caused downstream.',
  inputSchema: z.object({
    ref_type: z.enum(['ticket', 'epic', 'prd', 'plan', 'session', 'decision', 'deferral']),
    ref_id: z.string(),
    limit: z.number().int().min(1).max(500).optional().default(100),
  }),
  async execute({ ref_type, ref_id, limit }) {
    // GET /api/projects/:id/history?ref_type=...&ref_id=...&limit=...
    // Returns: { events: Event[], count: number, notices }
  }
})
```

---

## Context object changes

The `ctx` object passed to all tools needs two additions:

```ts
// packages/mcp-server/src/index.ts
const ctx = {
  daemon,          // DaemonClient | null
  wal,             // WALFallback
  project,         // { project_id, name }
  sessionId,       // string | null  — NEW
}
```

`sessionId` is set after `ensureSession()` and passed to tools that need it (`end_session`).

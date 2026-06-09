# Product Requirements Document — Local Agentic Kanban v2 (Project Memory & Narrative)

> **Status:** Draft v2.0
> **Owner:** Founder
> **Last updated:** 2026-06-09
> **Builds on:** v1 PRD (MCP server + live local kanban + SQLite board daemon).
> **One-liner:** v2 gives every project a *memory and a narrative over time* — detailed session work logs, versioned PRDs and dev plans, a decision log, and a first-class deferred list — so a project can always answer **"how did we get here, and what do I do next?"**

---

## 1. Summary

v1 made *current* agent work legible and managed. v2 makes *past* work durable and *future* work resumable. It records what each session did and **why**, versions the PRD and dev plan with the trigger behind every change, captures consequential decisions (ADR-lite), and turns deferrals into first-class items with revival conditions. All of these are **projections of a single typed, append-only event stream** — so they link to each other and to the v1 work hierarchy by construction, and the "how did we get here" view is just the log, filtered.

Capture is **mostly automatic**: the daemon assembles the factual record from events it already has; the agent or human contributes only the irrecoverable part — the **why** and the **what-next**. Records are byproducts of work, not homework.

## 2. Why v2 (the gap v1 leaves)

v1's `activity_log` answers "what's happening right now." It cannot answer: why is the code shaped this way? what did the last session decide and leave unfinished? what version of the plan are we on and what changed it? what did we defer and when should it come back? These are the questions that make a project survivable across weeks and across context resets. v2 exists to answer them — and to answer them *cheaply*, by deriving them from history rather than asking anyone to maintain a second set of notes.

## 3. Goals

1. Make every session resumable: a future session (human or agent) can pick up cleanly without re-deriving context.
2. Preserve the **why** behind decisions and changes — the part that is otherwise irrecoverable.
3. Version the PRD and dev plan with the trigger and diff behind each version, not anonymous snapshots.
4. Make deferral safe: deferred items carry a reason and a revival trigger and resurface automatically.
5. Keep capture frictionless — automatic where possible, with humans/agents adding only judgment.

## 4. Non-Goals (v2)

- Cloud sync / multi-machine history merge (the event model leaves the door open; the feature is out of scope).
- Full distributed event-sourcing ceremony (CQRS frameworks, separate event DBs). v2 uses one local typed event table + projections.
- Analytics dashboards / velocity metrics beyond the basics in §13.
- Replacing the v1 live board; v2 is additive.

## 5. Core Principles (extending v1)

1. **One typed event stream is the source of truth.** Every meaningful change appends a typed event. PRD versions, plan versions, decisions, sessions, deferrals, and the v1 board are all **projections** of it.
2. **Linking is free.** Events carry `caused_by` and `correlation_id`, so "decision D-12 → plan v3 → deferred TASK-7" is traceable without bespoke join logic.
3. **Capture rides on work already done.** The daemon drafts records from existing events; agent/human add the why/next. No separate logging ritual.
4. **A half-populated record is a liability.** Auto-assembled facts are always complete; only the optional "why" is human-supplied, and its absence is visible (not faked).
5. **History is append-only.** Records are never destructively edited; corrections are new events. The narrative is immutable.

## 6. Architecture Changes from v1

### 6.1 The event stream

v1's `activity_log` **graduates** into a typed, append-only `events` table owned by the board daemon. It remains one local SQLite table — no new processes, no framework — but with structure that makes projection trivial.

```sql
events(
  id           TEXT PK,
  project_id   TEXT FK,
  seq          INTEGER,          -- per-project ordering
  type         TEXT,             -- e.g. 'DecisionRecorded', 'PlanVersioned'
  payload      JSON,
  actor        TEXT,             -- 'agent' | 'human:<id>' | 'system'
  ref_type     TEXT,             -- linked entity kind: 'ticket'|'epic'|'prd'|'plan'|'session'|'decision'|'deferral'
  ref_id       TEXT,             -- linked entity id
  caused_by    TEXT,             -- event id that triggered this (causation)
  correlation_id TEXT,           -- groups one logical operation
  created_at   TEXT
)
```

### 6.2 Projection tables (read models, rebuildable from `events`)

`prd_versions`, `plan_versions`, `decisions`, `sessions`, `deferrals`, plus the v1 board tables. All are derived; dropping and rebuilding them from `events` is a supported operation (the local equivalent of v1's "rebuild understanding").

### 6.3 Daemon responsibilities (added)

- Append typed events on every write (board moves now also emit typed events).
- Run projection handlers to keep read models current.
- Auto-assemble session summaries, version diffs, and decision skeletons from events.
- Evaluate deferral revival triggers and surface due items.

## 7. Feature: Detailed Session Work Logs

A **session** is one agent run or one human working stretch on a project.

- `start_session` (or first tool call of a run) opens a session; the daemon timestamps it and begins associating subsequent events with it via `correlation_id`.
- During the session, every action (tickets touched, files/commits referenced, decisions, deferrals, bugs) is associated automatically — no manual logging.
- `end_session` **auto-drafts** a summary from the session's events: what was worked, what moved, what was committed, what's still open. The agent/human adds only:
  - **why** (the rationale for the session's choices), and
  - **next steps** (what a future session should do first).
- The result is a `sessions` record: `{ id, project_id, started_at, ended_at, auto_summary, why, next_steps, open_threads[] }`.

## 8. Feature: Session Handoff / Resume

The feature that makes "come back in two weeks" work.

- At session start, the daemon serves a **resume brief**: the previous session's `next_steps` + `open_threads`, currently-claimed tickets, due deferrals, and the latest PRD/plan versions.
- Exposed to the agent as the return of `start_session` (rides on a call it already makes) and shown on the board as a "Resume" panel for the human.
- This eliminates expensive, inconsistent context re-derivation at the start of every session.

## 9. Feature: Versioned PRD

- The PRD lives in the DB as an ordered series of versions, each a projection of a `PRDVersioned` event.
- Each version stores: the full body, a **diff** vs the prior version, and the **trigger** — the `caused_by` event (a decision, a session, a human edit). So a version reads as "v3 — removed realtime requirement, triggered by decision D-12."
- Any prior version is viewable and restorable (restore = a new version event, never a destructive overwrite).
- The PRD body may optionally be rendered to the repo (`.kanban/prd.md`) on demand for local tooling, mirroring v1's `.agent/` sync principle; the DB remains source of truth.

## 10. Feature: Versioned Dev Plan

- Same model as the PRD: an ordered series of `PlanVersioned` events with body, diff, and trigger.
- The plan references the work hierarchy: a plan version can link to the Epics/Tickets it introduced, reordered, or dropped — so changing the plan and changing the board are connected, not parallel.
- When a plan change defers or drops work, it emits the corresponding deferral/closure events with `caused_by` pointing at the plan version, preserving the chain.

## 11. Feature: Decision Log (ADR-lite)

The highest-value addition — preserves the **why** that code and tickets cannot.

- A decision records: `{ id, title, context, alternatives[], chosen, rationale, affects[], decided_by, decided_at }`.
- Captured via `record_decision` (agent) or from the board (human). The daemon may **auto-detect** likely decisions (e.g. an agent choosing between approaches in `log_work`) and create a **skeleton** the agent/human enriches with rationale — so decisions aren't missed, but aren't fabricated either.
- `affects[]` links the decision to tickets/epics/PRD/plan it influenced; downstream version events set `caused_by` to the decision, making the influence traceable both directions.
- Append-only: a reversed decision is a *new* decision that supersedes the old (with a link), never an edit.

## 12. Feature: Deferred List with Revival Triggers

Deferral becomes first-class so it doesn't rot.

- Deferring reuses the existing motion: `move_ticket(ticket, 'deferred', reason, revive_when)` — no new ritual.
- A deferral stores: `{ id, ticket_id, reason, deferred_by, revive_when, status }` where `revive_when` is:
  - **date-based** ("revisit 2026-09-01"),
  - **event-based** ("when TASK-AUTH reaches Done"), or
  - **manual** (no trigger; lives in the deferred view).
- The daemon evaluates triggers and **surfaces due items**: a date arrives or a linked event fires → the deferral is flagged on the board and included in the next session's resume brief. Deferrals resurface themselves instead of waiting to be rediscovered.
- A "Deferred" view lists all deferred items with reason and trigger; reviving emits an event returning the ticket to an active column.

## 13. The "How Did We Get Here" View

A first-class timeline projection of the event stream, filterable by:
- **entity** (this ticket / epic / PRD / plan — show its full causal history),
- **session** (everything that happened in one stretch), or
- **decision** (a decision and everything it caused downstream).

Because events carry `caused_by`/`correlation_id`, the view renders causal chains, not just a flat feed: *session S4 → decision D-12 → plan v3 → deferred TASK-7*. This is the narrative that answers the question the whole of v2 exists to answer.

## 14. New / Changed MCP Tools (additive to v1)

Each return still includes the v1 `notices` field. New returns are designed to give the agent value in-flow.

| Tool | Inputs | Returns |
|------|--------|---------|
| `start_session` | project_id | **resume brief** (prev next-steps, open threads, due deferrals, latest PRD/plan versions) |
| `end_session` | why, next_steps | auto-drafted summary for confirmation |
| `record_decision` | title, context, alternatives, chosen, rationale, affects | decision_id |
| `version_prd` | body (or diff), trigger_event_id? | prd_version, computed diff |
| `version_plan` | body (or diff), linked work refs, trigger_event_id? | plan_version, computed diff |
| `defer_ticket` | ticket_id, reason, revive_when | deferral_id |
| `revive_ticket` | deferral_id | ticket returned to active column |
| `get_history` | ref_type, ref_id | causal timeline for that entity |

The daemon may also emit **decision skeletons** and **deferral due** items into the `notices` payload, so the agent encounters them on calls it already makes.

## 15. HTTP / WebSocket API (added, for the board)

- `GET  /api/projects/:id/sessions` · `GET /api/sessions/:id`
- `GET  /api/projects/:id/prd/versions` · `GET /api/prd/versions/:id` · `POST /api/prd/versions/:id/restore`
- `GET  /api/projects/:id/plan/versions` (+ restore)
- `GET  /api/projects/:id/decisions` · `POST /api/decisions` · `POST /api/decisions/:id/enrich`
- `GET  /api/projects/:id/deferrals` · `POST /api/deferrals/:id/revive`
- `GET  /api/projects/:id/history?ref_type=&ref_id=` — the causal timeline
- WebSocket `/ws` — added deltas: new session, version created, decision recorded, deferral due, resume-brief ready.

## 16. Key Flows

1. **Resume after two weeks:** open project → `start_session` returns the resume brief → agent/human know exactly what's done, in flight, and next.
2. **Plan changes mid-build:** agent proposes a plan change → `version_plan` (diff + trigger) → linked tickets deferred/closed with `caused_by` set → board and plan stay connected.
3. **A real decision happens in chat:** human clicks "log this decision" on the board (or agent calls `record_decision`) → rationale captured → future `get_history` shows what it caused.
4. **Deferral comes due:** date/event trigger fires → deferral surfaces on board + in next resume brief → revive or re-defer.
5. **Audit:** `get_history(ticket, TASK-7)` → causal chain back to the session and decision that created it.

## 17. Success Metrics (v2)

- % of sessions that end with a confirmed summary + next-steps (resumability coverage).
- Resume-brief usefulness: sessions that start without re-asking for context already in the brief.
- Decision-capture rate on detectable decisions (skeletons enriched vs ignored).
- Deferred items that resurface via trigger vs. items rediscovered late (lower late-discovery is better).
- Projection rebuild correctness (read models rebuilt from `events` match live state).

## 18. Open Questions

- Decision auto-detection heuristics — how aggressive before skeletons become noise.
- Diff representation for PRD/plan bodies (semantic vs textual) and how it renders on the board.
- Event-based revival triggers: how expressive (`when X = Done` vs arbitrary predicates).
- Session boundary definition for *human* work (the agent's is its run; the human's is fuzzier).
- Retention/compaction of the event stream over a long-lived project.

## 19. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Capture treated as a chore → records rot | Auto-assemble facts from events; humans add only the why/next |
| Half-empty decision log implies false completeness | Auto-facts always complete; missing "why" shown as missing, never faked |
| Five disconnected history tables | Single typed event stream; everything is a linked projection |
| Event stream grows unbounded | Retention/compaction policy (open question §18); projections don't depend on raw event retention beyond rebuild needs |
| Projection drift from event log | Projections rebuildable from `events`; periodic rebuild-and-compare check |
| Plan and board diverge | Plan versions link to work-hierarchy refs; changes emit linked deferral/closure events |
| Deferrals silently rot | First-class revival triggers that resurface items automatically |

# v2 Dev Plan — Overview

## What v2 is

v2 adds a **memory and narrative layer** on top of v1's live board without breaking anything in v1.  
The core mechanism: a typed, append-only `events` table replaces `activity_log` as the source of truth. Every v1 write also emits a typed event. New v2 features (`sessions`, `prd_versions`, `plan_versions`, `decisions`, `deferrals`) are **projections** of that stream — rebuildable, causally linked.

## Guiding constraints

- v1 board and all v1 MCP tools continue to work unchanged.
- `activity_log` is kept (for the v1 WS board feed) but becomes a projection of `events`. During v2, writes go to both; `events` is authoritative.
- The MCP server becomes session-aware at startup: first tool call opens a session, session_id travels as `X-Kanbos-Session` on every daemon request.
- WAL fallback must implement all new tools too — same as v1.
- Package version: `0.2.0` for all three packages on publish.

## Phases

| # | Phase | Files changed | Deliverable |
|---|-------|--------------|-------------|
| 1 | **Schema** | `daemon/db/index.ts`, `shared/constants.ts`, `shared/schemas.ts` | Migration 002: `events`, projection tables, `Deferred` column |
| 2 | **Event emission layer** | `daemon/db/events.ts` (new), `daemon/db/helpers.ts` | `emitEvent()`, projection handlers, all v1 writes emit typed events |
| 3 | **Sessions** | `daemon/routes/sessions.ts` (new), `mcp-server/tools/start-session.ts`, `end-session.ts` | Session lifecycle, resume brief, correlation header |
| 4 | **Versioned docs** | `daemon/routes/docs.ts` (new), `mcp-server/tools/version-prd.ts`, `version-plan.ts` | PRD + plan versioning with diff + trigger |
| 5 | **Decision log** | `daemon/routes/decisions.ts` (new), `mcp-server/tools/record-decision.ts` | ADR-lite, skeleton detection |
| 6 | **Deferrals** | `daemon/rules/deferrals.ts` (new), `daemon/routes/deferrals.ts` (new), `mcp-server/tools/defer-ticket.ts`, `revive-ticket.ts` | Deferral table, revival triggers, periodic checker |
| 7 | **History** | `daemon/routes/history.ts` (new), `mcp-server/tools/get-history.ts` | Causal chain query |
| 8 | **Notices v2** | `mcp-server/client/wal.ts`, `daemon/db/helpers.ts` | Decision skeletons + due deferrals in notices |
| 9 | **Board UI** | `board-ui/src/*` | Deferred panel, History timeline, Resume panel, Decision log |

## Package changes summary

**`@kanbos/shared`** — new constants, schemas, types for all v2 entities  
**`@kanbos/daemon`** — migration 002, event layer, all new routes, deferral checker  
**`@kanbos/mcp-server`** — 8 new tools, session startup, X-Kanbos-Session header  
**`@kanbos/board-ui`** — embedded in daemon; 4 new UI panels

## Key architectural decisions

### D-1: Keep activity_log alongside events
`activity_log` keeps the v1 WS feed working. During v2 every write calls both `logActivity()` (v1) and `emitEvent()` (v2). This is slightly redundant but zero-risk. A future v3 removes `activity_log`.

### D-2: Session correlation via header
MCP server holds `sessionId` in module scope (set once at startup via `start_session`). Every `DaemonClient` call adds `X-Kanbos-Session: <id>`. Daemon reads header and stamps events' `correlation_id`. WAL fallback does the same in-process.

### D-3: Deferred is a real column
`'Deferred'` joins the `COLUMNS` tuple and the `col` CHECK. `VALID_TRANSITIONS` allows any column → `Deferred`. `Deferred` → any column is done only via `revive_ticket` (not free drag on the board). The `deferrals` table records the original column for revival.

### D-4: activity_log becomes a projection of events (later)
In v2 we write both. In a future cleanup, `logActivity()` reads from `events` instead. For now, no coupling.

### D-5: Diff is textual (unified diff)
Computing semantic diffs of arbitrary markdown bodies is not worth the complexity. Store a unified diff string (generated with a simple line-diff algorithm, no external dep). The board renders it as a code block.

### D-6: Decision skeleton detection is keyword-based
When `log_work` body contains trigger phrases (`"chose "`, `"decided "`, `"instead of"`, `"alternative"`, `"tradeoff"`), the daemon emits a `DecisionSkeletonDetected` event and surfaces it in `notices.decision_skeletons`. The agent sees it on its next tool call and can call `record_decision`. No AI inference.

### D-7: Revival trigger evaluation runs with the stale-claim checker
`startStaleClaimer()` in `daemon/rules/stale.ts` already runs every 60s. Add a `checkDeferralTriggers()` call in the same interval. Date-based: compare `revive_date` to now. Event-based: check if the watched ticket is in the watched column.

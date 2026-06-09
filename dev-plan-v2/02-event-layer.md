# Phase 2 — Event Emission Layer

## New file: `packages/daemon/src/db/events.ts`

All event emission and projection logic lives here.

```ts
import { nanoid } from 'nanoid'
import { getDb } from './index'
import { EventType } from '@kanbos/shared'

export interface EmitOptions {
  project_id: string
  type: string
  payload?: Record<string, unknown>
  actor: string                    // 'agent' | 'human:<id>' | 'system'
  ref_type?: string
  ref_id?: string
  caused_by?: string               // event id
  correlation_id?: string          // session id
}

export function emitEvent(opts: EmitOptions): string {
  const db = getDb()
  const id = nanoid()
  const now = new Date().toISOString()

  // Atomically increment seq for this project
  db.prepare(`
    INSERT INTO event_seq (project_id, seq) VALUES (?, 1)
    ON CONFLICT(project_id) DO UPDATE SET seq = seq + 1
  `).run(opts.project_id)

  const { seq } = db.prepare(`SELECT seq FROM event_seq WHERE project_id = ?`)
    .get(opts.project_id) as { seq: number }

  db.prepare(`
    INSERT INTO events
      (id, project_id, seq, type, payload, actor, ref_type, ref_id, caused_by, correlation_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    opts.project_id,
    seq,
    opts.type,
    JSON.stringify(opts.payload ?? {}),
    opts.actor,
    opts.ref_type ?? null,
    opts.ref_id ?? null,
    opts.caused_by ?? null,
    opts.correlation_id ?? null,
    now
  )

  // Run projection handlers synchronously (projections are fast read-model updates)
  runProjections(id, opts.type, opts.payload ?? {}, opts.project_id, now)

  return id
}

function runProjections(
  eventId: string,
  type: string,
  payload: Record<string, unknown>,
  project_id: string,
  created_at: string
) {
  const db = getDb()

  switch (type) {
    case EventType.SESSION_STARTED: {
      db.prepare(`
        INSERT INTO sessions (id, project_id, started_at, actor)
        VALUES (?, ?, ?, ?)
      `).run(payload.session_id, project_id, created_at, payload.actor)
      break
    }
    case EventType.SESSION_ENDED: {
      db.prepare(`
        UPDATE sessions
        SET ended_at = ?, auto_summary = ?, why = ?, next_steps = ?, open_threads = ?
        WHERE id = ?
      `).run(
        created_at,
        JSON.stringify(payload.auto_summary ?? {}),
        payload.why ?? '',
        payload.next_steps ?? '',
        JSON.stringify(payload.open_threads ?? []),
        payload.session_id
      )
      break
    }
    case EventType.DECISION_RECORDED: {
      const d = payload as Record<string, unknown>
      db.prepare(`
        INSERT INTO decisions
          (id, project_id, title, context, alternatives, chosen, rationale, affects, decided_by, decided_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        d.decision_id, project_id, d.title, d.context ?? '',
        JSON.stringify(d.alternatives ?? []), d.chosen ?? '',
        JSON.stringify(d.rationale ?? ''), JSON.stringify(d.affects ?? []),
        d.decided_by, created_at
      )
      break
    }
    case EventType.DECISION_SUPERSEDED: {
      db.prepare(`UPDATE decisions SET status = 'superseded', superseded_by = ? WHERE id = ?`)
        .run(payload.new_decision_id, payload.old_decision_id)
      break
    }
    case EventType.PRD_VERSIONED: {
      db.prepare(`
        INSERT INTO prd_versions (id, project_id, version, body, diff, trigger_event_id, authored_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        payload.prd_version_id, project_id, payload.version,
        payload.body, payload.diff ?? '', payload.trigger_event_id ?? null,
        payload.authored_by, created_at
      )
      break
    }
    case EventType.PLAN_VERSIONED: {
      db.prepare(`
        INSERT INTO plan_versions (id, project_id, version, body, diff, linked_refs, trigger_event_id, authored_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        payload.plan_version_id, project_id, payload.version,
        payload.body, payload.diff ?? '', JSON.stringify(payload.linked_refs ?? []),
        payload.trigger_event_id ?? null, payload.authored_by, created_at
      )
      break
    }
    case EventType.TICKET_DEFERRED: {
      db.prepare(`
        INSERT INTO deferrals
          (id, project_id, ticket_id, reason, original_col, deferred_by,
           revive_type, revive_date, revive_ref_type, revive_ref_id, revive_col, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        payload.deferral_id, project_id, payload.ticket_id,
        payload.reason ?? '', payload.original_col, payload.deferred_by,
        payload.revive_type ?? 'manual',
        payload.revive_date ?? null, payload.revive_ref_type ?? null,
        payload.revive_ref_id ?? null, payload.revive_col ?? null,
        created_at
      )
      break
    }
    case EventType.TICKET_REVIVED: {
      db.prepare(`
        UPDATE deferrals SET status = 'revived', revived_at = ? WHERE id = ?
      `).run(created_at, payload.deferral_id)
      break
    }
    case EventType.DEFERRAL_DUE: {
      db.prepare(`
        UPDATE deferrals SET status = 'due', due_at = ? WHERE id = ?
      `).run(created_at, payload.deferral_id)
      break
    }
  }
}
```

---

## Updating existing write paths to emit events

Every existing write in `daemon/src/routes/` and `daemon/src/rules/` needs a paired `emitEvent()` call. The `correlation_id` comes from the request header `X-Kanbos-Session`.

### Helper to extract session id from Fastify request

Add to `daemon/src/db/events.ts`:

```ts
import type { FastifyRequest } from 'fastify'

export function sessionIdFromRequest(req: FastifyRequest): string | undefined {
  return req.headers['x-kanbos-session'] as string | undefined
}
```

### Wiring pattern (example: create ticket in `routes/agent.ts`)

```ts
// After existing db insert:
emitEvent({
  project_id: ticket.project_id,
  type: EventType.TICKET_CREATED,
  payload: { ticket_id: ticket.id, title: ticket.title, col: ticket.col },
  actor: 'agent',
  ref_type: 'ticket',
  ref_id: ticket.id,
  correlation_id: sessionIdFromRequest(req),
})
```

### Emit sites (exhaustive list for Phase 2)

| Existing code | Event type |
|---|---|
| `routes/agent.ts` → create epic | `EpicCreated` |
| `routes/agent.ts` → create ticket | `TicketCreated` |
| `routes/agent.ts` → start ticket | `TicketStarted` |
| `routes/agent.ts` → move-agent | `TicketMoved` |
| `routes/agent.ts` → complete subtask | `SubtaskCompleted` |
| `routes/agent.ts` → open-qa | `QAOpened` |
| `routes/agent.ts` → submit-qa | `QASubmitted` |
| `routes/tickets.ts` → move | `TicketMoved` |
| `routes/tickets.ts` → claim | `TicketClaimed` |
| `routes/tickets.ts` → force-claim | `TicketClaimed` |
| `routes/comments.ts` → create bug | `BugRaised` |
| `routes/release-requests.ts` → create | `ReleaseRequested` |
| `routes/release-requests.ts` → respond (grant) | `ReleaseGranted` |
| `routes/release-requests.ts` → respond (decline) | `ReleaseDeclined` |
| `rules/claims.ts` → claim expiry | `ClaimExpired` |
| `routes/agent.ts` → log-work (keyword match) | `DecisionSkeletonDetected` |

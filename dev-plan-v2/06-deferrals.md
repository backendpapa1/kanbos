# Phase 6 — Deferrals

## Daemon: `packages/daemon/src/routes/deferrals.ts` (new)

```ts
import type { FastifyInstance } from 'fastify'
import { nanoid } from 'nanoid'
import { getDb } from '../db/index'
import { emitEvent, sessionIdFromRequest } from '../db/events'
import { broadcast } from '../ws/index'
import { EventType } from '@kanbos/shared'

export async function registerDeferralRoutes(app: FastifyInstance) {

  // GET /api/projects/:id/deferrals
  app.get<{ Params: { id: string }; Querystring: { status?: string } }>(
    '/api/projects/:id/deferrals',
    async (req, reply) => {
      const { status } = req.query
      const db = getDb()
      const rows = db.prepare(`
        SELECT d.*, t.title AS ticket_title, t.col AS current_col
        FROM deferrals d JOIN tickets t ON t.id = d.ticket_id
        WHERE d.project_id = ?
        ${status ? 'AND d.status = ?' : ''}
        ORDER BY d.created_at DESC
      `).all(req.params.id, ...(status ? [status] : []))
      return reply.send({ deferrals: rows })
    }
  )

  // POST /api/tickets/:id/defer
  app.post<{
    Params: { id: string }
    Body: {
      reason: string
      deferred_by: string
      revive_when?: {
        type: 'date'
        date: string           // ISO date
      } | {
        type: 'event'
        ref_type: string       // 'ticket'
        ref_id: string
        col: string            // column to watch for
      } | {
        type: 'manual'
      }
    }
  }>('/api/tickets/:id/defer', async (req, reply) => {
    const db = getDb()
    const { reason, deferred_by, revive_when = { type: 'manual' } } = req.body
    const ticket = db.prepare(`SELECT * FROM tickets WHERE id = ?`).get(req.params.id) as any
    if (!ticket) return reply.code(404).send({ error: 'ticket not found' })
    if (ticket.col === 'Deferred') return reply.code(409).send({ error: 'already deferred' })

    const deferral_id = nanoid()
    const now = new Date().toISOString()

    // Move ticket to Deferred column
    db.prepare(`
      UPDATE tickets SET col = 'Deferred', status = 'deferred', updated_at = ? WHERE id = ?
    `).run(now, ticket.id)

    emitEvent({
      project_id: ticket.project_id,
      type: EventType.TICKET_DEFERRED,
      payload: {
        deferral_id,
        ticket_id: ticket.id,
        reason,
        original_col: ticket.col,
        deferred_by,
        revive_type: revive_when.type,
        revive_date: revive_when.type === 'date' ? revive_when.date : null,
        revive_ref_type: revive_when.type === 'event' ? revive_when.ref_type : null,
        revive_ref_id: revive_when.type === 'event' ? revive_when.ref_id : null,
        revive_col: revive_when.type === 'event' ? revive_when.col : null,
      },
      actor: deferred_by,
      ref_type: 'ticket',
      ref_id: ticket.id,
      correlation_id: sessionIdFromRequest(req),
    })

    broadcast({ type: 'TICKET_MOVED', ticket_id: ticket.id, col: 'Deferred' })

    return reply.code(201).send({ deferral_id })
  })

  // POST /api/deferrals/:id/revive
  app.post<{
    Params: { id: string }
    Body: { revived_by: string; target_col?: string }
  }>('/api/deferrals/:id/revive', async (req, reply) => {
    const db = getDb()
    const { revived_by, target_col } = req.body
    const deferral = db.prepare(`SELECT * FROM deferrals WHERE id = ?`).get(req.params.id) as any
    if (!deferral) return reply.code(404).send({ error: 'deferral not found' })
    if (deferral.status === 'revived') return reply.code(409).send({ error: 'already revived' })

    const col = target_col ?? deferral.original_col
    const now = new Date().toISOString()

    // Determine status from column
    const { COLUMN_TO_STATUS } = await import('@kanbos/shared')
    const status = COLUMN_TO_STATUS[col] ?? 'backlog'

    db.prepare(`
      UPDATE tickets SET col = ?, status = ?, updated_at = ? WHERE id = ?
    `).run(col, status, now, deferral.ticket_id)

    emitEvent({
      project_id: deferral.project_id,
      type: EventType.TICKET_REVIVED,
      payload: { deferral_id: deferral.id, ticket_id: deferral.ticket_id, col },
      actor: revived_by,
      ref_type: 'ticket',
      ref_id: deferral.ticket_id,
      correlation_id: sessionIdFromRequest(req),
    })

    broadcast({ type: 'TICKET_MOVED', ticket_id: deferral.ticket_id, col })

    return reply.send({ ticket_id: deferral.ticket_id, col })
  })
}
```

---

## Revival trigger checker: `packages/daemon/src/rules/deferrals.ts` (new)

Called from `startStaleClaimer()` every 60s alongside claim expiry.

```ts
import { getDb } from '../db/index'
import { emitEvent } from '../db/events'
import { broadcast } from '../ws/index'
import { EventType } from '@kanbos/shared'

export function checkDeferralTriggers(): void {
  const db = getDb()
  const now = new Date().toISOString()

  // Date-based triggers
  const dateDue = db.prepare(`
    SELECT d.*, t.project_id
    FROM deferrals d JOIN tickets t ON t.id = d.ticket_id
    WHERE d.status = 'active'
      AND d.revive_type = 'date'
      AND d.revive_date <= ?
  `).all(now.slice(0, 10)) as any[]   // compare YYYY-MM-DD

  for (const d of dateDue) {
    emitEvent({
      project_id: d.project_id,
      type: EventType.DEFERRAL_DUE,
      payload: { deferral_id: d.id, trigger: 'date' },
      actor: 'system',
      ref_type: 'deferral',
      ref_id: d.id,
    })
    broadcast({ type: 'DEFERRAL_DUE', deferral_id: d.id })
  }

  // Event-based triggers: check if the watched ticket is in the watched column
  const eventDeferrals = db.prepare(`
    SELECT d.*, t.project_id
    FROM deferrals d JOIN tickets t ON t.id = d.ticket_id
    WHERE d.status = 'active' AND d.revive_type = 'event'
  `).all() as any[]

  for (const d of eventDeferrals) {
    if (d.revive_ref_type !== 'ticket') continue
    const watchedTicket = db.prepare(`SELECT col FROM tickets WHERE id = ?`).get(d.revive_ref_id) as any
    if (!watchedTicket) continue
    if (watchedTicket.col === d.revive_col) {
      emitEvent({
        project_id: d.project_id,
        type: EventType.DEFERRAL_DUE,
        payload: { deferral_id: d.id, trigger: 'event', ref_id: d.revive_ref_id },
        actor: 'system',
        ref_type: 'deferral',
        ref_id: d.id,
      })
      broadcast({ type: 'DEFERRAL_DUE', deferral_id: d.id })
    }
  }
}
```

Hook into `rules/stale.ts`:

```ts
import { checkDeferralTriggers } from './deferrals'

export function startStaleClaimer() {
  setInterval(() => {
    expireStaleClaims()
    checkDeferralTriggers()   // ADD THIS
  }, HEARTBEAT_CHECK_INTERVAL_MS)
}
```

---

## MCP Tool: `defer-ticket`

`packages/mcp-server/src/tools/defer-ticket.ts`

```ts
// Input:
//   ticket_id: string
//   reason: string
//   revive_when?: { type: 'date', date: string }
//              | { type: 'event', ref_id: string, col: string }
//              | { type: 'manual' }
//
// Daemon: POST /api/tickets/:id/defer
// WAL: direct DB write + emitEvent
// Returns: { deferral_id, notices }
```

## MCP Tool: `revive-ticket`

`packages/mcp-server/src/tools/revive-ticket.ts`

```ts
// Input:
//   deferral_id: string
//   target_col?: string   — defaults to original column
//
// Daemon: POST /api/deferrals/:id/revive
// WAL: direct DB write + emitEvent
// Returns: { ticket_id, col, notices }
```

---

## Board: `move_ticket` gains Deferred column

The existing `POST /api/tickets/:id/move` human route currently validates against `VALID_TRANSITIONS`. Since `Deferred` is now in `VALID_TRANSITIONS` for every active column, dragging a ticket to the Deferred column on the board calls this route and gets the deferral column move for free — but without `reason` or `revive_when`.

For a richer deferral from the board (with reason/trigger), the board will open a **DeferralDialog** (like the existing ForceClaimDialog) when a ticket is dropped on the Deferred column. The dialog collects reason + trigger, then calls `POST /api/tickets/:id/defer`.

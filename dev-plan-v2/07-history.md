# Phase 7 — History (Causal Chain)

## Daemon: `packages/daemon/src/routes/history.ts` (new)

The history view traverses the `caused_by` chain for a given entity.

```ts
import type { FastifyInstance } from 'fastify'
import { getDb } from '../db/index'

export async function registerHistoryRoutes(app: FastifyInstance) {

  // GET /api/projects/:id/history?ref_type=ticket&ref_id=TICKET-123
  // Returns the causal timeline for the entity: all events that
  // (a) reference it directly, or (b) are in the caused_by chain
  app.get<{
    Params: { id: string }
    Querystring: { ref_type?: string; ref_id?: string; session_id?: string; limit?: string }
  }>('/api/projects/:id/history', async (req, reply) => {
    const db = getDb()
    const { ref_type, ref_id, session_id, limit = '200' } = req.query
    const project_id = req.params.id

    let events: any[]

    if (session_id) {
      // All events in this session
      events = db.prepare(`
        SELECT * FROM events
        WHERE project_id = ? AND correlation_id = ?
        ORDER BY seq ASC
        LIMIT ?
      `).all(project_id, session_id, parseInt(limit))
    } else if (ref_type && ref_id) {
      // Direct references to this entity
      const direct = db.prepare(`
        SELECT * FROM events
        WHERE project_id = ? AND ref_type = ? AND ref_id = ?
        ORDER BY seq ASC
      `).all(project_id, ref_type, ref_id) as any[]

      // Walk caused_by chains upstream (max 5 hops to avoid runaway)
      const seen = new Set<string>(direct.map((e) => e.id))
      const frontier = [...direct]
      let hops = 0

      while (frontier.length > 0 && hops < 5) {
        const causedByIds = frontier
          .map((e) => e.caused_by)
          .filter((id): id is string => !!id && !seen.has(id))
        if (causedByIds.length === 0) break

        const upstream = db.prepare(
          `SELECT * FROM events WHERE id IN (${causedByIds.map(() => '?').join(',')})`
        ).all(...causedByIds) as any[]

        upstream.forEach((e) => seen.add(e.id))
        frontier.splice(0, frontier.length, ...upstream)
        direct.push(...upstream)
        hops++
      }

      // Also walk caused_by chains downstream (what did this entity cause?)
      const downstreamRoots = direct.map((e) => e.id)
      const downstream = downstreamRoots.length
        ? (db.prepare(
            `SELECT * FROM events
             WHERE caused_by IN (${downstreamRoots.map(() => '?').join(',')})
             AND project_id = ?`
          ).all(...downstreamRoots, project_id) as any[])
        : []

      const allEvents = [...direct, ...downstream]
      allEvents.sort((a, b) => a.seq - b.seq)
      const unique = [...new Map(allEvents.map((e) => [e.id, e])).values()]

      events = unique.slice(0, parseInt(limit))
    } else {
      // Full project event stream
      events = db.prepare(`
        SELECT * FROM events WHERE project_id = ? ORDER BY seq ASC LIMIT ?
      `).all(project_id, parseInt(limit))
    }

    // Parse payloads for readability
    const parsed = events.map((e) => ({
      ...e,
      payload: safeJsonParse(e.payload),
    }))

    return reply.send({ events: parsed, count: parsed.length })
  })
}

function safeJsonParse(s: string): unknown {
  try { return JSON.parse(s) } catch { return {} }
}
```

---

## MCP Tool: `get-history`

`packages/mcp-server/src/tools/get-history.ts`

```ts
// Input:
//   ref_type: 'ticket' | 'epic' | 'prd' | 'plan' | 'session' | 'decision' | 'deferral'
//   ref_id: string
//   limit?: number   — default 100
//
// Daemon: GET /api/projects/:id/history?ref_type=...&ref_id=...
// WAL: same query directly against SQLite
//
// Returns:
//   {
//     events: Array<{
//       id: string
//       seq: number
//       type: string
//       payload: object
//       actor: string
//       ref_type?: string
//       ref_id?: string
//       caused_by?: string
//       correlation_id?: string
//       created_at: string
//     }>
//     count: number
//     notices: NoticesPayload
//   }
//
// The agent can use this to answer "what caused this ticket to be created?"
// by calling get_history(ref_type='ticket', ref_id=<id>) and reading caused_by chains.
```

---

## "How did we get here" narrative

The causal chain for `get_history(ticket, TASK-7)` will return events ordered by `seq` including:
- The `TicketCreated` event (ref_id = TASK-7)
- Any upstream `PlanVersioned` event that has `caused_by` pointing at a `DecisionRecorded`
- The `SessionStarted` event for the session (`correlation_id`) that created it

The agent renders this as a sentence like:
> Session S4 (started 2026-06-01) created TASK-7 in response to Plan v3, which was triggered by Decision D-12 (chose SQLite over Postgres).

No special formatting logic needed in the daemon — the raw event list plus `caused_by` links is enough for the agent to narrate it.

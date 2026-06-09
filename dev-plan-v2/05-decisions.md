# Phase 5 — Decision Log

## Daemon: `packages/daemon/src/routes/decisions.ts` (new)

```ts
import type { FastifyInstance } from 'fastify'
import { nanoid } from 'nanoid'
import { getDb } from '../db/index'
import { emitEvent, sessionIdFromRequest } from '../db/events'
import { EventType } from '@kanbos/shared'

export async function registerDecisionRoutes(app: FastifyInstance) {

  app.get<{ Params: { id: string } }>(
    '/api/projects/:id/decisions',
    async (req, reply) => {
      const rows = getDb().prepare(`
        SELECT * FROM decisions
        WHERE project_id = ? ORDER BY decided_at DESC
      `).all(req.params.id)
      return reply.send({
        decisions: rows.map((d: any) => ({
          ...d,
          alternatives: JSON.parse(d.alternatives),
          affects: JSON.parse(d.affects),
        }))
      })
    }
  )

  app.post<{
    Params: { id: string }
    Body: {
      title: string
      context?: string
      alternatives?: string[]
      chosen: string
      rationale: string
      affects?: Array<{ ref_type: string; ref_id: string }>
      decided_by: string
      supersedes?: string   // id of a decision this replaces
    }
  }>('/api/projects/:id/decisions', async (req, reply) => {
    const db = getDb()
    const project_id = req.params.id
    const {
      title, context = '', alternatives = [], chosen, rationale,
      affects = [], decided_by, supersedes,
    } = req.body
    const decision_id = nanoid()

    // If superseding, mark old decision superseded
    if (supersedes) {
      const oldDecision = db.prepare(`SELECT id FROM decisions WHERE id = ?`).get(supersedes)
      if (!oldDecision) return reply.code(404).send({ error: 'superseded decision not found' })

      emitEvent({
        project_id,
        type: EventType.DECISION_SUPERSEDED,
        payload: { old_decision_id: supersedes, new_decision_id: decision_id },
        actor: decided_by,
        ref_type: 'decision',
        ref_id: supersedes,
        correlation_id: sessionIdFromRequest(req),
      })
    }

    emitEvent({
      project_id,
      type: EventType.DECISION_RECORDED,
      payload: {
        decision_id, title, context, alternatives, chosen,
        rationale, affects, decided_by,
      },
      actor: decided_by,
      ref_type: 'decision',
      ref_id: decision_id,
      correlation_id: sessionIdFromRequest(req),
    })

    return reply.code(201).send({ decision_id })
  })

  // Enrich a decision skeleton (patch rationale/context on an existing record)
  app.post<{
    Params: { id: string }
    Body: { context?: string; rationale?: string; alternatives?: string[]; chosen?: string }
  }>('/api/decisions/:id/enrich', async (req, reply) => {
    const db = getDb()
    const decision = db.prepare(`SELECT * FROM decisions WHERE id = ?`).get(req.params.id) as any
    if (!decision) return reply.code(404).send({ error: 'not found' })

    const updates: string[] = []
    const params: unknown[] = []
    if (req.body.context !== undefined)      { updates.push('context = ?');      params.push(req.body.context) }
    if (req.body.rationale !== undefined)    { updates.push('rationale = ?');    params.push(req.body.rationale) }
    if (req.body.alternatives !== undefined) { updates.push('alternatives = ?'); params.push(JSON.stringify(req.body.alternatives)) }
    if (req.body.chosen !== undefined)       { updates.push('chosen = ?');       params.push(req.body.chosen) }

    if (updates.length === 0) return reply.code(400).send({ error: 'no fields to update' })

    params.push(req.params.id)
    db.prepare(`UPDATE decisions SET ${updates.join(', ')} WHERE id = ?`).run(...params)

    return reply.send({ decision_id: req.params.id })
  })
}
```

---

## Decision skeleton detection (in `routes/agent.ts` → log-work handler)

The existing `log_work` route (stored in `routes/agent.ts`) accepts a `note` field. After saving, check for trigger keywords:

```ts
const SKELETON_TRIGGERS = [
  /\bchose\b/i, /\bdecided\b/i, /\binstead of\b/i,
  /\balternative\b/i, /\btradeoff\b/i, /\btrade-off\b/i,
]

function detectDecisionHint(note: string): string | null {
  for (const re of SKELETON_TRIGGERS) {
    const m = note.match(re)
    if (m) {
      // Return a 120-char excerpt centred on the match
      const idx = note.indexOf(m[0])
      return note.slice(Math.max(0, idx - 40), idx + 80).trim()
    }
  }
  return null
}
```

If a hint is found, emit `DecisionSkeletonDetected`:

```ts
const hint = detectDecisionHint(note)
if (hint) {
  const skeletonEventId = emitEvent({
    project_id,
    type: EventType.DECISION_SKELETON,
    payload: { hint, source_ticket_id: ticketId },
    actor: 'system',
    correlation_id: sessionIdFromRequest(req),
  })
}
```

Skeletons are surfaced in `notices.decision_skeletons` (see Phase 8).

---

## MCP Tool: `record-decision`

`packages/mcp-server/src/tools/record-decision.ts`

```ts
// Input:
//   title: string
//   context: string
//   alternatives: string[]        — at least 2
//   chosen: string                — which alternative was chosen
//   rationale: string             — why
//   affects: Array<{ ref_type: 'ticket'|'epic'|'prd'|'plan', ref_id: string }>
//   supersedes?: string           — decision id if this overturns a prior decision
//
// Daemon: POST /api/projects/:id/decisions
// WAL: direct insert
// Returns: { decision_id, notices }
```

---

## WAL fallback

```ts
recordDecision(
  project_id: string,
  args: {
    title: string
    context: string
    alternatives: string[]
    chosen: string
    rationale: string
    affects: Array<{ ref_type: string; ref_id: string }>
    decided_by: string
    supersedes?: string
  }
): { decision_id: string } {
  if (args.supersedes) {
    // UPDATE decisions SET status = 'superseded', superseded_by = <new_id>
  }
  const id = nanoid()
  // INSERT into decisions
  // emitEvent(...)
  return { decision_id: id }
}
```

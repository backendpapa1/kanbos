# Phase 4 — Versioned PRD & Plan

## Diff utility: `packages/daemon/src/db/diff.ts` (new)

A minimal line-based unified diff — no external dependency.

```ts
export function unifiedDiff(oldText: string, newText: string): string {
  const oldLines = oldText.split('\n')
  const newLines = newText.split('\n')
  const result: string[] = ['--- previous', '+++ current']

  // Myers LCS-based diff, implemented inline ~60 lines
  // Output format: @@ -start,count +start,count @@\n -old\n +new\n  ctx
  // If bodies are identical, returns ''
  const hunks = computeHunks(oldLines, newLines)
  for (const hunk of hunks) result.push(...hunk)
  return result.join('\n')
}

function computeHunks(oldLines: string[], newLines: string[]): string[][] {
  // Standard Myers SES algorithm — produces edit script
  // Collects changed regions ± 3 context lines into hunks
  // Implementation: ~70 lines of plain TypeScript
}
```

This stays under 150 lines total. The diff is stored as a string and rendered on the board as a `<pre>` block.

---

## Daemon: `packages/daemon/src/routes/docs.ts` (new)

```ts
import type { FastifyInstance } from 'fastify'
import { nanoid } from 'nanoid'
import { getDb } from '../db/index'
import { emitEvent, sessionIdFromRequest } from '../db/events'
import { unifiedDiff } from '../db/diff'
import { EventType } from '@kanbos/shared'

export async function registerDocRoutes(app: FastifyInstance) {

  /* ── PRD ─────────────────────────────────────────── */

  app.get<{ Params: { id: string } }>(
    '/api/projects/:id/prd/versions',
    async (req, reply) => {
      const rows = getDb().prepare(`
        SELECT id, version, diff, trigger_event_id, authored_by, created_at
        FROM prd_versions WHERE project_id = ? ORDER BY version DESC
      `).all(req.params.id)
      return reply.send({ versions: rows })
    }
  )

  app.get<{ Params: { id: string } }>(
    '/api/prd/versions/:id',
    async (req, reply) => {
      const row = getDb().prepare(`SELECT * FROM prd_versions WHERE id = ?`).get(req.params.id)
      if (!row) return reply.code(404).send({ error: 'not found' })
      return reply.send({ version: row })
    }
  )

  app.post<{
    Params: { id: string }
    Body: { body: string; trigger_event_id?: string; authored_by: string }
  }>('/api/projects/:id/prd/versions', async (req, reply) => {
    const db = getDb()
    const { body, trigger_event_id, authored_by } = req.body
    const project_id = req.params.id

    const latest = db.prepare(
      `SELECT version, body FROM prd_versions WHERE project_id = ? ORDER BY version DESC LIMIT 1`
    ).get(project_id) as any

    const newVersion = (latest?.version ?? 0) + 1
    const diff = latest ? unifiedDiff(latest.body, body) : ''
    const id = nanoid()

    const eventId = emitEvent({
      project_id,
      type: EventType.PRD_VERSIONED,
      payload: {
        prd_version_id: id, version: newVersion, body, diff,
        trigger_event_id: trigger_event_id ?? null, authored_by,
      },
      actor: authored_by,
      ref_type: 'prd',
      ref_id: id,
      caused_by: trigger_event_id,
      correlation_id: sessionIdFromRequest(req),
    })

    return reply.code(201).send({ id, version: newVersion, diff })
  })

  // Restore = create a new version with the old body
  app.post<{ Params: { id: string } }>(
    '/api/prd/versions/:id/restore',
    async (req, reply) => {
      const db = getDb()
      const old = db.prepare(`SELECT * FROM prd_versions WHERE id = ?`).get(req.params.id) as any
      if (!old) return reply.code(404).send({ error: 'not found' })

      const latest = db.prepare(
        `SELECT version, body FROM prd_versions WHERE project_id = ? ORDER BY version DESC LIMIT 1`
      ).get(old.project_id) as any

      const newVersion = (latest?.version ?? 0) + 1
      const diff = unifiedDiff(latest?.body ?? '', old.body)
      const id = nanoid()

      emitEvent({
        project_id: old.project_id,
        type: EventType.PRD_VERSIONED,
        payload: {
          prd_version_id: id, version: newVersion, body: old.body,
          diff, trigger_event_id: null, authored_by: 'system',
        },
        actor: 'system',
        ref_type: 'prd',
        ref_id: id,
        correlation_id: sessionIdFromRequest(req),
      })

      return reply.code(201).send({ id, version: newVersion })
    }
  )

  /* ── Plan (identical shape, swap prd → plan) ──────── */

  app.get<{ Params: { id: string } }>(
    '/api/projects/:id/plan/versions',
    async (req, reply) => {
      const rows = getDb().prepare(`
        SELECT id, version, diff, linked_refs, trigger_event_id, authored_by, created_at
        FROM plan_versions WHERE project_id = ? ORDER BY version DESC
      `).all(req.params.id)
      return reply.send({ versions: rows })
    }
  )

  app.post<{
    Params: { id: string }
    Body: {
      body: string
      linked_refs?: Array<{ ref_type: string; ref_id: string; change: string }>
      trigger_event_id?: string
      authored_by: string
    }
  }>('/api/projects/:id/plan/versions', async (req, reply) => {
    const db = getDb()
    const { body, linked_refs = [], trigger_event_id, authored_by } = req.body
    const project_id = req.params.id

    const latest = db.prepare(
      `SELECT version, body FROM plan_versions WHERE project_id = ? ORDER BY version DESC LIMIT 1`
    ).get(project_id) as any

    const newVersion = (latest?.version ?? 0) + 1
    const diff = latest ? unifiedDiff(latest.body, body) : ''
    const id = nanoid()

    emitEvent({
      project_id,
      type: EventType.PLAN_VERSIONED,
      payload: {
        plan_version_id: id, version: newVersion, body, diff,
        linked_refs, trigger_event_id: trigger_event_id ?? null, authored_by,
      },
      actor: authored_by,
      ref_type: 'plan',
      ref_id: id,
      caused_by: trigger_event_id,
      correlation_id: sessionIdFromRequest(req),
    })

    return reply.code(201).send({ id, version: newVersion, diff })
  })

  app.post<{ Params: { id: string } }>(
    '/api/plan/versions/:id/restore',
    async (req, reply) => {
      // Same pattern as PRD restore
    }
  )
}
```

---

## MCP Tool: `version-prd`

`packages/mcp-server/src/tools/version-prd.ts`

```ts
// Input: { body: string, trigger_event_id?: string }
// Daemon: POST /api/projects/:id/prd/versions
// WAL: direct insert into prd_versions + emit event
// Returns: { prd_version_id, version_number, diff, notices }
```

## MCP Tool: `version-plan`

`packages/mcp-server/src/tools/version-plan.ts`

```ts
// Input: {
//   body: string,
//   linked_refs?: Array<{ ref_type: 'ticket'|'epic', ref_id: string, change: 'added'|'removed'|'reordered' }>,
//   trigger_event_id?: string
// }
// Daemon: POST /api/projects/:id/plan/versions
// WAL: same
// Returns: { plan_version_id, version_number, diff, notices }
```

---

## WAL fallback

Add to `mcp-server/src/client/wal.ts`:

```ts
versionPrd(project_id: string, body: string, trigger_event_id: string | null, authored_by: string) {
  const latest = this.db.prepare(
    'SELECT version, body FROM prd_versions WHERE project_id = ? ORDER BY version DESC LIMIT 1'
  ).get(project_id) as any
  const newVersion = (latest?.version ?? 0) + 1
  const diff = latest ? unifiedDiff(latest.body, body) : ''
  const id = nanoid()
  // INSERT into prd_versions
  // emitEvent(...)
  return { id, version: newVersion, diff }
}

// Same pattern for versionPlan()
```

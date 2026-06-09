# Phase 3 — Sessions

## Daemon: `packages/daemon/src/routes/sessions.ts` (new)

```ts
import type { FastifyInstance } from 'fastify'
import { nanoid } from 'nanoid'
import { getDb } from '../db/index'
import { emitEvent } from '../db/events'
import { getBoardSnapshot } from '../db/helpers'
import { EventType } from '@kanbos/shared'

export async function registerSessionRoutes(app: FastifyInstance) {

  // POST /api/sessions/start
  app.post<{ Body: { project_id: string; actor: string } }>(
    '/api/sessions/start',
    async (req, reply) => {
      const { project_id, actor } = req.body
      const db = getDb()
      const session_id = nanoid()

      // Build resume brief from previous session
      const prevSession = db.prepare(`
        SELECT * FROM sessions
        WHERE project_id = ? AND ended_at IS NOT NULL
        ORDER BY ended_at DESC LIMIT 1
      `).get(project_id) as any

      const claimedTickets = db.prepare(`
        SELECT id, title, col, assignee FROM tickets
        WHERE project_id = ? AND assignee = 'agent'
      `).all(project_id)

      const dueDeferrals = db.prepare(`
        SELECT d.*, t.title AS ticket_title
        FROM deferrals d JOIN tickets t ON t.id = d.ticket_id
        WHERE d.project_id = ? AND d.status = 'due'
      `).all(project_id)

      const latestPrd = db.prepare(`
        SELECT version, created_at FROM prd_versions
        WHERE project_id = ? ORDER BY version DESC LIMIT 1
      `).get(project_id) as any

      const latestPlan = db.prepare(`
        SELECT version, created_at FROM plan_versions
        WHERE project_id = ? ORDER BY version DESC LIMIT 1
      `).get(project_id) as any

      // Emit SessionStarted event
      emitEvent({
        project_id,
        type: EventType.SESSION_STARTED,
        payload: { session_id, actor },
        actor,
        ref_type: 'session',
        ref_id: session_id,
        correlation_id: session_id,
      })

      return reply.send({
        session_id,
        resume_brief: {
          prev_session: prevSession
            ? {
                next_steps: prevSession.next_steps,
                open_threads: JSON.parse(prevSession.open_threads ?? '[]'),
                ended_at: prevSession.ended_at,
              }
            : null,
          claimed_tickets: claimedTickets,
          due_deferrals: dueDeferrals.map((d: any) => ({
            ...d,
            affects: JSON.parse(d.affects ?? '[]'),
          })),
          latest_prd_version: latestPrd ?? null,
          latest_plan_version: latestPlan ?? null,
        },
      })
    }
  )

  // POST /api/sessions/:id/end
  app.post<{
    Params: { id: string }
    Body: { why: string; next_steps: string; open_threads?: string[] }
  }>('/api/sessions/:id/end', async (req, reply) => {
    const { id } = req.params
    const { why, next_steps, open_threads = [] } = req.body
    const db = getDb()

    const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id) as any
    if (!session) return reply.code(404).send({ error: 'session not found' })

    // Auto-assemble summary from events in this session
    const sessionEvents = db.prepare(`
      SELECT type, payload, ref_type, ref_id, created_at
      FROM events WHERE correlation_id = ?
      ORDER BY seq ASC
    `).all(id) as any[]

    const auto_summary = assembleSessionSummary(sessionEvents)

    emitEvent({
      project_id: session.project_id,
      type: EventType.SESSION_ENDED,
      payload: { session_id: id, auto_summary, why, next_steps, open_threads },
      actor: session.actor,
      ref_type: 'session',
      ref_id: id,
      correlation_id: id,
    })

    return reply.send({ session_id: id, auto_summary, why, next_steps })
  })

  // GET /api/projects/:id/sessions
  app.get<{ Params: { id: string } }>(
    '/api/projects/:id/sessions',
    async (req, reply) => {
      const db = getDb()
      const sessions = db.prepare(`
        SELECT * FROM sessions WHERE project_id = ? ORDER BY started_at DESC LIMIT 50
      `).all(req.params.id)
      return reply.send({ sessions })
    }
  )

  // GET /api/sessions/:id
  app.get<{ Params: { id: string } }>(
    '/api/sessions/:id',
    async (req, reply) => {
      const db = getDb()
      const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(req.params.id)
      if (!session) return reply.code(404).send({ error: 'not found' })
      return reply.send({ session })
    }
  )
}

function assembleSessionSummary(events: any[]): Record<string, unknown> {
  const ticketsMoved: string[] = []
  const ticketsCreated: string[] = []
  const bugsRaised: string[] = []
  const decisionsRecorded: string[] = []
  const qaSubmitted: string[] = []
  const subtasksDone: string[] = []

  for (const e of events) {
    const p = JSON.parse(e.payload ?? '{}')
    switch (e.type) {
      case 'TicketMoved':    ticketsMoved.push(p.ticket_id);      break
      case 'TicketCreated':  ticketsCreated.push(p.ticket_id);    break
      case 'BugRaised':      bugsRaised.push(p.ticket_id);        break
      case 'DecisionRecorded': decisionsRecorded.push(p.title);   break
      case 'QASubmitted':    qaSubmitted.push(p.ticket_id);       break
      case 'SubtaskCompleted': subtasksDone.push(p.subtask_id);   break
    }
  }

  return { ticketsMoved, ticketsCreated, bugsRaised, decisionsRecorded, qaSubmitted, subtasksDone }
}
```

---

## MCP Server: session startup

### `packages/mcp-server/src/startup/session.ts` (new)

```ts
import type { DaemonClient } from '../client/daemon'

let _sessionId: string | null = null

export function getSessionId(): string | null {
  return _sessionId
}

export async function ensureSession(
  daemon: DaemonClient | null,
  project_id: string,
  actor: string
): Promise<string | null> {
  if (_sessionId) return _sessionId
  if (!daemon) return null   // WAL mode — no session tracking

  try {
    const result = await daemon.post<{ session_id: string; resume_brief: unknown }>(
      '/api/sessions/start',
      { project_id, actor }
    )
    _sessionId = result.session_id
    return _sessionId
  } catch {
    return null   // non-fatal; sessions are optional
  }
}
```

### `packages/mcp-server/src/client/daemon.ts` changes

Add `X-Kanbos-Session` header to every request:

```ts
import { getSessionId } from '../startup/session'

// Inside DaemonClient.post() and .get(), add to headers:
headers: {
  'Content-Type': 'application/json',
  ...(getSessionId() ? { 'X-Kanbos-Session': getSessionId()! } : {}),
}
```

### `packages/mcp-server/src/index.ts` changes

After `resolveProject()`, call `ensureSession()`:

```ts
const sessionId = await ensureSession(ctx.daemon, ctx.project.project_id, 'agent')
// store on ctx — needed by start-session tool return value
```

---

## MCP Tool: `start-session`

`packages/mcp-server/src/tools/start-session.ts`

```ts
// Input: { project_id? }  (uses resolved project if omitted)
// Flow: daemon alive → POST /api/sessions/start → return resume_brief
// Flow: daemon down  → WAL fallback builds a minimal resume brief from DB
// Returns: { session_id, resume_brief, notices }
```

Since `ensureSession()` already fires at MCP startup, `start_session` tool is mostly a retrieval — it returns the resume brief computed at startup. The tool is useful when the agent explicitly wants to re-fetch or for a new session mid-run.

## MCP Tool: `end-session`

`packages/mcp-server/src/tools/end-session.ts`

```ts
// Input: { why: string, next_steps: string, open_threads?: string[] }
// Flow: POST /api/sessions/:sessionId/end
// Returns: { auto_summary, notices }
```

## WAL fallback for sessions

In `mcp-server/src/client/wal.ts`, add:

```ts
startSession(project_id: string, actor: string): { session_id: string; resume_brief: object } {
  // Create session row directly in SQLite
  // Query previous session, claimed tickets, due deferrals, latest versions
  // Return resume brief
}

endSession(session_id: string, why: string, next_steps: string, open_threads: string[]): void {
  // Build auto_summary from events table
  // Update sessions row
}
```

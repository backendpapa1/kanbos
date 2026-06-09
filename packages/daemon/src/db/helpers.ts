import { nanoid } from 'nanoid'
import type Database from 'better-sqlite3'
import type { TicketCard, BoardSnapshot, ActivityEntry, Ticket } from '@kanbos/shared'
import { WORK_COLUMNS } from '@kanbos/shared'

export function logActivity(
  db: Database.Database,
  opts: {
    projectId: string
    ticketId?: string
    actor: 'agent' | 'human' | 'system'
    type: string
    detail: object
  }
): void {
  db.prepare(
    `INSERT INTO activity_log (id, project_id, ticket_id, actor, type, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    nanoid(),
    opts.projectId,
    opts.ticketId ?? null,
    opts.actor,
    opts.type,
    JSON.stringify(opts.detail),
    new Date().toISOString()
  )
}

export function toTicketCard(ticket: Ticket, db: Database.Database): TicketCard {
  const epic = ticket.epic_id
    ? (db.prepare('SELECT id, title FROM epics WHERE id=?').get(ticket.epic_id) as {
        id: string
        title: string
      } | null)
    : null

  const subtasks = db
    .prepare('SELECT status FROM subtasks WHERE ticket_id=?')
    .all(ticket.id) as Array<{ status: string }>

  const pendingRr = db
    .prepare(
      `SELECT id, requester, reason FROM release_requests
       WHERE ticket_id=? AND status='pending' LIMIT 1`
    )
    .get(ticket.id) as { id: string; requester: 'agent' | 'human'; reason: string } | null

  const qa = db
    .prepare('SELECT verdict FROM qa_tickets WHERE ticket_id=?')
    .get(ticket.id) as { verdict: 'pass' | 'fail' | null } | null

  return {
    id: ticket.id,
    title: ticket.title,
    type: ticket.type,
    status: ticket.status,
    column: ticket.col,
    assignee: ticket.assignee,
    claimed_at: ticket.claimed_at,
    epic: epic ?? null,
    subtasks: {
      total: subtasks.length,
      done: subtasks.filter((s) => s.status === 'done').length,
    },
    pending_release_request: pendingRr ?? null,
    has_qa: qa !== null,
    qa_verdict: qa?.verdict ?? null,
    parent_id: ticket.parent_id,
    created_at: ticket.created_at,
  }
}

export function getBoardSnapshot(db: Database.Database, projectId: string): BoardSnapshot {
  const project = db.prepare('SELECT * FROM projects WHERE id=?').get(projectId) as
    | { id: string; name: string; repo_path: string; created_at: string }
    | undefined
  if (!project) throw new Error(`Project ${projectId} not found`)

  const tickets = db
    .prepare(`SELECT * FROM tickets WHERE project_id=? AND type != 'bug' AND type != 'qa' ORDER BY created_at`)
    .all(projectId) as Ticket[]

  const bugs = db
    .prepare(`SELECT * FROM tickets WHERE project_id=? AND type='bug' ORDER BY created_at`)
    .all(projectId) as Ticket[]

  const columns: Record<string, TicketCard[]> = {}
  for (const col of WORK_COLUMNS) {
    columns[col] = []
  }

  for (const t of tickets) {
    const card = toTicketCard(t, db)
    const col = card.column
    if (col in columns) {
      columns[col]!.push(card)
    }
  }

  const activity = db
    .prepare(
      `SELECT * FROM activity_log WHERE project_id=? ORDER BY created_at DESC LIMIT 50`
    )
    .all(projectId)
    .map((r: unknown) => {
      const row = r as Record<string, unknown>
      return {
        ...row,
        detail:
          typeof row['detail'] === 'string'
            ? (JSON.parse(row['detail']) as Record<string, unknown>)
            : {},
      } as ActivityEntry
    })

  return {
    project,
    columns,
    bugs: bugs.map((b) => toTicketCard(b, db)),
    activity,
  }
}

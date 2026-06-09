import Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import { mkdirSync } from 'fs'
import {
  ActivityType, KanbosError,
  VALID_TRANSITIONS, COLUMN_TO_STATUS,
} from '@kanbos/shared'
import type { Ticket, Subtask, QaTicket, ReleaseRequest } from '@kanbos/shared'
import { CONFIG_DIR, DB_PATH } from '../paths'

function getDb(): Database.Database {
  mkdirSync(CONFIG_DIR, { recursive: true })
  const db = new Database(DB_PATH)
  db.pragma('journal_mode=WAL')
  db.pragma('busy_timeout=5000')
  db.pragma('foreign_keys=ON')
  db.pragma('synchronous=NORMAL')
  return db
}

function logActivity(db: Database.Database, opts: {
  projectId: string; ticketId?: string
  actor: 'agent' | 'human' | 'system'; type: string; detail: object
}): void {
  db.prepare(
    `INSERT INTO activity_log (id, project_id, ticket_id, actor, type, detail, created_at) VALUES (?,?,?,?,?,?,?)`
  ).run(nanoid(), opts.projectId, opts.ticketId ?? null, opts.actor, opts.type, JSON.stringify(opts.detail), new Date().toISOString())
}

export class WALFallback {
  private db: Database.Database

  constructor() {
    this.db = getDb()
  }

  // Creates or finds a project
  upsertProject(name: string, repoPath: string, existingId?: string): { id: string; name: string; repo_path: string; created_at: string } {
    const existing = this.db.prepare('SELECT * FROM projects WHERE repo_path=?').get(repoPath)
    if (existing) return existing as { id: string; name: string; repo_path: string; created_at: string }
    const id = existingId ?? nanoid()
    const now = new Date().toISOString()
    this.db.prepare('INSERT OR IGNORE INTO projects (id, name, repo_path, created_at) VALUES (?,?,?,?)').run(id, name, repoPath, now)
    return this.db.prepare('SELECT * FROM projects WHERE id=?').get(id) as { id: string; name: string; repo_path: string; created_at: string }
  }

  findProjectByPath(repoPath: string): { id: string; name: string } | null {
    return this.db.prepare('SELECT id, name FROM projects WHERE repo_path=?').get(repoPath) as { id: string; name: string } | null
  }

  findProjectById(id: string): { id: string; name: string } | null {
    return this.db.prepare('SELECT id, name FROM projects WHERE id=?').get(id) as { id: string; name: string } | null
  }

  createEpic(projectId: string, title: string, description: string, criteria: string): string {
    const id = nanoid()
    const now = new Date().toISOString()
    this.db.prepare(
      `INSERT INTO epics (id, project_id, title, description, acceptance_criteria, created_at) VALUES (?,?,?,?,?,?)`
    ).run(id, projectId, title, description, criteria, now)
    logActivity(this.db, { projectId, actor: 'agent', type: 'epic.created', detail: { title } })
    return id
  }

  createTicket(projectId: string, epicId: string | null, title: string, criteria: string): string {
    const id = nanoid()
    const now = new Date().toISOString()
    this.db.prepare(
      `INSERT INTO tickets (id, project_id, epic_id, title, criteria, type, status, col, assignee, claimed_at, heartbeat_at, parent_id, source, created_at, updated_at)
       VALUES (?,?,?,?,?,'ticket','backlog','Backlog',NULL,NULL,NULL,NULL,NULL,?,?)`
    ).run(id, projectId, epicId, title, criteria, now, now)

    // Create blank QA ticket
    const qaId = nanoid()
    this.db.prepare(
      `INSERT INTO qa_tickets (id, ticket_id, criteria_snapshot, verdict, per_criterion, status, created_at) VALUES (?,?,'',NULL,NULL,'open',?)`
    ).run(qaId, id, now)

    logActivity(this.db, { projectId, ticketId: id, actor: 'agent', type: ActivityType.TICKET_CREATED, detail: { title } })
    return id
  }

  createSubtask(ticketId: string, title: string, criterion: string): string {
    const ticket = this.db.prepare('SELECT project_id FROM tickets WHERE id=?').get(ticketId) as { project_id: string } | null
    if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
    const id = nanoid()
    const now = new Date().toISOString()
    this.db.prepare(
      `INSERT INTO subtasks (id, ticket_id, title, criterion, status, created_at) VALUES (?,?,?,?,'open',?)`
    ).run(id, ticketId, title, criterion, now)
    return id
  }

  startTicket(ticketId: string, projectId: string): { ticket: Ticket; subtasks: Subtask[] } {
    const result = this.db.transaction(() => {
      const ticket = this.db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket | null
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
      if (ticket.assignee !== null) throw new KanbosError('ALREADY_CLAIMED', `Claimed by ${ticket.assignee}`)
      const now = new Date().toISOString()
      this.db.prepare(
        `UPDATE tickets SET assignee='agent', claimed_at=?, heartbeat_at=?, status='in_progress', col='In Progress', updated_at=? WHERE id=?`
      ).run(now, now, now, ticketId)
      logActivity(this.db, { projectId, ticketId, actor: 'agent', type: ActivityType.TICKET_CLAIMED, detail: { by: 'agent' } })
      const updated = this.db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket
      const subtasks = this.db.prepare('SELECT * FROM subtasks WHERE ticket_id=? ORDER BY created_at').all(ticketId) as Subtask[]
      return { ticket: updated, subtasks }
    })()
    return result
  }

  logWork(ticketId: string, note: string, projectId: string): void {
    const now = new Date().toISOString()
    const commentId = nanoid()
    this.db.prepare(
      `INSERT INTO comments (id, project_id, ticket_id, author, body, created_at) VALUES (?,?,?,'agent',?,?)`
    ).run(commentId, projectId, ticketId, note, now)
    this.db.prepare(`UPDATE tickets SET heartbeat_at=? WHERE id=? AND assignee IS NOT NULL`).run(now, ticketId)
    logActivity(this.db, { projectId, ticketId, actor: 'agent', type: ActivityType.WORK_LOGGED, detail: { preview: note.slice(0, 80) } })
  }

  completeSubtask(subtaskId: string): { remaining: Subtask[]; allDone: boolean } {
    const subtask = this.db.prepare('SELECT * FROM subtasks WHERE id=?').get(subtaskId) as Subtask | null
    if (!subtask) throw new KanbosError('NOT_FOUND', 'Subtask not found')
    const now = new Date().toISOString()
    this.db.prepare(`UPDATE subtasks SET status='done', done_at=? WHERE id=?`).run(now, subtaskId)
    const ticket = this.db.prepare('SELECT project_id FROM tickets WHERE id=?').get(subtask.ticket_id) as { project_id: string }
    logActivity(this.db, { projectId: ticket.project_id, ticketId: subtask.ticket_id, actor: 'agent', type: ActivityType.SUBTASK_DONE, detail: { subtask_id: subtaskId } })
    const remaining = this.db.prepare(`SELECT * FROM subtasks WHERE ticket_id=? AND status='open'`).all(subtask.ticket_id) as Subtask[]
    return { remaining, allDone: remaining.length === 0 }
  }

  moveTicket(ticketId: string, column: string, projectId: string): Ticket {
    const allowed = (VALID_TRANSITIONS[column] !== undefined) // just validate destination exists
    const ticket = this.db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket | null
    if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
    if (ticket.assignee !== 'agent') throw new KanbosError('NOT_CLAIM_HOLDER', 'Agent does not hold this ticket')
    const validFrom = VALID_TRANSITIONS[ticket.col] ?? []
    if (!validFrom.includes(column)) throw new KanbosError('INVALID_TRANSITION', `Cannot move from "${ticket.col}" to "${column}"`)
    const now = new Date().toISOString()
    const status = (COLUMN_TO_STATUS[column] ?? 'in_progress')
    this.db.prepare(`UPDATE tickets SET col=?, status=?, updated_at=? WHERE id=?`).run(column, status, now, ticketId)
    logActivity(this.db, { projectId, ticketId, actor: 'agent', type: ActivityType.TICKET_MOVED, detail: { from: ticket.col, to: column } })
    return this.db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket
  }

  raiseBug(projectId: string, parentTicketId: string, description: string): string {
    const id = nanoid()
    const now = new Date().toISOString()
    this.db.prepare(
      `INSERT INTO tickets (id, project_id, epic_id, title, criteria, type, status, col, assignee, claimed_at, heartbeat_at, parent_id, source, created_at, updated_at)
       VALUES (?,?,NULL,?,'',' bug','in_progress','Bug',NULL,NULL,NULL,?,'agent',?,?)`
    ).run(id, projectId, description.slice(0, 120), parentTicketId, now, now)
    logActivity(this.db, { projectId, ticketId: id, actor: 'agent', type: ActivityType.BUG_RAISED, detail: { parent_ticket_id: parentTicketId } })
    return id
  }

  openQa(ticketId: string, projectId: string): { qa_ticket_id: string; criteria_snapshot: string } {
    const ticket = this.db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket | null
    if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
    const qa = this.db.prepare('SELECT * FROM qa_tickets WHERE ticket_id=?').get(ticketId) as QaTicket | null
    const now = new Date().toISOString()
    if (qa) {
      this.db.prepare(`UPDATE qa_tickets SET criteria_snapshot=? WHERE id=?`).run(ticket.criteria, qa.id)
      // Move ticket to QA column and release agent claim
      this.db.prepare(`UPDATE tickets SET col='QA', status='qa', assignee=NULL, claimed_at=NULL, heartbeat_at=NULL, updated_at=? WHERE id=?`).run(now, ticketId)
      logActivity(this.db, { projectId, ticketId, actor: 'agent', type: ActivityType.QA_OPENED, detail: {} })
      return { qa_ticket_id: qa.id, criteria_snapshot: ticket.criteria }
    }
    const qaId = nanoid()
    this.db.prepare(
      `INSERT INTO qa_tickets (id, ticket_id, criteria_snapshot, verdict, per_criterion, status, created_at) VALUES (?,?,?,NULL,NULL,'open',?)`
    ).run(qaId, ticketId, ticket.criteria, now)
    this.db.prepare(`UPDATE tickets SET col='QA', status='qa', assignee=NULL, claimed_at=NULL, heartbeat_at=NULL, updated_at=? WHERE id=?`).run(now, ticketId)
    logActivity(this.db, { projectId, ticketId, actor: 'agent', type: ActivityType.QA_OPENED, detail: {} })
    return { qa_ticket_id: qaId, criteria_snapshot: ticket.criteria }
  }

  submitQaResult(qaTicketId: string, results: Array<{ criterion: string; pass: boolean; note: string }>): { verdict: 'pass' | 'fail'; ticket_id: string } {
    const qa = this.db.prepare('SELECT * FROM qa_tickets WHERE id=?').get(qaTicketId) as QaTicket | null
    if (!qa) throw new KanbosError('NOT_FOUND', 'QA ticket not found')
    const verdict: 'pass' | 'fail' = results.every((r) => r.pass) ? 'pass' : 'fail'
    const now = new Date().toISOString()
    this.db.prepare(`UPDATE qa_tickets SET verdict=?, per_criterion=?, status='submitted', submitted_at=? WHERE id=?`).run(
      verdict, JSON.stringify(results), now, qaTicketId
    )
    const ticket = this.db.prepare('SELECT * FROM tickets WHERE id=?').get(qa.ticket_id) as Ticket
    const newCol = verdict === 'pass' ? 'Done' : 'In Progress'
    const newStatus = verdict === 'pass' ? 'done' : 'in_progress'
    this.db.prepare(`UPDATE tickets SET col=?, status=?, updated_at=? WHERE id=?`).run(newCol, newStatus, now, qa.ticket_id)
    logActivity(this.db, { projectId: ticket.project_id, ticketId: qa.ticket_id, actor: 'agent', type: ActivityType.QA_SUBMITTED, detail: { verdict } })
    return { verdict, ticket_id: qa.ticket_id }
  }

  requestRelease(ticketId: string, reason: string, projectId: string): { request_id: string | null; status: 'created' | 'already_pending' } {
    const existing = this.db.prepare(`SELECT id FROM release_requests WHERE ticket_id=? AND status='pending' LIMIT 1`).get(ticketId)
    if (existing) return { request_id: null, status: 'already_pending' }
    const id = nanoid()
    const now = new Date().toISOString()
    this.db.prepare(
      `INSERT INTO release_requests (id, ticket_id, requester, reason, status, created_at) VALUES (?,?,'agent',?,'pending',?)`
    ).run(id, ticketId, reason, now)
    logActivity(this.db, { projectId, ticketId, actor: 'agent', type: ActivityType.RELEASE_REQUESTED, detail: { reason } })
    return { request_id: id, status: 'created' }
  }

  respondRelease(requestId: string, decision: 'grant' | 'decline'): { ticket_id: string; project_id: string } {
    const rr = this.db.prepare('SELECT * FROM release_requests WHERE id=?').get(requestId) as ReleaseRequest | null
    if (!rr) throw new KanbosError('NOT_FOUND', 'Release request not found')
    const now = new Date().toISOString()
    const status = decision === 'grant' ? 'granted' : 'declined'
    this.db.prepare(`UPDATE release_requests SET status=?, resolved_at=? WHERE id=?`).run(status, now, requestId)
    const ticket = this.db.prepare('SELECT project_id FROM tickets WHERE id=?').get(rr.ticket_id) as { project_id: string }
    if (decision === 'grant') {
      this.db.prepare(`UPDATE tickets SET assignee=NULL, claimed_at=NULL, heartbeat_at=NULL, updated_at=? WHERE id=?`).run(now, rr.ticket_id)
      logActivity(this.db, { projectId: ticket.project_id, ticketId: rr.ticket_id, actor: 'agent', type: ActivityType.RELEASE_GRANTED, detail: { request_id: requestId } })
    }
    return { ticket_id: rr.ticket_id, project_id: ticket.project_id }
  }

  getBoard(projectId: string): unknown {
    const tickets = this.db.prepare(`SELECT id, title, type, status, col, assignee, claimed_at, created_at FROM tickets WHERE project_id=? ORDER BY created_at`).all(projectId)
    const activity = this.db.prepare(`SELECT * FROM activity_log WHERE project_id=? ORDER BY created_at DESC LIMIT 20`).all(projectId).map((r: unknown) => {
      const row = r as Record<string, unknown>
      return { ...row, detail: typeof row['detail'] === 'string' ? JSON.parse(row['detail']) : {} }
    })
    return { project_id: projectId, tickets, activity }
  }

  buildNotices(projectId: string): import('@kanbos/shared').Notices {
    const agentTickets = (this.db.prepare(`SELECT id FROM tickets WHERE project_id=? AND assignee='agent'`).all(projectId) as Array<{ id: string }>).map((r) => r.id)
    if (agentTickets.length === 0) return { release_requests: [], ticket_changes: [] }
    const phs = agentTickets.map(() => '?').join(',')
    const release_requests = this.db.prepare(
      `SELECT rr.id, rr.ticket_id, t.title AS ticket_title, rr.reason, rr.created_at
       FROM release_requests rr JOIN tickets t ON t.id=rr.ticket_id
       WHERE rr.ticket_id IN (${phs}) AND rr.requester='human' AND rr.status='pending'`
    ).all(...agentTickets) as Array<{ id: string; ticket_id: string; ticket_title: string; reason: string; created_at: string }>

    const ticket_changes = this.db.prepare(
      `SELECT al.ticket_id, t.title AS ticket_title, al.type AS change_type, al.detail, al.created_at AS at
       FROM activity_log al JOIN tickets t ON t.id=al.ticket_id
       WHERE al.ticket_id IN (${phs}) AND al.actor='human'
       ORDER BY al.created_at DESC LIMIT 10`
    ).all(...agentTickets).map((r: unknown) => {
      const row = r as Record<string, unknown>
      return { ...row, detail: typeof row['detail'] === 'string' ? JSON.parse(row['detail']) : {} }
    })

    return {
      release_requests: release_requests.map((r) => ({ ...r, requester: 'human' as const })),
      ticket_changes: ticket_changes as import('@kanbos/shared').Notices['ticket_changes'],
    }
  }
}

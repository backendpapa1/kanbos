import type { FastifyInstance } from 'fastify'
import type Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { KanbosError, ActivityType, COLUMNS } from '@kanbos/shared'
import type { Ticket, Subtask, QaTicket } from '@kanbos/shared'
import { assertIsClaimHolder, claimTicket, touchHeartbeat } from '../rules/claims'
import { assertValidTransition, columnToStatus } from '../rules/transitions'
import { toTicketCard, logActivity } from '../db/helpers'
import { broadcast } from '../ws'

export function registerAgentRoutes(app: FastifyInstance, db: Database.Database): void {
  // Create epic
  app.post('/api/epics', async (req, reply) => {
    const body = z.object({
      project_id: z.string(),
      title: z.string().min(1),
      description: z.string().default(''),
      acceptance_criteria: z.string().default(''),
    }).parse(req.body)

    const now = new Date().toISOString()
    const id = nanoid()
    db.prepare(
      `INSERT INTO epics (id, project_id, title, description, acceptance_criteria, created_at) VALUES (?,?,?,?,?,?)`
    ).run(id, body.project_id, body.title, body.description, body.acceptance_criteria, now)
    logActivity(db, { projectId: body.project_id, actor: 'agent', type: 'epic.created', detail: { title: body.title } })
    broadcast({ type: 'TICKET_UPDATED', ticketId: id, projectId: body.project_id })
    return reply.status(201).send({ id, title: body.title })
  })

  // Create ticket
  app.post('/api/tickets', async (req, reply) => {
    const body = z.object({
      project_id: z.string(),
      epic_id: z.string().nullable().default(null),
      title: z.string().min(1),
      criteria: z.string().min(1),
    }).parse(req.body)

    const now = new Date().toISOString()
    const id = nanoid()
    db.prepare(
      `INSERT INTO tickets (id, project_id, epic_id, title, criteria, type, status, col, assignee, claimed_at, heartbeat_at, parent_id, source, created_at, updated_at)
       VALUES (?,?,?,?,?,'ticket','backlog','Backlog',NULL,NULL,NULL,NULL,NULL,?,?)`
    ).run(id, body.project_id, body.epic_id, body.title, body.criteria, now, now)

    // Auto-create QA ticket slot
    const qaId = nanoid()
    db.prepare(
      `INSERT INTO qa_tickets (id, ticket_id, criteria_snapshot, verdict, per_criterion, status, created_at) VALUES (?,?,'',NULL,NULL,'open',?)`
    ).run(qaId, id, now)

    logActivity(db, { projectId: body.project_id, ticketId: id, actor: 'agent', type: ActivityType.TICKET_CREATED, detail: { title: body.title } })
    broadcast({ type: 'TICKET_CREATED', ticketId: id, projectId: body.project_id })
    return reply.status(201).send({ ticket_id: id, title: body.title })
  })

  // Create subtask
  app.post('/api/tickets/:id/subtasks', async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = z.object({ title: z.string().min(1), criterion: z.string().min(1) }).parse(req.body)

    const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
    if (!ticket) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Ticket not found' } })

    const now = new Date().toISOString()
    const subtaskId = nanoid()
    db.prepare(
      `INSERT INTO subtasks (id, ticket_id, title, criterion, status, created_at) VALUES (?,?,?,?,'open',?)`
    ).run(subtaskId, id, body.title, body.criterion, now)

    broadcast({ type: 'TICKET_UPDATED', ticketId: id, projectId: ticket.project_id })
    return reply.status(201).send({ subtask_id: subtaskId })
  })

  // Start ticket (agent claim)
  app.post('/api/tickets/:id/start', async (req, reply) => {
    const { id } = req.params as { id: string }

    const result = db.transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
      if (ticket.assignee !== null) throw new KanbosError('ALREADY_CLAIMED', `Claimed by ${ticket.assignee}`)

      const now = new Date().toISOString()
      db.prepare(
        `UPDATE tickets SET assignee='agent', claimed_at=?, heartbeat_at=?, status='in_progress', col='In Progress', updated_at=? WHERE id=?`
      ).run(now, now, now, id)

      logActivity(db, { projectId: ticket.project_id, ticketId: id, actor: 'agent', type: ActivityType.TICKET_CLAIMED, detail: { by: 'agent' } })

      const updated = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket
      const subtasks = db.prepare('SELECT * FROM subtasks WHERE ticket_id=? ORDER BY created_at').all(id) as Subtask[]
      const epic = ticket.epic_id ? db.prepare('SELECT id, title, acceptance_criteria FROM epics WHERE id=?').get(ticket.epic_id) : null
      return { ticket: updated, subtasks, epic }
    })()

    broadcast({ type: 'CLAIM_CHANGED', ticketId: id, projectId: result.ticket.project_id, assignee: 'agent' })
    return reply.send({ ticket: result.ticket, subtasks: result.subtasks, epic: result.epic })
  })

  // Agent move (checks agent is claim holder)
  app.post('/api/tickets/:id/move-agent', async (req, reply) => {
    const { id } = req.params as { id: string }
    const { column } = z.object({ column: z.enum(COLUMNS) }).parse(req.body)

    const result = db.transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
      assertIsClaimHolder(ticket, 'agent')
      assertValidTransition(ticket.col, column)
      const now = new Date().toISOString()
      db.prepare('UPDATE tickets SET col=?, status=?, updated_at=? WHERE id=?').run(column, columnToStatus(column), now, id)
      logActivity(db, { projectId: ticket.project_id, ticketId: id, actor: 'agent', type: ActivityType.TICKET_MOVED, detail: { from: ticket.col, to: column } })
      return db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket
    })()

    broadcast({ type: 'TICKET_MOVED', ticketId: id, projectId: result.project_id, from: result.col, to: column })
    return reply.send(result)
  })

  // Complete subtask
  app.post('/api/subtasks/:id/complete', async (req, reply) => {
    const { id } = req.params as { id: string }

    const result = db.transaction(() => {
      const subtask = db.prepare('SELECT * FROM subtasks WHERE id=?').get(id) as Subtask | undefined
      if (!subtask) throw new KanbosError('NOT_FOUND', 'Subtask not found')
      const now = new Date().toISOString()
      db.prepare(`UPDATE subtasks SET status='done', done_at=? WHERE id=?`).run(now, id)
      const ticket = db.prepare('SELECT project_id FROM tickets WHERE id=?').get(subtask.ticket_id) as { project_id: string }
      logActivity(db, { projectId: ticket.project_id, ticketId: subtask.ticket_id, actor: 'agent', type: ActivityType.SUBTASK_DONE, detail: { subtask_id: id } })
      const remaining = db.prepare(`SELECT * FROM subtasks WHERE ticket_id=? AND status='open'`).all(subtask.ticket_id) as Subtask[]
      return { subtask, remaining, ticket }
    })()

    broadcast({ type: 'SUBTASK_DONE', subtaskId: id, ticketId: result.subtask.ticket_id, projectId: result.ticket.project_id })
    return reply.send({ subtask_id: id, done: true, remaining_open: result.remaining, all_done: result.remaining.length === 0 })
  })

  // Open QA
  app.post('/api/tickets/:id/open-qa', async (req, reply) => {
    const { id } = req.params as { id: string }

    const result = db.transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')

      const now = new Date().toISOString()
      let qa = db.prepare('SELECT * FROM qa_tickets WHERE ticket_id=?').get(id) as QaTicket | null

      if (qa) {
        db.prepare(`UPDATE qa_tickets SET criteria_snapshot=? WHERE id=?`).run(ticket.criteria, qa.id)
      } else {
        const qaId = nanoid()
        db.prepare(
          `INSERT INTO qa_tickets (id, ticket_id, criteria_snapshot, verdict, per_criterion, status, created_at) VALUES (?,?,?,NULL,NULL,'open',?)`
        ).run(qaId, id, ticket.criteria, now)
        qa = db.prepare('SELECT * FROM qa_tickets WHERE ticket_id=?').get(id) as QaTicket
      }

      db.prepare(
        `UPDATE tickets SET col='QA', status='qa', assignee=NULL, claimed_at=NULL, heartbeat_at=NULL, updated_at=? WHERE id=?`
      ).run(now, id)
      logActivity(db, { projectId: ticket.project_id, ticketId: id, actor: 'agent', type: ActivityType.QA_OPENED, detail: {} })

      return { qa_ticket_id: qa.id, criteria_snapshot: ticket.criteria, project_id: ticket.project_id }
    })()

    broadcast({ type: 'TICKET_MOVED', ticketId: id, projectId: result.project_id, from: 'In Review', to: 'QA' })
    return reply.send({ qa_ticket_id: result.qa_ticket_id, ticket_id: id, criteria_snapshot: result.criteria_snapshot })
  })

  // Submit QA result
  app.post('/api/qa-tickets/:id/submit', async (req, reply) => {
    const { id } = req.params as { id: string }
    const body = z.object({
      results: z.array(z.object({
        criterion: z.string(),
        pass: z.boolean(),
        note: z.string().default(''),
      })).min(1),
    }).parse(req.body)

    const result = db.transaction(() => {
      const qa = db.prepare('SELECT * FROM qa_tickets WHERE id=?').get(id) as QaTicket | undefined
      if (!qa) throw new KanbosError('NOT_FOUND', 'QA ticket not found')

      const verdict: 'pass' | 'fail' = body.results.every((r) => r.pass) ? 'pass' : 'fail'
      const now = new Date().toISOString()

      db.prepare(
        `UPDATE qa_tickets SET verdict=?, per_criterion=?, status='submitted', submitted_at=? WHERE id=?`
      ).run(verdict, JSON.stringify(body.results), now, id)

      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(qa.ticket_id) as Ticket
      const newCol = verdict === 'pass' ? 'Done' : 'In Progress'
      const newStatus = verdict === 'pass' ? 'done' : 'in_progress'
      db.prepare(`UPDATE tickets SET col=?, status=?, updated_at=? WHERE id=?`).run(newCol, newStatus, now, qa.ticket_id)
      logActivity(db, { projectId: ticket.project_id, ticketId: qa.ticket_id, actor: 'agent', type: ActivityType.QA_SUBMITTED, detail: { verdict } })

      return { verdict, ticket_id: qa.ticket_id, project_id: ticket.project_id, newCol }
    })()

    broadcast({ type: 'QA_SUBMITTED', ticketId: result.ticket_id, projectId: result.project_id, verdict: result.verdict })
    broadcast({ type: 'TICKET_MOVED', ticketId: result.ticket_id, projectId: result.project_id, from: 'QA', to: result.newCol })
    return reply.send({ verdict: result.verdict, ticket_id: result.ticket_id })
  })
}

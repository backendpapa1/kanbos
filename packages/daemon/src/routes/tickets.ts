import type { FastifyInstance } from 'fastify'
import type Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { KanbosError, MoveTicketBody, CommentBody, ActivityType } from '@kanbos/shared'
import type { Ticket } from '@kanbos/shared'
import { assertIsClaimHolder, claimTicket, forceClaim } from '../rules/claims'
import { assertValidTransition, columnToStatus } from '../rules/transitions'
import { toTicketCard, logActivity } from '../db/helpers'
import { broadcast } from '../ws'

export function registerTicketRoutes(app: FastifyInstance, db: Database.Database): void {
  app.get('/api/tickets/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
    if (!ticket) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Ticket not found' } })

    const subtasks = db.prepare('SELECT * FROM subtasks WHERE ticket_id=? ORDER BY created_at').all(id)
    const comments = db.prepare('SELECT * FROM comments WHERE ticket_id=? ORDER BY created_at').all(id)
    const activity = db
      .prepare('SELECT * FROM activity_log WHERE ticket_id=? ORDER BY created_at DESC LIMIT 50')
      .all(id)
      .map((r: unknown) => {
        const row = r as Record<string, unknown>
        return { ...row, detail: typeof row['detail'] === 'string' ? JSON.parse(row['detail']) : {} }
      })

    return reply.send({ ...toTicketCard(ticket, db), subtasks, comments, activity })
  })

  app.post('/api/tickets/:id/move', async (req, reply) => {
    const { id } = req.params as { id: string }
    const { column } = MoveTicketBody.parse(req.body)

    const result = db.transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
      assertIsClaimHolder(ticket, 'human')
      assertValidTransition(ticket.col, column)
      const now = new Date().toISOString()
      db.prepare('UPDATE tickets SET col=?, status=?, updated_at=? WHERE id=?').run(
        column, columnToStatus(column), now, id
      )
      logActivity(db, {
        projectId: ticket.project_id, ticketId: id,
        actor: 'human', type: ActivityType.TICKET_MOVED,
        detail: { from: ticket.col, to: column },
      })
      return db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket
    })()

    broadcast({ type: 'TICKET_MOVED', ticketId: id, projectId: result.project_id, from: result.col, to: column })
    return reply.send(toTicketCard(result, db))
  })

  app.post('/api/tickets/:id/claim', async (req, reply) => {
    const { id } = req.params as { id: string }

    const result = db.transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
      if (ticket.assignee !== null) throw new KanbosError('ALREADY_CLAIMED', `Ticket is claimed by ${ticket.assignee}`)
      const t = claimTicket(db, id, 'human')
      logActivity(db, {
        projectId: t.project_id, ticketId: id,
        actor: 'human', type: ActivityType.TICKET_CLAIMED, detail: { by: 'human' },
      })
      return t
    })()

    broadcast({ type: 'CLAIM_CHANGED', ticketId: id, projectId: result.project_id, assignee: 'human' })
    return reply.send(toTicketCard(result, db))
  })

  app.post('/api/tickets/:id/force-claim', async (req, reply) => {
    const { id } = req.params as { id: string }

    const result = db.transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')
      return forceClaim(db, id, ticket.project_id)
    })()

    broadcast({ type: 'CLAIM_CHANGED', ticketId: id, projectId: result.project_id, assignee: 'human' })
    return reply.send(toTicketCard(result, db))
  })

  app.post('/api/tickets/:id/comment', async (req, reply) => {
    const { id } = req.params as { id: string }
    const { body } = CommentBody.parse(req.body)

    const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket | undefined
    if (!ticket) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Ticket not found' } })

    const now = new Date().toISOString()
    const commentId = nanoid()
    db.prepare(
      'INSERT INTO comments (id, project_id, ticket_id, author, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(commentId, ticket.project_id, id, 'human', body, now)

    logActivity(db, {
      projectId: ticket.project_id, ticketId: id,
      actor: 'human', type: 'work.commented', detail: { preview: body.slice(0, 80) },
    })

    broadcast({ type: 'TICKET_UPDATED', ticketId: id, projectId: ticket.project_id })
    return reply.status(201).send(db.prepare('SELECT * FROM comments WHERE id=?').get(commentId))
  })
}

import type { FastifyInstance } from 'fastify'
import type Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import { CreateBugBody, ActivityType } from '@kanbos/shared'
import type { Ticket } from '@kanbos/shared'
import { toTicketCard, logActivity } from '../db/helpers'
import { broadcast } from '../ws'

export function registerCommentRoutes(app: FastifyInstance, db: Database.Database): void {
  app.post('/api/bugs', async (req, reply) => {
    const { project_id, parent_ticket_id, description, source } = CreateBugBody.parse(req.body)

    const parent = db.prepare('SELECT * FROM tickets WHERE id=?').get(parent_ticket_id) as Ticket | undefined
    if (!parent) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Parent ticket not found' } })

    const now = new Date().toISOString()
    const id = nanoid()

    db.prepare(
      `INSERT INTO tickets (id, project_id, epic_id, title, criteria, type, status, col, assignee, claimed_at,
        heartbeat_at, parent_id, source, created_at, updated_at)
       VALUES (?, ?, NULL, ?, '', 'bug', 'in_progress', 'Bug', NULL, NULL, NULL, ?, ?, ?, ?)`
    ).run(id, project_id, description.slice(0, 120), parent_ticket_id, source, now, now)

    logActivity(db, {
      projectId: project_id, ticketId: id,
      actor: source, type: ActivityType.BUG_RAISED,
      detail: { parent_ticket_id, description: description.slice(0, 200) },
    })

    const bug = db.prepare('SELECT * FROM tickets WHERE id=?').get(id) as Ticket
    broadcast({ type: 'TICKET_CREATED', ticketId: id, projectId: project_id })
    return reply.status(201).send(toTicketCard(bug, db))
  })
}

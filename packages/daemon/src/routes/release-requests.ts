import type { FastifyInstance } from 'fastify'
import type Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import { KanbosError, ReleaseRequestBody, ReleaseRespondBody, ActivityType } from '@kanbos/shared'
import type { Ticket, ReleaseRequest } from '@kanbos/shared'
import { releaseTicket } from '../rules/claims'
import { logActivity } from '../db/helpers'
import { broadcast } from '../ws'

export function registerReleaseRoutes(app: FastifyInstance, db: Database.Database): void {
  app.post('/api/release-requests', async (req, reply) => {
    const { ticket_id, reason } = ReleaseRequestBody.parse(req.body)

    const result = db.transaction(() => {
      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(ticket_id) as Ticket | undefined
      if (!ticket) throw new KanbosError('NOT_FOUND', 'Ticket not found')

      const existing = db
        .prepare(`SELECT id FROM release_requests WHERE ticket_id=? AND status='pending' LIMIT 1`)
        .get(ticket_id)
      if (existing) return { request_id: null, status: 'already_pending' as const }

      const id = nanoid()
      const now = new Date().toISOString()
      db.prepare(
        'INSERT INTO release_requests (id, ticket_id, requester, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(id, ticket_id, 'human', reason, 'pending', now)

      logActivity(db, {
        projectId: ticket.project_id, ticketId: ticket_id,
        actor: 'human', type: ActivityType.RELEASE_REQUESTED, detail: { reason },
      })

      return { request_id: id, status: 'created' as const }
    })()

    if (result.request_id) {
      const rr = db.prepare('SELECT * FROM release_requests WHERE id=?').get(result.request_id) as ReleaseRequest
      const ticket = db.prepare('SELECT project_id FROM tickets WHERE id=?').get(ticket_id) as { project_id: string }
      broadcast({
        type: 'RELEASE_REQUEST',
        requestId: result.request_id,
        ticketId: ticket_id,
        projectId: ticket.project_id,
        requester: 'human',
      })
      return reply.status(201).send({ ...rr, status: result.status })
    }

    return reply.send(result)
  })

  app.post('/api/release-requests/:id/respond', async (req, reply) => {
    const { id } = req.params as { id: string }
    const { decision } = ReleaseRespondBody.parse(req.body)

    const result = db.transaction(() => {
      const rr = db.prepare('SELECT * FROM release_requests WHERE id=?').get(id) as ReleaseRequest | undefined
      if (!rr) throw new KanbosError('NOT_FOUND', 'Release request not found')

      const now = new Date().toISOString()
      const status = decision === 'grant' ? 'granted' : 'declined'
      db.prepare('UPDATE release_requests SET status=?, resolved_at=? WHERE id=?').run(status, now, id)

      const ticket = db.prepare('SELECT * FROM tickets WHERE id=?').get(rr.ticket_id) as Ticket
      const actType = decision === 'grant' ? ActivityType.RELEASE_GRANTED : ActivityType.RELEASE_DECLINED

      if (decision === 'grant') {
        releaseTicket(db, rr.ticket_id)
        logActivity(db, {
          projectId: ticket.project_id, ticketId: rr.ticket_id,
          actor: 'human', type: actType, detail: { request_id: id },
        })
      } else {
        logActivity(db, {
          projectId: ticket.project_id, ticketId: rr.ticket_id,
          actor: 'human', type: actType, detail: { request_id: id },
        })
      }

      return { rr: db.prepare('SELECT * FROM release_requests WHERE id=?').get(id) as ReleaseRequest, ticket }
    })()

    broadcast({ type: 'RELEASE_RESOLVED', requestId: id, ticketId: result.rr.ticket_id, projectId: result.ticket.project_id })
    if (decision === 'grant') {
      broadcast({ type: 'CLAIM_CHANGED', ticketId: result.rr.ticket_id, projectId: result.ticket.project_id, assignee: null })
    }

    return reply.send(result.rr)
  })
}

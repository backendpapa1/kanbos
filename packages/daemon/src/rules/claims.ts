import type Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import { KanbosError, ActivityType } from '@kanbos/shared'
import type { Ticket } from '@kanbos/shared'

export function assertCanClaim(ticket: Ticket, by: 'agent' | 'human'): void {
  if (ticket.assignee !== null) {
    throw new KanbosError('ALREADY_CLAIMED', `Ticket is claimed by ${ticket.assignee}`)
  }
}

export function assertIsClaimHolder(ticket: Ticket, by: 'agent' | 'human'): void {
  if (ticket.assignee !== by) {
    throw new KanbosError('NOT_CLAIM_HOLDER', `Only the current claim holder can move this ticket`)
  }
}

export function claimTicket(
  db: Database.Database,
  ticketId: string,
  by: 'agent' | 'human'
): Ticket {
  const now = new Date().toISOString()
  db.prepare(
    `UPDATE tickets SET assignee=?, claimed_at=?, heartbeat_at=?, updated_at=? WHERE id=?`
  ).run(by, now, now, now, ticketId)
  return db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket
}

export function releaseTicket(db: Database.Database, ticketId: string): Ticket {
  const now = new Date().toISOString()
  db.prepare(
    `UPDATE tickets SET assignee=NULL, claimed_at=NULL, heartbeat_at=NULL, updated_at=? WHERE id=?`
  ).run(now, ticketId)
  return db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket
}

export function touchHeartbeat(db: Database.Database, ticketId: string): void {
  db.prepare(`UPDATE tickets SET heartbeat_at=? WHERE id=? AND assignee IS NOT NULL`).run(
    new Date().toISOString(),
    ticketId
  )
}

export function forceClaim(
  db: Database.Database,
  ticketId: string,
  projectId: string
): Ticket {
  const now = new Date().toISOString()

  db.prepare(
    `UPDATE tickets SET assignee='human', claimed_at=?, heartbeat_at=?, updated_at=? WHERE id=?`
  ).run(now, now, now, ticketId)

  db.prepare(
    `INSERT INTO activity_log (id, project_id, ticket_id, actor, type, detail, created_at)
     VALUES (?, ?, ?, 'human', ?, ?, ?)`
  ).run(
    nanoid(),
    projectId,
    ticketId,
    ActivityType.RELEASE_FORCED,
    JSON.stringify({ reason: 'force-claim by human' }),
    now
  )

  return db.prepare('SELECT * FROM tickets WHERE id=?').get(ticketId) as Ticket
}

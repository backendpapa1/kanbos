import { nanoid } from 'nanoid'
import type Database from 'better-sqlite3'
import { STALE_TIMEOUT_MS, HEARTBEAT_CHECK_INTERVAL_MS, ActivityType } from '@kanbos/shared'
import type { Broadcaster } from '../ws/index'

export function startStaleClaimer(db: Database.Database, broadcast: Broadcaster): NodeJS.Timeout {
  return setInterval(() => {
    const cutoff = new Date(Date.now() - STALE_TIMEOUT_MS).toISOString()
    const stale = db
      .prepare(
        `SELECT id, project_id, title FROM tickets
         WHERE assignee='agent' AND heartbeat_at IS NOT NULL AND heartbeat_at < ?`
      )
      .all(cutoff) as Array<{ id: string; project_id: string; title: string }>

    for (const ticket of stale) {
      const now = new Date().toISOString()
      db.transaction(() => {
        db.prepare(
          `UPDATE tickets SET assignee=NULL, claimed_at=NULL, heartbeat_at=NULL, updated_at=?
           WHERE id=?`
        ).run(now, ticket.id)

        db.prepare(
          `INSERT INTO activity_log (id, project_id, ticket_id, actor, type, detail, created_at)
           VALUES (?, ?, ?, 'system', ?, ?, ?)`
        ).run(
          nanoid(),
          ticket.project_id,
          ticket.id,
          ActivityType.CLAIM_EXPIRED,
          JSON.stringify({ reason: 'heartbeat timeout' }),
          now
        )
      })()

      broadcast({ type: 'CLAIM_CHANGED', ticketId: ticket.id, projectId: ticket.project_id, assignee: null })
    }
  }, HEARTBEAT_CHECK_INTERVAL_MS)
}

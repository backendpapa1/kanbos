import type { FastifyInstance } from 'fastify'
import type Database from 'better-sqlite3'
import { getBoardSnapshot } from '../db/helpers'

export function registerBoardRoutes(app: FastifyInstance, db: Database.Database): void {
  app.get('/api/board', async (_req, reply) => {
    const projects = db.prepare('SELECT id FROM projects').all() as Array<{ id: string }>
    const snapshots = projects.map((p) => getBoardSnapshot(db, p.id))
    return reply.send(snapshots)
  })

  app.get('/api/projects/:id/board', async (req, reply) => {
    const { id } = req.params as { id: string }
    const project = db.prepare('SELECT id FROM projects WHERE id=?').get(id)
    if (!project) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Project not found' } })
    return reply.send(getBoardSnapshot(db, id))
  })
}

import type { FastifyInstance } from 'fastify'
import type Database from 'better-sqlite3'
import { nanoid } from 'nanoid'
import { z } from 'zod'

const CreateProjectBody = z.object({
  name: z.string().min(1),
  repo_path: z.string().min(1),
})

export function registerProjectRoutes(app: FastifyInstance, db: Database.Database): void {
  app.get('/api/projects', async (_req, reply) => {
    const projects = db.prepare('SELECT * FROM projects ORDER BY created_at').all()
    return reply.send(projects)
  })

  app.get('/api/projects/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const project = db.prepare('SELECT * FROM projects WHERE id=?').get(id)
    if (!project) return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Project not found' } })
    const ticketCount = (db.prepare('SELECT COUNT(*) as n FROM tickets WHERE project_id=?').get(id) as { n: number }).n
    return reply.send({ ...project, ticket_count: ticketCount })
  })

  app.post('/api/projects', async (req, reply) => {
    const body = CreateProjectBody.parse(req.body)
    const existing = db.prepare('SELECT * FROM projects WHERE repo_path=?').get(body.repo_path)
    if (existing) return reply.send(existing)

    const now = new Date().toISOString()
    const id = nanoid()
    db.prepare('INSERT INTO projects (id, name, repo_path, created_at) VALUES (?, ?, ?, ?)').run(
      id, body.name, body.repo_path, now
    )
    return reply.status(201).send(db.prepare('SELECT * FROM projects WHERE id=?').get(id))
  })

  app.get('/api/health', async (_req, reply) => {
    return reply.send({ ok: true })
  })
}

import Fastify from 'fastify'
import fastifyWebsocket from '@fastify/websocket'
import fastifyStatic from '@fastify/static'
import fastifyCors from '@fastify/cors'
import { join } from 'path'
import type Database from 'better-sqlite3'
import { KanbosError, ERROR_STATUS } from '@kanbos/shared'
import { registerWsClient } from './ws'
import { registerProjectRoutes } from './routes/projects'
import { registerTicketRoutes } from './routes/tickets'
import { registerReleaseRoutes } from './routes/release-requests'
import { registerCommentRoutes } from './routes/comments'
import { registerBoardRoutes } from './routes/board'
import { registerAgentRoutes } from './routes/agent'
import { readPortFile } from './config'

export async function buildServer(db: Database.Database) {
  const app = Fastify({ logger: false })

  await app.register(fastifyCors, { origin: true })
  await app.register(fastifyWebsocket)

  const publicDir = join(__dirname, 'public')
  try {
    await app.register(fastifyStatic, { root: publicDir, prefix: '/' })
  } catch {
    // public dir may not exist in dev
  }

  registerProjectRoutes(app, db)
  registerTicketRoutes(app, db)
  registerReleaseRoutes(app, db)
  registerCommentRoutes(app, db)
  registerBoardRoutes(app, db)
  registerAgentRoutes(app, db)

  app.get('/ws', { websocket: true }, (socket) => {
    registerWsClient(socket)
  })

  // Inject port into served index.html
  app.get('/', async (_req, reply) => {
    const port = readPortFile()
    try {
      const { readFileSync } = await import('fs')
      const html = readFileSync(join(__dirname, 'public', 'index.html'), 'utf8')
        .replace('__KANBOS_PORT__', String(port))
      return reply.type('text/html').send(html)
    } catch {
      return reply.type('text/html').send(`
        <html><body>
          <p>Board UI not built. Run: <code>pnpm --filter @kanbos/board-ui build</code></p>
          <p>Daemon is running on port ${port}. <a href="/api/health">Health check</a></p>
        </body></html>
      `)
    }
  })

  app.setErrorHandler((err: Error & { code?: string; validation?: unknown }, _req, reply) => {
    if (err instanceof KanbosError) {
      const status = ERROR_STATUS[err.code] ?? 400
      return reply.status(status).send({ error: { code: err.code, message: err.message } })
    }
    if (err.name === 'ZodError') {
      return reply.status(400).send({ error: { code: 'VALIDATION_ERROR', message: err.message } })
    }
    console.error(err)
    return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } })
  })

  return app
}

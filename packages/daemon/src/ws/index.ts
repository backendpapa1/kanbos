import type { FastifyInstance } from 'fastify'
import type { WebSocket } from '@fastify/websocket'
import type { WsEvent } from '@kanbos/shared'

export type Broadcaster = (event: WsEvent) => void

const clients = new Set<WebSocket>()

export function registerWsClient(socket: WebSocket): void {
  clients.add(socket)
  socket.on('close', () => clients.delete(socket))
}

export function broadcast(event: WsEvent): void {
  const msg = JSON.stringify(event)
  for (const c of clients) {
    if (c.readyState === 1 /* OPEN */) {
      c.send(msg)
    }
  }
}

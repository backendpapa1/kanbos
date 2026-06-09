import type { BoardSnapshot, TicketCard, ReleaseRequest } from '../types'

declare global {
  interface Window { __KANBOS_PORT__: number }
}

function getBase(): string {
  const port = window.__KANBOS_PORT__ ?? 7847
  return `http://localhost:${port}`
}

async function post<T>(path: string, body: object): Promise<T> {
  const res = await fetch(`${getBase()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const e = await res.json().catch(() => ({})) as { error?: { message?: string } }
    throw new Error(e.error?.message ?? `Request failed: ${res.status}`)
  }
  return res.json() as Promise<T>
}

export const api = {
  getBoard: (): Promise<BoardSnapshot[]> =>
    fetch(`${getBase()}/api/board`).then((r) => r.json()),

  getProjectBoard: (projectId: string): Promise<BoardSnapshot> =>
    fetch(`${getBase()}/api/projects/${projectId}/board`).then((r) => r.json()),

  getTicket: (ticketId: string): Promise<TicketCard> =>
    fetch(`${getBase()}/api/tickets/${ticketId}`).then((r) => r.json()),

  moveTicket: (ticketId: string, column: string): Promise<TicketCard> =>
    post(`/api/tickets/${ticketId}/move`, { column }),

  claimTicket: (ticketId: string): Promise<TicketCard> =>
    post(`/api/tickets/${ticketId}/claim`, {}),

  forceClaimTicket: (ticketId: string): Promise<TicketCard> =>
    post(`/api/tickets/${ticketId}/force-claim`, {}),

  addComment: (ticketId: string, body: string): Promise<unknown> =>
    post(`/api/tickets/${ticketId}/comment`, { body }),

  requestRelease: (ticketId: string, reason: string): Promise<ReleaseRequest> =>
    post(`/api/release-requests`, { ticket_id: ticketId, reason }),

  respondRelease: (requestId: string, decision: 'grant' | 'decline'): Promise<ReleaseRequest> =>
    post(`/api/release-requests/${requestId}/respond`, { decision }),

  raiseBug: (projectId: string, parentTicketId: string, description: string): Promise<TicketCard> =>
    post(`/api/bugs`, { project_id: projectId, parent_ticket_id: parentTicketId, description, source: 'human' }),
}

export interface Project {
  id: string
  name: string
  repo_path: string
  created_at: string
}

export interface TicketCard {
  id: string
  title: string
  type: 'ticket' | 'bug' | 'qa'
  status: string
  column: string
  assignee: 'agent' | 'human' | null
  claimed_at: string | null
  epic: { id: string; title: string } | null
  subtasks: { total: number; done: number }
  pending_release_request: { id: string; requester: 'agent' | 'human'; reason: string } | null
  has_qa: boolean
  qa_verdict: 'pass' | 'fail' | null
  parent_id: string | null
  created_at: string
}

export interface BoardSnapshot {
  project: Project
  columns: Record<string, TicketCard[]>
  bugs: TicketCard[]
  activity: ActivityEntry[]
}

export interface ActivityEntry {
  id: string
  project_id: string
  ticket_id: string | null
  actor: 'agent' | 'human' | 'system'
  type: string
  detail: Record<string, unknown>
  created_at: string
}

export interface ReleaseRequest {
  id: string
  ticket_id: string
  requester: 'agent' | 'human'
  reason: string
  status: 'pending' | 'granted' | 'declined'
  created_at: string
}

export type WsEvent =
  | { type: 'TICKET_CREATED'; ticketId: string; projectId: string }
  | { type: 'TICKET_UPDATED'; ticketId: string; projectId: string }
  | { type: 'TICKET_MOVED'; ticketId: string; projectId: string; from: string; to: string }
  | { type: 'CLAIM_CHANGED'; ticketId: string; projectId: string; assignee: 'agent' | 'human' | null }
  | { type: 'RELEASE_REQUEST'; requestId: string; ticketId: string; projectId: string; requester: 'agent' | 'human' }
  | { type: 'RELEASE_RESOLVED'; requestId: string; ticketId: string; projectId: string }
  | { type: 'QA_SUBMITTED'; ticketId: string; projectId: string; verdict: 'pass' | 'fail' }
  | { type: 'ACTIVITY'; projectId: string; entry: ActivityEntry }
  | { type: 'SUBTASK_DONE'; subtaskId: string; ticketId: string; projectId: string }

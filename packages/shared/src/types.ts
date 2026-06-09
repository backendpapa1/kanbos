import { z } from 'zod'
import {
  ProjectSchema,
  EpicSchema,
  TicketSchema,
  SubtaskSchema,
  QaTicketSchema,
  ReleaseRequestSchema,
  CommentSchema,
  ActivityEntrySchema,
  NoticesSchema,
} from './schemas'

export type Project = z.infer<typeof ProjectSchema>
export type Epic = z.infer<typeof EpicSchema>
export type Ticket = z.infer<typeof TicketSchema>
export type Subtask = z.infer<typeof SubtaskSchema>
export type QaTicket = z.infer<typeof QaTicketSchema>
export type ReleaseRequest = z.infer<typeof ReleaseRequestSchema>
export type Comment = z.infer<typeof CommentSchema>
export type ActivityEntry = z.infer<typeof ActivityEntrySchema>
export type Notices = z.infer<typeof NoticesSchema>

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
  pending_release_request: {
    id: string
    requester: 'agent' | 'human'
    reason: string
  } | null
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

export const DEFAULT_PORT = 7847

export const COLUMNS = [
  'Backlog',
  'To Do',
  'In Progress',
  'In Review',
  'QA',
  'Done',
  'Bug',
] as const

export type Column = (typeof COLUMNS)[number]

export const WORK_COLUMNS = COLUMNS.filter((c) => c !== 'Bug') as Exclude<Column, 'Bug'>[]

export const TICKET_TYPES = ['ticket', 'bug', 'qa'] as const
export type TicketType = (typeof TICKET_TYPES)[number]

export const TICKET_STATUSES = [
  'backlog',
  'todo',
  'in_progress',
  'in_review',
  'qa',
  'done',
] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const ASSIGNEES = ['agent', 'human'] as const
export type Assignee = (typeof ASSIGNEES)[number]

export const REQUESTERS = ['agent', 'human'] as const
export type Requester = (typeof REQUESTERS)[number]

export const RELEASE_STATUSES = ['pending', 'granted', 'declined'] as const
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number]

export const ACTORS = ['agent', 'human', 'system'] as const
export type Actor = (typeof ACTORS)[number]

export const STALE_TIMEOUT_MS = 5 * 60 * 1000
export const HEARTBEAT_CHECK_INTERVAL_MS = 60 * 1000

export const VALID_TRANSITIONS: Record<string, string[]> = {
  Backlog: ['To Do'],
  'To Do': ['In Progress', 'Backlog'],
  'In Progress': ['In Review', 'To Do'],
  'In Review': ['QA', 'In Progress'],
  QA: ['Done', 'In Progress'],
  Done: [],
  Bug: ['Done'],
}

export const COLUMN_TO_STATUS: Record<string, TicketStatus> = {
  Backlog: 'backlog',
  'To Do': 'todo',
  'In Progress': 'in_progress',
  'In Review': 'in_review',
  QA: 'qa',
  Done: 'done',
  Bug: 'in_progress',
}

export const ActivityType = {
  TICKET_CREATED: 'ticket.created',
  TICKET_MOVED: 'ticket.moved',
  TICKET_CLAIMED: 'ticket.claimed',
  TICKET_RELEASED: 'ticket.released',
  TICKET_COMPLETED: 'ticket.completed',
  SUBTASK_DONE: 'subtask.done',
  BUG_RAISED: 'bug.raised',
  QA_OPENED: 'qa.opened',
  QA_SUBMITTED: 'qa.submitted',
  RELEASE_REQUESTED: 'release.requested',
  RELEASE_GRANTED: 'release.granted',
  RELEASE_DECLINED: 'release.declined',
  RELEASE_FORCED: 'release.forced',
  WORK_LOGGED: 'work.logged',
  CLAIM_EXPIRED: 'claim.expired',
} as const

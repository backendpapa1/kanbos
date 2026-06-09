import { z } from 'zod'
import { COLUMNS, TICKET_TYPES, TICKET_STATUSES, ASSIGNEES, RELEASE_STATUSES, ACTORS } from './constants'

export const ProjectSchema = z.object({
  id: z.string(),
  name: z.string(),
  repo_path: z.string(),
  created_at: z.string(),
})

export const EpicSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  title: z.string(),
  description: z.string(),
  acceptance_criteria: z.string(),
  status: z.enum(['open', 'done']),
  created_at: z.string(),
})

export const TicketSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  epic_id: z.string().nullable(),
  title: z.string(),
  criteria: z.string(),
  type: z.enum(TICKET_TYPES),
  status: z.enum(TICKET_STATUSES),
  col: z.enum(COLUMNS),
  assignee: z.enum(ASSIGNEES).nullable(),
  claimed_at: z.string().nullable(),
  heartbeat_at: z.string().nullable(),
  parent_id: z.string().nullable(),
  source: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

export const SubtaskSchema = z.object({
  id: z.string(),
  ticket_id: z.string(),
  title: z.string(),
  criterion: z.string(),
  status: z.enum(['open', 'done']),
  created_at: z.string(),
  done_at: z.string().nullable(),
})

export const QaTicketSchema = z.object({
  id: z.string(),
  ticket_id: z.string(),
  criteria_snapshot: z.string(),
  verdict: z.enum(['pass', 'fail']).nullable(),
  per_criterion: z.string().nullable(),
  status: z.enum(['open', 'submitted']),
  created_at: z.string(),
  submitted_at: z.string().nullable(),
})

export const ReleaseRequestSchema = z.object({
  id: z.string(),
  ticket_id: z.string(),
  requester: z.enum(['agent', 'human']),
  reason: z.string(),
  status: z.enum(RELEASE_STATUSES),
  created_at: z.string(),
  resolved_at: z.string().nullable(),
})

export const CommentSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  ticket_id: z.string().nullable(),
  author: z.enum(['agent', 'human']),
  body: z.string(),
  created_at: z.string(),
})

export const ActivityEntrySchema = z.object({
  id: z.string(),
  project_id: z.string(),
  ticket_id: z.string().nullable(),
  actor: z.enum(ACTORS),
  type: z.string(),
  detail: z.record(z.unknown()),
  created_at: z.string(),
})

export const NoticesSchema = z.object({
  release_requests: z.array(
    z.object({
      id: z.string(),
      ticket_id: z.string(),
      ticket_title: z.string(),
      requester: z.literal('human'),
      reason: z.string(),
      created_at: z.string(),
    })
  ),
  ticket_changes: z.array(
    z.object({
      ticket_id: z.string(),
      ticket_title: z.string(),
      change_type: z.string(),
      detail: z.record(z.unknown()),
      at: z.string(),
    })
  ),
})

// HTTP request body schemas
export const MoveTicketBody = z.object({ column: z.enum(COLUMNS) })
export const CommentBody = z.object({ body: z.string().min(1) })
export const ReleaseRequestBody = z.object({
  ticket_id: z.string(),
  reason: z.string().min(1),
})
export const ReleaseRespondBody = z.object({ decision: z.enum(['grant', 'decline']) })
export const CreateBugBody = z.object({
  project_id: z.string(),
  parent_ticket_id: z.string(),
  description: z.string().min(1),
  source: z.enum(['agent', 'human']),
})

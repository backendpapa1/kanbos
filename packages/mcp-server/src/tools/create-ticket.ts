import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerCreateTicket(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'create_ticket',
    'Create a ticket (unit of work) under an epic. Acceptance criteria are required — a ticket without verifiable criteria cannot be QA\'d.',
    {
      epic_id: z.string().optional().describe('Parent epic ID'),
      title: z.string().min(1).describe('Ticket title'),
      criteria: z.string().min(1).describe('Acceptance criteria — what "done" means for this ticket'),
    },
    async (input) => {
      let ticket_id: string
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ ticket_id: string }>('/api/tickets', {
          project_id: ctx.project.project_id,
          epic_id: input.epic_id ?? null,
          title: input.title,
          criteria: input.criteria,
        })
        ticket_id = result.ticket_id
      } else {
        ticket_id = ctx.wal.createTicket(ctx.project.project_id, input.epic_id ?? null, input.title, input.criteria)
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ ticket_id, title: input.title, notices }, null, 2),
        }],
      }
    }
  )
}

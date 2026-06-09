import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerCreateSubtask(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'create_subtask',
    'Add a subtask to a ticket. Each subtask must have a one-line "done when…" criterion — if it cannot be independently verified, record it as a comment instead.',
    {
      ticket_id: z.string().describe('Parent ticket ID'),
      title: z.string().min(1).describe('Subtask title'),
      criterion: z.string().min(1).describe('"Done when…" — a single verifiable completion condition'),
    },
    async (input) => {
      let subtask_id: string
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ subtask_id: string }>(`/api/tickets/${input.ticket_id}/subtasks`, {
          title: input.title,
          criterion: input.criterion,
        })
        subtask_id = result.subtask_id
      } else {
        subtask_id = ctx.wal.createSubtask(input.ticket_id, input.title, input.criterion)
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ subtask_id, ticket_id: input.ticket_id, notices }, null, 2),
        }],
      }
    }
  )
}

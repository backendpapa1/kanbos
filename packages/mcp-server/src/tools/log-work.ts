import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerLogWork(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'log_work',
    'Log a progress note on a ticket. Keeps the claim heartbeat alive. Check the notices field for any release requests or changes to your tickets.',
    {
      ticket_id: z.string().describe('Ticket being worked on'),
      note: z.string().min(1).describe('Progress note'),
    },
    async (input) => {
      if (ctx.daemon) {
        await ctx.daemon.post(`/api/tickets/${input.ticket_id}/comment`, { body: input.note })
      } else {
        ctx.wal.logWork(input.ticket_id, input.note, ctx.project.project_id)
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ logged: true, ticket_id: input.ticket_id, notices }, null, 2),
        }],
      }
    }
  )
}

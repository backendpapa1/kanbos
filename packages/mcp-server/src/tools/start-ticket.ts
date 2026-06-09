import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerStartTicket(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'start_ticket',
    'Claim a ticket and start working on it. Returns the acceptance criteria you need to complete the work — this is the primary reason to call this tool.',
    {
      ticket_id: z.string().describe('Ticket to claim and start'),
    },
    async (input) => {
      let result: { ticket: unknown; subtasks: unknown[] }
      if (ctx.daemon) {
        result = await ctx.daemon.post<{ ticket: unknown; subtasks: unknown[] }>(`/api/tickets/${input.ticket_id}/start`, {})
      } else {
        const r = ctx.wal.startTicket(input.ticket_id, ctx.project.project_id)
        result = { ticket: r.ticket, subtasks: r.subtasks }
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      const t = result.ticket as Record<string, unknown>
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            ticket_id: t['id'],
            title: t['title'],
            criteria: t['criteria'],
            subtasks: result.subtasks,
            claimed_at: t['claimed_at'],
            notices,
          }, null, 2),
        }],
      }
    }
  )
}

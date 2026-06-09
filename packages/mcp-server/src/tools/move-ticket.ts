import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'
import { COLUMNS } from '@kanbos/shared'

export function registerMoveTicket(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'move_ticket',
    'Move a ticket to a different column. You must hold the claim (have called start_ticket). Valid flow: Backlog→To Do→In Progress→In Review→QA→Done.',
    {
      ticket_id: z.string().describe('Ticket to move'),
      column: z.enum(COLUMNS).describe('Destination column'),
    },
    async (input) => {
      let ticket: Record<string, unknown>
      if (ctx.daemon) {
        ticket = await ctx.daemon.post<Record<string, unknown>>(`/api/tickets/${input.ticket_id}/move-agent`, {
          column: input.column,
        })
      } else {
        ticket = ctx.wal.moveTicket(input.ticket_id, input.column, ctx.project.project_id) as Record<string, unknown>
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ ticket_id: ticket['id'], column: ticket['col'], status: ticket['status'], notices }, null, 2),
        }],
      }
    }
  )
}

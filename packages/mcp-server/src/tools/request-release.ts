import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerRequestRelease(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'request_release',
    'Politely request that the human release a ticket they currently hold. Requires a reason. If a request is already pending, this is a no-op (no duplicate requests). Do not busy-wait — work on something else while waiting.',
    {
      ticket_id: z.string().describe('Ticket held by the human'),
      reason: z.string().min(1).describe('Why you need this ticket'),
    },
    async (input) => {
      let request_id: string | null
      let status: 'created' | 'already_pending'
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ request_id: string | null; status: 'created' | 'already_pending' }>(
          '/api/release-requests', {
            ticket_id: input.ticket_id,
            reason: input.reason,
          }
        )
        request_id = result.request_id
        status = result.status
      } else {
        const r = ctx.wal.requestRelease(input.ticket_id, input.reason, ctx.project.project_id)
        request_id = r.request_id
        status = r.status
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ request_id, status, notices }, null, 2),
        }],
      }
    }
  )
}

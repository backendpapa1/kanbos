import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerRespondRelease(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'respond_release',
    'Respond to a human\'s request to release your claimed ticket. Call this after finishing your current safe step (commit or checkpoint) — never abandon mid-edit. On grant, your claim is released.',
    {
      request_id: z.string().describe('Release request ID from the notices payload'),
      decision: z.enum(['grant', 'decline']).describe('Grant releases your claim; decline keeps it'),
    },
    async (input) => {
      if (ctx.daemon) {
        await ctx.daemon.post(`/api/release-requests/${input.request_id}/respond`, {
          decision: input.decision,
        })
      } else {
        ctx.wal.respondRelease(input.request_id, input.decision)
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            request_id: input.request_id,
            decision: input.decision,
            claim_released: input.decision === 'grant',
            notices,
          }, null, 2),
        }],
      }
    }
  )
}

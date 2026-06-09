import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerRaiseBug(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'raise_bug',
    'Raise a bug found during work. It becomes a linked child of the parent ticket and immediately appears in the Bug column on the board. Do this even for trivial bugs — they should never be lost.',
    {
      parent_ticket_id: z.string().describe('Ticket where this bug was found'),
      description: z.string().min(1).describe('Bug description'),
    },
    async (input) => {
      let bug_id: string
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ id: string }>('/api/bugs', {
          project_id: ctx.project.project_id,
          parent_ticket_id: input.parent_ticket_id,
          description: input.description,
          source: 'agent',
        })
        bug_id = result.id
      } else {
        bug_id = ctx.wal.raiseBug(ctx.project.project_id, input.parent_ticket_id, input.description)
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ bug_id, column: 'Bug', parent_ticket_id: input.parent_ticket_id, notices }, null, 2),
        }],
      }
    }
  )
}

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerCreateEpic(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'create_epic',
    'Create a new epic (feature/theme) for the project.',
    {
      title: z.string().min(1).describe('Epic title'),
      description: z.string().default('').describe('Overview of the epic'),
      criteria: z.string().default('').describe('Feature-level acceptance criteria'),
    },
    async (input) => {
      let epic_id: string
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ id: string }>('/api/epics', {
          project_id: ctx.project.project_id,
          title: input.title,
          description: input.description,
          acceptance_criteria: input.criteria,
        })
        epic_id = result.id
      } else {
        epic_id = ctx.wal.createEpic(ctx.project.project_id, input.title, input.description, input.criteria)
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ epic_id, title: input.title, notices }, null, 2),
        }],
      }
    }
  )
}

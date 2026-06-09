import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerCompleteSubtask(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'complete_subtask',
    'Mark a subtask as done. Returns the remaining open subtasks so you can track what\'s left.',
    {
      subtask_id: z.string().describe('Subtask to mark complete'),
    },
    async (input) => {
      let remaining: unknown[]
      let allDone: boolean
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ remaining_open: unknown[]; all_done: boolean }>(
          `/api/subtasks/${input.subtask_id}/complete`, {}
        )
        remaining = result.remaining_open
        allDone = result.all_done
      } else {
        const r = ctx.wal.completeSubtask(input.subtask_id)
        remaining = r.remaining
        allDone = r.allDone
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ subtask_id: input.subtask_id, done: true, remaining_open: remaining, all_done: allDone, notices }, null, 2),
        }],
      }
    }
  )
}

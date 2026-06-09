import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerGetBoard(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'get_board',
    'Get the current board state. Use at the start of a session or after a long pause to orient yourself.',
    {},
    async (_input) => {
      let board: unknown
      if (ctx.daemon) {
        board = await ctx.daemon.get(`/api/projects/${ctx.project.project_id}/board`)
      } else {
        board = ctx.wal.getBoard(ctx.project.project_id)
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ board, notices }, null, 2),
        }],
      }
    }
  )
}

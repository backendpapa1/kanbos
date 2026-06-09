import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'
import { readPortFile } from '../paths'

export function registerBindProject(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'bind_project',
    'Bind this session to a project. Auto-creates or recovers the project binding for the current repo. Returns the project_id you need for all other operations.',
    { repo_path: z.string().optional().describe('Absolute path to repo. Defaults to cwd.') },
    async (_input) => {
      const port = readPortFile()
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            project_id: ctx.project.project_id,
            name: ctx.project.name,
            board_url: `http://localhost:${port}`,
            notices,
          }, null, 2),
        }],
      }
    }
  )
}

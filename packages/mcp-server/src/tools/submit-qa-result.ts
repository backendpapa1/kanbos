import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

export function registerSubmitQaResult(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'submit_qa_result',
    'Submit QA results for a ticket. Pass/fail per criterion. On pass the ticket moves to Done; on fail it returns to In Progress for rework.',
    {
      qa_ticket_id: z.string().describe('QA ticket ID from open_qa'),
      results: z.array(z.object({
        criterion: z.string().describe('The criterion text'),
        pass: z.boolean().describe('Whether this criterion passes'),
        note: z.string().default('').describe('Brief note explaining the verdict'),
      })).min(1).describe('Per-criterion results'),
    },
    async (input) => {
      let verdict: 'pass' | 'fail'
      let ticket_id: string
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ verdict: 'pass' | 'fail'; ticket_id: string }>(
          `/api/qa-tickets/${input.qa_ticket_id}/submit`, { results: input.results }
        )
        verdict = result.verdict
        ticket_id = result.ticket_id
      } else {
        const r = ctx.wal.submitQaResult(input.qa_ticket_id, input.results)
        verdict = r.verdict
        ticket_id = r.ticket_id
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            qa_ticket_id: input.qa_ticket_id,
            verdict,
            ticket_id,
            ticket_column: verdict === 'pass' ? 'Done' : 'In Progress',
            per_criterion: input.results,
            notices,
          }, null, 2),
        }],
      }
    }
  )
}

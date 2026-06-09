import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { ToolContext } from './index'

const QA_INSTRUCTIONS = `You are a QA reviewer. For each criterion listed, evaluate whether the provided code/diff satisfies it.
Return a pass/fail verdict per criterion with a brief note. Be strict — partial completion is a fail.
Do not consider implementation rationale or author intent; judge only what the code does against each criterion.`

export function registerOpenQa(server: McpServer, ctx: ToolContext): void {
  server.tool(
    'open_qa',
    'Open QA for a ticket. Moves the ticket to the QA column and releases your claim. The QA step should be run as a separate invocation with only the criteria and diff — no implementation context.',
    {
      ticket_id: z.string().describe('Ticket ready for QA review'),
    },
    async (input) => {
      let qa_ticket_id: string
      let criteria_snapshot: string
      if (ctx.daemon) {
        const result = await ctx.daemon.post<{ qa_ticket_id: string; criteria_snapshot: string }>(
          `/api/tickets/${input.ticket_id}/open-qa`, {}
        )
        qa_ticket_id = result.qa_ticket_id
        criteria_snapshot = result.criteria_snapshot
      } else {
        const r = ctx.wal.openQa(input.ticket_id, ctx.project.project_id)
        qa_ticket_id = r.qa_ticket_id
        criteria_snapshot = r.criteria_snapshot
      }
      const notices = ctx.wal.buildNotices(ctx.project.project_id)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            qa_ticket_id,
            ticket_id: input.ticket_id,
            criteria_snapshot,
            instructions: QA_INSTRUCTIONS,
            notices,
          }, null, 2),
        }],
      }
    }
  )
}

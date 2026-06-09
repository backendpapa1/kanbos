import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { DaemonClient } from '../client/daemon'
import type { WALFallback } from '../client/wal'
import type { ResolvedProject } from '../startup/resolve'
import { registerBindProject } from './bind-project'
import { registerCreateEpic } from './create-epic'
import { registerCreateTicket } from './create-ticket'
import { registerCreateSubtask } from './create-subtask'
import { registerStartTicket } from './start-ticket'
import { registerLogWork } from './log-work'
import { registerCompleteSubtask } from './complete-subtask'
import { registerMoveTicket } from './move-ticket'
import { registerRaiseBug } from './raise-bug'
import { registerOpenQa } from './open-qa'
import { registerSubmitQaResult } from './submit-qa-result'
import { registerRequestRelease } from './request-release'
import { registerRespondRelease } from './respond-release'
import { registerGetBoard } from './get-board'

export interface ToolContext {
  daemon: DaemonClient | null
  wal: WALFallback
  project: ResolvedProject
}

export function registerTools(server: McpServer, ctx: ToolContext): void {
  registerBindProject(server, ctx)
  registerCreateEpic(server, ctx)
  registerCreateTicket(server, ctx)
  registerCreateSubtask(server, ctx)
  registerStartTicket(server, ctx)
  registerLogWork(server, ctx)
  registerCompleteSubtask(server, ctx)
  registerMoveTicket(server, ctx)
  registerRaiseBug(server, ctx)
  registerOpenQa(server, ctx)
  registerSubmitQaResult(server, ctx)
  registerRequestRelease(server, ctx)
  registerRespondRelease(server, ctx)
  registerGetBoard(server, ctx)
}

#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { makeClient } from './client'
import { resolveProject } from './startup/resolve'
import { registerTools } from './tools'

async function main() {
  const server = new McpServer({
    name: 'kanbos',
    version: '0.1.0',
  })

  const { daemon, wal } = await makeClient()
  const project = await resolveProject(wal, daemon)

  registerTools(server, { daemon, wal, project })

  const transport = new StdioServerTransport()
  await server.connect(transport)

  // Suppress noise on stderr so it doesn't corrupt MCP stdio
  process.on('unhandledRejection', (err) => {
    process.stderr.write(`[kanbos-mcp] Unhandled rejection: ${err}\n`)
  })
}

main().catch((err) => {
  process.stderr.write(`[kanbos-mcp] Fatal: ${err}\n`)
  process.exit(1)
})

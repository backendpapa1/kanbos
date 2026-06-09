#!/usr/bin/env node
import { install, uninstall, getStatus } from './login-item'
import { readPortFile } from './config'
import { execSync } from 'child_process'
import { platform } from 'os'

const [, , cmd] = process.argv

async function main() {
  switch (cmd) {
    case 'install':
      await install()
      installMcpConfig()
      break

    case 'uninstall':
      await uninstall()
      break

    case 'status': {
      const s = await getStatus()
      if (s.running) {
        console.log(`✓ Daemon running — port: ${s.port ?? 'unknown'}`)
        if (s.pid) console.log(`  PID: ${s.pid}`)
        console.log(`  Board: http://localhost:${s.port}`)
      } else {
        console.log('✗ Daemon not running. Run: kanbos install')
      }
      break
    }

    case 'open': {
      const port = readPortFile()
      const url = `http://localhost:${port}`
      const opener = platform() === 'darwin' ? 'open' : 'xdg-open'
      execSync(`${opener} ${url}`)
      break
    }

    default:
      console.log(`kanbos — local agentic kanban daemon

Commands:
  kanbos install    Install as login item and start
  kanbos uninstall  Remove login item and stop
  kanbos status     Show daemon status
  kanbos open       Open board in browser
`)
  }
}

function installMcpConfig() {
  const { join } = require('path')
  const { homedir } = require('os')
  const { readFileSync, writeFileSync, mkdirSync } = require('fs')

  const p = platform()
  const configPath =
    p === 'darwin'
      ? join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
      : join(homedir(), '.config', 'claude', 'claude_desktop_config.json')

  let existing: Record<string, unknown> = {}
  try { existing = JSON.parse(readFileSync(configPath, 'utf8')) } catch { /* new file */ }

  const mcpServers = (existing['mcpServers'] as Record<string, unknown> | undefined) ?? {}
  mcpServers['kanbos'] = {
    command: process.execPath,
    args: [require.resolve('@kanbos/mcp-server')],
  }
  existing['mcpServers'] = mcpServers

  mkdirSync(require('path').dirname(configPath), { recursive: true })
  writeFileSync(configPath, JSON.stringify(existing, null, 2))
  console.log('✓ MCP server registered in Claude config')
  console.log('  Restart Claude Code to activate kanbos tools')
}

main().catch((err) => { console.error(err); process.exit(1) })

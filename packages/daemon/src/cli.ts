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
  // Claude Code CLI reads ~/.claude.json on all platforms.
  // On macOS, also write to claude_desktop_config.json for Claude Desktop app.
  const claudeCodeConfig = join(homedir(), '.claude.json')
  const desktopConfig =
    p === 'darwin'
      ? join(homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
      : null
  const configPath = claudeCodeConfig

  let existing: Record<string, unknown> = {}
  try { existing = JSON.parse(readFileSync(configPath, 'utf8')) } catch { /* new file */ }

  const mcpServers = (existing['mcpServers'] as Record<string, unknown> | undefined) ?? {}
  mcpServers['kanbos'] = {
    type: 'stdio',
    command: process.execPath,
    args: [require.resolve('@kanbos/mcp-server')],
    env: {},
  }
  existing['mcpServers'] = mcpServers

  mkdirSync(require('path').dirname(configPath), { recursive: true })
  writeFileSync(configPath, JSON.stringify(existing, null, 2))

  // Also write to Claude Desktop config on macOS
  if (desktopConfig) {
    let desktop: Record<string, unknown> = {}
    try { desktop = JSON.parse(readFileSync(desktopConfig, 'utf8')) } catch { /* new file */ }
    const dServers = (desktop['mcpServers'] as Record<string, unknown> | undefined) ?? {}
    dServers['kanbos'] = mcpServers['kanbos']
    desktop['mcpServers'] = dServers
    mkdirSync(require('path').dirname(desktopConfig), { recursive: true })
    writeFileSync(desktopConfig, JSON.stringify(desktop, null, 2))
  }

  console.log('✓ MCP server registered in Claude config')
  console.log('  Restart Claude Code to activate kanbos tools')
}

main().catch((err) => { console.error(err); process.exit(1) })

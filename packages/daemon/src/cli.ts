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
  const { readFileSync, writeFileSync, mkdirSync, existsSync } = require('fs')
  const { spawnSync } = require('child_process')

  const mcpServerPath = require.resolve('@kanbos/mcp-server')

  // Prefer delegating to `claude mcp add` — it respects CLAUDE_CONFIG_DIR
  // and handles all scope/format details automatically.
  const claudeResult = spawnSync(
    'claude',
    ['mcp', 'add', '--scope', 'user', '--transport', 'stdio', 'kanbos', '--', process.execPath, mcpServerPath],
    { encoding: 'utf8', env: process.env }
  )

  if (claudeResult.status === 0) {
    console.log('✓ MCP server registered in Claude Code config')
    console.log('  Restart Claude Code to activate kanbos tools')
  } else {
    // Fallback: write directly to the config file claude reads.
    // Respects CLAUDE_CONFIG_DIR if set (same logic claude itself uses).
    const configDir = process.env['CLAUDE_CONFIG_DIR'] ?? homedir()
    const configPath = join(configDir, '.claude.json')

    let existing: Record<string, unknown> = {}
    try { existing = JSON.parse(readFileSync(configPath, 'utf8')) } catch { /* new file */ }

    const mcpServers = (existing['mcpServers'] as Record<string, unknown> | undefined) ?? {}
    mcpServers['kanbos'] = {
      type: 'stdio',
      command: process.execPath,
      args: [mcpServerPath],
      env: {},
    }
    existing['mcpServers'] = mcpServers

    mkdirSync(configDir, { recursive: true })
    writeFileSync(configPath, JSON.stringify(existing, null, 2))
    console.log('✓ MCP server registered in Claude Code config (fallback write)')
    console.log('  Restart Claude Code to activate kanbos tools')
  }

  // Also write to Claude Desktop config on macOS
  if (platform() === 'darwin') {
    const desktopConfig = join(
      homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'
    )
    let desktop: Record<string, unknown> = {}
    try { desktop = JSON.parse(readFileSync(desktopConfig, 'utf8')) } catch { /* new file */ }
    const dServers = (desktop['mcpServers'] as Record<string, unknown> | undefined) ?? {}
    dServers['kanbos'] = { command: process.execPath, args: [mcpServerPath] }
    desktop['mcpServers'] = dServers
    mkdirSync(join(homedir(), 'Library', 'Application Support', 'Claude'), { recursive: true })
    writeFileSync(desktopConfig, JSON.stringify(desktop, null, 2))
  }
}

main().catch((err) => { console.error(err); process.exit(1) })

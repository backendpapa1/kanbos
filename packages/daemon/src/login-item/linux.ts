import { execSync } from 'child_process'
import { writeFileSync, mkdirSync, unlinkSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'
import { CONFIG_DIR } from '../paths'
import { readPortFile } from '../config'

const SERVICE_DIR = join(homedir(), '.config', 'systemd', 'user')
const SERVICE_PATH = join(SERVICE_DIR, 'kanbos-daemon.service')

function buildService(): string {
  const nodePath = process.execPath
  const daemonPath = require.resolve('../index')
  const path = process.env['PATH'] ?? '/usr/local/bin:/usr/bin:/bin'
  return `[Unit]
Description=Kanbos Board Daemon
After=network.target

[Service]
Type=simple
ExecStart=${nodePath} ${daemonPath}
Restart=on-failure
RestartSec=3
StandardOutput=append:${CONFIG_DIR}/daemon.log
StandardError=append:${CONFIG_DIR}/daemon.error.log
Environment=HOME=${homedir()}
Environment=PATH=${path}

[Install]
WantedBy=default.target
`
}

export function install(): void {
  mkdirSync(SERVICE_DIR, { recursive: true })
  mkdirSync(CONFIG_DIR, { recursive: true })
  writeFileSync(SERVICE_PATH, buildService())
  execSync('systemctl --user daemon-reload')
  execSync('systemctl --user enable kanbos-daemon')
  execSync('systemctl --user start kanbos-daemon')
  try { execSync(`loginctl enable-linger ${process.env['USER'] ?? ''}`) } catch { /* optional */ }
  console.log('✓ kanbos daemon installed as systemd user service')
  console.log(`  Board: http://localhost:${readPortFile()}`)
}

export function uninstall(): void {
  try { execSync('systemctl --user stop kanbos-daemon') } catch { /* ignore */ }
  try { execSync('systemctl --user disable kanbos-daemon') } catch { /* ignore */ }
  try { unlinkSync(SERVICE_PATH) } catch { /* ignore */ }
  try { execSync('systemctl --user daemon-reload') } catch { /* ignore */ }
  console.log('✓ kanbos daemon removed')
}

export function getStatus(): { running: boolean; port?: number } {
  try {
    const out = execSync('systemctl --user is-active kanbos-daemon 2>/dev/null').toString().trim()
    return { running: out === 'active', port: readPortFile() }
  } catch {
    return { running: false }
  }
}

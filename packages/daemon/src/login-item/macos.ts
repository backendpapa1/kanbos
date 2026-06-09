import { execSync } from 'child_process'
import { writeFileSync, mkdirSync, unlinkSync } from 'fs'
import { join } from 'path'
import { homedir } from 'os'
import { CONFIG_DIR } from '../paths'
import { readPortFile } from '../config'

const PLIST_DIR = join(homedir(), 'Library', 'LaunchAgents')
const PLIST_PATH = join(PLIST_DIR, 'com.kanbos.daemon.plist')
const LABEL = 'com.kanbos.daemon'

function buildPlist(): string {
  const nodePath = process.execPath
  const daemonPath = join(__dirname, 'index.js')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${nodePath}</string>
    <string>${daemonPath}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${CONFIG_DIR}/daemon.log</string>
  <key>StandardErrorPath</key>
  <string>${CONFIG_DIR}/daemon.error.log</string>
  <key>WorkingDirectory</key>
  <string>${homedir()}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>HOME</key>
    <string>${homedir()}</string>
    <key>PATH</key>
    <string>${process.env['PATH'] ?? '/usr/local/bin:/usr/bin:/bin'}</string>
  </dict>
</dict>
</plist>`
}

export function install(): void {
  mkdirSync(PLIST_DIR, { recursive: true })
  mkdirSync(CONFIG_DIR, { recursive: true })
  writeFileSync(PLIST_PATH, buildPlist())
  execSync(`launchctl load -w "${PLIST_PATH}"`)
  console.log('✓ kanbos daemon installed as macOS login item')
  console.log(`  Board: http://localhost:${readPortFile()}`)
}

export function uninstall(): void {
  try { execSync(`launchctl unload -w "${PLIST_PATH}"`) } catch { /* already unloaded */ }
  try { unlinkSync(PLIST_PATH) } catch { /* already gone */ }
  console.log('✓ kanbos daemon removed from login items')
}

export function getStatus(): { running: boolean; pid?: number; port?: number } {
  try {
    const out = execSync(`launchctl list ${LABEL} 2>/dev/null`).toString()
    const pidMatch = out.match(/"PID"\s*=\s*(\d+)/)
    const running = pidMatch !== null && out.includes('"PID"')
    const pid = pidMatch ? parseInt(pidMatch[1] ?? '0', 10) : undefined
    const result: { running: boolean; pid?: number; port?: number } = { running, port: readPortFile() }
    if (pid !== undefined) result.pid = pid
    return result
  } catch {
    return { running: false }
  }
}

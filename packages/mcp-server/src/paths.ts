import { homedir } from 'os'
import { join } from 'path'
import { readFileSync } from 'fs'
import { DEFAULT_PORT } from '@kanbos/shared'

export const CONFIG_DIR = join(homedir(), '.config', 'kanbos')
export const DB_PATH = join(CONFIG_DIR, 'board.db')
export const PORT_FILE = join(CONFIG_DIR, 'port')

export function readPortFile(): number {
  try {
    return parseInt(readFileSync(PORT_FILE, 'utf8').trim(), 10)
  } catch {
    return DEFAULT_PORT
  }
}

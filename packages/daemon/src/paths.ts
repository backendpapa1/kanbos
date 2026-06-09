import { homedir } from 'os'
import { join } from 'path'

export const CONFIG_DIR = join(homedir(), '.config', 'kanbos')
export const DB_PATH = join(CONFIG_DIR, 'board.db')
export const PORT_FILE = join(CONFIG_DIR, 'port')

import { createServer } from 'net'
import { writeFileSync, readFileSync, mkdirSync } from 'fs'
import { DEFAULT_PORT } from '@kanbos/shared'
import { CONFIG_DIR, PORT_FILE } from './paths'

export async function selectPort(preferred: number = DEFAULT_PORT): Promise<number> {
  for (let p = preferred; p < preferred + 20; p++) {
    if (await isPortFree(p)) return p
  }
  throw new Error('No free port found in range')
}

function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const srv = createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(port, '127.0.0.1')
  })
}

export function writePortFile(port: number): void {
  mkdirSync(CONFIG_DIR, { recursive: true })
  writeFileSync(PORT_FILE, String(port))
}

export function readPortFile(): number {
  try {
    return parseInt(readFileSync(PORT_FILE, 'utf8').trim(), 10)
  } catch {
    return DEFAULT_PORT
  }
}

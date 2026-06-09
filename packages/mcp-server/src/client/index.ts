import { DaemonClient } from './daemon'
import { WALFallback } from './wal'
import { readPortFile } from '../paths'

export type { DaemonClient, WALFallback }

export async function makeClient(): Promise<{ daemon: DaemonClient | null; wal: WALFallback }> {
  const port = readPortFile()
  const daemon = new DaemonClient(`http://127.0.0.1:${port}`)
  const alive = await daemon.ping()
  const wal = new WALFallback()
  if (alive) {
    return { daemon, wal }
  }
  console.error('[kanbos-mcp] Daemon unreachable — using WAL fallback (writes go direct to SQLite)')
  return { daemon: null, wal }
}

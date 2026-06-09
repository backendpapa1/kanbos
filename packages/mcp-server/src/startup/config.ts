import { readFileSync, writeFileSync, mkdirSync } from 'fs'
import { join } from 'path'

export interface LocalConfig {
  project_id: string
  name: string
}

export function readLocalConfig(repoPath: string): LocalConfig | null {
  try {
    const raw = readFileSync(join(repoPath, '.kanban', 'config.json'), 'utf8')
    const parsed = JSON.parse(raw) as Partial<LocalConfig>
    if (!parsed.project_id || !parsed.name) return null
    return { project_id: parsed.project_id, name: parsed.name }
  } catch {
    return null
  }
}

export function writeLocalConfig(repoPath: string, config: LocalConfig): void {
  const dir = join(repoPath, '.kanban')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'config.json'), JSON.stringify(config, null, 2))
}

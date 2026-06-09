import { basename } from 'path'
import { WALFallback } from '../client/wal'
import { DaemonClient } from '../client/daemon'
import { readLocalConfig, writeLocalConfig } from './config'
import { readProjectIdFromClaudeMd, appendClaudeMdNote } from './claude-md'
import { readPortFile } from '../paths'

export interface ResolvedProject {
  project_id: string
  name: string
}

export async function resolveProject(
  wal: WALFallback,
  daemon: DaemonClient | null
): Promise<ResolvedProject> {
  const cwd = process.env['KANBOS_REPO_PATH'] ?? process.cwd()
  const port = readPortFile()

  async function createProject(id: string | undefined, name: string): Promise<ResolvedProject> {
    if (daemon) {
      await daemon.post('/api/projects', { name, repo_path: cwd })
    }
    const proj = wal.upsertProject(name, cwd, id)
    return { project_id: proj.id, name: proj.name }
  }

  // Step 1: .kanban/config.json
  const localConfig = readLocalConfig(cwd)
  if (localConfig) {
    const found = wal.findProjectById(localConfig.project_id)
    if (found) return { project_id: found.id, name: found.name }
    await createProject(localConfig.project_id, localConfig.name)
    appendClaudeMdNote(cwd, localConfig.project_id, localConfig.name, port)
    return localConfig
  }

  // Step 2: CLAUDE.md
  const claudeMdId = readProjectIdFromClaudeMd(cwd)
  if (claudeMdId) {
    const found = wal.findProjectById(claudeMdId)
    const name = found?.name ?? basename(cwd)
    if (!found) await createProject(claudeMdId, name)
    writeLocalConfig(cwd, { project_id: claudeMdId, name })
    return { project_id: claudeMdId, name }
  }

  // Step 3: repo_path lookup
  const byPath = wal.findProjectByPath(cwd)
  if (byPath) {
    writeLocalConfig(cwd, { project_id: byPath.id, name: byPath.name })
    appendClaudeMdNote(cwd, byPath.id, byPath.name, port)
    return { project_id: byPath.id, name: byPath.name }
  }

  // Step 4: create new
  const name = basename(cwd)
  const proj = await createProject(undefined, name)
  writeLocalConfig(cwd, { project_id: proj.project_id, name: proj.name })
  appendClaudeMdNote(cwd, proj.project_id, proj.name, port)
  return proj
}

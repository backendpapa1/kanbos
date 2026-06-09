import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join } from 'path'

const PROJECT_ID_REGEX = /^project_id:\s*(\S+)/m

export function readProjectIdFromClaudeMd(repoPath: string): string | null {
  try {
    const content = readFileSync(join(repoPath, 'CLAUDE.md'), 'utf8')
    const match = content.match(PROJECT_ID_REGEX)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

export function appendClaudeMdNote(repoPath: string, projectId: string, name: string, port: number): void {
  const path = join(repoPath, 'CLAUDE.md')
  const note = `
## Kanbos Board
project_id: ${projectId}
project_name: ${name}
board: http://localhost:${port}
`
  if (existsSync(path)) {
    const existing = readFileSync(path, 'utf8')
    if (existing.includes('## Kanbos Board')) return
    writeFileSync(path, existing + note)
  } else {
    writeFileSync(path, `# ${name}\n${note}`)
  }
}

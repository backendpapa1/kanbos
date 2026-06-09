import { useEffect, useState } from 'react'
import { DndContext, DragEndEvent, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { useBoardStore } from './store/board'
import { useWebSocket } from './hooks/useWebSocket'
import { Column } from './components/Column'
import { BugColumn } from './components/BugColumn'
import { ActivityFeed } from './components/ActivityFeed'
import { ProjectSidebar } from './components/ProjectSidebar'
import { ForceClaimDialog } from './components/ForceClaimDialog'
import { ReleaseDialog } from './components/ReleaseDialog'
import { api } from './api/client'

const WORK_COLUMNS = ['Backlog', 'To Do', 'In Progress', 'In Review', 'QA', 'Done'] as const

export default function App() {
  useWebSocket()
  const { load, snapshots, activeProjectId, applyWsEvent } = useBoardStore()
  const [showActivity, setShowActivity] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    load().catch((e) => setError(String(e)))
  }, [])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const activeSnapshot = snapshots.find((s) => s.project.id === activeProjectId) ?? snapshots[0]

  async function onDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!over || !activeSnapshot) return
    const ticketId = String(active.id)
    const column = String(over.id)
    if (!WORK_COLUMNS.includes(column as typeof WORK_COLUMNS[number])) return

    try {
      await api.moveTicket(ticketId, column)
      // WS event will patch the ticket in store
    } catch (e) {
      alert(String(e))
    }
  }

  async function handleRaiseBug() {
    if (!activeSnapshot) return
    const desc = prompt('Bug description:')
    if (!desc) return
    const parentId = prompt('Parent ticket ID (leave blank to skip):') ?? ''
    try {
      await api.raiseBug(activeSnapshot.project.id, parentId || 'none', desc)
    } catch (e) {
      alert(String(e))
    }
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen text-red-400">
        <div className="text-center">
          <p className="text-xl font-bold">Cannot connect to kanbos daemon</p>
          <p className="text-sm mt-2 text-gray-500">{error}</p>
          <p className="text-xs mt-4 text-gray-600">Make sure the daemon is running: <code>kanbos install</code></p>
        </div>
      </div>
    )
  }

  if (!activeSnapshot) {
    return (
      <div className="flex items-center justify-center h-screen text-gray-500">
        <div className="text-center">
          <p className="text-lg">No projects yet</p>
          <p className="text-sm mt-2">Start Claude Code in a repo with the kanbos MCP server installed.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <ProjectSidebar snapshots={snapshots} />

      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-3 border-b border-gray-800 bg-gray-950">
          <div>
            <h2 className="text-base font-semibold text-white">{activeSnapshot.project.name}</h2>
            <p className="text-xs text-gray-500 font-mono">{activeSnapshot.project.repo_path}</p>
          </div>
          <button
            onClick={() => setShowActivity((v) => !v)}
            className={`text-sm px-3 py-1.5 rounded-lg border ${
              showActivity ? 'border-blue-600 bg-blue-900/30 text-blue-300' : 'border-gray-700 text-gray-400 hover:bg-gray-800'
            }`}
          >
            Activity
          </button>
        </header>

        {/* Board */}
        <div className="flex-1 overflow-x-auto overflow-y-hidden">
          <div className="flex gap-3 p-4 h-full">
            <DndContext sensors={sensors} onDragEnd={onDragEnd}>
              {WORK_COLUMNS.map((col) => (
                <Column
                  key={col}
                  id={col}
                  title={col}
                  tickets={activeSnapshot.columns[col] ?? []}
                  projectId={activeSnapshot.project.id}
                />
              ))}
            </DndContext>

            <BugColumn
              bugs={activeSnapshot.bugs}
              projectId={activeSnapshot.project.id}
              onRaiseBug={handleRaiseBug}
            />
          </div>
        </div>
      </main>

      {/* Activity panel */}
      {showActivity && (
        <aside className="w-72 border-l border-gray-800 flex flex-col overflow-hidden bg-gray-950">
          <div className="px-4 py-3 border-b border-gray-800">
            <h3 className="text-sm font-semibold text-gray-300">Activity</h3>
          </div>
          <div className="flex-1 overflow-y-auto">
            <ActivityFeed entries={activeSnapshot.activity} />
          </div>
        </aside>
      )}

      <ForceClaimDialog />
      <ReleaseDialog />
    </div>
  )
}

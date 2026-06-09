import type { BoardSnapshot } from '../types'
import { useBoardStore } from '../store/board'

interface Props {
  snapshots: BoardSnapshot[]
}

export function ProjectSidebar({ snapshots }: Props) {
  const activeId = useBoardStore((s) => s.activeProjectId)
  const setActive = useBoardStore((s) => s.setActiveProject)
  const wsStatus = useBoardStore((s) => s.wsStatus)

  return (
    <aside className="w-52 flex-shrink-0 border-r border-gray-800 flex flex-col bg-gray-950">
      <div className="p-4 border-b border-gray-800">
        <h1 className="text-lg font-bold text-white tracking-tight">kanbos</h1>
        <div className="flex items-center gap-1.5 mt-1">
          <div className={`w-1.5 h-1.5 rounded-full ${
            wsStatus === 'connected' ? 'bg-green-400' :
            wsStatus === 'connecting' ? 'bg-yellow-400 animate-pulse' : 'bg-red-500'
          }`} />
          <span className="text-xs text-gray-500">
            {wsStatus === 'connected' ? 'live' : wsStatus}
          </span>
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto p-2">
        {snapshots.map((snap) => {
          const totalTickets = Object.values(snap.columns).reduce((n, col) => n + col.length, 0)
          const inProgress = (snap.columns['In Progress'] ?? []).length
          const isActive = snap.project.id === activeId

          return (
            <button
              key={snap.project.id}
              onClick={() => setActive(snap.project.id)}
              className={`w-full text-left rounded-lg px-3 py-2.5 mb-1 transition-colors ${
                isActive ? 'bg-gray-800 text-white' : 'text-gray-400 hover:bg-gray-900 hover:text-gray-200'
              }`}
            >
              <p className="text-sm font-medium truncate">{snap.project.name}</p>
              <p className="text-xs text-gray-600 mt-0.5">
                {totalTickets} tickets{inProgress > 0 ? ` · ${inProgress} active` : ''}
              </p>
            </button>
          )
        })}
      </nav>
    </aside>
  )
}

import type { TicketCard } from '../types'

interface Props {
  bugs: TicketCard[]
  projectId: string
  onRaiseBug: () => void
}

export function BugColumn({ bugs, onRaiseBug }: Props) {
  const open = bugs.filter((b) => b.status !== 'done')
  const done = bugs.filter((b) => b.status === 'done')

  return (
    <div className="flex-shrink-0 w-64 flex flex-col rounded-xl border border-red-900/40 bg-red-950/10">
      <div className="px-3 py-2.5 border-b border-red-900/40 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-red-400">Bugs</h3>
        <div className="flex items-center gap-2">
          <span className="text-xs text-red-500 bg-red-950 rounded-full px-2 py-0.5">
            {open.length}
          </span>
          <button
            onClick={onRaiseBug}
            className="text-xs px-2 py-0.5 rounded bg-red-900/40 hover:bg-red-900/70 text-red-400"
          >
            + Bug
          </button>
        </div>
      </div>
      <div className="flex flex-col gap-2 p-2 min-h-[80px] flex-1">
        {open.map((bug) => (
          <div
            key={bug.id}
            className="rounded-lg border border-red-800/40 bg-red-900/20 p-2.5 text-sm"
          >
            <p className="text-red-200 text-xs leading-snug">{bug.title}</p>
          </div>
        ))}
        {done.length > 0 && (
          <p className="text-xs text-gray-600 mt-1">{done.length} resolved</p>
        )}
      </div>
    </div>
  )
}

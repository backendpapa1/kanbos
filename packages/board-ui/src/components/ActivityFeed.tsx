import type { ActivityEntry } from '../types'

interface Props {
  entries: ActivityEntry[]
}

const TYPE_LABELS: Record<string, string> = {
  'ticket.created': 'created',
  'ticket.moved': 'moved',
  'ticket.claimed': 'claimed',
  'ticket.released': 'released',
  'ticket.completed': 'completed',
  'subtask.done': 'subtask done',
  'bug.raised': 'bug raised',
  'qa.opened': 'QA opened',
  'qa.submitted': 'QA submitted',
  'release.requested': 'release requested',
  'release.granted': 'release granted',
  'release.declined': 'release declined',
  'release.forced': 'force claimed',
  'work.logged': 'logged work',
  'claim.expired': 'claim expired',
}

const ACTOR_COLORS: Record<string, string> = {
  agent: 'text-orange-400',
  human: 'text-blue-400',
  system: 'text-gray-500',
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const s = Math.floor(diff / 1000)
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}

export function ActivityFeed({ entries }: Props) {
  if (entries.length === 0) {
    return (
      <div className="text-gray-600 text-sm p-4">No activity yet</div>
    )
  }

  return (
    <div className="flex flex-col gap-1 overflow-y-auto">
      {entries.map((entry) => (
        <div key={entry.id} className="flex gap-2 px-3 py-2 hover:bg-gray-800/40 rounded text-xs">
          <span className={`font-medium flex-shrink-0 ${ACTOR_COLORS[entry.actor] ?? 'text-gray-400'}`}>
            {entry.actor}
          </span>
          <span className="text-gray-400 flex-shrink-0">{TYPE_LABELS[entry.type] ?? entry.type}</span>
          <span className="text-gray-600 ml-auto flex-shrink-0 tabular-nums">
            {timeAgo(entry.created_at)}
          </span>
        </div>
      ))}
    </div>
  )
}

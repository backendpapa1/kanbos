import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { TicketCard } from '../types'
import { TicketCard as TicketCardComp } from './TicketCard'

interface Props {
  id: string
  title: string
  tickets: TicketCard[]
  projectId: string
}

export function Column({ id, title, tickets, projectId }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id })

  return (
    <div
      ref={setNodeRef}
      className={`flex-shrink-0 w-64 flex flex-col rounded-xl border ${
        isOver ? 'border-blue-500/50 bg-gray-800/60' : 'border-gray-700/50 bg-gray-900/40'
      }`}
    >
      <div className="px-3 py-2.5 border-b border-gray-700/50 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-300">{title}</h3>
        <span className="text-xs text-gray-500 bg-gray-800 rounded-full px-2 py-0.5">
          {tickets.length}
        </span>
      </div>
      <SortableContext
        items={tickets.map((t) => t.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex flex-col gap-2 p-2 min-h-[120px] flex-1">
          {tickets.map((ticket) => (
            <TicketCardComp key={ticket.id} ticket={ticket} projectId={projectId} />
          ))}
        </div>
      </SortableContext>
    </div>
  )
}

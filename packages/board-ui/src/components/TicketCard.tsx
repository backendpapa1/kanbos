import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { TicketCard as TicketCardType } from '../types'
import { useBoardStore } from '../store/board'
import { api } from '../api/client'

interface Props {
  ticket: TicketCardType
  projectId: string
}

export function TicketCard({ ticket, projectId }: Props) {
  const openForceClaim = useBoardStore((s) => s.openForceClaimDialog)
  const openReleaseDialog = useBoardStore((s) => s.openReleaseDialog)
  const patchTicket = useBoardStore((s) => s.patchTicket)

  const isAgentHeld = ticket.assignee === 'agent'
  const isHumanHeld = ticket.assignee === 'human'
  const hasPendingRequest = ticket.pending_release_request !== null

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: ticket.id,
    disabled: isAgentHeld,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  async function handleClaim() {
    try {
      await api.claimTicket(ticket.id)
      await patchTicket(ticket.id, projectId)
    } catch (e) {
      alert(String(e))
    }
  }

  async function handleRequestRelease() {
    const reason = prompt('Reason for requesting release (required):')
    if (!reason) return
    try {
      await api.requestRelease(ticket.id, reason)
      await patchTicket(ticket.id, projectId)
    } catch (e) {
      alert(String(e))
    }
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`
        rounded-lg border p-3 text-sm select-none
        ${isAgentHeld ? 'border-orange-700/50 bg-orange-950/30' : 'border-gray-700 bg-gray-800'}
        ${isHumanHeld ? 'border-blue-700/50 bg-blue-950/20' : ''}
        ${isDragging ? 'shadow-2xl' : ''}
      `}
    >
      {/* Drag handle + title */}
      <div className="flex items-start gap-2">
        <div
          {...attributes}
          {...listeners}
          className={`mt-0.5 cursor-grab active:cursor-grabbing text-gray-600 ${isAgentHeld ? 'cursor-not-allowed opacity-30' : ''}`}
          title={isAgentHeld ? 'Agent is working on this' : 'Drag to move'}
        >
          ⋮⋮
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-gray-200 leading-snug truncate" title={ticket.title}>
            {ticket.title}
          </p>
          {ticket.epic && (
            <p className="text-xs text-gray-500 mt-0.5 truncate">{ticket.epic.title}</p>
          )}
        </div>
      </div>

      {/* Status badges */}
      <div className="flex flex-wrap gap-1 mt-2">
        {isAgentHeld && (
          <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-orange-900/60 text-orange-300 border border-orange-700/40">
            agent working
          </span>
        )}
        {isHumanHeld && (
          <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-blue-900/60 text-blue-300 border border-blue-700/40">
            you
          </span>
        )}
        {ticket.subtasks.total > 0 && (
          <span className="px-1.5 py-0.5 rounded text-xs bg-gray-700 text-gray-400">
            {ticket.subtasks.done}/{ticket.subtasks.total}
          </span>
        )}
        {ticket.qa_verdict === 'pass' && (
          <span className="px-1.5 py-0.5 rounded text-xs bg-green-900/60 text-green-400">QA ✓</span>
        )}
        {ticket.qa_verdict === 'fail' && (
          <span className="px-1.5 py-0.5 rounded text-xs bg-red-900/60 text-red-400">QA ✗</span>
        )}
        {hasPendingRequest && (
          <span
            className="px-1.5 py-0.5 rounded text-xs bg-yellow-900/60 text-yellow-300 cursor-pointer border border-yellow-700/40"
            title="Pending release request"
            onClick={() => {
              const rr = ticket.pending_release_request!
              openReleaseDialog(rr.id, ticket.id, rr.requester, rr.reason)
            }}
          >
            🔔 release request
          </span>
        )}
      </div>

      {/* Actions */}
      <div className="flex gap-1 mt-2">
        {!ticket.assignee && (
          <button
            onClick={handleClaim}
            className="text-xs px-2 py-0.5 rounded bg-gray-700 hover:bg-gray-600 text-gray-300"
          >
            Claim
          </button>
        )}
        {isAgentHeld && (
          <>
            <button
              onClick={() => openForceClaim(ticket.id, ticket.title)}
              className="text-xs px-2 py-0.5 rounded bg-red-900/40 hover:bg-red-900/70 text-red-400"
            >
              Force claim
            </button>
            {!hasPendingRequest && (
              <button
                onClick={handleRequestRelease}
                className="text-xs px-2 py-0.5 rounded bg-gray-700 hover:bg-gray-600 text-gray-400"
              >
                Request release
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}

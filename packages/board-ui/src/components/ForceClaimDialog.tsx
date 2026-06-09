import { useBoardStore } from '../store/board'
import { api } from '../api/client'

export function ForceClaimDialog() {
  const dialog = useBoardStore((s) => s.forceClaimDialog)
  const close = useBoardStore((s) => s.closeForceClaimDialog)
  const patchTicket = useBoardStore((s) => s.patchTicket)
  const snapshots = useBoardStore((s) => s.snapshots)
  const activeId = useBoardStore((s) => s.activeProjectId)

  if (!dialog) return null

  async function confirm() {
    try {
      await api.forceClaimTicket(dialog!.ticketId)
      const projectId = activeId ?? snapshots[0]?.project.id ?? ''
      await patchTicket(dialog!.ticketId, projectId)
      close()
    } catch (e) {
      alert(String(e))
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={close}>
      <div
        className="bg-gray-900 border border-gray-700 rounded-xl p-6 max-w-sm w-full mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-red-400 mb-2">Force claim</h2>
        <p className="text-gray-300 text-sm mb-1">
          This will immediately void the agent's claim on:
        </p>
        <p className="text-white font-medium text-sm mb-3 bg-gray-800 rounded p-2">
          {dialog.ticketTitle}
        </p>
        <p className="text-yellow-400 text-xs mb-5">
          Warning: any in-flight agent work on this ticket may be lost.
        </p>
        <div className="flex gap-3">
          <button
            onClick={confirm}
            className="flex-1 py-2 rounded-lg bg-red-700 hover:bg-red-600 text-white text-sm font-medium"
          >
            Force claim
          </button>
          <button
            onClick={close}
            className="flex-1 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

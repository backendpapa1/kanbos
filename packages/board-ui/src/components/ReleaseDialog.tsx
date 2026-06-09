import { useBoardStore } from '../store/board'
import { api } from '../api/client'

export function ReleaseDialog() {
  const dialog = useBoardStore((s) => s.releaseDialog)
  const close = useBoardStore((s) => s.closeReleaseDialog)
  const patchTicket = useBoardStore((s) => s.patchTicket)
  const activeId = useBoardStore((s) => s.activeProjectId)
  const snapshots = useBoardStore((s) => s.snapshots)

  if (!dialog) return null

  async function respond(decision: 'grant' | 'decline') {
    try {
      await api.respondRelease(dialog!.requestId, decision)
      const projectId = activeId ?? snapshots[0]?.project.id ?? ''
      await patchTicket(dialog!.ticketId, projectId)
      close()
    } catch (e) {
      alert(String(e))
    }
  }

  const isAgentRequesting = dialog.requester === 'agent'

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={close}>
      <div
        className="bg-gray-900 border border-gray-700 rounded-xl p-6 max-w-sm w-full mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-lg font-semibold text-yellow-400 mb-2">
          {isAgentRequesting ? 'Agent requests release' : 'Your release request'}
        </h2>
        {isAgentRequesting ? (
          <>
            <p className="text-gray-300 text-sm mb-3">
              The agent wants to work on a ticket you hold and has provided a reason:
            </p>
            {dialog.reason && (
              <p className="text-white text-sm bg-gray-800 rounded p-3 mb-5 italic">
                "{dialog.reason}"
              </p>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => respond('grant')}
                className="flex-1 py-2 rounded-lg bg-green-700 hover:bg-green-600 text-white text-sm font-medium"
              >
                Grant release
              </button>
              <button
                onClick={() => respond('decline')}
                className="flex-1 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm"
              >
                Decline
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-gray-400 text-sm">
              Your release request is pending. The agent will respond at its next safe stopping point.
            </p>
            <button
              onClick={close}
              className="mt-4 w-full py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm"
            >
              Close
            </button>
          </>
        )}
      </div>
    </div>
  )
}

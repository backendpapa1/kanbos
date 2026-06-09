import { create } from 'zustand'
import type { BoardSnapshot, TicketCard, Project, ActivityEntry, WsEvent } from '../types'
import { api } from '../api/client'

interface BoardStore {
  snapshots: BoardSnapshot[]
  activeProjectId: string | null
  wsStatus: 'connecting' | 'connected' | 'disconnected'
  forceClaimDialog: { ticketId: string; ticketTitle: string } | null
  releaseDialog: { requestId: string; ticketId: string; requester: 'agent' | 'human'; reason: string } | null

  load: () => Promise<void>
  setActiveProject: (id: string) => void
  setWsStatus: (s: 'connecting' | 'connected' | 'disconnected') => void
  applyWsEvent: (event: WsEvent) => void
  patchTicket: (ticketId: string, projectId: string) => Promise<void>
  openForceClaimDialog: (ticketId: string, ticketTitle: string) => void
  closeForceClaimDialog: () => void
  openReleaseDialog: (requestId: string, ticketId: string, requester: 'agent' | 'human', reason: string) => void
  closeReleaseDialog: () => void
}

export const useBoardStore = create<BoardStore>((set, get) => ({
  snapshots: [],
  activeProjectId: null,
  wsStatus: 'disconnected',
  forceClaimDialog: null,
  releaseDialog: null,

  load: async () => {
    const snapshots = await api.getBoard()
    set({
      snapshots,
      activeProjectId: snapshots[0]?.project.id ?? null,
    })
  },

  setActiveProject: (id) => set({ activeProjectId: id }),
  setWsStatus: (wsStatus) => set({ wsStatus }),

  patchTicket: async (ticketId, projectId) => {
    try {
      const updated = await api.getTicket(ticketId)
      set((state) => ({
        snapshots: state.snapshots.map((snap) => {
          if (snap.project.id !== projectId) return snap
          const newColumns: Record<string, TicketCard[]> = {}
          for (const [col, cards] of Object.entries(snap.columns)) {
            newColumns[col] = cards.filter((c) => c.id !== ticketId)
          }
          if (updated.type === 'bug') {
            return {
              ...snap,
              columns: newColumns,
              bugs: [...snap.bugs.filter((b) => b.id !== ticketId), updated],
            }
          }
          const col = updated.column
          if (col in newColumns) {
            newColumns[col] = [...(newColumns[col] ?? []), updated]
          }
          return { ...snap, columns: newColumns }
        }),
      }))
    } catch { /* ignore patch errors */ }
  },

  applyWsEvent: (event: WsEvent) => {
    const { patchTicket } = get()
    switch (event.type) {
      case 'TICKET_CREATED':
      case 'TICKET_UPDATED':
      case 'TICKET_MOVED':
      case 'CLAIM_CHANGED':
      case 'SUBTASK_DONE':
        patchTicket(event.ticketId, event.projectId)
        break
      case 'RELEASE_REQUEST':
        patchTicket(event.ticketId, event.projectId)
        if (event.requester === 'agent') {
          // Surface to human for response
          set({ releaseDialog: { requestId: event.requestId, ticketId: event.ticketId, requester: 'agent', reason: '' } })
        }
        break
      case 'RELEASE_RESOLVED':
        patchTicket(event.ticketId, event.projectId)
        set((state) => {
          if (state.releaseDialog?.requestId === event.requestId) return { releaseDialog: null }
          return {}
        })
        break
      case 'QA_SUBMITTED':
        patchTicket(event.ticketId, event.projectId)
        break
      case 'ACTIVITY':
        set((state) => ({
          snapshots: state.snapshots.map((snap) => {
            if (snap.project.id !== event.projectId) return snap
            return { ...snap, activity: [event.entry, ...snap.activity].slice(0, 50) }
          }),
        }))
        break
    }
  },

  openForceClaimDialog: (ticketId, ticketTitle) => set({ forceClaimDialog: { ticketId, ticketTitle } }),
  closeForceClaimDialog: () => set({ forceClaimDialog: null }),
  openReleaseDialog: (requestId, ticketId, requester, reason) => set({ releaseDialog: { requestId, ticketId, requester, reason } }),
  closeReleaseDialog: () => set({ releaseDialog: null }),
}))

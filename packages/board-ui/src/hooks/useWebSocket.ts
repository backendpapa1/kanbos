import { useEffect, useRef } from 'react'
import { useBoardStore } from '../store/board'
import type { WsEvent } from '../types'

declare global {
  interface Window { __KANBOS_PORT__: number }
}

export function useWebSocket(): void {
  const applyEvent = useBoardStore((s) => s.applyWsEvent)
  const setStatus = useBoardStore((s) => s.setWsStatus)
  const ws = useRef<WebSocket | null>(null)
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    function connect() {
      const port = window.__KANBOS_PORT__ ?? 7847
      setStatus('connecting')
      const socket = new WebSocket(`ws://localhost:${port}/ws`)
      ws.current = socket

      socket.onopen = () => setStatus('connected')

      socket.onmessage = (e) => {
        try {
          applyEvent(JSON.parse(e.data as string) as WsEvent)
        } catch { /* ignore malformed */ }
      }

      socket.onclose = () => {
        setStatus('disconnected')
        reconnectTimer.current = setTimeout(connect, 2000)
      }

      socket.onerror = () => {
        socket.close()
      }
    }

    connect()

    return () => {
      ws.current?.close()
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current)
    }
  }, [])
}

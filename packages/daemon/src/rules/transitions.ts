import { KanbosError, VALID_TRANSITIONS, COLUMN_TO_STATUS } from '@kanbos/shared'
import type { Column, TicketStatus } from '@kanbos/shared'

export function assertValidTransition(from: string, to: string): void {
  const allowed = VALID_TRANSITIONS[from] ?? []
  if (!allowed.includes(to)) {
    throw new KanbosError('INVALID_TRANSITION', `Cannot move from "${from}" to "${to}"`)
  }
}

export function columnToStatus(column: string): TicketStatus {
  return (COLUMN_TO_STATUS[column] ?? 'in_progress') as TicketStatus
}

# Phase 10 — Enhanced Notices

v2 extends the `notices` payload to include decision skeletons and due deferrals. Every MCP tool return already includes `notices` — so the agent encounters these automatically on its next tool call, with no extra polling.

## Updated `NoticesSchema` (shared)

```ts
export const NoticesSchema = z.object({
  // v1 (unchanged)
  release_requests: z.array(z.object({
    id: z.string(),
    ticket_id: z.string(),
    ticket_title: z.string(),
    requester: z.literal('human'),
    reason: z.string(),
    created_at: z.string(),
  })),
  ticket_changes: z.array(z.object({
    ticket_id: z.string(),
    ticket_title: z.string(),
    change_type: z.string(),
    detail: z.record(z.unknown()),
    at: z.string(),
  })),

  // v2 (new)
  decision_skeletons: z.array(z.object({
    event_id: z.string(),
    hint: z.string(),        // excerpt that triggered detection
    source_ticket_id: z.string().nullable(),
    created_at: z.string(),
  })),
  due_deferrals: z.array(z.object({
    deferral_id: z.string(),
    ticket_id: z.string(),
    ticket_title: z.string(),
    reason: z.string(),
    original_col: z.string(),
    revive_type: z.string(),
    due_at: z.string(),
  })),
})
```

## Updated `buildNotices()` in `daemon/db/helpers.ts`

```ts
export function buildNotices(project_id: string, since?: string): Notices {
  const db = getDb()
  const cutoff = since ?? new Date(Date.now() - 5 * 60 * 1000).toISOString()

  // v1 queries (unchanged) ...

  // v2: decision skeletons (unseen by this session)
  const skeletons = db.prepare(`
    SELECT id AS event_id,
           JSON_EXTRACT(payload, '$.hint') AS hint,
           JSON_EXTRACT(payload, '$.source_ticket_id') AS source_ticket_id,
           created_at
    FROM events
    WHERE project_id = ?
      AND type = 'DecisionSkeletonDetected'
      AND created_at > ?
    ORDER BY created_at DESC
    LIMIT 5
  `).all(project_id, cutoff)

  // v2: due deferrals
  const dueDeferrals = db.prepare(`
    SELECT d.id AS deferral_id, d.ticket_id, t.title AS ticket_title,
           d.reason, d.original_col, d.revive_type, d.due_at
    FROM deferrals d JOIN tickets t ON t.id = d.ticket_id
    WHERE d.project_id = ? AND d.status = 'due'
    ORDER BY d.due_at ASC
    LIMIT 10
  `).all(project_id)

  return {
    release_requests: /* existing */ [],
    ticket_changes: /* existing */ [],
    decision_skeletons: skeletons,
    due_deferrals: dueDeferrals,
  }
}
```

## Updated `buildNotices()` in WAL fallback

Same queries, same shape, run directly against the better-sqlite3 connection in `mcp-server/src/client/wal.ts`.

## Agent behavior on receipt

The notices field is passive — the agent reads it and acts on it at its discretion. Guidance in tool descriptions:

- `decision_skeletons`: "If notices.decision_skeletons is non-empty, consider calling `record_decision` to capture the detected decision before continuing."
- `due_deferrals`: "If notices.due_deferrals is non-empty, review them and call `revive_ticket` or `defer_ticket` (to re-defer) as appropriate before continuing."

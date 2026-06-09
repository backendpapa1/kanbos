# Phase 9 — Daemon HTTP Routes Summary

All new route files are registered in `packages/daemon/src/server.ts`.

## Registration in `server.ts`

```ts
import { registerSessionRoutes }  from './routes/sessions'
import { registerDocRoutes }       from './routes/docs'
import { registerDecisionRoutes }  from './routes/decisions'
import { registerDeferralRoutes }  from './routes/deferrals'
import { registerHistoryRoutes }   from './routes/history'

// Add to app.ready() section:
await registerSessionRoutes(app)
await registerDocRoutes(app)
await registerDecisionRoutes(app)
await registerDeferralRoutes(app)
await registerHistoryRoutes(app)
```

## Full route table (v2 additions)

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/api/sessions/start` | Open session, return resume brief |
| `POST` | `/api/sessions/:id/end` | Close session, auto-assemble summary |
| `GET`  | `/api/projects/:id/sessions` | List sessions (latest 50) |
| `GET`  | `/api/sessions/:id` | Get session detail |
| `GET`  | `/api/projects/:id/prd/versions` | List PRD versions (no body, just metadata) |
| `GET`  | `/api/prd/versions/:id` | Get PRD version (with body) |
| `POST` | `/api/projects/:id/prd/versions` | Create PRD version |
| `POST` | `/api/prd/versions/:id/restore` | Restore old PRD version (creates new version) |
| `GET`  | `/api/projects/:id/plan/versions` | List plan versions |
| `GET`  | `/api/plan/versions/:id` | Get plan version |
| `POST` | `/api/projects/:id/plan/versions` | Create plan version |
| `POST` | `/api/plan/versions/:id/restore` | Restore old plan version |
| `GET`  | `/api/projects/:id/decisions` | List decisions |
| `POST` | `/api/projects/:id/decisions` | Record decision |
| `POST` | `/api/decisions/:id/enrich` | Enrich a decision skeleton |
| `GET`  | `/api/projects/:id/deferrals` | List deferrals (query: `?status=active`) |
| `POST` | `/api/tickets/:id/defer` | Defer a ticket |
| `POST` | `/api/deferrals/:id/revive` | Revive a deferred ticket |
| `GET`  | `/api/projects/:id/history` | Causal timeline (query: `ref_type`, `ref_id`, `session_id`, `limit`) |

## WebSocket events (v2 additions to `WsEvent` union)

Add to `packages/shared/src/types.ts`:

```ts
| { type: 'SESSION_STARTED'; session_id: string }
| { type: 'SESSION_ENDED';   session_id: string; auto_summary: object }
| { type: 'DECISION_RECORDED'; decision_id: string; title: string }
| { type: 'PRD_VERSIONED';   version: number }
| { type: 'PLAN_VERSIONED';  version: number }
| { type: 'TICKET_DEFERRED'; ticket_id: string; deferral_id: string }
| { type: 'TICKET_REVIVED';  ticket_id: string; col: string }
| { type: 'DEFERRAL_DUE';    deferral_id: string }
```

Each new `emitEvent()` call that affects board state should also `broadcast()` the corresponding WS event.

## Error handling

All new routes follow v1 patterns:
- 404 for not-found entities
- 409 for conflicts (already deferred, already revived)
- 400 for bad input (Fastify JSON Schema validation)
- Use `KanbosError` for domain errors

## Auth / security

Same as v1: none (local daemon on loopback). No changes.

import Database from 'better-sqlite3'
import { mkdirSync } from 'fs'
import { CONFIG_DIR, DB_PATH } from '../paths'

let _db: Database.Database | null = null

const MIGRATION_001 = `
CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  repo_path   TEXT NOT NULL UNIQUE,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS epics (
  id                  TEXT PRIMARY KEY,
  project_id          TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title               TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  acceptance_criteria TEXT NOT NULL DEFAULT '',
  status              TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at          TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  epic_id      TEXT REFERENCES epics(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  criteria     TEXT NOT NULL DEFAULT '',
  type         TEXT NOT NULL DEFAULT 'ticket' CHECK (type IN ('ticket', 'bug', 'qa')),
  status       TEXT NOT NULL DEFAULT 'backlog' CHECK (
                 status IN ('backlog','todo','in_progress','in_review','qa','done')
               ),
  col          TEXT NOT NULL DEFAULT 'Backlog' CHECK (
                 col IN ('Backlog','To Do','In Progress','In Review','QA','Done','Bug')
               ),
  assignee     TEXT CHECK (assignee IN ('agent', 'human')),
  claimed_at   TEXT,
  heartbeat_at TEXT,
  parent_id    TEXT REFERENCES tickets(id) ON DELETE CASCADE,
  source       TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subtasks (
  id         TEXT PRIMARY KEY,
  ticket_id  TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  criterion  TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  created_at TEXT NOT NULL,
  done_at    TEXT
);

CREATE TABLE IF NOT EXISTS qa_tickets (
  id                TEXT PRIMARY KEY,
  ticket_id         TEXT NOT NULL UNIQUE REFERENCES tickets(id) ON DELETE CASCADE,
  criteria_snapshot TEXT NOT NULL DEFAULT '',
  verdict           TEXT CHECK (verdict IN ('pass', 'fail')),
  per_criterion     TEXT,
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'submitted')),
  created_at        TEXT NOT NULL,
  submitted_at      TEXT
);

CREATE TABLE IF NOT EXISTS release_requests (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  requester   TEXT NOT NULL CHECK (requester IN ('agent', 'human')),
  reason      TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'granted', 'declined')),
  created_at  TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS comments (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ticket_id  TEXT REFERENCES tickets(id) ON DELETE CASCADE,
  author     TEXT NOT NULL CHECK (author IN ('agent', 'human')),
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_log (
  id         TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  ticket_id  TEXT REFERENCES tickets(id) ON DELETE SET NULL,
  actor      TEXT NOT NULL CHECK (actor IN ('agent', 'human', 'system')),
  type       TEXT NOT NULL,
  detail     TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tickets_project    ON tickets(project_id);
CREATE INDEX IF NOT EXISTS idx_tickets_epic       ON tickets(epic_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status     ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_assignee   ON tickets(assignee);
CREATE INDEX IF NOT EXISTS idx_tickets_heartbeat  ON tickets(heartbeat_at);
CREATE INDEX IF NOT EXISTS idx_subtasks_ticket    ON subtasks(ticket_id);
CREATE INDEX IF NOT EXISTS idx_release_ticket     ON release_requests(ticket_id, status);
CREATE INDEX IF NOT EXISTS idx_comments_ticket    ON comments(ticket_id);
CREATE INDEX IF NOT EXISTS idx_activity_project   ON activity_log(project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_ticket    ON activity_log(ticket_id, created_at);
`

const MIGRATIONS: Array<{ version: number; sql: string }> = [
  { version: 1, sql: MIGRATION_001 },
]

export function getDb(): Database.Database {
  if (_db) return _db
  mkdirSync(CONFIG_DIR, { recursive: true })
  _db = new Database(DB_PATH)
  _db.pragma('journal_mode=WAL')
  _db.pragma('busy_timeout=5000')
  _db.pragma('foreign_keys=ON')
  _db.pragma('synchronous=NORMAL')
  runMigrations(_db)
  return _db
}

function runMigrations(db: Database.Database) {
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`)

  const applied = new Set<number>(
    db.prepare('SELECT version FROM _migrations').pluck().all() as number[]
  )

  for (const { version, sql } of MIGRATIONS) {
    if (applied.has(version)) continue
    db.transaction(() => {
      db.exec(sql)
      db.prepare('INSERT INTO _migrations VALUES (?, ?)').run(version, new Date().toISOString())
    })()
  }
}

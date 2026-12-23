CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS login_sessions (
  digest TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON login_sessions(expires_at);

CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  origin TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL,
  archived BOOLEAN DEFAULT FALSE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS projects_unique_name ON projects(owner_id, lower(name));
CREATE INDEX IF NOT EXISTS projects_sort ON projects(owner_id, updated_at DESC);
ALTER TABLE projects ADD COLUMN IF NOT EXISTS privacy_exclusions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS privacy_revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS retention_days INTEGER NOT NULL DEFAULT 0 CHECK (retention_days IN (0,7,30,90));

CREATE TABLE IF NOT EXISTS issue_management (
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  group_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Open','In Progress','Resolved')),
  priority TEXT NOT NULL CHECK (priority IN ('Low','Medium','High','Critical')),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  revision INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id,group_key)
);

CREATE TABLE IF NOT EXISTS project_events (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  project_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created','updated','archived','restored')),
  occurred_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS project_events_sort ON project_events(occurred_at DESC);

-- Recording IDs are distinct from login cookies. Partial uploads stay hidden.
CREATE TABLE IF NOT EXISTS recordings (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  format TEXT NOT NULL CHECK (format IN ('ghosttrace-demo-v1','ghosttrace-sdk-v1')),
  started_ms BIGINT NOT NULL,
  duration_ms INTEGER NOT NULL,
  expected_events INTEGER NOT NULL CHECK (expected_events BETWEEN 1 AND 5000),
  event_count INTEGER NOT NULL DEFAULT 0 CHECK (event_count BETWEEN 0 AND expected_events),
  batch_count INTEGER NOT NULL DEFAULT 0,
  event_bytes INTEGER NOT NULL DEFAULT 0,
  original_bytes INTEGER NOT NULL DEFAULT 0,
  stored_bytes INTEGER NOT NULL DEFAULT 0,
  touched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  saved_at TIMESTAMPTZ,
  CHECK (saved_at IS NULL OR event_count = expected_events)
);
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS issue_count INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS saved_recordings ON recordings(project_id, saved_at DESC) WHERE saved_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS recording_batches (
  recording_id UUID NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq BETWEEN 0 AND 24),
  payload BYTEA NOT NULL,
  PRIMARY KEY (recording_id, seq)
);
ALTER TABLE recording_batches ADD COLUMN IF NOT EXISTS issue_index JSONB;
ALTER TABLE recording_batches ADD COLUMN IF NOT EXISTS timing_index JSONB;
CREATE INDEX IF NOT EXISTS analytics_range ON recordings(project_id,started_ms) WHERE saved_at IS NOT NULL;
DELETE FROM recordings WHERE saved_at IS NULL AND touched_at < now() - INTERVAL '24 hours';

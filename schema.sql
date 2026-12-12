-- K&M Digital virtual office — D1 schema
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS people;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS tasks;
DROP TABLE IF EXISTS task_events;
DROP TABLE IF EXISTS projects;
DROP TABLE IF EXISTS leads;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS settings;
DROP TABLE IF EXISTS activity;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',      -- owner | member | client
  person_id TEXT,
  dept_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT,
  last_login_at TEXT
);

CREATE TABLE people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT DEFAULT '',
  dept_id TEXT,
  kind TEXT NOT NULL DEFAULT 'demo',        -- real | demo | ai
  color TEXT DEFAULT '#8b5cf6',
  responsibilities TEXT DEFAULT '',
  last_update TEXT DEFAULT '',
  updated_at TEXT,
  user_id TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#8b5cf6',
  description TEXT DEFAULT '',
  sort INTEGER DEFAULT 99,
  kind TEXT DEFAULT 'demo',
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  dept_id TEXT,
  assignee_id TEXT,
  status TEXT NOT NULL DEFAULT 'new',       -- new | doing | review | done
  due_date TEXT,
  priority TEXT DEFAULT 'متوسط',
  needs_owner INTEGER NOT NULL DEFAULT 0,
  project_id TEXT,
  client_visible INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'demo',
  created_by TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE task_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL,
  at TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT,
  type TEXT NOT NULL,                        -- created | status | handoff | comment
  from_dept TEXT,
  to_dept TEXT,
  from_assignee TEXT,
  to_assignee TEXT,
  note TEXT
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  client_user_id TEXT,
  status TEXT DEFAULT 'شغال',
  created_at TEXT
);

CREATE TABLE leads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  email TEXT DEFAULT '',
  stage TEXT DEFAULT 'متابعة',
  source TEXT DEFAULT '',
  value REAL DEFAULT 0,
  last_contact_at TEXT,
  next_action TEXT DEFAULT '',
  next_action_at TEXT,
  notes TEXT DEFAULT '',
  kind TEXT DEFAULT 'demo',
  created_at TEXT
);

CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at TEXT,
  expires_at TEXT
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT,
  text TEXT,
  status TEXT DEFAULT 'done'                 -- done | queued | not_sent
);

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  token TEXT UNIQUE NOT NULL,
  person_id TEXT,
  user_id TEXT,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  mode TEXT NOT NULL DEFAULT 'invite',
  created_at TEXT,
  expires_at TEXT,
  used_at TEXT,
  created_by TEXT
);

CREATE INDEX idx_invites_token ON invites(token);
CREATE INDEX idx_tasks_dept ON tasks(dept_id);
CREATE INDEX idx_tasks_assignee ON tasks(assignee_id);
CREATE INDEX idx_events_task ON task_events(task_id);

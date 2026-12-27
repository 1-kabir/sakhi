'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { seedDemoData } = require('./seed');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  worker_phone TEXT,
  worker_name TEXT,
  case_type TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id),
  name TEXT NOT NULL,
  relation TEXT,
  age_years REAL,
  sex TEXT,
  is_pregnant INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS visits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  interaction_id TEXT NOT NULL UNIQUE,
  household_id TEXT REFERENCES households(id),
  worker_phone TEXT,
  worker_name TEXT,
  user_phone_number TEXT,
  agent_phone_number TEXT,
  case_type TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('draft', 'completed')),
  source TEXT NOT NULL DEFAULT 'webhook' CHECK (source IN ('webhook', 'tool_draft', 'seed')),
  duration_seconds REAL,
  started_at TEXT,
  ended_at TEXT,
  raw_transcript TEXT,
  raw_payload TEXT,
  draft_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS summaries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id INTEGER NOT NULL UNIQUE REFERENCES visits(id),
  household_id TEXT REFERENCES households(id),
  case_type TEXT,
  summary_text TEXT,
  observations TEXT,
  red_flags_hit TEXT NOT NULL DEFAULT '[]',
  disposition TEXT,
  follow_up_date TEXT,
  member_name TEXT,
  actions_advised TEXT,
  status TEXT NOT NULL CHECK (status IN ('final', 'pending')),
  pending_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS follow_ups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  household_id TEXT REFERENCES households(id),
  visit_id INTEGER REFERENCES visits(id),
  due_date TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_visits_household ON visits(household_id);
CREATE INDEX IF NOT EXISTS idx_visits_started ON visits(started_at);
CREATE INDEX IF NOT EXISTS idx_summaries_household ON summaries(household_id);
CREATE INDEX IF NOT EXISTS idx_followups_due ON follow_ups(due_date, status);
`;

function ensureColumn(db, table, column, type) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

function openDb(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  ensureColumn(db, 'summaries', 'member_name', 'TEXT');
  ensureColumn(db, 'summaries', 'actions_advised', 'TEXT');
  seedDemoData(db);
  return db;
}

module.exports = { openDb, SCHEMA };

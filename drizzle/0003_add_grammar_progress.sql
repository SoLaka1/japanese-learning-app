CREATE TABLE grammar_progress (
  grammar_key TEXT PRIMARY KEY,
  level TEXT NOT NULL,
  form TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'learning',
  ease REAL NOT NULL DEFAULT 2.5,
  interval_days REAL NOT NULL DEFAULT 0,
  repetitions INTEGER NOT NULL DEFAULT 0,
  due_at INTEGER NOT NULL,
  last_grade TEXT,
  correct INTEGER NOT NULL DEFAULT 0,
  wrong INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

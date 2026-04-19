CREATE TABLE IF NOT EXISTS app_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state_json TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO app_state (id, state_json, revision, updated_at)
VALUES (
  1,
  '{"activeView":"menu","bannerCollapsed":true,"draft":{"id":null,"supplier":"","date":"2026-04-19","items":[]},"saved":[],"sent":[],"completed":[]}',
  0,
  datetime('now')
);

DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE repos (
  id INTEGER PRIMARY KEY,
  full_name TEXT NOT NULL,
  name TEXT NOT NULL,
  owner_login TEXT NOT NULL,
  owner_id INTEGER NOT NULL,
  avatar_key TEXT,
  description TEXT,
  description_ar TEXT,
  html_url TEXT NOT NULL,
  language TEXT,
  stars INTEGER NOT NULL,
  forks INTEGER NOT NULL,
  open_issues INTEGER NOT NULL,
  topics TEXT NOT NULL,
  categories TEXT NOT NULL,
  license TEXT,
  created_at_gh TEXT NOT NULL,
  pushed_at_gh TEXT NOT NULL,
  in_feed INTEGER NOT NULL DEFAULT 1,
  fetched_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE favorites (
  repo_id INTEGER PRIMARY KEY,
  created_at INTEGER NOT NULL
);

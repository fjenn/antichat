-- One row per phone per UTC day it was used. No IP, no device id, no content.
CREATE TABLE IF NOT EXISTS active (
  day TEXT NOT NULL,
  id TEXT NOT NULL,
  platform TEXT NOT NULL,
  version TEXT NOT NULL,
  edition TEXT NOT NULL,
  test INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, id)
);
-- First day each random install id was seen (new installs per day).
CREATE TABLE IF NOT EXISTS installs (
  id TEXT PRIMARY KEY,
  first_day TEXT NOT NULL,
  platform TEXT NOT NULL,
  edition TEXT NOT NULL,
  test INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS installs_day ON installs (first_day);

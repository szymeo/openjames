-- One row per (post, rater, reaction). A rater can pick several reactions for one post.
CREATE TABLE ratings (
  post TEXT NOT NULL,
  client TEXT NOT NULL,
  reaction TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (post, client, reaction)
) WITHOUT ROWID;

CREATE INDEX ratings_client ON ratings (client);

CREATE TABLE links (
    short_code TEXT COLLATE BINARY PRIMARY KEY NOT NULL,
    original_url TEXT NOT NULL,
    click_count INTEGER NOT NULL DEFAULT 0 CHECK (typeof(click_count) = 'integer' AND click_count >= 0),
    created_at TEXT NOT NULL
);

CREATE INDEX links_listing ON links (created_at DESC, short_code ASC);

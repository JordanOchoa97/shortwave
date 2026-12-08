CREATE TABLE probe_links (
    short_code TEXT PRIMARY KEY NOT NULL,
    destination_path TEXT NOT NULL,
    click_count INTEGER NOT NULL DEFAULT 0 CHECK (click_count >= 0)
);

CREATE TABLE probe_related_counts (
    short_code TEXT PRIMARY KEY NOT NULL REFERENCES probe_links (short_code),
    click_count INTEGER NOT NULL CHECK (click_count >= 0)
);

INSERT INTO probe_links (short_code, destination_path)
VALUES ('probe1', '/probe-destination');

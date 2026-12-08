CREATE TABLE daily_clicks (
    short_code TEXT COLLATE BINARY NOT NULL REFERENCES links (short_code) ON DELETE CASCADE,
    date TEXT NOT NULL CHECK (
        date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        AND date(date, '+0 days') IS date
    ),
    click_count INTEGER NOT NULL CHECK (typeof(click_count) = 'integer' AND click_count >= 0),
    PRIMARY KEY (short_code, date)
);

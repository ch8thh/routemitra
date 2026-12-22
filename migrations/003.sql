CREATE TABLE feedback(id INTEGER PRIMARY KEY AUTOINCREMENT,user INTEGER NOT NULL,journey INTEGER NOT NULL,campus TEXT NOT NULL,routeKey TEXT NOT NULL,routeLabel TEXT NOT NULL,legs TEXT NOT NULL,affected TEXT NOT NULL DEFAULT '[]',rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),verdict TEXT NOT NULL CHECK(verdict IN ('Recommend','Mixed','Avoid')),tags TEXT NOT NULL DEFAULT '[]',note TEXT,authorName TEXT NOT NULL,authorYear INTEGER NOT NULL CHECK(authorYear BETWEEN 1 AND 5),at INTEGER NOT NULL,UNIQUE(user,journey));
CREATE INDEX feedback_campus_at ON feedback(campus,at DESC);
CREATE INDEX feedback_route_at ON feedback(routeKey,at DESC);
CREATE INDEX feedback_user_at ON feedback(user,at DESC);
PRAGMA user_version=3;

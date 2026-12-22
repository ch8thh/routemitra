CREATE TABLE alerts(id INTEGER PRIMARY KEY AUTOINCREMENT,user INTEGER NOT NULL,campus TEXT NOT NULL,place TEXT NOT NULL,placeKey TEXT NOT NULL,lat REAL NOT NULL,lon REAL NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('Accident','Heavy traffic','Roadblock','Waterlogging','Other')),delay INTEGER,note TEXT,authorName TEXT,authorYear INTEGER,createdAt INTEGER NOT NULL,lastConfirmedAt INTEGER NOT NULL,expiresAt INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cleared')));
CREATE TABLE alert_checks(alert INTEGER NOT NULL,user INTEGER NOT NULL,vote TEXT NOT NULL CHECK(vote IN ('still','cleared')),at INTEGER NOT NULL,PRIMARY KEY(alert,user));
CREATE INDEX alerts_active ON alerts(campus,status,expiresAt DESC);
CREATE INDEX alerts_owner ON alerts(user,createdAt DESC);
CREATE INDEX alert_checks_by_alert ON alert_checks(alert,vote);
CREATE INDEX alerts_expiry ON alerts(expiresAt);
PRAGMA user_version=4;

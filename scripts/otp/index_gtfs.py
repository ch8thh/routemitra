"""Build a separate read-only search and fare index. No account data."""
import csv, io, sqlite3, sys, zipfile
from pathlib import Path

root = Path(sys.argv[1]).resolve()
tmp = root / 'transit.tmp.db'
db = sqlite3.connect(tmp)
db.executescript("""
DROP TABLE IF EXISTS stops;
DROP TABLE IF EXISTS fares;
DROP TABLE IF EXISTS feeds;
CREATE TABLE stops(id TEXT PRIMARY KEY,name TEXT,lat REAL,lon REAL,kind TEXT,code TEXT);
CREATE TABLE feeds(id TEXT PRIMARY KEY,version TEXT,until TEXT);
CREATE TABLE fares(route TEXT,a TEXT,b TEXT,price REAL);
""")
for file, prefix in [('bmtc','BMTC'),('metro','BMRCL')]:
    with zipfile.ZipFile(root/'otp'/(file+'.gtfs.zip')) as z:
        def read(table):
            return csv.DictReader(io.TextIOWrapper(z.open(table+'.txt'), encoding='utf-8-sig'))
        meta = next(read('feed_info'))
        db.execute('INSERT INTO feeds VALUES(?,?,?)',(prefix,meta['feed_version'],meta['feed_end_date']))
        db.executemany('INSERT INTO stops VALUES(?,?,?,?,?,?)',
            ((prefix+':'+r['stop_id'], r['stop_name'],r['stop_lat'],r['stop_lon'],prefix,r.get('stop_code')) for r in read('stops')))
        rates = {r['fare_id']:float(r['price']) for r in read('fare_attributes') if r['currency_type']=='INR'}
        db.executemany('INSERT INTO fares VALUES(?,?,?,?)',
            ((prefix+':'+r.get('route_id',''),r['origin_id'],r['destination_id'],rates[r['fare_id']])
            for r in read('fare_rules') if r['fare_id'] in rates))
db.execute('CREATE INDEX od ON fares(route,a,b)')
db.commit()
print(db.execute('SELECT kind,count(*) FROM stops GROUP BY kind').fetchall())
db.close()
tmp.replace(root/'transit.db')

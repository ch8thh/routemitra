"""Build deterministic browser indexes from the two validated India_GTFS archives."""
import csv, gzip, io, json, sys, zipfile, itertools
from collections import defaultdict
from pathlib import Path

root, out = map(Path, sys.argv[1:3])
out.mkdir(parents=True, exist_ok=True)
def write(name, data):
    raw = json.dumps(data, separators=(',', ':'), ensure_ascii=False).encode()
    (out/(name+'.bin')).write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))

def seconds(value):
    h,m,s = map(int,value.split(':'))
    return h*3600+m*60+s

stops, patterns, calendars, transfers = [], [], [], {}
for kind in ['Bus','Metro']:
    prefix = 'bmtc' if kind=='Bus' else 'metro'
    z = zipfile.ZipFile(root/'otp'/(prefix+'.gtfs.zip'))
    def read(name):
        with z.open(name+'.txt') as f:
            yield from csv.DictReader(io.TextIOWrapper(f,encoding='utf-8-sig'))
    ids = {}
    for r in read('stops'):
        ids[r['stop_id']] = len(stops)
        stops.append(dict(name=r['stop_name'], p=[float(r['stop_lat']),float(r['stop_lon'])],
                          stopId=r['stop_id'],kind=kind,code=r.get('stop_code') or r['stop_id'],zone=r.get('zone_id') or r['stop_id'],platform=r.get('platform_code')))
    if 'calendar_dates.txt' in z.namelist():
        raise ValueError('Review service exceptions before publication')
    if 'transfers.txt' in z.namelist():
        for r in read('transfers'):
            transfers[f"{ids[r['from_stop_id']]},{ids[r['to_stop_id']]}"]=int(r['min_transfer_time'])
    services={}
    for r in read('calendar'):
        services[r['service_id']]=len(calendars)
        calendars.append([r['start_date'],r['end_date'],''.join(r[d] for d in 'sunday monday tuesday wednesday thursday friday saturday'.split())])
    lines={r['route_id']:r for r in read('routes')}
    trips={r['trip_id']:r for r in read('trips')}
    shapes={s:i for i,s in enumerate(sorted(set(t['shape_id'] for t in trips.values())))}
    routes={s:i for i,s in enumerate(sorted(lines))}
    geometry=defaultdict(list)
    for r in read('shapes'):
        if r['shape_id'] in shapes:
            geometry[shapes[r['shape_id']]].append((int(r['shape_pt_sequence']),round(float(r['shape_pt_lat']),5),round(float(r['shape_pt_lon']),5)))
    shards=128 if kind=='Bus' else 1
    for i in range(shards):
        write(kind+'G'+str(i),{s:[p[1:] for p in sorted(points)] for s,points in geometry.items() if s%shards==i})
    geometry.clear()
    freq=defaultdict(list)
    if 'frequencies.txt' in z.namelist():
        for r in read('frequencies'):
            freq[r['trip_id']].extend(range(seconds(r['start_time']),seconds(r['end_time']),int(r['headway_secs'])))
    groups={}
    for trip,rows in itertools.groupby(read('stop_times'),lambda r:r['trip_id']):
        t=trips.pop(trip)
        seq=sorted(rows,key=lambda r:int(r['stop_sequence']))
        path=tuple(ids[r['stop_id']] for r in seq)
        times=[seconds(r[f]) for r in seq for f in ['arrival_time','departure_time']]
        if times!=sorted(times): raise ValueError(trip)
        base=times[0]
        key=(t['route_id'],t['shape_id'],t['trip_headsign'],path,tuple(int(r['stop_sequence']) for r in seq))
        if key not in groups:
            line=lines[key[0]]
            groups[key]=dict(routeId=key[0],sequence=key[4],kind=kind,line=line['route_long_name' if kind=='Metro' else 'route_short_name'],head=key[2],shape=shapes[key[1]],fare=routes[key[0]] if kind=='Bus' else 0,path=path,runs=[],color=line.get('route_color'))
        for start in freq.get(trip,[base]):
            groups[key]['runs'].append([start,services[t['service_id']],trip,[n-base for n in times],int(trip in freq)])
    if trips: raise ValueError('Missing stop times')
    patterns.extend(groups.values())
    print(kind,len(groups),len(stops),flush=True)
    rates={r['fare_id']:float(r['price']) for r in read('fare_attributes') if r['currency_type']=='INR'}
    parts=[defaultdict(dict) for _ in range(shards)]
    for r in read('fare_rules'):
        if r['fare_id'] not in rates: continue
        if kind=='Bus':
            if r['origin_id'] not in ids or r['destination_id'] not in ids: continue
            line=routes[r['route_id']]
            key=ids[r['origin_id']]*100000+ids[r['destination_id']]
        else:
            line=0
            key=r['origin_id']+','+r['destination_id']
        table=parts[line%shards][line]
        price=rates[r['fare_id']]
        table[key]=price if table.get(key,price)==price else None
    for i,part in enumerate(parts): write(kind+'F'+str(i),part)
    del parts
write('stops',stops)
write('network',dict(patterns=patterns,calendars=calendars,transfers=transfers))

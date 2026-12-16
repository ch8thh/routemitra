"""Validate both Reclaim feeds in an isolated directory before graph construction."""
import csv, datetime, hashlib, io, json, os, subprocess, sys, zipfile
from pathlib import Path

root = Path(os.environ['ROUTEMITRA_DATA'])
(root/'otp').mkdir(parents=True,exist_ok=True)
def download(url,path):
    subprocess.run(['curl','-fsSL','--proto','=https','--retry','2','--connect-timeout','15','--max-time','180','--max-filesize','150000000',url,'-o',str(path)],check=True)

download('https://maps.reclaim.city/gtfs/feeds.json',root/'catalog.json')
catalog={f['id']:f for f in json.loads((root/'catalog.json').read_text())['feeds']}
now=datetime.datetime.now(datetime.timezone.utc)
today=(now+datetime.timedelta(hours=5,minutes=30)).strftime('%Y%m%d')
feeds={'bmtc':catalog['bengaluru'],'metro':catalog['bengaluru-india-metro']}
hashes={k:f['sha256'] for k,f in feeds.items()}
for f in feeds.values():
    if 'ODbL' not in f['source']['licence'] or not str(f['service_start'])<=today<=str(f['service_end']):
        raise ValueError('Review service window or licence')
if len(sys.argv)>1 and Path(sys.argv[1]).exists() and json.loads(Path(sys.argv[1]).read_text())['hashes']==hashes:
    print('Published checksums unchanged')
    sys.exit(0)
schema={'stops':'stop_id stop_lat stop_lon stop_name','routes':'route_id route_short_name route_type','trips':'trip_id route_id service_id','stop_times':'trip_id stop_id arrival_time departure_time stop_sequence','calendar':'service_id monday start_date end_date','shapes':'shape_id shape_pt_lon shape_pt_lat','fare_attributes':'fare_id price currency_type','fare_rules':'fare_id origin_id destination_id','feed_info':'feed_version feed_end_date'}
versions={}
for k,f in feeds.items():
    path=root/'otp'/(k+'.gtfs.zip')
    source='bus' if k=='bmtc' else 'metro'
    for url in ['https://maps.reclaim.city/gtfs/'+f['id']+'.zip',f'https://raw.githubusercontent.com/reclaimchennai/India_GTFS/main/karnataka/bengaluru/{source}.zip']:
        try:
            download(url,path)
            if hashlib.sha256(path.read_bytes()).hexdigest()==hashes[k]:
                print('Validated',url)
                break
        except subprocess.CalledProcessError:
            continue
    else:
        raise ValueError('No matching download for '+k)
    with zipfile.ZipFile(path) as z:
        if sum(x.file_size for x in z.infolist())>1200000000 or len(set(z.namelist()))!=len(z.namelist()) or z.testzip():
            raise ValueError('Invalid GTFS archive')
        for table,fields in schema.items():
            with z.open(table+'.txt') as stream:
                rows=csv.DictReader(io.TextIOWrapper(stream,encoding='utf-8-sig'))
                if not set(fields.split())<=set(rows.fieldnames or []):
                    raise ValueError('Invalid schema '+table)
                first=next(rows)
                if table=='feed_info':
                    versions[k]=first['feed_version']
                    if first['feed_end_date']<today: raise ValueError('Expired GTFS')
                if table=='stops':
                    count=sum(1 for r in rows if 12.7<float(r['stop_lat'])<13.3 and 77.3<float(r['stop_lon'])<77.9)
                    if count<(5000 if k=='bmtc' else 60): raise ValueError('Missing stops')
manifest=dict(hashes=hashes,versions=versions,verified=now.isoformat())
print(manifest)
(root/'manifest.json').write_text(json.dumps(manifest))

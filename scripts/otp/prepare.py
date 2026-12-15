"""Prepare a private OTP graph directory from the originals. Keep large fare tables outside the JVM."""
from pathlib import Path
import sys,json,zipfile,shutil
root=Path(sys.argv[1]).resolve()
graph=root/'graph'
graph.mkdir(exist_ok=True)
pbf,=list(root.glob('*.osm.pbf'))+list((root/'otp').glob('*.osm.pbf'))
target=graph/'bengaluru.osm.pbf'
if not target.exists(): target.symlink_to(pbf)
feeds=[]
for file,key in [('bmtc','BMTC'),('metro','BMRCL')]:
    name=file+'.gtfs.zip'
    with zipfile.ZipFile(root/'otp'/name) as original,zipfile.ZipFile(graph/name,'w',zipfile.ZIP_DEFLATED,compresslevel=1) as out:
        for entry in original.namelist():
            if not entry.startswith('fare_'):
                with original.open(entry) as src,out.open(entry,'w') as dest: shutil.copyfileobj(src,dest)
    feeds.append(dict(type="gtfs",feedId=key,source=name))
(graph/'build-config.json').write_text(json.dumps(dict(transitFeeds=feeds)))

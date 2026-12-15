#!/bin/bash
set -eu
root=${ROUTEMITRA_DATA:-$HOME/Work/routemitra-data}
java=${OTP_JAVA:-$root/bin/jre25/bin/java}
if [[ ! -x "$java" ]]; then java=/usr/lib/jvm/java-25-openjdk/bin/java; fi
if [[ ${1:-} == build ]];then
  python prepare.py "$root"
  python index_gtfs.py "$root"
  cp router-config.json "$root/graph/"
  set -- --build --save
else
  set -- --load --bindAddress 127.0.0.1
fi
exec "$java" -XX:ActiveProcessorCount=3 -Xmx4G -jar "$root/bin/otp.jar" "$@" "$root/graph"

#!/bin/bash
# Run on the VM as the unprivileged service owner.
set -euo pipefail
umask 077
root="$HOME/mitra"
cd "$HOME/routemitra"
exec 9>"$root/lock"
flock -n 9 || exit 0
git fetch origin main
revision=$(git rev-parse FETCH_HEAD)
old=$(readlink -f "$root/current" || true)
stage=$(mktemp -d "$root/release.XXXXXXXX")
cleanup() {
  if [[ $(readlink -f "$root/current") != "$stage" ]]; then rm -rf -- "$stage"; fi
}
trap cleanup EXIT
git archive "$revision" | tar -x -C "$stage"
cd "$stage"
export ROUTEMITRA_DATA="$stage/data" OTP_JAVA=/usr/bin/java
mkdir data
ln -s "$root/bin" data/bin
ln -s "$root/city.osm.pbf" data/city.osm.pbf
previous=()
if [[ -f "$old/revision" && $(cat "$old/revision") == "$revision" && ! -e "$root/rebuild" ]]; then
  previous=("$old/data/manifest.json")
fi
python3 deploy/feeds.py "${previous[@]}"
[[ -f data/manifest.json ]] || exit 0
echo "$revision" > revision
npm ci
npm run check
bash scripts/otp.sh build
test -s data/graph/graph.obj
test -s data/transit.db
activate() {
  ln -sfn "$1" "$root/next" || return 1
  mv -Tf "$root/next" "$root/current" || return 1
  systemctl --user restart mitra-router mitra-api
}
healthy() {
  for _ in {1..60}; do
    sleep 5
    if curl -fsS --max-time 6 -H 'Content-Type: application/json' -d '{"probe":true}' http://127.0.0.1:3000/api/config |
      python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(not (d["otp"] and d["ready"]))' 2>/dev/null &&
      curl -fsS --max-time 6 -H 'Content-Type: application/json' -d '{"q":"Indiranagar"}' http://127.0.0.1:3000/api/search |
      python3 -c 'import json,sys; sys.exit(not json.load(sys.stdin))'; then return 0; fi
  done
  return 1
}
if [[ -s "$root/users.db" ]]; then
  sqlite3 "$root/users.db" ".backup '$root/backup.db'"
fi
if ! activate "$stage" || ! healthy; then
  echo 'Release failed health checks' >&2
  if [[ -f "$old/revision" ]]; then activate "$old"; fi
  exit 1
fi
rm -f "$root/rebuild"
if [[ -f "$old/revision" ]]; then ln -sfn "$old" "$root/previous"; fi
for release in "$root"/release.*; do
  if [[ "$release" != "$stage" && "$release" != "$old" ]]; then rm -rf -- "$release"; fi
done

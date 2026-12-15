#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
units=(routemitra-otp.service routemitra-web.service)
case "${1:-start}" in
  stop) exec systemctl --user stop "${units[@]}" ;;
  disable) exec systemctl --user disable --now "${units[@]}" ;;
esac

root=${ROUTEMITRA_DATA:-$HOME/Work/routemitra-data}
[[ -f "$root/graph/graph.obj" && -f "$root/transit.db" ]] || {
  echo "Run npm run otp:build first (see docs/open-data.md)." >&2
  exit 1
}
[[ -f dist/index.html ]] || npm run build
mkdir -p .local-services
write_unit() {
  cat > ".local-services/routemitra-$1.service" <<UNIT
[Unit]
Description=RouteMitra $1
[Service]
WorkingDirectory=$PWD
Environment="ROUTEMITRA_DATA=$root"
Environment="OTP_JAVA=${OTP_JAVA:-}"
ExecStart=$2
Restart=on-failure
RestartSec=10
[Install]
WantedBy=default.target
UNIT
}
write_unit otp '/usr/bin/bash scripts/otp.sh'
write_unit web "\"$(command -v node)\" --env-file-if-exists=.env src/server/server.ts"
files=("$PWD"/.local-services/*.service)
systemd-analyze --user verify "${files[@]}"
if [[ ${1:-start} == verify ]]; then exit; fi
if [[ ${1:-start} == enable ]]; then
  systemctl --user enable "${files[@]}"
else
  for file in "${files[@]}"; do
    if ! systemctl --user cat "${file##*/}" >/dev/null 2>&1; then systemctl --user link --runtime "$file"; fi
  done
fi
systemctl --user daemon-reload
web_ready() {
  curl -fsS --max-time 3 -H 'Content-Type: application/json' -d '{}' http://127.0.0.1:3000/api/config 2>/dev/null | grep -q '"otp":true'
}
otp_ready() {
  curl -fsS --max-time 3 -H 'Content-Type: application/json' -d '{"query":"{agencies{gtfsId}}"}' http://127.0.0.1:8080/otp/gtfs/v1 2>/dev/null | grep -q 'BMTC'
}
otp_ready || systemctl --user start routemitra-otp
web_ready || systemctl --user start routemitra-web
for ((i=0;i<90;i++)); do
  if web_ready && otp_ready; then echo "Ready at http://127.0.0.1:3000"; exit 0; fi
  sleep 2
done
echo "Check journalctl --user -u routemitra-otp -u routemitra-web -n 30" >&2
exit 1
